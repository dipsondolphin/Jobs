#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
LINE="*/5 * * * * cd $(pwd) && /usr/bin/bash scripts/healthcheck.sh"
(crontab -l 2>/dev/null | grep -v 'scripts/healthcheck.sh' || true; echo "$LINE") | crontab -
echo "INSTALLED: $(crontab -l | grep healthcheck.sh | tail -1)"
