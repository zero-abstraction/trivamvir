from django.shortcuts import get_object_or_404
from rest_framework import generics, status
from rest_framework.permissions import IsAdminUser, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import SafetyIncident, UserBlock, UserReport
from .serializers import (
    SafetyIncidentSerializer,
    UserBlockSerializer,
    UserReportSerializer,
)


class BlockUserView(generics.CreateAPIView):

    serializer_class = UserBlockSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(blocker=self.request.user)


class UnblockUserView(APIView):

    permission_classes = [IsAuthenticated]

    def delete(self, request, user_id):
        block = get_object_or_404(
            UserBlock,
            blocker=request.user,
            blocked_id=user_id,
        )
        blocked_username = block.blocked.username
        block.delete()
        return Response(
            {'detail': f'@{blocked_username} has been unblocked.'},
            status=status.HTTP_200_OK,
        )


class MyBlockedUsersView(generics.ListAPIView):

    serializer_class = UserBlockSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            UserBlock.objects.filter(blocker=self.request.user)
            .select_related('blocked', 'blocked__profile')
            .order_by('-created_at')
        )


class ReportUserView(generics.CreateAPIView):

    serializer_class = UserReportSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(reporter=self.request.user)


class MyReportsView(generics.ListAPIView):

    serializer_class = UserReportSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (
            UserReport.objects.filter(reporter=self.request.user)
            .select_related('reported_user', 'reported_user__profile')
            .order_by('-created_at')
        )


class StaffUserReportListView(generics.ListAPIView):
    """Staff-only view for manually reviewing submitted user reports."""

    serializer_class = UserReportSerializer
    permission_classes = [IsAdminUser]

    def get_queryset(self):
        return (
            UserReport.objects.all()
            .select_related('reporter', 'reported_user', 'reported_user__profile')
            .order_by('-created_at')
        )


class CreateSafetyIncidentView(generics.CreateAPIView):

    serializer_class = SafetyIncidentSerializer
    permission_classes = [IsAuthenticated]

    def perform_create(self, serializer):
        serializer.save(reported_by=self.request.user)


class MySafetyIncidentsView(generics.ListAPIView):

    serializer_class = SafetyIncidentSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return SafetyIncident.objects.filter(
            reported_by=self.request.user
        )
