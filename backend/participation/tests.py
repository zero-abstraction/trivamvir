from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from games.models import Game
from notifications.models import Notification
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
        self.game = Game.objects.create(
            host=self.host,
            title='Morning badminton',
            sport='badminton',
            venue_name='Community court',
            address='Sector 21',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
        )

    def test_join_creates_participation_and_notifies_host(self):
        client = APIClient()
        client.force_authenticate(self.player)

        response = client.post(
            f'/api/participation/{self.game.id}/join/',
            format='json',
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'confirmed')
        self.assertTrue(
            Notification.objects.filter(
                recipient=self.host,
                notification_type='game_joined',
            ).exists()
        )

    def test_only_host_or_confirmed_participants_can_view_participants(self):
        client = APIClient()
        client.force_authenticate(self.player)
        client.post(f'/api/participation/{self.game.id}/join/', format='json')

        response = client.get(
            f'/api/participation/{self.game.id}/participants/'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data), 1)

        client.force_authenticate(self.other)
        forbidden = client.get(
            f'/api/participation/{self.game.id}/participants/'
        )
        self.assertEqual(forbidden.status_code, 403)
