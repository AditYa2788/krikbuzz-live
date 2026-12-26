#!/usr/bin/env bash
# Deploys the latest pushed commit: pull, rebuild, then check the live link.
set -euo pipefail
HOST="${DEPLOY_HOST:-azureuser@172.128.40.5}"
KEY="${DEPLOY_KEY:-$HOME/.ssh/krikbuzz_azure}"
SITE="${SITE_ADDRESS:-krikbuzz.indiasouthcentral.cloudapp.azure.com}"

ssh -i "$KEY" -o ConnectTimeout=15 "$HOST" "SITE_ADDRESS=$SITE bash -s" <<'REMOTE'
set -euo pipefail
[ -d krikbuzz-live ] || git clone -q https://github.com/AditYa2788/krikbuzz-live.git
cd krikbuzz-live
git pull -q --ff-only
docker compose --env-file ~/krikbuzz.env build -q api1 caddy
# Stop here, with the old version still running, if the new build cannot start.
docker compose --env-file ~/krikbuzz.env run --rm --no-deps -T api1 node dist/smoke.js </dev/null
# One at a time, so one API copy is always answering and the match pauses only for a moment.
docker compose --env-file ~/krikbuzz.env up -d --quiet-pull postgres redis
for service in api1 api2 simulator; do
  docker compose --env-file ~/krikbuzz.env up -d --no-deps "$service"
  sleep 6
done
docker compose --env-file ~/krikbuzz.env up -d --remove-orphans --quiet-pull
docker image prune -f >/dev/null
# Check the site every 5 minutes, and start again anything that has stopped answering.
chmod +x scripts/watchdog.sh
echo "*/5 * * * * SITE_ADDRESS=$SITE_ADDRESS $PWD/scripts/watchdog.sh >> $HOME/watchdog.log 2>&1" | crontab -
docker compose --env-file ~/krikbuzz.env ps --format '{{.Service}} {{.Status}}'
REMOTE

for _ in $(seq 1 20); do
  if curl -fsS -m 5 "https://$SITE/api/health"; then echo; exit 0; fi
  sleep 3
done
echo "Health check failed" >&2
exit 1
