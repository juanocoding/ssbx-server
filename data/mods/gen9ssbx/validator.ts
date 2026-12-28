import { ssbxSets } from './sets';
import { SSBX_TIERS, SUPER_RANK_BROS, concreteReasons, setReasons, teamProblems } from './tiers';
import type { SSBXSet } from './types';
import type { ModdedDex } from '../../../sim/dex';

const toID = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Ids de movimientos escritos sin tilde → id real (toID quita las letras con tilde). */
const MOVE_ALIASES: { [id: string]: string } = { lamaldiciondeahmedadil: 'lamaldicindeahmedadil' };
export const TIER_ORDER = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D'];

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

const STATS: StatID[] = ['hp', 'atk', 'def', 'spa', 'spd', 'spe'];
const STAT_LABELS: { [k in StatID]: string } = { hp: 'HP', atk: 'Atk', def: 'Def', spa: 'SpA', spd: 'SpD', spe: 'Spe' };
const NEUTRAL_NATURES = ['', 'hardy', 'docile', 'serious', 'bashful', 'quirky'];
/** "252 Atk / 4 SpD / 252 Spe" (solo las stats distintas de `skip`). */
function spread(stats: StatsTable, skip: number) {
	return STATS.filter(st => stats[st] !== skip).map(st => `${stats[st]} ${STAT_LABELS[st]}`).join(' / ') || 'ninguno';
}
/** EVs / IVs del set del jugador como tabla completa (sin EVs = 0; IV sin poner = 31, como en Showdown). */
function fullStats(stats: Partial<StatsTable> | undefined, fill: number): StatsTable {
	const out = {} as StatsTable;
	for (const st of STATS) {
		const v = stats?.[st];
		out[st] = typeof v === 'number' && !isNaN(v) ? v : fill;
	}
	return out;
}
const sameStats = (a: StatsTable, b: StatsTable) => STATS.every(st => a[st] === b[st]);

/**
 * Validador de SSB X: cada Pokémon tiene que ser exactamente un set de La cocina: especie, objeto, habilidad,
 * movimientos (en los huecos "A / B" se elige una opción), naturaleza, EVs, IVs, nivel (100 si no dice otro) y, si
 * el set lo fija, el género. El mote puede cambiar. Con `tierId` (tiers.ts), además tiene que cumplir la restricción del día.
 */
export function validateSSBXSet(set: PokemonSet, dex: ModdedDex, tierId = ''): string[] | null {
	const found = findSet(set);
	if (typeof found === 'string') return [found];
	const s = found;
	const label = `${s.name} (${s.species})`;
	if (!s.approved) return [`${label} todavía no está aprobado en La cocina.`];
	const problems: string[] = [];
	if (toID(set.species) !== toID(s.species)) problems.push(`${label} tiene que ser ${s.species}.`);
	const items = s.items || [s.item];
	const item = items.find(i => toID(i) === toID(set.item));
	if (item === undefined) problems.push(`${label} tiene que llevar ${items.join(' o ') || 'ningún objeto'}.`);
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
	const nature = toID(set.nature || '');
	const wantNature = toID(s.nature || '');
	const bothNeutral = NEUTRAL_NATURES.includes(nature) && NEUTRAL_NATURES.includes(wantNature);
	if (nature !== wantNature && !bothNeutral) {
		problems.push(`${label} tiene que ser de naturaleza ${s.nature || 'neutra'} (no ${set.nature || 'sin naturaleza'}).`);
	}
	const evs = fullStats(set.evs, 0);
	if (!sameStats(evs, s.evs)) {
		problems.push(`${label} tiene que llevar estos EVs: ${spread(s.evs, 0)} (lleva ${spread(evs, 0)}).`);
	}
	const ivs = fullStats(set.ivs, 31);
	if (!sameStats(ivs, s.ivs)) {
		const want = spread(s.ivs, 31);
		problems.push(`${label} tiene que llevar estos IVs: ${want === 'ninguno' ? 'todos a 31' : want + ' (el resto, 31)'} ` +
			`(lleva ${spread(ivs, 31) === 'ninguno' ? 'todos a 31' : spread(ivs, 31)}).`);
	}
	const level = s.level || 100;
	// Sin nivel o con el 100 de siempre, se pone solo el del set (Gallade-Mega, 86).
	if (![100, level].includes(set.level || 100)) problems.push(`${label} tiene que ser nivel ${level}.`);
	if (s.gender && set.gender && set.gender !== s.gender) {
		problems.push(`${label} tiene que ser ${s.gender === 'F' ? 'hembra' : s.gender === 'M' ? 'macho' : 'sin género'}.`);
	}
	if (problems.length) return problems;
	const reasons = concreteReasons({ set: s, item: item!, ability: ability!, moves: chosen }, tierId, dex);
	if (reasons.length) {
		// Con otra de sus opciones ("A / B") sí valdría.
		const other = !setReasons(s, tierId, dex).length;
		return [`${label} no se puede usar en ${SSBX_TIERS[tierId].name}${other ? ' con esa opción' : ''}: ${reasons.join(', ')}.`];
	}
	// Normaliza al set aprobado
	set.name = s.name;
	set.species = s.species;
	set.item = item!;
	set.ability = ability!;
	set.moves = chosen;
	set.nature = s.nature;
	set.evs = { ...s.evs };
	set.ivs = { ...s.ivs };
	set.gender = s.gender;
	set.level = level;
	if (s.happiness === undefined) delete set.happiness;
	else set.happiness = s.happiness;
	return null;
}

/** El equipo ya validado Pokémon a Pokémon (con el nombre del set puesto): puntos, estructura y especies. */
export function validateSSBXTeam(team: PokemonSet[], dex: ModdedDex, tierId = ''): string[] | void {
	const sets = team.map(set => ssbxSets.find(s => toID(s.name) === toID(set.name))).filter(s => !!s);
	// (Si alguno no es un set de La cocina, ya lo ha dicho validateSSBXSet.)
	if (sets.length !== team.length) return;
	const problems = teamProblems(sets, (SSBX_TIERS[tierId] || SUPER_RANK_BROS).team, dex);
	if (problems.length) return problems;
}
