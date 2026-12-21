/**
 * SSB X: /ssbxupdate. Actualiza el servidor de la VM desde GitHub sin reiniciarlo (solo administradores, ~).
 *
 * Showdown ya trae /updateserver y /hotpatch, pero piden "acceso de consola" (Config.consoleips), y eso también
 * da /eval: cualquiera con ese acceso podría ejecutar código en la VM. Aquí la consola sigue cerrada. Este comando
 * no ejecuta nada: escribe logs/ssbx-update-request y la VM (ssbx-update.path -> ssbx-update.service, con el
 * usuario ssbx y fuera de este proceso) descarga la rama ssbx de GitHub y compila. Mientras, deja el estado en
 * logs/ssbx-update-status.json; cuando el servidor está compilado, aquí se recargan formatos y combates
 * (lo mismo que /hotpatch formats y /hotpatch battles). Los combates en curso siguen con el código de antes.
 *
 * Los cambios grandes (el propio Showdown, código del chat, sprites y animaciones del cliente) se aplican desde
 * el PC con actualizar-vm.ps1, que reinicia con calma. Los del cliente solo piden recargar la página.
 */
import { createRequire } from 'module';
import { FS, Utils } from '../../lib';

const CHECK_EVERY = 2000;
/** Si en este tiempo no ha respondido nadie, no hay VM (p. ej. el servidor corre en un PC). */
const NO_ANSWER = 60 * 1000;
const GIVE_UP = 40 * 60 * 1000;

const requestFile = () => FS(Monitor.logPath('ssbx-update-request').path);
const statusFile = () => FS(Monitor.logPath('ssbx-update-status.json').path);

interface UpdateStatus { id: string; state: string; message: string; time: number }
let pending: {
	id: string, by: string, start: number, reloaded: boolean, timer: NodeJS.Timeout,
	tell: (msg: string) => void,
} | null = null;

/** Lo mismo que /hotpatch formats (y battles): Dex y validador nuevos y procesos de combate nuevos. */
function reloadFormats() {
	for (const filepath in require.cache) {
		if (filepath.includes('/node_modules/') || filepath.includes('/lib/process-manager')) continue;
		const mod = require.cache[filepath];
		if (mod) uncacheModuleTree(mod);
		delete require.cache[filepath];
	}
	const reRequire = createRequire(__filename);
	global.Dex = reRequire('../../sim/dex').Dex;
	global.TeamValidator = reRequire('../../sim/team-validator').TeamValidator;
	Rooms.global.formatList = '';
	void TeamValidatorAsync.PM.respawn();
	void Rooms.PM.respawn();
	void Chat.plugins.datasearch?.PM?.respawn();
	global.Teams = reRequire('../../sim/teams').Teams;
	Rooms.global.sendAll(Rooms.global.formatListText);
}
function uncacheModuleTree(mod: NodeJS.Module) {
	const children = mod.children;
	if (!children?.length || mod.filename.includes('/node_modules/')) return;
	delete (mod as any).children;
	for (const child of children) {
		if (!child.filename.includes('/node_modules/')) uncacheModuleTree(child);
	}
}

function readStatus(): UpdateStatus | null {
	try {
		return JSON.parse(statusFile().readIfExistsSync() || 'null');
	} catch {
		return null; // a medio escribir: se mira en la siguiente vuelta
	}
}

/** Aviso en todas las salas de chat: el cliente nuevo solo se carga al recargar la página. */
function announceReload() {
	for (const room of Rooms.rooms.values()) {
		if (room.type !== 'chat') continue;
		room.add(`|html|<div class="broadcast-blue"><strong>SSB X actualizado.</strong> Recargad la página (F5) para ver ` +
			`los cambios nuevos (animaciones, textos, sprites...). Si estáis en un combate, podéis recargar sin miedo: ` +
			`volveréis a entrar.</div>`).update();
	}
}

function finish(msg: string) {
	if (!pending) return;
	clearInterval(pending.timer);
	pending.tell(msg);
	pending = null;
}

function check() {
	if (!pending) return;
	const status = readStatus();
	const waited = Date.now() - pending.start;
	if (!status || status.id !== pending.id) {
		if (waited > NO_ANSWER) finish(`La VM no ha respondido: ¿está instalado ssbx-update.path? (Solo funciona en la VM.)`);
		return;
	}
	if (status.state === 'failed') return finish(`Ha fallado: ${status.message} No se ha cambiado nada en el servidor.`);
	if (status.state === 'uptodate') return finish(`No había cambios en GitHub: ya estaba al día.`);
	if ((status.state === 'server' || status.state === 'done') && !pending.reloaded) {
		pending.reloaded = true;
		try {
			reloadFormats();
			Monitor.notice(`SSB X: /ssbxupdate de ${pending.by}: formatos y combates recargados.`);
			pending.tell(`Servidor actualizado: formatos y combates recargados. Los combates nuevos ya usan el código ` +
				`nuevo; los que estaban empezados siguen con el de antes. Compilando el cliente...`);
		} catch (e: any) {
			Monitor.crashlog(e, 'SSB X /ssbxupdate');
			return finish(`El código se ha descargado y compilado, pero no se ha podido recargar: ${e.message}. ` +
				`Usa actualizar-vm.ps1 para reiniciar.`);
		}
	}
	if (status.state === 'done') {
		announceReload();
		return finish(`Cliente compilado: recargad la página para ver los cambios del cliente (sprites, textos...).`);
	}
	if (waited > GIVE_UP) finish(`Lleva demasiado (${Math.round(waited / 60000)} min). Mira logs/ssbx-update-*.log en la VM.`);
}

export const commands: Chat.ChatCommands = {
	ssbxupdate(target, room, user) {
		// Solo ~ (los administradores tienen "lockdown"). No da consola ni /eval.
		this.checkCan('lockdown');
		if (Config.nofswriting) throw new Chat.ErrorMessage(`Este servidor no puede escribir ficheros (nofswriting).`);
		if (pending) throw new Chat.ErrorMessage(`Ya hay una actualización en marcha (la pidió ${pending.by}).`);
		const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
		const userid = user.id;
		const send = (msg: string) => {
			const u = Users.get(userid);
			if (u?.connected) u.send(`|pm|~|${u.tempGroup}${u.name}|/raw <b>SSB X:</b> ${Utils.escapeHTML(msg)}`);
		};
		statusFile().unlinkIfExistsSync();
		requestFile().writeSync(id);
		pending = { id, by: user.name, start: Date.now(), reloaded: false, timer: setInterval(check, CHECK_EVERY), tell: send };
		this.addGlobalModAction(`${user.name} used /ssbxupdate`);
		this.sendReply(`Pidiendo a la VM que descargue de GitHub la última versión y la compile. ` +
			`Te aviso por mensaje privado cuando esté (el servidor, en 1-3 minutos; el cliente, algo más).`);
	},
	ssbxupdatehelp: [
		`/ssbxupdate - Descarga de GitHub la última versión del servidor y del cliente, la compila y recarga formatos y ` +
		`combates sin reiniciar (los combates empezados siguen con el código anterior). Requires: ~`,
	],
};
