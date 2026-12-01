from django.db.models import Q
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import IsAuthenticated

from participation.models import GameParticipation
from notifications.models import Notification

from .models import GameChatMessage
from .serializers import GameChatMessageSerializer


class GameChatListCreateView(generics.ListCreateAPIView):
    serializer_class = GameChatMessageSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        can_access_chat = Q(game__host=user) | Q(
            game__participations__player=user,
            game__participations__status='confirmed',
        )
        queryset = GameChatMessage.objects.filter(
            can_access_chat
        ).select_related('game', 'sender').distinct()

        game_id = self.request.query_params.get('game')
        if game_id:
            try:
                game_id = int(game_id)
            except ValueError as exc:
                raise ValidationError({'game': 'Provide a valid game ID.'}) from exc
            if game_id < 1:
                raise ValidationError({'game': 'Provide a valid game ID.'})
            queryset = queryset.filter(game_id=game_id)
        return queryset

    def perform_create(self, serializer):
        game = serializer.validated_data['game']
        user = self.request.user
        is_confirmed_player = GameParticipation.objects.filter(
            game=game,
            player=user,
            status='confirmed',
        ).exists()

        if game.host_id != user.id and not is_confirmed_player:
            raise PermissionDenied(
                'Only the game host and confirmed players can send messages.'
            )
        if game.status == 'cancelled':
            raise ValidationError('Chat is unavailable for cancelled games.')
        serializer.save(sender=user)
        recipient_ids = set(
            GameParticipation.objects.filter(
                game=game,
                status='confirmed',
            ).values_list('player_id', flat=True)
        )
        recipient_ids.add(game.host_id)
        notifications = [
            Notification(
                recipient_id=recipient_id,
                title='New game chat message',
                message=f'{user.username} sent a message in "{game.title}".',
                notification_type='new_message',
                related_game=game,
            )
            for recipient_id in recipient_ids
            if recipient_id != user.id
        ]
        Notification.objects.bulk_create(notifications)
