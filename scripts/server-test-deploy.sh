#!/usr/bin/env bash
set -euo pipefail
HOST_IP="${HOST_IP:-192.168.100.81}"
APP="$HOME/dexxa-jobs-os"

echo "== target $APP on $HOST_IP"
if [ -d "$APP/.git" ]; then
  cd "$APP"
  git fetch --all -q
  git reset --hard origin/main -q
else
  git clone -q https://github.com/dipsondolphin/Jobs.git "$APP"
  cd "$APP"
fi
echo "HEAD: $(git log --oneline -1)"

if [ ! -f .env ]; then
  echo "== generating production environment"
  POSTGRES_PASSWORD="$(openssl rand -hex 16)"
  SIGNING="$(openssl rand -hex 48)"
  ENC="$(openssl rand -hex 32)"
  PRIV="$(openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 2>/dev/null | base64 -w0)"
  PUB="$(printf '%s' "$PRIV" | base64 -d | openssl pkey -pubout 2>/dev/null | base64 -w0)"
  {
    echo "NODE_ENV=production"
    echo "HOST=0.0.0.0"
    echo "POSTGRES_PASSWORD=$POSTGRES_PASSWORD"
    echo "EVENT_SIGNING_SECRET=$SIGNING"
    echo "ENCRYPTION_KEY=$ENC"
    echo "JWT_ISSUER=http://$HOST_IP:4000"
    echo "JWT_PRIVATE_KEY=$PRIV"
    echo "JWT_PUBLIC_KEY=$PUB"
    echo "CORS_ORIGINS=http://$HOST_IP:3000,http://localhost:3000"
    echo "PUBLIC_API_URL=http://$HOST_IP:4000"
    echo "TRUST_FORWARDED_HEADERS=false"
  } > .env
  chmod 600 .env
fi

echo "== disk before build: $(df -h / | tail -1 | awk '{print $3" used, "$4" free"}')"
rm -f build.log build.pid
nohup docker compose build > build.log 2>&1 &
echo $! > build.pid
echo "BUILD_STARTED pid=$(cat build.pid)"
