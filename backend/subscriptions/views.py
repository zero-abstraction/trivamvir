
from datetime import timedelta

from django.utils import timezone
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Subscription
from .serializers import SubscriptionSerializer


class MySubscriptionsView(generics.ListCreateAPIView):

    serializer_class = SubscriptionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Subscription.objects.filter(
            user=self.request.user
        ).order_by('-created_at')

    def create(self, request, *args, **kwargs):
        plan = request.data.get('plan', 'monthly')
        if plan not in ('monthly', 'yearly'):
            return Response(
                {'plan': ['Plan must be "monthly" or "yearly".']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        days = 365 if plan == 'yearly' else 30

        Subscription.objects.filter(user=request.user, status='active').update(
            status='cancelled'
        )
        subscription = Subscription.objects.create(
            user=request.user,
            plan=plan,
            status='active',
            start_date=now,
            end_date=now + timedelta(days=days),
        )
        return Response(
            SubscriptionSerializer(subscription).data,
            status=status.HTTP_201_CREATED,
        )


class CurrentSubscriptionView(generics.ListAPIView):

    serializer_class = SubscriptionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        from django.utils import timezone

        now = timezone.now()

        return Subscription.objects.filter(
            user=self.request.user,
            status='active',
            start_date__lte=now,
            end_date__gt=now
        ).order_by('-created_at')[:1]
