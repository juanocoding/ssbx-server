#!/usr/bin/env node
/**
 * SSB X: Time Machine. Descarga el paste con los sets de SSB anteriores y genera data/mods/gen9ssbx/timemachine-sets.ts.
 * No hay customs: todo tiene que existir en Showdown (si algo no existe, avisa y no escribe nada).
 *
 *   node tools/ssbx/sync-timemachine.js                (descarga el paste de PASTE)
 *   node tools/ssbx/sync-timemachine.js <enlace|fichero.txt>
 *
 * Necesita el servidor compilado (node build) para comprobar los nombres. Después: `node build` y reiniciar.
 * Las "/" (objeto, habilidad, movimientos, naturaleza, Tera) y las líneas EVs repetidas se guardan como opciones: el
 * combate elige una al azar (ver randomTimeMachineTeam en random-teams.ts).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { Dex } = require('../../dist/sim');

const PASTE = 'https://pokepast.es/cc33ae37f9601a2a';
const OUT = path.resolve(__dirname, '../../data/mods/gen9ssbx/timemachine-sets.ts');
/** Líneas del paste mal escritas → lo que quieren decir. */
const TYPOS = { '- junglehealingwish': '- Jungle Healing / Wish' };
const dex = Dex.mod('gen9');
const toID = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const STATS = { hp: 'hp', atk: 'atk', def: 'def', spa: 'spa', spd: 'spd', spe: 'spe' };
/** Líneas del paste copiadas de Champions: todo va a nivel 100, como en Gen 9 Custom Game. */
const CHAMPIONS_LEVEL = 50;
const options = text => text.split('/').map(t => t.trim()).filter(Boolean);

function spread(text, fill, problems) {
	const out = { hp: fill, atk: fill, def: fill, spa: fill, spd: fill, spe: fill };
	for (const part of options(text)) {
		const m = /^(\d+)\s*([A-Za-z]+)$/.exec(part);
		const stat = m && STATS[toID(m[2])];
		if (!stat) problems.push(`reparto raro: "${part}"`);
		else out[stat] = Number(m[1]);
	}
	return out;
}

/**
 * Champions reparte 66 puntos (32 como mucho en cada stat) en vez de EVs. Cada punto es uno de stat, así que n puntos son
 * 8n - 4 EVs (32 → 252). Si se pasa de 508, lo que sobra se quita de la stat con menos puntos.
 */
function fromChampions(evs) {
	const used = Object.keys(evs).filter(s => evs[s]);
	const total = used.reduce((sum, s) => sum + evs[s], 0);
	if (!total || total > 66 || used.some(s => evs[s] > 32)) return evs;
	const out = { ...evs };
	for (const s of used) out[s] = evs[s] * 8 - 4;
	const extra = used.reduce((sum, s) => sum + out[s], 0) - 508;
	if (extra > 0) {
		const least = used.reduce((a, b) => (evs[b] < evs[a] ? b : a));
		out[least] = Math.max(0, out[least] - extra);
	}
	return out;
}

function parse(block) {
	const lines = block.split('\n').map(l => l.trim()).filter(Boolean).map(l => TYPOS[l] || l);
	const problems = [];
	/** Nombre oficial de cada opción (avisa de las que no existen en Showdown). */
	const named = (kind, list) => list.map(name => {
		const entry = dex[kind].get(name);
		if (!entry.exists || entry.isNonstandard === 'Custom') problems.push(`no existe en ${kind}: "${name}"`);
		return entry.name;
	});
	const set = {
		name: '', species: '', items: [''], abilities: [''], moves: [], natures: ['Serious'], evs: [],
		ivs: spread('', 31, problems), gender: '',
	};
	let first = lines.shift();
	const at = first.lastIndexOf(' @ ');
	if (at >= 0) {
		set.items = named('items', options(first.slice(at + 3)));
		first = first.slice(0, at).trim();
	}
	const gender = /\s\((M|F|N)\)$/.exec(first);
	if (gender) {
		set.gender = gender[1];
		first = first.slice(0, gender.index).trim();
	}
	const nick = /^(.*\S)\s*\(([^()]+)\)$/.exec(first);
	set.species = named('species', [nick ? nick[2].trim() : first])[0];
	// Sin caracteres que rompan el protocolo del simulador ni invisibles.
	set.name = (nick ? nick[1] : set.species).replace(/[|,[\]]|\p{Cf}|\p{Co}|\p{Cn}/gu, '').trim().slice(0, 18).trim() || set.species;
	for (const line of lines) {
		const colon = line.indexOf(':');
		const key = colon > 0 ? line.slice(0, colon) : '';
		const value = line.slice(colon + 1).trim();
		if (line.startsWith('-')) set.moves.push(named('moves', options(line.slice(1))));
		else if (key === 'Ability') set.abilities = named('abilities', options(value));
		else if (key === 'EVs') set.evs.push(fromChampions(spread(value, 0, problems)));
		else if (key === 'IVs') set.ivs = spread(value, 31, problems);
		else if (key === 'Level' && Number(value) === CHAMPIONS_LEVEL) continue;
		else if (key === 'Level') set.level = Number(value);
		else if (key === 'Happiness') set.happiness = Number(value);
		else if (key === 'Shiny') set.shiny = /yes/i.test(value);
		else if (key === 'Tera Type') set.teraTypes = named('types', options(value));
		else if (key === 'Hidden Power') set.hpType = named('types', [value])[0];
		else if (/ Nature$/.test(line)) set.natures = named('natures', options(line.replace(/ Nature$/, '')));
		else problems.push(`línea desconocida: "${line}"`);
	}
	if (!set.evs.length) set.evs.push(spread('', 0, problems));
	if (!set.moves.length || set.moves.length > 4) problems.push(`${set.moves.length} movimientos`);
	return { set, problems };
}

async function main() {
	const from = process.argv[2] || PASTE;
	let text;
	if (/^https:\/\/pokepast\.es\//.test(from)) {
		const res = await fetch(from.replace(/\/(raw)?$/, '') + '/raw');
		if (!res.ok) throw new Error(`pokepast.es ha contestado ${res.status}`);
		text = await res.text();
	} else {
		text = fs.readFileSync(from, 'utf8');
	}
	const parsed = text.replace(/\r/g, '').split(/\n[ \t]*\n/).filter(b => b.trim()).map(parse);
	const bad = parsed.filter(p => p.problems.length);
	for (const p of bad) console.log(`${p.set.name} (${p.set.species}): ${p.problems.join(' · ')}`);
	if (bad.length) throw new Error(`${bad.length} sets con problemas: no he escrito nada.`);
	const sets = parsed.map(p => p.set);
	fs.writeFileSync(OUT, `// GENERADO por tools/ssbx/sync-timemachine.js a partir de ${PASTE}\n` +
		`// No lo edites a mano: vuelve a ejecutar el script.\n` +
		`import type { TimeMachineSet } from './types';\n\n` +
		`export const timeMachineSets: TimeMachineSet[] = [\n${sets.map(s => `\t${JSON.stringify(s)},\n`).join('')}];\n`);
	console.log(`timemachine-sets.ts: ${sets.length} sets.`);
}

main().catch(e => { console.error(e.message || e); process.exit(1); });
