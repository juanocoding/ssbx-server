import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import { TIER_POINTS, hasHazardRoles, teamProblems } from './tiers';
import { timeMachineSets } from './timemachine-sets';
import type { SSBXSet, TimeMachineSet } from './types';

/**
 * Random Battle de SSB X: equipos como los de "Generar equipos" de La cocina con la restricción clásica: entre 30 y 32 puntos,
 * SABBCD o AABBCC, máximo un S y un A+, S con D y sin A+ y especies distintas. Solo salen sets aprobados con tier. Las reglas
 * están en tiers.ts.
 */
const STRUCTURES = ['SABBCD', 'AABBCC'];
const MIN_POINTS = 30;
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
		for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
			const team: SSBXSet[] = [];
			for (const letter of this.sample(STRUCTURES)) {
				const free = (byLetter[letter] || []).filter(s => !team.some(t => this.baseOf(t) === this.baseOf(s)));
				if (free.length) team.push(this.sample(free));
			}
			if (team.reduce((sum, s) => sum + TIER_POINTS[s.tier!], 0) < MIN_POINTS) continue;
			if (teamProblems(team, 'classic', this.dex).length) continue;
			this.prng.shuffle(team);
			const sets = team.map(s => this.toPokemonSet(s));
			if (!VIABLE || hasHazardRoles(sets)) return sets;
			classic ||= sets;
		}
		return classic || this.anyTeam();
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
