// Con los cuadros de verdad del servidor (dist/server/tournaments): hace falta haber compilado (node build).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { clasificar } from '../src/cuadro.js';

const require = createRequire(import.meta.url);
const { Elimination } = require('../../dist/server/tournaments/generator-elimination.js');
const { Swiss } = require('../../dist/server/tournaments/generator-swiss.js');
const { RoundRobin } = require('../../dist/server/tournaments/generator-round-robin.js');

class Jugador {
	constructor(name) { Object.assign(this, { name, id: name, score: 0, games: 0, wins: 0, losses: 0, isBusy: false, isDisqualified: false }); }
	get game() { return { setPlayerUser() {}, updatePlayer() {} }; }
	sendRoom() {}
}
/** Juega el torneo entero: gana siempre el de número más bajo, salvo en los `sorpresas` primeros combates de la final. */
function jugar(gen, n, { sorpresas = [], fuera = [] } = {}) {
	const js = Array.from({ length: n }, (_, i) => new Jugador(`j${i + 1}`));
	gen.freezeBracket(js);
	let c = 0;
	const orden = [];
	while (!gen.isTournamentEnded()) {
		if (fuera.length && c >= 1) {
			const j = js.find(x => x.name === fuera[0]);
			fuera.shift();
			j.isDisqualified = true;
			gen.disqualifyUser(j);
			continue;
		}
		const m = gen.getAvailableMatches()[0];
		assert.ok(m, 'hay combates');
		let gana = Number(m[0].name.slice(1)) < Number(m[1].name.slice(1)) ? 0 : 1;
		if (sorpresas.includes(c)) gana = 1 - gana;
		c++;
		const w = m[gana], l = m[1 - gana];
		w.wins++; w.score++; w.games++; l.losses++; l.games++;
		orden.push([w.name, l.name]);
		assert.equal(gen.setMatchResult(m, gana === 0 ? 'win' : 'loss', gana === 0 ? [1, 0] : [0, 1]), undefined);
	}
	const texto = x => JSON.parse(JSON.stringify(x, (k, v) => (v instanceof Jugador ? v.name : v)));
	return { fin: texto({ results: gen.getResults(), generator: gen.name, bracketData: gen.getBracketData() }), orden };
}
const puestos = (r, p) => r.puestos.filter(x => x.puesto === p).map(x => x.nick).sort();

for (const n of [2, 3, 4, 5, 6, 7, 8, 11, 16]) {
	test(`eliminación simple con ${n}`, () => {
		const { fin, orden } = jugar(new Elimination(1), n);
		const r = clasificar(fin);
		assert.equal(r.puestos.length, n);
		assert.deepEqual(puestos(r, 1), ['j1']);
		assert.equal(puestos(r, 2).length, 1);
		assert.equal(puestos(r, 3).length, Math.min(2, Math.max(0, n - 2)));
		assert.equal(r.puestos.reduce((s, x) => s + x.v, 0), n - 1);
		assert.equal(r.puestos.reduce((s, x) => s + x.d, 0), n - 1);
		assert.equal(puestos(r, 2)[0], orden.at(-1)[1]);
	});
	test(`doble eliminación con ${n}`, () => {
		for (let s = 0; s < 40; s++) {
			const sorpresas = Array.from({ length: 40 }, (_, i) => i).filter(() => Math.random() < 0.4);
			const { fin, orden } = jugar(new Elimination(2), n, { sorpresas });
			const r = clasificar(fin);
			// Referencia: el orden en que cada uno cae con su última derrota.
			const derrotas = {}; const caen = [];
			for (const [, l] of orden) if ((derrotas[l] = (derrotas[l] ?? 0) + 1) === (n > 2 ? 2 : 1)) caen.push(l);
			assert.deepEqual(puestos(r, 1), [orden.at(-1)[0]]);
			assert.deepEqual(puestos(r, 2), [caen.at(-1)]);
			assert.ok(n < 3 || puestos(r, 3).includes(caen.at(-2)), 'el tercero');
			assert.equal(puestos(r, 3).length, Math.min(2, Math.max(0, n - 2)));
			for (const p of r.puestos) assert.equal(p.v, orden.filter(o => o[0] === p.nick).length, 'victorias');
			for (const p of r.puestos) assert.equal(p.d, orden.filter(o => o[1] === p.nick).length, 'derrotas');
		}
	});
}
test('round robin: puestos, empates y puntos dobles', () => {
	const { fin } = jugar(new RoundRobin(''), 5);
	const r = clasificar(fin, 2);
	assert.deepEqual(r.puestos.map(p => [p.nick, p.puesto, p.puntos, p.v, p.d]),
		[['j1', 1, 8, 4, 0], ['j2', 2, 4, 3, 1], ['j3', 3, 2, 2, 2], ['j4', 3, 2, 1, 3], ['j5', null, 0, 0, 4]]);
});
test('round robin de 3 con triple empate: comparten el primer puesto', () => {
	const fin = { generator: 'Round Robin', results: [['a', 'b', 'c']], bracketData: { type: 'table', tableHeaders: { rows: ['a', 'b', 'c'], cols: ['a', 'b', 'c'] },
		tableContents: [[null, null, null], [{ state: 'finished', result: 'loss' }, null, null], [{ state: 'finished', result: 'win' }, { state: 'finished', result: 'loss' }, null]] } };
	assert.deepEqual(puestos(clasificar(fin), 1), ['a', 'b', 'c']);
});
test('un descalificado en eliminación no rompe el cuadro', () => {
	for (let i = 0; i < 30; i++) {
		const { fin } = jugar(new Elimination(1), 6, { fuera: ['j1'] });
		assert.equal(puestos(clasificar(fin), 1).length, 1);
	}
});
for (const n of [6, 7, 11, 16]) {
	test(`suizo con ${n}: un punto por victoria y dos más al ganador`, () => {
		const { fin, orden } = jugar(new Swiss(), n);
		const { puestos: r } = clasificar(fin, 2);
		const jugadas = (i, nick) => orden.filter(o => o[i] === nick).length;
		assert.deepEqual([r.length, r[0].puesto, r.filter(p => p.puesto === 1).length], [n, 1, 1]);
		for (const [i, p] of r.entries()) {
			assert.deepEqual([p.v, p.d], [jugadas(0, p.nick), jugadas(1, p.nick)]);
			assert.equal(p.puntos, 2 * (p.v + p.l + (i ? 0 : 2)));
		}
		assert.equal(r.reduce((s, p) => s + p.l, 0), n % 2 ? fin.bracketData.round : 0);
		assert.ok(r.filter(p => p.puesto).every(p => p.puesto <= 3) && r.some(p => p.puesto === 2));
	});
}
