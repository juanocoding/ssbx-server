import RandomTeams from '../../random-battles/gen9/teams';
import { ssbxSets } from './sets';
import { TIER_ORDER } from './validator';
import type { SSBXSet } from './types';

/**
 * "Restricción clásica" del generador de equipos de La cocina del SSB (index.html, FORMATS.classic), sin el modo
 * viable: 6 sets de especies distintas, entre 30 y 32 puntos (S 10, A+ 9 ... D 0), estructura SABBCD o AABBCC
 * (A = A+/A/A-, etc.), máximo 1 S y 1 A+, y S no puede ir con A+ (si lleva S, la estructura ya obliga a llevar D).
 */
const MIN_POINTS = 30;
const MAX_POINTS = 32;
const STRUCTURES = ['SABBCD', 'AABBCC'];
const LETTERS = 'SABCD';
const SAMPLING_ATTEMPTS = 3000;
const SEARCH_NODE_LIMIT = 200000;
const tierPoints = (tier: string) => TIER_ORDER.length - 1 - TIER_ORDER.indexOf(tier);
const count = (structure: string, letter: string) => structure.split(letter).length - 1;

interface Candidate { set: SSBXSet; letter: string; points: number; base: string }

export class RandomSSBXTeams extends RandomTeams {
	/**
	 * Equipo con la restricción clásica (las opciones "A / B" se eligen al azar). Si con el VR actual no se puede
	 * formar ninguno, 6 aprobados al azar de especies distintas.
	 */
	randomSSBXTeam() {
		const team = this.classicTeam() || this.anyTeam();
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

	anyTeam() {
		const pool = ssbxSets.filter(s => s.approved);
		const team: SSBXSet[] = [];
		const bases = new Set<string>();
		while (pool.length && team.length < this.maxTeamSize) {
			const s: SSBXSet = this.sampleNoReplace(pool);
			const base = this.dex.species.get(s.species).baseSpecies;
			if (bases.has(base)) continue;
			bases.add(base);
			team.push(s);
		}
		return team;
	}

	classicTeam(): SSBXSet[] | null {
		const byLetter: { [letter: string]: Candidate[] } = {};
		for (const s of ssbxSets) {
			if (!s.approved || !s.tier || !TIER_ORDER.includes(s.tier)) continue;
			const c = { set: s, letter: s.tier[0], points: tierPoints(s.tier), base: this.dex.species.get(s.species).baseSpecies };
			(byLetter[c.letter] ||= []).push(c);
		}
		const structures = STRUCTURES.filter(st => [...LETTERS].every(l => (byLetter[l]?.length || 0) >= count(st, l)));
		if (!structures.length) return null;
		// Primero al azar (así cualquier equipo válido puede salir); si las reglas son muy justas para el VR
		// actual, una búsqueda completa en orden aleatorio.
		for (let attempt = 0; attempt < SAMPLING_ATTEMPTS; attempt++) {
			const structure = this.sample(structures);
			const team: Candidate[] = [];
			for (const letter of LETTERS) {
				const n = count(structure, letter);
				if (!n) continue;
				const pool = byLetter[letter].slice();
				this.prng.shuffle(pool);
				team.push(...pool.slice(0, n));
			}
			if (this.isClassic(team)) return team.map(c => c.set);
		}
		const order = structures.slice();
		this.prng.shuffle(order);
		for (const structure of order) {
			const team = this.searchClassic(structure, byLetter);
			if (team) return team.map(c => c.set);
		}
		return null;
	}

	isClassic(team: Candidate[]) {
		if (team.length !== 6 || new Set(team.map(c => c.base)).size !== 6) return false;
		const total = team.reduce((sum, c) => sum + c.points, 0);
		if (total < MIN_POINTS || total > MAX_POINTS) return false;
		const structure = team.map(c => c.letter).sort((a, b) => LETTERS.indexOf(a) - LETTERS.indexOf(b)).join('');
		if (!STRUCTURES.includes(structure)) return false;
		const s = team.filter(c => c.set.tier === 'S').length;
		const aPlus = team.filter(c => c.set.tier === 'A+').length;
		const d = team.filter(c => c.letter === 'D').length;
		return s <= 1 && aPlus <= 1 && !(s && aPlus) && (!s || d >= 1);
	}

	searchClassic(structure: string, byLetter: { [letter: string]: Candidate[] }) {
		const slots = [...structure];
		const pools: { [letter: string]: Candidate[] } = {};
		for (const l of slots) {
			if (pools[l]) continue;
			pools[l] = byLetter[l].slice();
			this.prng.shuffle(pools[l]);
		}
		const team: Candidate[] = [];
		let nodes = 0;
		const dfs = (k: number, start: number, total: number): boolean => {
			if (k === slots.length) return this.isClassic(team);
			if (total > MAX_POINTS || ++nodes > SEARCH_NODE_LIMIT) return false;
			const pool = pools[slots[k]];
			for (let i = start; i < pool.length; i++) {
				const c = pool[i];
				if (team.some(t => t.base === c.base)) continue;
				team.push(c);
				if (dfs(k + 1, slots[k + 1] === slots[k] ? i + 1 : 0, total + c.points)) return true;
				team.pop();
			}
			return false;
		};
		return dfs(0, 0, 0) ? team.slice() : null;
	}
}

export default RandomSSBXTeams;
