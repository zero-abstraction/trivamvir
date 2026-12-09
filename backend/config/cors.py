from django.conf import settings
from django.http import HttpResponse


class DevCorsMiddleware:
    """Apply CORS headers for local dev origins and configured production origins."""

    def __init__(self, get_response):
        self.get_response = get_response

    def is_allowed(self, origin):
        if not origin:
            return False
        if origin in getattr(settings, 'CORS_ALLOWED_ORIGINS', []):
            return True
        if settings.DEBUG:
            return (
                origin.startswith('http://localhost:')
                or origin.startswith('http://127.0.0.1:')
                or origin == 'http://localhost'
                or origin == 'http://127.0.0.1'
            )
        return False

    def __call__(self, request):
        origin = request.headers.get('Origin') or request.META.get('HTTP_ORIGIN')

        if request.method == 'OPTIONS' and self.is_allowed(origin):
            response = HttpResponse(status=200)
            response['Access-Control-Allow-Origin'] = origin
            response['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-Requested-With, Accept'
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
            response['Access-Control-Max-Age'] = '86400'
            return response

        response = self.get_response(request)

        if self.is_allowed(origin):
            response['Access-Control-Allow-Origin'] = origin
            response['Access-Control-Allow-Headers'] = 'Authorization, Content-Type, X-Requested-With, Accept'
            response['Access-Control-Allow-Methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'
            response['Vary'] = 'Origin'

        return response


CorsMiddleware = DevCorsMiddleware
