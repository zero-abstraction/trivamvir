import time
from collections import deque

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from safety.services import is_blocked_by

from .services import (
    can_post_to_game_chat,
    create_game_chat_message,
    get_authorized_game_for_chat,
)

MAX_MESSAGE_LENGTH = 2000
MAX_PAYLOAD_BYTES = 8192
RATE_LIMIT_WINDOW_SECONDS = 10.0
RATE_LIMIT_MAX_MESSAGES = 10


class GameChatConsumer(AsyncJsonWebsocketConsumer):
    """Real-time WebSocket consumer scoped to a single Game session."""

    async def connect(self):
        self.group_name = None
        self.game_id = None
        self._recent_timestamps = deque()

        raw_game_id = self.scope['url_route']['kwargs'].get('game_id')
        try:
            game_id = int(raw_game_id)
        except (TypeError, ValueError):
            await self.close(code=4000)
            return

        if game_id < 1:
            await self.close(code=4000)
            return

        user = self.scope.get('user')
        if not user or not user.is_authenticated:
            await self.close(code=4001)
            return

        game, is_authorized = await database_sync_to_async(get_authorized_game_for_chat)(
            user, game_id
        )
        if not game or not is_authorized or game.status == 'cancelled':
            await self.close(code=4003)
            return

        self.game_id = game_id
        self.group_name = f'game_chat_{game_id}'
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, close_code):
        if self.group_name:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None, **kwargs):
        if bytes_data is not None or text_data is None:
            await self.send_json({'type': 'error', 'detail': 'Invalid message format.'})
            return
        if len(text_data.encode('utf-8')) > MAX_PAYLOAD_BYTES:
            await self.send_json({'type': 'error', 'detail': 'Payload is too large.'})
            return
        try:
            await super().receive(text_data=text_data, **kwargs)
        except ValueError:
            await self.send_json({'type': 'error', 'detail': 'Invalid JSON payload.'})

    async def receive_json(self, content, **kwargs):
        if not isinstance(content, dict):
            await self.send_json({'type': 'error', 'detail': 'Invalid message payload.'})
            return

        raw_message = content.get('message')
        if not isinstance(raw_message, str):
            await self.send_json({'type': 'error', 'detail': 'Message text is required.'})
            return

        text = raw_message.strip()
        if not text:
            await self.send_json({'type': 'error', 'detail': 'Message cannot be empty.'})
            return
        if len(text) > MAX_MESSAGE_LENGTH:
            await self.send_json(
                {
                    'type': 'error',
                    'detail': f'Message cannot exceed {MAX_MESSAGE_LENGTH} characters.',
                }
            )
            return

        now = time.monotonic()
        while (
            self._recent_timestamps
            and now - self._recent_timestamps[0] > RATE_LIMIT_WINDOW_SECONDS
        ):
            self._recent_timestamps.popleft()
        if len(self._recent_timestamps) >= RATE_LIMIT_MAX_MESSAGES:
            await self.send_json(
                {
                    'type': 'error',
                    'detail': 'You are sending messages too quickly. Please wait a moment.',
                }
            )
            return
        self._recent_timestamps.append(now)

        user = self.scope['user']
        payload, error_detail = await self._persist_message(user, self.game_id, text)
        if error_detail:
            await self.send_json({'type': 'error', 'detail': error_detail})
            return

        await self.channel_layer.group_send(
            self.group_name,
            {
                'type': 'chat.message',
                'payload': payload,
            },
        )

    @database_sync_to_async
    def _persist_message(self, user, game_id, text):
        game, is_authorized = get_authorized_game_for_chat(user, game_id)
        if not game or not is_authorized:
            return None, 'Only the game host and confirmed players can send messages.'
        allowed, reason = can_post_to_game_chat(game)
        if not allowed:
            return None, reason

        msg = create_game_chat_message(game=game, user=user, message_text=text)
        return {
            'id': msg.id,
            'game': msg.game_id,
            'sender': msg.sender_id,
            'sender_username': user.username,
            'message': msg.message,
            'created_at': msg.created_at.isoformat(),
        }, None

    async def chat_message(self, event):
        payload = event['payload']
        sender_id = payload.get('sender')
        user = self.scope.get('user')
        if sender_id and await database_sync_to_async(is_blocked_by)(sender_id, user):
            return
        await self.send_json(
            {
                'type': 'chat_message',
                'message': payload,
            }
        )
