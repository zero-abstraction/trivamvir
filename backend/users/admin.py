from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import EmailVerificationToken, User


@admin.register(User)
class UserAdmin(BaseUserAdmin):

    ordering = ['email']

    list_display = [
        'email',
        'username',
        'phone_number',
        'is_email_verified',
        'is_verified',
        'is_staff'
    ]

    search_fields = [
        'email',
        'username',
        'phone_number'
    ]

    fieldsets = (
        (None, {
            'fields': ('email', 'password')
        }),
        ('Personal Information', {
            'fields': (
                'username',
                'first_name',
                'last_name',
                'phone_number'
            )
        }),
        ('Permissions', {
            'fields': (
                'is_active',
                'is_staff',
                'is_superuser',
                'is_email_verified',
                'is_verified',
                'must_change_password',
                'groups',
                'user_permissions'
            )
        }),
        ('Important Dates', {
            'fields': ('last_login', 'date_joined')
        }),
    )

    readonly_fields = ['date_joined', 'last_login']

    add_fieldsets = (
        (None, {
            'classes': ('wide',),
            'fields': (
                'email',
                'username',
                'password1',
                'password2',
                'is_staff',
                'is_superuser'
            ),
        }),
    )


@admin.register(EmailVerificationToken)
class EmailVerificationTokenAdmin(admin.ModelAdmin):
    list_display = ['user', 'email', 'expires_at', 'used_at', 'created_at']
    search_fields = ['email', 'user__username']
    readonly_fields = ['token', 'created_at', 'used_at']