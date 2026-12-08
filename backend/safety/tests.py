from django.contrib import admin
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from chat.models import GameChatMessage
from games.models import Game
from notifications.models import Notification
from participation.models import GameParticipation
from profiles.models import Profile
from ratings.models import PlayerRating
from users.models import User

from .models import UserBlock, UserReport


class SafetyBlockAndReportTests(TestCase):
    def setUp(self):
        self.alice = User.objects.create_user(
            email='alice@example.com',
            username='alice_player',
            password='test-password',
        )
        self.bob = User.objects.create_user(
            email='bob@example.com',
            username='bob_player',
            password='test-password',
        )
        self.charlie = User.objects.create_user(
            email='charlie@example.com',
            username='charlie_host',
            password='test-password',
        )
        self.staff = User.objects.create_user(
            email='staff@example.com',
            username='mod_staff',
            password='test-password',
            is_staff=True,
        )

        Profile.objects.create(user=self.alice, full_name='Alice A', city='Delhi')
        Profile.objects.create(user=self.bob, full_name='Bob B', city='Delhi')
        Profile.objects.create(user=self.charlie, full_name='Charlie C', city='Delhi')

        future = timezone.now() + timezone.timedelta(days=1)
        self.alice_game = Game.objects.create(
            host=self.alice,
            title='Alice Badminton',
            sport='badminton',
            venue_name='Court A',
            address='South Delhi',
            latitude=28.6139,
            longitude=77.2090,
            date_time=future,
            max_players=4,
        )
        self.bob_game = Game.objects.create(
            host=self.bob,
            title='Bob Football',
            sport='football',
            venue_name='Turf B',
            address='Central Delhi',
            latitude=28.6200,
            longitude=77.2100,
            date_time=future,
            max_players=10,
        )
        self.charlie_game = Game.objects.create(
            host=self.charlie,
            title='Charlie Mixed Match',
            sport='tennis',
            venue_name='Court C',
            address='East Delhi',
            latitude=28.6250,
            longitude=77.2200,
            date_time=future,
            max_players=4,
        )
        GameParticipation.objects.create(game=self.charlie_game, player=self.alice, status='confirmed')
        GameParticipation.objects.create(game=self.charlie_game, player=self.bob, status='confirmed')

        self.past_game = Game.objects.create(
            host=self.charlie,
            title='Past Match',
            sport='badminton',
            venue_name='Court C',
            address='East Delhi',
            date_time=timezone.now() - timezone.timedelta(days=2),
            max_players=4,
            status='completed',
        )
        GameParticipation.objects.create(game=self.past_game, player=self.alice, status='confirmed')
        GameParticipation.objects.create(game=self.past_game, player=self.bob, status='confirmed')
        PlayerRating.objects.create(
            game=self.past_game,
            reviewer=self.alice,
            reviewed_player=self.bob,
            rating=3,
            comment='Alice rating for Bob',
        )

    def test_block_is_directional_and_hides_blocker_activity_only_from_blocked_user(self):
        alice_client = APIClient()
        alice_client.force_authenticate(self.alice)

        # Alice blocks Bob using username
        block_resp = alice_client.post(
            '/api/safety/block/',
            {'identifier': '@bob_player'},
            format='json',
        )
        self.assertEqual(block_resp.status_code, 201)
        self.assertEqual(block_resp.data['blocked'], self.bob.id)
        self.assertEqual(block_resp.data['blocked_username'], 'bob_player')

        # Duplicate block returns clear error
        dup_resp = alice_client.post('/api/safety/block/', {'blocked': self.bob.id}, format='json')
        self.assertEqual(dup_resp.status_code, 400)

        # Alice posts chat message in Charlie's shared game
        alice_chat_resp = alice_client.post(
            '/api/chat/',
            {'game': self.charlie_game.id, 'message': 'Hey Charlie!'},
            format='json',
        )
        self.assertEqual(alice_chat_resp.status_code, 201)
        # Bob must not receive chat notification from Alice
        self.assertFalse(Notification.objects.filter(recipient=self.bob, related_game=self.charlie_game).exists())
        self.assertTrue(Notification.objects.filter(recipient=self.charlie, related_game=self.charlie_game).exists())

        bob_client = APIClient()
        bob_client.force_authenticate(self.bob)

        # Bob posts a message too so we verify Alice still sees Bob's chat
        GameChatMessage.objects.create(game=self.charlie_game, sender=self.bob, message='Hey everyone!')

        # 1. Bob does NOT see Alice's games or profile or chat or ratings
        bob_games = bob_client.get('/api/games/').data
        bob_game_titles = [g['title'] for g in bob_games]
        self.assertNotIn('Alice Badminton', bob_game_titles)
        self.assertIn('Charlie Mixed Match', bob_game_titles)

        bob_nearby = bob_client.get('/api/games/nearby/', {'lat': 28.6139, 'lng': 77.2090, 'radius_km': 10}).data['results']
        self.assertNotIn('Alice Badminton', [g['title'] for g in bob_nearby])

        bob_rec = bob_client.get('/api/games/recommended/', {'lat': 28.6139, 'lng': 77.2090}).data['results']
        self.assertNotIn('Alice Badminton', [g['title'] for g in bob_rec])

        self.assertEqual(bob_client.get(f'/api/games/{self.alice_game.id}/').status_code, 404)
        self.assertEqual(bob_client.post(f'/api/participation/{self.alice_game.id}/join/', format='json').status_code, 403)
        self.assertEqual(bob_client.get(f'/api/profiles/{self.alice.id}/').status_code, 404)

        charlie_players_for_bob = bob_client.get(f'/api/games/{self.charlie_game.id}/players/').data['players']
        self.assertNotIn('alice_player', [p['username'] for p in charlie_players_for_bob])

        bob_chat_msgs = bob_client.get('/api/chat/', {'game': self.charlie_game.id}).data
        self.assertNotIn('Hey Charlie!', [m['message'] for m in bob_chat_msgs])

        bob_received_ratings = bob_client.get('/api/ratings/received/').data
        self.assertEqual(len(bob_received_ratings), 0)

        # 2. Alice (the blocker) CAN STILL see Bob's games, profile, roster presence, and chat
        alice_games = alice_client.get('/api/games/').data
        self.assertIn('Bob Football', [g['title'] for g in alice_games])
        self.assertEqual(alice_client.get(f'/api/games/{self.bob_game.id}/').status_code, 200)
        self.assertEqual(alice_client.get(f'/api/profiles/{self.bob.id}/').status_code, 200)

        charlie_players_for_alice = alice_client.get(f'/api/games/{self.charlie_game.id}/players/').data['players']
        self.assertIn('bob_player', [p['username'] for p in charlie_players_for_alice])

        alice_chat_msgs = alice_client.get('/api/chat/', {'game': self.charlie_game.id}).data
        self.assertIn('Hey everyone!', [m['message'] for m in alice_chat_msgs])

        # 3. Unblocking restores visibility
        unblock_resp = alice_client.delete(f'/api/safety/block/{self.bob.id}/')
        self.assertEqual(unblock_resp.status_code, 200)
        self.assertFalse(UserBlock.objects.filter(blocker=self.alice, blocked=self.bob).exists())
        self.assertEqual(bob_client.get(f'/api/games/{self.alice_game.id}/').status_code, 200)

    def test_report_is_stored_in_db_and_visible_to_staff_only(self):
        alice_client = APIClient()
        alice_client.force_authenticate(self.alice)

        resp = alice_client.post(
            '/api/safety/report/',
            {
                'identifier': 'bob_player',
                'reason': 'harassment',
                'description': 'Repeated unsportsmanlike messages.',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data['reported_user'], self.bob.id)
        self.assertEqual(resp.data['status'], 'pending')

        report = UserReport.objects.get(pk=resp.data['id'])
        self.assertEqual(report.reporter, self.alice)
        self.assertEqual(report.reported_user, self.bob)
        self.assertEqual(report.description, 'Repeated unsportsmanlike messages.')
        self.assertIn(UserReport, admin.site._registry)

        # Non-staff cannot access staff reports queue
        self.assertEqual(alice_client.get('/api/safety/admin/reports/').status_code, 403)

        # Staff can view all submitted reports
        staff_client = APIClient()
        staff_client.force_authenticate(self.staff)
        staff_resp = staff_client.get('/api/safety/admin/reports/')
        self.assertEqual(staff_resp.status_code, 200)
        self.assertEqual(len(staff_resp.data), 1)
        self.assertEqual(staff_resp.data[0]['reported_username'], 'bob_player')
        self.assertEqual(staff_resp.data[0]['reporter_username'], 'alice_player')

    def test_report_description_required_for_other_and_optional_for_other_reasons(self):
        alice_client = APIClient()
        alice_client.force_authenticate(self.alice)

        missing_desc = alice_client.post(
            '/api/safety/report/',
            {
                'identifier': 'bob_player',
                'reason': 'other',
                'description': '   ',
            },
            format='json',
        )
        self.assertEqual(missing_desc.status_code, 400)
        self.assertIn('description', missing_desc.data)

        valid_other = alice_client.post(
            '/api/safety/report/',
            {
                'identifier': 'bob_player',
                'reason': 'other',
                'description': 'Left mid-game repeatedly without notice.',
            },
            format='json',
        )
        self.assertEqual(valid_other.status_code, 201)
        self.assertEqual(valid_other.data['description'], 'Left mid-game repeatedly without notice.')

        optional_spam = alice_client.post(
            '/api/safety/report/',
            {
                'identifier': 'bob_player',
                'reason': 'spam',
            },
            format='json',
        )
        self.assertEqual(optional_spam.status_code, 201)
