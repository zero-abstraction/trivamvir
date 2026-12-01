from django.test import TestCase
from rest_framework.test import APIClient

from users.models import User


class SupportTicketApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='help@example.com',
            username='helpuser',
            password='test-password',
        )

    def test_authenticated_user_can_create_and_list_own_tickets(self):
        client = APIClient()
        client.force_authenticate(self.user)

        created = client.post(
            '/api/support/',
            {'subject': 'Booking help', 'message': 'Please help with a booking.'},
            format='json',
        )

        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data['status'], 'open')
        self.assertEqual(
            client.get('/api/support/').data[0]['id'],
            created.data['id'],
        )

    def test_support_tickets_require_authentication(self):
        response = APIClient().post(
            '/api/support/',
            {'subject': 'Help', 'message': 'Sign in required.'},
            format='json',
        )

        self.assertEqual(response.status_code, 401)
