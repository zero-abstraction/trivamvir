
from rest_framework import serializers
from .models import Profile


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
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'user',
            'created_at',
            'updated_at',
        ]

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
