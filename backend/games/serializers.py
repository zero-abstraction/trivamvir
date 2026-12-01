
from rest_framework import serializers
from django.utils import timezone

from participation.models import GameParticipation

from .models import Game


class GameSerializer(serializers.ModelSerializer):
    confirmed_players = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()

    class Meta:
        model = Game

        fields = [
            'id',
            'host',
            'title',
            'sport',
            'description',
            'venue_name',
            'address',
            'latitude',
            'longitude',
            'date_time',
            'max_players',
            'skill_level',
            'status',
            'confirmed_players',
            'is_joined',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'host',
            'created_at',
            'updated_at',
        ]

    def validate_date_time(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError(
                "Game date and time must be in the future."
            )

        return value

    def get_confirmed_players(self, game):
        return 1 + GameParticipation.objects.filter(
            game=game,
            status='confirmed',
        ).count()

    def get_is_joined(self, game):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return False
        if game.host_id == user.id:
            return True
        return GameParticipation.objects.filter(
            game=game,
            player=user,
            status__in=['confirmed', 'waitlisted'],
        ).exists()
