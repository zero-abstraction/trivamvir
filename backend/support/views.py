from rest_framework import generics
from rest_framework.permissions import IsAdminUser, IsAuthenticated

from .models import SupportTicket
from .serializers import SupportTicketSerializer, SupportTicketUpdateSerializer


class SupportTicketListCreateView(generics.ListCreateAPIView):
    serializer_class = SupportTicketSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return SupportTicket.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class SupportTicketDetailView(generics.RetrieveUpdateAPIView):
    serializer_class = SupportTicketUpdateSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        if self.request.user.is_staff:
            return SupportTicket.objects.all()
        return SupportTicket.objects.filter(user=self.request.user)


class StaffSupportTicketListView(generics.ListAPIView):
    """Staff-only view for manually reviewing all user support complaints."""

    serializer_class = SupportTicketSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        return SupportTicket.objects.select_related('user').all()
