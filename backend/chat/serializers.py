from rest_framework import serializers

from .models import GameChatMessage


class GameChatMessageSerializer(serializers.ModelSerializer):
    message = serializers.CharField(max_length=2000, trim_whitespace=True)
    sender_username = serializers.CharField(source='sender.username', read_only=True)

    class Meta:
        model = GameChatMessage
        fields = ['id', 'game', 'sender', 'sender_username', 'message', 'created_at']
        read_only_fields = ['id', 'sender', 'sender_username', 'created_at']
