import { lavosAwake, situationSteal } from './abilities';
import { ssbxRefusesHeal } from './conditions';
import { showBag, syncBag } from './helpers';
import { ssbxSets } from './sets';
import type { SSBXSet } from './types';
import type { Species } from '../../../sim/dex-species';

const toID = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** El set aprobado de un Pokémon en combate (por su mote = nombre del set, y la misma especie). */
export function ssbxSetOf(pokemon: Pokemon): SSBXSet | null {
	const id = toID(pokemon.set.name);
	return ssbxSets.find(s => toID(s.name) === id && toID(s.species) === toID(pokemon.set.species)) || null;
}

const speciesCache = new Map<string, Species>();

/** Stats de Scalemons: las 5 stats sin PS se escalan para que el total (con PS) sea 600. */
export function scalemonsStats(base: StatsTable): StatsTable {
	const withoutHp = base.atk + base.def + base.spa + base.spd + base.spe;
	const scale = 600 - base.hp;
	const out = { ...base };
	for (const stat of ['atk', 'def', 'spa', 'spd', 'spe'] as const) {
		out[stat] = Math.min(255, Math.max(1, Math.floor(base[stat] * scale / withoutHp)));
	}
	return out;
}

/** The Situation (Cloud): lo que gana Haxorus por cada debilitado, y lo que pierden los de al lado en dobles. */
function situationKills(battle: Battle, source: Pokemon) {
	const kills: [Pokemon, string][] = source.m.ssbxKills;
	source.m.ssbxKills = [];
	if (!(source.m.ssbxSituation ||= source.hasAbility('thesituation'))) return;
	for (const [victim, ability] of kills) {
		source.m.ssbxSouls = (source.m.ssbxSouls || 0) + 1;
		source.addVolatile('ssbxsituation');
		situationSteal(battle, source, ability, victim);
		if (battle.gameType === 'singles') continue;
		const near = [...source.adjacentFoes(), ...source.adjacentAllies()].filter(p => p.hp);
		if (!near.length) continue;
		battle.add('-activate', source, 'ability: The Situation', '[ssbxmsg] situationfear');
		for (const pokemon of near) {
			pokemon.m.ssbxFear = (pokemon.m.ssbxFear || 0) + 1;
			pokemon.addVolatile('ssbxsituation');
		}
	}
}

/** Twisted Dimension: pone el Trick Room que no se acaba (no lo ha puesto ningún Pokémon). */
function twist(battle: Battle) {
	battle.field.pseudoWeather['trickroom'] = battle.initEffectState({ id: 'trickroom', source: null, duration: 0 });
	battle.add('-fieldstart', 'move: Trick Room', '[ssbxtwisted]');
}

/** Al final de cada turno (los tipos de las reglas no incluyen los eventos de campo): si no está, cuenta 5 turnos y vuelve. */
const twistResidual: object = {
	onFieldResidualOrder: 27,
	onFieldResidualSubOrder: 2,
	onFieldResidual(this: Battle) {
		const room = this.field.pseudoWeather['trickroom'];
		if (room) {
			// (Si lo ha vuelto a poner alguien antes de tiempo, también se queda para siempre.)
			room.duration = 0;
			this.effectState.off = 0;
			return;
		}
		this.effectState.off = (this.effectState.off || 0) + 1;
		if (this.effectState.off < 5) return;
		this.effectState.off = 0;
		twist(this);
	},
};

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	ssbxsets: {
		effectType: 'Rule',
		name: 'SSB X Sets',
		desc: "Aplica los cambios de tipo y de stats de los sets aprobados de La cocina del SSB.",
		onModifySpecies(species, pokemon) {
			if (!pokemon || pokemon.transformed) return;
			// Snowball (CANCILLER DEL MAL): +10 a todas las stats base por cada turno que ha terminado en el campo (máximo 4).
			const grown = 10 * (pokemon.m?.ssbxSnowball || 0);
			// Training Arc robada por Haxorus (The Situation): Scalemons, y encima lo que haya crecido con Snowball.
			if (pokemon.m?.ssbxSituation && (grown || pokemon.baseAbility === 'trainingarc')) {
				const own = Object.assign(Object.create(Object.getPrototypeOf(species)), species) as Species;
				const stats = pokemon.baseAbility === 'trainingarc' ? scalemonsStats(species.baseStats) : { ...species.baseStats };
				for (const stat in stats) stats[stat as StatID] += grown;
				(own as any).baseStats = stats;
				return own;
			}
			if (grown) {
				const bigger = Object.assign(Object.create(Object.getPrototypeOf(species)), species) as Species;
				const stats = { ...species.baseStats };
				for (const stat in stats) stats[stat as StatID] += grown;
				(bigger as any).baseStats = stats;
				return bigger;
			}
			const set = ssbxSetOf(pokemon);
			// Training Arc (Izuri): stats base de Scalemons.
			const scalemons = toID(pokemon.set.ability) === 'trainingarc';
			if (!set || (!set.types && !set.baseStats && !scalemons)) return;
			if (toID(species.baseSpecies) !== toID(this.dex.species.get(set.species).baseSpecies)) return;
			const key = `${toID(set.name)}:${species.id}`;
			let modified = speciesCache.get(key);
			if (!modified) {
				modified = Object.create(Object.getPrototypeOf(species)) as Species;
				Object.assign(modified, species);
				if (set.types) (modified as any).types = set.types.slice();
				if (set.baseStats) (modified as any).baseStats = { ...set.baseStats };
				if (scalemons) (modified as any).baseStats = scalemonsStats(modified.baseStats);
				speciesCache.set(key, modified);
			}
			return modified;
		},
		// La Bella y la Bestia (Justfranco): La Bella es el primer Pokémon de tipo Hada del equipo (orden del teambuilder).
		onBegin() {
			for (const side of this.sides) {
				// La Verdad (#Grillo»): Iron Valiant se vuelve shiny con las luces de su habilidad, así que no empieza siéndolo.
				for (const pokemon of side.pokemon) {
					if (!pokemon.set.shiny || pokemon.baseAbility !== 'laverdad') continue;
					pokemon.set.shiny = false;
					pokemon.details = pokemon.getUpdatedDetails();
				}
				for (const bestia of side.pokemon) {
					if (bestia.baseAbility !== 'labellaylabestia') continue;
					const bella = side.pokemon.find(p => p !== bestia && p.hasType('Fairy'));
					if (!bella) continue;
					bestia.m.ssbxBella = bella;
					bella.m.ssbxBestia = bestia;
				}
			}
		},
		// Tipo Luz: resiste x4 a Siniestro y a Lucha, o es x4 débil en Inverse (la tabla de tipos solo llega a x2 por tipo).
		onEffectiveness(typeMod, target, type, move) {
			if (type === 'Light' && (move.type === 'Dark' || move.type === 'Fighting') && Math.abs(typeMod) === 1) return 2 * typeMod;
		},
		// Made In Heaven (RalseiDarkPrince): Arceus no acepta que otro Pokémon le cure. Va antes que Soul Terrain.
		onTryHealPriority: 2,
		onTryHeal(damage, target, source, effect) {
			if (ssbxRefusesHeal(this, target, source, effect)) return null;
		},
		onFaint(target, source, effect) {
			// (Si se la estaban anulando, como con Neutralizing Gas, se mira cuando el debilitado ya no está.)
			if (source && source !== target && effect?.effectType === 'Move' &&
				(source.m.ssbxSituation || source.ability === 'thesituation')) {
				(source.m.ssbxKills ||= []).push([target, target.ability]);
			}
			const bestia: Pokemon | undefined = target.m.ssbxBestia;
			if (!bestia || effect?.effectType !== 'Move' || !source || source.side === target.side) return;
			bestia.m.ssbxBellaKilled = true;
		},
		// Cleptomano (Titi~Wii): el inventario (helpers.ts).
		onBeforeSwitchIn(pokemon) {
			if (pokemon.m.ssbxBag) syncBag(this, pokemon);
		},
		onUpdate(pokemon) {
			if (!pokemon.m.ssbxBag) return;
			syncBag(this, pokemon);
			showBag(this, pokemon);
		},
		// The Situation (Cloud): al debilitar a un Pokémon con un ataque (también a su aliado) le roba la habilidad y gana un 10%
		// en sus ataques, tenga la habilidad que tenga desde entonces. En dobles, los que tiene al lado pierden un 10%.
		onAfterFaint() {
			// (Se miran todos: si caen varios a la vez, el evento solo habla del último.)
			for (const pokemon of this.getAllActive()) {
				if (pokemon.m.ssbxKills?.length) situationKills(this, pokemon);
			}
		},
		onSwitchInPriority: 101,
		onSwitchIn(pokemon) {
			// La Bella gana +1 de Velocidad al entrar mientras La Bestia siga con vida.
			const bestia: Pokemon | undefined = pokemon.m.ssbxBestia;
			if (bestia && !bestia.fainted) {
				this.add('-activate', pokemon, 'ability: La Bella y la Bestia', `[of] ${bestia}`);
				this.boost({ spe: 1 }, pokemon, pokemon, null, true);
			}
			// Lavos Shell (Scizor Boladao): la cuenta atrás empieza la primera vez que entra.
			if (pokemon.baseSpecies.id === 'landorustherian' && pokemon.baseAbility === 'lavosshell' && !pokemon.m.ssbxLavos) {
				pokemon.m.ssbxLavos = true;
				pokemon.side.addSideCondition('ssbxlavos', pokemon);
			}
			// ...y si se acabó con él en el banquillo, se transforma ahora.
			if (pokemon.m.ssbxLavosReady) lavosAwake(this, pokemon);
			// Triple Ejecutor: desde que entra cuenta lo que se curan los rivales.
			if (pokemon.hasMove('tripleejecutor')) pokemon.addVolatile('ssbxejecutor');
			// The Situation (Cloud): lo ganado y lo perdido dura todo el combate.
			if (pokemon.m.ssbxSouls || pokemon.m.ssbxFear) pokemon.addVolatile('ssbxsituation');
			if (pokemon.terastallized) return;
			// Tipos cambiados en combate que se mantienen al cambiar (DRAGON BREAK).
			if (pokemon.m.ssbxTypes && pokemon.setType(pokemon.m.ssbxTypes)) {
				this.add('-start', pokemon, 'typechange', pokemon.getTypes(true).join('/'), '[silent]');
				return;
			}
			const set = ssbxSetOf(pokemon);
			if (set?.types) {
				this.add('-start', pokemon, 'typechange', pokemon.getTypes(true).join('/'), '[silent]');
			}
		},
	},
	// Torneo Inverse: la tabla de tipos ya va invertida en el mod gen9ssbxinverse; aquí, lo que no depende de la tabla (que los
	// ataques Tierra le den a los Volador).
	ssbxinverserule: {
		effectType: 'Rule',
		name: 'SSB X Inverse Rule',
		desc: "La tabla de tipos va al revés: las debilidades son resistencias, y las resistencias e inmunidades, debilidades.",
		onBegin() {
			this.add('rule', 'Inverse: las debilidades son resistencias, y las resistencias e inmunidades, debilidades.');
		},
		onNegateImmunity: false,
	},
	// Torneo Twisted Dimension: Trick Room permanente. Si alguien lo quita usando el movimiento, vuelve a los 5 turnos.
	ssbxtwistedrule: {
		effectType: 'Rule',
		name: 'SSB X Twisted Rule',
		desc: "Trick Room permanente. Si alguien usa el movimiento, se quita durante 5 turnos y luego vuelve.",
		onBegin() {
			this.add('rule', 'Twisted Dimension: Trick Room permanente. Usar el movimiento lo quita durante 5 turnos.');
			twist(this);
		},
		...twistResidual,
	},
};
