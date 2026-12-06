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
		battle.log.length = logLength;
		battle.prng.setSeed(seed);
	}
	return out;
}

/** Añadidos a Pokemon (los tipos de ModdedBattlePokemon no incluyen getSwitchRequestData). */
const ssbxPokemon: any = {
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
