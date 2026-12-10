import json
import uuid

from django.conf import settings
from django.db import transaction
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework import generics, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Subscription
from .serializers import SubscriptionSerializer
from .services import (
    PLAN_PRICES_INR,
    RazorpayGatewayError,
    activate_subscription,
    create_razorpay_order,
    expire_subscriptions_for_user,
    get_active_subscription,
    is_razorpay_configured,
    verify_razorpay_signature,
    verify_razorpay_webhook_signature,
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
        if is_razorpay_configured():
            return Response(
                {
                    'detail': (
                        'Direct activation is disabled when Razorpay is enabled. '
                        'Use /api/subscriptions/razorpay/order/ instead.'
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        expire_subscriptions_for_user(request.user)
        plan = request.data.get('plan')
        if plan not in PLAN_PRICES_INR:
            return Response(
                {'plan': ['Plan must be "monthly" or "yearly".']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        subscription = Subscription.objects.create(
            user=request.user,
            plan=plan,
            status='pending',
            amount_inr=PLAN_PRICES_INR[plan],
        )
        subscription = activate_subscription(subscription)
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


class RazorpayCreateOrderView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):
        plan = request.data.get('plan')
        if plan not in PLAN_PRICES_INR:
            return Response(
                {'plan': ['Plan must be "monthly" or "yearly".']},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not is_razorpay_configured():
            return Response(
                {'detail': 'Razorpay payment gateway is not configured on the server.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        amount_inr = PLAN_PRICES_INR[plan]
        receipt = f'sub_{request.user.pk}_{uuid.uuid4().hex[:12]}'
        try:
            order = create_razorpay_order(
                amount_inr=amount_inr,
                receipt=receipt,
                notes={
                    'user_id': str(request.user.pk),
                    'plan': plan,
                },
            )
        except RazorpayGatewayError as exc:
            return Response(
                {'detail': str(exc)},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        subscription = Subscription.objects.create(
            user=request.user,
            plan=plan,
            status='pending',
            amount_inr=amount_inr,
            razorpay_order_id=order['id'],
        )

        profile = getattr(request.user, 'profile', None)
        prefill_name = (
            getattr(profile, 'full_name', '')
            or getattr(request.user, 'username', '')
            or ''
        )
        return Response(
            {
                'subscription_id': subscription.id,
                'order_id': order['id'],
                'amount': order.get('amount', amount_inr * 100),
                'amount_inr': amount_inr,
                'currency': order.get('currency', 'INR'),
                'key_id': settings.RAZORPAY_KEY_ID,
                'plan': plan,
                'prefill': {
                    'name': prefill_name,
                    'email': getattr(request.user, 'email', '') or '',
                    'contact': getattr(request.user, 'phone', '') or '',
                },
            },
            status=status.HTTP_201_CREATED,
        )


class RazorpayVerifyPaymentView(APIView):

    permission_classes = [IsAuthenticated]

    def post(self, request):
        order_id = (request.data.get('razorpay_order_id') or '').strip()
        payment_id = (request.data.get('razorpay_payment_id') or '').strip()
        signature = (request.data.get('razorpay_signature') or '').strip()

        if not order_id or not payment_id or not signature:
            return Response(
                {'detail': 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not is_razorpay_configured():
            return Response(
                {'detail': 'Razorpay payment gateway is not configured on the server.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        subscription = Subscription.objects.filter(
            user=request.user,
            razorpay_order_id=order_id,
        ).order_by('-created_at').first()
        if not subscription:
            return Response(
                {'detail': 'Subscription order not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        if not verify_razorpay_signature(order_id, payment_id, signature):
            return Response(
                {'detail': 'Invalid Razorpay payment signature.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        subscription = activate_subscription(
            subscription,
            payment_id=payment_id,
            signature=signature,
        )
        return Response(
            SubscriptionSerializer(subscription).data,
            status=status.HTTP_200_OK,
        )


@method_decorator(csrf_exempt, name='dispatch')
class RazorpayWebhookView(APIView):

    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        if not settings.RAZORPAY_WEBHOOK_SECRET:
            return Response(
                {'detail': 'Razorpay webhook secret is not configured.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        signature = (request.headers.get('X-Razorpay-Signature') or '').strip()
        if not verify_razorpay_webhook_signature(request.body, signature):
            return Response(
                {'detail': 'Invalid webhook signature.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payload = json.loads(request.body.decode('utf-8') or '{}')
        except (UnicodeDecodeError, json.JSONDecodeError):
            return Response(
                {'detail': 'Invalid JSON payload.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        event = payload.get('event')
        event_payload = payload.get('payload') or {}
        payment_entity = (event_payload.get('payment') or {}).get('entity') or {}
        order_entity = (event_payload.get('order') or {}).get('entity') or {}
        order_id = (payment_entity.get('order_id') or order_entity.get('id') or '').strip()
        payment_id = (payment_entity.get('id') or '').strip()

        if order_id and event in ('payment.captured', 'order.paid'):
            subscription = Subscription.objects.filter(
                razorpay_order_id=order_id,
            ).order_by('-created_at').first()
            if subscription and subscription.status in ('pending', 'failed'):
                activate_subscription(subscription, payment_id=payment_id)
        elif order_id and event == 'payment.failed':
            Subscription.objects.filter(
                razorpay_order_id=order_id,
                status='pending',
            ).update(status='failed', razorpay_payment_id=payment_id)

        return Response({'status': 'ok'}, status=status.HTTP_200_OK)
