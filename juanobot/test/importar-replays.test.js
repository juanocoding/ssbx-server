import test from 'node:test';
import assert from 'node:assert/strict';
import { deReplay } from '../tools/importar-replays.js';
import { analizar } from '../src/analisis.js';

test('una replay antigua da los mismos datos que un combate recién acabado', () => {
	const log = ['|player|p1|Ana|x|', '|player|p2|Beto|x|', '|rated|Tournament battle', '|poke|p1|Greninja-*, M|', '|poke|p1|Meltan|', '|poke|p2|Silvally-*|',
		'|start', '|switch|p1a: Rana|Greninja-Mega, M|100/100', '|switch|p2a: Sil|Silvally-Steel|100/100', '|turn|1',
		'|move|p1a: Rana|Surf|p2a: Sil', '|-damage|p2a: Sil|0 fnt', '|faint|p2a: Sil', '|win|Ana'].join('\n');
	const d = deReplay({ format: '[Gen 9] SSB X', log, uploadtime: 10 }, 'gen9ssbx-5-abcpw.json');
	assert.deepEqual([d.replay, d.winner, d.time, d.tour.name, d.importada], ['gen9ssbx-5-abcpw', 'ana', 10_000, 'Torneo anterior al bot', true]);
	const a = analizar(d);
	assert.deepEqual(a.jugadores.map(j => j.mons.map(m => [m.e, m.a, m.k, m.x])), [[['Greninja-Mega', 'Rana', 1, 0], ['Meltan', 'Meltan', 0, 0]], [['Silvally-Steel', 'Sil', 0, 1]]]);
});
test('una forma oculta que no salió se resuelve si solo hay una posible', () => {
	const r = { format: 'x', log: '|player|p1|Ana|\n|poke|p1|Greninja-*|\n|poke|p1|Silvally-*|', uploadtime: 1 };
	const formas = { Greninja: new Set(['Greninja-Mega']), Silvally: new Set(['Silvally-Steel', 'Silvally-Flying']) };
	assert.deepEqual(deReplay(r, 'a.json', formas).players[0].team.map(m => m.species), ['Greninja-Mega', 'Silvally']);
});
