
from rest_framework import serializers
from .models import Venue, VenueCourt, VenuePortalConfig, VenueSlotBlock


class VenueSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source='owner.username', read_only=True)
    owner_email = serializers.EmailField(source='owner.email', read_only=True)

    class Meta:
        model = Venue

        fields = [
            'id',
            'owner',
            'owner_username',
            'owner_email',
            'name',
            'address',
            'contact_number',
            'description',
            'latitude',
            'longitude',
            'number_of_courts',
            'sports_offered',
            'amenities',
            'opening_time',
            'closing_time',
            'opening_hours_text',
            'price_per_hour',
            'is_listed',
            'accepts_direct_bookings',
            'is_approved',
            'approval_status',
            'rejection_reason',
            'created_at',
            'updated_at',
        ]

        read_only_fields = [
            'id',
            'owner',
            'owner_username',
            'owner_email',
            'is_approved',
            'approval_status',
            'rejection_reason',
            'created_at',
            'updated_at',
        ]

    def validate(self, data):

        opening_time = data.get(
            'opening_time',
            getattr(self.instance, 'opening_time', None)
        )

        closing_time = data.get(
            'closing_time',
            getattr(self.instance, 'closing_time', None)
        )

        if opening_time and closing_time:
            if opening_time >= closing_time:
                raise serializers.ValidationError(
                    "Closing time must be later than opening time."
                )

        return data


class VenueCourtSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenueCourt
        fields = ['id', 'name', 'sport', 'surface', 'price_per_hour']


class VenueSlotBlockSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenueSlotBlock
        fields = ['id', 'court_label', 'slot_label', 'is_blocked']


class VenuePortalConfigSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenuePortalConfig
        fields = ['pricing_tiers', 'promotions', 'featured_games', 'settings']
