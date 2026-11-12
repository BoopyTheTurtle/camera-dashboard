#!/usr/bin/env bash
# Creates /opt/camdash/.env on the server, with freshly generated secrets.
#
# Run it once, on the server, as the camdash user, after the first deploy has copied the
# project over:
#
#   ssh camdash@SERVER_IP /opt/camdash/app/infra/vps/init-env.sh cam.example.com
#
# It refuses to overwrite an existing file, because new secrets would lock out every
# device that holds the old ones.
set -euo pipefail

ENV_FILE="${CAMDASH_ENV_FILE:-/opt/camdash/.env}"
domain="${1:-}"

if [ -z "$domain" ]; then
  echo "Usage: init-env.sh <domain>   (the stack serves app.<domain>, livekit.<domain>, turn.<domain>)" >&2
  exit 2
fi
if ! printf '%s' "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$'; then
  echo "ERROR: '$domain' does not look like a domain name (lowercase, e.g. cam.example.com)." >&2
  exit 2
fi
if [ -e "$ENV_FILE" ]; then
  echo "ERROR: $ENV_FILE already exists. Edit it by hand, or delete it first if you mean to start over." >&2
  exit 1
fi

random_hex() { openssl rand -hex "$1"; }

umask 077
cat > "$ENV_FILE" <<EOF
# Written by infra/vps/init-env.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ). Never commit or share this file.
CAMDASH_DOMAIN=$domain
CAMDASH_TLS=acme
CAMDASH_ENVIRONMENT=prod

LIVEKIT_API_KEY=camdash$(random_hex 4)
LIVEKIT_API_SECRET=$(random_hex 32)

# DEV-ONLY (removed in Phase 2): the one token that guards the stack. Phones and viewers
# need it to join. Set it to empty to switch the token endpoint off.
CAMDASH_DEV_ACCESS_TOKEN=$(random_hex 24)
EOF
chmod 600 "$ENV_FILE"

echo "Wrote $ENV_FILE (readable by $(id -un) only)."
echo "Show the access token when you need it for a phone or a viewer:"
echo "  grep CAMDASH_DEV_ACCESS_TOKEN $ENV_FILE"
