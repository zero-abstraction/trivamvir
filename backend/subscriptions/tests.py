from datetime import datetime
import hashlib
import hmac
import json
from unittest.mock import patch

from django.test import TestCase, override_settings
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


@override_settings(
    RAZORPAY_KEY_ID='rzp_test_key_id',
    RAZORPAY_KEY_SECRET='rzp_test_key_secret',
    RAZORPAY_WEBHOOK_SECRET='rzp_test_webhook_secret',
)
class RazorpaySubscriptionTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='rzp-player@example.com',
            username='rzp_player',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    @staticmethod
    def _sign_payment(order_id, payment_id, secret='rzp_test_key_secret'):
        return hmac.new(
            secret.encode('utf-8'),
            f'{order_id}|{payment_id}'.encode('utf-8'),
            hashlib.sha256,
        ).hexdigest()

    @staticmethod
    def _sign_webhook(body_bytes, secret='rzp_test_webhook_secret'):
        return hmac.new(
            secret.encode('utf-8'),
            body_bytes,
            hashlib.sha256,
        ).hexdigest()

    def test_direct_activation_is_blocked_when_razorpay_is_configured(self):
        response = self.client.post('/api/subscriptions/', {'plan': 'monthly'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Subscription.objects.filter(user=self.user).count(), 0)

    @override_settings(RAZORPAY_KEY_ID='', RAZORPAY_KEY_SECRET='')
    def test_create_order_returns_503_when_unconfigured(self):
        response = self.client.post('/api/subscriptions/razorpay/order/', {'plan': 'monthly'}, format='json')
        self.assertEqual(response.status_code, 503)

    @patch('subscriptions.views.create_razorpay_order')
    def test_create_order_and_verify_payment_activates_subscription(self, mock_create_order):
        mock_create_order.return_value = {
            'id': 'order_test_123',
            'amount': 79900,
            'currency': 'INR',
        }

        order_response = self.client.post(
            '/api/subscriptions/razorpay/order/',
            {'plan': 'yearly'},
            format='json',
        )
        self.assertEqual(order_response.status_code, 201)
        self.assertEqual(order_response.data['order_id'], 'order_test_123')
        self.assertEqual(order_response.data['amount'], 79900)
        self.assertEqual(order_response.data['key_id'], 'rzp_test_key_id')

        sub = Subscription.objects.get(pk=order_response.data['subscription_id'])
        self.assertEqual(sub.status, 'pending')
        self.assertEqual(sub.razorpay_order_id, 'order_test_123')

        bad_verify = self.client.post(
            '/api/subscriptions/razorpay/verify/',
            {
                'razorpay_order_id': 'order_test_123',
                'razorpay_payment_id': 'pay_test_456',
                'razorpay_signature': 'invalid_signature',
            },
            format='json',
        )
        self.assertEqual(bad_verify.status_code, 400)
        sub.refresh_from_db()
        self.assertEqual(sub.status, 'pending')

        signature = self._sign_payment('order_test_123', 'pay_test_456')
        verify_response = self.client.post(
            '/api/subscriptions/razorpay/verify/',
            {
                'razorpay_order_id': 'order_test_123',
                'razorpay_payment_id': 'pay_test_456',
                'razorpay_signature': signature,
            },
            format='json',
        )
        self.assertEqual(verify_response.status_code, 200)
        self.assertEqual(verify_response.data['status'], 'active')
        self.assertEqual(verify_response.data['razorpay_payment_id'], 'pay_test_456')
        self.assertTrue(verify_response.data['is_active'])

    def test_webhook_activates_pending_subscription_and_rejects_bad_signature(self):
        sub = Subscription.objects.create(
            user=self.user,
            plan='monthly',
            status='pending',
            amount_inr=99,
            razorpay_order_id='order_wh_123',
        )
        payload = json.dumps({
            'event': 'payment.captured',
            'payload': {
                'payment': {
                    'entity': {
                        'id': 'pay_wh_456',
                        'order_id': 'order_wh_123',
                    },
                },
            },
        }).encode('utf-8')

        anon_client = APIClient()
        bad_resp = anon_client.post(
            '/api/subscriptions/razorpay/webhook/',
            data=payload,
            content_type='application/json',
            HTTP_X_RAZORPAY_SIGNATURE='wrong',
        )
        self.assertEqual(bad_resp.status_code, 400)

        good_sig = self._sign_webhook(payload)
        good_resp = anon_client.post(
            '/api/subscriptions/razorpay/webhook/',
            data=payload,
            content_type='application/json',
            HTTP_X_RAZORPAY_SIGNATURE=good_sig,
        )
        self.assertEqual(good_resp.status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.status, 'active')
        self.assertEqual(sub.razorpay_payment_id, 'pay_wh_456')

    def test_webhook_payment_failed_marks_pending_subscription_failed(self):
        sub = Subscription.objects.create(
            user=self.user,
            plan='monthly',
            status='pending',
            amount_inr=99,
            razorpay_order_id='order_fail_123',
        )
        payload = json.dumps({
            'event': 'payment.failed',
            'payload': {
                'payment': {
                    'entity': {
                        'id': 'pay_fail_456',
                        'order_id': 'order_fail_123',
                    },
                },
            },
        }).encode('utf-8')

        anon_client = APIClient()
        resp = anon_client.post(
            '/api/subscriptions/razorpay/webhook/',
            data=payload,
            content_type='application/json',
            HTTP_X_RAZORPAY_SIGNATURE=self._sign_webhook(payload),
        )
        self.assertEqual(resp.status_code, 200)
        sub.refresh_from_db()
        self.assertEqual(sub.status, 'failed')
        self.assertEqual(sub.razorpay_payment_id, 'pay_fail_456')
