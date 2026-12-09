from datetime import datetime

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from notifications.models import Notification
from users.models import User

from .models import Subscription
from .services import add_plan_period


class SubscriptionAPITests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='premium-player@example.com',
            username='premium_player',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_purchase_is_persisted_and_current_plan_survives_reload(self):
        response = self.client.post('/api/subscriptions/', {'plan': 'yearly'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['amount_inr'], 799)
        self.assertEqual(Subscription.objects.filter(user=self.user).count(), 1)

        current_response = self.client.get('/api/subscriptions/current/')
        self.assertEqual(current_response.status_code, 200)
        self.assertEqual(current_response.data[0]['id'], response.data['id'])
        self.assertTrue(current_response.data[0]['is_active'])

    def test_expired_plan_is_marked_free_and_notifies_once(self):
        subscription = Subscription.objects.create(
            user=self.user,
            plan='monthly',
            status='active',
            amount_inr=99,
            start_date=timezone.now() - timezone.timedelta(days=31),
            end_date=timezone.now() - timezone.timedelta(seconds=1),
        )

        response = self.client.get('/api/subscriptions/current/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, [])
        subscription.refresh_from_db()
        self.assertEqual(subscription.status, 'expired')
        self.assertEqual(Notification.objects.filter(
            recipient=self.user,
            title='Your Plus plan has expired',
        ).count(), 1)

    def test_renewal_extends_the_saved_term_without_false_expiry_notice(self):
        first = self.client.post('/api/subscriptions/', {'plan': 'monthly'}, format='json')
        first_end = datetime.fromisoformat(first.data['end_date'])
        renewed = self.client.post('/api/subscriptions/', {'plan': 'yearly'}, format='json')
        self.assertEqual(renewed.status_code, 201)
        self.assertGreater(datetime.fromisoformat(renewed.data['end_date']), first_end)
        self.assertEqual(Subscription.objects.filter(user=self.user).count(), 2)

        Subscription.objects.filter(pk=first.data['id']).update(
            end_date=timezone.now() - timezone.timedelta(seconds=1)
        )
        current_response = self.client.get('/api/subscriptions/current/')
        self.assertEqual(current_response.data[0]['id'], renewed.data['id'])
        self.assertEqual(Notification.objects.filter(
            recipient=self.user,
            title='Your Plus plan has expired',
        ).count(), 0)

        Subscription.objects.filter(pk=renewed.data['id']).update(
            end_date=timezone.now() - timezone.timedelta(seconds=1)
        )
        self.client.get('/api/subscriptions/current/')
        self.assertEqual(Notification.objects.filter(
            recipient=self.user,
            title='Your Plus plan has expired',
        ).count(), 1)

        self.client.get('/api/subscriptions/')
        self.assertEqual(Notification.objects.filter(
            recipient=self.user,
            title='Your Plus plan has expired',
        ).count(), 1)

    def test_monthly_period_uses_calendar_month(self):
        start = timezone.make_aware(datetime(2026, 1, 31, 12, 0))
        end = add_plan_period(start, 'monthly')
        self.assertEqual((end.year, end.month, end.day), (2026, 2, 28))

# Create your tests here.
