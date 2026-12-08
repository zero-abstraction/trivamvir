from django.urls import path

from .views import (
    BlockUserView,
    CreateSafetyIncidentView,
    MyBlockedUsersView,
    MyReportsView,
    MySafetyIncidentsView,
    ReportUserView,
    StaffUserReportListView,
    UnblockUserView,
)

urlpatterns = [
    path('block/', BlockUserView.as_view(), name='block-user'),
    path('block/<int:user_id>/', UnblockUserView.as_view(), name='unblock-user'),
    path('blocked/', MyBlockedUsersView.as_view(), name='my-blocked-users'),
    path('report/', ReportUserView.as_view(), name='report-user'),
    path('reports/', MyReportsView.as_view(), name='my-reports'),
    path('admin/reports/', StaffUserReportListView.as_view(), name='staff-user-reports'),
    path('incident/', CreateSafetyIncidentView.as_view(), name='create-incident'),
    path('incidents/', MySafetyIncidentsView.as_view(), name='my-incidents'),
]
