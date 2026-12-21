#!/usr/bin/env bash
# SSB X en la VM de Oracle (Ubuntu 24.04 ARM), publicado con Tailscale Funnel: sin puertos abiertos a Internet.
# Instala o actualiza todo. Como root:
#   sudo bash vm-install.sh            instala/actualiza y reinicia con calma (espera a que acaben los combates)
#   sudo bash vm-install.sh --force    igual, pero reinicia ya (corta los combates en curso)
# Lo lanza actualizar-vm.ps1 desde el PC. Para cambios pequeños basta /ssbxupdate en el chat (sin reiniciar).
#
# Qué deja:
#   /opt/ssbx/server   servidor de combates (solo 127.0.0.1:8000)          servicio ssbx
#   /opt/ssbx/client   cliente + login con Discord + replays (127.0.0.1:8080)  servicio ssbx-web
#   /opt/ssbx/private  cuentas, claves, secreto de Discord y replays (solo el usuario ssbx)
#   ssbx-update.path   cuando el chat pide /ssbxupdate, ssbx-update.service descarga y compila
#   tailscale funnel   https://<nombre-de-la-vm>.<tailnet>.ts.net/ -> 127.0.0.1:8080
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "Ejecuta como root (sudo)." >&2; exit 1; }
FORCE=0; [[ "${1:-}" == "--force" ]] && FORCE=1
APP=/opt/ssbx; BRANCH=ssbx; NODE_MAJOR=24
SERVER_REPO=https://github.com/juanocoding/ssbx-server.git
CLIENT_REPO=https://github.com/juanocoding/ssbx-client.git
export DEBIAN_FRONTEND=noninteractive
as_ssbx() { sudo -u ssbx -H env HOME="$APP" "$@"; }

echo "== Paquetes =="
if ! command -v git >/dev/null || ! command -v node >/dev/null || \
	[[ "$(node -p 'process.versions.node.split(".")[0]')" -lt $NODE_MAJOR ]]; then
	apt-get update -y
	apt-get install -y git curl ca-certificates gnupg
	install -d -m 0755 /etc/apt/keyrings
	curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /etc/apt/keyrings/nodesource.gpg
	echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_${NODE_MAJOR}.x nodistro main" \
		> /etc/apt/sources.list.d/nodesource.list
	apt-get update -y && apt-get install -y nodejs
fi

echo "== Usuario sin privilegios y carpetas =="
id ssbx >/dev/null 2>&1 || useradd --system --home-dir "$APP" --create-home --shell /usr/sbin/nologin ssbx
chown ssbx:ssbx "$APP"; chmod 0750 "$APP"
install -d -o ssbx -g ssbx -m 0700 "$APP/private" "$APP/private/ssbx-login" "$APP/private/replays"
install -d -o root -g root -m 0755 "$APP/bin"

echo "== Código =="
for repo in server client; do
	url=$SERVER_REPO; [[ $repo == client ]] && url=$CLIENT_REPO
	[[ -d "$APP/$repo/.git" ]] || as_ssbx git clone --quiet --branch "$BRANCH" "$url" "$APP/$repo"
done
[[ -L "$APP/client/caches/pokemon-showdown" ]] || { as_ssbx mkdir -p "$APP/client/caches"; as_ssbx ln -s ../../server "$APP/client/caches/pokemon-showdown"; }
# El script de actualizar se ejecuta desde una copia (git no puede cambiarlo mientras corre).
install -m 0755 "$APP/server/deploy/vm/ssbx-update.sh" "$APP/bin/ssbx-update.sh"

echo "== Descargar y compilar (puede tardar varios minutos) =="
# Mismo script que usa /ssbxupdate; aquí además con npm ci si hace falta.
as_ssbx env SSBX_UPDATE_ID=deploy "$APP/bin/ssbx-update.sh" all

echo "== Servicios =="
for unit in ssbx.service ssbx-web.service ssbx-update.service ssbx-update.path; do
	install -m 0644 "$APP/server/deploy/vm/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --quiet ssbx.service ssbx-web.service ssbx-update.path
systemctl start ssbx-update.path

# La web (login, replays, cliente) se puede reiniciar sin más: no corta combates.
systemctl restart ssbx-web.service

if systemctl is-active --quiet ssbx.service && [[ $FORCE == 0 ]]; then
	echo "== Reinicio seguro: avisa a todos y espera a que acaben los combates =="
	pid=$(systemctl show -p MainPID --value ssbx.service)
	as_ssbx touch "$APP/server/logs/ssbx-restart-request"
	last=""
	while [[ "$(systemctl show -p MainPID --value ssbx.service)" == "$pid" ]] && kill -0 "$pid" 2>/dev/null; do
		n=$(sed -n 's/.*"battles":\([0-9]*\).*/\1/p' "$APP/server/logs/ssbx-restart-status.json" 2>/dev/null || true)
		[[ -n "$n" && "$n" != "$last" ]] && { echo "Esperando a que acaben $n combate(s)... (Ctrl+C y --force para no esperar)"; last=$n; }
		sleep 3
	done
	# Restart=always lo vuelve a arrancar solo; por si acaso:
	sleep 2; systemctl start ssbx.service
else
	systemctl restart ssbx.service
fi

echo "== Enlace público (Tailscale Funnel) =="
tailscale funnel --bg --yes 8080 >/dev/null 2>&1 || tailscale funnel --bg 8080 >/dev/null
sleep 3
systemctl --no-pager --lines=0 status ssbx.service ssbx-web.service | grep -E '●|Active|Memory' || true
echo "Listo: https://$(tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)/"
