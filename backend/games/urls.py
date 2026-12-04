from django.urls import path
from .views import GameListCreateView, GameDetailView, NearbyGamesView

urlpatterns = [
    path('', GameListCreateView.as_view(), name='game-list-create'),
    path('nearby/', NearbyGamesView.as_view(), name='game-nearby'),
    path('<int:pk>/', GameDetailView.as_view(), name='game-detail'),
]