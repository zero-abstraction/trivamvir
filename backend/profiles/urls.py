
from django.urls import path
from .views import MyProfileView, PublicProfileDetailView

urlpatterns = [
    path('me/', MyProfileView.as_view(), name='my-profile'),
    path('<int:user_id>/', PublicProfileDetailView.as_view(), name='public-profile-detail'),
]
