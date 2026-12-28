'use strict';
// Prueba rápida del mod ssbx: comprueba que todos los customs existen, valida pastes de La cocina y juega
// combates aleatorios (Random Battle individual y dobles, Time Machine, equipos de 6 sets al azar y las tiers de los torneos).
// Uso: node tools/ssbx/smoke-test.js [combates]
const { Dex, TeamValidator, Teams, BattleStream, getPlayerStreams, PRNG } = require('../../dist/sim');
const { RandomPlayerAI } = require('../../dist/sim/tools/random-player-ai');
const { ssbxSets } = require('../../dist/data/mods/gen9ssbx/sets');
const { SSBX_TIERS } = require('../../dist/data/mods/gen9ssbx/tiers');

const N = Number(process.argv[2]) || 60;
const dex = Dex.mod('gen9ssbx');
const missing = [];
for (const s of ssbxSets) {
	if (s.customMove && !dex.moves.get(s.customMove).exists) missing.push(`movimiento ${s.customMove} (${s.name})`);
	for (const a of s.abilities || [s.ability]) if (!dex.abilities.get(a).exists) missing.push(`habilidad ${a} (${s.name})`);
	for (const options of s.moves) for (const m of options) if (!dex.moves.get(m).exists) missing.push(`movimiento ${m} (${s.name})`);
	if (!dex.species.get(s.species).exists) missing.push(`especie ${s.species} (${s.name})`);
}
console.log(`${ssbxSets.length} sets.`, missing.length ? 'FALTAN: ' + missing.join(', ') : 'Todo existe en el dex.');

const prng = new PRNG([7, 7, 7, 7]);
const randomSets = () => { const pool = ssbxSets.slice(); prng.shuffle(pool); return pool.slice(0, 6); };
const spread = (stats, skip) => Object.entries(stats || {}).filter(([, v]) => v !== skip)
	.map(([k, v]) => `${v} ${{ hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' }[k]}`).join(' / ');
const paste = sets => sets.map(s => `${s.name} (${s.species}) @ ${s.item}\nAbility: ${s.ability}\n` +
	(s.level ? `Level: ${s.level}\n` : '') + (spread(s.evs, 0) ? `EVs: ${spread(s.evs, 0)}\n` : '') + (spread(s.ivs, 31) ? `IVs: ${spread(s.ivs, 31)}\n` : '') +
	(s.nature ? `${s.nature} Nature\n` : '') + s.moves.map(o => `- ${o[0]}`).join('\n')).join('\n\n');
const v = TeamValidator.get('gen9ssbx');
let invalid = 0;
for (let i = 0; i < 20; i++) {
	const problems = v.validateTeam(Teams.import(Teams.export(Teams.generate('gen9ssbxrandombattle'))));
	if (problems) { invalid++; console.log('Validación:', problems.join(' | ')); }
}
console.log('Pastes válidos:', 20 - invalid, 'de 20');
const bad = Teams.import('Ngolatria (Lilligant) @ Leftovers\nAbility: November Rain\n- Grass Knot\n- Recover\n- Weather Ball\n- Sticky Web');
console.log('Set ilegal rechazado:', !!v.validateTeam(bad));

/** Un error de elección de la IA no tira el test: se apunta con el final del log del combate. */
class TolerantAI extends RandomPlayerAI {
	receiveError(error) { this.errors.push(error.message); }
}
const problems = [];
async function play(format, p1team, p2team) {
	const streams = getPlayerStreams(new BattleStream());
	const p1 = new TolerantAI(streams.p1); const p2 = new TolerantAI(streams.p2);
	p1.errors = []; p2.errors = [];
	void p1.start(); void p2.start();
	let out = '';
	const reading = (async () => { for await (const chunk of streams.omniscient) out += chunk + '\n'; })();
	void streams.omniscient.write(`>start ${JSON.stringify({ formatid: format })}\n` +
		`>player p1 ${JSON.stringify({ name: 'A', team: p1team })}\n>player p2 ${JSON.stringify({ name: 'B', team: p2team })}`);
	const timeout = new Promise(resolve => setTimeout(() => resolve('timeout'), 20000));
	if (await Promise.race([reading, timeout]) === 'timeout') {
		problems.push({ error: 'combate atascado', log: out.split('\n').slice(-30).join('\n') });
		void streams.omniscient.writeEnd();
	}
	const errors = [...p1.errors, ...p2.errors];
	if (errors.length) problems.push({ error: errors[0], log: out.split('\n').slice(-30).join('\n') });
	return out;
}
(async () => {
	let all = '';
	for (let i = 0; i < N / 2; i++) all += await play(i % 2 ? 'gen9ssbxtimemachinecc1v1' : 'gen9ssbxtimemachinerandombattle');
	for (let i = 0; i < N / 2; i++) all += await play('gen9ssbxrandombattle');
	for (let i = 0; i < N / 2; i++) all += await play('gen9ssbxdoublesrandombattle');
	for (let i = 0; i < N / 2; i++) {
		all += await play('gen9ssbx', Teams.pack(Teams.import(paste(randomSets()))), Teams.pack(Teams.import(paste(randomSets()))));
	}
	// Las tiers de los torneos: 4 combates de cada una como mínimo.
	const tiers = Object.keys(SSBX_TIERS);
	const each = Math.max(4, Math.ceil(N / 2 / tiers.length));
	for (const id of tiers) {
		for (let i = 0; i < each; i++) all += await play(`gen9ssbx${id}`, Teams.pack(Teams.import(paste(randomSets()))), Teams.pack(Teams.import(paste(randomSets()))));
	}
	const count = re => (all.match(re) || []).length;
	console.log('combates terminados:', count(/^\|(win\||tie$)/gm), 'de', N / 2 * 4 + each * tiers.length, '· errores del simulador:', count(/\|error\|/g),
		'· problemas:', problems.length);
	const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const used = [];
	for (const s of ssbxSets) {
		if (s.customMove) used.push(`${s.customMove}=${count(new RegExp(`\\|move\\|[^|]+\\|${esc(s.customMove)}\\|`, 'g'))}`);
		if (s.customAbility) used.push(`${s.customAbility}=${count(new RegExp(`ability: ${esc(s.customAbility)}`, 'gi'))}`);
	}
	console.log('Customs vistos:', used.join(', '));
	for (const p of problems.slice(0, 3)) console.log('\n### ' + p.error + '\n' + p.log);
	const err = all.split('\n').filter(l => /\|error\||crash|TypeError/i.test(l)).slice(0, 8);
	if (err.length) console.log(err.join('\n'));
	process.exit(0);
})();
