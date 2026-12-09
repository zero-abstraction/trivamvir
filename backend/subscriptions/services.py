import calendar

from django.db import transaction
from django.utils import timezone

from notifications.models import Notification

from .models import Subscription


PLAN_PRICES_INR = {
    'monthly': 99,
    'yearly': 799,
}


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
