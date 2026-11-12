#!/usr/bin/env bash
# Prepares a fresh Ubuntu 24.04 server to run the camera-dashboard stack.
#
# Run it once as root, from your PC, without copying it first:
#
#   ssh root@SERVER_IP 'bash -s' < infra/vps/bootstrap.sh
#
# After you have confirmed that `ssh camdash@SERVER_IP` works, close root's SSH access:
#
#   ssh camdash@SERVER_IP 'sudo bash -s -- --disable-root-ssh' < infra/vps/bootstrap.sh
#
# The script is safe to run again. It never touches the stack's data or its .env file.
set -euo pipefail

# Everything lives in main(), called on the last line. When the script arrives on stdin
# (the 'bash -s' form above), bash must read the whole function before running any of it,
# so a command that reads stdin, such as apt-get, cannot swallow the rest of the script.
main() {

DEPLOY_USER="camdash"
APP_DIR="/opt/camdash"
SSHD_DROPIN="/etc/ssh/sshd_config.d/00-camdash-hardening.conf"

DISABLE_ROOT_SSH=false
for arg in "$@"; do
  case "$arg" in
    --disable-root-ssh) DISABLE_ROOT_SSH=true ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

log() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Run this script as root (or through sudo)."
# shellcheck source=/dev/null
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || die "This script supports Ubuntu only; found '${ID:-unknown}'."

export DEBIAN_FRONTEND=noninteractive

# --- Guard against locking yourself out -------------------------------------------------

deploy_keys="/home/$DEPLOY_USER/.ssh/authorized_keys"
if $DISABLE_ROOT_SSH; then
  [ -s "$deploy_keys" ] || die "$deploy_keys is missing or empty. Run the script without options first."
else
  if [ ! -s /root/.ssh/authorized_keys ] && [ ! -s "$deploy_keys" ]; then
    die "No SSH public key found for root. Create the server with your SSH key, or password logins would be your only way in and this script disables them."
  fi
fi

# --- Packages and security updates -------------------------------------------------------

log "Updating packages"
apt-get update -q
apt-get upgrade -y -q
apt-get install -y -q ca-certificates curl openssh-server sudo ufw unattended-upgrades

log "Enabling automatic security updates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
# No automatic reboot: a reboot in the middle of a session would cut every stream.
# Reboot by hand when /var/run/reboot-required appears.

# --- Docker ------------------------------------------------------------------------------

if ! command -v docker >/dev/null 2>&1; then
  log "Installing Docker from Docker's own repository"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
else
  log "Docker is already installed"
fi

log "Capping container log size"
install -m 0755 -d /etc/docker
if [ ! -f /etc/docker/daemon.json ]; then
  cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
EOF
  systemctl restart docker
fi
systemctl enable --now docker

# --- Deploy user -------------------------------------------------------------------------

if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  log "Creating user '$DEPLOY_USER'"
  adduser --disabled-password --gecos "" "$DEPLOY_USER"
fi
# Membership of the docker group is equivalent to root, so passwordless sudo adds no risk.
usermod -aG docker "$DEPLOY_USER"
echo "$DEPLOY_USER ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-camdash
chmod 0440 /etc/sudoers.d/90-camdash
visudo -cf /etc/sudoers.d/90-camdash >/dev/null

if [ ! -s "$deploy_keys" ]; then
  log "Giving '$DEPLOY_USER' the SSH keys root has"
  install -d -m 0700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "/home/$DEPLOY_USER/.ssh"
  install -m 0600 -o "$DEPLOY_USER" -g "$DEPLOY_USER" /root/.ssh/authorized_keys "$deploy_keys"
fi

install -d -m 0750 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR"

# --- SSH ---------------------------------------------------------------------------------

if $DISABLE_ROOT_SSH; then
  root_login="no"
  root_login_reported="no"
  allow_users="$DEPLOY_USER"
else
  root_login="prohibit-password"
  # sshd reports this setting under its older name.
  root_login_reported="without-password"
  allow_users="$DEPLOY_USER root"
fi

log "Hardening SSH (keys only; root login: $root_login)"
# The file name starts with 00 because sshd keeps the first value it reads for each option.
cat > "$SSHD_DROPIN" <<EOF
# Written by infra/vps/bootstrap.sh. Edit the script, not this file.
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitRootLogin $root_login
AllowUsers $allow_users
X11Forwarding no
EOF
chmod 0644 "$SSHD_DROPIN"
install -d -m 0755 /run/sshd
sshd -t || die "The new SSH configuration is invalid; SSH was left as it was."

effective="$(sshd -T)"
echo "$effective" | grep -qx "passwordauthentication no" || die "Password logins are still enabled; another sshd config file overrides this one."
echo "$effective" | grep -qx "permitrootlogin $root_login_reported" || die "PermitRootLogin did not take effect."
echo "$effective" | grep -qx "allowusers $DEPLOY_USER" || die "AllowUsers did not take effect."
if $DISABLE_ROOT_SSH && echo "$effective" | grep -qx "allowusers root"; then
  die "root is still allowed to log in over SSH."
fi
# Open sessions survive this; only new connections use the new settings.
systemctl try-reload-or-restart ssh

# --- Firewall ----------------------------------------------------------------------------

log "Configuring the firewall"
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw limit 22/tcp comment "SSH, rate-limited" >/dev/null
ufw allow 80/tcp comment "certificate challenge, redirect to HTTPS" >/dev/null
ufw allow 443/tcp comment "HTTPS, signalling, TURN over TLS" >/dev/null
ufw allow 7882/udp comment "WebRTC media" >/dev/null
ufw allow 7881/tcp comment "WebRTC over TCP (fallback)" >/dev/null
ufw allow 3478/udp comment "TURN over UDP (fallback)" >/dev/null
ufw --force enable >/dev/null
# Docker publishes container ports past ufw. The stack publishes exactly the ports listed
# above, so the two agree; ufw guards everything else on the host.

# --- Network buffers ---------------------------------------------------------------------

log "Raising UDP buffer limits for LiveKit"
cat > /etc/sysctl.d/60-camdash-livekit.conf <<'EOF'
# LiveKit asks for larger UDP buffers than the defaults when it carries many streams.
net.core.rmem_max = 5000000
net.core.wmem_max = 5000000
EOF
sysctl --system >/dev/null

# --- Summary -----------------------------------------------------------------------------

log "Done"
ufw status verbose | sed 's/^/    /'
echo
echo "    Docker:      $(docker --version)"
echo "    Compose:     $(docker compose version --short)"
echo "    Deploy user: $DEPLOY_USER (app directory: $APP_DIR)"
echo "    Root SSH:    $root_login"
if [ -f /var/run/reboot-required ]; then
  echo "    A reboot is required to finish the updates: run 'sudo reboot'."
fi
if ! $DISABLE_ROOT_SSH; then
  echo
  echo "Next: confirm that 'ssh $DEPLOY_USER@<server>' works, then run this script again"
  echo "with --disable-root-ssh (see the top of the file)."
fi

}

main "$@" </dev/null
