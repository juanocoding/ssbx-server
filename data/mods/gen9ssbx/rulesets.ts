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

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	ssbxsets: {
		effectType: 'Rule',
		name: 'SSB X Sets',
		desc: "Aplica los cambios de tipo y de stats de los sets aprobados de La cocina del SSB.",
		onModifySpecies(species, pokemon) {
			if (!pokemon || pokemon.transformed) return;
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
		onSwitchInPriority: 101,
		onSwitchIn(pokemon) {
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
};
