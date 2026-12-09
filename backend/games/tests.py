from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from subscriptions.models import Subscription
from users.models import User

from .models import Game, make_postgis_point_params
from .serializers import GameSerializer


class CoordinateOrderUnitTests(SimpleTestCase):
    def test_postgis_point_params_use_longitude_latitude_order(self):
        # Leaflet uses [lat, lng] = [28.6139, 77.2090]; PostGIS ST_MakePoint uses (lng, lat).
        lng, lat = make_postgis_point_params(28.6139, 77.2090)
        self.assertEqual((lng, lat), (77.2090, 28.6139))


class GameSerializerLocationValidationTests(SimpleTestCase):
    def _base_payload(self):
        return {
            'title': 'Evening football',
            'sport': 'football',
            'venue_name': 'Nehru Park',
            'address_text': 'Chanakyapuri, New Delhi',
            'date_time': (timezone.now() + timezone.timedelta(days=1)).isoformat(),
            'max_players': 10,
            'skill_level': 'any',
        }

    def test_rejects_out_of_range_coordinates(self):
        payload = self._base_payload()
        payload.update({'latitude': 95.0, 'longitude': 77.2})
        serializer = GameSerializer(data=payload)
        self.assertFalse(serializer.is_valid())
        self.assertIn('latitude', serializer.errors)

        payload = self._base_payload()
        payload.update({'latitude': 28.6, 'longitude': -185.0})
        serializer = GameSerializer(data=payload)
        self.assertFalse(serializer.is_valid())
        self.assertIn('longitude', serializer.errors)

    def test_requires_both_coordinates_or_neither(self):
        payload = self._base_payload()
        payload.update({'latitude': 28.6139})
        serializer = GameSerializer(data=payload)
        self.assertFalse(serializer.is_valid())

        payload = self._base_payload()
        payload.update({'longitude': 77.2090})
        serializer = GameSerializer(data=payload)
        self.assertFalse(serializer.is_valid())

    def test_accepts_address_text_with_valid_coordinates(self):
        payload = self._base_payload()
        payload.update({'latitude': 28.6139, 'longitude': 77.2090})
        serializer = GameSerializer(data=payload)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['address'], 'Chanakyapuri, New Delhi')

    def test_accepts_custom_sport_name(self):
        payload = self._base_payload()
        payload['sport'] = 'pickleball'
        serializer = GameSerializer(data=payload)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data['sport'], 'pickleball')


class PostGISNearbyEndpointTests(TestCase):
    def setUp(self):
        self.host = User.objects.create_user(
            email='geo-host@example.com',
            username='geo_host',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.host)
        future = timezone.now() + timezone.timedelta(days=1)

        # ~1.9 km from Delhi center (28.6139, 77.2090)
        self.near_cp = Game.objects.create(
            host=self.host,
            title='Connaught Place Match',
            sport='football',
            venue_name='CP Ground',
            address='Connaught Place, New Delhi',
            latitude=28.6315,
            longitude=77.2167,
            date_time=future,
            max_players=10,
        )
        # ~2.0 km from Delhi center
        self.near_india_gate = Game.objects.create(
            host=self.host,
            title='India Gate Badminton',
            sport='badminton',
            venue_name='India Gate Lawns',
            address='India Gate, New Delhi',
            latitude=28.6129,
            longitude=77.2295,
            date_time=future + timezone.timedelta(hours=1),
            max_players=4,
        )
        # ~19.8 km from Delhi center (excluded for radius_km=5)
        self.far_noida = Game.objects.create(
            host=self.host,
            title='Noida Cricket',
            sport='cricket',
            venue_name='Noida Stadium',
            address='Sector 21A, Noida',
            latitude=28.5355,
            longitude=77.3910,
            date_time=future,
            max_players=22,
        )
        # Legacy game without coordinates
        self.legacy_null = Game.objects.create(
            host=self.host,
            title='Legacy Match',
            sport='tennis',
            venue_name='Old Club',
            address='Old Delhi',
            latitude=None,
            longitude=None,
            date_time=future,
            max_players=4,
        )

    def test_nearby_returns_ordered_matches_and_excludes_null_location(self):
        response = self.client.get(
            '/api/games/nearby/',
            {'lat': 28.6139, 'lng': 77.2090, 'radius_km': 5},
        )
        self.assertEqual(response.status_code, 200)
        titles = [item['title'] for item in response.data['results']]
        self.assertEqual(titles, ['India Gate Badminton', 'Connaught Place Match'])
        self.assertIsNotNone(response.data['results'][0]['distance_km'])

        # Normal list still includes legacy null-location game
        all_resp = self.client.get('/api/games/')
        all_titles = [item['title'] for item in all_resp.data]
        self.assertIn('Legacy Match', all_titles)

    def test_nearby_filters_and_validation(self):
        sport_resp = self.client.get(
            '/api/games/nearby/',
            {'lat': 28.6139, 'lng': 77.2090, 'radius_km': 5, 'sport': 'badminton'},
        )
        self.assertEqual(sport_resp.status_code, 200)
        self.assertEqual(
            [item['title'] for item in sport_resp.data['results']],
            ['India Gate Badminton'],
        )

        bad_resp = self.client.get(
            '/api/games/nearby/',
            {'lat': 28.6139, 'lng': 77.2090, 'radius_km': -2},
        )
        self.assertEqual(bad_resp.status_code, 400)


class GameRecommendationTests(TestCase):
    def setUp(self):
        from profiles.models import Profile

        self.female_user = User.objects.create_user(
            email='girl@example.com',
            username='girl_player',
            password='test-password',
        )
        Profile.objects.create(user=self.female_user, gender='female')

        self.male_user = User.objects.create_user(
            email='boy@example.com',
            username='boy_player',
            password='test-password',
        )
        Profile.objects.create(user=self.male_user, gender='male')

        future = timezone.now() + timezone.timedelta(days=1)

        # ~1.0 km away, mixed/open
        self.near_mixed = Game.objects.create(
            host=self.male_user,
            title='Mixed Badminton',
            sport='badminton',
            venue_name='Near Court',
            address='Central Delhi',
            latitude=28.6200,
            longitude=77.2150,
            date_time=future,
            max_players=4,
            females_only=False,
        )
        # ~3.5 km away (further than near_mixed, but females_only -> should rank #1 for female_user!)
        self.near_girls = Game.objects.create(
            host=self.female_user,
            title='Girls Badminton Squad',
            sport='badminton',
            venue_name='Girls Court',
            address='South Delhi',
            latitude=28.5850,
            longitude=77.2200,
            date_time=future,
            max_players=4,
            females_only=True,
        )
        # ~19.8 km away (> 7 km -> must be excluded from recommendations)
        self.far_girls = Game.objects.create(
            host=self.female_user,
            title='Far Noida Girls Match',
            sport='badminton',
            venue_name='Noida Stadium',
            address='Noida',
            latitude=28.5355,
            longitude=77.3910,
            date_time=future,
            max_players=4,
            females_only=True,
        )

    def test_7km_radius_and_major_all_girls_boost_for_females(self):
        client = APIClient()
        client.force_authenticate(self.female_user)
        resp = client.get('/api/games/recommended/', {'lat': 28.6139, 'lng': 77.2090})
        self.assertEqual(resp.status_code, 200)
        titles = [item['title'] for item in resp.data['results']]
        # Girls game (3.5km) ranks above Mixed game (1.0km), while Far game (19.8km) is excluded
        self.assertEqual(titles, ['Girls Badminton Squad', 'Mixed Badminton'])

    def test_non_female_user_does_not_get_females_only_in_general_recommendations(self):
        client = APIClient()
        client.force_authenticate(self.male_user)
        resp = client.get('/api/games/recommended/', {'lat': 28.6139, 'lng': 77.2090})
        self.assertEqual(resp.status_code, 200)
        titles = [item['title'] for item in resp.data['results']]
        self.assertEqual(titles, ['Mixed Badminton'])

    def test_females_only_recommendation_uses_10km_radius(self):
        future = timezone.now() + timezone.timedelta(days=1)
        # ~8.6 km from (28.6139, 77.2090) -> excluded from 7km general, included in 10km females_only!
        Game.objects.create(
            host=self.female_user,
            title='8.6km Girls Match',
            sport='badminton',
            venue_name='Dwarka Court',
            address='Dwarka, Delhi',
            latitude=28.5921,
            longitude=77.1240,
            date_time=future,
            max_players=4,
            females_only=True,
        )
        client = APIClient()
        client.force_authenticate(self.female_user)

        rec_7km = client.get('/api/games/recommended/', {'lat': 28.6139, 'lng': 77.2090})
        self.assertNotIn('8.6km Girls Match', [g['title'] for g in rec_7km.data['results']])

        rec_10km_females = client.get(
            '/api/games/recommended/',
            {'lat': 28.6139, 'lng': 77.2090, 'females_only': 'true'},
        )
        titles_10km = [g['title'] for g in rec_10km_females.data['results']]
        self.assertIn('8.6km Girls Match', titles_10km)
        self.assertIn('Girls Badminton Squad', titles_10km)
        self.assertNotIn('Far Noida Girls Match', titles_10km)


class GameCancellationNotificationTests(TestCase):
    def setUp(self):
        from notifications.models import Notification
        from participation.models import GameParticipation

        self.Notification = Notification
        self.GameParticipation = GameParticipation
        self.host = User.objects.create_user(
            email='cancel-host@example.com',
            username='cancel_host',
            password='test-password',
        )
        self.confirmed_player = User.objects.create_user(
            email='confirmed@example.com',
            username='confirmed_p',
            password='test-password',
        )
        self.pending_player = User.objects.create_user(
            email='pending@example.com',
            username='pending_p',
            password='test-password',
        )
        self.game = Game.objects.create(
            host=self.host,
            title='Friday Night Doubles',
            sport='badminton',
            venue_name='Sector 18 Court',
            address='Noida',
            date_time=timezone.now() + timezone.timedelta(days=1),
            max_players=4,
        )
        GameParticipation.objects.create(
            game=self.game,
            player=self.confirmed_player,
            status='confirmed',
        )
        GameParticipation.objects.create(
            game=self.game,
            player=self.pending_player,
            status='pending',
        )

    def test_cancelling_game_notifies_every_participant_and_returns_message_to_host(self):
        client = APIClient()
        client.force_authenticate(self.host)

        resp = client.patch(
            f'/api/games/{self.game.id}/',
            {'status': 'cancelled'},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data['status'], 'cancelled')
        self.assertEqual(resp.data['notified_participants_count'], 2)
        self.assertIn('cancelled successfully', resp.data['cancellation_message'].lower())

        for recipient in (self.confirmed_player, self.pending_player, self.host):
            self.assertTrue(
                self.Notification.objects.filter(
                    recipient=recipient,
                    related_game=self.game,
                    notification_type='game_cancelled',
                ).exists(),
                f'Expected game_cancelled notification for {recipient.username}',
            )

    def test_completing_game_notifies_confirmed_players_and_shows_in_my_games(self):
        client = APIClient()
        client.force_authenticate(self.host)

        resp = client.patch(
            f'/api/games/{self.game.id}/',
            {'status': 'completed'},
            format='json',
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.data['status'], 'completed')

        # Confirmed player and host get game_completed notification; pending player does not
        for recipient in (self.confirmed_player, self.host):
            self.assertTrue(
                self.Notification.objects.filter(
                    recipient=recipient,
                    related_game=self.game,
                    notification_type='game_completed',
                ).exists(),
            )
        self.assertFalse(
            self.Notification.objects.filter(
                recipient=self.pending_player,
                related_game=self.game,
                notification_type='game_completed',
            ).exists(),
        )

        # Completed hosted game remains visible under /api/games/my/
        my_games = client.get('/api/games/my/').data
        match = next((g for g in my_games if g['id'] == self.game.id), None)
        self.assertIsNotNone(match)
        self.assertEqual(match['status'], 'completed')

    def test_non_host_cannot_complete_game_and_host_gets_completion_reminder(self):
        # Confirmed player (not matchmaker) cannot mark game completed
        player_client = APIClient()
        player_client.force_authenticate(self.confirmed_player)
        self.assertEqual(
            player_client.patch(
                f'/api/games/{self.game.id}/',
                {'status': 'completed'},
                format='json',
            ).status_code,
            403,
        )

        # Past-due open game triggers a reminder notification for the matchmaker only
        due_game = Game.objects.create(
            host=self.host,
            title='Due Badminton Match',
            sport='badminton',
            venue_name='Siri Fort',
            address='Delhi',
            date_time=timezone.now() - timezone.timedelta(minutes=30),
            max_players=4,
            status='open',
        )
        host_client = APIClient()
        host_client.force_authenticate(self.host)
        notifs = host_client.get('/api/notifications/').data
        reminders = [
            n for n in notifs
            if n['related_game'] == due_game.id and n['title'] == 'Mark game as completed'
        ]
        self.assertEqual(len(reminders), 1)
        # Fetching again does not duplicate the reminder
        notifs_again = host_client.get('/api/notifications/').data
        self.assertEqual(
            len([
                n for n in notifs_again
                if n['related_game'] == due_game.id and n['title'] == 'Mark game as completed'
            ]),
            1,
        )

    def test_starting_soon_filters_within_48_hours(self):
        now = timezone.now()
        within_12h = Game.objects.create(
            host=self.host,
            title='12h Match',
            sport='badminton',
            venue_name='Court 1',
            address='Delhi',
            date_time=now + timezone.timedelta(hours=12),
            max_players=4,
        )
        within_47h = Game.objects.create(
            host=self.host,
            title='47h Match',
            sport='tennis',
            venue_name='Court 2',
            address='Delhi',
            date_time=now + timezone.timedelta(hours=47),
            max_players=4,
        )
        beyond_48h = Game.objects.create(
            host=self.host,
            title='60h Match',
            sport='football',
            venue_name='Turf 3',
            address='Delhi',
            date_time=now + timezone.timedelta(hours=60),
            max_players=10,
        )

        client = APIClient()
        client.force_authenticate(self.confirmed_player)
        resp = client.get('/api/games/starting-soon/')
        self.assertEqual(resp.status_code, 200)
        titles = [g['title'] for g in resp.data]
        self.assertIn(within_12h.title, titles)
        self.assertIn(within_47h.title, titles)
        self.assertNotIn(beyond_48h.title, titles)


class RecurringGameScheduleTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            email='recurring-player@example.com',
            username='recurring_player',
            password='test-password',
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)
        self.start = timezone.now() + timezone.timedelta(days=1)
        self.payload = {
            'title': 'Weekly badminton',
            'sport': 'badminton',
            'venue_name': 'Community Court',
            'address': 'New Delhi',
            'date_time': self.start.isoformat(),
            'max_players': 4,
            'skill_level': 'any',
            'repeat_days': [self.start.weekday()],
            'repeat_until': (self.start.date() + timezone.timedelta(days=7)).isoformat(),
            'time_zone': 'UTC',
        }

    def test_free_members_cannot_create_recurring_games(self):
        response = self.client.post('/api/games/recurring/', self.payload, format='json')
        self.assertEqual(response.status_code, 403)
        self.assertEqual(Game.objects.filter(host=self.user).count(), 0)

    def test_plus_members_create_a_game_for_each_selected_weekday(self):
        now = timezone.now()
        Subscription.objects.create(
            user=self.user,
            plan='monthly',
            status='active',
            amount_inr=99,
            start_date=now,
            end_date=now + timezone.timedelta(days=30),
        )

        response = self.client.post('/api/games/recurring/', self.payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(len(response.data), 2)
        self.assertEqual(Game.objects.filter(host=self.user).count(), 2)
        self.assertEqual(
            [game['title'] for game in response.data],
            ['Weekly badminton', 'Weekly badminton'],
        )
