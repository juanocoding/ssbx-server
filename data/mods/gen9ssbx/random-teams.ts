import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import type { SSBXSet } from './types';

/**
 * Random Battle de SSB X, para testear los sets: la estructura de la restricción clásica de La cocina con los
 * huecos de C y D cambiados por sets para testear: uno sin aprobar todavía y otro que puede ser (al azar) sin
 * aprobar o aprobado sin tier. Es decir: un S y un A, o dos A (al azar), dos B y esos dos, de especies distintas.
 * A y B pueden ser de cualquier subtier (A+, A, A-...), con las reglas de la clásica: máximo un S y un A+, y S no
 * va con A+. Sin límite de puntos (los huecos para testear no tienen puntos).
 */
type Slot = (s: SSBXSet) => boolean;
const ranked = (letter: string): Slot => s => s.approved && !!s.tier && s.tier.startsWith(letter);
const pending: Slot = s => !s.approved;
const unranked: Slot = s => s.approved && !s.tier;
const TOP: Slot[][] = [[ranked('S'), ranked('A')], [ranked('A'), ranked('A')]];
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

	/** Los 6 huecos de un equipo: S+A o A+A, dos B, uno sin aprobar y el último sin aprobar o aprobado sin tier. */
	structure(): Slot[] {
		return [...this.sample(TOP), ranked('B'), ranked('B'), pending, this.randomChance(1, 2) ? pending : unranked];
	}

	baseOf(s: SSBXSet) {
		return this.dex.species.get(s.species).baseSpecies;
	}

	/** Un set al azar por hueco, sin repetir especie; null si algún hueco no tiene sets o no cuadran las especies. */
	testTeam(): SSBXSet[] | null {
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const slots = this.structure();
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
		for (const slot of this.structure()) {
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
