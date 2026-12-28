'use strict';
/**
 * Comprueba las tiers del evento (data/mods/gen9ssbx/tiers.ts):
 * - que La cocina (index.html y js/ssb-customs.js) deja fuera a los mismos Pokémon que el servidor cada día;
 * - que cada tier se puede jugar (salen equipos legales) y rechaza los ilegales;
 * - que los equipos de Random Battle cumplen la clásica de La cocina.
 * Uso: node tools/ssbx/test-tiers.js [carpeta de La cocina]   (antes, node build)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { Dex, Teams, TeamValidator } = require('../../dist/sim');
const { ssbxSets } = require('../../dist/data/mods/gen9ssbx/sets');
const T = require('../../dist/data/mods/gen9ssbx/tiers');

const WEB = process.argv[2] || path.join(__dirname, '../../../../SSB testing');
const dex = Dex.mod('gen9ssbx');
const toID = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
let bad = 0;
const check = (ok, text) => { if (!ok) bad++; console.log(ok ? 'OK ' : 'MAL', text); };

/** El código de la página, con un navegador de mentira y los datos del servidor en lugar de los de Showdown. */
function cocina() {
	const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
	const code = html.slice(html.lastIndexOf('<script>') + 8, html.lastIndexOf('</script>'));
	const el = () => new Proxy(() => {}, {
		get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === 'value' ? 'classic' : el()), apply: () => el(), set: () => true,
	});
	const approved = ssbxSets.map(s => ({
		name: s.name, species: s.species, types: s.types || dex.species.get(s.species).types,
		custom: s.customMove ? { kind: 'move', name: s.customMove, move: { category: dex.moves.get(s.customMove).category } } : null,
	}));
	const ctx = {
		document: { getElementById: el, querySelector: el, querySelectorAll: () => [] }, localStorage: { getItem: () => null, setItem() {} },
		location: { hash: '' }, navigator: {}, setTimeout, console, addEventListener() {}, scrollTo() {},
		fetch: url => Promise.resolve({ ok: String(url).includes('/api/sets'), json: () => Promise.resolve({ approved }) }),
	};
	ctx.window = ctx;
	vm.createContext(ctx);
	for (const f of ['js/ranking.js', 'js/ssb-customs.js']) vm.runInContext(fs.readFileSync(path.join(WEB, f), 'utf8'), ctx);
	vm.runInContext(code + '\n;window.X = { PASTE_RESTRICTIONS, applyRestriction, SHOWDOWN_DATA, loadSSBCustoms, isValidTeam, hazardRoles, FORMATS };', ctx);
	const { X } = ctx;
	X.SHOWDOWN_DATA.pokedex = Object.fromEntries(Dex.species.all().map(s => [s.id, { num: s.num, types: s.types, weightkg: s.weightkg }]));
	X.SHOWDOWN_DATA.moves = Object.fromEntries(Dex.moves.all().map(m => [m.id, { category: m.category }]));
	return X;
}
/** Un set de La cocina como lo lee la página de su paste. */
const parsed = s => ({
	species: s.species, nickname: s.name, item: (s.items || [s.item]).join(' / ') || null,
	fields: [['Ability', (s.abilities || [s.ability]).join(' / ')]], moves: s.moves.map(o => o.join(' / ')), raw: s.name,
});

const IDS = { norecovery: 'norecovery', cleanfield: 'cleanfield', nopivot: 'nopivot', aggressive: 'aggressivemons', weight: 'bajandodepeso',
	genpar: 'genpar', careful: 'muchocuidado', genimpar: 'genimpar' };

(async () => {
	const X = cocina();
	await X.loadSSBCustoms();
	check(Object.keys(X.PASTE_RESTRICTIONS).join() === Object.keys(IDS).join(), 'las restricciones de La cocina son las del calendario');
	const approved = ssbxSets.filter(s => s.approved);
	for (const [web, id] of Object.entries(IDS)) {
		const diff = [], out = [];
		for (const s of approved) {
			const w = X.applyRestriction(parsed(s), X.PASTE_RESTRICTIONS[web]);
			const mine = T.setReasons(s, id, dex);
			if (mine.length) out.push(`${s.species} (${mine.join(', ')})`);
			if (w.allowed !== !mine.length) diff.push(`${s.species}: web ${w.allowed ? 'sí' : w.reasons.join('/')}, servidor ${mine.join('/') || 'sí'}`);
		}
		check(!diff.length, `${id}: ${approved.length - out.length} permitidos, ${out.length} fuera ${diff.join(' · ')}`);
		if (process.env.LISTA) console.log('    ' + out.join('; '));
	}

	// Equipos al azar de cada tier contra el validador de verdad.
	const pick = list => list[Math.floor(Math.random() * list.length)];
	const gen = Teams.getGenerator('gen9ssbxrandombattle');
	const legalTeam = id => {
		const tier = T.SSBX_TIERS[id] || T.SUPER_RANK_BROS;
		const pool = approved.filter(s => s.tier && !T.setReasons(s, id, dex).length);
		for (let i = 0; i < 200000; i++) {
			const team = [...(tier.team === 'classic' ? pick(['SABBCD', 'AABBCC']) : tier.team === 'uu' ? 'BBBBCD' : 'SAAAAB')]
				.map(l => pick(pool.filter(s => s.tier[0] === l))).filter(Boolean);
			if (!T.teamProblems(team, tier.team, dex).length) return team;
		}
		return null;
	};
	// (Si el set tiene opciones, una que valga ese día.)
	const toSets = (team, id = '') => team.map(s => {
		let set;
		for (let i = 0; i < 50; i++) {
			set = gen.toPokemonSet(s);
			if (!T.concreteReasons({ set: s, ...set }, id, dex).length) break;
		}
		return set;
	});
	for (const id of ['', ...Object.keys(T.SSBX_TIERS)]) {
		const v = TeamValidator.get(`gen9ssbx${id}`);
		const team = legalTeam(id);
		const problems = team ? v.validateTeam(toSets(team, id)) : ['no sale ningún equipo'];
		check(!problems, `gen9ssbx${id}: ${v.format.name}, equipo legal ${problems ? problems.join(' | ') : 'aceptado'}`);
		const banned = id && T.bannedSets(id, dex);
		if (team && banned?.length) {
			const wrong = [...team.slice(1), pick(banned).set];
			const p = v.validateTeam(toSets(wrong));
			check(p?.some(t => t.includes('no se puede usar en')), `  y rechaza a ${wrong[5].species}: ${p?.[0]}`);
		}
	}
	const v = TeamValidator.get('gen9ssbx');
	const byTier = t => approved.filter(s => s.tier === t);
	const rejects = (team, re, text) => { const p = v.validateTeam(toSets(team)); check(p?.some(x => re.test(x)), `${text}: ${p?.join(' | ')}`); };
	rejects([...byTier('S').slice(0, 1), ...byTier('A').slice(0, 1), ...byTier('B+').slice(0, 2), ...byTier('C+').slice(0, 1), ...byTier('D').slice(0, 1)], /suma 33/, '33 puntos');
	rejects([...byTier('S').slice(0, 1), ...byTier('A+').slice(0, 1), ...byTier('B-').slice(0, 2), ...byTier('C-').slice(0, 1), ...byTier('D').slice(0, 1)], /S y un A\+/, 'S con A+');
	rejects(byTier('D').slice(0, 3), /6 Pokémon/, 'solo 3 Pokémon');
	const low = [...byTier('A-').slice(0, 2), ...byTier('B-').slice(0, 2), ...byTier('C-').slice(0, 2)];
	check(!v.validateTeam(toSets(low)), 'un equipo de 24 puntos vale (sin mínimo)');
	// Sin estructura fija: vale llevar más tiers bajas, pero no más de 2 entre S y A. (Los de menos puntos de cada letra.)
	const ofLetters = letters => {
		const team = [];
		for (const l of letters) {
			team.push(approved.filter(s => s.tier?.[0] === l && !team.some(t => dex.species.get(t.species).baseSpecies === dex.species.get(s.species).baseSpecies))
				.sort((a, b) => T.TIER_POINTS[a.tier] - T.TIER_POINTS[b.tier])[0]);
		}
		return team.every(Boolean) ? team : null; // (puede que no haya tantos de una letra)
	};
	for (const id of ['gen9ssbx', 'gen9ssbxvgc']) {
		for (const letters of ['SABBCD', 'AABBCC', 'SABCCD', 'SACCCD', 'SCCCCD', 'SDDDDD', 'AACCCC', 'ABCCDD', 'BBCCCC', 'CCCCCC', 'DDDDDD']) {
			const team = ofLetters(letters);
			if (!team) { console.log(`--  no hay sets para ${letters}`); continue; }
			const p = TeamValidator.get(id).validateTeam(toSets(team));
			check(!p, `${id}: ${letters} vale ${p ? p.join(' | ') : ''}`);
		}
		for (const letters of ['AAACCC', 'AAADDD', 'SAACCD', 'SAADDD', 'AAAAAA']) {
			const team = ofLetters(letters);
			if (!team) { console.log(`--  no hay sets para ${letters}`); continue; }
			const p = TeamValidator.get(id).validateTeam(toSets(team));
			check(p?.some(x => /entre S y A/.test(x)), `${id}: ${letters} no vale: ${p?.join(' | ')}`);
		}
	}
	rejects(ofLetters('SABCCC'), /tienes que llevar un D/, 'S sin D');

	// Random Battle: con las propias reglas de La cocina.
	let wrong = 0, sameType = 0, oneSide = 0, withS = 0, seen = new Set(), t0 = Date.now();
	const generator = Teams.getGenerator('gen9ssbxrandombattle');
	const N = 2000;
	for (let i = 0; i < N; i++) {
		const team = Teams.generate('gen9ssbxrandombattle');
		const cands = team.map(p => {
			const s = ssbxSets.find(x => x.name === p.name);
			seen.add(s.name);
			const set = { species: p.species, item: p.item, fields: [['Ability', p.ability]], moves: p.moves };
			return { tier: s.tier, points: T.TIER_POINTS[s.tier], base: dex.species.get(s.species).baseSpecies, hazards: X.hazardRoles(set) };
		});
		if (!X.isValidTeam(cands, { viable: false, format: X.FORMATS.classic })) wrong++;
		if (cands.some(c => c.tier === 'S')) withS++;
		const types = team.flatMap(p => ssbxSets.find(x => x.name === p.name).types || dex.species.get(p.species).types);
		if (types.some(type => types.filter(x => x === type).length > 3)) sameType++;
		const sides = team.map(p => generator.attackSide(p));
		if (!sides.includes('Physical') || !sides.includes('Special')) oneSide++;
	}
	check(!wrong, `Random Battle: ${N} equipos, ${wrong} incumplen la clásica de La cocina (${((Date.now() - t0) / N).toFixed(1)} ms por equipo)`);
	check(!sameType, `Random Battle: ${sameType} equipos con más de 3 Pokémon del mismo tipo`);
	check(!oneSide, `Random Battle: ${oneSide} equipos sin atacante físico o sin especial`);
	check(withS > N * 0.2 && withS < N * 0.3, `Random Battle: ${(100 * withS / N).toFixed(1)} % de los equipos llevan un S (1 de cada 4)`);
	check(seen.size === approved.filter(s => s.tier).length, `Random Battle: salen ${seen.size} de los ${approved.length} sets${approved.filter(s => !seen.has(s.name)).map(s => ', falta ' + s.species).join('')}`);
	console.log(bad ? `\n${bad} MAL` : '\nTodo bien');
	process.exit(bad ? 1 : 0);
})();
