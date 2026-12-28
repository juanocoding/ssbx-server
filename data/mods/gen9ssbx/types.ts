/** Un set aprobado de La cocina del SSB (generado en sets.ts por tools/ssbx/sync-cocina.js). */
export interface SSBXSet {
	name: string;
	species: string;
	item: string;
	/** Objetos a elegir ("@ A / B" en el paste); item es el primero. */
	items?: string[];
	ability: string;
	/** Habilidades a elegir ("Ability: A / B" en el paste); ability es la primera. */
	abilities?: string[];
	/** Cada hueco es una lista de opciones ("A / B" en el paste). */
	moves: string[][];
	nature: string;
	evs: StatsTable;
	ivs: StatsTable;
	gender: string;
	/** Nivel del set (sin poner = 100). */
	/** Como en el paste de La cocina (en los combates aleatorios). */
	shiny?: boolean;
	level?: number;
	/** false = enviado a La cocina pero aún sin aprobar. */
	approved: boolean;
	/** Tier del VR (S, A+, ..., D) o null si aún no está rankeado. */
	tier: string | null;
	mode: string;
	description: string;
	/** Tipos nuevos (cambio de tipo). */
	types?: string[];
	/** Stats base reordenadas. */
	happiness?: number;
	baseStats?: StatsTable;
	customMove?: string;
	/** Potencia, precisión y PP del movimiento custom en La cocina (solo los que son un número). */
	customData?: { bp?: number, acc?: number, pp?: number };
	customAbility?: string;
	/** Datos de la tarjeta del set en La cocina (para /ssb). */
	card?: SSBXCard;
}

/** Un set de SSB anteriores (Time Machine, generado en timemachine-sets.ts): cada lista son opciones, se elige una al azar. */
export interface TimeMachineSet {
	name: string;
	species: string;
	items: string[];
	abilities: string[];
	moves: string[][];
	natures: string[];
	evs: StatsTable[];
	ivs: StatsTable;
	gender: string;
	level?: number;
	happiness?: number;
	shiny?: boolean;
	teraTypes?: string[];
	hpType?: string;
}

export interface SSBXCard {
	/** El paste tal cual está en La cocina. */
	text: string;
	approvalNumber: number | null;
	origTypes: string[];
	statsLine: string | null;
	custom: { kind: string, name: string, line: string | null } | null;
	customAbilityName: string | null;
	abilityDescription: string;
}
