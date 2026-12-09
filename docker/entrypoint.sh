#!/usr/bin/env sh
set -eu

if [ "${RUN_MIGRATIONS:-1}" = "1" ]; then
  echo "Running database migrations..."
  python manage.py migrate --noinput
fi

echo "Starting Daphne ASGI server on 0.0.0.0:${PORT:-8000}..."
exec daphne \
  -b 0.0.0.0 \
  -p "${PORT:-8000}" \
  --proxy-headers \
  config.asgi:application
