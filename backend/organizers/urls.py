
from django.urls import path

from .views import (
    MyOrganizerProfileView,
    OrganizerPortalGameCreateView,
    OrganizerPortalGameUpdateView,
    OrganizerPortalMessageView,
    OrganizerPortalPromoteView,
    OrganizerPortalStateView,
    OrganizerRegistrationView,
    StaffOrganizerApplicationListView,
    StaffOrganizerDecisionView,
)

urlpatterns = [
    path('register/', OrganizerRegistrationView.as_view(), name='organizer-register'),
    path('me/', MyOrganizerProfileView.as_view(), name='my-organizer-profile'),
    path('admin/applications/', StaffOrganizerApplicationListView.as_view(), name='staff-organizer-applications'),
    path('admin/applications/<int:pk>/decision/', StaffOrganizerDecisionView.as_view(), name='staff-organizer-decision'),
    path('portal/state/', OrganizerPortalStateView.as_view(), name='organizer-portal-state'),
    path('portal/games/', OrganizerPortalGameCreateView.as_view(), name='organizer-portal-game-create'),
    path('portal/games/<int:game_id>/', OrganizerPortalGameUpdateView.as_view(), name='organizer-portal-game-update'),
    path('portal/participants/promote/', OrganizerPortalPromoteView.as_view(), name='organizer-portal-promote'),
    path('portal/messages/', OrganizerPortalMessageView.as_view(), name='organizer-portal-messages'),
]
