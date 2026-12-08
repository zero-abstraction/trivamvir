
from datetime import time

from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import Booking
from bookings.serializers import BookingSerializer
from games.models import Game
from games.serializers import GameSerializer
from notifications.models import Notification
from notifications.serializers import NotificationSerializer

from .models import Venue, VenueCourt, VenuePortalConfig, VenueSlotBlock
from .serializers import (
    VenueCourtSerializer,
    VenuePortalConfigSerializer,
    VenueSerializer,
    VenueSlotBlockSerializer,
)


class IsOwnerOrReadOnly(BasePermission):
    """
    Only the venue owner can modify or delete a venue.
    Other users can view it if it is publicly available.
    """

    def has_object_permission(self, request, view, obj):

        if request.method in ['GET', 'HEAD', 'OPTIONS']:
            return True

        return obj.owner == request.user


class VenueListCreateView(generics.ListCreateAPIView):

    serializer_class = VenueSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        public_venues = Venue.objects.filter(
            is_approved=True,
            is_listed=True
        )
        if (
            self.request.user.is_authenticated
            and self.request.query_params.get('mine') == '1'
        ):
            return Venue.objects.filter(owner=self.request.user)
        return public_venues

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)


class VenueDetailView(generics.RetrieveUpdateDestroyAPIView):

    serializer_class = VenueSerializer
    permission_classes = [IsAuthenticated, IsOwnerOrReadOnly]

    def get_queryset(self):
        return Venue.objects.filter(
            is_approved=True,
            is_listed=True
        ) | Venue.objects.filter(owner=self.request.user)


def _default_portal_config(venue):
    config, _ = VenuePortalConfig.objects.get_or_create(
        venue=venue,
        defaults={
            'pricing_tiers': {
                'Weekday mornings': 300,
                'Weekday evenings': 400,
                'Weekends': 500,
            },
            'promotions': {
                'First-time players, 20% off': True,
                'Off-peak hours, 15% off': False,
            },
            'featured_games': {},
            'settings': {
                'Email me about new bookings': True,
                'Auto-confirm bookings': False,
                'Show my venue on TRIVAMVIR': True,
            },
        },
    )
    return config


def _get_owner_venue(user):
    venue = Venue.objects.filter(owner=user).order_by('id').first()
    if venue is None:
        return None, None
    return venue, _default_portal_config(venue)


class VenuePortalStateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        venue, config = _get_owner_venue(request.user)
        notifications = Notification.objects.filter(recipient=request.user)[:20]
        if venue is None:
            return Response({
                'registered': False,
                'venue': None,
                'courts': [],
                'slot_blocks': [],
                'config': None,
                'bookings': [],
                'games': [],
                'notifications': NotificationSerializer(notifications, many=True).data,
            })

        courts = VenueCourt.objects.filter(venue=venue)
        slot_blocks = VenueSlotBlock.objects.filter(venue=venue, is_blocked=True)
        bookings = Booking.objects.filter(venue=venue).select_related('player').order_by('-created_at')[:30]
        games = Game.objects.filter(venue_name__iexact=venue.name).order_by('date_time')[:20]

        return Response({
            'registered': True,
            'venue': VenueSerializer(venue).data,
            'courts': VenueCourtSerializer(courts, many=True).data,
            'slot_blocks': VenueSlotBlockSerializer(slot_blocks, many=True).data,
            'config': VenuePortalConfigSerializer(config).data,
            'bookings': [
                {
                    **BookingSerializer(b).data,
                    'player_name': b.player.username,
                }
                for b in bookings
            ],
            'games': GameSerializer(games, many=True, context={'request': request}).data,
            'notifications': NotificationSerializer(notifications, many=True).data,
        })

    def post(self, request):
        if Venue.objects.filter(owner=request.user).exists():
            return Response(
                {'detail': 'Venue is already registered.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        name = str(request.data.get('name', '')).strip()
        address = str(request.data.get('address', '')).strip()
        contact_number = str(request.data.get('contact_number', '')).strip()
        if not name or not address or not contact_number:
            return Response(
                {'detail': 'name, address, and contact_number are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        latitude = request.data.get('latitude')
        longitude = request.data.get('longitude')
        venue = Venue.objects.create(
            owner=request.user,
            name=name,
            address=address,
            contact_number=contact_number,
            latitude=latitude if latitude not in ('', None) else None,
            longitude=longitude if longitude not in ('', None) else None,
            number_of_courts=3,
            sports_offered=request.data.get('sports_offered') or ['Badminton'],
            amenities=request.data.get('amenities', 'Parking, drinking water'),
            opening_time=time(6, 0),
            closing_time=time(23, 0),
            opening_hours_text=request.data.get('opening_hours_text', '6:00 AM to 11:00 PM, daily'),
            price_per_hour=request.data.get('price_per_hour', 400),
        )
        VenueCourt.objects.bulk_create([
            VenueCourt(venue=venue, name='Court 1', sport='Badminton', surface='Indoor, wooden floor', price_per_hour=400),
            VenueCourt(venue=venue, name='Court 2', sport='Badminton', surface='Indoor, wooden floor', price_per_hour=400),
            VenueCourt(venue=venue, name='Court 3', sport='Badminton', surface='Indoor, synthetic floor', price_per_hour=400),
        ])
        config = _default_portal_config(venue)
        return Response(
            {
                'registered': True,
                'venue': VenueSerializer(venue).data,
                'courts': VenueCourtSerializer(VenueCourt.objects.filter(venue=venue), many=True).data,
                'config': VenuePortalConfigSerializer(config).data,
            },
            status=status.HTTP_201_CREATED,
        )

    def patch(self, request):
        venue, config = _get_owner_venue(request.user)
        if venue is None:
            return Response(
                {'detail': 'Register a venue first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        venue_fields = [
            'name',
            'address',
            'latitude',
            'longitude',
            'opening_hours_text',
            'amenities',
            'contact_number',
            'is_listed',
            'accepts_direct_bookings',
        ]
        updated_venue_fields = []
        for field in venue_fields:
            if field in request.data:
                setattr(venue, field, request.data[field])
                updated_venue_fields.append(field)
        if updated_venue_fields:
            venue.save(update_fields=updated_venue_fields + ['updated_at'])

        config_fields = ['pricing_tiers', 'promotions', 'featured_games', 'settings']
        updated_config_fields = []
        for field in config_fields:
            if field in request.data and isinstance(request.data[field], dict):
                setattr(config, field, request.data[field])
                updated_config_fields.append(field)
        if updated_config_fields:
            config.save(update_fields=updated_config_fields + ['updated_at'])

        return Response({
            'venue': VenueSerializer(venue).data,
            'config': VenuePortalConfigSerializer(config).data,
        })


class VenuePortalCourtsView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        venue, _ = _get_owner_venue(request.user)
        if venue is None:
            return Response(
                {'detail': 'Register a venue first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = VenueCourtSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        court = serializer.save(venue=venue)
        venue.number_of_courts = VenueCourt.objects.filter(venue=venue).count()
        venue.save(update_fields=['number_of_courts', 'updated_at'])
        return Response(VenueCourtSerializer(court).data, status=status.HTTP_201_CREATED)

    def delete(self, request, court_id):
        venue, _ = _get_owner_venue(request.user)
        if venue is None:
            return Response(
                {'detail': 'Register a venue first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        court = get_object_or_404(VenueCourt, pk=court_id, venue=venue)
        court.delete()
        venue.number_of_courts = max(1, VenueCourt.objects.filter(venue=venue).count())
        venue.save(update_fields=['number_of_courts', 'updated_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class VenuePortalAvailabilityView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        venue, _ = _get_owner_venue(request.user)
        if venue is None:
            return Response(
                {'detail': 'Register a venue first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        court_label = str(request.data.get('court_label', '')).strip()
        slot_label = str(request.data.get('slot_label', '')).strip()
        is_blocked = bool(request.data.get('is_blocked', True))
        if not court_label or not slot_label:
            return Response(
                {'detail': 'court_label and slot_label are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        block, _ = VenueSlotBlock.objects.update_or_create(
            venue=venue,
            court_label=court_label,
            slot_label=slot_label,
            defaults={'is_blocked': is_blocked},
        )
        return Response(VenueSlotBlockSerializer(block).data)
