
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from .models import PlayerRating
from .serializers import PlayerRatingSerializer
from notifications.models import Notification
from safety.services import get_blocker_ids_for


class SubmitRatingView(generics.CreateAPIView):

    serializer_class = PlayerRatingSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        rating = serializer.save(reviewer=self.request.user)
        Notification.objects.create(
            recipient=rating.reviewed_player,
            title='You received a game rating',
            message=f'{self.request.user.username} left you a {rating.rating}-star rating.',
            notification_type='rating_received',
            related_game=rating.game,
        )


class MyReceivedRatingsView(generics.ListAPIView):

    serializer_class = PlayerRatingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        qs = PlayerRating.objects.filter(
            reviewed_player=self.request.user
        ).order_by('-created_at')
        blocker_ids = get_blocker_ids_for(self.request.user)
        if blocker_ids:
            qs = qs.exclude(reviewer_id__in=blocker_ids)
        return qs


class MyGivenRatingsView(generics.ListAPIView):

    serializer_class = PlayerRatingSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return PlayerRating.objects.filter(
            reviewer=self.request.user
        ).order_by('-created_at')
