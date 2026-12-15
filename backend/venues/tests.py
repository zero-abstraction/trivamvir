from django.test import TestCase
from rest_framework.test import APIClient

from notifications.models import Notification
from users.models import User

from .models import Venue, VenueCourt, VenueSlotBlock


class VenuePortalApiTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email='venue-owner@example.com',
            username='venue_owner',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.owner)

    def test_portal_state_requires_explicit_registration_and_persists_changes(self):
        unreg_res = self.client.get('/api/venues/portal/state/')
        self.assertEqual(unreg_res.status_code, 200)
        self.assertFalse(unreg_res.data['registered'])

        blocked_patch = self.client.patch(
            '/api/venues/portal/state/',
            {'name': 'Should Fail'},
            format='json',
        )
        self.assertEqual(blocked_patch.status_code, 403)

        reg_res = self.client.post(
            '/api/venues/portal/state/',
            {
                'name': 'Sector 21 Sports Arena',
                'address': 'Sector 21, Noida',
                'contact_number': '+91 98100 00000',
            },
            format='json',
        )
        self.assertEqual(reg_res.status_code, 201)
        self.assertTrue(reg_res.data['registered'])
        self.assertEqual(len(reg_res.data['courts']), 3)

        patch_res = self.client.patch(
            '/api/venues/portal/state/',
            {
                'name': 'Updated Arena',
                'pricing_tiers': {'Weekends': 600},
                'promotions': {'First-time players, 20% off': False},
            },
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.data['venue']['name'], 'Updated Arena')
        self.assertEqual(patch_res.data['config']['pricing_tiers']['Weekends'], 600)

        court_res = self.client.post(
            '/api/venues/portal/courts/',
            {'name': 'Table 1', 'sport': 'Table tennis', 'price_per_hour': 250},
            format='json',
        )
        self.assertEqual(court_res.status_code, 201)
        self.assertEqual(VenueCourt.objects.filter(venue__owner=self.owner).count(), 4)

        avail_res = self.client.post(
            '/api/venues/portal/availability/',
            {'court_label': 'Court 1', 'slot_label': '6 PM', 'is_blocked': True},
            format='json',
        )
        self.assertEqual(avail_res.status_code, 200)
        self.assertTrue(
            VenueSlotBlock.objects.filter(
                venue__owner=self.owner,
                court_label='Court 1',
                slot_label='6 PM',
                is_blocked=True,
            ).exists()
        )


class VenueAdminConfirmationTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email='owner2@example.com',
            username='venue_owner_2',
            password='test-password',
        )
        self.admin = User.objects.create_user(
            email='admin@example.com',
            username='admin_user',
            password='test-password',
            is_staff=True,
        )
        self.owner_client = APIClient()
        self.owner_client.force_authenticate(self.owner)
        self.admin_client = APIClient()
        self.admin_client.force_authenticate(self.admin)

    def test_venue_request_notifies_admin_and_can_be_confirmed_or_rejected(self):
        create_res = self.owner_client.post(
            '/api/venues/',
            {
                'name': 'City Turf',
                'address': '123 Main St',
                'contact_number': '9999999999',
                'opening_time': '06:00',
                'closing_time': '22:00',
                'number_of_courts': 2,
                'price_per_hour': '500',
                'sports_offered': ['badminton'],
            },
            format='json',
        )
        self.assertEqual(create_res.status_code, 201)
        venue_id = create_res.data['id']
        self.assertEqual(create_res.data['approval_status'], 'pending')
        self.assertFalse(create_res.data['is_approved'])

        # Admin receives notification
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin,
                title__icontains='City Turf',
            ).exists()
        )

        # Non-admin cannot access admin requests
        self.assertEqual(self.owner_client.get('/api/venues/admin/requests/').status_code, 403)

        # Admin sees pending request
        list_res = self.admin_client.get('/api/venues/admin/requests/?status=pending')
        self.assertEqual(list_res.status_code, 200)
        ids = [v['id'] for v in (list_res.data.get('results', list_res.data) if isinstance(list_res.data, dict) else list_res.data)]
        self.assertIn(venue_id, ids)

        # Admin rejects with reason
        reject_res = self.admin_client.post(
            f'/api/venues/admin/requests/{venue_id}/decision/',
            {'decision': 'reject', 'reason': 'Incomplete address'},
            format='json',
        )
        self.assertEqual(reject_res.status_code, 200)
        self.assertEqual(reject_res.data['approval_status'], 'rejected')
        self.assertEqual(reject_res.data['rejection_reason'], 'Incomplete address')
        self.assertFalse(reject_res.data['is_approved'])

        # Owner resubmits
        resubmit_res = self.owner_client.post(f'/api/venues/{venue_id}/resubmit/')
        self.assertEqual(resubmit_res.status_code, 200)
        self.assertEqual(resubmit_res.data['approval_status'], 'pending')

        # Admin approves
        approve_res = self.admin_client.post(
            f'/api/venues/admin/requests/{venue_id}/decision/',
            {'decision': 'approve'},
            format='json',
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.data['approval_status'], 'approved')
        self.assertTrue(approve_res.data['is_approved'])
        self.assertTrue(approve_res.data['is_listed'])

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.owner,
                title__icontains='Venue approved',
            ).exists()
        )
