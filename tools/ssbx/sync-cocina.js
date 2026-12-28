#!/usr/bin/env node
/**
 * SSB X: trae los sets ENVIADOS a La cocina del SSB (aprobados y pendientes) y genera
 * data/mods/gen9ssbx/sets.ts. Los pendientes se marcan con approved: false.
 *
 *   node tools/ssbx/sync-cocina.js                 (descarga de la web)
 *   node tools/ssbx/sync-cocina.js fichero.json    (usa un JSON ya descargado)
 *   node tools/ssbx/sync-cocina.js --approved-only (solo los aprobados)
 *
 * Después: `node build`, subirlo a GitHub y actualizar la VM. Si solo cambian sets, tiers o textos no hace falta nada de
 * esto: /ssbxsync en el chat trae lo de La cocina sin reiniciar.
 * Las mecánicas custom (movimientos y habilidades) se programan a mano en
 * data/mods/gen9ssbx/moves.ts y abilities.ts: este script avisa de las que faltan.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { API, toID, convertAll } = require('./cocina');

const MOD = path.resolve(__dirname, '../../data/mods/gen9ssbx');
async function main() {
	const args = process.argv.slice(2);
	const approvedOnly = args.includes('--approved-only');
	const file = args.find(a => !a.startsWith('--'));
	const data = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : await (await fetch(API)).json();
	const sets = convertAll(data, approvedOnly);
	const body = `// GENERADO por tools/ssbx/sync-cocina.js a partir de ${API}\n` +
		`// No lo edites a mano: vuelve a ejecutar el script.\n` +
		`import { syncedSets } from './synced-sets';\n` +
		`import type { SSBXSet } from './types';\n\n` +
		`/** Cuándo se generaron. Si /ssbxsync ha traído unos más nuevos, mandan esos. */\n` +
		`export const generatedAt = '${new Date().toISOString()}';\n\n` +
		`const generated: SSBXSet[] = ${JSON.stringify(sets, null, '\t')};\n\n` +
		`export const ssbxSets: SSBXSet[] = syncedSets(generatedAt) || generated;\n`;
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
