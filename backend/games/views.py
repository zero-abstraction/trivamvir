
from math import atan2, cos, radians, sin, sqrt
from datetime import date, datetime, timedelta, timezone as datetime_timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db import connection
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from participation.models import GameParticipation
from participation.views import is_game_admin
from notifications.models import Notification
from profiles.models import Profile
from profiles.services import build_player_profile_payloads
from safety.services import get_blocker_ids_for
from subscriptions.services import user_has_plus

from .models import Game, make_postgis_point_params
from .serializers import GameSerializer

MAX_NEARBY_RADIUS_KM = 50.0
DEFAULT_NEARBY_RADIUS_KM = 5.0
RECOMMENDATION_RADIUS_KM = 7.0
FEMALES_ONLY_RADIUS_KM = 10.0


class GameListCreateView(generics.ListCreateAPIView):

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = Game.objects.filter(
            status='open',
            date_time__gte=timezone.now()
        ).select_related('host')
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(host_id__in=blocker_ids)
        return qs

    def perform_create(self, serializer):
        serializer.save(host=self.request.user)


class RecurringGameScheduleView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        if not user_has_plus(request.user):
            raise PermissionDenied('Plus is required to schedule recurring games.')

        payload = request.data.copy()
        repeat_days = payload.pop('repeat_days', None)
        repeat_until = payload.pop('repeat_until', None)
        time_zone = payload.pop('time_zone', None)

        if (
            not isinstance(repeat_days, list)
            or not repeat_days
            or any(type(day) is not int or day < 0 or day > 6 for day in repeat_days)
            or len(set(repeat_days)) != len(repeat_days)
        ):
            raise ValidationError({
                'repeat_days': 'Choose one or more unique weekdays (0=Monday through 6=Sunday).'
            })

        if not isinstance(repeat_until, str):
            raise ValidationError({'repeat_until': 'Provide an end date for the recurring schedule.'})
        try:
            end_date = date.fromisoformat(repeat_until)
        except ValueError:
            raise ValidationError({'repeat_until': 'Enter a valid end date.'})

        try:
            schedule_zone = ZoneInfo(time_zone)
        except (TypeError, ZoneInfoNotFoundError):
            raise ValidationError({'time_zone': 'Provide a valid time zone.'})

        serializer = GameSerializer(data=payload, context={'request': request})
        serializer.is_valid(raise_exception=True)
        start_datetime = serializer.validated_data['date_time']
        local_start = start_datetime.astimezone(schedule_zone)
        start_date = local_start.date()
        if end_date < start_date:
            raise ValidationError({'repeat_until': 'The end date must be on or after the first game.'})
        if end_date > start_date + timedelta(days=365):
            raise ValidationError({'repeat_until': 'Recurring schedules can cover up to one year.'})

        now = timezone.now()
        game_data = dict(serializer.validated_data)
        game_data.pop('date_time')
        games = []
        current_date = start_date
        while current_date <= end_date:
            if current_date.weekday() in repeat_days:
                occurrence = datetime.combine(
                    current_date,
                    local_start.timetz().replace(tzinfo=None),
                    tzinfo=schedule_zone,
                ).astimezone(datetime_timezone.utc)
                if occurrence > now:
                    games.append(Game(
                        **game_data,
                        host=request.user,
                        date_time=occurrence,
                    ))
            current_date += timedelta(days=1)

        if not games:
            raise ValidationError({
                'repeat_days': 'No future games match the selected weekdays and date range.'
            })

        with transaction.atomic():
            for game in games:
                game.save()

        return Response(
            GameSerializer(games, many=True, context={'request': request}).data,
            status=201,
        )


class MyHostedGamesView(generics.ListAPIView):
    """Return all games hosted by the current user (including completed and cancelled)."""

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            Game.objects.filter(host=self.request.user)
            .select_related('host')
            .order_by('-date_time')
        )


class StartingSoonGamesView(generics.ListAPIView):
    """Return open games scheduled within the next 48 hours."""

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        now = timezone.now()
        cutoff = now + timedelta(hours=48)
        qs = (
            Game.objects.filter(
                status='open',
                date_time__gte=now,
                date_time__lte=cutoff,
            )
            .select_related('host')
            .order_by('date_time')
        )
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(host_id__in=blocker_ids)
        return qs


def _notify_game_completed(game):
    confirmed_player_ids = list(
        GameParticipation.objects.filter(
            game=game,
            status='confirmed',
        )
        .exclude(player_id=game.host_id)
        .values_list('player_id', flat=True)
        .distinct()
    )
    recipient_ids = [game.host_id, *confirmed_player_ids]
    notifications = [
        Notification(
            recipient_id=uid,
            title='Match completed — rate players & venue',
            message=(
                f'"{game.title}" at {game.venue_name} has finished! '
                'Tap to rate the players and the venue.'
            ),
            notification_type='game_completed',
            related_game=game,
        )
        for uid in recipient_ids
    ]
    Notification.objects.bulk_create(notifications)
    return len(recipient_ids)


def _notify_game_cancelled(game, cancelled_by, attach_related_game=True):
    participant_ids = list(
        GameParticipation.objects.filter(
            game=game,
            status__in=['confirmed', 'waitlisted', 'pending'],
        )
        .exclude(player_id=game.host_id)
        .values_list('player_id', flat=True)
        .distinct()
    )
    related = game if attach_related_game else None
    notifications = [
        Notification(
            recipient_id=player_id,
            title='Game cancelled',
            message=f'"{game.title}" at {game.venue_name} was cancelled by {cancelled_by.username}.',
            notification_type='game_cancelled',
            related_game=related,
        )
        for player_id in participant_ids
    ]
    notifications.append(
        Notification(
            recipient=game.host,
            title='Game cancelled',
            message=(
                f'You cancelled "{game.title}". '
                f'Confirmation sent to {len(participant_ids)} '
                f'{"participant" if len(participant_ids) == 1 else "participants"}.'
            ),
            notification_type='game_cancelled',
            related_game=related,
        )
    )
    Notification.objects.bulk_create(notifications)
    return len(participant_ids)


class GameDetailView(generics.RetrieveUpdateDestroyAPIView):

    serializer_class = GameSerializer
    permission_classes = [IsAuthenticatedOrReadOnly]

    def get_queryset(self):
        qs = Game.objects.select_related('host').all()
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(host_id__in=blocker_ids)
        return qs

    def perform_update(self, serializer):
        game = self.get_object()

        if game.host != self.request.user:
            raise PermissionDenied(
                "You can only edit games that you created."
            )

        previous_status = game.status
        updated = serializer.save()
        if previous_status != 'cancelled' and updated.status == 'cancelled':
            self._cancellation_notified_count = _notify_game_cancelled(
                updated, self.request.user, attach_related_game=True
            )
        elif previous_status != 'completed' and updated.status == 'completed':
            self._completion_notified_count = _notify_game_completed(updated)

    def update(self, request, *args, **kwargs):
        self._cancellation_notified_count = None
        self._completion_notified_count = None
        response = super().update(request, *args, **kwargs)
        notified_count = self._cancellation_notified_count
        if notified_count is not None:
            game_title = response.data.get('title', 'Game')
            response.data['notified_participants_count'] = notified_count
            response.data['cancellation_message'] = (
                f'Game "{game_title}" cancelled successfully. '
                f'Confirmation sent to {notified_count} '
                f'{"participant" if notified_count == 1 else "participants"} in the match.'
            )
        if self._completion_notified_count is not None:
            response.data['completion_notified_count'] = self._completion_notified_count
        return response

    def perform_destroy(self, instance):
        if instance.host != self.request.user:
            raise PermissionDenied(
                "You can only delete games that you created."
            )

        if instance.status != 'cancelled':
            _notify_game_cancelled(instance, self.request.user, attach_related_game=False)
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

        blocker_ids = sorted(get_blocker_ids_for(self.request.user))
        if blocker_ids:
            placeholders = ", ".join(["%s"] * len(blocker_ids))
            filters.append(f"g.host_id NOT IN ({placeholders})")
            sql_params.extend(blocker_ids)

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
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(host_id__in=blocker_ids)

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


class RecommendedGamesView(NearbyGamesView):
    """Recommend open upcoming games within a 7 km radius, majorly boosting all-girls teams for female players."""

    def _is_all_girls_game(self, game):
        if game.females_only:
            return True
        host_gender = getattr(getattr(game.host, 'profile', None), 'gender', None)
        if host_gender != 'female':
            return False
        confirmed_genders = list(
            GameParticipation.objects.filter(
                game=game,
                status='confirmed',
            ).values_list('player__profile__gender', flat=True)
        )
        return all(g == 'female' for g in confirmed_genders)

    def get_queryset(self):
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

        sport = params.get('sport', '').strip()
        if sport and sport not in dict(Game.SPORT_CHOICES):
            raise ValidationError({'sport': 'Invalid sport filter.'})

        females_only_filter = params.get('females_only', '').lower() in ('1', 'true', 'yes')
        effective_radius_km = (
            FEMALES_ONLY_RADIUS_KM if females_only_filter else RECOMMENDATION_RADIUS_KM
        )

        if connection.vendor == 'postgresql':
            candidates = self._get_postgis_queryset(
                lat, lng, effective_radius_km, sport, None, None
            )
        else:
            candidates = self._get_fallback_queryset(
                lat, lng, effective_radius_km, sport, None, None
            )

        user_profile = None
        if self.request.user.is_authenticated:
            user_profile = Profile.objects.filter(user=self.request.user).prefetch_related('preferred_sports').first()

        user_is_female = getattr(user_profile, 'gender', None) == 'female'
        preferred_sport_names = set()
        if user_profile is not None:
            preferred_sport_names = {
                s.name.strip().lower() for s in user_profile.preferred_sports.all()
            }
        user_skill = getattr(user_profile, 'skill_level', '')

        scored = []
        for game in candidates:
            if females_only_filter and not game.females_only:
                continue
            if not females_only_filter and game.females_only and not user_is_female:
                continue

            distance_km = float(getattr(game, 'distance_km', RECOMMENDATION_RADIUS_KM))
            score = max(0.0, RECOMMENDATION_RADIUS_KM - distance_km)

            if game.sport.lower() in preferred_sport_names:
                score += 5.0
            if user_skill and game.skill_level in (user_skill, 'any'):
                score += 2.0

            is_all_girls = self._is_all_girls_game(game)
            if user_is_female and is_all_girls:
                score += 50.0

            scored.append((score, distance_km, game.date_time, game))

        scored.sort(key=lambda item: (-item[0], item[1], item[2]))
        return [item[3] for item in scored]


class GamePlayersView(APIView):
    """Return the host and confirmed players in a game along with their profiles and ratings."""

    permission_classes = [IsAuthenticatedOrReadOnly]

    def get(self, request, pk):
        game = get_object_or_404(Game.objects.select_related('host'), pk=pk)
        blocker_ids = get_blocker_ids_for(request.user)
        if game.host_id in blocker_ids:
            return Response({'detail': 'Not found.'}, status=404)

        participations = list(
            GameParticipation.objects.filter(game=game, status='confirmed')
            .select_related('player')
            .order_by('joined_at')
        )

        users = [game.host]
        seen_ids = {game.host_id}
        role_by_user_id = {game.host_id: 'host'}
        joined_at_by_user_id = {game.host_id: game.created_at}
        admin_ids = {game.host_id}

        for participation in participations:
            if participation.player_id in seen_ids or participation.player_id in blocker_ids:
                continue
            seen_ids.add(participation.player_id)
            users.append(participation.player)
            role_by_user_id[participation.player_id] = 'player'
            joined_at_by_user_id[participation.player_id] = participation.joined_at
            if participation.is_admin:
                admin_ids.add(participation.player_id)

        players_payload = build_player_profile_payloads(
            users,
            viewer=request.user,
            role_by_user_id=role_by_user_id,
            joined_at_by_user_id=joined_at_by_user_id,
            ratings_limit=10,
        )
        for player_item in players_payload:
            player_item['is_admin'] = player_item['id'] in admin_ids

        viewer_is_admin = is_game_admin(request.user, game)
        pending_requests = []
        if viewer_is_admin:
            pending_participations = list(
                GameParticipation.objects.filter(game=game, status='pending')
                .select_related('player')
                .order_by('joined_at')
            )
            pending_users = [
                p.player for p in pending_participations
                if p.player_id not in blocker_ids
            ]
            pending_profiles = build_player_profile_payloads(
                pending_users,
                viewer=request.user,
                ratings_limit=10,
            )
            participation_by_uid = {p.player_id: p for p in pending_participations}
            for profile_item in pending_profiles:
                p_obj = participation_by_uid.get(profile_item['id'])
                if p_obj:
                    profile_item['participation_id'] = p_obj.id
                    profile_item['requested_at'] = p_obj.joined_at
                pending_requests.append(profile_item)

        return Response({
            'game_id': game.id,
            'confirmed_players': len(players_payload),
            'max_players': game.max_players,
            'is_current_user_admin': viewer_is_admin,
            'players': players_payload,
            'pending_requests': pending_requests,
        })
