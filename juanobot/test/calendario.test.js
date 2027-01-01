import test from 'node:test';
import assert from 'node:assert/strict';
import { CALENDARIO, TIERS, leerPedido, buscarTier } from '../src/calendario.js';

test('el calendario: 26 torneos en orden, con tiers que existen', () => {
	assert.equal(CALENDARIO.length, 26);
	for (const d of CALENDARIO) assert.ok(TIERS[d.tier], d.tier);
	assert.deepEqual(CALENDARIO.map(d => d.fecha), [...CALENDARIO.map(d => d.fecha)].sort());
	assert.deepEqual(CALENDARIO.filter(d => d.x === 2).map(d => Number(d.fecha.slice(8))), [10, 17, 24, 29]);
	assert.ok(!CALENDARIO.some(d => ['14', '21'].includes(d.fecha.slice(8))), 'descansos');
});
test('se entiende el pedido con y sin coma, con corchetes y en español', () => {
	const casos = [
		['No Pivot, round robin', 'nopivot', 'roundrobin'],
		['[SSB UU], [double elimination]', 'uu', 'doubleelimination'],
		['ssb random battle elimination', 'randombattle', 'elimination'],
		['aggresive mons doble eliminación', 'aggressivemons', 'doubleelimination'],
		['time machine cc1v1 rr', 'timemachinecc1v1', 'roundrobin'],
		['SSB Doubles OU, eliminación', 'doublesou', 'elimination'],
		['no pivot', 'nopivot', null],
		['cosa rara, elimination', null, 'elimination'],
		['no pivot, suizo', 'nopivot', 'swiss'],
		['no pivot, suizoo', 'nopivot', null],
		['', null, null],
	];
	for (const [t, tier, sistema] of casos) {
		const r = leerPedido(t);
		assert.deepEqual([r.tier, r.sistema], [tier, sistema], t);
	}
	assert.equal(buscarTier('SSB TIME MACHINE'), 'timemachine');
});
test('cada tier tiene su formato; solo faltan las dos que dependen del uso', () => {
	assert.deepEqual(Object.keys(TIERS).filter(k => !TIERS[k].formato), ['worstones', 'allstars']);
});
