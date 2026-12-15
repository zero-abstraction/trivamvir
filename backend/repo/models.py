import hashlib
import re
import secrets

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone


VALID_REPO_SLUG_RE = re.compile(r'^[a-z0-9][a-z0-9._-]{0,99}$')
VALID_BRANCH_RE = re.compile(r'^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$')


def validate_repo_slug(value: str) -> None:
    if not VALID_REPO_SLUG_RE.match(value) or '..' in value or value.endswith('.git'):
        raise ValidationError(
            'Slug must start with lowercase letter/digit, contain only a-z, 0-9, ., _, -, and not end with .git.'
        )


def validate_branch_name(value: str) -> None:
    if not VALID_BRANCH_RE.match(value) or '..' in value or '//' in value or value.endswith('/'):
        raise ValidationError('Invalid branch name.')


class Repository(models.Model):
    """Git repository managed by Trivamvir Repo with security guardrails."""

    name = models.CharField(max_length=100)
    slug = models.SlugField(
        max_length=100,
        unique=True,
        validators=[validate_repo_slug],
    )
    description = models.TextField(blank=True)
    default_branch = models.CharField(
        max_length=80,
        default='main',
        validators=[validate_branch_name],
    )
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='git_repositories',
    )

    # GitHub-grade repository security policies
    is_archived = models.BooleanField(default=False)
    protect_default_branch = models.BooleanField(
        default=True,
        help_text='Block force pushes and deletion on the default branch.',
    )
    block_secret_pushes = models.BooleanField(
        default=True,
        help_text='Scan incoming commits for private keys, cloud access keys, and API tokens.',
    )
    max_push_file_mb = models.PositiveIntegerField(
        default=25,
        help_text='Reject pushed blobs larger than this size in MB (0 disables limit).',
    )

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = 'Repositories'
        ordering = ['slug']

    def __str__(self):
        return self.slug


class PersonalAccessToken(models.Model):
    """Hashed scoped Personal Access Token for Git HTTP clone/pull/push."""

    SCOPE_READ = 'read'
    SCOPE_WRITE = 'write'
    SCOPE_CHOICES = [
        (SCOPE_READ, 'Read / Pull only'),
        (SCOPE_WRITE, 'Read & Push (Superusers only)'),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='git_tokens',
    )
    name = models.CharField(max_length=100)
    token_prefix = models.CharField(max_length=20)
    token_hash = models.CharField(max_length=64, unique=True, db_index=True)
    scope = models.CharField(
        max_length=16,
        choices=SCOPE_CHOICES,
        default=SCOPE_READ,
    )
    expires_at = models.DateTimeField(null=True, blank=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    @staticmethod
    def hash_raw_token(raw_token: str) -> str:
        return hashlib.sha256(raw_token.encode('utf-8')).hexdigest()

    @classmethod
    def issue_token(cls, user, name: str, scope: str, expires_at=None):
        if scope == cls.SCOPE_WRITE and not user.is_superuser:
            raise ValueError('Only Django superusers can hold push-scoped tokens.')
        raw_token = f'trv_pat_{secrets.token_urlsafe(32)}'
        instance = cls.objects.create(
            user=user,
            name=name.strip(),
            token_prefix=raw_token[:16],
            token_hash=cls.hash_raw_token(raw_token),
            scope=scope,
            expires_at=expires_at,
        )
        return instance, raw_token

    @property
    def is_revoked(self) -> bool:
        return self.revoked_at is not None

    @property
    def is_expired(self) -> bool:
        return self.expires_at is not None and timezone.now() >= self.expires_at

    @property
    def is_active(self) -> bool:
        return not self.is_revoked and not self.is_expired

    def allows_push(self) -> bool:
        return (
            self.is_active
            and self.scope == self.SCOPE_WRITE
            and self.user.is_active
            and self.user.is_superuser
        )

    def allows_pull(self) -> bool:
        return (
            self.is_active
            and self.user.is_active
            and (self.user.is_superuser or self.user.is_staff)
        )

    def __str__(self):
        return f'{self.user.email} - {self.name} ({self.scope})'


class RepoAuditLog(models.Model):
    """Immutable-style security audit trail for Git & repository actions."""

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='repo_audit_logs',
    )
    repository = models.ForeignKey(
        Repository,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    action = models.CharField(max_length=64, db_index=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)
    details = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        repo_label = self.repository.slug if self.repository else 'global'
        return f'[{self.action}] {repo_label}'
