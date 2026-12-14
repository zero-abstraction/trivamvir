
from django.contrib import admin
from .models import OrganizerAnnouncement, OrganizerPortalState, OrganizerProfile


@admin.register(OrganizerProfile)
class OrganizerProfileAdmin(admin.ModelAdmin):

    list_display = (
        'organization_name',
        'user',
        'status',
        'created_at',
    )

    list_filter = ('status',)

    search_fields = (
        'organization_name',
        'user__email',
        'contact_email',
    )


@admin.register(OrganizerPortalState)
class OrganizerPortalStateAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'updated_at')
    search_fields = ('user__email', 'user__username')


@admin.register(OrganizerAnnouncement)
class OrganizerAnnouncementAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'game', 'audience', 'recipient_count', 'created_at')
    list_filter = ('audience', 'created_at')
    search_fields = ('user__email', 'user__username', 'game__title', 'message')
    ordering = ('-created_at',)
