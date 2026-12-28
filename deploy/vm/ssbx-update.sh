#!/usr/bin/env bash
# SSB X: descarga de GitHub la última versión (rama ssbx) del servidor y del cliente y las compila.
# Corre como el usuario ssbx. Lo lanzan /ssbxupdate (vía ssbx-update.path) y vm-install.sh.
#   ssbx-update.sh        lo que haga falta (si no hay cambios, nada)
#   ssbx-update.sh all    compila todo aunque no haya cambios
# Si la petición empieza por "sync-" (/ssbxsync), no descarga nada: solo compila el cliente con los sets sincronizados.
# Va dejando el estado en server/logs/ssbx-update-status.json para que el chat lo cuente.
set -uo pipefail
APP=/opt/ssbx; S=$APP/server; C=$APP/client; LOGS=$S/logs; BRANCH=ssbx
mkdir -p "$LOGS"
exec 9>"$APP/.ssbx-update.lock"
flock -n 9 || { echo "Ya hay otra actualización en marcha." >&2; exit 1; }
ID="${SSBX_UPDATE_ID:-$(head -c 40 "$LOGS/ssbx-update-request" 2>/dev/null | tr -cd 'a-zA-Z0-9-')}"
status() { # estado mensaje
	printf '{"id":"%s","state":"%s","message":"%s","time":%s}\n' "$ID" "$1" "$2" "$(date +%s)" > "$LOGS/ssbx-update-status.json.tmp"
	mv -f "$LOGS/ssbx-update-status.json.tmp" "$LOGS/ssbx-update-status.json"
	echo "[ssbx-update] $1: $2"
}
fail() { status failed "$1"; exit 1; }
# repo -> 0 si ha cambiado
pull() {
	local old new lock
	old=$(git -C "$1" rev-parse HEAD); lock=$(git -C "$1" rev-parse HEAD:package-lock.json 2>/dev/null)
	git -C "$1" fetch --quiet origin "$BRANCH" || return 2
	git -C "$1" reset --quiet --hard FETCH_HEAD || return 2
	new=$(git -C "$1" rev-parse HEAD)
	if [[ "$lock" != "$(git -C "$1" rev-parse HEAD:package-lock.json 2>/dev/null)" || ! -d "$1/node_modules" ]]; then
		(cd "$1" && npm ci --no-audit --no-fund --loglevel=error) || return 3
	fi
	[[ "$old" != "$new" ]]
}
client_build() {
	(cd "$C" && node build full --no-update) > "$LOGS/ssbx-update-client.log" 2>&1 || fail "Falló la compilación del cliente (logs/ssbx-update-client.log)."
	status done "Cliente compilado."
}
if [[ "${1:-}" != all && "$ID" == sync-* ]]; then
	status running "Compilando el cliente..."
	client_build
	exit 0
fi
status running "Descargando de GitHub..."
pull "$S"; rs=$?; [[ $rs -ge 2 ]] && fail "No se pudo descargar o instalar el servidor (código $rs)."
pull "$C"; rc=$?; [[ $rc -ge 2 ]] && fail "No se pudo descargar o instalar el cliente (código $rc)."
if [[ "${1:-}" != all && $rs == 1 && $rc == 1 ]]; then status uptodate "Ya estaba todo al día."; exit 0; fi

# Configuración del servidor: la de deploy/ más la clave pública del login y el token de las replays.
install -m 0640 "$S/deploy/config.js" "$S/config/config.js"
[[ -f "$APP/private/ssbx-login/public.pem" ]] && install -m 0640 "$APP/private/ssbx-login/public.pem" "$S/config/ssbx-login-public.pem"
[[ -f "$APP/private/ssbx-login/server-token.txt" ]] && install -m 0600 "$APP/private/ssbx-login/server-token.txt" "$S/config/ssbx-servertoken.txt"

if [[ "${1:-}" == all || $rs == 0 ]]; then
	status running "Compilando el servidor..."
	(cd "$S" && node build) > "$LOGS/ssbx-update-build.log" 2>&1 || fail "Falló la compilación del servidor (logs/ssbx-update-build.log)."
fi
status server "Servidor compilado. Compilando el cliente..."
# Los datos del cliente (movimientos, sets, descripciones) salen del servidor: se compila siempre.
client_build
