from rest_framework import serializers

from games.serializers import GameSerializer

from .models import GameParticipation


def display_name_for_user(user):
    profile = getattr(user, 'profile', None)
    if profile and profile.full_name and profile.full_name.strip():
        return profile.full_name.strip()
    full_name = f"{user.first_name} {user.last_name}".strip()
    return full_name or user.username


class GameParticipationSerializer(serializers.ModelSerializer):
    game_details = GameSerializer(source='game', read_only=True)
    player_name = serializers.SerializerMethodField()
    player_username = serializers.CharField(source='player.username', read_only=True)
    role = serializers.SerializerMethodField()
    is_host = serializers.SerializerMethodField()
    is_admin = serializers.SerializerMethodField()

    class Meta:
        model = GameParticipation

        fields = [
            'id',
            'game',
            'game_details',
            'player',
            'player_name',
            'player_username',
            'role',
            'is_host',
            'is_admin',
            'status',
            'joined_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'player',
            'player_name',
            'player_username',
            'role',
            'is_host',
            'is_admin',
            'status',
            'joined_at',
            'updated_at',
        ]

    def get_player_name(self, obj):
        return display_name_for_user(obj.player)

    def get_role(self, obj):
        return 'host' if obj.game.host_id == obj.player_id else 'player'

    def get_is_host(self, obj):
        return obj.game.host_id == obj.player_id

    def get_is_admin(self, obj):
        return obj.game.host_id == obj.player_id or bool(obj.is_admin)
