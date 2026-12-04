# Despliegue de SSB X en la VM de Oracle

Ficheros (aún sin usar):

| Fichero | Qué es |
|---|---|
| `harden-ubuntu.sh` | Endurece Ubuntu 24.04 ARM: unattended-upgrades, Tailscale, SSH solo por Tailscale, ufw con 80/443, sysctl. Una vez, como root. |
| `deploy.sh` | Instala o actualiza: Node 22, Caddy, usuario `ssbx`, código en `/opt/ssbx`, sets de La cocina, builds, servicio y Caddy. |
| `ssbx.service` | Unidad systemd endurecida (usuario sin privilegios, `NoNewPrivileges`, `ProtectSystem=strict`, `MemoryMax=2G`...). |
| `Caddyfile` | HTTPS automático en el subdominio DuckDNS; `/showdown/*` (wss) → `127.0.0.1:8000`; resto, el cliente estático. |
| `config.js` | Configuración del servidor: solo `127.0.0.1`, `proxyip` 127.0.0.1, sin consola/eval (`consoleips` vacío), sin `backdoor`, sin `repl`. |

Orden:

1. En DuckDNS, apunta el subdominio a la IP pública de la VM.
2. En Oracle, la Security List de la subred: entrada TCP 80 y 443 (el 22 ya no hará falta tras Tailscale).
3. `sudo TS_AUTHKEY=... bash harden-ubuntu.sh` (y repetir entrando por Tailscale para cerrar el 22 público).
4. Sube los dos forks a GitHub y: `sudo SSBX_DOMAIN=... SERVER_REPO=... CLIENT_REPO=... bash deploy.sh`.

Para meter sets nuevos de La cocina: volver a ejecutar `deploy.sh` (los customs nuevos hay que programarlos antes
en `data/mods/gen9ssbx/moves.ts` / `abilities.ts`; `tools/ssbx/sync-cocina.js` avisa de los que faltan).

**Pendiente:** el login (fase Discord). En la VM el servidor NO arranca con `--no-security`, así que hasta
entonces no se puede elegir nombre; en local sí (`start-local.ps1`).
