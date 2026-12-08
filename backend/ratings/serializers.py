from rest_framework import serializers

from participation.models import GameParticipation
from venues.models import Venue

from .models import PlayerRating, VenueRating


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
        read_only_fields = [
            'id',
            'reviewer',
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


class VenueRatingSerializer(serializers.ModelSerializer):
    reviewer_username = serializers.CharField(source='reviewer.username', read_only=True)

    class Meta:
        model = VenueRating
        fields = [
            'id',
            'game',
            'venue',
            'venue_name',
            'reviewer',
            'reviewer_username',
            'rating',
            'comment',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'venue',
            'venue_name',
            'reviewer',
            'reviewer_username',
            'created_at',
        ]

    def validate(self, attrs):
        request = self.context['request']
        game = attrs['game']
        reviewer = request.user

        if game.status != 'completed':
            raise serializers.ValidationError(
                'Venues can only be rated after the game is completed.'
            )

        is_participant = (
            game.host_id == reviewer.id
            or GameParticipation.objects.filter(
                game=game,
                player=reviewer,
                status='confirmed',
            ).exists()
        )
        if not is_participant:
            raise serializers.ValidationError(
                'Only players in this game can rate the venue.'
            )

        if VenueRating.objects.filter(game=game, reviewer=reviewer).exists():
            raise serializers.ValidationError(
                'You have already rated the venue for this game.'
            )

        return attrs

    def create(self, validated_data):
        game = validated_data['game']
        matched_venue = Venue.objects.filter(name__iexact=game.venue_name).first()
        validated_data['venue'] = matched_venue
        validated_data['venue_name'] = game.venue_name
        return super().create(validated_data)
