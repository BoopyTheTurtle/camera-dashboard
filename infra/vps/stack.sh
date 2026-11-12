#!/usr/bin/env bash
# Runs docker compose for the deployed stack, on the server.
#
#   ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh up      build and start
#   ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh down    stop (certificates are kept)
#   ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh ps      show service state
#   ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/stack.sh logs    follow the logs
#
# Any other arguments go straight to docker compose.
set -euo pipefail

APP_DIR="${CAMDASH_APP_DIR:-/opt/camdash/app}"
ENV_FILE="${CAMDASH_ENV_FILE:-/opt/camdash/.env}"

if [ ! -f "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE is missing. Run infra/vps/init-env.sh <domain> first." >&2
  exit 1
fi

compose() {
  docker compose --env-file "$ENV_FILE" -f "$APP_DIR/infra/compose/compose.yaml" "$@"
}

case "${1:-}" in
  up) compose up -d --build --wait ;;
  down) compose down ;;
  ps) compose ps ;;
  logs) shift; compose logs --tail=100 -f "$@" ;;
  "") echo "Usage: stack.sh up|down|ps|logs|<docker compose arguments>" >&2; exit 2 ;;
  *) compose "$@" ;;
esac
