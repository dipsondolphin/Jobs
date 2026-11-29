#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p infra/caddy/certs
openssl req -x509 -newkey rsa:2048 -nodes -days 365 \
  -keyout infra/caddy/certs/key.pem -out infra/caddy/certs/cert.pem \
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:192.168.100.81"
chmod 600 infra/caddy/certs/key.pem
