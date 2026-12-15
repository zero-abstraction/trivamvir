from django.test import TestCase
from rest_framework.test import APIClient

from games.models import Game
from notifications.models import Notification
from participation.models import GameParticipation
from users.models import User

from .models import OrganizerAnnouncement


class OrganizerPortalApiTests(TestCase):
    def setUp(self):
        self.organizer = User.objects.create_user(
            email='org@example.com',
            username='org_user',
            password='test-password',
        )
        self.player = User.objects.create_user(
            email='player-org@example.com',
            username='org_player',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.organizer)

    def test_organizer_portal_state_game_create_promote_and_message(self):
        unreg_res = self.client.get('/api/organizers/portal/state/')
        self.assertEqual(unreg_res.status_code, 200)
        self.assertFalse(unreg_res.data['registered'])

        blocked_game = self.client.post(
            '/api/organizers/portal/games/',
            {'title': 'Should Fail', 'sport': 'badminton', 'max_players': 8},
            format='json',
        )
        self.assertEqual(blocked_game.status_code, 403)

        reg_res = self.client.post(
            '/api/organizers/portal/state/',
            {'organization_name': 'Noida Weekend Club', 'description': 'Weekly games'},
            format='json',
        )
        self.assertEqual(reg_res.status_code, 201)
        self.assertTrue(reg_res.data['registered'])

        game_res = self.client.post(
            '/api/organizers/portal/games/',
            {'title': 'Sunday Smash', 'sport': 'badminton', 'max_players': 8},
            format='json',
        )
        self.assertEqual(game_res.status_code, 201)
        game_id = game_res.data['id']
        self.assertTrue(Game.objects.filter(pk=game_id, host=self.organizer).exists())

        part = GameParticipation.objects.create(
            game_id=game_id,
            player=self.player,
            status='waitlisted',
        )
        promo_res = self.client.post(
            '/api/organizers/portal/participants/promote/',
            {'participation_id': part.id},
            format='json',
        )
        self.assertEqual(promo_res.status_code, 200)
        part.refresh_from_db()
        self.assertEqual(part.status, 'confirmed')

        msg_res = self.client.post(
            '/api/organizers/portal/messages/',
            {'audience': 'All players', 'message': 'Court 2 is ready'},
            format='json',
        )
        self.assertEqual(msg_res.status_code, 201)
        self.assertEqual(msg_res.data['recipient_count'], 1)
        self.assertEqual(OrganizerAnnouncement.objects.filter(user=self.organizer).count(), 1)


class OrganizerAdminConfirmationTests(TestCase):
    def setUp(self):
        self.applicant = User.objects.create_user(
            email='org2@example.com',
            username='org_user_2',
            password='test-password',
        )
        self.admin = User.objects.create_user(
            email='admin-org@example.com',
            username='admin_org',
            password='test-password',
            is_staff=True,
        )
        self.applicant_client = APIClient()
        self.applicant_client.force_authenticate(self.applicant)
        self.admin_client = APIClient()
        self.admin_client.force_authenticate(self.admin)

    def test_organizer_application_notifies_admin_and_can_be_confirmed_or_rejected(self):
        reg_res = self.applicant_client.post(
            '/api/organizers/register/',
            {
                'organization_name': 'Metro Sports Club',
                'description': 'Weekend tournaments',
                'contact_email': 'metro@example.com',
            },
            format='json',
        )
        self.assertEqual(reg_res.status_code, 201)
        app_id = reg_res.data['id']
        self.assertEqual(reg_res.data['status'], 'pending')

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.admin,
                title__icontains='Metro Sports Club',
            ).exists()
        )

        # Non-admin cannot access admin applications
        self.assertEqual(self.applicant_client.get('/api/organizers/admin/applications/').status_code, 403)

        # Admin lists pending applications
        list_res = self.admin_client.get('/api/organizers/admin/applications/?status=pending')
        self.assertEqual(list_res.status_code, 200)
        ids = [a['id'] for a in (list_res.data.get('results', list_res.data) if isinstance(list_res.data, dict) else list_res.data)]
        self.assertIn(app_id, ids)

        # Admin rejects
        reject_res = self.admin_client.post(
            f'/api/organizers/admin/applications/{app_id}/decision/',
            {'decision': 'reject', 'reason': 'Need phone number'},
            format='json',
        )
        self.assertEqual(reject_res.status_code, 200)
        self.assertEqual(reject_res.data['status'], 'rejected')
        self.assertEqual(reject_res.data['rejection_reason'], 'Need phone number')

        # Applicant updates & resubmits
        patch_res = self.applicant_client.patch(
            '/api/organizers/me/',
            {'contact_number': '9876543210', 'resubmit': True},
            format='json',
        )
        self.assertEqual(patch_res.status_code, 200)
        self.assertEqual(patch_res.data['status'], 'pending')

        # Admin approves
        approve_res = self.admin_client.post(
            f'/api/organizers/admin/applications/{app_id}/decision/',
            {'decision': 'approve'},
            format='json',
        )
        self.assertEqual(approve_res.status_code, 200)
        self.assertEqual(approve_res.data['status'], 'approved')

        self.assertTrue(
            Notification.objects.filter(
                recipient=self.applicant,
                title__icontains='Organizer application approved',
            ).exists()
        )
