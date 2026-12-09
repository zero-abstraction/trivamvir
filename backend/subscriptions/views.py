
from django.utils import timezone
from django.db import transaction
from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .models import Subscription
from .serializers import SubscriptionSerializer
from .services import (
    PLAN_PRICES_INR,
    add_plan_period,
    expire_subscriptions_for_user,
    get_active_subscription,
)


class MySubscriptionsView(generics.ListCreateAPIView):

    serializer_class = SubscriptionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        expire_subscriptions_for_user(self.request.user)
        return Subscription.objects.filter(
            user=self.request.user
        ).order_by('-created_at')

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        expire_subscriptions_for_user(request.user)
        plan = request.data.get('plan')
        if plan not in PLAN_PRICES_INR:
            return Response(
                {'plan': ['Plan must be "monthly" or "yearly".']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        now = timezone.now()
        current_subscription = get_active_subscription(request.user)
        period_start = max(now, current_subscription.end_date) if current_subscription else now
        end_date = add_plan_period(period_start, plan)

        # TODO(payment-gateway): Replace demo activation with verified payment callbacks.
        subscription = Subscription.objects.create(
            user=request.user,
            plan=plan,
            status='active',
            amount_inr=PLAN_PRICES_INR[plan],
            start_date=now,
            end_date=end_date,
        )
        Subscription.objects.filter(
            user=request.user,
            status='active',
        ).exclude(pk=subscription.pk).update(status='cancelled')
        return Response(
            SubscriptionSerializer(subscription).data,
            status=status.HTTP_201_CREATED,
        )


class CurrentSubscriptionView(generics.ListAPIView):

    serializer_class = SubscriptionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        subscription = get_active_subscription(self.request.user)
        return Subscription.objects.filter(pk=subscription.pk) if subscription else Subscription.objects.none()
