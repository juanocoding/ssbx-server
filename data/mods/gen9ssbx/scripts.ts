import { BattleActions } from '../../../sim/battle-actions';

/**
 * Toma Jeito Vagabunda (Luna): Wigglytuff megaevoluciona con la Sablenite como en Mix and Mega. Sigue siendo
 * Wigglytuff (mismo sprite y tipos) con las diferencias de stats y peso de Sableye a Mega Sableye y Magic Bounce.
 */
const canWigglyMega = (pokemon: Pokemon) => pokemon.baseSpecies.baseSpecies === 'Wigglytuff' &&
	pokemon.baseAbility === 'tomajeitovagabunda' && pokemon.getItem().id === 'sablenite';
function wigglyMegaSpecies(battle: Battle, pokemon: Pokemon): Species {
	const dex = battle.dex;
	const from = dex.species.get('Sableye');
	const to = dex.species.get('Sableye-Mega');
	const species = dex.deepClone(pokemon.baseSpecies) as Species;
	const stats = species.baseStats as StatsTable;
	for (const stat of Object.keys(stats) as StatID[]) {
		stats[stat] = battle.clampIntRange(stats[stat] + to.baseStats[stat] - from.baseStats[stat], 1, 255);
	}
	(species as any).abilities = { 0: to.abilities['0'] };
	(species as any).weighthg = Math.max(1, species.weighthg + to.weighthg - from.weighthg);
	(species as any).requiredItem = 'Sablenite';
	(species as any).isMega = true;
	return species;
}

/** Movimientos cuyo cálculo de potencia cambia el combate (no se calculan por adelantado). */
const BP_PREVIEW_SKIP = ['furycutter'];

/**
 * Potencia con la que saldría ahora cada ataque contra el rival (la misma cuenta que al atacar: cambios de tipo,
 * potencia variable, habilidades, objetos, campos...). Va en la petición para que el cliente la enseñe en el
 * tooltip. Lo que se escriba en el registro o la aleatoriedad que se gaste al calcularla se deshacen.
 */
function ssbxBasePowers(pokemon: Pokemon) {
	const battle = pokemon.battle;
	const target = pokemon.foes().find(foe => foe.hp) || null;
	if (!target) return null;
	const out: { [id: string]: number } = {};
	const logLength = battle.log.length;
	const seed = battle.prng.getSeed();
	// Los efectos que cambian el combate al calcular la potencia (Betrayal) miran esto para no hacer nada.
	(battle as any).ssbxBPPreview = true;
	try {
		for (const slot of pokemon.moveSlots) {
			if (BP_PREVIEW_SKIP.includes(slot.id)) continue;
			const move = battle.dex.getActiveMove(slot.id);
			if (move.category === 'Status') continue;
			try {
				battle.singleEvent('ModifyType', move, null, pokemon, target, move, move);
				battle.runEvent('ModifyType', pokemon, target, move, move);
				let basePower = move.basePower;
				if (move.basePowerCallback) basePower = move.basePowerCallback.call(battle, pokemon, target, move) as number;
				if (!basePower) continue;
				basePower = battle.runEvent('BasePower', pokemon, target, move, basePower, true);
				if (typeof basePower === 'number' && basePower > 0) out[move.id] = Math.max(1, battle.trunc(basePower));
			} catch {}
		}
	} finally {
		(battle as any).ssbxBPPreview = false;
		battle.log.length = logLength;
		battle.prng.setSeed(seed);
	}
	return out;
}

/** Lo único que quita la Hemorragia: Lum Berry, o pasarla al rival con Psycho Shift o Betrayal. */
const HEM_CURES = ['lumberry', 'psychoshift', 'betrayal'];
// (La cura de Psycho Shift va en su "self", que no tiene id: por eso también se mira el movimiento en curso.)
const hemLocked = (pokemon: Pokemon) => pokemon.status === 'hem' &&
	!HEM_CURES.includes(pokemon.battle.effect?.id) && !HEM_CURES.includes(pokemon.battle.activeMove?.id as string);

/** Añadidos a Pokemon (los tipos de ModdedBattlePokemon no incluyen getSwitchRequestData). */
const ssbxPokemon: any = {
	// Hemorragia: ninguna otra cura la quita (Heal Bell, Shed Skin, Rest, Healing Wish...) ni otro estado la sustituye.
	setStatus(this: Pokemon, status: string | Condition, source?: Pokemon | null, sourceEffect?: Effect | null,
		ignoreImmunities?: boolean) {
		const id = typeof status === 'string' ? this.battle.toID(status) : status.id;
		if (id !== 'hem' && hemLocked(this)) return false;
		return Object.getPrototypeOf(this).setStatus.call(this, status, source, sourceEffect, ignoreImmunities);
	},
	cureStatus(this: Pokemon, silent?: boolean) {
		if (hemLocked(this)) return false;
		return Object.getPrototypeOf(this).cureStatus.call(this, silent);
	},
	clearStatus(this: Pokemon) {
		if (hemLocked(this)) return false;
		return Object.getPrototypeOf(this).clearStatus.call(this);
	},
	/** Thesis: tras usarlo 3 veces, los movimientos del usuario no gastan PP (Pressure, Spite, etc. tampoco quitan). */
	deductPP(this: Pokemon, move: string | Move, amount?: number | null, target?: Pokemon | null | false) {
		if (!this.m.ssbxInfinitePP) return Object.getPrototypeOf(this).deductPP.call(this, move, amount, target);
		const ppData = this.getMoveData(move);
		if (!ppData) return 0;
		ppData.used = true;
		// Al usar un movimiento (sin cantidad) cuenta como gastado para que no falle; lo demás no quita nada.
		return amount ? 0 : 1;
	},
	// Potencia real de cada ataque (ver ssbxBasePowers), solo para el Pokémon en el campo y al elegir movimiento.
	getSwitchRequestData(this: Pokemon, forAlly?: boolean) {
		const data = Object.getPrototypeOf(this).getSwitchRequestData.call(this, forAlly);
		if (!forAlly && this.isActive && this.hp && this.battle.requestState === 'move') {
			const bp = ssbxBasePowers(this);
			if (bp) data.ssbxBP = bp;
		}
		return data;
	},
};

export const Scripts: ModdedBattleScriptsData = {
	gen: 9,
	inherit: 'gen9',
	actions: {
		canMegaEvo(pokemon) {
			if (canWigglyMega(pokemon)) return pokemon.species.isMega ? null : 'Sableye-Mega';
			return BattleActions.prototype.canMegaEvo.call(this, pokemon);
		},
		runMegaEvo(pokemon) {
			if (!canWigglyMega(pokemon) || !pokemon.canMegaEvo || pokemon.species.isMega) {
				return BattleActions.prototype.runMegaEvo.call(this, pokemon);
			}
			pokemon.formeChange(wigglyMegaSpecies(this.battle, pokemon), pokemon.getItem(), true);
			for (const ally of pokemon.side.pokemon) ally.canMegaEvo = false;
			this.battle.runEvent('AfterMega', pokemon);
			return true;
		},
	},
	pokemon: {
		...ssbxPokemon,
		// Made In Heaven (RalseiDarkPrince) incluye Levitate.
		isGrounded(negateImmunity = false) {
			if ('gravity' in this.battle.field.pseudoWeather) return true;
			if ('ingrain' in this.volatiles && this.battle.gen >= 4) return true;
			if ('smackdown' in this.volatiles) return true;
			const item = (this.ignoringItem() ? '' : this.item);
			if (item === 'ironball') return true;
			// If a Fire/Flying type uses Burn Up and Roost, it becomes ???/Flying-type, but it's still grounded.
			if (!negateImmunity && this.hasType('Flying') && !(this.hasType('???') && 'roost' in this.volatiles)) return false;
			if (this.hasAbility(['levitate', 'madeinheaven']) && !this.battle.suppressingAbility(this)) return null;
			if ('magnetrise' in this.volatiles) return false;
			if ('telekinesis' in this.volatiles) return false;
			return item !== 'airballoon';
		},
	},
};
