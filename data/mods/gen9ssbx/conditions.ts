import type { ModdedConditionData } from "../../../sim/dex-conditions";

export const Conditions: { [id: IDEntry]: ModdedConditionData & { inherit?: true } } = {
	// Lluvia pesada de November Rain: dura 5 turnos (8 con Damp Rock) y duplica el peso
	// de los Pokémon sin November Rain. Mantiene el resto de efectos (Fuego falla, Agua x1.5,
	// y todo lo que mira la lluvia: Thunder, Hurricane, Weather Ball, Swift Swim...).
	primordialsea: {
		inherit: true,
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('damprock')) return 8;
			return 5;
		},
		onModifyWeightPriority: 1,
		onModifyWeight(weighthg, pokemon) {
			if (pokemon.hasAbility('novemberrain')) return;
			return weighthg * 2;
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'PrimordialSea', '[upkeep]');
			this.eachEvent('Weather');
		},
	},
	// Patita Mañosa: el ataque prestado usa el Ataque / At. Esp. del dueño original del movimiento.
	ssbxborrowedstat: {
		name: "SSBX Borrowed Stat",
		duration: 1,
		onModifyAtkPriority: 100,
		onModifyAtk(atk, attacker, defender, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === attacker) return;
			return Math.floor(atk * owner.storedStats.atk / attacker.storedStats.atk);
		},
		onModifySpAPriority: 100,
		onModifySpA(spa, attacker, defender, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === attacker) return;
			return Math.floor(spa * owner.storedStats.spa / attacker.storedStats.spa);
		},
	},
};
