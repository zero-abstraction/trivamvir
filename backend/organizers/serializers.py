
from rest_framework import serializers
from .models import OrganizerAnnouncement, OrganizerPortalState, OrganizerProfile


class OrganizerProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='user.username', read_only=True)
    user_email = serializers.EmailField(source='user.email', read_only=True)

    class Meta:
        model = OrganizerProfile

        fields = [
            'id',
            'user',
            'username',
            'user_email',
            'organization_name',
            'description',
            'contact_email',
            'contact_number',
            'website',
            'status',
            'rejection_reason',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'user',
            'username',
            'user_email',
            'status',
            'rejection_reason',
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
