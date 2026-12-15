"""Custom Django AdminSite restricted strictly to superusers with full DB visibility."""

from functools import update_wrapper

from django import forms
from django.contrib import admin
from django.contrib.admin.forms import AdminAuthenticationForm
from django.contrib.auth.forms import SetPasswordForm
from django.http import HttpResponseRedirect
from django.urls import reverse


class FirstLoginSuperuserPasswordForm(SetPasswordForm):
    """Force newly created superusers to choose a new password on first admin login."""

    def clean_new_password1(self):
        new_password = self.cleaned_data.get('new_password1')
        if new_password and self.user.check_password(new_password):
            raise forms.ValidationError(
                'Please choose a new password different from your initial password.',
                code='password_no_change',
            )
        return new_password

    def save(self, commit=True):
        user = super().save(commit=False)
        user.must_change_password = False
        if commit:
            user.save(update_fields=['password', 'must_change_password'])
        return user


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
    password_change_template = 'admin/password_change_form.html'

    def has_permission(self, request):
        user = getattr(request, 'user', None)
        return bool(user and user.is_active and user.is_superuser)

    def admin_view(self, view, cacheable=False):
        def guarded_view(request, *args, **kwargs):
            if getattr(request.user, 'must_change_password', False):
                allowed_paths = {
                    reverse('admin:password_change', current_app=self.name),
                    reverse('admin:password_change_done', current_app=self.name),
                    reverse('admin:logout', current_app=self.name),
                    reverse('admin:jsi18n', current_app=self.name),
                }
                if request.path not in allowed_paths:
                    return HttpResponseRedirect(
                        reverse('admin:password_change', current_app=self.name)
                    )
            return view(request, *args, **kwargs)

        update_wrapper(guarded_view, view)
        return super().admin_view(guarded_view, cacheable=cacheable)

    def password_change(self, request, extra_context=None):
        from django.contrib import messages
        from django.contrib.admin.forms import AdminPasswordChangeForm
        from django.contrib.auth.views import PasswordChangeView

        first_login_setup = bool(getattr(request.user, 'must_change_password', False))

        class TrivamvirPasswordChangeView(PasswordChangeView):
            def form_valid(self, form):
                response = super().form_valid(form)
                if first_login_setup:
                    messages.success(
                        self.request,
                        'New password created. Welcome to Trivamvir Superuser Admin.',
                    )
                return response

        if first_login_setup:
            form_class = FirstLoginSuperuserPasswordForm
            success_url = reverse('admin:index', current_app=self.name)
            context = {
                **self.each_context(request),
                'is_nav_sidebar_enabled': False,
                'is_first_login_password_setup': True,
                'title': 'Create New Password',
                'subtitle': None,
                **(extra_context or {}),
            }
        else:
            form_class = self.password_change_form or AdminPasswordChangeForm
            success_url = reverse('admin:password_change_done', current_app=self.name)
            context = {
                **self.each_context(request),
                'is_first_login_password_setup': False,
                **(extra_context or {}),
            }

        request.current_app = self.name
        return TrivamvirPasswordChangeView.as_view(
            form_class=form_class,
            success_url=success_url,
            template_name=self.password_change_template,
            extra_context=context,
        )(request)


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
