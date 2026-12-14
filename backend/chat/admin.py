from django.contrib import admin

from .models import GameChatMessage


@admin.register(GameChatMessage)
class GameChatMessageAdmin(admin.ModelAdmin):
    list_display = ('id', 'game', 'sender', 'message', 'created_at')
    list_filter = ('created_at',)
    search_fields = ('game__title', 'sender__email', 'sender__username', 'message')
    ordering = ('-created_at',)
