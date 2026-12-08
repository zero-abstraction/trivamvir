from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from notifications.models import Notification
from profiles.models import Profile
from users.models import User


class ParticipationApiTests(TestCase):
    def setUp(self):
        self.host = User.objects.create_user(
            email='host@example.com',
            username='host',
            password='test-password',
        )
        self.player = User.objects.create_user(
            email='player@example.com',
            username='player',
            password='test-password',
        )
        self.other = User.objects.create_user(
            email='other@example.com',
            username='other',
            password='test-password',
        )
        Profile.objects.create(user=self.player, full_name='Rohan Mehta', city='Delhi')
        Profile.objects.create(user=self.other, full_name='Aman Verma', city='Noida')
        self.game = Game.objects.create(
            host=self.host,
            title='Morning badminton',
            sport='badminton',
            venue_name='Community court',
            address='Sector 21',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
        )

    def test_join_requires_creator_approval_and_notifies_host(self):
        player_client = APIClient()
        player_client.force_authenticate(self.player)

        response = player_client.post(
            f'/api/participation/{self.game.id}/join/',
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'pending')
        participation_id = response.data['id']

        host_notif = Notification.objects.filter(
            recipient=self.host,
            notification_type='game_joined',
            related_game=self.game,
        ).first()
        self.assertIsNotNone(host_notif)

        # While pending, player is not yet confirmed
        game_data = player_client.get(f'/api/games/{self.game.id}/').data
        self.assertFalse(game_data['is_joined'])
        self.assertEqual(game_data['join_status'], 'pending')
        self.assertEqual(game_data['confirmed_players'], 1)

        # Non-host does not see pending_requests in GamePlayersView
        non_host_players = player_client.get(f'/api/games/{self.game.id}/players/').data
        self.assertEqual(non_host_players['pending_requests'], [])

        # Non-host cannot approve or reject
        other_client = APIClient()
        other_client.force_authenticate(self.other)
        forbidden_respond = other_client.post(
            f'/api/participation/{self.game.id}/requests/{participation_id}/respond/',
            {'action': 'approve'},
            format='json',
        )
        self.assertEqual(forbidden_respond.status_code, 403)

        # Host sees pending_requests with requester's name & participation_id and approves
        host_client = APIClient()
        host_client.force_authenticate(self.host)
        host_players = host_client.get(f'/api/games/{self.game.id}/players/').data
        self.assertEqual(len(host_players['pending_requests']), 1)
        self.assertEqual(host_players['pending_requests'][0]['full_name'], 'Rohan Mehta')
        self.assertEqual(host_players['pending_requests'][0]['participation_id'], participation_id)

        approve_resp = host_client.post(
            f'/api/participation/{self.game.id}/requests/{participation_id}/respond/',
            {'action': 'approve'},
            format='json',
        )
        self.assertEqual(approve_resp.status_code, 200)
        self.assertEqual(approve_resp.data['status'], 'confirmed')

        # Player is notified and is now confirmed
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.player,
                related_game=self.game,
                title='Join request approved',
            ).exists()
        )
        updated_game_data = player_client.get(f'/api/games/{self.game.id}/').data
        self.assertTrue(updated_game_data['is_joined'])
        self.assertEqual(updated_game_data['join_status'], 'confirmed')
        self.assertEqual(updated_game_data['confirmed_players'], 2)

    def test_host_can_reject_join_request(self):
        other_client = APIClient()
        other_client.force_authenticate(self.other)
        req_resp = other_client.post(f'/api/participation/{self.game.id}/join/', format='json')
        participation_id = req_resp.data['id']

        host_client = APIClient()
        host_client.force_authenticate(self.host)
        reject_resp = host_client.post(
            f'/api/participation/{self.game.id}/requests/{participation_id}/respond/',
            {'action': 'reject'},
            format='json',
        )
        self.assertEqual(reject_resp.status_code, 200)
        self.assertEqual(reject_resp.data['status'], 'rejected')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.other,
                related_game=self.game,
                title='Join request declined',
            ).exists()
        )

    def test_only_host_or_confirmed_participants_can_view_participants(self):
        client = APIClient()
        client.force_authenticate(self.player)
        join_resp = client.post(f'/api/participation/{self.game.id}/join/', format='json')
        participation_id = join_resp.data['id']

        # Before host approval, player cannot access confirmed-only participants endpoint
        self.assertEqual(
            client.get(f'/api/participation/{self.game.id}/participants/').status_code,
            403,
        )

        # After host approval, confirmed player can access participants while other gets 403
        host_client = APIClient()
        host_client.force_authenticate(self.host)
        host_client.post(
            f'/api/participation/{self.game.id}/requests/{participation_id}/respond/',
            {'action': 'approve'},
            format='json',
        )

        response = client.get(
            f'/api/participation/{self.game.id}/participants/'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 2)
        self.assertEqual(response.data[0]['role'], 'host')
        self.assertTrue(response.data[0]['is_host'])
        self.assertEqual(response.data[0]['player_username'], 'host')
        self.assertEqual(response.data[1]['role'], 'player')
        self.assertFalse(response.data[1]['is_host'])
        self.assertEqual(response.data[1]['player_name'], 'Rohan Mehta')

        client.force_authenticate(self.other)
        forbidden = client.get(
            f'/api/participation/{self.game.id}/participants/'
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_game_admin_can_promote_and_remove_players_while_non_admins_cannot(self):
        from .models import GameParticipation

        p1 = GameParticipation.objects.create(game=self.game, player=self.player, status='confirmed')
        GameParticipation.objects.create(game=self.game, player=self.other, status='confirmed')

        player_client = APIClient()
        player_client.force_authenticate(self.player)
        # Regular participant is not admin
        roster_for_player = player_client.get(f'/api/games/{self.game.id}/players/').data
        self.assertFalse(roster_for_player['is_current_user_admin'])
        self.assertTrue(roster_for_player['players'][0]['is_admin'])
        self.assertFalse(roster_for_player['players'][1]['is_admin'])

        self.assertEqual(
            player_client.post(f'/api/participation/{self.game.id}/players/{self.other.id}/make-admin/').status_code,
            403,
        )
        self.assertEqual(
            player_client.post(f'/api/participation/{self.game.id}/players/{self.other.id}/remove/').status_code,
            403,
        )

        # Host promotes player to game admin
        host_client = APIClient()
        host_client.force_authenticate(self.host)
        make_admin_resp = host_client.post(
            f'/api/participation/{self.game.id}/players/{self.player.id}/make-admin/'
        )
        self.assertEqual(make_admin_resp.status_code, 200)
        p1.refresh_from_db()
        self.assertTrue(p1.is_admin)

        roster_after_promo = player_client.get(f'/api/games/{self.game.id}/players/').data
        self.assertTrue(roster_after_promo['is_current_user_admin'])

        # Promoted admin cannot remove the creator, but can remove another player
        self.assertEqual(
            player_client.post(f'/api/participation/{self.game.id}/players/{self.host.id}/remove/').status_code,
            403,
        )
        remove_resp = player_client.post(
            f'/api/participation/{self.game.id}/players/{self.other.id}/remove/'
        )
        self.assertEqual(remove_resp.status_code, 200)
        self.assertFalse(
            GameParticipation.objects.filter(game=self.game, player=self.other, status='confirmed').exists()
        )
        self.assertTrue(
            Notification.objects.filter(recipient=self.other, title='Removed from game').exists()
        )
