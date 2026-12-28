import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { BOT_DESDE, Datos } from '../src/datos.js';
import { Juanobot } from '../src/juanobot.js';

function bot(t) {
	const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'juanobot-'));
	t.after(() => fs.rmSync(carpeta, { recursive: true, force: true }));
	const cliente = Object.assign(new EventEmitter(), { cuentas: { ana: {}, beto: {} }, dicho: [], decir(_, texto) { this.dicho.push(texto); } });
	return new Juanobot({ cliente, datos: new Datos(carpeta), web: {}, capturas: {}, carpetaPartidas: carpeta, enlaceReplay: 'https://x/' });
}
const equipo = (...e) => e.map(species => ({ species, name: `Mote ${species}` }));
const cruda = (id, time, tour = null) => ({
	roomid: `battle-${id}`, replay: id, time, format: { name: '[Gen 9] SSB X' }, turns: 3, winner: 'ana', tour, bestOf: null, log: '|turn|3',
	players: [{ slot: 'p1', id: 'ana', name: 'Ana', team: equipo('Arceus', 'Mr. Rime') }, { slot: 'p2', id: 'beto', name: 'Beto', team: equipo('Muk-Alola') }],
});

test('en test solo cuentan los torneos del comando; lo demás va al resto, antes o después del bot', t => {
	const b = bot(t), linea = (...p) => b.alLinea({ sala: 'lobby', cmd: 'tournament', p: ['tournament', ...p], historial: false });
	const tipos = () => b.datos.partidas.map(p => b.datos.tipo(p));
	b.apuntar(cruda('a-1', BOT_DESDE - 1, { name: 'Torneo anterior al bot' }));
	b.apuntar(cruda('a-2', BOT_DESDE - 1));
	b.apuntar(cruda('a-3', BOT_DESDE + 1));
	assert.deepEqual(tipos(), ['antes', 'antes', 'amistosa']);

	b.alChat({ sala: 'lobby', rango: '#', nombre: 'Ana', id: 'ana', texto: '.torneotest SSB UU, elimination' });
	const nombre = b.pendiente.nombre;
	linea('create', 'gen9ssbx', 'Single Elimination', '0', nombre);
	b.apuntar(cruda('a-4', Date.now() + 1000, { name: nombre }));
	assert.equal(tipos()[3], b.datos.tipo({ to: b.e.activo, t: 0 }));
	assert.equal(tipos()[3], 'test');
	linea('forceend');
	assert.equal(tipos()[3], 'amistosa');

	linea('create', 'gen9ssbx', 'Single Elimination', '0', 'A mano');
	b.apuntar(cruda('a-5', Date.now() + 1000, { name: 'A mano' }));
	assert.equal(tipos()[4], 'amistosa');
	b.e.tareas.length = 0;
	linea('end', JSON.stringify({ format: 'A mano', generator: 'Single Elimination', results: [['Ana']], bracketData: { type: 'tree', rootNode: { team: 'Ana', children: [{ team: 'Ana' }, { team: 'Beto' }], state: 'finished', result: 'win', score: [1, 0] } } }));
	assert.deepEqual([b.e.activo, b.e.tareas], [null, []]);
});
test('el mensaje de la replay lleva los equipos como en Showdown, sin motes ni KOs', t => {
	const b = bot(t);
	b.apuntar(cruda('a-1', BOT_DESDE + 1));
	const [e] = b.mensajeReplay(b.datos.partidas[0]).embeds;
	assert.deepEqual(e.fields, [{ name: 'Equipo de Ana', value: 'Arceus / Mr. Rime' }, { name: 'Equipo de Beto', value: 'Muk-Alola' }]);
	assert.ok(!/KO|Mote|💀|🟢/.test(JSON.stringify(e)));
	assert.match(e.description, /Gana \*\*Ana\*\*/);
});

test('en Chiqui Mafias solo está y ayuda: los torneos se crean en la principal', t => {
	const b = bot(t), dicho = [];
	Object.assign(b, { otrasSalas: ['chiquimafias'] });
	b.cliente.decir = (sala, texto) => dicho.push([sala, texto]);
	const escribe = (sala, texto) => b.alChat({ sala, rango: '#', nombre: 'Ana', id: 'ana', texto });
	escribe('otra', '.ayuda');
	assert.equal(dicho.length, 0);
	escribe('chiquimafias', '.torneotest SSB UU, elimination');
	assert.equal(b.pendiente, null);
	assert.deepEqual(dicho.pop(), ['chiquimafias', 'Los torneos se crean en la sala principal.']);
	escribe('chiquimafias', '.ayuda');
	assert.equal(dicho.length, 1);
	assert.equal(dicho[0][0], 'chiquimafias');
});

test('al crear un torneo con baneos, los enseña en la sala; en los aleatorios no', t => {
	const b = bot(t), linea = (...p) => b.alLinea({ sala: 'lobby', cmd: 'tournament', p: ['tournament', ...p], historial: false });
	const torneo = tier => {
		b.cliente.dicho.length = 0;
		b.alChat({ sala: 'lobby', rango: '#', nombre: 'Ana', id: 'ana', texto: `.torneotest ${tier}, elimination` });
		const creado = b.cliente.dicho[0];
		linea('create', 'x', 'Single Elimination', '0', b.pendiente.nombre);
		const dicho = b.cliente.dicho.slice(1);
		linea('forceend');
		return [creado.split(',')[0], dicho.find(d => d.startsWith('!'))];
	};
	assert.deepEqual(torneo('No Pivot'), ['/tour create gen9ssbxnopivot', '!permitidos gen9ssbxnopivot']);
	assert.deepEqual(torneo('SSB Doubles UU'), ['/tour create gen9ssbxdoublesuu', '!permitidos gen9ssbxdoublesuu']);
	assert.deepEqual(torneo('Super Rank Bros'), ['/tour create gen9ssbx', undefined]);
	assert.deepEqual(torneo('SSB Random Battle'), ['/tour create gen9ssbxrandombattle', undefined]);
});
