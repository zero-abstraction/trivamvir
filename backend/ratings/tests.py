from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from participation.models import GameParticipation
from users.models import User
from venues.models import Venue

from .models import VenueRating


class RatingSubmitApiTests(TestCase):
    def setUp(self):
        self.host = User.objects.create_user(
            email='rhost@example.com',
            username='rhost',
            password='test-password',
        )
        self.player = User.objects.create_user(
            email='rplayer@example.com',
            username='rplayer',
            password='test-password',
        )
        self.game = Game.objects.create(
            host=self.host,
            title='Completed Match',
            sport='badminton',
            venue_name='Arena',
            address='Delhi',
            date_time=timezone.now() - timezone.timedelta(hours=3),
            max_players=4,
            status='completed',
        )
        GameParticipation.objects.create(game=self.game, player=self.player, status='confirmed')

    def test_confirmed_player_can_submit_rating_for_host_without_passing_reviewer(self):
        client = APIClient()
        client.force_authenticate(self.player)

        resp = client.post(
            '/api/ratings/submit/',
            {
                'game': self.game.id,
                'reviewed_player': self.host.id,
                'rating': 5,
                'comment': 'Great match!',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data['reviewer'], self.player.id)
        self.assertEqual(resp.data['rating'], 5)

    def test_confirmed_player_and_host_can_rate_venue_after_completion(self):
        venue = Venue.objects.create(
            owner=self.host,
            name='Arena',
            address='Delhi',
            contact_number='9999999999',
            opening_time='06:00',
            closing_time='22:00',
        )
        client = APIClient()
        client.force_authenticate(self.player)

        resp = client.post(
            '/api/ratings/venue/submit/',
            {
                'game': self.game.id,
                'rating': 4,
                'comment': 'Good lighting and courts.',
            },
            format='json',
        )
        self.assertEqual(resp.status_code, 201)
        self.assertEqual(resp.data['venue'], venue.id)
        self.assertEqual(resp.data['venue_name'], 'Arena')
        self.assertEqual(resp.data['rating'], 4)
        self.assertEqual(VenueRating.objects.filter(game=self.game).count(), 1)

        # Duplicate venue rating for same game is rejected
        dup = client.post(
            '/api/ratings/venue/submit/',
            {'game': self.game.id, 'rating': 5},
            format='json',
        )
        self.assertEqual(dup.status_code, 400)

        # Open game cannot have its venue rated yet
        open_game = Game.objects.create(
            host=self.host,
            title='Open Match',
            sport='badminton',
            venue_name='Arena',
            address='Delhi',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
            status='open',
        )
        open_resp = client.post(
            '/api/ratings/venue/submit/',
            {'game': open_game.id, 'rating': 5},
            format='json',
        )
        self.assertEqual(open_resp.status_code, 400)
