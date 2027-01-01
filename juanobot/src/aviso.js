// El aviso de cada día de torneo en Discord (canal de noticias), a las 21:30 hora española. Los torneos son a las 22:00.
import { CALENDARIO, TIERS } from './calendario.js';
import { RESTRICCIONES } from './restricciones.js';

const AVISO = 21 * 60 + 30, TORNEO = 22 * 60;
const MADRID = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' });
/** La fecha y los minutos del día en España: { fecha: '2027-01-02', minutos: 1290 }. */
export function enEspana(ahora = Date.now()) {
	const [fecha, hora] = MADRID.format(ahora).split(' ');
	const [h, m] = hora.split(':').map(Number);
	return { fecha, minutos: h * 60 + m };
}
/** El día del calendario que hay que anunciar ahora mismo, o null: solo entre las 21:30 y las 22:00. */
export function tocaAvisar(ahora = Date.now()) {
	const { fecha, minutos } = enEspana(ahora);
	return minutos >= AVISO && minutos < TORNEO ? CALENDARIO.find(d => d.fecha === fecha) ?? null : null;
}
export function textoAviso(d, ahora = Date.now()) {
	const t = TIERS[d.tier];
	const hora = Math.floor(ahora / 60_000) * 60 + (TORNEO - enEspana(ahora).minutos) * 60;
	const regla = RESTRICCIONES.find(([nombre]) => nombre === t.guia)?.[1];
	return [
		`@rol 🏆 **Hoy hay torneo del SSB X: ${t.nombre}**`,
		`🕙 A las **22:00 hora española** (<t:${hora}:t> en tu zona).`,
		...(d.x > 1 ? [`⭐ Puntos x${d.x}.`] : []),
		...(regla ? [`> ${regla}`] : []),
	].join('\n');
}
