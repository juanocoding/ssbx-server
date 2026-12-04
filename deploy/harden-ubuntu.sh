#!/usr/bin/env bash
# SSB X: endurecimiento de la VM (Ubuntu 24.04 ARM en Oracle Cloud). Ejecutar como root UNA vez:
#   sudo TS_AUTHKEY=tskey-... bash harden-ubuntu.sh        (o sin TS_AUTHKEY y luego `tailscale up` a mano)
#
# Qué hace:
#   1. Actualiza el sistema y activa unattended-upgrades (parches de seguridad automáticos).
#   2. Instala Tailscale y deja SSH accesible SOLO por la interfaz tailscale0.
#   3. Cortafuegos (ufw): entrada denegada salvo 80/443 TCP públicos y 22 por Tailscale.
#   4. SSH: sin contraseñas, sin root.
#   5. Ajustes del kernel (sysctl) básicos.
# Para no dejarte fuera, NO cierra el SSH público hasta comprobar que Tailscale está conectado
# y que tu sesión actual entra por Tailscale (100.64.0.0/10). Si no, avisa y para ahí.
set -euo pipefail

[[ $EUID -eq 0 ]] || { echo "Ejecuta como root (sudo)." >&2; exit 1; }
. /etc/os-release
[[ "$ID" == "ubuntu" ]] || { echo "Solo para Ubuntu." >&2; exit 1; }

export DEBIAN_FRONTEND=noninteractive
echo "== 1/5 Actualizaciones =="
apt-get update -y
apt-get -o Dpkg::Options::=--force-confold upgrade -y
apt-get install -y unattended-upgrades apt-listchanges ufw curl ca-certificates gnupg
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
CONF
cat > /etc/apt/apt.conf.d/52ssbx-unattended <<'CONF'
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "05:30";
CONF
systemctl enable --now unattended-upgrades

echo "== 2/5 Tailscale =="
if ! command -v tailscale >/dev/null; then
	curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${VERSION_CODENAME}.noarmor.gpg" -o /usr/share/keyrings/tailscale-archive-keyring.gpg
	curl -fsSL "https://pkgs.tailscale.com/stable/ubuntu/${VERSION_CODENAME}.tailscale-keyring.list" -o /etc/apt/sources.list.d/tailscale.list
	apt-get update -y
	apt-get install -y tailscale
fi
systemctl enable --now tailscaled
if [[ -n "${TS_AUTHKEY:-}" ]]; then
	tailscale up --auth-key "$TS_AUTHKEY" --ssh=false
fi

echo "== 3/5 SSH =="
cat > /etc/ssh/sshd_config.d/10-ssbx.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
PubkeyAuthentication yes
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
MaxAuthTries 3
LoginGraceTime 30
CONF
sshd -t
systemctl reload ssh

echo "== 4/5 Cortafuegos =="
# Las imágenes de Ubuntu de Oracle traen reglas iptables propias (netfilter-persistent) que
# bloquean todo salvo el 22. Se quitan y el cortafuegos pasa a ser ufw.
if systemctl list-unit-files | grep -q '^netfilter-persistent'; then
	systemctl disable --now netfilter-persistent || true
	apt-get purge -y iptables-persistent netfilter-persistent || true
	iptables -F; iptables -X; iptables -P INPUT ACCEPT; iptables -P FORWARD ACCEPT; iptables -P OUTPUT ACCEPT
	ip6tables -F; ip6tables -X || true
fi
ufw --force reset
ufw default deny incoming
ufw default allow outgoing
ufw default deny routed
ufw allow 80/tcp comment 'Caddy HTTP (ACME y redireccion)'
ufw allow 443/tcp comment 'Caddy HTTPS + wss'
ufw allow in on tailscale0 to any port 22 proto tcp comment 'SSH solo por Tailscale'
ufw allow 41641/udp comment 'Tailscale directo'

ssh_ip="${SSH_CONNECTION%% *}"
ts_up=false
tailscale status >/dev/null 2>&1 && ts_up=true
in_ts=false
if [[ "$ssh_ip" =~ ^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\. ]]; then in_ts=true; fi
if $ts_up && $in_ts; then
	echo "Tailscale conectado y tu sesión entra por Tailscale: se cierra el SSH público."
else
	echo "AVISO: aún no entras por Tailscale (ip SSH: ${ssh_ip:-?}). Dejo el 22 público abierto"
	echo "       para no dejarte fuera. Conéctate por Tailscale y vuelve a ejecutar este script."
	ufw allow 22/tcp comment 'SSH publico TEMPORAL'
fi
ufw --force enable
ufw status verbose

echo "== 5/5 Kernel =="
cat > /etc/sysctl.d/90-ssbx.conf <<'CONF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.default.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
kernel.unprivileged_bpf_disabled = 1
fs.protected_hardlinks = 1
fs.protected_symlinks = 1
CONF
sysctl --system >/dev/null
echo "Listo. Recuerda: en Oracle, la Security List de la subred debe permitir 80 y 443 TCP de entrada."
