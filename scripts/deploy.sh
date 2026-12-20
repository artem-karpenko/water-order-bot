#!/usr/bin/env bash
# Deploy to the Hetzner VPS: copy sources with scp, then build and restart there.
# Usage: DEPLOY_HOST=user@your-vps ./scripts/deploy.sh   (or: npm run deploy)
# The server-side .env in DEPLOY_DIR is never touched.
set -euo pipefail

: "${DEPLOY_HOST:?Set DEPLOY_HOST, e.g. DEPLOY_HOST=root@203.0.113.10}"
DEPLOY_DIR="${DEPLOY_DIR:-/opt/water-order-bot}"

cd "$(dirname "$0")/.."

echo "Copying files to $DEPLOY_HOST:$DEPLOY_DIR ..."
ssh "$DEPLOY_HOST" "mkdir -p '$DEPLOY_DIR' && rm -rf '$DEPLOY_DIR/src'"
scp -r Dockerfile .dockerignore docker-compose.yml package.json package-lock.json tsconfig.json src \
  "$DEPLOY_HOST:$DEPLOY_DIR/"

echo "Building and restarting ..."
ssh "$DEPLOY_HOST" "cd '$DEPLOY_DIR' && test -f .env || { echo 'Missing $DEPLOY_DIR/.env on the server'; exit 1; }; docker compose up -d --build && docker compose ps"
