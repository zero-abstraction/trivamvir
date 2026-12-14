from django.contrib import admin
from .models import UserBlock, UserReport, SafetyIncident


@admin.register(UserBlock)
class UserBlockAdmin(admin.ModelAdmin):
    list_display = ('id', 'blocker', 'blocked', 'created_at')
    search_fields = ('blocker__email', 'blocker__username', 'blocked__email', 'blocked__username')
    ordering = ('-created_at',)


@admin.register(UserReport)
class UserReportAdmin(admin.ModelAdmin):
    list_display = ('id', 'reporter', 'reported_user', 'reason', 'status', 'created_at')
    list_filter = ('status', 'reason', 'created_at')
    search_fields = (
        'reporter__email',
        'reporter__username',
        'reported_user__email',
        'reported_user__username',
        'description',
    )
    readonly_fields = ('created_at', 'updated_at')
    ordering = ('-created_at',)


@admin.register(SafetyIncident)
class SafetyIncidentAdmin(admin.ModelAdmin):
    list_display = ('id', 'reported_by', 'game', 'incident_type', 'status', 'created_at')
    list_filter = ('incident_type', 'status', 'created_at')
    search_fields = ('reported_by__email', 'reported_by__username', 'incident_type', 'description')
