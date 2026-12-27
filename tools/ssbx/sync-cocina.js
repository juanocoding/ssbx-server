#!/usr/bin/env node
/**
 * SSB X: trae los sets ENVIADOS a La cocina del SSB (aprobados y pendientes) y genera
 * data/mods/gen9ssbx/sets.ts. Los pendientes se marcan con approved: false.
 *
 *   node tools/ssbx/sync-cocina.js                 (descarga de la web)
 *   node tools/ssbx/sync-cocina.js fichero.json    (usa un JSON ya descargado)
 *   node tools/ssbx/sync-cocina.js --approved-only (solo los aprobados)
 *
 * Después: `node build` y reiniciar el servidor (o /hotpatch formats si eres admin).
 * Las mecánicas custom (movimientos y habilidades) se programan a mano en
 * data/mods/gen9ssbx/moves.ts y abilities.ts: este script avisa de las que faltan.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const API = 'https://la-cocina-del-ssb.vercel.app/api/sets?approved=1';
const MOD = path.resolve(__dirname, '../../data/mods/gen9ssbx');
const toID = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** Customs que en La cocina llevan (o no) tilde y aquí al revés: la tilde cambia el id. */
const RENAMES = {
	lamaldiciondeahmedadil: 'La Maldición de Ahmed Adil',
	antihroe: 'Antiheroe',
	vaporizacin: 'Vaporizacion',
};
/** Sets enviados que de momento no entran en el servidor (nombre sin símbolos). */
const LEFT_OUT = [
	'scizorboladao', // Donphan (Magic World): se está discutiendo (2026-12-26)
];
const rename = name => RENAMES[toID(name)] || name;
const STAT_NAMES = { hp: 'hp', atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe', spatk: 'spa', spdef: 'spd' };

function parseSpread(text) {
	const out = {};
	for (const part of text.split('/')) {
		const m = /^\s*(\d+)\s+([A-Za-z ]+?)\s*$/.exec(part);
		if (!m) continue;
		const stat = STAT_NAMES[toID(m[2])];
		if (stat) out[stat] = Math.min(255, Number(m[1]));
	}
	return out;
}

/** Pokepaste de un solo set → objeto. Los movimientos "A / B" se guardan como lista de opciones. */
function parsePaste(text) {
	const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.trim()).filter(Boolean);
	const set = { moves: [] };
	let first = lines.shift() || '';
	const at = first.lastIndexOf(' @ ');
	if (at >= 0) { set.item = first.slice(at + 3).trim(); first = first.slice(0, at).trim(); }
	const g = /\s\((M|F)\)$/.exec(first);
	if (g) { set.gender = g[1]; first = first.slice(0, g.index).trim(); }
	const ns = /^(.*?)\s*\(([^()]+)\)$/.exec(first);
	if (ns) { set.nick = ns[1].trim(); set.species = ns[2].trim(); } else set.species = first;
	for (const line of lines) {
		if (line.startsWith('Ability:')) {
			// "Ability: A / B" (sets con slashes): se puede elegir cualquiera.
			set.abilities = line.slice(8).split('/').map(a => a.trim()).filter(Boolean);
			set.ability = set.abilities[0] || '';
		}
		else if (line.startsWith('EVs:')) set.evs = parseSpread(line.slice(4));
		else if (line.startsWith('IVs:')) set.ivs = parseSpread(line.slice(4));
		else if (line.startsWith('Level:')) set.level = Number(line.slice(6)) || 100;
		else if (line.startsWith('Happiness:')) set.happiness = Number(line.slice(10));
		else if (line.startsWith('Tera Type:')) set.teraType = line.slice(10).trim();
		else if (line.startsWith('Shiny:')) set.shiny = /yes/i.test(line);
		else if (/ Nature$/.test(line)) set.nature = line.replace(/ Nature$/, '').trim();
		else if (line.startsWith('-')) {
			set.moves.push(line.slice(1).split('/').map(m => m.trim()).filter(Boolean));
		}
	}
	return set;
}

function convert(s) {
	const p = parsePaste(s.text);
	const custom = s.custom || null;
	const out = {
		name: s.name,
		species: s.species || p.species,
		item: p.item || '',
		ability: rename(p.ability || ''),
		moves: p.moves.map(options => options.map(rename)),
		approved: !!s.approved,
		nature: p.nature || 'Serious',
		evs: Object.assign({ hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, p.evs || {}),
		ivs: Object.assign({ hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }, p.ivs || {}),
		gender: p.gender || '',
		tier: s.tier || null,
		mode: s.mode,
		description: s.description || '',
	};
	if (p.level && p.level !== 100) out.level = Math.min(100, Math.max(1, Math.floor(p.level)));
	if (p.shiny) out.shiny = true;
	// (Frustration y Return: sin poner es 255.)
	if (p.happiness >= 0 && p.happiness < 255) out.happiness = Math.floor(p.happiness);
	// "@ Life Orb / Loaded Dice": se puede elegir cualquiera.
	const items = out.item.split(' / ').map(i => i.trim()).filter(Boolean);
	if (items.length > 1) Object.assign(out, { item: items[0], items });
	if (p.abilities && p.abilities.length > 1) out.abilities = p.abilities.map(rename);
	if (s.types && s.origTypes && s.types.join('/') !== s.origTypes.join('/')) out.types = s.types;
	// La Verdad (#Grillo»): el formulario no tiene el tipo Luz, lo dice su explicación.
	if (toID(custom?.name) === 'laverdad') out.types = ['Light'];
	if (s.stats && Array.isArray(s.stats.base) && s.stats.base.length === 6) {
		out.baseStats = Object.fromEntries(STATS.map((k, i) => [k, Number(s.stats.base[i])]));
	}
	// Lo que enseña la tarjeta del set en La cocina (comando /ssb).
	out.card = {
		text: String(s.text || ''),
		approvalNumber: s.approvalNumber || null,
		origTypes: s.origTypes || [],
		statsLine: s.stats?.line ? s.stats.line.replace(/ \(era [^)]*\)/g, '') : null,
		custom: custom ? { kind: custom.kind, name: custom.name, line: custom.line || null } : null,
		customAbilityName: s.customAbility?.name || null,
		abilityDescription: s.abilityDescription || '',
	};
	if (custom?.kind === 'move') out.customMove = rename(custom.name);
	if (custom?.kind === 'ability') out.customAbility = rename(custom.name);
	if (s.customAbility?.name) out.customAbility = rename(s.customAbility.name);
	return out;
}

async function main() {
	const args = process.argv.slice(2);
	const approvedOnly = args.includes('--approved-only');
	const file = args.find(a => !a.startsWith('--'));
	const data = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : await (await fetch(API)).json();
	if (!Array.isArray(data.approved)) throw new Error('Respuesta inesperada de la API (falta "approved").');
	const sent = approvedOnly ? data.approved : [...data.approved, ...(data.pending || [])];
	const sets = sent.filter(s => !LEFT_OUT.includes(toID(s.name))).map(convert);
	const names = new Set();
	for (const s of sets) {
		const id = toID(s.name);
		if (!id || names.has(id)) throw new Error(`Nombre de set vacío o repetido: ${s.name}`);
		names.add(id);
	}
	const body = `// GENERADO por tools/ssbx/sync-cocina.js a partir de ${API}\n` +
		`// No lo edites a mano: vuelve a ejecutar el script.\n` +
		`import type { SSBXSet } from './types';\n\n` +
		`export const ssbxSets: SSBXSet[] = ${JSON.stringify(sets, null, '\t')};\n`;
	fs.writeFileSync(path.join(MOD, 'sets.ts'), body);
	const nApproved = sets.filter(s => s.approved).length;
	console.log(`sets.ts: ${sets.length} sets (${nApproved} aprobados, ${sets.length - nApproved} pendientes).`);

	// Aviso de customs sin programar
	const moves = fs.readFileSync(path.join(MOD, 'moves.ts'), 'utf8');
	const abilities = fs.readFileSync(path.join(MOD, 'abilities.ts'), 'utf8');
	// La clave puede ir entre comillas (ids que empiezan por número, como '1000goles').
	const coded = (file, id) => [`\t${id}: {`, `\t'${id}': {`, `\t"${id}": {`].some(k => file.includes(k));
	for (const s of sets) {
		if (s.customMove && !coded(moves, toID(s.customMove))) {
			console.log(`FALTA programar el movimiento "${s.customMove}" (${s.name}) en moves.ts: ${s.description}`);
		}
		if (s.customAbility && !coded(abilities, toID(s.customAbility))) {
			console.log(`FALTA programar la habilidad "${s.customAbility}" (${s.name}) en abilities.ts: ${s.description}`);
		}
	}
	// Y los que no tienen su efecto en la calculadora de la web.
	const calc = path.resolve(__dirname, '../../../../SSB testing/calc/js/ssbx_engine.js');
	if (!fs.existsSync(calc)) return;
	const engine = fs.readFileSync(calc, 'utf8');
	const plain = name => toID(String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
	for (const s of sets) {
		for (const name of [s.customMove, s.customAbility]) {
			if (!name || engine.includes(`\t\t${plain(name)}: {`)) continue;
			console.log(`FALTA el efecto de "${name}" (${s.name}) en la calculadora: calc/js/ssbx_engine.js`);
		}
	}
}

main().catch(e => { console.error(e.message || e); process.exit(1); });
