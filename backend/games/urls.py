from django.urls import path
from .views import GameListCreateView, GameDetailView, NearbyGamesView, RecommendedGamesView

urlpatterns = [
    path('', GameListCreateView.as_view(), name='game-list-create'),
    path('nearby/', NearbyGamesView.as_view(), name='game-nearby'),
    path('recommended/', RecommendedGamesView.as_view(), name='game-recommended'),
    path('<int:pk>/', GameDetailView.as_view(), name='game-detail'),
]