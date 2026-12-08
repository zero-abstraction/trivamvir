
from rest_framework import serializers
from .models import Profile
from .services import build_player_profile_payloads


class ProfileSerializer(serializers.ModelSerializer):
    latitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    longitude = serializers.DecimalField(
        max_digits=9,
        decimal_places=6,
        required=False,
        allow_null=True,
    )
    average_rating = serializers.SerializerMethodField()
    ratings_count = serializers.SerializerMethodField()
    rating_breakdown = serializers.SerializerMethodField()
    ratings = serializers.SerializerMethodField()
    games_played = serializers.SerializerMethodField()

    class Meta:
        model = Profile

        fields = [
            'id',
            'user',
            'full_name',
            'profile_picture',
            'profile_banner',
            'bio',
            'date_of_birth',
            'city',
            'latitude',
            'longitude',
            'preferred_sports',
            'skill_level',
            'gender',
            'is_profile_public',
            'games_played',
            'average_rating',
            'ratings_count',
            'rating_breakdown',
            'ratings',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'user',
            'games_played',
            'average_rating',
            'ratings_count',
            'rating_breakdown',
            'ratings',
            'created_at',
            'updated_at',
        ]

    def _get_rating_payload(self, profile):
        cache = getattr(self, '_rating_payload_cache', None)
        if cache is None:
            cache = {}
            self._rating_payload_cache = cache
        if profile.user_id not in cache:
            cache[profile.user_id] = build_player_profile_payloads(
                [profile.user],
                viewer=profile.user,
                ratings_limit=50,
            )[0]
        return cache[profile.user_id]

    def get_games_played(self, profile):
        return self._get_rating_payload(profile)['games_played']

    def get_average_rating(self, profile):
        return self._get_rating_payload(profile)['average_rating']

    def get_ratings_count(self, profile):
        return self._get_rating_payload(profile)['ratings_count']

    def get_rating_breakdown(self, profile):
        return self._get_rating_payload(profile)['rating_breakdown']

    def get_ratings(self, profile):
        return self._get_rating_payload(profile)['ratings']

    def validate(self, data):
        lat_provided = 'latitude' in data
        lng_provided = 'longitude' in data
        if lat_provided or lng_provided:
            lat = data.get('latitude', getattr(self.instance, 'latitude', None))
            lng = data.get('longitude', getattr(self.instance, 'longitude', None))
            if (lat is None) != (lng is None):
                raise serializers.ValidationError(
                    'Both latitude and longitude must be provided together.'
                )
            if lat is not None and not (-90 <= float(lat) <= 90):
                raise serializers.ValidationError(
                    {'latitude': 'Latitude must be between -90 and 90.'}
                )
            if lng is not None and not (-180 <= float(lng) <= 180):
                raise serializers.ValidationError(
                    {'longitude': 'Longitude must be between -180 and 180.'}
                )
        return data
