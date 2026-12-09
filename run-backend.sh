#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/backend"

echo "========================================================"
echo "Starting Django Backend at http://127.0.0.1:8000/ ..."
echo "========================================================"

PYTHON="$SCRIPT_DIR/backend/.venv/bin/python"

if [[ ! -x "$PYTHON" ]]; then
    echo "Error: backend virtual environment not found at:"
    echo "  $PYTHON"
    echo "Create it or update the PYTHON path in this script."
    exit 1
fi

if ! "$PYTHON" manage.py migrate --noinput; then
    echo "Backend migrations failed. The server was not started."
    exit 1
fi

exec "$PYTHON" manage.py runserver 127.0.0.1:8000
