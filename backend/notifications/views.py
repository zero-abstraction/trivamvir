from django.utils import timezone
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from games.models import Game

from .models import Notification
from .serializers import NotificationSerializer


def ensure_completion_reminder_notifications(user):
    """Notify the matchmaker when any of their open games reaches its scheduled time."""
    if not user or not user.is_authenticated:
        return
    due_games = Game.objects.filter(
        host=user,
        status='open',
        date_time__lte=timezone.now(),
    )
    for game in due_games:
        exists = Notification.objects.filter(
            recipient=user,
            related_game=game,
            notification_type='game_reminder',
            title='Mark game as completed',
        ).exists()
        if not exists:
            Notification.objects.create(
                recipient=user,
                title='Mark game as completed',
                message=(
                    f'"{game.title}" at {game.venue_name} has reached its scheduled time. '
                    'Open the game page to mark it as completed.'
                ),
                notification_type='game_reminder',
                related_game=game,
            )


class NotificationListView(generics.ListAPIView):

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ensure_completion_reminder_notifications(self.request.user)
        return Notification.objects.filter(
            recipient=self.request.user
        ).select_related('related_game')


class UnreadNotificationListView(generics.ListAPIView):

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ensure_completion_reminder_notifications(self.request.user)
        return Notification.objects.filter(
            recipient=self.request.user,
            is_read=False
        ).select_related('related_game')


class MarkNotificationReadView(generics.UpdateAPIView):

    serializer_class = NotificationSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Notification.objects.filter(
            recipient=self.request.user
        )

    def update(self, request, *args, **kwargs):
        notification = self.get_object()
        notification.is_read = True
        notification.save(update_fields=['is_read'])

        return Response(
            NotificationSerializer(notification).data
        )
