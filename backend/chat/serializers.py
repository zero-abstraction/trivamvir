from rest_framework import serializers

from .models import GameChatMessage


class GameChatMessageSerializer(serializers.ModelSerializer):
    message = serializers.CharField(max_length=2000, trim_whitespace=True)

    class Meta:
        model = GameChatMessage
        fields = ['id', 'game', 'sender', 'message', 'created_at']
        read_only_fields = ['id', 'sender', 'created_at']
