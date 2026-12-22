import test from 'node:test';
import assert from 'node:assert/strict';
import { analizar } from '../src/analisis.js';

const mon = (species, name = species) => ({ species, name });
const jugar = (lineas, { p1 = [mon('Honchkrow', '+juano'), mon('Latios')], p2 = [mon('Meltan'), mon('Zapdos', '#faku')], picked = 0, winner = 'a' } = {}) => analizar({
	players: [{ slot: 'p1', id: 'a', name: 'A', team: p1 }, { slot: 'p2', id: 'b', name: 'B', team: p2 }],
	winner, format: { picked }, log: ['|switch|p1a: +juano|Honchkrow, M|100/100', '|switch|p2a: Meltan|Meltan|100/100', '|turn|1', ...lineas].join('\n'),
});
const kos = r => Object.fromEntries(r.jugadores.flatMap(j => j.mons.map(m => [m.a, m.k])));

test('un golpe directo cuenta, y se sabe quién cayó y quién salió', () => {
	const r = jugar(['|move|p1a: +juano|Brave Bird|p2a: Meltan', '|-damage|p2a: Meltan|0 fnt', '|-damage|p1a: +juano|60/100|[from] Recoil', '|faint|p2a: Meltan']);
	assert.equal(kos(r)['+juano'], 1);
	assert.deepEqual(r.jugadores[1].mons.map(m => [m.e, m.x, m.u]), [['Meltan', 1, 1], ['Zapdos', 0, 0]]);
	assert.equal(r.ganador, 0);
});
test('no cuentan veneno, objetos, retroceso, explotarse ni las vidas enlazadas', () => {
	for (const l of [
		['|-damage|p2a: Meltan|0 fnt|[from] psn'],
		['|move|p2a: Meltan|Tackle|p1a: +juano', '|-damage|p1a: +juano|50/100', '|-damage|p2a: Meltan|0 fnt|[from] item: Rocky Helmet|[of] p1a: +juano'],
		['|move|p2a: Meltan|Explosion|p1a: +juano', '|-damage|p1a: +juano|50/100', '|faint|p2a: Meltan'],
		['|move|p1a: +juano|Roost|p1a: +juano', '|-activate|p1a: +juano|ability: Soul Linker|[ssbxmsg] soulfoe|[of] p2a: Meltan', '|-damage|p2a: Meltan|0 fnt'],
	]) assert.equal(Math.max(...Object.values(kos(jugar(l)))), 0, l[0]);
});
test('un golpe retardado es de quien lo lanzó, aunque ya no esté en el campo', () => {
	const r = jugar(['|move|p1a: +juano|Mayonaka Heart Tune|p2a: Meltan', '|-start|p1a: +juano|move: Future Sight', '|turn|2',
		'|switch|p1a: Latios|Latios, M|100/100', '|move|p2a: Meltan|Tackle|p1a: Latios', '|', '|-end|p2a: Meltan|move: Future Sight', '|-damage|p2a: Meltan|0 fnt']);
	assert.deepEqual([kos(r)['+juano'], kos(r).Latios, kos(r).Meltan], [1, 0, 0]);
});
test('ilusión: los KOs son del que estaba de verdad', () => {
	const r = jugar(['|move|p1a: +juano|Dark Pulse|p2a: Meltan', '|-damage|p2a: Meltan|0 fnt', '|replace|p1a: Zor|Zoroark, M', '|-end|p1a: Zor|Illusion'],
		{ p1: [mon('Honchkrow', '+juano'), mon('Zoroark', 'Zor')] });
	assert.deepEqual([kos(r)['+juano'], kos(r).Zor], [0, 1]);
});
test('en dobles, tumbar a tu compañero no es un KO', () => {
	const r = jugar(['|switch|p1b: Latios|Latios, M|100/100', '|move|p1a: +juano|Earthquake|p2a: Meltan|[spread] p1b,p2a', '|-damage|p1b: Latios|0 fnt', '|-damage|p2a: Meltan|0 fnt']);
	assert.equal(kos(r)['+juano'], 1);
});
test('si se eligen unos pocos en la vista previa, solo cuentan los que salen', () => {
	assert.deepEqual(jugar([], { picked: 1 }).jugadores.map(j => j.mons.length), [1, 1]);
});
