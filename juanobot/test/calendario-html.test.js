import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarioHTML } from '../src/calendario-html.js';
import { CALENDARIO, TIERS } from '../src/calendario.js';
import { RESTRICCIONES } from '../src/restricciones.js';
import { normalizar } from '../src/util.js';

const persona = p => ({ nombre: { p1: 'Ana', p2: '<b>Beto</b>' }[p], pokemon: p === 'p1' ? 'Aurumoth' : null });
const t = (fecha, tierNombre, ganadores, mas = {}) => ({ tipo: 'oficial', estado: 'fin', fecha, tierNombre, puestos: ganadores.map(p => ({ p, puesto: 1 })), ...mas });
const cuenta = (s, x) => s.split(x).length - 1;

test('están todas las tiers, los descansos y los x2, y marca la que toca', () => {
	const h = calendarioHTML({ torneos: [], siguiente: 0, persona });
	for (const d of CALENDARIO) assert.ok(h.includes(TIERS[d.tier].nombre.toUpperCase()), d.tier);
	assert.deepEqual([cuenta(h, 'DESCANSO'), cuenta(h, 'PUNTOS X2'), cuenta(h, 'SIGUIENTE'), cuenta(h, '🏆'), cuenta(h, '\n')], [2, 4, 1, 0, 0]);
});
test('pone al ganador en su día, la tier sustituta y los empates, sin colar HTML', () => {
	const h = calendarioHTML({ torneos: [t('2027-01-02', 'SSB Random Battle', ['p1']), t('2027-01-03', 'Gen Par', ['p1', 'p2'])], siguiente: 2, persona });
	assert.equal(cuenta(h, '🏆'), 3);
	assert.ok(h.includes('GEN PAR') && !h.includes('NO RECOVERY') && !h.includes('<b>Beto'));
});
test('no cuentan los de test ni los anulados; al acabar no hay siguiente', () => {
	const h = calendarioHTML({ torneos: [t('2027-01-02', 'X', ['p1'], { tipo: 'test' }), t('2027-01-02', 'X', ['p1'], { estado: 'anulado' })], siguiente: CALENDARIO.length, persona });
	assert.deepEqual([cuenta(h, '🏆'), cuenta(h, 'SIGUIENTE')], [0, 0]);
});
test('debajo va el desplegable con la guía, y toda tier del calendario tiene su regla', () => {
	const h = calendarioHTML({ torneos: [], siguiente: 0, persona });
	assert.ok(h.indexOf('<details') > h.indexOf('</table>') && h.endsWith('</details>'));
	const guia = normalizar(RESTRICCIONES.map(r => r[0]).join('|'));
	const otros = { genpar: 'genpar', genimpar: 'impar', uu: 'ssbuu', doublesuu: 'duu', ou: 'ssbou', doublesou: 'dou', randombattle: 'randombattle', doublesrandombattle: 'randombattle', timemachinecc1v1: 'timemachine' };
	for (const d of CALENDARIO) assert.ok(guia.includes(otros[d.tier] ?? normalizar(TIERS[d.tier].nombre)), d.tier);
});
test('la guía va en el orden del calendario', () => {
	const nombre = r => normalizar(r[0].split('/')[0]).replace(/^ssb/, '');
	const dias = CALENDARIO.map(d => normalizar(TIERS[d.tier].nombre).replace(/^ssb/, ''));
	// (OU / DOU van juntas: cuenta la primera de las dos.)
	const orden = RESTRICCIONES.map(r => Math.min(...[nombre(r), `doubles${nombre(r)}`].map(n => dias.indexOf(n)).filter(i => i >= 0)));
	assert.ok(!orden.includes(Infinity), orden.join());
	assert.deepEqual(orden, [...orden].sort((a, b) => a - b));
});
