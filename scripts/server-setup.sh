#!/usr/bin/env bash
# One-time setup of a fresh Oracle Cloud Ubuntu VM for Finsight.
# Run as the default "ubuntu" user (it has sudo). Safe to re-run.
#
#   bash scripts/server-setup.sh
#
# Does: system update, opens 80/443 in the VM firewall (Oracle images block
# them by default), SSH hardening, fail2ban, automatic security updates,
# Docker, and a 4 GB swap file.
set -euo pipefail

if [ "$(id -u)" -eq 0 ]; then
  echo "Run as the normal user (ubuntu), not root." >&2
  exit 1
fi

echo "==> Updating the system"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y \
  ca-certificates curl git iptables-persistent fail2ban unattended-upgrades

echo "==> Opening ports 80/443 in iptables (Oracle's image rejects them by default)"
open_port() {  # $1 = proto, $2 = port
  if ! sudo iptables -C INPUT -p "$1" --dport "$2" -m state --state NEW -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT -p "$1" --dport "$2" -m state --state NEW -j ACCEPT
  fi
}
open_port tcp 80
open_port tcp 443
open_port udp 443   # HTTP/3
sudo netfilter-persistent save

echo "==> Hardening SSH (key-only login, no root login)"
sudo tee /etc/ssh/sshd_config.d/99-finsight.conf >/dev/null <<'EOF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
EOF
sudo systemctl restart ssh || sudo systemctl restart sshd

echo "==> Enabling fail2ban and automatic security updates"
sudo systemctl enable --now fail2ban
sudo dpkg-reconfigure -f noninteractive unattended-upgrades

echo "==> Installing Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

echo "==> Creating a 4 GB swap file"
if ! swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

echo
echo "Done. Log out and SSH back in so the docker group applies, then continue"
echo "with step 4 of docs/DEPLOYMENT.md."
