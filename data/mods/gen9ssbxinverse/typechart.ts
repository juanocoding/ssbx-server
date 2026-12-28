import { TypeChart as BaseTypeChart } from '../../typechart';
import { TypeChart as SSBXTypeChart } from '../gen9ssbx/typechart';

/**
 * La tabla de SSB X al revés: débil ↔ resiste, y las inmunidades pasan a ser debilidades. Al invertir la tabla (y no el
 * resultado, como Inverse Mod), las habilidades custom que la miran (Wonder of U, The Fool, Panchitada Histórica...) también
 * la ven al revés. Lo que no es un tipo (parálisis, polvos, Prankster...) se queda igual.
 */
const INVERTED: { [value: number]: number } = { 0: 0, 1: 2, 2: 1, 3: 1 };
const charts: { [id: string]: { damageTaken?: { [type: string]: number } } } = { ...BaseTypeChart, ...SSBXTypeChart } as any;
const isType = (name: string) => name.toLowerCase() in charts;

const inverted: { [id: string]: { inherit: true, damageTaken: { [type: string]: number } } } = {};
for (const id in charts) {
	const damageTaken: { [type: string]: number } = {};
	for (const [key, value] of Object.entries(charts[id].damageTaken || {})) {
		damageTaken[key] = isType(key) && key !== key.toLowerCase() ? INVERTED[value] : value;
	}
	inverted[id] = { inherit: true, damageTaken };
}
export const TypeChart = inverted as import('../../../sim/dex-data').ModdedTypeDataTable;
