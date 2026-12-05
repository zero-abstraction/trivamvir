
from rest_framework import serializers
from .models import OrganizerAnnouncement, OrganizerPortalState, OrganizerProfile


class OrganizerProfileSerializer(serializers.ModelSerializer):

    class Meta:
        model = OrganizerProfile

        fields = [
            'id',
            'user',
            'organization_name',
            'description',
            'contact_email',
            'contact_number',
            'website',
            'status',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'user',
            'status',
            'created_at',
            'updated_at',
        ]


class OrganizerPortalStateSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerPortalState
        fields = ['paid_players', 'attendance', 'settings', 'updated_at']
        read_only_fields = ['updated_at']


class OrganizerAnnouncementSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerAnnouncement
        fields = ['id', 'game', 'audience', 'message', 'recipient_count', 'created_at']
        read_only_fields = ['id', 'recipient_count', 'created_at']
