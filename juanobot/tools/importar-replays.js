// Pasa replays guardadas antes de que existiera el bot a sus stats: deja cada una en la carpeta de combates, como hace el
// servidor. Las que el bot ya tiene no se repiten, y no se mandan a Discord.
//   node importar-replays.js <carpeta de replays> <carpeta de combates>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const toID = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** El JSON de una replay → el mismo que deja server/chat-plugins/ssbx-juanobot.ts al acabar un combate. */
export function deReplay(replay, archivo, formas = {}) {
	const lineas = replay.log.split('\n').map(l => l.split('|'));
	const jugadores = new Map();
	for (const p of lineas) if (p[1] === 'player' && p[3] && !jugadores.has(p[2])) jugadores.set(p[2], { slot: p[2], id: toID(p[3]), name: p[3], team: [] });
	// En la vista previa sale la especie sin mote, y algunas formas ocultas ("Greninja-*"); el resto se ve al salir al campo.
	const vistos = [];
	for (const p of lineas) {
		if (!['switch', 'drag', 'replace'].includes(p[1])) continue;
		const slot = p[2].slice(0, 2), name = p[2].replace(/^p\d[a-c]?: ?/, ''), species = p[3].split(',')[0];
		if (!vistos.some(v => v.slot === slot && v.name === name && v.species === species)) vistos.push({ slot, name, species });
	}
	for (const p of lineas) {
		if (p[1] !== 'poke' || !jugadores.has(p[2])) continue;
		const especie = p[3].split(',')[0], oculta = especie.endsWith('-*');
		const i = vistos.findIndex(v => v.slot === p[2] && (v.species === especie || (oculta && v.species.split('-')[0] === especie.slice(0, -2).split('-')[0])));
		const [v] = i < 0 ? [] : vistos.splice(i, 1);
		// Si no llegó a salir, la única forma que se ha visto de esa especie en las demás replays (si no, la base).
		const base = especie.replace(/-\*$/, '');
		const species = v?.species ?? (oculta && formas[base]?.size === 1 ? [...formas[base]][0] : base);
		jugadores.get(p[2]).team.push({ species, name: v?.name ?? species });
	}
	const gana = lineas.find(p => p[1] === 'win');
	const id = archivo.replace(/\.json$/, '');
	return {
		version: 1, importada: true, roomid: `battle-${id}`, time: replay.uploadtime * 1000,
		format: { id: toID(replay.format), name: replay.format, picked: /time machine( cc1v1)?$/i.test(replay.format) ? 1 : 0 },
		players: [...jugadores.values()], winner: gana ? toID(gana[2]) : '', endType: 'normal', turns: 0,
		tour: lineas.some(p => p[1] === 'rated' && /tournament/i.test(p[2] ?? '')) ? { name: 'Torneo anterior al bot', room: '' } : null,
		bestOf: null, log: replay.log, replay: id,
	};
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const [de, a] = process.argv.slice(2);
	const replays = fs.readdirSync(de).filter(x => x.endsWith('.json')).map(f => [f, JSON.parse(fs.readFileSync(path.join(de, f), 'utf8'))]);
	const formas = {};
	for (const [, r] of replays) for (const [, e] of r.log.matchAll(/^\|(?:switch|drag)\|[^|]*\|([^,|\n]+)/gm)) (formas[e.split('-')[0]] ??= new Set()).add(e);
	let n = 0;
	for (const [f, replay] of replays) {
		const datos = deReplay(replay, f, formas);
		const ruta = path.join(a, `${datos.time}-${toID(f)}`);
		fs.writeFileSync(`${ruta}.tmp`, JSON.stringify(datos));
		fs.renameSync(`${ruta}.tmp`, `${ruta}.json`);
		n++;
	}
	console.log(`${n} replays pasadas al bot.`);
}
