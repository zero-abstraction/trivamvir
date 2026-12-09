
from django.db import connection, models
from django.conf import settings
from games.models import make_postgis_point_params


PROFILE_THEME_CHOICES = [
    ('default', 'Classic'),
    ('court', 'Court'),
    ('sunset', 'Sunset'),
    ('midnight', 'Midnight'),
]

CUSTOM_PROFILE_BADGES = [
    'Weekend Warrior',
    'Early Bird',
    'Team Player',
    'Court Regular',
    'Sports Explorer',
]


class Profile(models.Model):

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='profile'
    )

    full_name = models.CharField(max_length=150, blank=True)

    profile_picture = models.TextField(blank=True)

    profile_banner = models.TextField(blank=True)

    bio = models.TextField(blank=True)

    date_of_birth = models.DateField(null=True, blank=True)

    city = models.CharField(max_length=100, blank=True)

    latitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )

    longitude = models.DecimalField(
        max_digits=9,
        decimal_places=6,
        null=True,
        blank=True,
    )

    preferred_sports = models.ManyToManyField(
        'sports.Sport',
        blank=True,
        related_name='interested_players'
    )

    featured_sports = models.ManyToManyField(
        'sports.Sport',
        blank=True,
        related_name='featured_players'
    )

    profile_theme = models.CharField(
        max_length=20,
        choices=PROFILE_THEME_CHOICES,
        default='default',
    )

    custom_sections = models.JSONField(default=list, blank=True)

    custom_badges = models.JSONField(default=list, blank=True)

    skill_level = models.CharField(
        max_length=20,
        choices=[
            ('beginner', 'Beginner'),
            ('intermediate', 'Intermediate'),
            ('advanced', 'Advanced'),
        ],
        blank=True
    )

    gender = models.CharField(
        max_length=20,
        choices=[
            ('female', 'Female'),
            ('male', 'Male'),
            ('other', 'Other'),
            ('prefer_not_to_say', 'Prefer not to say'),
        ],
        default='prefer_not_to_say',
        blank=True,
    )

    is_profile_public = models.BooleanField(default=True)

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
                    UPDATE profiles_profile
                    SET location = ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
                    WHERE id = %s
                    """,
                    [lng, lat, self.pk],
                )
            else:
                cursor.execute(
                    "UPDATE profiles_profile SET location = NULL WHERE id = %s",
                    [self.pk],
                )

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        self.sync_postgis_location()

    def __str__(self):
        return f"{self.full_name or self.user} Profile"
