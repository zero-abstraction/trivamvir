"""
ASGI config for config project.

Exposes the ASGI callable as a module-level variable named ``application``.
"""

import os

from channels.routing import ProtocolTypeRouter, URLRouter
from channels.security.websocket import AllowedHostsOriginValidator, OriginValidator
from django.conf import settings
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')

django_asgi_app = get_asgi_application()

from chat.middleware import TokenAuthMiddlewareStack  # noqa: E402
from chat.routing import websocket_urlpatterns  # noqa: E402

ws_router = TokenAuthMiddlewareStack(URLRouter(websocket_urlpatterns))

extra_origins = list(getattr(settings, 'CORS_ALLOWED_ORIGINS', []))
if extra_origins and not getattr(settings, 'RUNNING_TESTS', False):
    allowed_origins = [
        *extra_origins,
        *(
            f'{scheme}://{host}'
            for host in getattr(settings, 'ALLOWED_HOSTS', [])
            if host and host != '*'
            for scheme in ('http', 'https')
        ),
    ]
    websocket_app = OriginValidator(ws_router, allowed_origins)
else:
    websocket_app = AllowedHostsOriginValidator(ws_router)

application = ProtocolTypeRouter(
    {
        'http': django_asgi_app,
        'websocket': websocket_app,
    }
)
