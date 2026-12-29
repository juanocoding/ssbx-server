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
	const nombre = b.mesa().pendiente.nombre;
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

test('en Chiqui Mafias los + crean torneos de test, a la vez que otro en la principal; los oficiales no', t => {
	const b = bot(t), dicho = [];
	Object.assign(b, { otrasSalas: ['chiquimafias'] });
	b.cliente.decir = (sala, texto) => dicho.push([sala, texto]);
	const escribe = (sala, texto, rango = '+') => b.alChat({ sala, rango, nombre: 'Ana', id: 'ana', texto });
	const linea = (sala, ...p) => b.alLinea({ sala, cmd: 'tournament', p: ['tournament', ...p], historial: false });
	const chiqui = b.mesa('chiquimafias'), principal = b.mesa();
	escribe('otra', '.ayuda');
	assert.equal(dicho.length, 0);
	b.e.empezado = 'ya';
	for (const cmd of ['.torneo SSB UU, elimination', '.forcetorneo SSB UU, elimination', '.empezarssb']) {
		escribe('chiquimafias', cmd, '~');
		assert.match(dicho.at(-1).join(), /^chiquimafias,Los torneos oficiales se crean en la sala principal/);
	}
	escribe('chiquimafias', '.torneotest SSB UU, elimination', ' ');
	assert.match(dicho.at(-1).join(), /^chiquimafias,Los torneos los crean los \+/);
	escribe('lobby', '.torneotest SSB UU, elimination', '+');
	assert.match(dicho.at(-1).join(), /^lobby,Los torneos los crean los #/);
	assert.deepEqual([chiqui.pendiente, principal.pendiente], [null, null]);

	// Los dos pedidos a la vez: cada uno en su sala, con distinto número.
	escribe('lobby', '.torneotest SSB UU, elimination', '#');
	escribe('chiquimafias', '.torneotest No Pivot, elimination');
	const [enLobby, enChiqui] = [principal.pendiente.nombre, chiqui.pendiente.nombre];
	assert.notEqual(enLobby.split(':')[0], enChiqui.split(':')[0]);
	assert.deepEqual(dicho.slice(-2).map(([s, x]) => [s, x.split(' ')[0]]), [['lobby', '/tour'], ['chiquimafias', '/tour']]);
	dicho.length = 0;
	linea('chiquimafias', 'create', 'gen9ssbxnopivot', 'Single Elimination', '0', enChiqui);
	assert.ok(dicho.length && dicho.every(([s]) => s === 'chiquimafias'));
	assert.match(dicho[0][1], /Cualquiera de la sala lo empieza/);
	linea('lobby', 'create', 'gen9ssbxuu', 'Single Elimination', '0', enLobby);
	assert.deepEqual([chiqui.activo.nombre, principal.activo.nombre], [enChiqui, enLobby]);
	assert.equal(b.e.tests, 2);
	escribe('chiquimafias', '.torneotest SSB UU, elimination');
	assert.match(dicho.at(-1).join(), /^chiquimafias,Ya hay un torneo en marcha \(.*Pivot/);

	// Se guarda, y al volver a arrancar el bot sigue cada uno en su sala.
	const otro = new Datos(b.datos.carpeta);
	assert.equal(otro.estado.activos.chiquimafias, chiqui.activo.id);
	b.apuntar(cruda('a-9', Date.now() + 1000, { name: enChiqui }));
	assert.equal(b.datos.tipo(b.datos.partidas[0]), 'test');

	dicho.length = 0;
	b.e.tareas.length = 0;
	linea('chiquimafias', 'end', JSON.stringify({ format: enChiqui, generator: 'Single Elimination', results: [['Ana']], bracketData: { type: 'tree', rootNode: { team: 'Ana', children: [{ team: 'Ana' }, { team: 'Beto' }], state: 'finished', result: 'win', score: [1, 0] } } }));
	assert.deepEqual([chiqui.activo, principal.activo.nombre, b.e.activos], [null, enLobby, {}]);
	assert.deepEqual(b.e.tareas.map(x => x.que), ['resumen']);
	assert.ok(dicho.length === 1 && dicho[0][0] === 'chiquimafias' && /Ana/.test(dicho[0][1]));

	dicho.length = 0;
	escribe('chiquimafias', '.ayuda');
	assert.equal(dicho[0][0], 'chiquimafias');
	assert.match(dicho[0][1], /torneotest/);
	assert.doesNotMatch(dicho[0][1], /forcetorneo|empezarssb/);
});

test('al crear un torneo con baneos, los enseña en la sala; en los aleatorios no', t => {
	const b = bot(t), linea = (...p) => b.alLinea({ sala: 'lobby', cmd: 'tournament', p: ['tournament', ...p], historial: false });
	const torneo = tier => {
		b.cliente.dicho.length = 0;
		b.alChat({ sala: 'lobby', rango: '#', nombre: 'Ana', id: 'ana', texto: `.torneotest ${tier}, elimination` });
		const creado = b.cliente.dicho[0];
		linea('create', 'x', 'Single Elimination', '0', b.mesa().pendiente.nombre);
		const dicho = b.cliente.dicho.slice(1);
		linea('forceend');
		return [creado.split(',')[0], dicho.find(d => d.startsWith('!'))];
	};
	assert.deepEqual(torneo('No Pivot'), ['/tour create gen9ssbxnopivot', '!permitidos gen9ssbxnopivot']);
	assert.deepEqual(torneo('SSB Doubles UU'), ['/tour create gen9ssbxdoublesuu', '!permitidos gen9ssbxdoublesuu']);
	assert.deepEqual(torneo('Super Rank Bros'), ['/tour create gen9ssbx', undefined]);
	assert.deepEqual(torneo('SSB Random Battle'), ['/tour create gen9ssbxrandombattle', undefined]);
});

test('un nombre desvinculado no cambia de persona y deja de enseñarse en cuanto juega con el nuevo', t => {
	const b = bot(t), c = b.cliente.cuentas;
	c.viejo = { name: 'Viejo', discordId: '1', bloqueado: false };
	const p = b.datos.persona('Viejo', c);
	b.datos.estado.personas[p].nicks.viejo.c = 9;
	assert.equal(b.datos.nombre(p), 'Viejo');
	c.viejo.bloqueado = true;
	assert.equal(b.datos.nombre(p), 'Viejo');
	c.nuevo = { name: 'Nuevo', discordId: '1', bloqueado: false };
	assert.equal(b.datos.persona('Nuevo', c), p);
	assert.equal(b.datos.persona('Viejo', c), p);
	assert.equal(b.datos.nombre(p), 'Nuevo');
});
