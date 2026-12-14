
from django.contrib import admin
from .models import Venue, VenueCourt, VenuePortalConfig, VenueSlotBlock


@admin.register(Venue)
class VenueAdmin(admin.ModelAdmin):
    list_display = (
        'name',
        'owner',
        'contact_number',
        'is_approved',
        'is_listed',
    )

    list_filter = ('is_approved', 'is_listed')
    search_fields = ('name', 'address', 'contact_number', 'owner__email')


@admin.register(VenueCourt)
class VenueCourtAdmin(admin.ModelAdmin):
    list_display = ('id', 'venue', 'name', 'sport', 'price_per_hour', 'created_at')
    list_filter = ('sport',)
    search_fields = ('name', 'sport', 'venue__name')


@admin.register(VenueSlotBlock)
class VenueSlotBlockAdmin(admin.ModelAdmin):
    list_display = ('id', 'venue', 'court_label', 'slot_label', 'is_blocked', 'updated_at')
    list_filter = ('is_blocked',)
    search_fields = ('venue__name', 'court_label', 'slot_label')


@admin.register(VenuePortalConfig)
class VenuePortalConfigAdmin(admin.ModelAdmin):
    list_display = ('id', 'venue', 'updated_at')
    search_fields = ('venue__name',)
