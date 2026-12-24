import { TypeChart as BaseTypeChart } from '../../typechart';

/**
 * SSB X: el tipo Luz ("Light"), de La Verdad (#Grillo»). Ataca x2 a Siniestro y a Lucha y neutro a los demás. Recibe:
 * Siniestro y Lucha x1/4 (aquí x1/2; el resto, en la regla SSB X Sets), Fuego x1/2, y Veneno y Psíquico x2. No se paraliza.
 */
export const TypeChart: import('../../../sim/dex-data').ModdedTypeDataTable = {
	light: {
		isNonstandard: "Custom",
		damageTaken: {
			par: 3,
			Bug: 0,
			Dark: 2,
			Dragon: 0,
			Electric: 0,
			Fairy: 0,
			Fighting: 2,
			Fire: 2,
			Flying: 0,
			Ghost: 0,
			Grass: 0,
			Ground: 0,
			Ice: 0,
			Light: 0,
			Normal: 0,
			Poison: 1,
			Psychic: 1,
			Rock: 0,
			Steel: 0,
			Stellar: 0,
			Water: 0,
		},
	},
	dark: { inherit: true, damageTaken: { ...BaseTypeChart.dark.damageTaken, Light: 1 } },
	fighting: { inherit: true, damageTaken: { ...BaseTypeChart.fighting.damageTaken, Light: 1 } },
};
