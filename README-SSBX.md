# SSB X — servidor

Fork de [smogon/pokemon-showdown](https://github.com/smogon/pokemon-showdown) para SSB X (código: [juanocoding/ssbx-server](https://github.com/juanocoding/ssbx-server), rama `ssbx`; cliente: [juanocoding/ssbx-client](https://github.com/juanocoding/ssbx-client)), el evento de
La cocina del SSB. Licencia: **AGPLv3** (ver `LICENSE`). Como el servidor es público, su código fuente
(con estos cambios) debe estar disponible para quien lo use: el cliente enlaza a este repositorio.

Cambios respecto al original:
- `data/mods/gen9ssbx/`: mod con los sets aprobados de La cocina (`sets.ts`, generado), sus movimientos y
  habilidades custom, los cambios de tipo y de stats (regla `SSB X Sets`), el validador y los equipos aleatorios.
- `tools/ssbx/sync-cocina.js`: trae los sets de `https://la-cocina-del-ssb.vercel.app/api/sets?approved=1`.
  `tools/ssbx/smoke-test.js`: prueba con 60 combates simulados.
- `config/formats.ts`: sección "SSB X" (Random Battle para testear y equipo libre; el tier de cada set se ve en el teambuilder).
- `sim/teams.ts`: generador de equipos del mod. `server/sockets.ts`: respeta `Config.bindaddress`.
- `deploy/`: configuración segura y ficheros para la VM (ver `deploy/README-deploy.md`).
