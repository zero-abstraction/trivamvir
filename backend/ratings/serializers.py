
from rest_framework import serializers

from participation.models import GameParticipation

from .models import PlayerRating


class PlayerRatingSerializer(serializers.ModelSerializer):

    class Meta:
        model = PlayerRating

        fields = [
            'id',
            'game',
            'reviewer',
            'reviewed_player',
            'rating',
            'comment',
            'created_at',
        ]

    def validate(self, attrs):
        request = self.context['request']
        game = attrs['game']
        reviewed_player = attrs['reviewed_player']
        reviewer = request.user

        if game.status != 'completed':
            raise serializers.ValidationError(
                'Players can only be rated after the game is completed.'
            )
        if reviewer == reviewed_player:
            raise serializers.ValidationError(
                'You cannot rate yourself.'
            )

        confirmed_players = GameParticipation.objects.filter(
            game=game,
            status='confirmed',
        )
        reviewer_is_player = (
            game.host_id == reviewer.id
            or confirmed_players.filter(player=reviewer).exists()
        )
        reviewed_user_is_player = (
            game.host_id == reviewed_player.id
            or confirmed_players.filter(player=reviewed_player).exists()
        )
        if not reviewer_is_player or not reviewed_user_is_player:
            raise serializers.ValidationError(
                'Ratings can only be submitted by and for players in this game.'
            )
        return attrs

        read_only_fields = [
            'id',
            'reviewer',
            'created_at',
        ]
