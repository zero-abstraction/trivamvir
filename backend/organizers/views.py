
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from games.models import Game
from games.serializers import GameSerializer
from notifications.models import Notification
from notifications.serializers import NotificationSerializer
from participation.models import GameParticipation

from .models import OrganizerAnnouncement, OrganizerPortalState, OrganizerProfile
from .serializers import (
    OrganizerAnnouncementSerializer,
    OrganizerPortalStateSerializer,
    OrganizerProfileSerializer,
)


def _notify_admins_of_organizer_application(profile, is_resubmission=False):
    User = get_user_model()
    admins = User.objects.filter(is_staff=True, is_active=True)
    action_label = 'Resubmitted' if is_resubmission else 'New'
    Notification.objects.bulk_create([
        Notification(
            recipient=admin,
            title=f'{action_label} organizer application: {profile.organization_name}',
            message=f'@{profile.user.username} submitted "{profile.organization_name}" for admin confirmation.',
            notification_type='system',
        )
        for admin in admins
    ])


class OrganizerRegistrationView(generics.CreateAPIView):

    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        profile = serializer.save(user=self.request.user)
        _notify_admins_of_organizer_application(profile)


class MyOrganizerProfileView(generics.RetrieveUpdateAPIView):

    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return get_object_or_404(
            OrganizerProfile,
            user=self.request.user,
        )

    def perform_update(self, serializer):
        resubmit = bool(self.request.data.get('resubmit')) or serializer.instance.status == 'rejected'
        if resubmit:
            profile = serializer.save(status='pending', rejection_reason='')
            _notify_admins_of_organizer_application(profile, is_resubmission=True)
        else:
            serializer.save()


def _get_organizer_portal(user):
    profile = OrganizerProfile.objects.filter(user=user).first()
    if profile is None:
        return None, None
    state, _ = OrganizerPortalState.objects.get_or_create(
        user=user,
        defaults={
            'paid_players': {},
            'attendance': {},
            'settings': {
                'Alert me for each join request': True,
                'Auto-promote from waitlist': True,
                'Send reminders 2 hours before': True,
            },
        },
    )
    return profile, state


class OrganizerPortalStateView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        profile, state = _get_organizer_portal(request.user)
        notifications = Notification.objects.filter(recipient=request.user)[:20]
        if profile is None:
            return Response({
                'registered': False,
                'organizer': None,
                'hosted_games': [],
                'past_games': [],
                'participants_by_game': {},
                'portal_state': None,
                'announcements': [],
                'notifications': NotificationSerializer(notifications, many=True).data,
            })

        now = timezone.now()
        hosted_games = Game.objects.filter(host=request.user).order_by('date_time')
        upcoming_games = hosted_games.filter(date_time__gte=now)
        past_games = hosted_games.filter(date_time__lt=now).order_by('-date_time')[:15]

        participations = GameParticipation.objects.filter(
            game__host=request.user,
        ).select_related('player', 'game').order_by('joined_at')

        participants_by_game = {}
        for p in participations:
            participants_by_game.setdefault(str(p.game_id), []).append({
                'id': p.id,
                'player_id': p.player_id,
                'player_name': p.player.username,
                'status': p.status,
            })

        announcements = OrganizerAnnouncement.objects.filter(user=request.user)[:15]

        return Response({
            'registered': True,
            'organizer': OrganizerProfileSerializer(profile).data,
            'hosted_games': GameSerializer(upcoming_games, many=True, context={'request': request}).data,
            'past_games': GameSerializer(past_games, many=True, context={'request': request}).data,
            'participants_by_game': participants_by_game,
            'portal_state': OrganizerPortalStateSerializer(state).data,
            'announcements': OrganizerAnnouncementSerializer(announcements, many=True).data,
            'notifications': NotificationSerializer(notifications, many=True).data,
        })

    def post(self, request):
        if OrganizerProfile.objects.filter(user=request.user).exists():
            return Response(
                {'detail': 'Organizer profile already exists.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        org_name = str(request.data.get('organization_name', '')).strip()
        if not org_name:
            return Response(
                {'organization_name': 'Organization name is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        profile = OrganizerProfile.objects.create(
            user=request.user,
            organization_name=org_name,
            description=str(request.data.get('description', '')).strip(),
            contact_email=request.data.get('contact_email', request.user.email),
            contact_number=request.data.get('contact_number', ''),
        )
        _, state = _get_organizer_portal(request.user)
        _notify_admins_of_organizer_application(profile)
        return Response(
            {
                'registered': True,
                'organizer': OrganizerProfileSerializer(profile).data,
                'portal_state': OrganizerPortalStateSerializer(state).data,
            },
            status=status.HTTP_201_CREATED,
        )

    def patch(self, request):
        profile, state = _get_organizer_portal(request.user)
        if profile is None:
            return Response(
                {'detail': 'Register as an organizer first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        profile_updated = []
        for field in ['organization_name', 'description', 'contact_email', 'contact_number', 'website']:
            if field in request.data:
                setattr(profile, field, request.data[field])
                profile_updated.append(field)
        if profile_updated:
            profile.save(update_fields=profile_updated + ['updated_at'])

        state_updated = []
        for field in ['paid_players', 'attendance', 'settings']:
            if field in request.data and isinstance(request.data[field], dict):
                setattr(state, field, request.data[field])
                state_updated.append(field)
        if state_updated:
            state.save(update_fields=state_updated + ['updated_at'])

        return Response({
            'organizer': OrganizerProfileSerializer(profile).data,
            'portal_state': OrganizerPortalStateSerializer(state).data,
        })


class OrganizerPortalGameCreateView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        profile, _ = _get_organizer_portal(request.user)
        if profile is None:
            return Response(
                {'detail': 'Register as an organizer first.'},
                status=status.HTTP_403_FORBIDDEN,
            )
        payload = request.data.copy()
        if not payload.get('date_time'):
            payload['date_time'] = (timezone.now() + timedelta(days=2)).isoformat()
        if not payload.get('venue_name'):
            payload['venue_name'] = profile.organization_name or 'Venue TBD'
        if not payload.get('address'):
            payload['address'] = 'Address TBD'
        serializer = GameSerializer(data=payload, context={'request': request})
        serializer.is_valid(raise_exception=True)
        game = serializer.save(host=request.user)
        return Response(
            GameSerializer(game, context={'request': request}).data,
            status=status.HTTP_201_CREATED,
        )


class OrganizerPortalGameUpdateView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, game_id):
        game = get_object_or_404(Game, pk=game_id, host=request.user)
        updated_fields = []
        if 'status' in request.data and request.data['status'] in ('open', 'cancelled', 'completed'):
            game.status = request.data['status']
            updated_fields.append('status')
        if 'date_time' in request.data:
            dt = parse_datetime(str(request.data['date_time']))
            if dt is None:
                return Response({'date_time': 'Invalid datetime.'}, status=status.HTTP_400_BAD_REQUEST)
            if timezone.is_naive(dt):
                dt = timezone.make_aware(dt, timezone.get_current_timezone())
            game.date_time = dt
            updated_fields.append('date_time')
        if updated_fields:
            game.save(update_fields=updated_fields + ['updated_at'])
        return Response(GameSerializer(game, context={'request': request}).data)


class OrganizerPortalPromoteView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        participation_id = request.data.get('participation_id')
        participation = get_object_or_404(
            GameParticipation,
            pk=participation_id,
            game__host=request.user,
        )
        participation.status = 'confirmed'
        participation.save(update_fields=['status', 'updated_at'])
        Notification.objects.create(
            recipient=participation.player,
            title='Waitlist promoted',
            message=f'You have been promoted to confirmed in "{participation.game.title}".',
            notification_type='game_joined',
            related_game=participation.game,
        )
        return Response({
            'id': participation.id,
            'player_id': participation.player_id,
            'player_name': participation.player.username,
            'status': participation.status,
        })


class OrganizerPortalMessageView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        audience = str(request.data.get('audience', 'All players')).strip() or 'All players'
        message = str(request.data.get('message', '')).strip()
        if not message:
            return Response({'message': 'Message cannot be empty.'}, status=status.HTTP_400_BAD_REQUEST)

        qs = GameParticipation.objects.filter(game__host=request.user)
        if audience == 'Waitlist':
            qs = qs.filter(status='waitlisted')
        else:
            qs = qs.filter(status='confirmed')

        recipient_ids = list(qs.values_list('player_id', flat=True).distinct())
        if recipient_ids:
            Notification.objects.bulk_create([
                Notification(
                    recipient_id=uid,
                    title='Organizer announcement',
                    message=message,
                    notification_type='new_message',
                )
                for uid in recipient_ids
            ])

        announcement = OrganizerAnnouncement.objects.create(
            user=request.user,
            audience=audience,
            message=message,
            recipient_count=len(recipient_ids),
        )
        return Response(OrganizerAnnouncementSerializer(announcement).data, status=status.HTTP_201_CREATED)


class StaffOrganizerApplicationListView(generics.ListAPIView):
    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        qs = OrganizerProfile.objects.select_related('user').order_by('-created_at')
        status_filter = self.request.query_params.get('status')
        if status_filter in ('pending', 'approved', 'rejected', 'suspended'):
            qs = qs.filter(status=status_filter)
        return qs


class StaffOrganizerDecisionView(APIView):
    permission_classes = [IsAdminUser]

    def post(self, request, pk):
        profile = get_object_or_404(OrganizerProfile, pk=pk)
        decision = str(request.data.get('decision', '')).strip().lower()
        reason = str(request.data.get('reason', '')).strip()

        if decision == 'approve':
            profile.status = 'approved'
            profile.rejection_reason = ''
            profile.save(update_fields=['status', 'rejection_reason', 'updated_at'])
            Notification.objects.create(
                recipient=profile.user,
                title=f'Organizer application approved: {profile.organization_name}',
                message=f'Your organizer application for "{profile.organization_name}" has been confirmed by an administrator.',
                notification_type='system',
            )
        elif decision == 'reject':
            profile.status = 'rejected'
            profile.rejection_reason = reason
            profile.save(update_fields=['status', 'rejection_reason', 'updated_at'])
            Notification.objects.create(
                recipient=profile.user,
                title=f'Organizer application rejected: {profile.organization_name}',
                message=(
                    f'Your organizer application for "{profile.organization_name}" was not approved.'
                    + (f' Reason: {reason}' if reason else '')
                ),
                notification_type='system',
            )
        elif decision == 'suspend':
            profile.status = 'suspended'
            profile.rejection_reason = reason
            profile.save(update_fields=['status', 'rejection_reason', 'updated_at'])
            Notification.objects.create(
                recipient=profile.user,
                title=f'Organizer status suspended: {profile.organization_name}',
                message=(
                    f'Your organizer profile "{profile.organization_name}" has been suspended.'
                    + (f' Reason: {reason}' if reason else '')
                ),
                notification_type='system',
            )
        else:
            return Response(
                {'detail': 'decision must be "approve", "reject", or "suspend".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(OrganizerProfileSerializer(profile).data)
