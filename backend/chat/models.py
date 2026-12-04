from django.conf import settings
from django.db import models


class GameChatMessage(models.Model):
    game = models.ForeignKey(
        'games.Game',
        on_delete=models.CASCADE,
        related_name='chat_messages',
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='game_chat_messages',
    )
    message = models.CharField(max_length=2000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [
            models.Index(fields=['game', 'created_at', 'id'], name='chat_game_created_idx'),
        ]

    def __str__(self):
        return f'{self.sender} in {self.game}'
