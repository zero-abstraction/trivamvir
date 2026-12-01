from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from participation.models import GameParticipation
from users.models import User


class GameChatApiTests(TestCase):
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
        self.game = Game.objects.create(
            host=self.host,
            title='Morning badminton',
            sport='badminton',
            venue_name='Community court',
            address='Sector 21',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
        )
        self.url = '/api/chat/'

    def test_host_can_send_and_read_game_messages(self):
        client = APIClient()
        client.force_authenticate(self.host)

        response = client.post(
            self.url,
            {'game': self.game.id, 'message': 'See you there'},
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['sender'], self.host.id)
        self.assertEqual(
            client.get(self.url, {'game': self.game.id}).data[0]['message'],
            'See you there',
        )

    def test_only_confirmed_players_can_access_chat(self):
        GameParticipation.objects.create(
            game=self.game,
            player=self.player,
            status='confirmed',
        )
        client = APIClient()
        client.force_authenticate(self.other)

        response = client.post(
            self.url,
            {'game': self.game.id, 'message': 'Not a participant'},
            format='json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(client.get(self.url, {'game': self.game.id}).data, [])
