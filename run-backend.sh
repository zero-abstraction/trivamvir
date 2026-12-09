#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/backend"

echo "========================================================"
echo "Starting Django Backend at http://127.0.0.1:8000/ ..."
echo "========================================================"

PYTHON="$SCRIPT_DIR/.venv/bin/python"
if [[ ! -x "$PYTHON" ]]; then
    PYTHON="$SCRIPT_DIR/backend/.venv/bin/python"
fi

if [[ ! -x "$PYTHON" ]]; then
    echo "Error: backend virtual environment not found at:"
    echo "  $PYTHON"
    echo "Create it or update the PYTHON path in this script."
    exit 1
fi

export DJANGO_DEBUG="${DJANGO_DEBUG:-True}"
export DJANGO_ALLOW_HTTP="${DJANGO_ALLOW_HTTP:-1}"

if ! "$PYTHON" manage.py migrate --noinput; then
    echo "Backend migrations failed. The server was not started."
    exit 1
fi

exec "$PYTHON" -m uvicorn config.asgi:application --host 127.0.0.1 --port 8000
