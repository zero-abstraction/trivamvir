
from django.db import connection, models
from django.conf import settings
from django.core.validators import MinValueValidator, MaxValueValidator


def make_postgis_point_params(latitude, longitude):
    """Return (longitude, latitude) in PostGIS/GeoJSON coordinate order.

    Coordinate order:
    - PostGIS ST_MakePoint and GeoJSON use (longitude, latitude).
    - Leaflet uses [latitude, longitude].
    Always convert explicitly at the boundary.
    """
    return (float(longitude), float(latitude))


class Game(models.Model):

    SPORT_CHOICES = [
        ('badminton', 'Badminton'),
        ('football', 'Football'),
        ('cricket', 'Cricket'),
        ('basketball', 'Basketball'),
        ('tennis', 'Tennis'),
        ('volleyball', 'Volleyball'),
        ('table_tennis', 'Table Tennis'),
        ('running', 'Running'),
        ('other', 'Other'),
    ]

    SKILL_LEVEL_CHOICES = [
        ('beginner', 'Beginner'),
        ('intermediate', 'Intermediate'),
        ('advanced', 'Advanced'),
        ('any', 'Any Level'),
    ]

    STATUS_CHOICES = [
        ('open', 'Open'),
        ('cancelled', 'Cancelled'),
        ('completed', 'Completed'),
    ]

    # Game host
    host = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='hosted_games'
    )

    # Basic game information
    title = models.CharField(max_length=120)

    sport = models.CharField(
        max_length=30,
        choices=SPORT_CHOICES
    )

    description = models.TextField(blank=True)

    # Venue information
    venue_name = models.CharField(max_length=150)
    address = models.TextField()

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True
    )

    # Scheduling
    date_time = models.DateTimeField()

    # Participation requirements
    max_players = models.PositiveSmallIntegerField(
        default=4,
        validators=[
            MinValueValidator(2),
            MaxValueValidator(100)
        ]
    )

    skill_level = models.CharField(
        max_length=20,
        choices=SKILL_LEVEL_CHOICES,
        default='any'
    )

    females_only = models.BooleanField(default=False)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='open'
    )

    # Timestamps
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def sync_postgis_location(self):
        """Sync the PostGIS geography(Point, 4326) column with latitude/longitude."""
        if not self.pk or connection.vendor != 'postgresql':
            return
        with connection.cursor() as cursor:
            if self.latitude is not None and self.longitude is not None:
                lng, lat = make_postgis_point_params(self.latitude, self.longitude)
                cursor.execute(
                    """
                    UPDATE games_game
                    SET location = ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
                    WHERE id = %s
                    """,
                    [lng, lat, self.pk],
                )
            else:
                cursor.execute(
                    "UPDATE games_game SET location = NULL WHERE id = %s",
                    [self.pk],
                )

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        self.sync_postgis_location()

    def __str__(self):
        return f"{self.title} - {self.sport}"

    class Meta:
        ordering = ['date_time']
        verbose_name = 'Game'
        verbose_name_plural = 'Games'
