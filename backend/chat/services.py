from participation.models import GameParticipation
from notifications.models import Notification
from games.models import Game
from safety.models import UserBlock
from safety.services import is_blocked_by

from .models import GameChatMessage


def is_game_chat_participant(user, game):
    """Return True if user is the game host or a confirmed participant."""
    if not user or not user.is_authenticated or not game:
        return False
    if is_blocked_by(game.host_id, user):
        return False
    if game.host_id == user.id:
        return True
    return GameParticipation.objects.filter(
        game=game,
        player=user,
        status='confirmed',
    ).exists()


def get_authorized_game_for_chat(user, game_id):
    """Fetch Game and verify chat membership. Returns (game, is_authorized)."""
    game = Game.objects.filter(pk=game_id).first()
    if not game:
        return None, False
    return game, is_game_chat_participant(user, game)


def can_post_to_game_chat(game):
    """Return (allowed, error_message) based on game status."""
    if game.status == 'cancelled':
        return False, 'Chat is unavailable for cancelled games.'
    if game.status == 'completed':
        return False, 'Chat is closed for completed games.'
    return True, None


def create_game_chat_message(game, user, message_text):
    """Persist a GameChatMessage and notify other confirmed participants."""
    chat_message = GameChatMessage.objects.create(
        game=game,
        sender=user,
        message=message_text,
    )
    recipient_ids = set(
        GameParticipation.objects.filter(
            game=game,
            status='confirmed',
        ).values_list('player_id', flat=True)
    )
    recipient_ids.add(game.host_id)
    blocked_by_sender = set(
        UserBlock.objects.filter(blocker=user).values_list('blocked_id', flat=True)
    )
    notifications = [
        Notification(
            recipient_id=recipient_id,
            title='New game chat message',
            message=f'{user.username} sent a message in "{game.title}".',
            notification_type='new_message',
            related_game=game,
        )
        for recipient_id in recipient_ids
        if recipient_id != user.id and recipient_id not in blocked_by_sender
    ]
    if notifications:
        Notification.objects.bulk_create(notifications)
    return chat_message
