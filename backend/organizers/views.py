
from django.shortcuts import get_object_or_404
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from .models import OrganizerProfile
from .serializers import OrganizerProfileSerializer


class OrganizerRegistrationView(generics.CreateAPIView):

    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class MyOrganizerProfileView(generics.RetrieveUpdateAPIView):

    serializer_class = OrganizerProfileSerializer
    permission_classes = [IsAuthenticated]

    def get_object(self):
        return get_object_or_404(
            OrganizerProfile,
            user=self.request.user,
        )
