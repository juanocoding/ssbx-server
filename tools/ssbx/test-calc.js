#!/usr/bin/env node
/**
 * SSB X: compara la calculadora de La cocina con el simulador. Para cada ataque de cada set contra todos los demás mira que
 * el daño máximo del primer golpe sea exactamente el mismo (recién entrados los dos, sin críticos).
 *
 *   node build && node tools/ssbx/test-calc.js [set atacante] [set rival]
 *
 * Los ataques que cargan un turno salen como diferencia contra quien anula la habilidad que los adelanta: el simulador
 * gasta ese turno en cargar (sim 0). Los efectos de cada custom están en calc/js/ssbx_engine.js de la web.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Battle } = require('../../dist/sim');
const { ssbxSets } = require('../../dist/data/mods/gen9ssbx/sets');

const CALC = path.resolve(__dirname, '../../../../SSB testing/calc');
const API = 'https://la-cocina-del-ssb.vercel.app/api/sets?approved=1';

/** El motor de la calculadora, cargado como en la página. */
function loadCalc() {
	const html = fs.readFileSync(path.join(CALC, 'ssbx/index.html'), 'utf8');
	const ctx = vm.createContext({ console });
	vm.runInContext('var calc = exports = {}; function require() { return exports; } this.__createBinding = function (o, m, k) { o[k] = m[k]; };', ctx);
	const files = [...html.matchAll(/src="\.\.\/(calc\/[^"]+)"/g)].map(m => m[1]).concat('js/ssbx_engine.js');
	for (const file of files) vm.runInContext(fs.readFileSync(path.join(CALC, file), 'utf8'), ctx, { filename: file });
	return ctx.calc;
}

const WEATHERS = {
	sunnyday: 'Sun', raindance: 'Rain', sandstorm: 'Sand', snowscape: 'Snow', desolateland: 'Harsh Sunshine',
	primordialsea: 'November Rain', deltastream: 'Strong Winds', iceage: 'Ice Age', extremehumidity: 'Extreme Humidity',
};
const TERRAINS = {
	electricterrain: 'Electric', grassyterrain: 'Grassy', mistyterrain: 'Misty', psychicterrain: 'Psychic',
	eclipseterrain: 'Eclipse', soulterrain: 'Soul', downburstterrain: 'Downburst',
};

(async () => {
	const calc = loadCalc();
	const X = calc.SSBX;
	const api = await (await fetch(API)).json();
	X.registerSets([...api.approved, ...api.pending]);
	const gen = calc.Generations.get(9);
	const index = (names, key) => Object.fromEntries(names.map(n => [key(n), n]));
	const species = index(Object.keys(calc.SPECIES[9]), calc.toID);
	const moves = index(Object.keys(calc.MOVES[9]), X.cid);
	const abilities = index(calc.ABILITIES[9], X.cid);
	const items = index(calc.ITEMS[9], calc.toID);

	const toCalc = (set, hp, simSpecies) => {
		const name = species[calc.toID(set.species)] || (calc.toID(set.species) === 'aegislash' ? 'Aegislash-Shield' : null);
		if (!name) throw new Error(`especie desconocida: ${set.species}`);
		const data = calc.SPECIES[9][name];
		const b = set.baseStats;
		const state = {
			types: (set.types || data.types).slice(),
			base: b ? [b.hp, b.atk, b.def, b.spa, b.spd, b.spe] : ['hp', 'at', 'df', 'sa', 'sd', 'sp'].map(s => data.bs[s]),
		};
		const ability = abilities[X.cid(set.ability)];
		const names = set.moves.map(m => moves[X.cid(m[0])]);
		const values = {};
		for (const c of X.controlsOf(ability, names)) values[c.id] = c.def;
		// Equipos de uno y sin clima: ni La Bella ni Weather Blessing están activas.
		Object.assign(values, { bella: 'none', blessing: false });
		// Moon On Glacial River, con equipos de uno, siempre es el último; y Seismic Sensor acaba de entrar.
		Object.assign(values, { lastmon: true, sensor: true });
		// Astral Conversion: la forma que tiene en el simulador (se transforma al entrar si hay clima).
		if (X.cid(ability) === 'astralconversion') values.astral = ['Solgaleo', 'Lunala'].includes(simSpecies) ? simSpecies : 'Cosmoem';
		const form = X.formOf(state, ability, names, values);
		const [bhp, atk, def, spa, spd, spe] = form.base;
		return new calc.Pokemon(gen, name, {
			level: set.level || 100, ability, item: set.item ? items[calc.toID(set.item)] : '', gender: set.gender || undefined, nature: set.nature,
			abilityOn: ['Slow Start', 'Intimidate', 'Intrepid Sword', 'Dauntless Shield'].includes(ability) ||
				(X.aliasOf(ability) || []).includes('Intimidate'),
			boostedStat: /Protosynthesis|Quark Drive/.test(ability) && set.item === 'Booster Energy' ? 'auto' : undefined,
			evs: set.evs, ivs: set.ivs, curHP: hp,
			overrides: { types: [form.types[0], form.types[1] || ''], baseStats: { hp: bhp, atk, def, spa, spd, spe } },
			ssbx: { values, tideTypes: X.cid(ability) === 'powerofthetide' ? state.types : undefined },
		});
	};
	const team = set => [{ ...set, moves: set.moves.map(m => m[0]), evs: { ...set.evs }, ivs: { ...set.ivs }, level: set.level || 100 }];
	const inSim = (A, B, moveName) => {
		const battle = new Battle({ formatid: 'gen9ssbx', seed: 'gen5,0001000200030004' });
		battle.setPlayer('p1', { name: 'A', team: team(A) });
		battle.setPlayer('p2', { name: 'B', team: team(B) });
		if (battle.requestState === 'teampreview') battle.makeChoices('team 1', 'team 1');
		const a = battle.p1.active[0], b = battle.p2.active[0];
		if (moveName === 'Moonstare') a.m.ssbxMoonstare = true;
		if (b.ability === 'seismicsensor') b.newlySwitched = true;
		// Furioso solo sale cuando ya se han usado los demás.
		if (moveName === 'Furioso') a.m.ssbxUsedMoves = a.moveSlots.map(slot => slot.id);
		if (moveName === 'Sweep Up') battle.p1.addSideCondition('stealthrock', b);
		battle.randomizer = damage => Math.trunc(damage);
		battle.randomChance = (n, d) => d === 100;
		const hits = [];
		const getDamage = battle.actions.getDamage;
		battle.actions.getDamage = function (source, target, ...rest) {
			const damage = getDamage.call(this, source, target, ...rest);
			if (source === a && target === b && typeof damage === 'number') hits.push(damage);
			return damage;
		};
		const field = {
			weather: WEATHERS[battle.field.weather] || '', terrain: TERRAINS[battle.field.terrain] || '',
			isWonderRoom: !!battle.field.pseudoWeather.wonderroom, isGravity: !!battle.field.pseudoWeather.gravity,
		};
		const hp = [a.hp, b.hp];
		battle.actions.useMove(moveName, a, { target: b });
		return { damage: hits[0] || 0, second: hits[1] || 0, field, hp, species: [a.species.name, b.species.name] };
	};

	const [onlyA, onlyB] = process.argv.slice(2).map(X.cid);
	const pick = id => ssbxSets.filter(s => !id || X.cid(s.name) === id);
	let total = 0;
	const different = [];
	for (const A of pick(onlyA)) {
		for (const B of pick(onlyB)) {
			if (A === B) continue;
			for (const [moveName] of A.moves) {
				const name = moves[X.cid(moveName)];
				const data = calc.MOVES[9][name];
				// Doom Desire pega más tarde; Sucker Punch y Thunderclap necesitan que el rival vaya a atacar.
				if (!data || !data.category || data.category === 'Status' || !data.bp || ['Doom Desire', 'Sucker Punch', 'Thunderclap'].includes(name)) continue;
				const sim = inSim(A, B, moveName);
				const a = toCalc(A, sim.hp[0], sim.species[0]), b = toCalc(B, sim.hp[1], sim.species[1]);
				const result = calc.calculate(gen, a, b, new calc.Move(gen, name, { ability: a.ability, item: a.item }), new calc.Field(sim.field));
				const damage = [result.damage].flat(1);
				const max = Array.isArray(damage[0]) ? damage[0][damage[0].length - 1] : Array.isArray(result.damage[0]) ? result.damage[0].slice(-1)[0] : damage[damage.length - 1];
				total++;
				// Obsidianblade: cada golpe es de un tipo, así que se comprueba también el segundo.
				if (name === 'Obsidianblade' && sim.damage) {
					const second = Array.isArray(damage[1]) ? damage[1][damage[1].length - 1] : 0;
					if (second !== sim.second) different.push(`${A.name}: ${name} (Hielo) → ${B.name} (${B.species}): simulador ${sim.second}, calculadora ${second}`);
				}
				if (max !== sim.damage) different.push(`${A.name}: ${name} → ${B.name} (${B.species}, ${B.ability}): simulador ${sim.damage}, calculadora ${max}`);
			}
		}
	}
	console.log(`${total - different.length} de ${total} cálculos iguales.`);
	for (const d of different) console.log('  ' + d);
})().catch(e => { console.error(e); process.exit(1); });
