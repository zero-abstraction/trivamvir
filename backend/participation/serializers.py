
from rest_framework import serializers

from games.serializers import GameSerializer

from .models import GameParticipation


class GameParticipationSerializer(serializers.ModelSerializer):
    game_details = GameSerializer(source='game', read_only=True)
    player_name = serializers.CharField(source='player.username', read_only=True)

    class Meta:
        model = GameParticipation

        fields = [
            'id',
            'game',
            'game_details',
            'player',
            'player_name',
            'status',
            'joined_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'player',
            'status',
            'joined_at',
            'updated_at',
        ]
