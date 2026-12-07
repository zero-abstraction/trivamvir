
from rest_framework import serializers
from django.utils import timezone

from participation.models import GameParticipation

from .models import Game


class GameSerializer(serializers.ModelSerializer):
    confirmed_players = serializers.SerializerMethodField()
    is_joined = serializers.SerializerMethodField()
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

        fields = [
            'id',
            'host',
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
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'host',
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
