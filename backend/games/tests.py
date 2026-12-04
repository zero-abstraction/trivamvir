from django.test import SimpleTestCase, TestCase
from django.utils import timezone
from rest_framework.test import APIClient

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
