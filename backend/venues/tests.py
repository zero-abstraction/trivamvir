from django.test import TestCase
from rest_framework.test import APIClient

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
