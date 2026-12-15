from django.contrib import admin

from .models import PersonalAccessToken, RepoAuditLog, Repository


@admin.register(Repository)
class RepositoryAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'slug',
        'name',
        'default_branch',
        'owner',
        'protect_default_branch',
        'block_secret_pushes',
        'is_archived',
        'updated_at',
    )
    list_filter = ('is_archived', 'protect_default_branch', 'block_secret_pushes')
    search_fields = ('name', 'slug', 'description', 'owner__email', 'owner__username')


@admin.register(PersonalAccessToken)
class PersonalAccessTokenAdmin(admin.ModelAdmin):
    list_display = (
        'id',
        'name',
        'user',
        'token_prefix',
        'scope',
        'expires_at',
        'revoked_at',
        'last_used_at',
    )
    list_filter = ('scope', 'revoked_at', 'expires_at')
    search_fields = ('name', 'token_prefix', 'user__email', 'user__username')
    readonly_fields = ('token_prefix', 'token_hash', 'last_used_at', 'created_at')


@admin.register(RepoAuditLog)
class RepoAuditLogAdmin(admin.ModelAdmin):
    list_display = ('id', 'created_at', 'action', 'repository', 'actor', 'ip_address')
    list_filter = ('action', 'created_at')
    search_fields = ('action', 'details', 'repository__slug', 'actor__email', 'ip_address')
    readonly_fields = ('created_at',)
