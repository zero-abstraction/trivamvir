"""Custom Django AdminSite restricted strictly to superusers with full DB visibility."""

from django import forms
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm


class SuperuserAdminAuthenticationForm(AdminAuthenticationForm):
    """Reject anyone who is not an active Django superuser at login time."""

    error_messages = {
        **AdminAuthenticationForm.error_messages,
        'invalid_login': (
            'Please enter the email/phone and password for a Django superuser account.'
        ),
    }

    def confirm_login_allowed(self, user):
        if not user.is_active:
            raise forms.ValidationError(
                self.error_messages['inactive'],
                code='inactive',
            )
        if not user.is_superuser:
            raise forms.ValidationError(
                'Only Django superusers can access the admin panel.',
                code='invalid_login',
            )


class SuperuserAdminSite(admin.AdminSite):
    """Django AdminSite accessible exclusively by active superusers."""

    site_header = 'Trivamvir Superuser Admin'
    site_title = 'Trivamvir Admin'
    index_title = 'Database Administration (Superusers Only)'
    login_form = SuperuserAdminAuthenticationForm

    def has_permission(self, request):
        user = getattr(request, 'user', None)
        return bool(user and user.is_active and user.is_superuser)


def register_builtin_models():
    """Ensure Django's built-in tables are also visible and searchable in /admin/."""
    from django.contrib.admin.models import LogEntry
    from django.contrib.auth.models import Permission
    from django.contrib.contenttypes.models import ContentType
    from django.contrib.sessions.models import Session

    if not admin.site.is_registered(Permission):
        class PermissionAdmin(admin.ModelAdmin):
            list_display = ('id', 'name', 'content_type', 'codename')
            list_filter = ('content_type',)
            search_fields = ('name', 'codename', 'content_type__app_label', 'content_type__model')

        admin.site.register(Permission, PermissionAdmin)

    if not admin.site.is_registered(ContentType):
        class ContentTypeAdmin(admin.ModelAdmin):
            list_display = ('id', 'app_label', 'model')
            list_filter = ('app_label',)
            search_fields = ('app_label', 'model')

        admin.site.register(ContentType, ContentTypeAdmin)

    if not admin.site.is_registered(Session):
        class SessionAdmin(admin.ModelAdmin):
            list_display = ('session_key', 'expire_date')
            search_fields = ('session_key',)

        admin.site.register(Session, SessionAdmin)

    if not admin.site.is_registered(LogEntry):
        class LogEntryAdmin(admin.ModelAdmin):
            list_display = ('id', 'action_time', 'user', 'content_type', 'object_repr', 'action_flag')
            list_filter = ('action_flag', 'content_type', 'action_time')
            search_fields = ('object_repr', 'change_message', 'user__email', 'user__username')
            readonly_fields = ('action_time',)

        admin.site.register(LogEntry, LogEntryAdmin)
