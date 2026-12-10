import calendar
import hashlib
import hmac
import logging

import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from notifications.models import Notification

from .models import Subscription

logger = logging.getLogger(__name__)

RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders'

PLAN_PRICES_INR = {
    'monthly': 99,
    'yearly': 799,
}


class RazorpayGatewayError(Exception):
    """Raised when Razorpay order creation fails."""


def is_razorpay_configured():
    return bool(settings.RAZORPAY_KEY_ID and settings.RAZORPAY_KEY_SECRET)


def create_razorpay_order(amount_inr, receipt, notes=None):
    if not is_razorpay_configured():
        raise RazorpayGatewayError('Razorpay credentials are not configured.')

    payload = {
        'amount': int(amount_inr) * 100,
        'currency': 'INR',
        'receipt': receipt[:40],
        'notes': notes or {},
    }
    try:
        response = requests.post(
            RAZORPAY_ORDERS_URL,
            auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET),
            json=payload,
            timeout=15,
        )
    except requests.RequestException as exc:
        logger.exception('Failed to reach Razorpay Orders API')
        raise RazorpayGatewayError('Could not connect to Razorpay. Please try again.') from exc

    if response.status_code >= 400:
        detail = 'Razorpay rejected the order request.'
        try:
            error_data = response.json().get('error', {})
            if error_data.get('description'):
                detail = error_data['description']
        except ValueError:
            pass
        logger.warning('Razorpay order creation failed (%s): %s', response.status_code, detail)
        raise RazorpayGatewayError(detail)

    data = response.json()
    if not data.get('id'):
        raise RazorpayGatewayError('Razorpay returned an invalid order response.')
    return data


def verify_razorpay_signature(order_id, payment_id, signature):
    if not settings.RAZORPAY_KEY_SECRET or not order_id or not payment_id or not signature:
        return False
    message = f'{order_id}|{payment_id}'.encode('utf-8')
    expected = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
        message,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def verify_razorpay_webhook_signature(payload_bytes, signature):
    if not settings.RAZORPAY_WEBHOOK_SECRET or not signature:
        return False
    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode('utf-8'),
        payload_bytes,
        hashlib.sha256,
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def add_plan_period(start, plan):
    local_start = timezone.localtime(start)
    if plan == 'monthly':
        year = local_start.year + (local_start.month == 12)
        month = 1 if local_start.month == 12 else local_start.month + 1
        day = min(local_start.day, calendar.monthrange(year, month)[1])
        return local_start.replace(year=year, month=month, day=day)

    try:
        return local_start.replace(year=local_start.year + 1)
    except ValueError:
        return local_start.replace(year=local_start.year + 1, day=28)


@transaction.atomic
def activate_subscription(subscription, payment_id='', signature=''):
    locked = Subscription.objects.select_for_update().get(pk=subscription.pk)
    if locked.status == 'active':
        update_fields = []
        if payment_id and not locked.razorpay_payment_id:
            locked.razorpay_payment_id = payment_id
            update_fields.append('razorpay_payment_id')
        if signature and not locked.razorpay_signature:
            locked.razorpay_signature = signature
            update_fields.append('razorpay_signature')
        if update_fields:
            locked.save(update_fields=[*update_fields, 'updated_at'])
        return locked

    expire_subscriptions_for_user(locked.user)
    now = timezone.now()
    current_subscription = get_active_subscription(locked.user)
    period_start = max(now, current_subscription.end_date) if current_subscription else now
    end_date = add_plan_period(period_start, locked.plan)

    locked.status = 'active'
    locked.start_date = now
    locked.end_date = end_date
    if payment_id:
        locked.razorpay_payment_id = payment_id
    if signature:
        locked.razorpay_signature = signature
    locked.save(
        update_fields=[
            'status',
            'start_date',
            'end_date',
            'razorpay_payment_id',
            'razorpay_signature',
            'updated_at',
        ]
    )

    Subscription.objects.filter(
        user=locked.user,
        status='active',
    ).exclude(pk=locked.pk).update(status='cancelled')
    return locked


@transaction.atomic
def expire_subscriptions_for_user(user):
    now = timezone.now()
    expired = list(
        Subscription.objects.select_for_update().filter(
            user=user,
            status='active',
            end_date__lte=now,
        )
    )
    for subscription in expired:
        subscription.status = 'expired'
        subscription.save(update_fields=['status', 'updated_at'])
    still_has_plus = Subscription.objects.filter(
        user=user,
        status='active',
        start_date__lte=now,
        end_date__gt=now,
    ).exists()
    if expired and not still_has_plus:
        latest_expired = max(expired, key=lambda subscription: subscription.end_date)
        Notification.objects.create(
            recipient=user,
            title='Your Plus plan has expired',
            message=(
                f'Your {latest_expired.get_plan_display()} Plus plan has expired. '
                'You are now on the Free plan. Renew from the Premium tab to keep Plus features.'
            ),
            notification_type='system',
        )
    return expired


def get_active_subscription(user):
    expire_subscriptions_for_user(user)
    now = timezone.now()
    return Subscription.objects.filter(
        user=user,
        status='active',
        start_date__lte=now,
        end_date__gt=now,
    ).order_by('-created_at').first()


def user_has_plus(user):
    return get_active_subscription(user) is not None
