
from math import atan2, cos, radians, sin, sqrt

from django.db import connection
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticatedOrReadOnly

from .models import Game, make_postgis_point_params
from .serializers import GameSerializer

MAX_NEARBY_RADIUS_KM = 50.0
DEFAULT_NEARBY_RADIUS_KM = 5.0


class GameListCreateView(generics.ListCreateAPIView):

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        return Game.objects.filter(
            status='open',
            date_time__gte=timezone.now()
        ).select_related('host')

    def perform_create(self, serializer):
        serializer.save(host=self.request.user)


class GameDetailView(generics.RetrieveUpdateDestroyAPIView):

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        return Game.objects.select_related('host').all()

    def perform_update(self, serializer):
        game = self.get_object()

        if game.host != self.request.user:
            raise PermissionDenied(
                "You can only edit games that you created."
            )

        serializer.save()

    def perform_destroy(self, instance):
        if instance.host != self.request.user:
            raise PermissionDenied(
                "You can only delete games that you created."
            )

        instance.delete()


class NearbyGamesPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class NearbyGamesView(generics.ListAPIView):
    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]
    pagination_class = NearbyGamesPagination

    def _parse_query_params(self):
        params = self.request.query_params

        try:
            lat = float(params.get('lat', ''))
            lng = float(params.get('lng', ''))
        except (TypeError, ValueError) as exc:
            raise ValidationError({'detail': 'Valid numeric lat and lng query parameters are required.'}) from exc

        if not (-90.0 <= lat <= 90.0):
            raise ValidationError({'lat': 'Latitude must be between -90 and 90.'})
        if not (-180.0 <= lng <= 180.0):
            raise ValidationError({'lng': 'Longitude must be between -180 and 180.'})

        raw_radius = params.get('radius_km')
        if raw_radius in (None, ''):
            radius_km = DEFAULT_NEARBY_RADIUS_KM
        else:
            try:
                radius_km = float(raw_radius)
            except ValueError as exc:
                raise ValidationError({'radius_km': 'radius_km must be a valid number.'}) from exc
            if radius_km <= 0:
                raise ValidationError({'radius_km': 'radius_km must be greater than 0.'})
            radius_km = min(radius_km, MAX_NEARBY_RADIUS_KM)

        sport = params.get('sport', '').strip()
        if sport and sport not in dict(Game.SPORT_CHOICES):
            raise ValidationError({'sport': 'Invalid sport filter.'})

        from_dt = None
        if params.get('from'):
            from_dt = parse_datetime(params['from'])
            if from_dt is None:
                raise ValidationError({'from': 'Provide a valid ISO-8601 datetime.'})
            if timezone.is_naive(from_dt):
                from_dt = timezone.make_aware(from_dt, timezone.get_current_timezone())

        to_dt = None
        if params.get('to'):
            to_dt = parse_datetime(params['to'])
            if to_dt is None:
                raise ValidationError({'to': 'Provide a valid ISO-8601 datetime.'})
            if timezone.is_naive(to_dt):
                to_dt = timezone.make_aware(to_dt, timezone.get_current_timezone())

        return lat, lng, radius_km, sport, from_dt, to_dt

    def get_queryset(self):
        lat, lng, radius_km, sport, from_dt, to_dt = self._parse_query_params()
        if connection.vendor == 'postgresql':
            return self._get_postgis_queryset(lat, lng, radius_km, sport, from_dt, to_dt)
        return self._get_fallback_queryset(lat, lng, radius_km, sport, from_dt, to_dt)

    def _get_postgis_queryset(self, lat, lng, radius_km, sport, from_dt, to_dt):
        point_lng, point_lat = make_postgis_point_params(lat, lng)
        radius_meters = radius_km * 1000.0

        filters = [
            "g.status = %s",
            "g.location IS NOT NULL",
            "ST_DWithin(g.location, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography, %s)",
        ]
        sql_params = [
            point_lng,
            point_lat,
            'open',
            point_lng,
            point_lat,
            radius_meters,
        ]

        if from_dt is not None:
            filters.append("g.date_time >= %s")
            sql_params.append(from_dt)
        else:
            filters.append("g.date_time >= %s")
            sql_params.append(timezone.now())

        if to_dt is not None:
            filters.append("g.date_time <= %s")
            sql_params.append(to_dt)

        if sport:
            filters.append("g.sport = %s")
            sql_params.append(sport)

        where_clause = " AND ".join(filters)
        query = f"""
            SELECT g.*,
                   (ST_Distance(g.location, ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography) / 1000.0) AS distance_km
            FROM games_game g
            WHERE {where_clause}
            ORDER BY distance_km ASC, g.date_time ASC
        """
        return list(Game.objects.raw(query, sql_params))

    def _get_fallback_queryset(self, lat, lng, radius_km, sport, from_dt, to_dt):
        qs = Game.objects.filter(
            status='open',
            latitude__isnull=False,
            longitude__isnull=False,
            date_time__gte=from_dt if from_dt is not None else timezone.now(),
        ).select_related('host')
        if to_dt is not None:
            qs = qs.filter(date_time__lte=to_dt)
        if sport:
            qs = qs.filter(sport=sport)

        results = []
        for game in qs:
            d_km = self._haversine_km(lat, lng, float(game.latitude), float(game.longitude))
            if d_km <= radius_km:
                game.distance_km = d_km
                results.append(game)
        results.sort(key=lambda g: (g.distance_km, g.date_time))
        return results

    @staticmethod
    def _haversine_km(lat1, lng1, lat2, lng2):
        earth_radius_km = 6371.0
        d_lat = radians(lat2 - lat1)
        d_lng = radians(lng2 - lng1)
        a = (
            sin(d_lat / 2) ** 2
            + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lng / 2) ** 2
        )
        return 2 * earth_radius_km * atan2(sqrt(a), sqrt(1 - a))
