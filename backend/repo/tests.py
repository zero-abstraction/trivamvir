from datetime import timedelta
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
from urllib.parse import urlparse

from django.core.cache import cache
from django.test import LiveServerTestCase, TestCase, override_settings
from django.utils import timezone

from users.models import User

from .models import PersonalAccessToken, RepoAuditLog, Repository


class RepoAccessControlAndUITests(TestCase):
    def setUp(self):
        self.tmpdir = tempfile.mkdtemp(prefix='trivamvir_repo_ui_')
        self.override = override_settings(GIT_REPOS_ROOT=Path(self.tmpdir))
        self.override.enable()

        self.player = User.objects.create_user(
            email='player_repo@example.com',
            username='playerrepo',
            password='Password123!',
        )
        self.staff = User.objects.create_user(
            email='staff_repo@example.com',
            username='staffrepo',
            password='Password123!',
            is_staff=True,
            is_superuser=False,
        )
        self.superuser = User.objects.create_superuser(
            email='super_repo@example.com',
            username='superrepo',
            password='Password123!',
            must_change_password=False,
        )

    def tearDown(self):
        self.override.disable()
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def test_repo_web_ui_is_strictly_superuser_only(self):
        # Anonymous redirects to admin login
        anon = self.client.get('/repo/')
        self.assertEqual(anon.status_code, 302)
        self.assertIn('/admin/login/', anon['Location'])

        # Regular user gets 403
        self.client.force_login(self.player)
        self.assertEqual(self.client.get('/repo/').status_code, 403)
        self.assertEqual(self.client.get('/repo/tokens/').status_code, 403)
        self.assertEqual(self.client.get('/repo/audit/').status_code, 403)

        # Staff (non-superuser) ALSO gets 403 on Web UI
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get('/repo/').status_code, 403)
        self.assertEqual(self.client.get('/repo/tokens/').status_code, 403)

        # Superuser gets 200 and can create repo + issue tokens
        self.client.force_login(self.superuser)
        list_resp = self.client.get('/repo/')
        self.assertEqual(list_resp.status_code, 200)
        self.assertContains(list_resp, 'Trivamvir Code')

        create_resp = self.client.post(
            '/repo/',
            {
                'name': 'Trivamvir Core',
                'slug': 'trivamvir-core',
                'description': 'Main repo',
                'default_branch': 'main',
                'protect_default_branch': 'on',
                'block_secret_pushes': 'on',
            },
        )
        self.assertEqual(create_resp.status_code, 302)
        self.assertTrue(Repository.objects.filter(slug='trivamvir-core').exists())
        self.assertTrue((Path(self.tmpdir) / 'trivamvir-core.git' / 'HEAD').is_file())

    def test_staff_cannot_receive_write_token(self):
        self.client.force_login(self.superuser)
        resp = self.client.post(
            '/repo/tokens/',
            {
                'name': 'Bad Staff Write Token',
                'target_user': self.staff.pk,
                'scope': 'write',
                'expiry_days': '30',
            },
        )
        self.assertEqual(resp.status_code, 200)
        self.assertContains(resp, 'Only Django superusers can be issued write/push tokens')
        self.assertEqual(PersonalAccessToken.objects.filter(user=self.staff).count(), 0)


class GitSmartHTTPIntegrationTests(LiveServerTestCase):
    def setUp(self):
        cache.clear()
        self.tmpdir = tempfile.mkdtemp(prefix='trivamvir_git_live_')
        self.repos_root = Path(self.tmpdir) / 'bare_repos'
        self.repos_root.mkdir(parents=True, exist_ok=True)
        self.override = override_settings(GIT_REPOS_ROOT=self.repos_root)
        self.override.enable()

        self.player = User.objects.create_user(
            email='player_git@example.com',
            username='playergit',
            password='Password123!',
        )
        self.staff = User.objects.create_user(
            email='staff_git@example.com',
            username='staffgit',
            password='Password123!',
            is_staff=True,
            is_superuser=False,
        )
        self.superuser = User.objects.create_superuser(
            email='super_git@example.com',
            username='supergit',
            password='Password123!',
            must_change_password=False,
        )

        self.repo = Repository.objects.create(
            name='Trivamvir',
            slug='trivamvir',
            description='Production codebase',
            default_branch='main',
            owner=self.superuser,
            protect_default_branch=True,
            block_secret_pushes=True,
        )

        self.super_write_pat, self.super_write_raw = PersonalAccessToken.issue_token(
            user=self.superuser,
            name='Superuser Write',
            scope=PersonalAccessToken.SCOPE_WRITE,
        )
        self.super_read_pat, self.super_read_raw = PersonalAccessToken.issue_token(
            user=self.superuser,
            name='Superuser Read',
            scope=PersonalAccessToken.SCOPE_READ,
        )
        self.staff_read_pat, self.staff_read_raw = PersonalAccessToken.issue_token(
            user=self.staff,
            name='Staff Read',
            scope=PersonalAccessToken.SCOPE_READ,
        )
        self.player_pat, self.player_raw = PersonalAccessToken.issue_token(
            user=self.player,
            name='Player Token',
            scope=PersonalAccessToken.SCOPE_READ,
        )

    def tearDown(self):
        cache.clear()
        self.override.disable()
        shutil.rmtree(self.tmpdir, ignore_errors=True)

    def _remote_url(self, username: str | None = None, secret: str | None = None) -> str:
        parsed = urlparse(self.live_server_url)
        if username is not None and secret is not None:
            return f'{parsed.scheme}://{username}:{secret}@{parsed.netloc}/repo/{self.repo.slug}.git'
        return f'{parsed.scheme}://{parsed.netloc}/repo/{self.repo.slug}.git'

    def _run_git(self, cwd: Path, *args: str) -> subprocess.CompletedProcess:
        env = {
            **os.environ,
            'GIT_TERMINAL_PROMPT': '0',
            'GIT_AUTHOR_NAME': 'Test User',
            'GIT_AUTHOR_EMAIL': 'test@trivamvir.tech',
            'GIT_COMMITTER_NAME': 'Test User',
            'GIT_COMMITTER_EMAIL': 'test@trivamvir.tech',
        }
        return subprocess.run(
            ['git', *args],
            cwd=str(cwd),
            capture_output=True,
            text=True,
            env=env,
            timeout=30,
        )

    def test_real_git_push_pull_role_enforcement_and_security_guards(self):
        work_super = Path(self.tmpdir) / 'work_super'
        work_super.mkdir()
        self.assertEqual(self._run_git(work_super, 'init', '-b', 'main').returncode, 0)
        (work_super / 'README.md').write_text('# Trivamvir\nHello world\n', encoding='utf-8')
        (work_super / 'app.py').write_text('print("hello trivamvir")\n', encoding='utf-8')
        self.assertEqual(self._run_git(work_super, 'add', '.').returncode, 0)
        self.assertEqual(self._run_git(work_super, 'commit', '-m', 'Initial commit').returncode, 0)

        # 1) Password auth is rejected cleanly
        pw_push = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, 'Password123!'),
            'main',
        )
        self.assertNotEqual(pw_push.returncode, 0)

        # 2) Superuser with read-only PAT cannot push
        ro_push = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, self.super_read_raw),
            'main',
        )
        self.assertNotEqual(ro_push.returncode, 0)

        # 3) Staff account cannot push
        staff_push = self._run_git(
            work_super,
            'push',
            self._remote_url(self.staff.username, self.staff_read_raw),
            'main',
        )
        self.assertNotEqual(staff_push.returncode, 0)

        # 4) Superuser with write PAT pushes cleanly
        ok_push = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, self.super_write_raw),
            'main',
        )
        self.assertEqual(ok_push.returncode, 0, ok_push.stderr)
        self.assertTrue(RepoAuditLog.objects.filter(repository=self.repo, action='git.push', actor=self.superuser).exists())

        # 5) Staff account CAN clone and pull
        work_staff = Path(self.tmpdir) / 'work_staff'
        staff_clone = self._run_git(
            Path(self.tmpdir),
            'clone',
            self._remote_url(self.staff.username, self.staff_read_raw),
            str(work_staff),
        )
        self.assertEqual(staff_clone.returncode, 0, staff_clone.stderr)
        self.assertEqual((work_staff / 'README.md').read_text(encoding='utf-8'), '# Trivamvir\nHello world\n')
        self.assertTrue(RepoAuditLog.objects.filter(repository=self.repo, action='git.pull', actor=self.staff).exists())

        # 6) Regular player CANNOT clone/pull even with a token
        work_player = Path(self.tmpdir) / 'work_player'
        player_clone = self._run_git(
            Path(self.tmpdir),
            'clone',
            self._remote_url(self.player.username, self.player_raw),
            str(work_player),
        )
        self.assertNotEqual(player_clone.returncode, 0)

        # 7) Push Protection blocks secret commits
        (work_super / 'leak.txt').write_text('AKIA' + '9999888877776666\n', encoding='utf-8')
        self._run_git(work_super, 'add', 'leak.txt')
        self._run_git(work_super, 'commit', '-m', 'Accidental secret')
        secret_push = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, self.super_write_raw),
            'main',
        )
        self.assertNotEqual(secret_push.returncode, 0)
        self.assertIn('Push Protection', secret_push.stderr)

        # Reset secret commit cleanly, commit safe update, push, and staff pulls it
        self._run_git(work_super, 'reset', '--hard', 'HEAD~1')
        (work_super / 'app.py').write_text('print("v2")\n', encoding='utf-8')
        self._run_git(work_super, 'add', 'app.py')
        self._run_git(work_super, 'commit', '-m', 'Release v2')
        ok_push_v2 = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, self.super_write_raw),
            'main',
        )
        self.assertEqual(ok_push_v2.returncode, 0, ok_push_v2.stderr)

        staff_pull = self._run_git(
            work_staff,
            'pull',
            self._remote_url(self.staff.username, self.staff_read_raw),
            'main',
        )
        self.assertEqual(staff_pull.returncode, 0, staff_pull.stderr)
        self.assertEqual((work_staff / 'app.py').read_text(encoding='utf-8'), 'print("v2")\n')

        # 8) Branch Protection blocks deleting or force-pushing main
        del_branch = self._run_git(
            work_super,
            'push',
            self._remote_url(self.superuser.username, self.super_write_raw),
            ':main',
        )
        self.assertNotEqual(del_branch.returncode, 0)
        self.assertIn('Branch Protection', del_branch.stderr)

        # 9) Revoked or expired token is rejected
        self.staff_read_pat.expires_at = timezone.now() - timedelta(minutes=1)
        self.staff_read_pat.save(update_fields=['expires_at'])
        expired_pull = self._run_git(
            work_staff,
            'pull',
            self._remote_url(self.staff.username, self.staff_read_raw),
            'main',
        )
        self.assertNotEqual(expired_pull.returncode, 0)

        # 10) Superuser Web UI shows the pushed tree and commit diff
        self.client.force_login(self.superuser)
        detail = self.client.get(f'/repo/{self.repo.slug}/')
        self.assertEqual(detail.status_code, 200)
        self.assertContains(detail, 'Release v2')
        self.assertContains(detail, 'app.py')
        blob = self.client.get(f'/repo/{self.repo.slug}/tree/app.py')
        self.assertEqual(blob.status_code, 200)
        self.assertContains(blob, 'print(&quot;v2&quot;)')
