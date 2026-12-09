
from django.db.models import Avg, Count
from rest_framework import serializers
from django.utils import timezone

from participation.models import GameParticipation
from profiles.models import Profile
from ratings.models import PlayerRating
from verification.models import UserVerification

from .models import Game


def _build_host_summaries(host_ids):
    if not host_ids:
        return {}
    profiles = {
        p.user_id: p
        for p in Profile.objects.filter(user_id__in=host_ids).select_related('user')
    }
    verifications = {
        v.user_id: v
        for v in UserVerification.objects.filter(user_id__in=host_ids)
    }
    rating_stats = {
        row['reviewed_player_id']: {
            'average_rating': round(float(row['avg_rating']), 1) if row['avg_rating'] is not None else None,
            'ratings_count': row['ratings_count'],
        }
        for row in (
            PlayerRating.objects.filter(reviewed_player_id__in=host_ids)
            .values('reviewed_player_id')
            .annotate(avg_rating=Avg('rating'), ratings_count=Count('id'))
        )
    }
    summaries = {}
    for host_id in host_ids:
        profile = profiles.get(host_id)
        verification = verifications.get(host_id)
        stats = rating_stats.get(host_id, {'average_rating': None, 'ratings_count': 0})
        is_public = profile.is_profile_public if profile else True
        summaries[host_id] = {
            'profile': profile,
            'is_verified_extra': bool(verification and verification.is_verified),
            'is_public': is_public,
            'average_rating': stats['average_rating'],
            'ratings_count': stats['ratings_count'],
        }
    return summaries


class GameListSerializer(serializers.ListSerializer):
    def to_representation(self, data):
        games = list(data)
        host_ids = {g.host_id for g in games if g.host_id}
        self.child._prefetched_host_summaries = _build_host_summaries(host_ids)
        return super().to_representation(games)


class GameSerializer(serializers.ModelSerializer):
    sport = serializers.CharField(max_length=30)
    confirmed_players = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()
    join_status = serializers.SerializerMethodField()
    host_summary = serializers.SerializerMethodField()
    address_text = serializers.CharField(source='address', read_only=True)
    latitude = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=-90.0,
        max_value=90.0,
    )
    longitude = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=-180.0,
        max_value=180.0,
    )
    distance_km = serializers.SerializerMethodField()

    class Meta:
        model = Game
        list_serializer_class = GameListSerializer

        fields = [
            'id',
            'host',
            'host_summary',
            'title',
            'sport',
            'description',
            'venue_name',
            'address',
            'address_text',
            'latitude',
            'longitude',
            'distance_km',
            'date_time',
            'max_players',
            'skill_level',
            'females_only',
            'status',
            'confirmed_players',
            'is_joined',
            'join_status',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'host',
            'host_summary',
            'address_text',
            'distance_km',
            'created_at',
            'updated_at',
        ]

    def to_internal_value(self, data):
        if isinstance(data, dict) and 'address_text' in data and 'address' not in data:
            mutable = data.copy()
            mutable['address'] = mutable['address_text']
            data = mutable
        return super().to_internal_value(data)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        lat_provided = 'latitude' in attrs
        lng_provided = 'longitude' in attrs

        if lat_provided or lng_provided:
            lat = attrs.get(
                'latitude',
                float(self.instance.latitude) if self.instance and self.instance.latitude is not None else None,
            )
            lng = attrs.get(
                'longitude',
                float(self.instance.longitude) if self.instance and self.instance.longitude is not None else None,
            )
            if (lat is None) != (lng is None):
                raise serializers.ValidationError(
                    'Both latitude and longitude must be provided together, or both omitted.'
                )
        return attrs

    def get_distance_km(self, game):
        distance = getattr(game, 'distance_km', None)
        if distance is None:
            return None
        return round(float(distance), 3)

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

    def get_join_status(self, game):
        request = self.context.get('request')
        user = getattr(request, 'user', None)
        if not user or not user.is_authenticated:
            return None
        if game.host_id == user.id:
            return 'host'
        participation = GameParticipation.objects.filter(
            game=game,
            player=user,
        ).only('status').first()
        return participation.status if participation else None

    def get_host_summary(self, game):
        host = game.host
        if not host:
            return None
        prefetched = getattr(self, '_prefetched_host_summaries', None)
        if prefetched and game.host_id in prefetched:
            meta = prefetched[game.host_id]
        else:
            meta = _build_host_summaries({game.host_id}).get(game.host_id, {})

        profile = meta.get('profile')
        is_public = meta.get('is_public', True)
        full_name = (
            profile.full_name.strip()
            if profile and profile.full_name and profile.full_name.strip()
            else f"{host.first_name} {host.last_name}".strip() or host.username
        )
        return {
            'id': host.id,
            'username': host.username,
            'full_name': full_name,
            'profile_picture': profile.profile_picture if (profile and is_public) else '',
            'is_verified': bool(host.is_verified or meta.get('is_verified_extra')),
            'average_rating': meta.get('average_rating'),
            'ratings_count': meta.get('ratings_count', 0),
        }
