#!/usr/bin/env node
/**
 * SSB X: escribe los sets de Time Machine (data/mods/gen9ssbx/timemachine-sets.ts) en formato pokepaste para la calculadora de
 * La cocina (calc/ssbx/timemachine.txt). Hay que repetirlo, y subir la web, cada vez que cambien con sync-timemachine.js.
 *
 *   node tools/ssbx/timemachine-calc.js [fichero de salida]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const FROM = path.resolve(__dirname, '../../data/mods/gen9ssbx/timemachine-sets.ts');
const OUT = process.argv[2] || path.resolve(__dirname, '../../../../SSB testing/calc/ssbx/timemachine.txt');
const LABELS = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
/** Los que tienen varios repartos salen una vez por reparto, con la stat a la que va. */
const ROLES = { atk: 'Ataque', def: 'Defensa', spa: 'At. Esp.', spd: 'Def. Esp.', spe: 'Velocidad' };

const spread = (stats, skip) => Object.keys(LABELS).filter(s => stats[s] !== skip).map(s => `${stats[s]} ${LABELS[s]}`).join(' / ');
function toPaste(s, i) {
	const evs = s.evs[i];
	const role = Object.keys(ROLES).reduce((a, b) => (evs[b] > evs[a] ? b : a));
	const name = s.evs.length > 1 ? `${s.name} · ${ROLES[role]}` : s.name;
	// La naturaleza de cada reparto, la primera.
	const natures = s.natures.length === s.evs.length ? [s.natures[i], ...s.natures.filter((_, n) => n !== i)] : s.natures;
	const move = m => (m === 'Hidden Power' && s.hpType ? `${m} ${s.hpType}` : m);
	const evText = spread(evs, 0), ivText = spread(s.ivs, 31);
	return [
		`${name} (${s.species})${s.gender === 'M' || s.gender === 'F' ? ` (${s.gender})` : ''}${s.items[0] ? ` @ ${s.items.join(' / ')}` : ''}`,
		`Ability: ${s.abilities.join(' / ')}`,
		s.level && `Level: ${s.level}`,
		s.happiness !== undefined && `Happiness: ${s.happiness}`,
		s.teraTypes && `Tera Type: ${s.teraTypes.join(' / ')}`,
		evText && `EVs: ${evText}`,
		`${natures.join(' / ')} Nature`,
		ivText && `IVs: ${ivText}`,
		...s.moves.map(options => `- ${options.map(move).join(' / ')}`),
	].filter(Boolean).join('\n');
}

const sets = fs.readFileSync(FROM, 'utf8').split('\n').filter(l => l.startsWith('\t{')).map(l => JSON.parse(l.trim().replace(/,$/, '')));
fs.writeFileSync(OUT, sets.flatMap(s => s.evs.map((_, i) => toPaste(s, i))).join('\n\n') + '\n');
console.log(`${path.basename(OUT)}: ${sets.length} sets.`);
