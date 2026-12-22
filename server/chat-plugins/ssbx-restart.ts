/**
 * SSB X: reinicio seguro pedido desde el PC del servidor (start-local.ps1 / start-testers.ps1 / stop-ssbx.ps1).
 *
 * El script crea logs/ssbx-restart-request (solo se puede desde el propio PC: no hay consola ni nada abierto a
 * Internet). Entonces el servidor avisa a todos de que se va a reiniciar, deja terminar los combates que hay pero
 * no deja empezar otros (el "lockdown" de Showdown, sin acelerar los combates) y, cuando acaba el último, se
 * apaga solo (autolockdown). Si hay un torneo en marcha, primero espera a que termine: los torneos solo están en
 * memoria y el "lockdown" no deja empezar sus combates. Mientras, deja en logs/ssbx-restart-status.json cuántos
 * combates quedan, para que
 * el script lo enseñe.
 */
import { FS } from '../../lib';

const CHECK_EVERY = 2000;
const MESSAGE = '<div class="broadcast-red"><b>El servidor se va a reiniciar para aplicar cambios.</b><br />' +
	'Podéis terminar los combates que tenéis empezados, pero no se pueden empezar nuevos hasta que vuelva ' +
	'(en unos minutos). El chat se conserva.</div>';

const requestFile = () => FS(Monitor.logPath('ssbx-restart-request').path);
const statusFile = () => FS(Monitor.logPath('ssbx-restart-status.json').path);

let requested = false;
let waitingTours = false;

/** Torneos en marcha o con la inscripción abierta. */
function runningTours() {
	let count = 0;
	for (const room of Rooms.rooms.values()) {
		if (room.type === 'chat' && (room.game as any)?.isTournament) count++;
	}
	return count;
}

function startSafeRestart() {
	requested = true;
	Config.autolockdown = true;
	if (Rooms.global.lockdown !== true) {
		Rooms.global.lockdown = true;
		Rooms.global.writeNumRooms();
		for (const room of Rooms.rooms.values()) room.addRaw(MESSAGE).update();
		for (const user of Users.users.values()) {
			if (user.connected) user.send(`|pm|~|${user.tempGroup}${user.name}|/raw ${MESSAGE}`);
		}
		Monitor.notice('SSB X: reinicio seguro pedido; se apagará al acabar el último combate.');
	}
	// Si no hay combates se apaga ya (en 10 s); si los hay, Showdown lo vuelve a mirar al acabar cada uno.
	Rooms.global.automaticKillRequest();
}

function check() {
	try {
		if (!requested && requestFile().existsSync()) {
			requestFile().unlinkIfExistsSync();
			waitingTours = true;
		}
		const tours = waitingTours && !requested ? runningTours() : 0;
		if (waitingTours && !requested && !tours) startSafeRestart();
		if (waitingTours) {
			statusFile().writeSync(JSON.stringify({ battles: Rooms.global.battleCount, tours, time: Date.now() }));
		}
	} catch (e: any) {
		Monitor.warn(`SSB X reinicio seguro: ${e.message}`);
	}
}

// Una petición que quedó de antes (p. ej. el script se cerró a la fuerza) no cuenta para este arranque.
if (!Config.nofswriting) {
	try {
		requestFile().unlinkIfExistsSync();
		statusFile().unlinkIfExistsSync();
	} catch {}
	const timer = setInterval(check, CHECK_EVERY);
	timer.unref?.();
}

export const commands: Chat.ChatCommands = {};
