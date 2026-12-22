// El calendario del evento para el chat (!rfaq calendario): una tabla como la de la hoja, con el ganador de cada
// torneo oficial debajo de su día y, debajo de la tabla, un desplegable con la guía de cada restricción. El bot la rehace y se la manda al servidor cada vez que cambia.
import { CALENDARIO, TIERS } from './calendario.js';
import { RESTRICCIONES } from './restricciones.js';
import { esc } from './util.js';

const DIAS = [
	['Lunes', '#ff7f7f'], ['Martes', '#ffcc99'], ['Miércoles', '#ffff99'], ['Jueves', '#ccffcc'],
	['Viernes', '#99ccff'], ['Sábado', '#ccccff'], ['Domingo', '#cc99ff'],
];
const PRIMERO = Date.UTC(2026, 11, 28); // lunes de la primera semana
const SEMANAS = 5;
const DESCANSOS = new Set(['2027-01-14', '2027-01-21']);
const BORDE = 'border:1px solid #555';

// Se abre con un clic; por dentro tiene su propio scroll, para no ocupar todo el chat.
const GUIA = `<details style="margin-top:5px;border:1px solid #555;border-radius:4px;background:#1d2332;color:#fff">` +
	`<summary style="padding:6px 9px;cursor:pointer;font-size:9pt"><b>📖 GUÍA DE RESTRICCIONES</b> <small>(pulsa para abrir)</small></summary>` +
	`<div style="max-height:320px;overflow-y:auto;background:#fff;color:#000;font-size:9pt;line-height:1.35">${RESTRICCIONES.map(([nombre, regla], i) =>
		`<div style="padding:5px 9px;background:${i % 2 ? '#e8ede6' : '#fff'}"><b style="color:#a61c00">${esc(nombre)}:</b> ${esc(regla)}</div>`).join('')}</div></details>`;

/**
 * @param {object[]} torneos  los del estado del bot
 * @param {number} siguiente  posición del calendario que toca
 * @param {(p: string) => { nombre: string, pokemon: string | null }} persona
 */
export function calendarioHTML({ torneos, siguiente, persona }) {
	const jugados = new Map(torneos.filter(t => t.tipo === 'oficial' && t.estado === 'fin').map(t => [t.fecha, t]));
	const celda = fecha => {
		const i = CALENDARIO.findIndex(d => d.fecha === fecha);
		if (i < 0) return DESCANSOS.has(fecha) ? { fondo: '#f4cccc', html: '<b>DESCANSO</b>' } : { fondo: '#e8ede6', html: '' };
		const d = CALENDARIO[i], t = jugados.get(fecha);
		let html = `<b>${esc((t ? t.tierNombre : TIERS[d.tier].nombre).toUpperCase())}</b>`;
		if (d.x > 1) html += `<br /><small><b>PUNTOS X${d.x}</b></small>`;
		if (i === CALENDARIO.length - 1) html += '<br /><small>FIN DE TEMPORADA</small>';
		if (t) {
			const ganadores = t.puestos.filter(j => j.puesto === 1).map(j => persona(j.p));
			html += ganadores.map(g => `<div style="margin-top:3px;padding:2px;border-radius:4px;background:#1d2332;color:#ffd84d">` +
				`${g.pokemon ? `<psicon pokemon="${esc(g.pokemon)}" /><br />` : ''}🏆 <b>${esc(g.nombre)}</b></div>`).join('');
			return { fondo: '#b6d7a8', html };
		}
		if (i === siguiente) return { fondo: '#fff2cc', html: `${html}<br /><small style="color:#a61c00"><b>▶ SIGUIENTE</b></small>` };
		return { fondo: d.x > 1 ? '#f4cccc' : '#d9ead3', html };
	};
	let filas = '';
	for (let s = 0; s < SEMANAS; s++) {
		const fechas = DIAS.map((_, d) => new Date(PRIMERO + (s * 7 + d) * 86_400_000).toISOString().slice(0, 10));
		filas += `<tr>${fechas.map((f, d) => `<th style="${BORDE};background:${DIAS[d][1]};color:${f < '2027' ? '#888' : '#000'}">${Number(f.slice(8))}</th>`).join('')}</tr>`;
		filas += `<tr>${fechas.map(f => {
			const c = celda(f);
			return `<td style="${BORDE};background:${c.fondo};color:#000;height:44px;padding:3px 2px;vertical-align:top;overflow-wrap:break-word">${c.html}</td>`;
		}).join('')}</tr>`;
	}
	return `<div style="overflow-x:auto"><table style="border-collapse:collapse;table-layout:fixed;width:100%;min-width:630px;text-align:center;font-size:8pt;line-height:1.25">` +
		`<tr><th colspan="7" style="${BORDE};background:#fff;color:#000;font-size:13pt;padding:4px">SUPER SALA BROS 2027</th></tr>` +
		`<tr>${DIAS.map(([n, c]) => `<th style="${BORDE};background:${c};color:#000;padding:3px 0">${n}</th>`).join('')}</tr>${filas}</table></div>${GUIA}`;
}
