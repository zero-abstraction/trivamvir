import base64
from datetime import timedelta
from functools import wraps
import os
import subprocess

from django.conf import settings
from django.contrib import messages
from django.contrib.auth.views import redirect_to_login
from django.core.cache import cache
from django.core.exceptions import RequestDataTooBig, ValidationError
from django.http import Http404, HttpResponse, HttpResponseForbidden
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.cache import never_cache
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .git_ops import (
    delete_bare_repo,
    ensure_bare_repo,
    get_bare_repo_path,
    get_blob_content,
    get_commit_detail,
    get_commits,
    get_repos_root,
    get_tree_entries,
    list_branches,
    normalize_subpath,
    resolve_ref,
    sync_default_branch_head,
)
from .models import (
    PersonalAccessToken,
    RepoAuditLog,
    Repository,
    validate_branch_name,
    validate_repo_slug,
)

GIT_AUTH_FAIL_LIMIT = 20
GIT_AUTH_FAIL_WINDOW_SECONDS = 300
DEFAULT_GIT_MAX_PUSH_BYTES = 100 * 1024 * 1024


def _client_ip(request) -> str | None:
    forwarded = (request.META.get('HTTP_X_FORWARDED_FOR') or '').split(',')[0].strip()
    if forwarded:
        return forwarded[:45]
    return request.META.get('REMOTE_ADDR')


def _audit(action: str, request, repository=None, actor=None, details: str = '') -> None:
    RepoAuditLog.objects.create(
        actor=actor,
        repository=repository,
        action=action,
        ip_address=_client_ip(request),
        details=details[:2000],
    )


def superuser_required(view_func):
    """Restrict /repo/ UI exclusively to active Django superusers."""

    @wraps(view_func)
    def _wrapped(request, *args, **kwargs):
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return redirect_to_login(
                request.get_full_path(),
                reverse('admin:login'),
            )
        if not (user.is_active and user.is_superuser):
            return render(
                request,
                'repo/forbidden.html',
                status=403,
            )
        if getattr(user, 'must_change_password', False):
            return redirect(reverse('admin:password_change'))
        return view_func(request, *args, **kwargs)

    return _wrapped


def _parse_basic_auth(request):
    auth_header = request.META.get('HTTP_AUTHORIZATION', '')
    if not auth_header.startswith('Basic '):
        return None, None
    try:
        decoded = base64.b64decode(auth_header[6:].strip()).decode('utf-8', errors='replace')
    except Exception:
        return None, None
    if ':' not in decoded:
        return None, None
    username, password = decoded.split(':', 1)
    return username.strip(), password.strip()


def _authenticate_git_token(request):
    """Authenticate Git HTTP requests strictly via hashed Personal Access Tokens."""
    username, password = _parse_basic_auth(request)
    if username is None and password is None:
        return None, 'missing'

    # Support both `https://trv_pat_...@host/...` and `https://user:trv_pat_...@host/...`
    raw_token = password or username
    if not raw_token or not raw_token.startswith('trv_pat_'):
        return None, 'password_auth_disabled'

    token = (
        PersonalAccessToken.objects.select_related('user')
        .filter(token_hash=PersonalAccessToken.hash_raw_token(raw_token))
        .first()
    )
    if not token or not token.is_active:
        return None, 'invalid_token'

    if username and password and username.lower() not in (
        'x-access-token',
        'git',
        token.user.username.lower(),
        token.user.email.lower(),
    ):
        return None, 'username_mismatch'

    return token, None


def _basic_auth_challenge(message: str) -> HttpResponse:
    resp = HttpResponse(message, status=401, content_type='text/plain')
    resp['WWW-Authenticate'] = 'Basic realm="Trivamvir Code"'
    return resp


@csrf_exempt
@never_cache
def git_http_backend(request, slug: str, git_path: str):
    """Git Smart HTTP endpoint supporting clone, pull (staff+), and push (superuser only)."""
    ip = _client_ip(request) or 'unknown'
    fail_key = f'git_auth_fail:{ip}'
    if (cache.get(fail_key) or 0) >= GIT_AUTH_FAIL_LIMIT:
        return HttpResponse(
            'Too many failed Git authentication attempts. Try again later.',
            status=429,
            content_type='text/plain',
        )

    service = request.GET.get('service', '').strip()
    clean_git_path = git_path.lstrip('/')
    allowed_endpoints = {'info/refs', 'git-upload-pack', 'git-receive-pack'}
    if clean_git_path not in allowed_endpoints:
        return HttpResponse('Unsupported Git HTTP endpoint.', status=404, content_type='text/plain')

    if clean_git_path == 'info/refs' and service not in ('git-upload-pack', 'git-receive-pack'):
        return HttpResponse('Git Smart HTTP service parameter required.', status=403, content_type='text/plain')

    is_push = clean_git_path == 'git-receive-pack' or service == 'git-receive-pack'

    token, err_reason = _authenticate_git_token(request)
    if err_reason == 'missing':
        return _basic_auth_challenge('Authentication required. Use a Trivamvir Personal Access Token.')
    if err_reason is not None:
        cache.set(fail_key, (cache.get(fail_key) or 0) + 1, timeout=GIT_AUTH_FAIL_WINDOW_SECONDS)
        repo_obj = Repository.objects.filter(slug=slug).first()
        _audit('git.auth_failed', request, repository=repo_obj, details=f'reason={err_reason} path={clean_git_path}')
        if err_reason == 'password_auth_disabled':
            return _basic_auth_challenge(
                'Password authentication is disabled. Use a Personal Access Token (trv_pat_...) created at /repo/tokens/.'
            )
        return _basic_auth_challenge('Invalid, expired, or revoked Personal Access Token.')

    repo = Repository.objects.filter(slug=slug).first()
    if repo is None:
        return HttpResponse('Repository not found.', status=404, content_type='text/plain')

    if is_push:
        if not token.allows_push():
            _audit(
                'git.push_denied',
                request,
                repository=repo,
                actor=token.user,
                details=f'scope={token.scope} is_superuser={token.user.is_superuser}',
            )
            return HttpResponseForbidden(
                'Push denied: only Django superusers with a write-scoped Personal Access Token can push.'
            )
        if repo.is_archived:
            _audit('git.push_denied', request, repository=repo, actor=token.user, details='repository archived')
            return HttpResponseForbidden('Push denied: this repository is archived (read-only).')
    else:
        if not token.allows_pull():
            _audit(
                'git.pull_denied',
                request,
                repository=repo,
                actor=token.user,
                details=f'is_staff={token.user.is_staff} is_superuser={token.user.is_superuser}',
            )
            return HttpResponseForbidden(
                'Pull denied: only staff and superuser accounts can pull from this repository.'
            )

    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)

    max_push_bytes = int(getattr(settings, 'GIT_MAX_PUSH_BYTES', DEFAULT_GIT_MAX_PUSH_BYTES))
    try:
        body_bytes = request.read()
    except RequestDataTooBig:
        return HttpResponse('Push payload too large.', status=413, content_type='text/plain')
    if len(body_bytes) > max_push_bytes:
        return HttpResponse('Push payload exceeds server limit.', status=413, content_type='text/plain')

    cgi_env = {
        **os.environ,
        'GIT_PROJECT_ROOT': str(get_repos_root().resolve()),
        'GIT_HTTP_EXPORT_ALL': '1',
        'PATH_INFO': f'/{repo.slug}.git/{clean_git_path}',
        'REQUEST_METHOD': request.method,
        'QUERY_STRING': request.META.get('QUERY_STRING', ''),
        'CONTENT_TYPE': request.META.get('CONTENT_TYPE', ''),
        'CONTENT_LENGTH': str(len(body_bytes)),
        'REMOTE_USER': token.user.username,
        'REMOTE_ADDR': ip,
        'TRIVAMVIR_PROTECT_BRANCH': '1' if repo.protect_default_branch else '0',
        'TRIVAMVIR_DEFAULT_BRANCH': repo.default_branch,
        'TRIVAMVIR_BLOCK_SECRETS': '1' if repo.block_secret_pushes else '0',
        'TRIVAMVIR_MAX_FILE_MB': str(repo.max_push_file_mb),
    }
    if request.META.get('HTTP_CONTENT_ENCODING'):
        cgi_env['HTTP_CONTENT_ENCODING'] = request.META['HTTP_CONTENT_ENCODING']
    if request.META.get('HTTP_GIT_PROTOCOL'):
        cgi_env['HTTP_GIT_PROTOCOL'] = request.META['HTTP_GIT_PROTOCOL']

    git_backend_bin = getattr(settings, 'GIT_HTTP_BACKEND', '/usr/lib/git-core/git-http-backend')
    proc = subprocess.run(
        [git_backend_bin],
        input=body_bytes,
        capture_output=True,
        env=cgi_env,
        timeout=120,
    )

    if proc.returncode != 0 and not proc.stdout:
        return HttpResponse('Git backend error.', status=500, content_type='text/plain')

    raw_out = proc.stdout
    if b'\r\n\r\n' in raw_out:
        header_bytes, payload_bytes = raw_out.split(b'\r\n\r\n', 1)
    elif b'\n\n' in raw_out:
        header_bytes, payload_bytes = raw_out.split(b'\n\n', 1)
    else:
        return HttpResponse('Malformed Git CGI response.', status=500, content_type='text/plain')

    status_code = 200
    headers = {}
    for header_line in header_bytes.decode('latin-1').splitlines():
        if ':' not in header_line:
            continue
        k, v = header_line.split(':', 1)
        k_lower = k.strip().lower()
        val = v.strip()
        if k_lower == 'status':
            try:
                status_code = int(val.split()[0])
            except (ValueError, IndexError):
                status_code = 200
        else:
            headers[k.strip()] = val

    token.last_used_at = timezone.now()
    token.save(update_fields=['last_used_at'])

    if request.method == 'POST' and status_code == 200:
        action_name = 'git.push' if is_push else 'git.pull'
        _audit(
            action_name,
            request,
            repository=repo,
            actor=token.user,
            details=f'token={token.token_prefix} bytes={len(body_bytes)} branches={",".join(list_branches(repo_path))}',
        )
        if is_push:
            repo.updated_at = timezone.now()
            repo.save(update_fields=['updated_at'])

    response = HttpResponse(payload_bytes, status=status_code, content_type=headers.pop('Content-Type', 'application/octet-stream'))
    for hk, hv in headers.items():
        if hk.lower() != 'content-length':
            response[hk] = hv
    return response


def _build_clone_url(request, slug: str) -> str:
    return request.build_absolute_uri(reverse('repo:git-root', kwargs={'slug': slug}))


@superuser_required
def repo_list(request):
    """List repositories and allow superusers to initialize new bare Git repositories."""
    form_error = ''
    if request.method == 'POST':
        name = (request.POST.get('name') or '').strip()
        slug = (request.POST.get('slug') or name.lower().replace(' ', '-')).strip()
        description = (request.POST.get('description') or '').strip()
        default_branch = (request.POST.get('default_branch') or 'main').strip() or 'main'
        protect_default_branch = request.POST.get('protect_default_branch') == 'on'
        block_secret_pushes = request.POST.get('block_secret_pushes') == 'on'

        if not name:
            form_error = 'Repository name is required.'
        else:
            try:
                validate_repo_slug(slug)
                validate_branch_name(default_branch)
            except ValidationError as exc:
                form_error = '; '.join(exc.messages)

        if not form_error and Repository.objects.filter(slug=slug).exists():
            form_error = f'A repository with slug "{slug}" already exists.'

        if not form_error:
            repo = Repository.objects.create(
                name=name,
                slug=slug,
                description=description,
                default_branch=default_branch,
                owner=request.user,
                protect_default_branch=protect_default_branch,
                block_secret_pushes=block_secret_pushes,
            )
            ensure_bare_repo(repo.slug, repo.default_branch)
            _audit('repo.created', request, repository=repo, actor=request.user, details=f'default_branch={default_branch}')
            messages.success(request, f'Repository "{repo.slug}" created.')
            return redirect('repo:detail', slug=repo.slug)

    repos = []
    for repo in Repository.objects.select_related('owner').all():
        repo_path = get_bare_repo_path(repo.slug)
        branches = list_branches(repo_path)
        latest_commit = None
        if branches:
            ref = repo.default_branch if repo.default_branch in branches else branches[0]
            commits = get_commits(repo_path, ref, limit=1)
            latest_commit = commits[0] if commits else None
        repos.append({
            'repo': repo,
            'branches': branches,
            'latest_commit': latest_commit,
            'clone_url': _build_clone_url(request, repo.slug),
        })

    return render(
        request,
        'repo/repo_list.html',
        {
            'repos': repos,
            'form_error': form_error,
        },
    )


@superuser_required
def git_root_redirect(request, slug: str):
    return redirect('repo:detail', slug=slug)


def _render_repo_tree_or_blob(request, slug: str, subpath: str = ''):
    repo = get_object_or_404(Repository, slug=slug)
    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)
    branches = list_branches(repo_path)
    requested_ref = request.GET.get('ref')
    current_ref = resolve_ref(repo_path, requested_ref, repo.default_branch)
    clean_sub = normalize_subpath(subpath)
    clone_url = _build_clone_url(request, repo.slug)

    entries = []
    blob_text = None
    blob_binary = False
    blob_size = 0
    is_blob_view = False
    readme_text = None
    latest_commit = None
    commit_count = 0

    if current_ref:
        commits = get_commits(repo_path, current_ref, limit=50)
        commit_count = len(commits)
        latest_commit = commits[0] if commits else None

        if clean_sub:
            blob_text, blob_binary, blob_size = get_blob_content(repo_path, current_ref, clean_sub)
            if blob_text is not None or blob_binary:
                is_blob_view = True
            else:
                entries = get_tree_entries(repo_path, current_ref, clean_sub)
                if not entries:
                    raise Http404('Path not found in repository.')
        else:
            entries = get_tree_entries(repo_path, current_ref, '')
            for entry in entries:
                if entry.kind == 'blob' and entry.name.lower() == 'readme.md':
                    readme_text, is_bin, _ = get_blob_content(repo_path, current_ref, entry.path)
                    if is_bin:
                        readme_text = None
                    break

    breadcrumbs = []
    if clean_sub:
        acc = []
        for part in clean_sub.split('/'):
            acc.append(part)
            breadcrumbs.append({'name': part, 'path': '/'.join(acc)})

    return render(
        request,
        'repo/repo_detail.html',
        {
            'repo': repo,
            'branches': branches,
            'current_ref': current_ref,
            'clean_sub': clean_sub,
            'breadcrumbs': breadcrumbs,
            'entries': entries,
            'is_blob_view': is_blob_view,
            'blob_text': blob_text,
            'blob_binary': blob_binary,
            'blob_size': blob_size,
            'readme_text': readme_text,
            'latest_commit': latest_commit,
            'commit_count': commit_count,
            'clone_url': clone_url,
            'active_tab': 'code',
        },
    )


@superuser_required
def repo_detail(request, slug: str):
    return _render_repo_tree_or_blob(request, slug, '')


@superuser_required
def repo_tree(request, slug: str, subpath: str):
    return _render_repo_tree_or_blob(request, slug, subpath)


@superuser_required
def repo_raw(request, slug: str, subpath: str):
    repo = get_object_or_404(Repository, slug=slug)
    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)
    current_ref = resolve_ref(repo_path, request.GET.get('ref'), repo.default_branch)
    if not current_ref:
        raise Http404('Empty repository.')
    clean_path = normalize_subpath(subpath)
    if not clean_path:
        raise Http404('File not found.')
    res = subprocess.run(
        ['git', '-C', str(repo_path), 'cat-file', 'blob', f'{current_ref}:{clean_path}'],
        capture_output=True,
        timeout=15,
    )
    if res.returncode != 0:
        raise Http404('File not found.')
    resp = HttpResponse(res.stdout, content_type='text/plain; charset=utf-8')
    resp['X-Content-Type-Options'] = 'nosniff'
    return resp


@superuser_required
def repo_commits(request, slug: str):
    repo = get_object_or_404(Repository, slug=slug)
    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)
    branches = list_branches(repo_path)
    current_ref = resolve_ref(repo_path, request.GET.get('ref'), repo.default_branch)
    commits = get_commits(repo_path, current_ref, limit=60) if current_ref else []
    return render(
        request,
        'repo/repo_commits.html',
        {
            'repo': repo,
            'branches': branches,
            'current_ref': current_ref,
            'commits': commits,
            'active_tab': 'commits',
        },
    )


@superuser_required
def repo_commit_detail(request, slug: str, sha: str):
    repo = get_object_or_404(Repository, slug=slug)
    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)
    summary, diff_text = get_commit_detail(repo_path, sha)
    if summary is None:
        raise Http404('Commit not found.')
    diff_lines = diff_text.splitlines()
    return render(
        request,
        'repo/repo_commit_detail.html',
        {
            'repo': repo,
            'commit': summary,
            'diff_lines': diff_lines,
            'active_tab': 'commits',
        },
    )


@superuser_required
def repo_settings(request, slug: str):
    repo = get_object_or_404(Repository, slug=slug)
    repo_path = ensure_bare_repo(repo.slug, repo.default_branch)
    branches = list_branches(repo_path)
    error = ''

    if request.method == 'POST':
        action = request.POST.get('action', 'save')
        if action == 'delete':
            confirm_slug = (request.POST.get('confirm_slug') or '').strip()
            if confirm_slug != repo.slug:
                error = f'Type "{repo.slug}" to confirm repository deletion.'
            else:
                slug_deleted = repo.slug
                delete_bare_repo(repo.slug)
                _audit('repo.deleted', request, repository=None, actor=request.user, details=f'slug={slug_deleted}')
                repo.delete()
                messages.success(request, f'Repository "{slug_deleted}" deleted.')
                return redirect('repo:list')
        else:
            name = (request.POST.get('name') or repo.name).strip()
            description = (request.POST.get('description') or '').strip()
            default_branch = (request.POST.get('default_branch') or repo.default_branch).strip()
            protect_default_branch = request.POST.get('protect_default_branch') == 'on'
            block_secret_pushes = request.POST.get('block_secret_pushes') == 'on'
            is_archived = request.POST.get('is_archived') == 'on'
            try:
                max_push_file_mb = max(0, int(request.POST.get('max_push_file_mb') or '25'))
                validate_branch_name(default_branch)
            except (ValueError, ValidationError) as exc:
                error = str(exc)

            if not error:
                repo.name = name or repo.name
                repo.description = description
                repo.default_branch = default_branch
                repo.protect_default_branch = protect_default_branch
                repo.block_secret_pushes = block_secret_pushes
                repo.is_archived = is_archived
                repo.max_push_file_mb = max_push_file_mb
                repo.save()
                sync_default_branch_head(repo.slug, repo.default_branch)
                _audit(
                    'repo.settings_updated',
                    request,
                    repository=repo,
                    actor=request.user,
                    details=(
                        f'branch={default_branch} protect={protect_default_branch} '
                        f'secrets={block_secret_pushes} archived={is_archived} max_mb={max_push_file_mb}'
                    ),
                )
                messages.success(request, 'Repository security settings saved.')
                return redirect('repo:settings', slug=repo.slug)

    return render(
        request,
        'repo/repo_settings.html',
        {
            'repo': repo,
            'branches': branches,
            'error': error,
            'active_tab': 'settings',
        },
    )


@superuser_required
@never_cache
def token_list(request):
    """Manage GitHub-style Personal Access Tokens (PATs) for staff pulls & superuser pushes."""
    from users.models import User

    created_raw_token = None
    created_token_obj = None
    error = ''

    if request.method == 'POST':
        name = (request.POST.get('name') or '').strip()
        scope = request.POST.get('scope', PersonalAccessToken.SCOPE_READ)
        target_user_id = request.POST.get('target_user') or str(request.user.pk)
        expiry_days_raw = request.POST.get('expiry_days', '30')

        target_user = User.objects.filter(pk=target_user_id, is_active=True).first()
        if not name:
            error = 'Token name is required.'
        elif not target_user or not (target_user.is_superuser or target_user.is_staff):
            error = 'Tokens can only be issued to active staff or superuser accounts.'
        elif scope == PersonalAccessToken.SCOPE_WRITE and not target_user.is_superuser:
            error = 'Only Django superusers can be issued write/push tokens. Staff accounts are read/pull only.'
        elif scope not in (PersonalAccessToken.SCOPE_READ, PersonalAccessToken.SCOPE_WRITE):
            error = 'Invalid token scope.'
        else:
            expires_at = None
            if expiry_days_raw != 'never':
                try:
                    days = int(expiry_days_raw)
                    if days > 0:
                        expires_at = timezone.now() + timedelta(days=days)
                except ValueError:
                    expires_at = timezone.now() + timedelta(days=30)

            created_token_obj, created_raw_token = PersonalAccessToken.issue_token(
                user=target_user,
                name=name,
                scope=scope,
                expires_at=expires_at,
            )
            _audit(
                'token.created',
                request,
                actor=request.user,
                details=f'target={target_user.email} prefix={created_token_obj.token_prefix} scope={scope}',
            )

    tokens = PersonalAccessToken.objects.select_related('user').all()
    eligible_users = User.objects.filter(is_active=True).filter(is_superuser=True) | User.objects.filter(
        is_active=True, is_staff=True
    )
    eligible_users = eligible_users.distinct().order_by('-is_superuser', 'email')

    resp = render(
        request,
        'repo/tokens.html',
        {
            'tokens': tokens,
            'eligible_users': eligible_users,
            'created_raw_token': created_raw_token,
            'created_token_obj': created_token_obj,
            'error': error,
        },
    )
    resp['Cache-Control'] = 'no-store'
    return resp


@superuser_required
@require_POST
def token_revoke(request, token_id: int):
    token = get_object_or_404(PersonalAccessToken, pk=token_id)
    if not token.is_revoked:
        token.revoked_at = timezone.now()
        token.save(update_fields=['revoked_at'])
        _audit(
            'token.revoked',
            request,
            actor=request.user,
            details=f'prefix={token.token_prefix} owner={token.user.email}',
        )
        messages.success(request, f'Revoked token "{token.name}" ({token.token_prefix}...).')
    return redirect('repo:tokens')


@superuser_required
def audit_log(request):
    action_filter = (request.GET.get('action') or '').strip()
    logs = RepoAuditLog.objects.select_related('actor', 'repository').all()
    if action_filter:
        logs = logs.filter(action=action_filter)
    actions = list(RepoAuditLog.objects.values_list('action', flat=True).distinct().order_by('action'))
    return render(
        request,
        'repo/audit_log.html',
        {
            'logs': logs[:200],
            'actions': actions,
            'action_filter': action_filter,
        },
    )
