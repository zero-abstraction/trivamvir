
from django.urls import path

from .views import (
    MyParticipationsView,
    GameParticipantsView,
    JoinGameView,
    LeaveGameView,
)

urlpatterns = [
    path('my/', MyParticipationsView.as_view(), name='my-participations'),
    path('<int:game_id>/participants/', GameParticipantsView.as_view(), name='game-participants'),
    path('<int:game_id>/join/', JoinGameView.as_view(), name='join-game'),
    path('<int:game_id>/leave/', LeaveGameView.as_view(), name='leave-game'),
]
