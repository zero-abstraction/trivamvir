"""Safe subprocess helpers for managing bare Git repositories and inspecting trees/commits."""

from dataclasses import dataclass
import os
from pathlib import Path
import shutil
import stat
import subprocess

from django.conf import settings

from .models import validate_repo_slug


PRE_RECEIVE_HOOK_SCRIPT = r"""#!/usr/bin/env python3
import os
import re
import subprocess
import sys

ZERO_SHA = '0' * 40
PROTECT_BRANCH = os.environ.get('TRIVAMVIR_PROTECT_BRANCH', '1') == '1'
DEFAULT_BRANCH = os.environ.get('TRIVAMVIR_DEFAULT_BRANCH', 'main')
BLOCK_SECRETS = os.environ.get('TRIVAMVIR_BLOCK_SECRETS', '1') == '1'
MAX_FILE_MB = int(os.environ.get('TRIVAMVIR_MAX_FILE_MB', '25') or '25')

SECRET_PATTERNS = [
    ('Private key block', re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----')),
    ('Azure access key', re.compile(r'(?i)\baccesskey=[A-Za-z0-9+/]{24,}={0,2}')),
    ('AWS access key ID', re.compile(r'\bAKIA[0-9A-Z]{16}\b')),
    ('GitHub personal access token', re.compile(r'\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b')),
    ('Razorpay live secret/key', re.compile(r'\brzp_live_[A-Za-z0-9]{10,}\b')),
    ('Trivamvir access token', re.compile(r'\btrv_pat_[A-Za-z0-9_-]{20,}\b')),
]
IGNORED_PLACEHOLDER_SECRETS = {'AKIAIOSFODNN7EXAMPLE'}


def run_git(*args):
    return subprocess.run(
        ['git', *args],
        capture_output=True,
        text=True,
        errors='replace',
    )


def main():
    updates = [line.strip().split() for line in sys.stdin if line.strip()]
    for parts in updates:
        if len(parts) != 3:
            continue
        old_sha, new_sha, ref_name = parts

        if PROTECT_BRANCH and ref_name == f'refs/heads/{DEFAULT_BRANCH}':
            if new_sha == ZERO_SHA:
                print(
                    f'[Trivamvir Branch Protection] Deleting default branch "{DEFAULT_BRANCH}" is blocked.',
                    file=sys.stderr,
                )
                return 1
            if old_sha != ZERO_SHA:
                anc = subprocess.run(
                    ['git', 'merge-base', '--is-ancestor', old_sha, new_sha],
                    capture_output=True,
                )
                if anc.returncode != 0:
                    print(
                        f'[Trivamvir Branch Protection] Non-fast-forward / force push to "{DEFAULT_BRANCH}" is blocked.',
                        file=sys.stderr,
                    )
                    return 1

        if new_sha == ZERO_SHA or (not BLOCK_SECRETS and MAX_FILE_MB <= 0):
            continue

        if old_sha == ZERO_SHA:
            rev_args = ['rev-list', new_sha, '--not', '--all']
        else:
            rev_args = ['rev-list', f'{old_sha}..{new_sha}']

        commits_res = run_git(*rev_args)
        if commits_res.returncode != 0:
            continue

        max_bytes = MAX_FILE_MB * 1024 * 1024
        for commit_sha in commits_res.stdout.splitlines():
            commit_sha = commit_sha.strip()
            if not commit_sha:
                continue

            if MAX_FILE_MB > 0:
                files_res = run_git('diff-tree', '--no-commit-id', '--name-only', '-r', '--root', commit_sha)
                for rel_path in files_res.stdout.splitlines():
                    rel_path = rel_path.strip()
                    if not rel_path:
                        continue
                    size_res = run_git('cat-file', '-s', f'{commit_sha}:{rel_path}')
                    if size_res.returncode == 0:
                        try:
                            blob_bytes = int(size_res.stdout.strip())
                            if blob_bytes > max_bytes:
                                print(
                                    f'[Trivamvir Push Guard] "{rel_path}" ({blob_bytes // (1024 * 1024)} MB) exceeds {MAX_FILE_MB} MB limit.',
                                    file=sys.stderr,
                                )
                                return 1
                        except ValueError:
                            pass

            if BLOCK_SECRETS:
                diff_res = run_git('diff-tree', '-p', '--root', '--unified=0', commit_sha)
                current_file = '<unknown>'
                for line in diff_res.stdout.splitlines():
                    if line.startswith('+++ b/'):
                        current_file = line[6:]
                    elif line.startswith('+') and not line.startswith('+++'):
                        added_text = line[1:]
                        for label, pattern in SECRET_PATTERNS:
                            match = pattern.search(added_text)
                            if match and match.group(0) not in IGNORED_PLACEHOLDER_SECRETS:
                                print(
                                    f'[Trivamvir Push Protection] Blocked {label} detected in "{current_file}" (commit {commit_sha[:8]}). Remove the secret before pushing.',
                                    file=sys.stderr,
                                )
                                return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
"""


@dataclass
class TreeEntry:
    mode: str
    kind: str  # 'tree' | 'blob'
    sha: str
    size: int | None
    name: str
    path: str


@dataclass
class CommitSummary:
    sha: str
    short_sha: str
    author_name: str
    author_email: str
    authored_date: str
    subject: str


def get_repos_root() -> Path:
    root = Path(getattr(settings, 'GIT_REPOS_ROOT', Path(settings.BASE_DIR) / 'git_repos'))
    root.mkdir(parents=True, exist_ok=True)
    return root


def get_bare_repo_path(slug: str) -> Path:
    validate_repo_slug(slug)
    root = get_repos_root().resolve()
    target = (root / f'{slug}.git').resolve()
    if target.parent != root:
        raise ValueError('Invalid repository path.')
    return target


def _run_git(repo_path: Path, args: list[str], timeout: int = 10) -> subprocess.CompletedProcess:
    return subprocess.run(
        ['git', '-C', str(repo_path), *args],
        capture_output=True,
        text=True,
        errors='replace',
        timeout=timeout,
    )


def install_pre_receive_hook(repo_path: Path) -> None:
    hooks_dir = repo_path / 'hooks'
    hooks_dir.mkdir(parents=True, exist_ok=True)
    hook_path = hooks_dir / 'pre-receive'
    hook_path.write_text(PRE_RECEIVE_HOOK_SCRIPT, encoding='utf-8')
    mode = hook_path.stat().st_mode
    hook_path.chmod(mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)


def ensure_bare_repo(slug: str, default_branch: str = 'main') -> Path:
    repo_path = get_bare_repo_path(slug)
    if not (repo_path / 'HEAD').is_file():
        repo_path.mkdir(parents=True, exist_ok=True)
        res = subprocess.run(
            ['git', 'init', '--bare', '--initial-branch', default_branch, str(repo_path)],
            capture_output=True,
            text=True,
        )
        if res.returncode != 0:
            subprocess.run(['git', 'init', '--bare', str(repo_path)], check=True, capture_output=True)
            _run_git(repo_path, ['symbolic-ref', 'HEAD', f'refs/heads/{default_branch}'])
        _run_git(repo_path, ['config', 'http.receivepack', 'true'])
        _run_git(repo_path, ['config', 'receive.denyNonFastForwards', 'false'])
        _run_git(repo_path, ['config', 'receive.denyDeletes', 'false'])
    install_pre_receive_hook(repo_path)
    return repo_path


def sync_default_branch_head(slug: str, default_branch: str) -> None:
    repo_path = get_bare_repo_path(slug)
    if repo_path.is_dir():
        _run_git(repo_path, ['symbolic-ref', 'HEAD', f'refs/heads/{default_branch}'])


def delete_bare_repo(slug: str) -> None:
    repo_path = get_bare_repo_path(slug)
    if repo_path.is_dir():
        shutil.rmtree(repo_path)


def list_branches(repo_path: Path) -> list[str]:
    if not repo_path.is_dir():
        return []
    res = _run_git(repo_path, ['for-each-ref', '--format=%(refname:short)', 'refs/heads/'])
    if res.returncode != 0:
        return []
    return [line.strip() for line in res.stdout.splitlines() if line.strip()]


def resolve_ref(repo_path: Path, requested_ref: str | None, default_branch: str) -> str | None:
    branches = list_branches(repo_path)
    if not branches:
        return None
    if requested_ref:
        clean_ref = requested_ref.strip()
        if clean_ref and not clean_ref.startswith('-'):
            check = _run_git(repo_path, ['rev-parse', '--verify', '--quiet', clean_ref])
            if check.returncode == 0:
                return clean_ref
    if default_branch in branches:
        return default_branch
    return branches[0]


def normalize_subpath(subpath: str | None) -> str:
    if not subpath:
        return ''
    parts = [p for p in subpath.strip('/').split('/') if p and p not in ('.', '..')]
    return '/'.join(parts)


def get_tree_entries(repo_path: Path, ref: str, subpath: str = '') -> list[TreeEntry]:
    clean_sub = normalize_subpath(subpath)
    spec = f'{ref}:{clean_sub}' if clean_sub else ref
    res = _run_git(repo_path, ['ls-tree', '-l', spec])
    if res.returncode != 0:
        return []

    entries: list[TreeEntry] = []
    for line in res.stdout.splitlines():
        if '\t' not in line:
            continue
        meta_part, name = line.split('\t', 1)
        tokens = meta_part.split()
        if len(tokens) < 4:
            continue
        mode, kind, sha, size_raw = tokens[0], tokens[1], tokens[2], tokens[3]
        size = int(size_raw) if size_raw.isdigit() else None
        full_path = f'{clean_sub}/{name}' if clean_sub else name
        entries.append(TreeEntry(mode=mode, kind=kind, sha=sha, size=size, name=name, path=full_path))

    entries.sort(key=lambda e: (0 if e.kind == 'tree' else 1, e.name.lower()))
    return entries


def get_blob_content(repo_path: Path, ref: str, file_path: str, max_bytes: int = 512 * 1024):
    clean_path = normalize_subpath(file_path)
    if not clean_path:
        return None, False, 0
    spec = f'{ref}:{clean_path}'
    type_res = _run_git(repo_path, ['cat-file', '-t', spec])
    if type_res.returncode != 0 or type_res.stdout.strip() != 'blob':
        return None, False, 0

    size_res = _run_git(repo_path, ['cat-file', '-s', spec])
    total_size = int(size_res.stdout.strip()) if size_res.returncode == 0 and size_res.stdout.strip().isdigit() else 0

    raw_res = subprocess.run(
        ['git', '-C', str(repo_path), 'cat-file', 'blob', spec],
        capture_output=True,
        timeout=10,
    )
    if raw_res.returncode != 0:
        return None, False, 0

    raw_bytes = raw_res.stdout
    if len(raw_bytes) > max_bytes:
        return f'File preview truncated ({len(raw_bytes):,} bytes total). Download raw file to inspect.', False, total_size
    if b'\x00' in raw_bytes[:8192]:
        return None, True, total_size
    return raw_bytes.decode('utf-8', errors='replace'), False, total_size


def get_commits(repo_path: Path, ref: str, limit: int = 40) -> list[CommitSummary]:
    fmt = '%H%x1f%h%x1f%an%x1f%ae%x1f%ci%x1f%s'
    res = _run_git(repo_path, ['log', f'-n{limit}', f'--format={fmt}', ref])
    if res.returncode != 0:
        return []
    commits: list[CommitSummary] = []
    for line in res.stdout.splitlines():
        parts = line.split('\x1f')
        if len(parts) != 6:
            continue
        commits.append(
            CommitSummary(
                sha=parts[0],
                short_sha=parts[1],
                author_name=parts[2],
                author_email=parts[3],
                authored_date=parts[4][:19],
                subject=parts[5],
            )
        )
    return commits


def get_commit_detail(repo_path: Path, sha: str):
    if not sha or sha.startswith('-'):
        return None, ''
    fmt = '%H%x1f%h%x1f%an%x1f%ae%x1f%ci%x1f%s'
    meta_res = _run_git(repo_path, ['show', '-s', f'--format={fmt}', sha])
    if meta_res.returncode != 0:
        return None, ''
    parts = meta_res.stdout.strip().split('\x1f')
    if len(parts) != 6:
        return None, ''
    summary = CommitSummary(
        sha=parts[0],
        short_sha=parts[1],
        author_name=parts[2],
        author_email=parts[3],
        authored_date=parts[4][:19],
        subject=parts[5],
    )
    diff_res = _run_git(repo_path, ['show', '--format=', '--root', '--stat', '--patch', sha])
    return summary, diff_res.stdout[:250_000]
