from django.urls import path
from .views import (
    GameListCreateView,
    GameDetailView,
    GamePlayersView,
    MyHostedGamesView,
    NearbyGamesView,
    RecommendedGamesView,
    RecurringGameScheduleView,
    StartingSoonGamesView,
)

urlpatterns = [
    path('', GameListCreateView.as_view(), name='game-list-create'),
    path('my/', MyHostedGamesView.as_view(), name='my-hosted-games'),
    path('starting-soon/', StartingSoonGamesView.as_view(), name='game-starting-soon'),
    path('nearby/', NearbyGamesView.as_view(), name='game-nearby'),
    path('recommended/', RecommendedGamesView.as_view(), name='game-recommended'),
    path('recurring/', RecurringGameScheduleView.as_view(), name='game-recurring'),
    path('<int:pk>/', GameDetailView.as_view(), name='game-detail'),
    path('<int:pk>/players/', GamePlayersView.as_view(), name='game-players'),
]