from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from participation.models import GameParticipation
from ratings.models import PlayerRating
from sports.models import Sport
from subscriptions.models import Subscription
from users.models import User

from .models import Profile


class PublicProfileAndGamePlayersTests(TestCase):
    def setUp(self):
        self.host = User.objects.create_user(
            email='host@example.com',
            username='host_aarav',
            password='test-password',
            phone_number='9811111111',
            is_verified=True,
        )
        self.player1 = User.objects.create_user(
            email='p1@example.com',
            username='player_riya',
            password='test-password',
            phone_number='9822222222',
        )
        self.prospective = User.objects.create_user(
            email='viewer@example.com',
            username='new_player',
            password='test-password',
        )
        self.badminton, _ = Sport.objects.get_or_create(name='Badminton')

        host_profile = Profile.objects.create(
            user=self.host,
            full_name='Aarav Sharma',
            bio='Doubles player in South Delhi',
            city='New Delhi',
            skill_level='advanced',
            is_profile_public=True,
        )
        host_profile.preferred_sports.add(self.badminton)

        Profile.objects.create(
            user=self.player1,
            full_name='Riya Verma',
            bio='Private bio should be hidden',
            city='Gurgaon',
            skill_level='intermediate',
            is_profile_public=False,
        )

        # Past completed game where player1 and prospective rated host, and host rated player1
        self.past_game = Game.objects.create(
            host=self.host,
            title='Last Sunday Smash',
            sport='badminton',
            venue_name='Siri Fort',
            address='August Kranti Marg',
            date_time=timezone.now() - timezone.timedelta(days=2),
            max_players=4,
            status='completed',
        )
        GameParticipation.objects.create(game=self.past_game, player=self.player1, status='confirmed')
        PlayerRating.objects.create(
            game=self.past_game,
            reviewer=self.player1,
            reviewed_player=self.host,
            rating=5,
            comment='Always on time and great sportsmanship!',
        )
        PlayerRating.objects.create(
            game=self.past_game,
            reviewer=self.host,
            reviewed_player=self.player1,
            rating=4,
            comment='Solid defense.',
        )

        # Open upcoming game that prospective player has NOT joined yet
        self.open_game = Game.objects.create(
            host=self.host,
            title='Saturday Evening Doubles',
            sport='badminton',
            venue_name='Sector 21 Court',
            address='Sector 21, Dwarka',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
            status='open',
        )
        GameParticipation.objects.create(game=self.open_game, player=self.player1, status='confirmed')

    def test_prospective_player_can_view_players_profiles_and_ratings_before_joining(self):
        client = APIClient()
        client.force_authenticate(self.prospective)

        response = client.get(f'/api/games/{self.open_game.id}/players/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['confirmed_players'], 2)
        players = response.data['players']
        self.assertEqual([p['username'] for p in players], ['host_aarav', 'player_riya'])

        host_entry = players[0]
        self.assertEqual(host_entry['role'], 'host')
        self.assertEqual(host_entry['full_name'], 'Aarav Sharma')
        self.assertEqual(host_entry['city'], 'New Delhi')
        self.assertEqual(host_entry['skill_level'], 'advanced')
        self.assertEqual(host_entry['preferred_sports'], ['Badminton'])
        self.assertTrue(host_entry['is_verified'])
        self.assertEqual(host_entry['average_rating'], 5.0)
        self.assertEqual(host_entry['ratings_count'], 1)
        self.assertEqual(host_entry['ratings'][0]['comment'], 'Always on time and great sportsmanship!')
        self.assertEqual(host_entry['ratings'][0]['reviewer_name'], 'Riya Verma')
        self.assertEqual(host_entry['ratings'][0]['game_title'], 'Last Sunday Smash')
        self.assertNotIn('email', host_entry)
        self.assertNotIn('phone_number', host_entry)

        # Private profile hides bio/city, while still showing name and community rating
        private_entry = players[1]
        self.assertEqual(private_entry['role'], 'player')
        self.assertFalse(private_entry['is_profile_public'])
        self.assertEqual(private_entry['bio'], '')
        self.assertEqual(private_entry['city'], '')
        self.assertEqual(private_entry['average_rating'], 4.0)
        self.assertEqual(private_entry['ratings_count'], 1)

    def test_public_profile_detail_endpoint_and_host_summary_in_game_list(self):
        client = APIClient()
        client.force_authenticate(self.prospective)

        profile_resp = client.get(f'/api/profiles/{self.host.id}/')
        self.assertEqual(profile_resp.status_code, 200)
        self.assertEqual(profile_resp.data['username'], 'host_aarav')
        self.assertEqual(profile_resp.data['average_rating'], 5.0)
        self.assertEqual(profile_resp.data['rating_breakdown']['5'], 1)
        self.assertEqual(len(profile_resp.data['ratings']), 1)

        games_resp = client.get('/api/games/')
        self.assertEqual(games_resp.status_code, 200)
        open_game_data = next(g for g in games_resp.data if g['id'] == self.open_game.id)
        self.assertEqual(open_game_data['host_summary']['full_name'], 'Aarav Sharma')
        self.assertEqual(open_game_data['host_summary']['average_rating'], 5.0)
        self.assertEqual(open_game_data['host_summary']['ratings_count'], 1)

    def test_my_profile_endpoint_includes_ratings_received_from_other_players(self):
        client = APIClient()
        client.force_authenticate(self.host)

        me_resp = client.get('/api/profiles/me/')
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.data['average_rating'], 5.0)
        self.assertEqual(me_resp.data['ratings_count'], 1)
        self.assertEqual(me_resp.data['rating_breakdown']['5'], 1)
        self.assertEqual(len(me_resp.data['ratings']), 1)
        self.assertEqual(me_resp.data['ratings'][0]['reviewer_name'], 'Riya Verma')
        self.assertEqual(
            me_resp.data['ratings'][0]['comment'],
            'Always on time and great sportsmanship!',
        )

    def test_profile_customization_requires_plus_and_persists_for_active_members(self):
        client = APIClient()
        client.force_authenticate(self.host)
        customization = {
            'profile_theme': 'sunset',
            'custom_sections': [{'title': 'Game-day ritual', 'content': 'A quick warm-up and good music.'}],
            'custom_badges': ['Weekend Warrior'],
        }

        free_response = client.patch('/api/profiles/me/', customization, format='json')
        self.assertEqual(free_response.status_code, 400)

        now = timezone.now()
        Subscription.objects.create(
            user=self.host,
            plan='monthly',
            status='active',
            amount_inr=99,
            start_date=now,
            end_date=now + timezone.timedelta(days=30),
        )
        plus_response = client.patch('/api/profiles/me/', customization, format='json')
        self.assertEqual(plus_response.status_code, 200, plus_response.data)
        self.assertEqual(plus_response.data['profile_theme'], 'sunset')
        self.assertEqual(plus_response.data['custom_badges'], ['Weekend Warrior'])

        public_response = APIClient()
        public_response.force_authenticate(self.prospective)
        profile_response = public_response.get(f'/api/profiles/{self.host.id}/')
        self.assertEqual(profile_response.data['custom_sections'], customization['custom_sections'])
        self.assertEqual(profile_response.data['profile_theme'], 'sunset')
