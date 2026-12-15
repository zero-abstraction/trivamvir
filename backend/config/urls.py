from django.conf import settings
from django.contrib import admin
from django.http import JsonResponse
from django.urls import include, path, re_path
from django.views.generic import TemplateView

from games.views import NearbyGamesView


def health_check(request):
    channel_backend = settings.CHANNEL_LAYERS.get('default', {}).get('BACKEND', '')
    return JsonResponse({
        'status': 'ok',
        'debug': settings.DEBUG,
        'channel_backend': channel_backend.rsplit('.', 1)[-1],
    })


urlpatterns = [
    path('admin/', admin.site.urls),
    path('repo/', include('repo.urls')),
    path('api/health/', health_check, name='health-check'),
    path('api-auth/', include('rest_framework.urls')),

    path('api/users/', include('users.urls')),
    path('api/profiles/', include('profiles.urls')),
    path('api/games/', include('games.urls')),
    path('api/matches/nearby/', NearbyGamesView.as_view(), name='matches-nearby'),
    path('api/venues/', include('venues.urls')),
    path('api/sports/', include('sports.urls')),
    path('api/participation/', include('participation.urls')),
    path('api/verification/', include('verification.urls')),
    path('api/ratings/', include('ratings.urls')),
    path('api/notifications/', include('notifications.urls')),
    path('api/safety/', include('safety.urls')),
    path('api/organizers/', include('organizers.urls')),
    path('api/subscriptions/', include('subscriptions.urls')),
    path('api/bookings/', include('bookings.urls')),
    path('api/chat/', include('chat.urls')),
    path('api/support/', include('support.urls')),
    path('api/verification/', include('verification.urls')),
]

if (settings.FRONTEND_DIST_DIR / 'index.html').is_file():
    urlpatterns.append(
        re_path(
            r'^(?!api(?:/|$)|admin(?:/|$)|repo(?:/|$)|static(?:/|$)|ws(?:/|$)).*$',
            TemplateView.as_view(template_name='index.html'),
            name='spa-fallback',
        )
    )
