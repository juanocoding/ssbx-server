#!/usr/bin/env bash
# SSB X: instala o actualiza el servidor y el cliente en la VM (Ubuntu 24.04 ARM). Como root:
#   sudo SSBX_DOMAIN=ssbx.duckdns.org \
#        SERVER_REPO=https://github.com/USUARIO/pokemon-showdown.git \
#        CLIENT_REPO=https://github.com/USUARIO/pokemon-showdown-client.git \
#        bash deploy.sh
# Volver a ejecutarlo = actualizar (git pull, sets de La cocina, build y reinicio).
# Antes, una vez: harden-ubuntu.sh.
set -euo pipefail

: "${SSBX_DOMAIN:?Falta SSBX_DOMAIN (p. ej. ssbx.duckdns.org)}"
: "${SERVER_REPO:?Falta SERVER_REPO (URL git del fork del servidor)}"
: "${CLIENT_REPO:?Falta CLIENT_REPO (URL git del fork del cliente)}"
BRANCH="${BRANCH:-master}"
APP=/opt/ssbx
NODE_MAJOR=22

[[ $EUID -eq 0 ]] || { echo "Ejecuta como root (sudo)." >&2; exit 1; }
[[ "$SSBX_DOMAIN" =~ ^[a-z0-9.-]+$ ]] || { echo "Dominio no válido." >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive
as_ssbx() { sudo -u ssbx -H env HOME="$APP" "$@"; }

echo "== Paquetes =="
apt-get update -y
apt-get install -y git curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt $NODE_MAJOR ]]; then
	install -d -m 0755 /etc/apt/keyrings
	curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
	echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
		> /etc/apt/sources.list.d/nodesource.list
	apt-get update -y && apt-get install -y nodejs
fi
if ! command -v caddy >/dev/null; then
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
	curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
	apt-get update -y && apt-get install -y caddy
fi

echo "== Usuario sin privilegios =="
id ssbx >/dev/null 2>&1 || useradd --system --home-dir "$APP" --create-home --shell /usr/sbin/nologin ssbx
chmod 0751 "$APP"

echo "== Código =="
fetch() { # repo dir
	if [[ -d "$APP/$2/.git" ]]; then
		as_ssbx git -C "$APP/$2" fetch --depth 1 origin "$BRANCH"
		as_ssbx git -C "$APP/$2" reset --hard "origin/$BRANCH"
	else
		as_ssbx git clone --depth 1 --branch "$BRANCH" "$1" "$APP/$2"
	fi
}
fetch "$SERVER_REPO" server
fetch "$CLIENT_REPO" client

echo "== Servidor =="
cd "$APP/server"
as_ssbx npm ci --no-audit --no-fund
as_ssbx node tools/ssbx/sync-cocina.js
as_ssbx install -m 0640 deploy/config.js config/config.js
as_ssbx mkdir -p logs databases
as_ssbx node build

echo "== Cliente =="
cd "$APP/client"
as_ssbx mkdir -p caches
[[ -L caches/pokemon-showdown ]] || as_ssbx ln -s ../../server caches/pokemon-showdown
as_ssbx npm ci --no-audit --no-fund
as_ssbx node build full --no-update
# Caddy (usuario caddy) solo puede leer el cliente compilado; el servidor queda privado.
chmod 0750 "$APP/server"
chmod 0751 "$APP/client"
chmod -R o+rX "$APP/client/play.pokemonshowdown.com"

echo "== Servicio y Caddy =="
install -m 0644 "$APP/server/deploy/ssbx.service" /etc/systemd/system/ssbx.service
sed "s/SSBX_DOMAIN/$SSBX_DOMAIN/g" "$APP/server/deploy/Caddyfile" > /etc/caddy/Caddyfile
install -d -o caddy -g caddy -m 0750 /var/log/caddy
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl daemon-reload
systemctl enable ssbx caddy
systemctl restart ssbx
systemctl reload caddy || systemctl restart caddy

sleep 3
systemctl --no-pager --lines=5 status ssbx || true
echo "Listo: https://$SSBX_DOMAIN/"
