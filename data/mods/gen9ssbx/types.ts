/** Un set aprobado de La cocina del SSB (generado en sets.ts por tools/ssbx/sync-cocina.js). */
export interface SSBXSet {
	name: string;
	species: string;
	item: string;
	ability: string;
	/** Habilidades a elegir ("Ability: A / B" en el paste); ability es la primera. */
	abilities?: string[];
	/** Cada hueco es una lista de opciones ("A / B" en el paste). */
	moves: string[][];
	nature: string;
	evs: StatsTable;
	ivs: StatsTable;
	gender: string;
	/** false = enviado a La cocina pero aún sin aprobar. */
	approved: boolean;
	/** Tier del VR (S, A+, ..., D) o null si aún no está rankeado. */
	tier: string | null;
	mode: string;
	description: string;
	/** Tipos nuevos (cambio de tipo). */
	types?: string[];
	/** Stats base reordenadas. */
	baseStats?: StatsTable;
	customMove?: string;
	customAbility?: string;
}
