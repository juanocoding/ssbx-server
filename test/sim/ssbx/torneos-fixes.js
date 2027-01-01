'use strict';
// SSB X: casos que han fallado en combates de verdad.
const assert = require('assert').strict;
const common = require('./../../common');

let battle;
const ssbx = {
	createBattle: teams => common.createBattle({ formatid: 'gen9ssbx@@@!Team Preview' }, teams),
};
const mon = (species, ability, moves, item = '', more = {}) => ({ species, ability, moves, item, ...more });
const disabled = (pokemon, move) => !!pokemon.getMoveRequestData().moves.find(m => m.id === move).disabled;

describe('SSB X', () => {
	afterEach(() => battle.destroy());

	it('Mayonaka Heart Tune no se puede usar dos turnos seguidos, tampoco si lo para Protect', () => {
		battle = ssbx.createBattle([[mon('Meloetta', 'serenegrace', ['mayonakahearttune', 'sleeptalk'])], [mon('Blissey', 'naturalcure', ['protect', 'sleeptalk'])]]);
		const user = battle.p1.active[0];
		battle.makeChoices('move mayonakahearttune', 'move protect');
		assert(disabled(user, 'mayonakahearttune'));
		battle.makeChoices('move sleeptalk', 'move sleeptalk');
		assert(!disabled(user, 'mayonakahearttune'));
		battle.makeChoices('move mayonakahearttune', 'move sleeptalk');
		assert(disabled(user, 'mayonakahearttune'));
		assert(battle.field.terrain);
	});

	it('Furioso cuenta los movimientos usados en todo el combate, aunque se cambie', () => {
		battle = ssbx.createBattle([
			[mon('Annihilape', 'vitalspirit', ['furioso', 'bulkup', 'taunt', 'rest']), mon('Blissey', 'naturalcure', ['sleeptalk'])],
			[mon('Blissey', 'naturalcure', ['softboiled'], '', { evs: { hp: 252, def: 252 } })],
		]);
		const user = battle.p1.active[0];
		battle.makeChoices('move bulkup', 'auto');
		battle.makeChoices('switch 2', 'auto');
		battle.makeChoices('switch 2', 'auto');
		assert(disabled(user, 'furioso'));
		battle.makeChoices('move taunt', 'auto');
		assert(disabled(user, 'furioso'));
		battle.makeChoices('switch 2', 'auto');
		battle.makeChoices('switch 2', 'auto');
		battle.makeChoices('move rest', 'auto'); // falla (está a tope), pero lo ha usado
		assert(!disabled(user, 'furioso'));
		const { hp } = battle.p2.active[0];
		battle.makeChoices('move furioso', 'auto');
		assert(battle.p2.active[0].hp < hp || battle.log.some(l => l.includes('|move|p1a: Annihilape|Furioso')));
		if (battle.p2.active[0].hp) assert(disabled(user, 'furioso'), 'solo una vez');
	});

	for (const [name, rival] of [
		['Tarjeta Roja', mon('Skarmory', 'tarjetaroja', ['sleeptalk'])],
		['Red Card', mon('Blissey', 'naturalcure', ['sleeptalk'], 'redcard')],
		['Eject Button', mon('Blissey', 'naturalcure', ['sleeptalk'], 'ejectbutton')],
	]) {
		it(`Schizophrenic Paranoia no activa ${name}`, () => {
			battle = ssbx.createBattle([
				[mon('Pecharunt', 'poisonpuppeteer', ['schizophrenicparanoia']), mon('Blissey', 'naturalcure', ['sleeptalk'])],
				[rival, mon('Snorlax', 'thickfat', ['sleeptalk'])],
			]);
			const [user, target] = [battle.p1.active[0], battle.p2.active[0]];
			battle.makeChoices('auto', 'auto');
			assert.equal(battle.p1.active[0], user);
			assert.equal(battle.p2.active[0], target);
			assert.equal(battle.requestState, 'move');
			assert.equal(target.item, rival.item);
			assert.equal(target.boosts.evasion, target.hasType('Steel') ? 0 : -2);
			assert.equal(!!target.volatiles['torment'], !target.hasType('Steel'));
		});
	}
	it('Tarjeta Roja sigue echando a quien ataca', () => {
		battle = ssbx.createBattle([
			[mon('Pecharunt', 'poisonpuppeteer', ['shadowball']), mon('Blissey', 'naturalcure', ['sleeptalk'])],
			[mon('Skarmory', 'tarjetaroja', ['sleeptalk']), mon('Snorlax', 'thickfat', ['sleeptalk'])],
		]);
		battle.makeChoices('auto', 'auto');
		assert.equal(battle.p1.active[0].species.id, 'blissey');
	});
});
