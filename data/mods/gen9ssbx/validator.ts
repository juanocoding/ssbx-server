import { ssbxSets } from './sets';
import type { SSBXSet } from './types';

const toID = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Ids de movimientos escritos sin tilde → id real (toID quita las letras con tilde). */
const MOVE_ALIASES: { [id: string]: string } = { lamaldiciondeahmedadil: 'lamaldicindeahmedadil' };
export const TIER_ORDER = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D'];
/** Índice de la letra del tier (S=0, A=1, B=2, C=3, D=4); los sets sin rankear, 5. */
export const tierLetter = (tier: string | null) => (tier ? 'SABCD'.indexOf(tier[0]) : 5);

function findSet(set: PokemonSet): SSBXSet | string {
	const byName = ssbxSets.find(s => toID(s.name) === toID(set.name));
	if (byName) return byName;
	const bySpecies = ssbxSets.filter(s => toID(s.species) === toID(set.species));
	if (bySpecies.length === 1) return bySpecies[0];
	if (bySpecies.length > 1) {
		return `Hay varios sets de ${set.species} (${bySpecies.map(s => s.name).join(', ')}): pon como mote el nombre del set.`;
	}
	return `${set.name || set.species} no es un set enviado a La cocina del SSB.`;
}

/**
 * Validador de SSB X: cada Pokémon tiene que ser un set aprobado (especie, objeto, habilidad y
 * movimientos; en los huecos "A / B" se elige una opción). Naturaleza, EVs, IVs y mote se
 * copian del set aprobado. maxLetter: solo sets de ese tier o inferiores (S=0 ... D=4).
 */
export function validateSSBXSet(set: PokemonSet, maxLetter?: number): string[] | null {
	const found = findSet(set);
	if (typeof found === 'string') return [found];
	const s = found;
	const label = `${s.name} (${s.species})`;
	const problems: string[] = [];
	if (maxLetter !== undefined && tierLetter(s.tier) < maxLetter) {
		problems.push(`${label} está en ${s.tier}, por encima del tier de este formato.`);
	}
	if (toID(set.species) !== toID(s.species)) problems.push(`${label} tiene que ser ${s.species}.`);
	if (toID(set.item) !== toID(s.item)) problems.push(`${label} tiene que llevar ${s.item || 'ningún objeto'}.`);
	const abilities = s.abilities || [s.ability];
	const ability = abilities.find(a => toID(a) === toID(set.ability));
	if (!ability) problems.push(`${label} tiene que tener ${abilities.join(' o ')}.`);
	const userMoves = (set.moves || []).map(m => MOVE_ALIASES[toID(m)] || toID(m)).filter(Boolean);
	const chosen: string[] = [];
	const used = new Set<number>();
	for (const options of s.moves) {
		const i = userMoves.findIndex((m, j) => !used.has(j) && options.some(o => toID(o) === m));
		if (i < 0) {
			problems.push(`${label} tiene que llevar ${options.join(' o ')}.`);
			continue;
		}
		used.add(i);
		chosen.push(options.find(o => toID(o) === userMoves[i])!);
	}
	if (userMoves.length > s.moves.length) problems.push(`${label} solo puede llevar ${s.moves.length} movimientos.`);
	if (problems.length) return problems;
	// Normaliza al set aprobado
	set.name = s.name;
	set.species = s.species;
	set.item = s.item;
	set.ability = ability!;
	set.moves = chosen;
	set.nature = s.nature;
	set.evs = { ...s.evs };
	set.ivs = { ...s.ivs };
	set.gender = s.gender;
	set.level = 100;
	return null;
}

export function validateSSBXTeam(team: PokemonSet[]): string[] | void {
	const seen = new Set<string>();
	for (const set of team) {
		const id = toID(set.name);
		if (seen.has(id)) return [`No puedes repetir el set ${set.name}.`];
		seen.add(id);
	}
}
