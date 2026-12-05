
from django.urls import path

from .views import (
    VenueDetailView,
    VenueListCreateView,
    VenuePortalAvailabilityView,
    VenuePortalCourtsView,
    VenuePortalStateView,
)

urlpatterns = [
    path('', VenueListCreateView.as_view(), name='venue-list-create'),
    path('portal/state/', VenuePortalStateView.as_view(), name='venue-portal-state'),
    path('portal/courts/', VenuePortalCourtsView.as_view(), name='venue-portal-courts'),
    path('portal/courts/<int:court_id>/', VenuePortalCourtsView.as_view(), name='venue-portal-court-delete'),
    path('portal/availability/', VenuePortalAvailabilityView.as_view(), name='venue-portal-availability'),
    path('<int:pk>/', VenueDetailView.as_view(), name='venue-detail'),
]
