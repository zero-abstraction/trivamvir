
from django.urls import path

from .views import (
    StaffVenueDecisionView,
    StaffVenueRequestListView,
    VenueDetailView,
    VenueListCreateView,
    VenuePortalAvailabilityView,
    VenuePortalCourtsView,
    VenuePortalStateView,
    VenueResubmitView,
)

urlpatterns = [
    path('', VenueListCreateView.as_view(), name='venue-list-create'),
    path('admin/requests/', StaffVenueRequestListView.as_view(), name='staff-venue-requests'),
    path('admin/requests/<int:pk>/decision/', StaffVenueDecisionView.as_view(), name='staff-venue-decision'),
    path('portal/state/', VenuePortalStateView.as_view(), name='venue-portal-state'),
    path('portal/courts/', VenuePortalCourtsView.as_view(), name='venue-portal-courts'),
    path('portal/courts/<int:court_id>/', VenuePortalCourtsView.as_view(), name='venue-portal-court-delete'),
    path('portal/availability/', VenuePortalAvailabilityView.as_view(), name='venue-portal-availability'),
    path('<int:pk>/', VenueDetailView.as_view(), name='venue-detail'),
    path('<int:pk>/resubmit/', VenueResubmitView.as_view(), name='venue-resubmit'),
]
