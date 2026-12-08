
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.exceptions import PermissionDenied

from games.models import Game
from games.serializers import GameSerializer
from notifications.models import Notification
from safety.services import get_blocker_ids_for, is_blocked_by
from .models import GameParticipation
from .serializers import GameParticipationSerializer, display_name_for_user


class MyParticipationsView(generics.ListAPIView):

    serializer_class = GameParticipationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = GameParticipation.objects.filter(
            player=self.request.user
        ).select_related('game')
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(game__host_id__in=blocker_ids)
        return qs


class GameParticipantsView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, game_id):
        game = get_object_or_404(Game.objects.select_related('host'), pk=game_id)
        user = request.user
        blocker_ids = get_blocker_ids_for(user)
        if game.host_id in blocker_ids:
            raise PermissionDenied('This game is unavailable.')
        is_confirmed_player = GameParticipation.objects.filter(
            game=game,
            player=user,
            status='confirmed',
        ).exists()
        if game.host_id != user.id and not is_confirmed_player:
            raise PermissionDenied(
                'Only the game host and confirmed players can view participants.'
            )

        qs = GameParticipation.objects.filter(
            game=game,
            status='confirmed',
        ).select_related('game', 'player', 'player__profile')
        if blocker_ids:
            qs = qs.exclude(player_id__in=blocker_ids)

        game_data = GameSerializer(game, context={'request': request}).data
        host_entry = {
            'id': None,
            'game': game.id,
            'game_details': game_data,
            'player': game.host_id,
            'player_name': display_name_for_user(game.host),
            'player_username': game.host.username,
            'role': 'host',
            'is_host': True,
            'status': 'confirmed',
            'joined_at': game.created_at,
            'updated_at': game.updated_at,
        }
        participant_entries = GameParticipationSerializer(
            qs,
            many=True,
            context={'request': request},
        ).data
        return Response([host_entry, *participant_entries])


class JoinGameView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request, game_id):

        with transaction.atomic():

            game = get_object_or_404(
                Game.objects.select_for_update(),
                pk=game_id
            )

            if game.host_id == request.user.id:
                return Response(
                    {"error": "You are already the host of this game."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if is_blocked_by(game.host_id, request.user):
                return Response(
                    {"error": "This game is unavailable."},
                    status=status.HTTP_403_FORBIDDEN
                )

            if game.status != 'open':
                return Response(
                    {"error": "This game is not open for joining."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            participation = GameParticipation.objects.filter(
                game=game,
                player=request.user
            ).first()

            if participation and participation.status in ('pending', 'confirmed', 'waitlisted'):
                return Response(
                    {"error": "You have already requested or joined this game."},
                    status=status.HTTP_400_BAD_REQUEST
                )

            if participation:
                participation.status = 'pending'
                participation.save()
            else:
                participation = GameParticipation.objects.create(
                    game=game,
                    player=request.user,
                    status='pending',
                )

            Notification.objects.create(
                recipient=game.host,
                title='New join request',
                message=f'{request.user.username} requested to join "{game.title}".',
                notification_type='game_joined',
                related_game=game,
            )

        return Response(
            GameParticipationSerializer(participation).data,
            status=status.HTTP_201_CREATED
        )


class RespondJoinRequestView(APIView):
    """Allow a game's creator to accept or reject a pending join request."""

    permission_classes = [IsAuthenticated]

    def post(self, request, game_id, participation_id):
        action = str(request.data.get('action', '')).strip().lower()
        if action not in ('approve', 'reject'):
            return Response(
                {'error': 'Action must be "approve" or "reject".'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            game = get_object_or_404(
                Game.objects.select_for_update(),
                pk=game_id,
            )

            if game.host_id != request.user.id:
                raise PermissionDenied(
                    'Only the game creator can approve or reject join requests.'
                )

            if game.status != 'open':
                return Response(
                    {'error': 'Requests can only be reviewed while the game is open.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            participation = get_object_or_404(
                GameParticipation.objects.select_related('player'),
                pk=participation_id,
                game=game,
            )

            if participation.status != 'pending':
                return Response(
                    {'error': 'This join request has already been handled.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if action == 'approve':
                confirmed_count = GameParticipation.objects.filter(
                    game=game,
                    status='confirmed',
                ).count()
                if confirmed_count + 1 < game.max_players:
                    participation.status = 'confirmed'
                    notif_title = 'Join request approved'
                    notif_message = f'{request.user.username} accepted your request to join "{game.title}".'
                    notif_type = 'game_joined'
                else:
                    participation.status = 'waitlisted'
                    notif_title = 'Waitlisted for game'
                    notif_message = (
                        f'"{game.title}" is currently full, so {request.user.username} '
                        'placed you on the waitlist.'
                    )
                    notif_type = 'waitlist_promoted'
            else:
                participation.status = 'rejected'
                notif_title = 'Join request declined'
                notif_message = f'{request.user.username} declined your request to join "{game.title}".'
                notif_type = 'game_updated'

            participation.save()

            Notification.objects.create(
                recipient=participation.player,
                title=notif_title,
                message=notif_message,
                notification_type=notif_type,
                related_game=game,
            )

        return Response(
            GameParticipationSerializer(participation).data,
            status=status.HTTP_200_OK,
        )


class LeaveGameView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request, game_id):

        with transaction.atomic():

            game = get_object_or_404(
                Game.objects.select_for_update(),
                pk=game_id
            )

            participation = get_object_or_404(
                GameParticipation,
                game=game,
                player=request.user,
                status__in=['pending', 'confirmed', 'waitlisted']
            )

            was_confirmed = participation.status == 'confirmed'

            participation.status = 'cancelled'
            participation.save()
            if was_confirmed and game.host_id != request.user.id:
                Notification.objects.create(
                    recipient=game.host,
                    title='A player left your game',
                    message=f'{request.user.username} left "{game.title}".',
                    notification_type='game_updated',
                    related_game=game,
                )

            promoted_player = None

            if was_confirmed:

                promoted_player = (
                    GameParticipation.objects
                    .filter(game=game, status='waitlisted')
                    .order_by('joined_at')
                    .first()
                )

                if promoted_player:
                    promoted_player.status = 'confirmed'
                    promoted_player.save()
                    Notification.objects.create(
                        recipient=promoted_player.player,
                        title='You joined the game',
                        message=f'A place opened in "{game.title}" and you are now confirmed.',
                        notification_type='waitlist_promoted',
                        related_game=game,
                    )

        return Response({
            "message": "You have left the game.",
            "promoted_player_id": (
                promoted_player.player_id if promoted_player else None
            )
        })


