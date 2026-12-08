from rest_framework import serializers
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    related_game_title = serializers.CharField(
        source='related_game.title',
        read_only=True,
        default=None,
    )
    related_game_venue = serializers.CharField(
        source='related_game.venue_name',
        read_only=True,
        default=None,
    )
    related_game_status = serializers.CharField(
        source='related_game.status',
        read_only=True,
        default=None,
    )

    class Meta:
        model = Notification

        fields = [
            'id',
            'title',
            'message',
            'notification_type',
            'related_game',
            'related_game_title',
            'related_game_venue',
            'related_game_status',
            'is_read',
            'created_at',
        ]

        read_only_fields = fields
