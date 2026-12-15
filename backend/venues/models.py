
from django.db import connection, models
from django.conf import settings
from games.models import make_postgis_point_params


class Venue(models.Model):

    # Ownership
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='owned_venues'
    )

    # Basic information
    name = models.CharField(max_length=150)
    address = models.TextField()
    contact_number = models.CharField(max_length=15)
    description = models.TextField(blank=True)

    # Location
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

    # Facilities
    number_of_courts = models.PositiveIntegerField(default=1)
    sports_offered = models.JSONField(default=list)
    amenities = models.TextField(blank=True)

    # Operating hours
    opening_time = models.TimeField()
    closing_time = models.TimeField()
    opening_hours_text = models.CharField(max_length=150, blank=True)

    # Pricing
    price_per_hour = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        default=0
    )

    # Visibility and bookings
    is_listed = models.BooleanField(default=False)
    accepts_direct_bookings = models.BooleanField(default=False)

    # Platform approval
    APPROVAL_STATUS_CHOICES = [
        ('pending', 'Pending'),
        ('approved', 'Approved'),
        ('rejected', 'Rejected'),
    ]
    is_approved = models.BooleanField(default=False)
    approval_status = models.CharField(
        max_length=20,
        choices=APPROVAL_STATUS_CHOICES,
        default='pending',
    )
    rejection_reason = models.TextField(blank=True, default='')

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
                    UPDATE venues_venue
                    SET location = ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
                    WHERE id = %s
                    """,
                    [lng, lat, self.pk],
                )
            else:
                cursor.execute(
                    "UPDATE venues_venue SET location = NULL WHERE id = %s",
                    [self.pk],
                )

    def save(self, *args, **kwargs):
        if self.is_approved and self.approval_status == 'pending':
            self.approval_status = 'approved'
        elif self.approval_status == 'approved' and not self.is_approved:
            self.is_approved = True
        elif self.approval_status == 'rejected':
            self.is_approved = False
        super().save(*args, **kwargs)
        self.sync_postgis_location()

    def __str__(self):
        return self.name


class VenueCourt(models.Model):
    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE,
        related_name='courts',
    )
    name = models.CharField(max_length=80)
    sport = models.CharField(max_length=50, default='Badminton')
    surface = models.CharField(max_length=120, blank=True, default='Indoor, wooden floor')
    price_per_hour = models.DecimalField(max_digits=8, decimal_places=2, default=400)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['id']

    def __str__(self):
        return f'{self.venue.name} - {self.name}'


class VenueSlotBlock(models.Model):
    venue = models.ForeignKey(
        Venue,
        on_delete=models.CASCADE,
        related_name='slot_blocks',
    )
    court_label = models.CharField(max_length=80)
    slot_label = models.CharField(max_length=40)
    is_blocked = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('venue', 'court_label', 'slot_label')

    def __str__(self):
        return f'{self.venue.name} {self.court_label} {self.slot_label}'


class VenuePortalConfig(models.Model):
    venue = models.OneToOneField(
        Venue,
        on_delete=models.CASCADE,
        related_name='portal_config',
    )
    pricing_tiers = models.JSONField(default=dict)
    promotions = models.JSONField(default=dict)
    featured_games = models.JSONField(default=dict)
    settings = models.JSONField(default=dict)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Portal config for {self.venue.name}'
