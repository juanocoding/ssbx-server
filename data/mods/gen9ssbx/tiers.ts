import { ssbxSets } from './sets';
import type { SSBXSet } from './types';
import type { ModdedDex } from '../../../sim/dex';

/**
 * Las tiers del evento: qué Pokémon se pueden usar cada día y qué equipos valen. Son las mismas reglas que las
 * restricciones de "Generar pokepaste" y los formatos de "Generar equipos" de La cocina (index.html y
 * js/ssb-customs.js); tools/ssbx/test-tiers.js comprueba que las dos dan lo mismo con todos los sets.
 *
 * Se calculan con los sets que tenga el servidor en cada momento, así que se actualizan solas con /ssbxsync.
 */
const toID = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const ids = (text: string) => new Set(text.split(',').map(toID).filter(Boolean));

// ─────────────── Listas ───────────────

const PIVOT_MOVES = ids(`Chilly Reception, Flip Turn, Parting Shot, Shed Tail, Teleport, U-turn, Volt Switch, Baton Pass,
	Cuervopunzada, Rage Bait, Liberation Beat`);
/** Curarse estados (Heal Bell, Aromatherapy, Refresh, Take Heart) sí se permite en No Recovery. */
const RECOVERY_MOVES = ids(`Absorb, Aqua Ring, Bitter Blade, Bouncy Bubble, Drain Punch, Draining Kiss, Dream Eater, Floral Healing,
	Giga Drain, Grassy Terrain, Heal Order, Heal Pulse, Healing Wish, Horn Leech, Ingrain, Jungle Healing, Leech Life, Leech Seed,
	Life Dew, Lunar Blessing, Lunar Dance, Matcha Gotcha, Mega Drain, Milk Drink, Moonlight, Morning Sun, Oblivion Wing, Pain Split,
	Parabolic Charge, Purify, Recover, Rest, Revival Blessing, Roost, Shore Up, Slack Off, Soft-Boiled, Strength Sap, Swallow,
	Synthesis, Wish, MM..FOOD, Fire Gotcha, Mayonaka Heart Tune, Schizophrenic Paranoia, Drive Check`);
const RECOVERY_ITEMS = ids(`Leftovers, Black Sludge, Shell Bell, Berry Juice, Sitrus Berry, Oran Berry, Figy Berry, Wiki Berry,
	Mago Berry, Aguav Berry, Iapapa Berry, Enigma Berry, Berry, Gold Berry`);
const RECOVERY_ABILITIES = ids(`Regenerator, Poison Heal, Grassy Surge, Hospitality, Rain Dish, Ice Body, Dry Skin, Water Absorb,
	Volt Absorb, Earth Eater, Cheek Pouch, Seed Sower, Eclipse Surge, Glitch, Plantera, Weather Blessing, Gold Experience,
	Falta Envido y Truco, Power of the Tide, Valar Dohaeris, Soul Terrain, Sello Roto, En Busca de la Perfeccion`);
/** Lo que pone algo en el campo. Quitarlo (Defog, Rapid Spin...) sí se permite en Clean Field. */
const FIELD_MOVES = ids(`Reflect, Light Screen, Aurora Veil, Baddy Bad, Glitzy Glow, G-Max Resonance, Stealth Rock, Spikes,
	Toxic Spikes, Sticky Web, Ceaseless Edge, Stone Axe, G-Max Steelsurge, G-Max Stonesurge, Electric Terrain, Grassy Terrain,
	Misty Terrain, Psychic Terrain, Rain Dance, Sunny Day, Sandstorm, Hail, Snowscape, Chilly Reception, Trick Room, Magic Room,
	Wonder Room, Gravity, Tailwind, G-Max Cannonade, G-Max Vine Lash, G-Max Wildfire, G-Max Volcalith, New World,
	La Maldición de Ahmed Adil, Burning Rock, Electrodynamics, Mayonaka Heart Tune, Moon On Glacial River, Doble Voto`);
const FIELD_ABILITIES = ids(`Drizzle, Drought, Sand Stream, Snow Warning, Sand Spit, Orichalcum Pulse, Primordial Sea, Desolate Land,
	Delta Stream, Electric Surge, Grassy Surge, Misty Surge, Psychic Surge, Hadron Engine, Seed Sower, Toxic Debris, November Rain,
	Eclipse Surge, Medio Tempo, Made In Heaven, Ice Age, Wonder Wintertide, Happy Day, Downburst Surge, Soul Terrain, Vaporizacion`);
/** Restricción viable: el equipo lleva algo que quite trampas y algo que las ponga. */
const HAZARD_REMOVAL = ids(`Rapid Spin, Mortal Spin, Tidy Up, Defog, Court Change, G-Max Wind Rage, Pressurized Steam, Nuh-Huh,
	Sweep Up, Tienes Toda la Razón`);
const HAZARD_SETTING = ids(`G-Max Steelsurge, Stealth Rock, Spikes, Toxic Spikes, Ceaseless Edge, Sticky Web, Stone Axe,
	G-Max Stonesurge, Burning Rock, Electrodynamics`);
const HAZARD_SETTING_ABILITIES = ids(`Toxic Debris`);

const MAX_WEIGHT_KG = 100;

// Mucho Cuidado: habilidades que cambian las debilidades.
const IMMUNITY_ABILITIES: { [ability: string]: string[] } = {
	levitate: ['Ground'], eelevate: ['Ground'], eartheater: ['Ground'], madeinheaven: ['Ground'], baensesucios: ['Ground'],
	thefool: ['Ground'],
	flashfire: ['Fire'], wellbakedbody: ['Fire'], iceage: ['Fire'],
	waterabsorb: ['Water'], stormdrain: ['Water'], dryskin: ['Water'], aguapurificadora: ['Water'], happyday: ['Water'],
	voltabsorb: ['Electric'], lightningrod: ['Electric'], motordrive: ['Electric'],
	sapsipper: ['Grass'],
};
const HALVING_ABILITIES: { [ability: string]: string[] } = {
	thickfat: ['Fire', 'Ice'], heatproof: ['Fire'], waterbubble: ['Fire'], purifyingsalt: ['Ghost'],
};
const AMPLIFYING_ABILITIES: { [ability: string]: string[] } = { fluffy: ['Fire'], dryskin: ['Fire'] };
/** Habilidades que le cambian el tipo al entrar. */
const TYPE_ABILITIES: { [ability: string]: string[] } = { powerofthetide: ['Water'], laverdad: ['Light'] };
/** Tipos que atacan (sin Luz ni Astral, que no son de la tabla normal). */
const ATTACK_TYPES = ['Bug', 'Dark', 'Dragon', 'Electric', 'Fairy', 'Fighting', 'Fire', 'Flying', 'Ghost', 'Grass', 'Ground', 'Ice',
	'Normal', 'Poison', 'Psychic', 'Rock', 'Steel', 'Water'];

// ─────────────── Restricciones de cada Pokémon ───────────────

/** Un set ya elegido (sin barras). `set` es el de La cocina del que sale. */
interface Concrete { set: SSBXSet; moves: string[]; ability: string; item: string }
/** Por qué no se puede usar (vacío = se puede). */
type Restriction = (c: Concrete, dex: ModdedDex) => string[];

const movesIn = (c: Concrete, list: Set<string>) => c.moves.filter(m => list.has(toID(m)));

function genParity(parity: 0 | 1): Restriction {
	return (c, dex) => {
		const species = dex.species.get(c.set.species);
		// Los CAP cuentan como pares. Las megas y formas regionales van con la generación de su especie original.
		if (species.num < 0) return parity ? ['CAP (par)'] : [];
		const { gen } = dex.species.get(species.baseSpecies);
		return gen % 2 === parity ? [] : [`gen ${gen}`];
	};
}

/** Las debilidades que tiene de verdad: tipos del set y habilidades que las quitan, bajan o suben. Ignora el Teratipo. */
function weaknesses(c: Concrete, dex: ModdedDex) {
	const ability = toID(c.ability);
	const types = TYPE_ABILITIES[ability] || c.set.types || dex.species.get(c.set.species).types;
	const x4: string[] = [], x2: string[] = [];
	// Wonder of U: todas sus debilidades son resistencias.
	if (ability === 'wonderofu') return { x4, x2 };
	for (const type of ATTACK_TYPES) {
		if (!dex.getImmunity(type, types) || IMMUNITY_ABILITIES[ability]?.includes(type)) continue;
		let mod = dex.getEffectiveness(type, types);
		if (ability === 'panchitadahistrica') {
			if (type === 'Poison') continue;
			for (const extra of ['Grass', 'Steel']) mod += Math.min(0, dex.getEffectiveness(type, extra));
		}
		if (HALVING_ABILITIES[ability]?.includes(type)) mod--;
		if (AMPLIFYING_ABILITIES[ability]?.includes(type)) mod++;
		if (mod >= 2) x4.push(type);
		else if (mod === 1) x2.push(type);
	}
	return { x4, x2 };
}

const RESTRICTIONS: { [id: string]: Restriction } = {
	norecovery: c => [
		...movesIn(c, RECOVERY_MOVES),
		...(RECOVERY_ITEMS.has(toID(c.item)) ? [c.item] : []),
		...(RECOVERY_ABILITIES.has(toID(c.ability)) ? [c.ability] : []),
	],
	nopivot: c => movesIn(c, PIVOT_MOVES),
	cleanfield: c => [...movesIn(c, FIELD_MOVES), ...(FIELD_ABILITIES.has(toID(c.ability)) ? [c.ability] : [])],
	aggressivemons: (c, dex) => [
		...(c.moves.length === 4 ? [] : [`${c.moves.length} movimientos`]),
		...c.moves.filter(m => dex.moves.get(m).category === 'Status'),
	],
	bajandodepeso: (c, dex) => {
		const { weightkg } = dex.species.get(c.set.species);
		return weightkg < MAX_WEIGHT_KG ? [] : [`${weightkg} kg`];
	},
	muchocuidado: (c, dex) => {
		const { x4, x2 } = weaknesses(c, dex);
		if (x4.length || x2.length >= 4) return [];
		return [`${x2.length} ${x2.length === 1 ? 'debilidad' : 'debilidades'}`];
	},
	genpar: genParity(0),
	genimpar: genParity(1),
	uu: c => ('BCD'.includes(c.set.tier?.[0] || '-') ? [] : [`tier ${c.set.tier || 'sin poner'}`]),
};

// ─────────────── Reglas del equipo ───────────────

const TEAM_SIZE = 6;
export const TIER_POINTS: { [tier: string]: number } = {
	'S': 10, 'A+': 9, 'A': 8, 'A-': 7, 'B+': 6, 'B': 5, 'B-': 4, 'C+': 3, 'C': 2, 'C-': 1, 'D': 0,
};
const LETTERS = 'SABCD';

interface TeamRules {
	maxPoints: number;
	/** Estructuras permitidas por letra de tier (A = A+/A/A-); sin poner = cualquiera. */
	structures?: string[];
	maxS?: number;
	maxAPlus?: number;
	maxBPlus?: number;
	/** Mínimo de cada letra. */
	min?: { [letter: string]: number };
	/** Con S hay que llevar D, y S no va con A+. */
	sNeedsD?: boolean;
}
const TEAM_RULES: { [id: string]: TeamRules } = {
	// Restricción clásica: como en La cocina, pero sin el mínimo de 30 puntos.
	classic: { maxPoints: 32, structures: ['SABBCD', 'AABBCC'], maxS: 1, maxAPlus: 1, sNeedsD: true },
	ou: { maxPoints: 52, maxS: 1 },
	uu: { maxPoints: Infinity, maxBPlus: 2, min: { C: 1, D: 1 } },
};

/** Los problemas de un equipo de sets de La cocina (vacío = vale). */
export function teamProblems(team: SSBXSet[], rulesId: string, dex: ModdedDex): string[] {
	const rules = TEAM_RULES[rulesId];
	const problems: string[] = [];
	if (team.length !== TEAM_SIZE) problems.push(`El equipo tiene que llevar ${TEAM_SIZE} Pokémon (lleva ${team.length}).`);
	const bases = new Set<string>();
	for (const s of team) {
		const base = dex.species.get(s.species).baseSpecies;
		if (bases.has(base)) problems.push(`No puedes repetir especie (${base}).`);
		bases.add(base);
	}
	const unranked = team.filter(s => !s.tier || !(s.tier in TIER_POINTS));
	if (unranked.length) {
		problems.push(`Sin tier en La cocina, todavía no se puede usar: ${unranked.map(s => s.species).join(', ')}.`);
		return problems;
	}
	const count = (tier: string) => team.filter(s => s.tier === tier).length;
	const letter = (l: string) => team.filter(s => s.tier![0] === l).length;
	const points = team.reduce((sum, s) => sum + TIER_POINTS[s.tier!], 0);
	if (points > rules.maxPoints) problems.push(`El equipo suma ${points} puntos y el máximo es ${rules.maxPoints}.`);
	if (rules.maxS !== undefined && count('S') > rules.maxS) problems.push(`Máximo ${rules.maxS} Pokémon de tier S.`);
	if (rules.maxAPlus !== undefined && count('A+') > rules.maxAPlus) problems.push(`Máximo ${rules.maxAPlus} Pokémon de tier A+.`);
	if (rules.maxBPlus !== undefined && count('B+') > rules.maxBPlus) problems.push(`Máximo ${rules.maxBPlus} Pokémon de tier B+.`);
	if (rules.sNeedsD && count('S') && !letter('D')) problems.push('Si llevas un S tienes que llevar un D.');
	if (rules.sNeedsD && count('S') && count('A+')) problems.push('No puedes llevar un S y un A+ en el mismo equipo.');
	for (const l in rules.min) {
		if (letter(l) < rules.min[l]) problems.push(`Tienes que llevar al menos ${rules.min[l]} Pokémon de tier ${l}.`);
	}
	if (rules.structures && team.length === TEAM_SIZE) {
		const structure = [...LETTERS].map(l => l.repeat(letter(l))).join('');
		if (!rules.structures.includes(structure)) {
			problems.push(`Las tiers del equipo tienen que ser ${rules.structures.join(' o ')} (A vale por A+, A y A-, y así todas) y son ${structure}.`);
		}
	}
	return problems;
}

/** Que haya algo que quite trampas y algo que las ponga (restricción viable de La cocina). */
export function hasHazardRoles(team: { moves: string[], ability: string }[]) {
	return team.some(s => s.moves.some(m => HAZARD_REMOVAL.has(toID(m)))) &&
		team.some(s => HAZARD_SETTING_ABILITIES.has(toID(s.ability)) || s.moves.some(m => HAZARD_SETTING.has(toID(m))));
}

// ─────────────── Tiers ───────────────

export interface SSBXTier {
	/** Nombre del formato sin "[Gen 9] SSB X ". */
	name: string;
	desc: string;
	/** Restricción de cada Pokémon (RESTRICTIONS). */
	restriction?: string;
	/** Reglas del equipo (TEAM_RULES). */
	team: string;
	doubles?: boolean;
	/** Cuántos de los 6 se eligen para jugar en la vista previa. */
	pick?: number;
	mod?: string;
	/** Reglas de más del combate (rulesets.ts). No se pueden llamar como un formato: "SSB X Inverse" sería la propia tier. */
	ruleset?: string[];
}

const CLASSIC = 'Restricción clásica: 32 puntos como máximo.';
/** Super Rank Bros es el formato SSB X de siempre. */
export const SUPER_RANK_BROS: SSBXTier = { name: '', desc: '', team: 'classic' };
/** Las de los torneos, en el orden del calendario. La clave es el id del formato sin "gen9ssbx". */
export const SSBX_TIERS: { [id: string]: SSBXTier } = {
	norecovery: {
		name: 'No Recovery', team: 'classic', restriction: 'norecovery',
		desc: `Sin Pokémon que se curen: ni movimientos de curar o drenar, ni objetos, ni habilidades. Curarse estados sí vale. ${CLASSIC}`,
	},
	inverse: {
		name: 'Inverse', team: 'classic', mod: 'gen9ssbxinverse', ruleset: ['SSB X Inverse Rule'],
		desc: `La tabla de tipos va al revés: lo que era poco eficaz o no afectaba ahora es supereficaz. ${CLASSIC}`,
	},
	vgc: {
		name: 'VGC', team: 'classic', doubles: true, pick: 4,
		desc: `Dobles: llevas 6 Pokémon y eliges 4 para cada combate. ${CLASSIC}`,
	},
	cleanfield: {
		name: 'Clean Field', team: 'classic', restriction: 'cleanfield',
		desc: `Sin Pokémon que pongan algo en el campo: pantallas, trampas, campos, climas, Trick Room, Magic Room, Tailwind... ${CLASSIC}`,
	},
	uu: {
		name: 'UU', team: 'uu', restriction: 'uu',
		desc: 'Solo Pokémon de B+ hacia abajo: máximo 2 B+ y al menos 1 C y 1 D. Sin límite de puntos.',
	},
	nopivot: {
		name: 'No Pivot', team: 'classic', restriction: 'nopivot',
		desc: `Sin Pokémon con movimientos que cambian al usuario (U-turn, Volt Switch, Teleport...). ${CLASSIC}`,
	},
	aggressivemons: {
		name: 'Aggressive Mons', team: 'classic', restriction: 'aggressivemons',
		desc: `Solo Pokémon con 4 ataques físicos o especiales. ${CLASSIC}`,
	},
	bajandodepeso: {
		name: 'Bajando de Peso', team: 'classic', restriction: 'bajandodepeso',
		desc: `Solo Pokémon de menos de ${MAX_WEIGHT_KG} kg. ${CLASSIC}`,
	},
	battlespot: {
		name: 'Battle Spot', team: 'classic', pick: 3,
		desc: `Individual: llevas 6 Pokémon y eliges 3 para cada combate. ${CLASSIC}`,
	},
	doublesou: {
		name: 'Doubles OU', team: 'ou', doubles: true,
		desc: 'Dobles con 52 puntos como máximo y 1 S. Puedes repetir A+, llevar S con A+ y no necesitas D.',
	},
	genpar: {
		name: 'Gen Par', team: 'classic', restriction: 'genpar',
		desc: `Solo Pokémon de generaciones pares. Los CAP cuentan como pares. ${CLASSIC}`,
	},
	muchocuidado: {
		name: 'Mucho Cuidado', team: 'classic', restriction: 'muchocuidado',
		desc: `Solo Pokémon con una debilidad x4 o al menos 4 debilidades, contando su habilidad. ${CLASSIC}`,
	},
	ou: {
		name: 'OU', team: 'ou',
		desc: '52 puntos como máximo y 1 S. Puedes repetir A+, llevar S con A+ y no necesitas D.',
	},
	twisteddimension: {
		name: 'Twisted Dimension', team: 'classic', ruleset: ['SSB X Twisted Rule'],
		desc: `Trick Room permanente. Si alguien usa el movimiento, se quita durante 5 turnos y luego vuelve. ${CLASSIC}`,
	},
	doublesuu: {
		name: 'Doubles UU', team: 'uu', restriction: 'uu', doubles: true,
		desc: 'Dobles con Pokémon de B+ hacia abajo: máximo 2 B+ y al menos 1 C y 1 D. Sin límite de puntos.',
	},
	genimpar: {
		name: 'Gen Impar', team: 'classic', restriction: 'genimpar',
		desc: `Solo Pokémon de generaciones impares. Los CAP no se pueden usar. ${CLASSIC}`,
	},
};

/** Por qué no se puede usar ese set concreto en la tier (vacío = se puede). */
export function concreteReasons(c: Concrete, tierId: string, dex: ModdedDex): string[] {
	const { restriction } = SSBX_TIERS[tierId] || {};
	return restriction ? [...new Set(RESTRICTIONS[restriction](c, dex))] : [];
}
/**
 * Lo mismo con el set de La cocina: si tiene opciones ("A / B"), se puede usar cuando vale alguna combinación. Los
 * motivos son los de la combinación que menos incumple.
 */
export function setReasons(set: SSBXSet, tierId: string, dex: ModdedDex): string[] {
	if (!SSBX_TIERS[tierId]?.restriction) return [];
	let combos: Concrete[] = [];
	for (const item of set.items || [set.item]) {
		for (const ability of set.abilities || [set.ability]) combos.push({ set, item, ability, moves: [] });
	}
	for (const options of set.moves) combos = combos.flatMap(c => options.map(m => ({ ...c, moves: [...c.moves, m] })));
	let best: string[] | null = null;
	for (const c of combos) {
		const reasons = concreteReasons(c, tierId, dex);
		if (!best || reasons.length < best.length) best = reasons;
	}
	return best || [];
}
/** Los sets aprobados que no se pueden usar en esa tier, con sus motivos. */
export function bannedSets(tierId: string, dex: ModdedDex) {
	return ssbxSets.filter(s => s.approved).map(set => ({ set, reasons: setReasons(set, tierId, dex) })).filter(b => b.reasons.length);
}
