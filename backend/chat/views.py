from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db.models import Q
from rest_framework import generics
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import IsAuthenticated

from .models import GameChatMessage
from .serializers import GameChatMessageSerializer
from safety.services import get_blocker_ids_for
from .services import (
    can_post_to_game_chat,
    create_game_chat_message,
    is_game_chat_participant,
)


class GameChatPagination(PageNumberPagination):
    page_size = 50
    page_size_query_param = 'page_size'
    max_page_size = 100


class GameChatListCreateView(generics.ListCreateAPIView):
    serializer_class = GameChatMessageSerializer
    permission_classes = [IsAuthenticated]
    pagination_class = GameChatPagination

    def paginate_queryset(self, queryset):
        if (
            'page' not in self.request.query_params
            and 'page_size' not in self.request.query_params
        ):
            return None
        return super().paginate_queryset(queryset)

    def get_queryset(self):
        user = self.request.user
        can_access_chat = Q(game__host=user) | Q(
            game__participations__player=user,
            game__participations__status='confirmed',
        )
        queryset = GameChatMessage.objects.filter(
            can_access_chat
        ).select_related('game', 'sender').distinct()
        blocker_ids = get_blocker_ids_for(user)
        if blocker_ids:
            queryset = queryset.exclude(
                Q(sender_id__in=blocker_ids) | Q(game__host_id__in=blocker_ids)
            )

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

        if not is_game_chat_participant(user, game):
            raise PermissionDenied(
                'Only the game host and confirmed players can send messages.'
            )
        allowed, reason = can_post_to_game_chat(game)
        if not allowed:
            raise ValidationError(reason)

        msg = create_game_chat_message(
            game=game,
            user=user,
            message_text=serializer.validated_data['message'],
        )
        serializer.instance = msg

        channel_layer = get_channel_layer()
        if channel_layer is not None:
            payload = {
                'id': msg.id,
                'game': msg.game_id,
                'sender': msg.sender_id,
                'sender_username': user.username,
                'message': msg.message,
                'created_at': msg.created_at.isoformat(),
            }
            try:
                async_to_sync(channel_layer.group_send)(
                    f'game_chat_{game.id}',
                    {'type': 'chat.message', 'payload': payload},
                )
            except Exception:
                # Message is already persisted in DB; ignore transient layer broadcast failures.
                pass
