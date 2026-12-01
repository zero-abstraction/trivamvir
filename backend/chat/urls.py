from django.urls import path

from .views import GameChatListCreateView

urlpatterns = [
    path('', GameChatListCreateView.as_view(), name='game-chat'),
]
