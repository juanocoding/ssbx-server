/**
 * SSB X: convierte los sets de La cocina del SSB (respuesta de /api/sets?approved=1) al formato del servidor (types.ts).
 * Lo usan tools/ssbx/sync-cocina.js (genera sets.ts, para subirlo a GitHub) y el comando /ssbxsync del chat (deja los sets
 * en config/ssbx-cocina.json, sin compilar ni reiniciar).
 */
'use strict';

const API = 'https://la-cocina-del-ssb.vercel.app/api/sets?approved=1';
const toID = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
/** Customs que en La cocina llevan (o no) tilde y aquí al revés: la tilde cambia el id. */
const RENAMES = {
	lamaldiciondeahmedadil: 'La Maldición de Ahmed Adil',
	antihroe: 'Antiheroe',
	vaporizacin: 'Vaporizacion',
};
/** Sets enviados que de momento no entran en el servidor (nombre sin símbolos). */
const LEFT_OUT = [];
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
	if (custom?.kind === 'move') {
		out.customMove = rename(custom.name);
		// Potencia, precisión y PP que tiene en La cocina (scripts.ts los aplica; "Variable" o sin potencia, la del código).
		const data = Object.fromEntries(['bp', 'acc', 'pp'].map(key => [key, custom.move?.[key]])
			.filter(([, value]) => typeof value === 'number' && value >= 0 && value <= 300));
		if (Object.keys(data).length) out.customData = data;
	}
	if (custom?.kind === 'ability') out.customAbility = rename(custom.name);
	if (s.customAbility?.name) out.customAbility = rename(s.customAbility.name);
	return out;
}

/** Todos los sets de la respuesta, en el orden de La cocina. Falla si algo no cuadra (nombres vacíos o repetidos). */
function convertAll(data, approvedOnly = false) {
	if (!Array.isArray(data?.approved)) throw new Error('Respuesta inesperada de la API (falta "approved").');
	const sent = approvedOnly ? data.approved : [...data.approved, ...(data.pending || [])];
	if (!data.approved.length || sent.length > 500) throw new Error(`Respuesta inesperada de la API (${sent.length} sets).`);
	const sets = sent.filter(s => !LEFT_OUT.includes(toID(s.name))).map(convert);
	const names = new Set();
	for (const s of sets) {
		const id = toID(s.name);
		if (!id || names.has(id)) throw new Error(`Nombre de set vacío o repetido: ${s.name}`);
		names.add(id);
	}
	return sets;
}

module.exports = { API, toID, convertAll };
