// El calendario del Super Sala Bros 2027 y las tiers del evento.
//
// - TIERS: id → nombre, otros nombres con los que se puede pedir, y formato del servidor (config/formats.ts).
//   Las reglas y los baneos de cada formato están en data/mods/gen9ssbx/tiers.ts.
//   `formato: null` = todavía no están sus reglas: no se puede jugar como oficial. En los torneos de test se usa
//   `provisional` y el bot lo avisa. (Worst Ones y All Stars se hacen al final, con el uso de los torneos oficiales.)
//   guia: su nombre en restricciones.js. mejorDe: en sus torneos, cada cruce es al mejor de esos combates.
// - CALENDARIO: las fechas en orden. Los oficiales se juegan en este orden (el aviso de cada día en Discord, aviso.js, va por la fecha).
import { normalizar } from './util.js';

const SINGLES = 'gen9ssbx';

export const TIERS = {
	randombattle: { nombre: 'SSB Random Battle', guia: 'Random Battle', formato: 'gen9ssbxrandombattle', alias: ['random battle', 'randbats', 'random'] },
	norecovery: { nombre: 'No Recovery', guia: 'No Recovery', formato: 'gen9ssbxnorecovery', alias: [] },
	inverse: { nombre: 'Inverse', guia: 'Inverse', formato: 'gen9ssbxinverse', alias: ['ssb inverse'] },
	vgc: { nombre: 'SSB VGC', guia: 'SSB VGC', formato: 'gen9ssbxvgc', alias: ['vgc'] },
	cleanfield: { nombre: 'Clean Field', guia: 'Clean Field', formato: 'gen9ssbxcleanfield', alias: [] },
	uu: { nombre: 'SSB UU', guia: 'SSB UU / DUU', formato: 'gen9ssbxuu', alias: ['uu'] },
	nopivot: { nombre: 'No Pivot', guia: 'No Pivot', formato: 'gen9ssbxnopivot', alias: [] },
	superrankbros: { nombre: 'Super Rank Bros', guia: 'Super Rank Bros', formato: 'gen9ssbx', alias: ['rank bros', 'srb'] },
	timemachine: { nombre: 'SSB Time Machine', guia: 'SSB Time Machine', formato: 'gen9ssbxtimemachinerandombattle', alias: ['time machine'] },
	timemachinecc1v1: { nombre: 'SSB Time Machine CC1v1', guia: 'SSB Time Machine', mejorDe: 5, formato: 'gen9ssbxtimemachinecc1v1', alias: ['time machine cc1v1', 'cc1v1'] },
	doublesrandombattle: { nombre: 'SSB Doubles Random Battle', guia: 'Random Battle', formato: 'gen9ssbxdoublesrandombattle', alias: ['doubles random battle', 'doubles random'] },
	aggressivemons: { nombre: 'Aggressive Mons', guia: 'Aggressive Mons', formato: 'gen9ssbxaggressivemons', alias: ['aggresive mons', 'agressive mons'] },
	bajandodepeso: { nombre: 'Bajando de Peso', guia: 'Bajando de Peso', formato: 'gen9ssbxbajandodepeso', alias: [] },
	battlespot: { nombre: 'SSB Battle Spot', guia: 'SSB Battle Spot', mejorDe: 3, formato: 'gen9ssbxbattlespot', alias: ['battle spot'] },
	doublesou: { nombre: 'SSB Doubles OU', guia: 'SSB OU / DOU', formato: 'gen9ssbxdoublesou', alias: ['doubles ou'] },
	genpar: { nombre: 'Gen Par', guia: 'Gen Par / Impar', formato: 'gen9ssbxgenpar', alias: [] },
	muchocuidado: { nombre: 'Mucho Cuidado', guia: 'Mucho Cuidado', formato: 'gen9ssbxmuchocuidado', alias: [] },
	ou: { nombre: 'SSB OU', guia: 'SSB OU / DOU', formato: 'gen9ssbxou', alias: ['ou'] },
	twisteddimension: { nombre: 'Twisted Dimension', guia: 'Twisted Dimension', formato: 'gen9ssbxtwisteddimension', alias: [] },
	doublesuu: { nombre: 'SSB Doubles UU', guia: 'SSB UU / DUU', formato: 'gen9ssbxdoublesuu', alias: ['doubles uu'] },
	genimpar: { nombre: 'Gen Impar', guia: 'Gen Par / Impar', formato: 'gen9ssbxgenimpar', alias: [] },
	worstones: { nombre: 'SSB Worst Ones', guia: 'SSB Worst Ones', formato: null, provisional: SINGLES, alias: ['worst ones'] },
	allstars: { nombre: 'SSB All Stars', guia: 'SSB All Stars', formato: null, provisional: SINGLES, alias: ['all stars'] },
};

const dia = (fecha, tier, x = 1) => ({ fecha: `2027-01-${String(fecha).padStart(2, '0')}`, tier, x });
/** Temporada 1 (enero de 2027). Los días 14 y 21 son de descanso. x: por cuánto se multiplican los puntos. */
export const CALENDARIO = [
	dia(2, 'randombattle'), dia(3, 'norecovery'),
	dia(4, 'superrankbros'), dia(5, 'vgc'), dia(6, 'cleanfield'), dia(7, 'uu'), dia(8, 'nopivot'), dia(9, 'inverse'), dia(10, 'timemachine', 2),
	dia(11, 'superrankbros'), dia(12, 'aggressivemons'), dia(13, 'bajandodepeso'), dia(15, 'battlespot'), dia(16, 'doublesou'), dia(17, 'timemachinecc1v1', 2),
	dia(18, 'genpar'), dia(19, 'muchocuidado'), dia(20, 'ou'), dia(22, 'twisteddimension'), dia(23, 'doublesuu'), dia(24, 'superrankbros', 2),
	dia(25, 'randombattle'), dia(26, 'genimpar'), dia(27, 'worstones'), dia(28, 'allstars'), dia(29, 'superrankbros', 2),
];

/** "2027-01-02" → "2 de enero". */
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const fechaCorta = f => `${Number(f.slice(8))} de ${MESES[Number(f.slice(5, 7)) - 1]}`;

const POR_NOMBRE = new Map();
for (const [id, t] of Object.entries(TIERS)) {
	for (const n of [id, t.nombre, ...t.alias]) POR_NOMBRE.set(normalizar(n), id);
}
/** El id de la tier escrita por alguien ("ssb uu", "SSB UU", "uu"), o null. */
export const buscarTier = texto => POR_NOMBRE.get(normalizar(texto)) ?? null;

/** El de los oficiales y el que se usa si no se dice otro: server/tournaments/generator-swiss.ts. */
export const SISTEMA = 'swiss';
export const SISTEMAS = {
	swiss: { nombre: 'Suizo', orden: 'swiss, , ' },
	elimination: { nombre: 'Single Elimination', orden: 'elimination, , ' },
	doubleelimination: { nombre: 'Double Elimination', orden: 'elimination, , 2' },
	roundrobin: { nombre: 'Round Robin', orden: 'roundrobin, , ' },
};
// Los más largos primero: "double elimination" acaba también en "elimination".
const FORMAS = [
	['swiss', ['swiss', 'suizo']],
	['doubleelimination', ['doubleelimination', 'dobleeliminacion', 'doubleelim', 'dobleelim', 'eliminaciondoble']],
	['elimination', ['singleelimination', 'eliminacionsimple', 'eliminaciondirecta', 'elimination', 'eliminacion', 'elim']],
	['roundrobin', ['roundrobin', 'todoscontratodos', 'rr']],
];

/** "no pivot, double elimination" → { tier: 'nopivot', textoTier: 'no pivot', sistema: 'doubleelimination' }. La coma es opcional. */
export function leerPedido(texto) {
	const partes = String(texto ?? '').replace(/[[\]()]/g, ' ').split(',').map(p => p.trim()).filter(Boolean);
	const exacto = t => FORMAS.find(([, formas]) => formas.includes(normalizar(t)))?.[0] ?? null;
	if (partes.length > 1) {
		return { textoTier: partes[0], tier: buscarTier(partes[0]), sistema: exacto(partes.slice(1).join(' ')), sobra: partes.slice(1).join(', ') };
	}
	const palabras = (partes[0] ?? '').split(/\s+/).filter(Boolean);
	for (let n = Math.min(4, palabras.length); n >= 1; n--) {
		const sistema = exacto(palabras.slice(-n).join(' '));
		if (!sistema) continue;
		const textoTier = palabras.slice(0, -n).join(' ');
		return { textoTier, tier: buscarTier(textoTier), sistema, sobra: '' };
	}
	return { textoTier: palabras.join(' '), tier: buscarTier(palabras.join(' ')), sistema: null, sobra: '' };
}
