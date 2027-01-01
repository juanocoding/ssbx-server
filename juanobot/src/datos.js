// Lo que recuerda el bot, en su carpeta: estado.json (temporada, torneos, personas, tareas pendientes) y partidas.jsonl
// (una línea por combate). La web y los mensajes de Discord se hacen siempre a partir de esto.
import fs from 'node:fs';
import path from 'node:path';
import { toID } from './util.js';

/** El bot empezó a apuntar combates el 22 de diciembre de 2026; los anteriores se importaron de las replays. */
export const BOT_DESDE = Date.UTC(2026, 11, 22);

const VACIO = {
	empezado: null, siguiente: 0, oficiales: 0, tests: 0, activo: null, activos: {}, torneos: {}, personas: {}, tareas: [], mensajeTabla: null, avisado: null,
};

export class Datos {
	constructor(carpeta) {
		this.carpeta = carpeta;
		/** Las cuentas del login (userid → { name, discordId, bloqueado }); lo pone Juanobot. */
		this.cuentas = () => ({});
		fs.mkdirSync(carpeta, { recursive: true });
		this.estado = { ...structuredClone(VACIO), ...this.leer('estado.json') };
		this.partidas = [];
		const f = path.join(carpeta, 'partidas.jsonl');
		if (fs.existsSync(f)) {
			for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
				if (!l.trim()) continue;
				try { this.partidas.push(JSON.parse(l)); } catch { console.error('[datos] Línea estropeada en partidas.jsonl: me la salto.'); }
			}
		}
		this.ids = new Set(this.partidas.map(p => p.id));
	}
	leer(nombre) {
		const f = path.join(this.carpeta, nombre);
		if (!fs.existsSync(f)) return {};
		return JSON.parse(fs.readFileSync(f, 'utf8')); // si está roto, mejor no arrancar que empezar de cero encima
	}
	guardar() {
		const f = path.join(this.carpeta, 'estado.json');
		fs.writeFileSync(`${f}.tmp`, JSON.stringify(this.estado, null, '\t'));
		fs.renameSync(`${f}.tmp`, f);
	}
	anadirPartida(p) {
		if (this.ids.has(p.id)) return false;
		fs.appendFileSync(path.join(this.carpeta, 'partidas.jsonl'), JSON.stringify(p) + '\n');
		this.partidas.push(p);
		this.ids.add(p.id);
		return true;
	}

	/**
	 * La persona de un nick: todos los nicks de una misma cuenta de Discord son la misma. `cuentas` es la lista del login
	 * (userid → { name, discordId }). El ID de Discord se queda aquí: a la web solo va "p1", "p2"...
	 */
	persona(nick, cuentas) {
		const id = toID(nick);
		const discord = cuentas[id]?.discordId ?? null;
		const { personas } = this.estado;
		let clave = Object.keys(personas).find(k => (discord ? personas[k].discord === discord : !personas[k].discord && personas[k].nicks[id]));
		if (!clave) {
			clave = `p${Object.keys(personas).length + 1}`;
			personas[clave] = { discord, nicks: {}, set: null };
		}
		const nicks = personas[clave].nicks;
		nicks[id] = { n: String(nick).trim(), c: nicks[id]?.c ?? 0 };
		return clave;
	}
	/** Su nombre a la vista: el nick con el que más ha jugado (los desvinculados con /desvincular, solo si no tiene otro). */
	nombre(clave) {
		const suelto = id => Number(!!this.cuentas()[id]?.bloqueado);
		const n = Object.entries(this.estado.personas[clave]?.nicks ?? {}).sort(([x, a], [y, b]) => suelto(x) - suelto(y) || b.c - a.c);
		return n[0]?.[1].n ?? '?';
	}

	/**
	 * oficial o test (torneos creados con los comandos del bot), amistosa (todo lo demás, también los torneos anulados o
	 * hechos a mano) o antes (los combates de antes de que existiera el bot, torneos incluidos).
	 */
	tipo(partida) {
		const t = this.estado.torneos[partida.to];
		if (t) return t.estado === 'anulado' ? 'amistosa' : t.tipo;
		return partida.t < BOT_DESDE ? 'antes' : 'amistosa';
	}
	/** Cuántas veces ha pasado libre cada uno en los torneos oficiales acabados, con todos los nicks de cada persona: { nick: veces }. */
	descansos() {
		const veces = {}, nicks = {};
		for (const t of Object.values(this.estado.torneos)) {
			if (t.tipo !== 'oficial' || t.estado !== 'fin') continue;
			for (const j of t.puestos) if (j.l) veces[j.p] = (veces[j.p] ?? 0) + j.l;
		}
		const cuentas = Object.entries(this.cuentas());
		for (const [p, n] of Object.entries(veces)) {
			const { discord, nicks: suyos } = this.estado.personas[p];
			for (const id of Object.keys(suyos)) nicks[id] = n;
			if (discord) for (const [id, c] of cuentas) if (c.discordId === discord) nicks[id] = n;
		}
		return nicks;
	}
	/** La tabla de los oficiales, hecha de cero con los torneos acabados. */
	tabla() {
		const filas = new Map();
		for (const t of Object.values(this.estado.torneos)) {
			if (t.tipo !== 'oficial' || t.estado !== 'fin') continue;
			for (const j of t.puestos) {
				const f = filas.get(j.p) ?? { p: j.p, pts: 0, v: 0, d: 0, e: 0, t: 0, c: 0, f: 0 };
				f.pts += j.puntos; f.v += j.v; f.d += j.d; f.e += j.e; f.t++;
				if (j.puesto === 1) f.c++;
				if (j.puesto === 2) f.f++;
				filas.set(j.p, f);
			}
		}
		return [...filas.values()].sort((a, b) => b.pts - a.pts || b.c - a.c || b.v - a.v || a.d - b.d || this.nombre(a.p).localeCompare(this.nombre(b.p)));
	}
}
