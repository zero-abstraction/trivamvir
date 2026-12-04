from django.urls import re_path

from .consumers import GameChatConsumer

websocket_urlpatterns = [
    re_path(r'^ws/chat/(?P<game_id>\d+)/$', GameChatConsumer.as_asgi()),
]
