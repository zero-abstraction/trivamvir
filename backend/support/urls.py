from django.urls import path

from .views import (
    StaffSupportTicketListView,
    SupportTicketDetailView,
    SupportTicketListCreateView,
)

urlpatterns = [
    path('', SupportTicketListCreateView.as_view(), name='support-tickets'),
    path('<int:pk>/', SupportTicketDetailView.as_view(), name='support-ticket-detail'),
    path('admin/', StaffSupportTicketListView.as_view(), name='staff-support-tickets'),
]
