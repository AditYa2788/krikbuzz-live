#!/usr/bin/env bash
# Runs on the server from cron. Docker restarts processes that crash.
# This covers the ones that are still running but no longer answer.
set -uo pipefail
healthy() { curl -fsS -m 10 "https://$SITE_ADDRESS/api/health" >/dev/null; }

for _ in 1 2 3; do
  healthy && exit 0
  sleep 10
done
echo "$(date -Is) health check failed three times, restarting"
cd "$(dirname "$0")/.."
export SITE_ADDRESS
docker compose --env-file ~/krikbuzz.env up -d
docker compose --env-file ~/krikbuzz.env restart api1 api2 simulator caddy
