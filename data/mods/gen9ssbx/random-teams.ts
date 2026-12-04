import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import type { SSBXSet } from './types';

export class RandomSSBXTeams extends RandomTeams {
	/** Equipo aleatorio de hasta 6 sets aprobados (las opciones "A / B" se eligen al azar). */
	randomSSBXTeam() {
		const pool = ssbxSets.slice();
		const team: PokemonSet[] = [];
		while (pool.length && team.length < this.maxTeamSize) {
			const s: SSBXSet = this.sampleNoReplace(pool);
			team.push({
				name: s.name,
				species: s.species,
				item: s.item,
				ability: s.abilities ? this.sample(s.abilities) : s.ability,
				moves: s.moves.map(options => this.sample(options)),
				nature: s.nature,
				evs: { ...s.evs },
				ivs: { ...s.ivs },
				gender: s.gender,
				level: 100,
			});
		}
		return team;
	}
}

export default RandomSSBXTeams;
