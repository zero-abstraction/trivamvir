from django.test import TestCase
from rest_framework.test import APIClient

from games.models import Game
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
