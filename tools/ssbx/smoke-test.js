'use strict';
// Prueba rápida del mod ssbx: valida el paste de La cocina y juega combates aleatorios.
const { Dex, TeamValidator, Teams, BattleStream, getPlayerStreams } = require('../../dist/sim');
const { RandomPlayerAI } = require('../../dist/sim/tools/random-player-ai');
const { ssbxSets } = require('../../dist/data/mods/gen9ssbx/sets');

const dex = Dex.mod('gen9ssbx');
for (const id of ['novemberrain', 'planning']) console.log(id, dex.abilities.get(id).exists);
for (const id of ['newworld', 'patitamaosa']) console.log(id, dex.moves.get(id).exists);

// Paste como el de la web (con slashes resueltos a la primera opción)
const paste = ssbxSets.map(s => `${s.name} (${s.species}) @ ${s.item}\nAbility: ${s.ability}\n${s.nature} Nature\n` +
	s.moves.map(o => `- ${o[0]}`).join('\n')).join('\n\n');
const team = Teams.import(paste);
const v = TeamValidator.get('gen9ssbx');
console.log('Validación paste:', v.validateTeam(team) || 'OK');
const bad = Teams.import('Ngolatria (Lilligant) @ Leftovers\nAbility: November Rain\n- Grass Knot\n- Recover\n- Weather Ball\n- Sticky Web');
console.log('Set ilegal:', v.validateTeam(bad));

const log = [];
async function play(format, p1team, p2team) {
	const streams = getPlayerStreams(new BattleStream());
	const p1 = new RandomPlayerAI(streams.p1); const p2 = new RandomPlayerAI(streams.p2);
	void p1.start(); void p2.start();
	let out = '';
	const reading = (async () => { for await (const chunk of streams.omniscient) out += chunk + '\n'; })();
	void streams.omniscient.write(`>start ${JSON.stringify({ formatid: format })}\n` +
		`>player p1 ${JSON.stringify({ name: 'A', team: p1team })}\n>player p2 ${JSON.stringify({ name: 'B', team: p2team })}`);
	await reading;
	return out;
}
(async () => {
	let all = '';
	for (let i = 0; i < 30; i++) all += await play('gen9ssbxrandombattle');
	const packed = Teams.pack(team);
	for (let i = 0; i < 30; i++) all += await play('gen9ssbx', packed, packed);
	const count = re => (all.match(re) || []).length;
	console.log('combates terminados:', count(/\|win\|/g), 'errores:', count(/\|error\|/g));
	console.log('New World usado:', count(/\|move\|[^|]+\|New World/g), 'Patita:', count(/\|move\|[^|]+\|Patita/g));
	console.log('Lluvia pesada:', count(/-weather\|PrimordialSea\|\[from\] ability: November Rain/g), 'fin lluvia:', count(/-weather\|none/g));
	console.log('Planning:', count(/-boost\|p\da: Seven7h\|def/g), 'Seven7h estado:', count(/\|move\|p\da: Seven7h\|(Recover|Spiky Shield)/g), 'typechange Shaymin:', count(/typechange\|Grass\/Rock/g));
	const err = all.split('\n').filter(l => /error|crash|TypeError/i.test(l)).slice(0, 5);
	if (err.length) console.log(err.join('\n'));
})();
