from datetime import timedelta
from unittest.mock import MagicMock, patch

from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from .email_service import send_verification
from .models import EmailVerificationToken, User


@override_settings(
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    ACS_CONNECTION_STRING='',
    ACS_SENDER_ADDRESS='',
    FRONTEND_APP_URL='https://trivamvir.example.com',
)
class EmailVerificationTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_register_creates_token_and_sends_verification_email(self):
        resp = self.client.post(
            '/api/users/register/',
            {
                'email': 'player@example.com',
                'username': 'playerone',
                'first_name': 'Player',
                'phone_number': '9876543210',
                'password': 'StrongPassword123!',
            },
            format='json',
        )

        self.assertEqual(resp.status_code, 201)
        self.assertTrue(resp.data['verification_email_sent'])
        self.assertFalse(resp.data['user']['is_email_verified'])

        token_obj = EmailVerificationToken.objects.get(user__email='player@example.com')
        self.assertIsNone(token_obj.used_at)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(f'https://trivamvir.example.com/verify?token={token_obj.token}', mail.outbox[0].body)

    def test_verify_email_marks_user_verified_and_prevents_reuse(self):
        user = User.objects.create_user(
            email='verify@example.com',
            username='verifyme',
            password='StrongPassword123!',
        )
        token_obj = EmailVerificationToken.objects.create(
            user=user,
            email=user.email,
            token='valid-token-123',
            expires_at=timezone.now() + timedelta(hours=1),
        )

        resp = self.client.post('/api/users/verify-email/', {'token': 'valid-token-123'}, format='json')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data['is_email_verified'])

        user.refresh_from_db()
        token_obj.refresh_from_db()
        self.assertTrue(user.is_email_verified)
        self.assertIsNotNone(token_obj.used_at)

        reuse = self.client.post('/api/users/verify-email/', {'token': 'valid-token-123'}, format='json')
        self.assertEqual(reuse.status_code, 400)
        self.assertTrue(reuse.data['already_verified'])

    def test_expired_token_is_rejected(self):
        user = User.objects.create_user(
            email='expired@example.com',
            username='expiredme',
            password='StrongPassword123!',
        )
        EmailVerificationToken.objects.create(
            user=user,
            email=user.email,
            token='expired-token-123',
            expires_at=timezone.now() - timedelta(minutes=5),
        )

        resp = self.client.post('/api/users/verify-email/', {'token': 'expired-token-123'}, format='json')
        self.assertEqual(resp.status_code, 400)
        self.assertIn('expired', resp.data['error'].lower())

        user.refresh_from_db()
        self.assertFalse(user.is_email_verified)

    def test_resend_verification_invalidates_old_token_and_issues_new(self):
        user = User.objects.create_user(
            email='resend@example.com',
            username='resendme',
            password='StrongPassword123!',
        )
        old_token = EmailVerificationToken.objects.create(
            user=user,
            email=user.email,
            token='old-token-123',
            expires_at=timezone.now() + timedelta(hours=1),
        )
        self.client.force_authenticate(user)

        resp = self.client.post('/api/users/resend-verification/', {}, format='json')
        self.assertEqual(resp.status_code, 200)
        self.assertTrue(resp.data['verification_email_sent'])

        old_token.refresh_from_db()
        self.assertIsNotNone(old_token.used_at)
        self.assertEqual(EmailVerificationToken.objects.filter(user=user, used_at__isnull=True).count(), 1)

    @override_settings(
        ACS_CONNECTION_STRING='endpoint=https://example.communication.azure.com/;accesskey=ZmFrZWtleQ==',
        ACS_SENDER_ADDRESS='DoNotReply@example.azurecomm.net',
    )
    def test_send_verification_uses_azure_communication_email_when_configured(self):
        mock_poller = MagicMock()
        mock_client = MagicMock()
        mock_client.begin_send.return_value = mock_poller

        with patch('azure.communication.email.EmailClient.from_connection_string', return_value=mock_client) as from_conn:
            sent = send_verification('user@example.com', 'acs-token-xyz')

        self.assertTrue(sent)
        from_conn.assert_called_once_with(
            'endpoint=https://example.communication.azure.com/;accesskey=ZmFrZWtleQ=='
        )
        sent_msg = mock_client.begin_send.call_args[0][0]
        self.assertEqual(sent_msg['senderAddress'], 'DoNotReply@example.azurecomm.net')
        self.assertEqual(sent_msg['recipients'], {'to': [{'address': 'user@example.com'}]})
        self.assertEqual(sent_msg['content']['subject'], 'Verify your email')
        self.assertIn('https://trivamvir.example.com/verify?token=acs-token-xyz', sent_msg['content']['html'])
        mock_poller.result.assert_called_once()
