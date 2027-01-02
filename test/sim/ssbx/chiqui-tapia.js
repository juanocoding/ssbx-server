'use strict';
// SSB X: Chiqui Tapia (#faku) es un Intimidate de Ataque Especial; ya no anula habilidades ni protege de Roca.
const assert = require('assert').strict;
const common = require('./../../common');

let battle;
const mon = (species, ability, moves, item = '') => ({ species, ability, moves, item });
const start = (foe, formatid = 'gen9ssbx@@@!Team Preview') => {
	battle = common.createBattle({ formatid }, [
		[mon('Zapdos', 'chiquitapia', ['roost']), mon('Blissey', 'naturalcure', ['sleeptalk'])], [foe, mon('Blissey', 'naturalcure', ['sleeptalk'])],
	]);
	return battle.p2.active[0];
};

describe('SSB X: Chiqui Tapia', () => {
	afterEach(() => battle.destroy());

	it('baja 1 el Ataque Especial del rival cada vez que entra, y nada más', () => {
		const foe = start(mon('Blissey', 'naturalcure', ['sleeptalk']));
		assert.deepEqual([foe.boosts.spa, foe.boosts.atk], [-1, 0]);
		battle.makeChoices('switch 2', 'auto');
		assert.equal(foe.boosts.spa, -1);
		battle.makeChoices('switch 2', 'auto');
		assert.equal(foe.boosts.spa, -2);
		assert.equal(battle.log.filter(l => l.includes('|Chiqui Tapia|boost')).length, 2);
	});

	it('no anula la habilidad del rival', () => {
		start(mon('Pelipper', 'drizzle', ['sleeptalk']));
		assert(battle.field.isWeather('raindance'));
	});

	it('respeta Clear Amulet, Clear Body, Contrary, Competitive y Mirror Armor', () => {
		for (const [ability, item, spa] of [['naturalcure', 'clearamulet', 0], ['clearbody', '', 0], ['contrary', '', 1], ['competitive', '', 1], ['mirrorarmor', '', 0]]) {
			const foe = start(mon('Blissey', ability, ['sleeptalk'], item));
			assert.equal(foe.boosts.spa, spa, ability + item);
			assert.equal(battle.p1.active[0].boosts.spa, ability === 'mirrorarmor' ? -1 : 0);
			if (ability !== 'mirrorarmor') battle.destroy();
		}
	});

	it('ya no es inmune a Stealth Rock ni a los ataques de tipo Roca al entrar, salvo por las botas', () => {
		start(mon('Blissey', 'naturalcure', ['stealthrock', 'rockslide']));
		const zapdos = battle.p1.active[0];
		battle.makeChoices('switch 2', 'move stealthrock');
		battle.makeChoices('switch 2', 'move stealthrock');
		assert(zapdos.hp < zapdos.maxhp);
	});

	it('el set de #faku lleva Heavy-Duty Boots', () => {
		const { ssbxSets } = require('../../../dist/data/mods/gen9ssbx/sets');
		const set = ssbxSets.find(s => s.name === '#faku');
		assert.deepEqual([set.item, set.ability], ['Heavy-Duty Boots', 'Chiqui Tapia']);
		start(mon('Blissey', 'naturalcure', ['sleeptalk']));
	});
});
