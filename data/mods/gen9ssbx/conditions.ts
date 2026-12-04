import type { ModdedConditionData } from "../../../sim/dex-conditions";
import { ssbxSetOf } from "./rulesets";

export const Conditions: { [id: IDEntry]: ModdedConditionData & { inherit?: true } } = {
	// Lluvia pesada de November Rain: dura 5 turnos (8 con Damp Rock), funciona como la lluvia
	// normal (Agua x1.5, Fuego x0.5, y todo lo que mira la lluvia: Thunder, Hurricane, Weather Ball,
	// Swift Swim...), ningún otro clima la puede sustituir mientras dura y duplica el peso de los
	// Pokémon sin November Rain.
	primordialsea: {
		inherit: true,
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('damprock')) return 8;
			return 5;
		},
		// A diferencia de la lluvia pesada normal, los ataques de Fuego no fallan.
		onTryMove() {},
		onWeatherModifyDamage(damage, attacker, defender, move) {
			if (defender.effectiveWeather() !== 'primordialsea') return;
			if (move.type === 'Water') return this.chainModify(1.5);
			if (move.type === 'Fire') return this.chainModify(0.5);
		},
		// No se puede sustituir por otro clima (ni con movimientos, ni con habilidades, ni con New World).
		onSetWeather(target, source, weather) {
			if (weather.id !== 'primordialsea') return false;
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
		// El STAB es el del dueño original: lo hay si el movimiento es de uno de sus tipos
		// (con sus cambios de tipo SSB X), aunque el usuario no lo tenga, y al revés.
		onModifySTAB(stab, source, target, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === source || Array.isArray(stab)) return;
			const types = owner.previouslySwitchedIn ? owner.getTypes() :
				(ssbxSetOf(owner)?.types || owner.species.types);
			if (!types.includes(move.type)) return 1;
			return owner.baseAbility === 'adaptability' ? 2 : 1.5;
		},
	},
};
