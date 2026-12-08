from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from participation.models import GameParticipation
from users.models import User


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
