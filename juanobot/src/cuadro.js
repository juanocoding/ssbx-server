// De "|tournament|end|{...}" a la clasificación del torneo: puestos, puntos, victorias y derrotas de cada uno.
import { toID } from './util.js';

/** Suizo: un punto por victoria (pasar libre también suma) y estos de más al ganador. */
export const EXTRA_GANADOR = 2;
/** En los demás sistemas, por puesto: 4 al ganador, 2 al finalista y 1 a los semifinalistas (3.º y 4.º en round robin y doble eliminación). */
export const PUNTOS = { 1: 4, 2: 2, 3: 1 };

const esCombate = n => Array.isArray(n?.children) && n.children.length === 2;
const nombreDe = n => (typeof n?.team === 'string' && !/^\(loser's bracket/.test(n.team) ? n.team : null);
const perdedor = n => (esCombate(n) && n.state === 'finished' ? n.children.map(nombreDe).find(t => t && t !== n.team) ?? null : null);

/**
 * @returns {{ puestos: { nick: string, id: string, puesto: number|null, puntos: number, v: number, d: number, e: number, l?: number }[] }}
 *   l: veces que ha pasado libre (suizo); esas victorias dan punto, pero no cuentan en v, que son las jugadas.
 *   puesto: 1 campeón, 2 finalista, 3 semifinalista; null el resto. Los empatados comparten puesto (round robin).
 */
export function clasificar(fin, x = 1) {
	if (fin.bracketData?.type === 'swiss') {
		// Viene ya ordenada: el ganador, quien perdió la final (si la hubo) y, detrás, por victorias y por las de los rivales que le tocaron a cada uno.
		const lista = fin.bracketData.standings;
		const iguales = (a, b) => a.wins === b.wins && a.strength === b.strength && !a.finalist === !b.finalist;
		return {
			puestos: lista.map((j, i) => {
				const puesto = i && lista.findIndex((o, k) => k > 0 && iguales(o, j));
				return {
					nick: j.name, id: toID(j.name), puesto: puesto < 3 ? puesto + 1 : null, puntos: (j.wins + (i ? 0 : EXTRA_GANADOR)) * x,
					v: j.wins - j.rested, d: j.losses, e: 0, l: j.rested,
				};
			}),
		};
	}
	const gente = new Map();
	const de = nick => {
		const id = toID(nick);
		if (!gente.has(id)) gente.set(id, { nick, id, puesto: null, puntos: 0, v: 0, d: 0, e: 0 });
		return gente.get(id);
	};
	const poner = (nick, puesto) => {
		if (nick && de(nick).puesto === null) de(nick).puesto = puesto;
	};

	if (fin.bracketData?.type === 'table') {
		const { tableHeaders, tableContents } = fin.bracketData;
		tableContents.forEach((fila, i) => fila?.forEach((c, j) => {
			if (!c || c.state !== 'finished') return;
			const a = de(tableHeaders.rows[i]), b = de(tableHeaders.cols[j]);
			if (c.result === 'draw') { a.e++; b.e++; } else {
				(c.result === 'win' ? a : b).v++;
				(c.result === 'win' ? b : a).d++;
			}
		}));
		for (const n of tableHeaders.rows) de(n);
		// Los empatados a puntos se ordenan por lo que hicieron entre ellos; si siguen igual, comparten puesto.
		const cruce = (a, b) => {
			let r = 0;
			tableContents.forEach((fila, i) => fila?.forEach((c, j) => {
				if (c?.state !== 'finished' || c.result === 'draw') return;
				const x1 = toID(tableHeaders.rows[i]), y1 = toID(tableHeaders.cols[j]);
				const gana = c.result === 'win' ? x1 : y1, pierde = c.result === 'win' ? y1 : x1;
				if (gana === a && pierde === b) r++;
				if (gana === b && pierde === a) r--;
			}));
			return r;
		};
		let puesto = 1;
		for (const grupo of fin.results) {
			const ids = grupo.map(toID);
			const minis = new Map(ids.map(a => [a, ids.reduce((s, b) => s + Math.sign(a === b ? 0 : cruce(a, b)), 0)]));
			for (const v of [...new Set(minis.values())].sort((a, b) => b - a)) {
				const iguales = grupo.filter(n => minis.get(toID(n)) === v);
				if (puesto <= 4) for (const n of iguales) poner(n, Math.min(puesto, 3));
				puesto += iguales.length;
			}
		}
	} else {
		const raiz = fin.bracketData?.rootNode;
		(function recorrer(n) {
			if (!n) return;
			if (!esCombate(n)) {
				if (nombreDe(n)) de(nombreDe(n));
				return;
			}
			if (n.state === 'finished') {
				if (n.team) de(n.team).v++;
				if (perdedor(n)) de(perdedor(n)).d++;
			}
			n.children.forEach(recorrer);
		})(raiz);
		poner(fin.results?.[0]?.[0] ?? raiz?.team, 1);
		poner(perdedor(raiz), 2);
		if (/^double/i.test(fin.generator ?? '') && gente.size > 2) {
			// Con desempate de la final, la raíz es [final, quien perdió la primera].
			const final = esCombate(raiz.children[1]) ? raiz : raiz.children[0];
			const perdedores = final?.children?.[1]; // final del cuadro de perdedores: su derrotado es el 3.º
			poner(perdedor(perdedores), 3);
			for (const c of perdedores?.children ?? []) poner(perdedor(c), 3); // y el de la ronda anterior, el 4.º
		} else {
			for (const semi of raiz?.children ?? []) poner(perdedor(semi), 3);
		}
	}
	for (const g of gente.values()) g.puntos = (PUNTOS[g.puesto] ?? 0) * x;
	const orden = g => g.puesto ?? 9;
	return { puestos: [...gente.values()].sort((a, b) => orden(a) - orden(b) || b.v - a.v || a.d - b.d || a.nick.localeCompare(b.nick)) };
}
