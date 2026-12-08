from django.urls import path
from .views import (
    GameListCreateView,
    GameDetailView,
    GamePlayersView,
    NearbyGamesView,
    RecommendedGamesView,
)

urlpatterns = [
    path('', GameListCreateView.as_view(), name='game-list-create'),
    path('nearby/', NearbyGamesView.as_view(), name='game-nearby'),
    path('recommended/', RecommendedGamesView.as_view(), name='game-recommended'),
    path('<int:pk>/', GameDetailView.as_view(), name='game-detail'),
    path('<int:pk>/players/', GamePlayersView.as_view(), name='game-players'),
]