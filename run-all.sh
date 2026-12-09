
#!/usr/bin/env bash
set -Eeuo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

printf '\033]0;Trivamvir App Launcher\007'

echo "========================================================"
echo "Launching Trivamvir Backend and Frontend"
echo "Backend:  http://127.0.0.1:8000/"
echo "Frontend: http://localhost:5173/"
echo "========================================================"

BACKEND_PID=""
FRONTEND_PID=""

cleanup() {
    echo
    echo "Stopping Trivamvir servers..."

    for pid in "$BACKEND_PID" "$FRONTEND_PID"; do
        if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null || true
        fi
    done

    wait 2>/dev/null || true
    echo "Servers stopped."
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

./run-backend.sh &
BACKEND_PID=$!

sleep 2

if ! kill -0 "$BACKEND_PID" 2>/dev/null; then
    echo "Backend failed to start."
    exit 1
fi

./run-frontend.sh &
FRONTEND_PID=$!

sleep 2

if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    echo "Frontend failed to start."
    exit 1
fi

echo "Both startup processes are alive!"
echo "Press Ctrl+C to stop."

wait

