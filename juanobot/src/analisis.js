// Saca de un combate acabado (el JSON que deja server/chat-plugins/ssbx-juanobot.ts) lo que cuentan las stats:
// quién jugó, con qué equipo, quién ganó y qué Pokémon hizo cada KO.
//
// KO = SOLO DAÑO DIRECTO: el golpe de un movimiento de un rival que deja al otro a 0. No cuentan el veneno, las
// trampas, el clima, los objetos, el retroceso, la confusión, Perish Song, Destiny Bond, explotarse...
// En el registro, el daño directo es el "-damage" sin "[from]"; el indirecto siempre dice de dónde viene.
import { toID } from './util.js';

const CHAT = new Set(['c', 'c:', 'chat', 'j', 'J', 'l', 'L', 'n', 'N', 'raw', 'html', 'uhtml', 'inactive', 'inactiveoff', 't:', '-message', 'message']);

const RETARDADOS = new Set(['futuresight', 'doomdesire']);

/** "p1a: Yui" → { lado: 'p1', hueco: 'p1a', mote: 'Yui' }. */
function ident(texto = '') {
	const m = /^(p[1-4])([a-c])?: ?(.*)$/s.exec(texto);
	return m ? { lado: m[1], hueco: m[1] + (m[2] ?? ''), mote: m[3] } : null;
}
/** "Dragonite-Mega, L86, M, shiny" → "Dragonite-Mega". */
const especieDe = detalles => String(detalles ?? '').split(',')[0].trim();

class Lado {
	constructor(jugador) {
		this.jugador = jugador;
		this.mons = jugador.team.map(m => ({ e: m.species, a: m.name || m.species, k: 0, x: 0, u: 0 }));
	}
	/** El Pokémon del equipo con ese mote y especie; si el equipo no se conoce, se va apuntando según sale. */
	buscar(mote, especie) {
		const porMote = this.mons.filter(m => toID(m.a) === toID(mote) && m.a === mote);
		if (porMote.length === 1) return porMote[0];
		const id = toID(especie);
		const candidatos = porMote.length ? porMote : this.mons;
		const exacto = candidatos.find(m => toID(m.e) === id);
		if (exacto) return exacto;
		// Formas que cambian en combate ("Aegislash-Blade"): por el nombre de la base.
		const base = toID(String(especie).split('-')[0]);
		const parecido = candidatos.find(m => toID(String(m.e).split('-')[0]) === base && (porMote.length || m.a === m.e || !m.u));
		if (parecido) return parecido;
		if (porMote.length) return porMote[0];
		const nuevo = { e: especie, a: mote || especie, k: 0, x: 0, u: 0 };
		this.mons.push(nuevo);
		return nuevo;
	}
}

/**
 * @param {object} partida  el JSON del servidor
 * @returns {{ jugadores: { nick: string, id: string, mons: { e: string, a: string, k: number, x: number, u: number }[] }[],
 *   ganador: number, turnos: number, sinJugar: boolean }}
 *   mons: e especie, a mote (en SSB X, el nombre del set), k KOs, x debilitado, u salió al campo. ganador: -1 empate.
 */
export function analizar(partida) {
	const lados = new Map(partida.players.map(p => [p.slot, new Lado(p)]));
	const activos = new Map(); // hueco → { mon, desde: KOs desde que salió }
	const ultimoUso = new Map(); // movimiento → último en usarlo (golpes que llegan más tarde: Future Sight...)
	const ultimoPorLado = new Map(); // lado + golpe retardado → quien lo lanzó
	let ataque = null; // { lado, activo } del movimiento que se está resolviendo
	let retardado = null; // golpe que llega turnos después, anunciado en la línea anterior
	let enlazado = false; // la línea anterior avisa de un daño repartido (Soul Linker)
	let turnos = partida.turns || 0;

	const activoDe = i => i && activos.get(i.hueco);
	const apuntarKO = (quien, victima) => {
		if (!quien || !victima || quien.lado === victima.lado) return;
		quien.activo.mon.k++;
		quien.activo.desde++;
	};

	for (const linea of String(partida.log ?? '').split('\n')) {
		if (!linea.startsWith('|')) continue;
		const p = linea.slice(1).split('|');
		const cmd = p[0];
		if (CHAT.has(cmd)) continue;
		const de = p.some(x => x.startsWith('[from]'));
		const indirecto = enlazado;
		enlazado = false;
		switch (cmd) {
		case 'switch':
		case 'drag': {
			const i = ident(p[1]);
			if (!i || !lados.has(i.lado)) break;
			const mon = lados.get(i.lado).buscar(i.mote, especieDe(p[2]));
			mon.u = 1;
			activos.set(i.hueco, { mon, desde: 0 });
			if (cmd === 'switch') ataque = null;
			retardado = null;
			break;
		}
		// Ilusión: el que estaba en el campo era otro. Sus KOs desde que salió son del de verdad.
		case 'replace': {
			const i = ident(p[1]);
			const antes = activoDe(i);
			if (!i || !lados.has(i.lado)) break;
			const mon = lados.get(i.lado).buscar(i.mote, especieDe(p[2]));
			mon.u = 1;
			if (antes && antes.mon !== mon) {
				antes.mon.k -= antes.desde;
				mon.k += antes.desde;
				antes.mon = mon;
			} else activos.set(i.hueco, { mon, desde: 0 });
			break;
		}
		case 'move': {
			const i = ident(p[1]);
			const activo = activoDe(i);
			ataque = activo ? { lado: i.lado, activo } : null;
			retardado = null;
			if (ataque) {
				ultimoUso.set(toID(p[2]), ataque);
				if (RETARDADOS.has(toID(p[2]))) ultimoPorLado.set(i.lado + toID(p[2]), ataque);
			}
			break;
		}
		case '-activate':
		case '-end':
		case '-start': {
			// "|-end|p2a: X|move: Future Sight" o "|-activate|p2a: X|move: Transfixión|...": un golpe de antes que llega ahora.
			const i = ident(p[1]);
			const efecto = toID(String(p[2] ?? '').replace(/^move:/, ''));
			// Vidas enlazadas (Soul Linker): el daño que se reparte no es un golpe.
			if (efecto === 'abilitysoullinker') enlazado = true;
			// "|-start|p1a: X|Future Sight": quien lo lanza (aunque lo haga por otro movimiento, como Mayonaka Heart Tune).
			if (cmd === '-start' && RETARDADOS.has(efecto) && activoDe(i)) {
				ultimoUso.set(efecto, { lado: i.lado, activo: activoDe(i) });
				ultimoPorLado.set(i.lado + efecto, { lado: i.lado, activo: activoDe(i) });
			}
			const rival = i && [...ultimoPorLado].find(([k, v]) => k.endsWith(efecto) && v.lado !== i.lado)?.[1];
			const uso = rival ?? (i && ultimoUso.get(efecto));
			if (cmd !== '-start' && uso && uso.lado !== i.lado && !de) retardado = { ...uso, hueco: i.hueco };
			break;
		}
		case '-damage': {
			const i = ident(p[1]);
			if (!i || !/^0( |$)/.test(p[2] ?? '')) break;
			const victima = { lado: i.lado };
			if (de || indirecto) break;
			if (retardado && retardado.hueco === i.hueco) apuntarKO(retardado, victima);
			else apuntarKO(ataque, victima);
			break;
		}
		case 'faint': {
			const activo = activoDe(ident(p[1]));
			if (activo) activo.mon.x = 1;
			break;
		}
		case 'cant':
		case 'upkeep':
		case '':
			ataque = null;
			if (cmd !== '') retardado = null;
			break;
		case 'turn':
			ataque = null;
			retardado = null;
			turnos = Number(p[1]) || turnos;
			break;
		}
	}

	const ganador = partida.players.findIndex(j => j.id && j.id === partida.winner);
	const elegidos = partida.format?.picked > 0;
	return {
		ganador,
		turnos,
		sinJugar: turnos === 0,
		jugadores: partida.players.map(j => {
			let mons = lados.get(j.slot).mons;
			// Si en la vista previa se eligen unos pocos (1 en CC1v1, 4 en VGC), solo cuentan los que salieron.
			if (elegidos && mons.some(m => m.u)) mons = mons.filter(m => m.u);
			return { nick: j.name, id: j.id, mons };
		}),
	};
}
