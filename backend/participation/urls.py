
from django.urls import path

from .views import (
    GameParticipantsView,
    JoinGameView,
    LeaveGameView,
    MakeGameAdminView,
    MyParticipationsView,
    RemoveGamePlayerView,
    RespondJoinRequestView,
)

urlpatterns = [
    path('my/', MyParticipationsView.as_view(), name='my-participations'),
    path('<int:game_id>/participants/', GameParticipantsView.as_view(), name='game-participants'),
    path('<int:game_id>/join/', JoinGameView.as_view(), name='join-game'),
    path('<int:game_id>/leave/', LeaveGameView.as_view(), name='leave-game'),
    path(
        '<int:game_id>/requests/<int:participation_id>/respond/',
        RespondJoinRequestView.as_view(),
        name='respond-join-request',
    ),
    path(
        '<int:game_id>/players/<int:player_id>/remove/',
        RemoveGamePlayerView.as_view(),
        name='remove-game-player',
    ),
    path(
        '<int:game_id>/players/<int:player_id>/make-admin/',
        MakeGameAdminView.as_view(),
        name='make-game-admin',
    ),
]
