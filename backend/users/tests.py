from unittest.mock import patch

from django.core import mail
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .email_service import send_verification
from .models import EmailVerificationToken, User


class EmailVerificationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.registration_data = {
            'email': 'player@example.com',
            'username': 'player123',
            'first_name': 'Test Player',
            'last_name': '',
            'phone_number': '9876543210',
            'password': 'StrongTestPass123!',
        }

    def test_registration_requires_code_before_login(self):
        with (
            patch('users.email_service.secrets.randbelow', return_value=12345),
            patch('users.email_service.send_verification', return_value=True) as send_email,
        ):
            response = self.client.post(
                '/api/users/register/',
                self.registration_data,
                format='json',
            )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn('token', response.data)
        self.assertEqual(
            send_email.call_args.args[:2],
            ('player@example.com', '012345'),
        )

        user = User.objects.get(email='player@example.com')
        verification = EmailVerificationToken.objects.get(user=user, used_at__isnull=True)
        self.assertTrue(verification.verification_code_hash)
        self.assertNotEqual(verification.verification_code_hash, '012345')

        login_response = self.client.post(
            '/api/users/login/',
            {'identifier': 'player@example.com', 'password': 'StrongTestPass123!'},
            format='json',
        )
        self.assertEqual(login_response.status_code, 400)

        invalid_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'player@example.com', 'code': '999999'},
            format='json',
        )
        self.assertEqual(invalid_response.status_code, 400)

        verified_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'PLAYER@example.com', 'code': '012345'},
            format='json',
        )
        self.assertEqual(verified_response.status_code, 200)
        self.assertTrue(verified_response.data['token'])
        self.assertTrue(User.objects.get(pk=user.pk).is_email_verified)
        replay_response = self.client.post(
            '/api/users/verify-email/',
            {'email': 'player@example.com', 'code': '012345'},
            format='json',
        )
        self.assertEqual(replay_response.status_code, 400)

        login_response = self.client.post(
            '/api/users/login/',
            {'identifier': 'player@example.com', 'password': 'StrongTestPass123!'},
            format='json',
        )
        self.assertEqual(login_response.status_code, 200)

    @override_settings(
        ACS_CONNECTION_STRING='',
        ACS_SENDER_ADDRESS='',
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    )
    def test_email_has_plain_text_code_and_spam_folder_guidance(self):
        send_verification('player@example.com', '012345')

        sent = mail.outbox[0]
        self.assertIn('012345', sent.body)
        self.assertIn('spam or junk folder', sent.body)
        self.assertIn('012345', sent.alternatives[0][0])
        self.assertIn('spam or junk folder', sent.alternatives[0][0])
