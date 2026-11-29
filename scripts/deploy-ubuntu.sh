#!/usr/bin/env bash
# Dexxa Jobs OS — Ubuntu 24.04 installer (idempotent).
# Usage: bash scripts/deploy-ubuntu.sh [install-dir]
set -euo pipefail

APP_DIR="${1:-/opt/dexxa-jobs-os}"
REPO="https://github.com/dipsondolphin/Jobs.git"
cd "$(dirname "$0")/.." 2>/dev/null || true

echo "==> checking prerequisites"
if ! command -v docker >/dev/null 2>&1; then
  echo "Docker not found. Installing (requires sudo)…"
  sudo apt-get update -y
  sudo apt-get install -y ca-certificates curl git
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
  echo "Docker installed. Re-run this script (or log out/in) so group membership applies."
  exit 0
fi
docker compose version >/dev/null || { echo "docker compose plugin missing"; exit 1; }

if [ ! -d "$APP_DIR/.git" ]; then
  echo "==> cloning into $APP_DIR"
  sudo mkdir -p "$APP_DIR"
  sudo chown "$USER":"$USER" "$APP_DIR"
  git clone "$REPO" "$APP_DIR"
else
  echo "==> updating $APP_DIR"
  git -C "$APP_DIR" pull --ff-only
fi
cd "$APP_DIR"

if [ ! -f .env ]; then
  echo "==> generating .env with fresh secrets"
  POSTGRES_PASSWORD="$(openssl rand -base64 24 | tr -d '/+=' | head -c 32)"
  SIGNING_SECRET="$(openssl rand -hex 48)"
  ENCRYPTION_KEY="$(openssl rand -hex 32)"
  PRIVATE_PEM="$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null | base64 -w0)"
  PUBLIC_PEM="$(printf '%s' "$PRIVATE_PEM" | base64 -d | openssl pkey -pubout 2>/dev/null | base64 -w0)"
  {
    echo "NODE_ENV=production"
    echo "HOST=0.0.0.0"
    echo "POSTGRES_PASSWORD=$POSTGRES_PASSWORD"
    echo "EVENT_SIGNING_SECRET=$SIGNING_SECRET"
    echo "ENCRYPTION_KEY=$ENCRYPTION_KEY"
    echo "JWT_ISSUER=https://jobs.dexxabyte.com"
    echo "JWT_PRIVATE_KEY=$PRIVATE_PEM"
    echo "JWT_PUBLIC_KEY=$PUBLIC_PEM"
    echo "CORS_ORIGINS=https://jobs.dexxabyte.com"
    echo "TRUST_FORWARDED_HEADERS=false"
  } > .env
  chmod 600 .env
fi

echo "==> building images (first run can take several minutes)"
docker compose build

echo "==> starting services"
docker compose up -d

echo "==> waiting for the gateway"
for i in $(seq 1 90); do
  if curl -fsS http://127.0.0.1:4000/api/v1/status | grep -q '"status":"operational"'; then
    echo "==> platform operational"
    docker compose ps
    echo "Web:      http://<server>:3000"
    echo "API:      http://<server>:4000/api/v1/"
    echo "Status:   http://<server>:4000/api/v1/status"
    exit 0
  fi
  sleep 2
done

echo "Gateway did not become healthy. Recent logs:"
docker compose logs --tail=120 gateway
exit 1
