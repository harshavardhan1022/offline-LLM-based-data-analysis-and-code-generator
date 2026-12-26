#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [[ ! -f "frontend/dist/index.html" ]]; then
  echo "Building frontend..."
  (cd frontend && npm install --no-audit --no-fund && npm run build)
fi

APP_HOST="${APP_HOST:-127.0.0.1}"
APP_PORT="${APP_PORT:-8000}"

echo "Starting Local Data Analyst at http://${APP_HOST}:${APP_PORT}"
exec python -m uvicorn backend.main:app --host "$APP_HOST" --port "$APP_PORT"
