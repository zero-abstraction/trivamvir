from django.contrib import admin
from django.test import TestCase
from rest_framework.test import APIClient

from users.models import User

from .models import SupportTicket


class SupportTicketApiTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='help@example.com',
            username='helpuser',
            password='test-password',
        )
        self.other = User.objects.create_user(
            email='other@example.com',
            username='otheruser',
            password='test-password',
        )
        self.staff = User.objects.create_user(
            email='staff@example.com',
            username='staffuser',
            password='test-password',
            is_staff=True,
        )

    def test_authenticated_user_can_create_list_and_close_own_tickets(self):
        client = APIClient()
        client.force_authenticate(self.user)

        created = client.post(
            '/api/support/',
            {'subject': '  Booking help  ', 'message': '  Please help with a booking.  '},
            format='json',
        )

        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.data['subject'], 'Booking help')
        self.assertEqual(created.data['message'], 'Please help with a booking.')
        self.assertEqual(created.data['status'], 'open')

        ticket = SupportTicket.objects.get(pk=created.data['id'])
        self.assertEqual(ticket.user, self.user)
        self.assertIn(SupportTicket, admin.site._registry)

        # User sees their own ticket, while other user does not
        list_resp = client.get('/api/support/')
        self.assertEqual(list_resp.status_code, 200)
        self.assertEqual(list_resp.data[0]['id'], ticket.id)

        other_client = APIClient()
        other_client.force_authenticate(self.other)
        self.assertEqual(other_client.get('/api/support/').data, [])
        self.assertEqual(
            other_client.patch(f'/api/support/{ticket.id}/', {'status': 'closed'}, format='json').status_code,
            404,
        )

        # Owner cannot mark ticket as in_progress, but can close it
        bad_status = client.patch(f'/api/support/{ticket.id}/', {'status': 'in_progress'}, format='json')
        self.assertEqual(bad_status.status_code, 400)

        closed = client.patch(f'/api/support/{ticket.id}/', {'status': 'closed'}, format='json')
        self.assertEqual(closed.status_code, 200)
        self.assertEqual(closed.data['status'], 'closed')

    def test_blank_subject_or_message_is_rejected(self):
        client = APIClient()
        client.force_authenticate(self.user)

        resp = client.post(
            '/api/support/',
            {'subject': '   ', 'message': '   '},
            format='json',
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn('subject', resp.data)
        self.assertIn('message', resp.data)

    def test_staff_can_view_all_support_tickets_and_non_staff_is_forbidden(self):
        SupportTicket.objects.create(user=self.user, subject='App crash', message='Crashed on map.')
        client = APIClient()
        client.force_authenticate(self.user)
        self.assertEqual(client.get('/api/support/admin/').status_code, 403)

        staff_client = APIClient()
        staff_client.force_authenticate(self.staff)
        staff_resp = staff_client.get('/api/support/admin/')
        self.assertEqual(staff_resp.status_code, 200)
        self.assertEqual(len(staff_resp.data), 1)
        self.assertEqual(staff_resp.data[0]['username'], 'helpuser')

    def test_support_tickets_require_authentication(self):
        response = APIClient().post(
            '/api/support/',
            {'subject': 'Help', 'message': 'Sign in required.'},
            format='json',
        )

        self.assertEqual(response.status_code, 401)
