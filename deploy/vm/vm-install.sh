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
#   /opt/ssbx-bot      Juanobot, con su usuario (ssbxbot), sus datos en /var/lib/ssbx-bot   servicio ssbx-bot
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

# Juanobot: el servidor deja los combates en ssbx-partidas y el bot (otro usuario) los lee y los borra.
id ssbxbot >/dev/null 2>&1 || useradd --system --home-dir /var/lib/ssbx-bot --no-create-home --shell /usr/sbin/nologin ssbxbot
install -d -o ssbxbot -g ssbxbot -m 0700 /var/lib/ssbx-bot
install -d -o ssbx -g ssbxbot -m 2770 /var/lib/ssbx-partidas
install -d -o root -g ssbxbot -m 0750 /etc/ssbx-bot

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

echo "== Juanobot =="
# Su clave para el login la crea ssbx-login.js; la de la web (web.key) se pone a mano una vez.
as_ssbx node "$APP/client/tools/ssbx-login.js" --init >/dev/null
install -o root -g ssbxbot -m 0440 "$APP/private/ssbx-login/bot-token.txt" /etc/ssbx-bot/login.key
[[ -s /etc/ssbx-bot/web.key ]] || echo "AVISO: falta /etc/ssbx-bot/web.key (SSB_EVENT_KEY de Vercel): el bot no podrá publicar."
install -d -m 0755 /opt/ssbx-bot /opt/ssbx-bot-navegador
bot_lock=$(sha256sum /opt/ssbx-bot/package-lock.json 2>/dev/null | cut -d' ' -f1 || true)
rm -rf /opt/ssbx-bot/src /opt/ssbx-bot/tools
cp -r "$APP/server/juanobot/src" "$APP/server/juanobot/tools" "$APP/server/juanobot/package.json" "$APP/server/juanobot/package-lock.json" /opt/ssbx-bot/
chown -R root:root /opt/ssbx-bot; chmod -R u=rwX,go=rX /opt/ssbx-bot
if [[ "$bot_lock" != "$(sha256sum /opt/ssbx-bot/package-lock.json | cut -d' ' -f1)" || ! -d /opt/ssbx-bot/node_modules ]]; then
	(cd /opt/ssbx-bot && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
	# El navegador de las capturas (Chromium sin ventana, el de Playwright), sus librerías y las letras.
	export PLAYWRIGHT_BROWSERS_PATH=/opt/ssbx-bot-navegador
	(cd /opt/ssbx-bot && node node_modules/playwright-core/cli.js install-deps chromium && node node_modules/playwright-core/cli.js install --only-shell chromium) >/dev/null
	apt-get install -y fonts-inter fonts-dejavu-core fonts-noto-color-emoji >/dev/null
	chmod -R go=rX /opt/ssbx-bot-navegador
fi
# Los reinicios automáticos por actualizaciones, a una hora en la que no hay torneos en España ni en América.
[[ -f /etc/apt/apt.conf.d/52ssbx-reboot ]] && sed -i 's/Reboot-Time "05:00"/Reboot-Time "10:00"/' /etc/apt/apt.conf.d/52ssbx-reboot

echo "== Servicios =="
for unit in ssbx.service ssbx-web.service ssbx-bot.service ssbx-update.service ssbx-update.path; do
	install -m 0644 "$APP/server/deploy/vm/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable --quiet ssbx.service ssbx-web.service ssbx-bot.service ssbx-update.path
systemctl start ssbx-update.path

# La web (login, replays, cliente) se puede reiniciar sin más: no corta combates.
systemctl restart ssbx-web.service

if systemctl is-active --quiet ssbx.service && [[ $FORCE == 0 ]]; then
	echo "== Reinicio seguro: avisa a todos y espera a que acaben los combates =="
	pid=$(systemctl show -p MainPID --value ssbx.service)
	as_ssbx touch "$APP/server/logs/ssbx-restart-request"
	last=""
	while [[ "$(systemctl show -p MainPID --value ssbx.service)" == "$pid" ]] && kill -0 "$pid" 2>/dev/null; do
		n=$(sed -n 's/.*"battles":\([0-9]*\).*"tours":\([0-9]*\).*/\1 combate(s) y \2 torneo(s)/p' "$APP/server/logs/ssbx-restart-status.json" 2>/dev/null || true)
		[[ -n "$n" && "$n" != "$last" ]] && { echo "Esperando a que acaben $n... (Ctrl+C y --force para no esperar)"; last=$n; }
		sleep 3
	done
	# Restart=always lo vuelve a arrancar solo; por si acaso:
	sleep 2; systemctl start ssbx.service
else
	systemctl restart ssbx.service
fi

systemctl restart ssbx-bot.service # se reconecta solo; un torneo en marcha sigue
echo "== Enlace público (Tailscale Funnel) =="
tailscale funnel --bg --yes 8080 >/dev/null 2>&1 || tailscale funnel --bg 8080 >/dev/null
sleep 3
systemctl --no-pager --lines=0 status ssbx.service ssbx-web.service ssbx-bot.service | grep -E '●|Active|Memory' || true
echo "Listo: https://$(tailscale status --json | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -1)/"
