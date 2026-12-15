"""
Django settings for config project.

Production-ready configuration driven by environment variables.
"""

import os
import sys
from pathlib import Path
from urllib.parse import parse_qs, quote_plus, unquote, urlparse

from django.core.exceptions import ImproperlyConfigured

# Build paths inside the project like this: BASE_DIR / 'subdir'.
BASE_DIR = Path(__file__).resolve().parent.parent


RUNNING_TESTS = len(sys.argv) > 1 and sys.argv[1] == 'test'
RUNNING_COLLECTSTATIC = len(sys.argv) > 1 and sys.argv[1] == 'collectstatic'


def _load_dotenv_file(env_path: Path) -> None:
    if not env_path.is_file():
        return
    for raw_line in env_path.read_text(encoding='utf-8').splitlines():
        line = raw_line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        key, value = line.split('=', 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
            value = value[1:-1]
        if key:
            os.environ.setdefault(key, value)


if not RUNNING_TESTS:
    _load_dotenv_file(BASE_DIR.parent / '.env')
    _load_dotenv_file(BASE_DIR / '.env')

# SECURITY WARNING: don't run with debug turned on in production!
DEBUG = os.environ.get(
    'DJANGO_DEBUG',
    os.environ.get('DEBUG', 'False'),
).strip().lower() in ('1', 'true', 'yes')

# SECURITY WARNING: keep the secret key used in production secret!
_env_secret_key = (
    os.environ.get('DJANGO_SECRET_KEY')
    or os.environ.get('SECRET_KEY')
    or ''
).strip()

if _env_secret_key:
    SECRET_KEY = _env_secret_key
elif DEBUG or RUNNING_TESTS or RUNNING_COLLECTSTATIC:
    SECRET_KEY = 'django-insecure-local-dev-only-change-in-production'
else:
    raise ImproperlyConfigured(
        'DJANGO_SECRET_KEY environment variable must be set when DEBUG is False.'
    )


def _csv_env(name, default=''):
    raw = os.environ.get(name, default)
    return [item.strip() for item in raw.split(',') if item.strip()]


ALLOWED_HOSTS = _csv_env(
    'DJANGO_ALLOWED_HOSTS',
    os.environ.get(
        'ALLOWED_HOSTS',
        'localhost,127.0.0.1,trivamvir.tech,www.trivamvir.tech,trivamvir.ddns.net',
    ),
)

CORS_ALLOWED_ORIGINS = _csv_env(
    'CORS_ALLOWED_ORIGINS',
    ''
    if RUNNING_TESTS
    else 'https://trivamvir.tech,https://www.trivamvir.tech,https://trivamvir.ddns.net,http://trivamvir.tech,http://www.trivamvir.tech,http://trivamvir.ddns.net',
)
CSRF_TRUSTED_ORIGINS = _csv_env(
    'CSRF_TRUSTED_ORIGINS',
    'https://trivamvir.tech,https://www.trivamvir.tech,https://trivamvir.ddns.net,http://trivamvir.tech,http://www.trivamvir.tech,http://trivamvir.ddns.net',
)

FRONTEND_DIST_DIR = BASE_DIR / 'frontend_dist'


# Application definition

INSTALLED_APPS = [
    'config.apps.SuperuserAdminConfig',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    # Third-party apps
    'channels',
    'rest_framework',
    'rest_framework.authtoken',
    # Our apps
    'users',
    'games',
    'venues',
    'sports',
    'profiles',
    'participation',
    'verification',
    'ratings',
    'notifications',
    'safety',
    'organizers',
    'subscriptions',
    'bookings',
    'chat',
    'support',
    'repo',
]

MIDDLEWARE = [
    'config.cors.DevCorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATE_DIRS = [BASE_DIR / 'templates']
if FRONTEND_DIST_DIR.is_dir():
    TEMPLATE_DIRS.append(FRONTEND_DIST_DIR)

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': TEMPLATE_DIRS,
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.asgi.application'


def _build_redis_url():
    explicit_url = os.environ.get('REDIS_URL', '').strip()
    if explicit_url:
        return explicit_url
    redis_host = os.environ.get('REDIS_HOST', '').strip()
    if redis_host:
        use_ssl = os.environ.get('REDIS_SSL', '').strip().lower() in ('1', 'true', 'yes')
        scheme = 'rediss' if use_ssl else 'redis'
        default_port = '6380' if use_ssl else '6379'
        port = os.environ.get('REDIS_PORT', default_port).strip() or default_port
        password = os.environ.get('REDIS_PASSWORD', '').strip()
        db = os.environ.get('REDIS_DB', '0').strip() or '0'
        auth_part = f':{quote_plus(password)}@' if password else ''
        return f'{scheme}://{auth_part}{redis_host}:{port}/{db}'
    return 'redis://127.0.0.1:6379/0'


REDIS_URL = _build_redis_url()
_has_explicit_redis = bool(
    os.environ.get('REDIS_URL', '').strip()
    or os.environ.get('REDIS_HOST', '').strip()
)
_use_memory_channels = (
    (RUNNING_TESTS and not _has_explicit_redis and os.environ.get('USE_REDIS_IN_TESTS') != '1')
    or (DEBUG and os.environ.get('USE_IN_MEMORY_CHANNELS', '').lower() in ('1', 'true', 'yes'))
)

if _use_memory_channels:
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels.layers.InMemoryChannelLayer',
        },
    }
else:
    CHANNEL_LAYERS = {
        'default': {
            'BACKEND': 'channels_redis.core.RedisChannelLayer',
            'CONFIG': {
                'hosts': [REDIS_URL],
            },
        },
    }

_use_memory_cache = (
    (RUNNING_TESTS and not _has_explicit_redis and os.environ.get('USE_REDIS_IN_TESTS') != '1')
    or os.environ.get('USE_IN_MEMORY_CACHE', '').lower() in ('1', 'true', 'yes')
)

if _use_memory_cache:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        },
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.redis.RedisCache',
            'LOCATION': REDIS_URL,
        },
    }


# Database
# https://docs.djangoproject.com/en/6.1/ref/settings/#databases

DATABASE_URL = os.environ.get('DATABASE_URL', '').strip()
USE_POSTGRES = bool(
    DATABASE_URL
    or os.environ.get('DB_HOST')
    or os.environ.get('DB_NAME')
    or os.environ.get('USE_POSTGRES') == '1'
)

CONN_MAX_AGE = int(os.environ.get('DB_CONN_MAX_AGE', '60'))

if DATABASE_URL:
    parsed_db = urlparse(DATABASE_URL)
    db_host = parsed_db.hostname or 'localhost'
    query_params = parse_qs(parsed_db.query)
    sslmode = (
        query_params.get('sslmode', [None])[0]
        or os.environ.get('DB_SSLMODE', '').strip()
    )
    if not sslmode and db_host.endswith('.postgres.database.azure.com'):
        sslmode = 'require'
    db_options = {'sslmode': sslmode} if sslmode else {}
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': unquote(parsed_db.path.lstrip('/')),
            'USER': unquote(parsed_db.username or ''),
            'PASSWORD': unquote(parsed_db.password or ''),
            'HOST': db_host,
            'PORT': str(parsed_db.port or 5432),
            'CONN_MAX_AGE': CONN_MAX_AGE,
            'CONN_HEALTH_CHECKS': True,
            'OPTIONS': db_options,
        }
    }
elif USE_POSTGRES:
    db_host = os.environ.get('DB_HOST', 'localhost')
    sslmode = os.environ.get('DB_SSLMODE', '').strip()
    if not sslmode and db_host.endswith('.postgres.database.azure.com'):
        sslmode = 'require'
    db_options = {'sslmode': sslmode} if sslmode else {}
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.postgresql',
            'NAME': os.environ.get('DB_NAME', 'trivamvir'),
            'USER': os.environ.get('DB_USER', 'postgres'),
            'PASSWORD': os.environ.get('DB_PASSWORD', 'postgres'),
            'HOST': db_host,
            'PORT': os.environ.get('DB_PORT', '5432'),
            'CONN_MAX_AGE': CONN_MAX_AGE,
            'CONN_HEALTH_CHECKS': True,
            'OPTIONS': db_options,
        }
    }
else:
    DATABASES = {
        'default': {
            'ENGINE': 'django.db.backends.sqlite3',
            'NAME': BASE_DIR / 'db.sqlite3',
        }
    }


# Password validation
# https://docs.djangoproject.com/en/6.1/ref/settings/#auth-password-validators

AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]


# Internationalization
# https://docs.djangoproject.com/en/6.1/topics/i18n/

LANGUAGE_CODE = 'en-us'

TIME_ZONE = 'UTC'

USE_I18N = True

USE_TZ = True


# Static files (CSS, JavaScript, Images)
# https://docs.djangoproject.com/en/6.1/howto/static-files/

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATIC_ROOT.mkdir(parents=True, exist_ok=True)
STATICFILES_DIRS = [BASE_DIR / 'static']

if FRONTEND_DIST_DIR.is_dir():
    WHITENOISE_ROOT = FRONTEND_DIST_DIR

STORAGES = {
    'default': {
        'BACKEND': 'django.core.files.storage.FileSystemStorage',
    },
    'staticfiles': {
        'BACKEND': 'whitenoise.storage.CompressedStaticFilesStorage',
    },
}


# Email (auto-enables SMTP when EMAIL_HOST is provided)
EMAIL_HOST = os.environ.get('EMAIL_HOST', '').strip()
EMAIL_PORT = int(os.environ.get('EMAIL_PORT', '587'))
EMAIL_HOST_USER = os.environ.get('EMAIL_HOST_USER', '').strip()
EMAIL_HOST_PASSWORD = os.environ.get('EMAIL_HOST_PASSWORD', '')
EMAIL_USE_SSL = os.environ.get('EMAIL_USE_SSL', '').strip().lower() in ('1', 'true', 'yes')
EMAIL_USE_TLS = (
    False
    if EMAIL_USE_SSL
    else os.environ.get('EMAIL_USE_TLS', 'True').strip().lower() in ('1', 'true', 'yes')
)
EMAIL_TIMEOUT = int(os.environ.get('EMAIL_TIMEOUT', '10'))
DEFAULT_FROM_EMAIL = os.environ.get('DEFAULT_FROM_EMAIL', 'Trivamvir <noreply@trivamvir.in>')
EMAIL_BACKEND = os.environ.get(
    'EMAIL_BACKEND',
    'django.core.mail.backends.smtp.EmailBackend'
    if EMAIL_HOST
    else 'django.core.mail.backends.console.EmailBackend',
)

# Azure Communication Services (Email Verification)
ACS_CONNECTION_STRING = os.environ.get('ACS_CONNECTION_STRING', '').strip()
ACS_SENDER_ADDRESS = (
    os.environ.get('ACS_SENDER_ADDRESS', '').strip()
    or 'DoNotReply@5d39300f-a060-4a49-b446-86add1842b63.azurecomm.net'
)
FRONTEND_APP_URL = os.environ.get('FRONTEND_APP_URL', '').strip().rstrip('/')
EMAIL_VERIFICATION_EXPIRY_MINUTES = int(
    os.environ.get('EMAIL_VERIFICATION_EXPIRY_MINUTES', '10')
)

# Self-hosted Git Repositories (`repo` app)
GIT_REPOS_ROOT = Path(os.environ.get('GIT_REPOS_ROOT', BASE_DIR / 'git_repos'))
GIT_HTTP_BACKEND = os.environ.get('GIT_HTTP_BACKEND', '/usr/lib/git-core/git-http-backend')
GIT_MAX_PUSH_BYTES = int(os.environ.get('GIT_MAX_PUSH_BYTES', str(100 * 1024 * 1024)))

# Razorpay (Plus subscription payments)
RAZORPAY_KEY_ID = os.environ.get('RAZORPAY_KEY_ID', '').strip()
RAZORPAY_KEY_SECRET = os.environ.get('RAZORPAY_KEY_SECRET', '').strip()
RAZORPAY_WEBHOOK_SECRET = os.environ.get('RAZORPAY_WEBHOOK_SECRET', '').strip()

AUTH_USER_MODEL = 'users.User'
AUTHENTICATION_BACKENDS = [
    'users.authentication.EmailOrPhoneBackend',
]

_renderers = ['rest_framework.renderers.JSONRenderer']
if DEBUG:
    _renderers.append('rest_framework.renderers.BrowsableAPIRenderer')

_default_auth_throttle = '10000/minute' if RUNNING_TESTS else '10/minute'
_default_anon_throttle = '10000/minute' if RUNNING_TESTS else '60/minute'
_default_user_throttle = '10000/minute' if RUNNING_TESTS else '300/minute'

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework.authentication.TokenAuthentication',
        'rest_framework.authentication.SessionAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_RENDERER_CLASSES': _renderers,
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
        'rest_framework.throttling.ScopedRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': os.environ.get('DRF_THROTTLE_ANON', _default_anon_throttle),
        'user': os.environ.get('DRF_THROTTLE_USER', _default_user_throttle),
        'auth': os.environ.get('DRF_THROTTLE_AUTH', _default_auth_throttle),
    },
}


# Production reverse-proxy and security hardening
SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
USE_X_FORWARDED_HOST = True
SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = 'DENY'
SECURE_REFERRER_POLICY = 'strict-origin-when-cross-origin'

ALLOW_HTTP = os.environ.get('DJANGO_ALLOW_HTTP', '').strip().lower() in ('1', 'true', 'yes')
if not DEBUG and not RUNNING_TESTS and not ALLOW_HTTP:
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_SSL_REDIRECT = os.environ.get(
        'DJANGO_SECURE_SSL_REDIRECT', 'False'
    ).strip().lower() in ('1', 'true', 'yes')
    SECURE_HSTS_SECONDS = int(os.environ.get('DJANGO_HSTS_SECONDS', '31536000'))
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True


LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'standard': {
            'format': '[%(asctime)s] %(levelname)s %(name)s: %(message)s',
        },
    },
    'handlers': {
        'console': {
            'class': 'logging.StreamHandler',
            'formatter': 'standard',
        },
    },
    'root': {
        'handlers': ['console'],
        'level': os.environ.get('DJANGO_LOG_LEVEL', 'INFO'),
    },
}
