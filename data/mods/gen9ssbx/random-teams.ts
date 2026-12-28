import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import { TIER_POINTS, hasHazardRoles, teamProblems } from './tiers';
import { timeMachineSets } from './timemachine-sets';
import type { SSBXSet, TimeMachineSet } from './types';

/**
 * Random Battle de SSB X: equipos como los de "Generar equipos" de La cocina con la restricción clásica: entre 30 y 32 puntos,
 * máximo un S y un A+, S con D y sin A+ y especies distintas (esas reglas están en tiers.ts). Además, solo aquí: SABBCD o AABBCC,
 * como mucho 3 Pokémon que compartan un tipo, y al menos un atacante físico y uno especial. Solo salen sets aprobados con tier.
 */
const WITH_S = 'SABBCD';
const WITHOUT_S = 'AABBCC';
/** De cada cuántos equipos lleva un S uno (con 4, cada S sale en el 5 % de los equipos, más o menos como cualquier otro Pokémon). */
const ONE_S_EVERY = 4;
const MIN_POINTS = 30;
const MAX_SAME_TYPE = 3;
const ATTEMPTS = 20000;
/**
 * Con `true`, la restricción viable: siempre alguien que quite trampas y alguien que las ponga. Pocos hacen las dos cosas, así que
 * esos salen muchísimo (Zamazenta, en el 27 % de los equipos en vez del 9 %). Se cambia sin reiniciar: git push y /ssbxupdate.
 */
const VIABLE = false;

export class RandomSSBXTeams extends RandomTeams {
	randomSSBXTeam(): PokemonSet[] {
		const pool = ssbxSets.filter(s => s.approved && s.tier && s.tier in TIER_POINTS);
		const byLetter: { [letter: string]: SSBXSet[] } = {};
		for (const s of pool) (byLetter[s.tier![0]] ||= []).push(s);
		// Si con los sets que hay no sale ninguno así, vale uno de la clásica; y si tampoco, seis cualesquiera.
		let classic: PokemonSet[] | null = null;
		// La estructura se elige una vez por equipo, para que la proporción sea exacta; si no hay manera, se prueba con la otra.
		const withS = this.randomChance(1, ONE_S_EVERY);
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const structure = withS === (attempt < ATTEMPTS / 2) ? WITH_S : WITHOUT_S;
			const team: SSBXSet[] = [];
			for (const letter of structure) {
				const free = (byLetter[letter] || []).filter(s => !team.some(t => this.baseOf(t) === this.baseOf(s)));
				if (free.length) team.push(this.sample(free));
			}
			if (team.reduce((sum, s) => sum + TIER_POINTS[s.tier!], 0) < MIN_POINTS) continue;
			if (teamProblems(team, 'classic', this.dex).length) continue;
			this.prng.shuffle(team);
			const sets = team.map(s => this.toPokemonSet(s));
			if (this.isVaried(team, sets) && (!VIABLE || hasHazardRoles(sets))) return sets;
			classic ||= sets;
		}
		return classic || this.anyTeam();
	}

	/** Como mucho MAX_SAME_TYPE Pokémon con un mismo tipo, y al menos un atacante físico y uno especial. */
	isVaried(team: SSBXSet[], sets: PokemonSet[]) {
		const count: { [type: string]: number } = {};
		for (const s of team) {
			for (const type of s.types || this.dex.species.get(s.species).types) {
				count[type] = (count[type] || 0) + 1;
				if (count[type] > MAX_SAME_TYPE) return false;
			}
		}
		const sides = sets.map(s => this.attackSide(s));
		return sides.includes('Physical') && sides.includes('Special');
	}

	/**
	 * Por qué lado ataca un set: el de la mayoría de sus ataques (con empate, el de más EVs, y si no el de más stat base).
	 * Con un solo ataque de ese lado y sin EVs en él no cuenta: es de apoyo. Los de daño fijo (Seismic Toss) tampoco cuentan.
	 */
	attackSide(set: PokemonSet): 'Physical' | 'Special' | null {
		const { baseStats } = this.dex.species.get(set.species);
		const attacks = set.moves.map(name => this.dex.moves.get(name)).filter(m => !m.damage && !m.damageCallback);
		const physical = attacks.filter(m => m.category === 'Physical').length;
		const special = attacks.filter(m => m.category === 'Special').length;
		const edge = (physical - special) || (set.evs.atk - set.evs.spa) || (baseStats.atk - baseStats.spa);
		const [side, moves, evs] = edge >= 0 ? ['Physical', physical, set.evs.atk] as const : ['Special', special, set.evs.spa] as const;
		return moves >= 2 || (moves === 1 && evs >= 100) ? side : null;
	}

	/** Seis sets aprobados al azar, sin repetir especie. */
	anyTeam() {
		const pool = ssbxSets.filter(s => s.approved);
		this.prng.shuffle(pool);
		const team: SSBXSet[] = [];
		for (const s of pool) {
			if (team.length < 6 && !team.some(t => this.baseOf(t) === this.baseOf(s))) team.push(s);
		}
		return team.map(s => this.toPokemonSet(s));
	}

	/** SSB X: Time Machine: 6 sets al azar de SSB anteriores, sin repetir especie. */
	randomTimeMachineTeam() {
		const pool = timeMachineSets.slice();
		this.prng.shuffle(pool);
		const bases = new Set<string>();
		const team: TimeMachineSet[] = [];
		for (const s of pool) {
			if (bases.has(this.baseOf(s))) continue;
			bases.add(this.baseOf(s));
			team.push(s);
			if (team.length === 6) break;
		}
		return team.map(s => this.resolveSet(s));
	}

	/** Elige una opción de cada "/" del set (y un reparto de EVs, si tiene varios). Los movimientos no se repiten. */
	resolveSet(s: TimeMachineSet): PokemonSet {
		const fixed = s.moves.filter(options => options.length === 1).map(options => options[0]);
		const moves: string[] = [];
		for (const options of s.moves) {
			const free = options.filter(move => options.length === 1 || (!fixed.includes(move) && !moves.includes(move)));
			moves.push(this.sample(free.length ? free : options));
		}
		const set: PokemonSet = {
			name: s.name,
			species: s.species,
			item: this.sample(s.items),
			ability: this.sample(s.abilities),
			moves,
			nature: this.sample(s.natures),
			evs: { ...this.sample(s.evs) },
			ivs: { ...s.ivs },
			gender: s.gender,
			level: s.level || 100,
		};
		if (s.happiness !== undefined) set.happiness = s.happiness;
		if (s.shiny) set.shiny = true;
		if (s.teraTypes) set.teraType = this.sample(s.teraTypes);
		if (s.hpType) set.hpType = s.hpType;
		return set;
	}

	toPokemonSet(s: SSBXSet): PokemonSet {
		return {
			name: s.name,
			species: s.species,
			item: s.items ? this.sample(s.items) : s.item,
			ability: s.abilities ? this.sample(s.abilities) : s.ability,
			moves: s.moves.map(options => this.sample(options)),
			nature: s.nature,
			evs: { ...s.evs },
			ivs: { ...s.ivs },
			gender: s.gender,
			level: s.level || 100,
			...(s.shiny ? { shiny: true } : {}),
			...(s.happiness !== undefined ? { happiness: s.happiness } : {}),
		};
	}

	baseOf(s: { species: string }) {
		return this.dex.species.get(s.species).baseSpecies;
	}
}

export default RandomSSBXTeams;
