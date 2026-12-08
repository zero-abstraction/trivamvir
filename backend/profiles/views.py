
from django.contrib.auth import get_user_model
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated, IsAuthenticatedOrReadOnly
from rest_framework.response import Response
from rest_framework.views import APIView

from safety.services import is_blocked_by

from .models import Profile
from .serializers import ProfileSerializer
from .services import build_player_profile_payloads

User = get_user_model()


class MyProfileView(generics.RetrieveUpdateAPIView):

    serializer_class = ProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        profile, created = Profile.objects.get_or_create(
            user=self.request.user
        )
        return profile


class PublicProfileDetailView(APIView):
    """Return a player's public profile along with ratings from co-players."""

    permission_classes = [IsAuthenticatedOrReadOnly]

    def get(self, request, user_id):
        user = get_object_or_404(User, pk=user_id, is_active=True)
        if is_blocked_by(user.id, request.user):
            return Response({'detail': 'Profile not found.'}, status=404)
        payload = build_player_profile_payloads(
            [user],
            viewer=request.user,
            ratings_limit=50,
        )[0]
        return Response(payload)
