from urllib.parse import parse_qs

from channels.auth import AuthMiddlewareStack
from channels.db import database_sync_to_async
from django.contrib.auth.models import AnonymousUser
from rest_framework.authtoken.models import Token


@database_sync_to_async
def _get_user_from_token(token_key):
    if not token_key:
        return AnonymousUser()
    token = Token.objects.select_related('user').filter(key=token_key).first()
    if token and token.user.is_active:
        return token.user
    return AnonymousUser()


def _extract_token_key(scope):
    query_string = scope.get('query_string', b'').decode('utf-8', errors='ignore')
    query_params = parse_qs(query_string)
    token_values = query_params.get('token')
    if token_values:
        return token_values[0].strip()

    for header_name, header_value in scope.get('headers', []):
        if header_name.lower() == b'authorization':
            value = header_value.decode('utf-8', errors='ignore').strip()
            if value.lower().startswith('token '):
                return value[6:].strip()
    return None


class TokenAuthMiddleware:
    """Authenticate WebSocket connections via DRF Token before falling back to session auth."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        token_key = _extract_token_key(scope)
        if token_key:
            scope['user'] = await _get_user_from_token(token_key)
        return await self.inner(scope, receive, send)


def TokenAuthMiddlewareStack(inner):
    """Wrap Channels AuthMiddlewareStack with DRF Token authentication."""
    return AuthMiddlewareStack(TokenAuthMiddleware(inner))
