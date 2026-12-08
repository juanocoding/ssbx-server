import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import type { SSBXSet } from './types';

/**
 * Random Battle de SSB X, para testear los sets: la estructura de la restricción clásica de La cocina con los
 * huecos de C y D cambiados por un set aprobado sin tier y uno sin aprobar todavía. Es decir: un S y un A, o dos A
 * (al azar), y luego dos B, un aprobado sin tier y uno sin aprobar, de especies distintas. A y B pueden ser de
 * cualquier subtier (A+, A, A-...), con las reglas de la clásica: máximo un S y un A+, y S no va con A+. Sin límite
 * de puntos (los dos huecos nuevos no tienen puntos).
 */
type Slot = (s: SSBXSet) => boolean;
const ranked = (letter: string): Slot => s => s.approved && !!s.tier && s.tier.startsWith(letter);
const TESTING: Slot[] = [ranked('B'), ranked('B'), s => s.approved && !s.tier, s => !s.approved];
const STRUCTURES: Slot[][] = [
	[ranked('S'), ranked('A'), ...TESTING],
	[ranked('A'), ranked('A'), ...TESTING],
];
const ATTEMPTS = 200;
/** Máximo un S y un A+, y no los dos juntos. */
function allowed(team: SSBXSet[], s: SSBXSet) {
	const tiers = [...team, s].map(t => t.tier);
	const count = (tier: string) => tiers.filter(t => t === tier).length;
	return count('S') <= 1 && count('A+') <= 1 && !(count('S') && count('A+'));
}

export class RandomSSBXTeams extends RandomTeams {
	/** Si alguno de los huecos no se puede llenar (no queda ningún set de ese tipo), va cualquier aprobado. */
	randomSSBXTeam() {
		const team = this.testTeam() || this.fillTeam();
		return team.map(s => this.toPokemonSet(s));
	}

	toPokemonSet(s: SSBXSet): PokemonSet {
		return {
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
		};
	}

	baseOf(s: SSBXSet) {
		return this.dex.species.get(s.species).baseSpecies;
	}

	/** Un set al azar por hueco, sin repetir especie; null si algún hueco no tiene sets o no cuadran las especies. */
	testTeam(): SSBXSet[] | null {
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const slots = this.sample(STRUCTURES);
			const team: SSBXSet[] = [];
			const bases = new Set<string>();
			for (const slot of slots) {
				const pool = ssbxSets.filter(s => slot(s) && !team.includes(s) && !bases.has(this.baseOf(s)) &&
					allowed(team, s));
				if (!pool.length) break;
				const s = this.sample(pool);
				team.push(s);
				bases.add(this.baseOf(s));
			}
			if (team.length === slots.length) {
				this.prng.shuffle(team);
				return team;
			}
		}
		return null;
	}

	/** Cada hueco con su tipo de set si queda alguno, y si no con cualquier aprobado (o cualquier set). */
	fillTeam(): SSBXSet[] {
		const team: SSBXSet[] = [];
		const bases = new Set<string>();
		const free = (s: SSBXSet) => !team.includes(s) && !bases.has(this.baseOf(s)) && allowed(team, s);
		for (const slot of this.sample(STRUCTURES)) {
			const pool = [slot, (s: SSBXSet) => s.approved, () => true]
				.map(filter => ssbxSets.filter(s => filter(s) && free(s)))
				.find(list => list.length);
			if (!pool) break;
			const s = this.sample(pool);
			team.push(s);
			bases.add(this.baseOf(s));
		}
		this.prng.shuffle(team);
		return team;
	}
}

export default RandomSSBXTeams;
