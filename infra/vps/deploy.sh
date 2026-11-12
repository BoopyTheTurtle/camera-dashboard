#!/usr/bin/env bash
# shellcheck disable=SC2029  # remote commands embed local values (path, commit) on purpose
# Copies a committed version of this repository to the server and starts the stack.
#
# Run it on your PC, from anywhere inside the repository (Git Bash on Windows):
#
#   infra/vps/deploy.sh camdash@SERVER_IP          deploy the current commit (HEAD)
#   infra/vps/deploy.sh camdash@SERVER_IP v0.1.0   deploy a tag, branch, or commit
#
# It sends exactly what git has committed: uncommitted changes and ignored files, such as
# any local .env, never leave your PC. The server needs no access to GitHub.
set -euo pipefail

target="${1:-}"
ref="${2:-HEAD}"
REMOTE_DIR="/opt/camdash"

if [ -z "$target" ]; then
  echo "Usage: deploy.sh <user@server> [git-ref]" >&2
  exit 2
fi

cd "$(git rev-parse --show-toplevel)"
sha="$(git rev-parse --verify --short "${ref}^{commit}")"

if [ "$ref" = "HEAD" ] && [ -n "$(git status --porcelain)" ]; then
  echo "Note: uncommitted changes exist and are NOT deployed. Deploying commit $sha."
fi

echo "==> Copying commit $sha to $target:$REMOTE_DIR/app"
# Unpack beside the live copy, then swap, so a broken transfer never leaves half an app.
git archive --format=tar "$sha" | ssh "$target" "
  set -eu
  rm -rf '$REMOTE_DIR/app.new'
  mkdir -p '$REMOTE_DIR/app.new'
  tar -x -C '$REMOTE_DIR/app.new'
  echo '$sha' > '$REMOTE_DIR/app.new/DEPLOYED_COMMIT'
  chmod +x '$REMOTE_DIR'/app.new/infra/vps/*.sh
  rm -rf '$REMOTE_DIR/app.old'
  if [ -d '$REMOTE_DIR/app' ]; then mv '$REMOTE_DIR/app' '$REMOTE_DIR/app.old'; fi
  mv '$REMOTE_DIR/app.new' '$REMOTE_DIR/app'
"

if ! ssh "$target" "test -f '$REMOTE_DIR/.env'"; then
  cat <<EOF

The project is on the server, but its settings file does not exist yet.
Create it once, with your domain, then run this deploy again:

  ssh $target $REMOTE_DIR/app/infra/vps/init-env.sh <your-domain>

EOF
  exit 0
fi

echo "==> Building and starting the stack (the first build takes several minutes)"
ssh "$target" "$REMOTE_DIR/app/infra/vps/stack.sh up && $REMOTE_DIR/app/infra/vps/stack.sh ps"

echo
echo "Deployed commit $sha. Check it from your PC:"
echo "  python infra/compose/smoke_test.py --public <your-domain>"
