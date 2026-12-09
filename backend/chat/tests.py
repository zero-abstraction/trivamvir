from asgiref.sync import sync_to_async
from channels.testing import WebsocketCommunicator
from django.test import TestCase, TransactionTestCase
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from config.asgi import application
from games.models import Game
from participation.models import GameParticipation
from users.models import User

from .models import GameChatMessage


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
        self.assertEqual(response.data['sender_username'], 'host')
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

    def test_waitlisted_player_cannot_access_chat(self):
        GameParticipation.objects.create(
            game=self.game,
            player=self.other,
            status='waitlisted',
        )
        client = APIClient()
        client.force_authenticate(self.other)

        response = client.post(
            self.url,
            {'game': self.game.id, 'message': 'Waitlisted message'},
            format='json',
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(client.get(self.url, {'game': self.game.id}).data, [])

    def test_completed_game_allows_history_read_but_blocks_sending(self):
        GameChatMessage.objects.create(
            game=self.game,
            sender=self.host,
            message='Great game everyone!',
        )
        self.game.status = 'completed'
        self.game.save(update_fields=['status'])

        client = APIClient()
        client.force_authenticate(self.host)

        history = client.get(self.url, {'game': self.game.id, 'page': 1, 'page_size': 10})
        self.assertEqual(history.status_code, 200)
        self.assertEqual(history.data['count'], 1)
        self.assertEqual(history.data['results'][0]['message'], 'Great game everyone!')

        post_resp = client.post(
            self.url,
            {'game': self.game.id, 'message': 'After completion'},
            format='json',
        )
        self.assertEqual(post_resp.status_code, 400)


class GameChatWebSocketTests(TransactionTestCase):
    def setUp(self):
        self.host = User.objects.create_user(
            email='ws-host@example.com',
            username='ws_host',
            password='test-password',
        )
        self.player_b = User.objects.create_user(
            email='ws-playerb@example.com',
            username='ws_player_b',
            password='test-password',
        )
        self.player_c = User.objects.create_user(
            email='ws-playerc@example.com',
            username='ws_player_c',
            password='test-password',
        )
        self.waitlisted = User.objects.create_user(
            email='ws-waitlist@example.com',
            username='ws_waitlisted',
            password='test-password',
        )

        self.host_token = Token.objects.create(user=self.host)
        self.player_b_token = Token.objects.create(user=self.player_b)
        self.player_c_token = Token.objects.create(user=self.player_c)
        self.waitlisted_token = Token.objects.create(user=self.waitlisted)

        self.game_1 = Game.objects.create(
            host=self.host,
            title='Football 5PM',
            sport='football',
            venue_name='Location X',
            address='Sector 10',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=10,
        )
        self.game_2 = Game.objects.create(
            host=self.player_c,
            title='Badminton 6PM',
            sport='badminton',
            venue_name='Location Y',
            address='Sector 20',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
        )

        GameParticipation.objects.create(
            game=self.game_1,
            player=self.player_b,
            status='confirmed',
        )
        GameParticipation.objects.create(
            game=self.game_1,
            player=self.waitlisted,
            status='waitlisted',
        )

    def _communicator(self, game_id, token_key=None):
        path = f'/ws/chat/{game_id}/'
        if token_key is not None:
            path = f'{path}?token={token_key}'
        return WebsocketCommunicator(
            application,
            path,
            headers=[(b'origin', b'http://localhost:5173')],
        )

    async def test_unauthenticated_and_invalid_token_rejected(self):
        anon = self._communicator(self.game_1.id)
        connected, code = await anon.connect()
        self.assertFalse(connected)
        self.assertEqual(code, 4001)

        bad_token = self._communicator(self.game_1.id, 'invalid-token')
        connected, code = await bad_token.connect()
        self.assertFalse(connected)
        self.assertEqual(code, 4001)

    async def test_non_participant_and_waitlisted_rejected(self):
        non_participant = self._communicator(self.game_1.id, self.player_c_token.key)
        connected, code = await non_participant.connect()
        self.assertFalse(connected)
        self.assertEqual(code, 4003)

        waitlisted_comm = self._communicator(self.game_1.id, self.waitlisted_token.key)
        connected, code = await waitlisted_comm.connect()
        self.assertFalse(connected)
        self.assertEqual(code, 4003)

    async def test_realtime_broadcast_persistence_and_session_isolation(self):
        comm_host = self._communicator(self.game_1.id, self.host_token.key)
        comm_b = self._communicator(self.game_1.id, self.player_b_token.key)
        comm_c = self._communicator(self.game_2.id, self.player_c_token.key)

        ok_host, _ = await comm_host.connect()
        ok_b, _ = await comm_b.connect()
        ok_c, _ = await comm_c.connect()
        self.assertTrue(ok_host)
        self.assertTrue(ok_b)
        self.assertTrue(ok_c)

        await comm_host.send_json_to({'message': 'Kickoff at 5 PM sharp!'})

        event_host = await comm_host.receive_json_from()
        event_b = await comm_b.receive_json_from()

        self.assertEqual(event_host['type'], 'chat_message')
        self.assertEqual(event_host['message']['message'], 'Kickoff at 5 PM sharp!')
        self.assertEqual(event_host['message']['sender'], self.host.id)
        self.assertEqual(event_host['message']['sender_username'], 'ws_host')
        self.assertNotIn('email', event_host['message'])
        self.assertEqual(event_b['message']['id'], event_host['message']['id'])

        # User C in game_2 must not receive game_1 messages
        self.assertTrue(await comm_c.receive_nothing())

        # Verify persisted in DB
        count = await sync_to_async(
            GameChatMessage.objects.filter(game=self.game_1).count
        )()
        self.assertEqual(count, 1)

        # Disconnect player_b and verify host can still send cleanly
        await comm_b.disconnect()
        await comm_host.send_json_to({'message': 'See you on the pitch'})
        event_host_2 = await comm_host.receive_json_from()
        self.assertEqual(event_host_2['message']['message'], 'See you on the pitch')

        await comm_host.disconnect()
        await comm_c.disconnect()

    async def test_invalid_and_oversized_messages_rejected(self):
        comm = self._communicator(self.game_1.id, self.host_token.key)
        ok, _ = await comm.connect()
        self.assertTrue(ok)

        await comm.send_json_to({'message': '   '})
        err_empty = await comm.receive_json_from()
        self.assertEqual(err_empty['type'], 'error')

        await comm.send_json_to({'message': 'x' * 2001})
        err_long = await comm.receive_json_from()
        self.assertEqual(err_long['type'], 'error')

        await comm.send_to(text_data='{"message": "' + ('a' * 9000) + '"}')
        err_payload = await comm.receive_json_from()
        self.assertEqual(err_payload['type'], 'error')

        count = await sync_to_async(
            GameChatMessage.objects.filter(game=self.game_1).count
        )()
        self.assertEqual(count, 0)
        await comm.disconnect()

    async def test_completed_game_blocks_websocket_send(self):
        await sync_to_async(
            Game.objects.filter(pk=self.game_1.id).update
        )(status='completed')

        comm = self._communicator(self.game_1.id, self.host_token.key)
        ok, _ = await comm.connect()
        self.assertTrue(ok)

        await comm.send_json_to({'message': 'Late message'})
        err = await comm.receive_json_from()
        self.assertEqual(err['type'], 'error')

        count = await sync_to_async(
            GameChatMessage.objects.filter(game=self.game_1).count
        )()
        self.assertEqual(count, 0)
        await comm.disconnect()


class ProductionConfigAndRedisTests(TestCase):
    def test_health_endpoint_returns_ok(self):
        resp = APIClient().get('/api/health/')
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data if hasattr(resp, 'data') else resp.json()['status'], 'ok')

    def test_redis_url_builder_supports_standard_and_azure_tls_redis(self):
        import os
        from unittest.mock import patch
        from config.settings import _build_redis_url

        with patch.dict(os.environ, {'REDIS_URL': '', 'REDIS_HOST': 'mycache.redis.cache.windows.net', 'REDIS_PASSWORD': 's3cr3t+key', 'REDIS_SSL': '1'}, clear=False):
            url = _build_redis_url()
            self.assertTrue(url.startswith('rediss://:'))
            self.assertIn('@mycache.redis.cache.windows.net:6380/0', url)

        with patch.dict(os.environ, {'REDIS_URL': 'redis://redis:6379/2'}, clear=False):
            self.assertEqual(_build_redis_url(), 'redis://redis:6379/2')

    def test_http_post_broadcasts_to_channel_layer_group(self):
        from unittest.mock import AsyncMock, patch

        host = User.objects.create_user(email='h2@example.com', username='h2', password='pw')
        game = Game.objects.create(
            host=host,
            title='Redis Broadcast Match',
            sport='badminton',
            venue_name='Arena',
            address='Delhi',
            date_time=timezone.now() + timezone.timedelta(hours=4),
            max_players=4,
        )
        client = APIClient()
        client.force_authenticate(host)

        fake_layer = type('FakeLayer', (), {'group_send': AsyncMock()})()
        with patch('chat.views.get_channel_layer', return_value=fake_layer):
            resp = client.post('/api/chat/', {'game': game.id, 'message': 'Via HTTP'}, format='json')

        self.assertEqual(resp.status_code, 201)
        fake_layer.group_send.assert_awaited_once()
        group_name, event = fake_layer.group_send.call_args[0]
        self.assertEqual(group_name, f'game_chat_{game.id}')
        self.assertEqual(event['payload']['message'], 'Via HTTP')

    def test_auth_login_is_rate_throttled_when_limit_exceeded(self):
        from django.core.cache import cache
        from rest_framework.throttling import ScopedRateThrottle

        cache.clear()
        orig_rates = dict(ScopedRateThrottle.THROTTLE_RATES)
        ScopedRateThrottle.THROTTLE_RATES = {**orig_rates, 'auth': '2/minute', 'anon': '100/minute', 'user': '100/minute'}
        try:
            client = APIClient()
            r1 = client.post('/api/users/login/', {'email': 'nobody@example.com', 'password': 'bad'}, format='json')
            r2 = client.post('/api/users/login/', {'email': 'nobody@example.com', 'password': 'bad'}, format='json')
            r3 = client.post('/api/users/login/', {'email': 'nobody@example.com', 'password': 'bad'}, format='json')
            self.assertEqual(r1.status_code, 400)
            self.assertEqual(r2.status_code, 400)
            self.assertEqual(r3.status_code, 429)
        finally:
            ScopedRateThrottle.THROTTLE_RATES = orig_rates
            cache.clear()

    def test_email_backend_auto_selects_smtp_when_email_host_set(self):
        import importlib
        import os
        from unittest.mock import patch
        import config.settings as cfg

        with patch.dict(os.environ, {'EMAIL_HOST': 'smtp.example.com', 'DJANGO_SECRET_KEY': 'test-key-for-reload'}, clear=False):
            os.environ.pop('EMAIL_BACKEND', None)
            importlib.reload(cfg)
            self.assertEqual(cfg.EMAIL_BACKEND, 'django.core.mail.backends.smtp.EmailBackend')
            self.assertEqual(cfg.EMAIL_HOST, 'smtp.example.com')

        with patch.dict(os.environ, {'DJANGO_SECRET_KEY': 'test-key-for-reload'}, clear=False):
            os.environ.pop('EMAIL_HOST', None)
            os.environ.pop('EMAIL_BACKEND', None)
            importlib.reload(cfg)
            self.assertEqual(cfg.EMAIL_BACKEND, 'django.core.mail.backends.console.EmailBackend')
