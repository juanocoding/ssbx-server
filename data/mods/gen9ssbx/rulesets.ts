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

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	ssbxsets: {
		effectType: 'Rule',
		name: 'SSB X Sets',
		desc: "Aplica los cambios de tipo y de stats de los sets aprobados de La cocina del SSB.",
		onModifySpecies(species, pokemon) {
			if (!pokemon || pokemon.transformed) return;
			const set = ssbxSetOf(pokemon);
			if (!set || (!set.types && !set.baseStats)) return;
			if (toID(species.baseSpecies) !== toID(this.dex.species.get(set.species).baseSpecies)) return;
			const key = `${toID(set.name)}:${species.id}`;
			let modified = speciesCache.get(key);
			if (!modified) {
				modified = Object.create(Object.getPrototypeOf(species)) as Species;
				Object.assign(modified, species);
				if (set.types) (modified as any).types = set.types.slice();
				if (set.baseStats) (modified as any).baseStats = { ...set.baseStats };
				speciesCache.set(key, modified);
			}
			return modified;
		},
		onSwitchInPriority: 101,
		onSwitchIn(pokemon) {
			const set = ssbxSetOf(pokemon);
			if (set?.types && !pokemon.terastallized) {
				this.add('-start', pokemon, 'typechange', pokemon.getTypes(true).join('/'), '[silent]');
			}
		},
	},
};
