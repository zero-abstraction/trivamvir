#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR/frontend"

echo "========================================================"
echo "Starting Vite Frontend at http://localhost:5173/ ..."
echo "========================================================"

if ! command -v npm >/dev/null 2>&1; then
    echo "Error: npm was not found. Install Node.js and npm, then try again."
    exit 1
fi

exec npm run dev
