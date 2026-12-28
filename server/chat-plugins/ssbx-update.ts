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
 *
 * /ssbxsync no pasa por GitHub: trae de La cocina los sets, los tiers, los textos y los números de los movimientos custom,
 * los deja en config/ssbx-cocina.json (synced-sets.ts) y recarga los formatos. A la VM solo le pide compilar el cliente.
 */
import * as fs from 'fs';
import { createRequire } from 'module';
import * as path from 'path';
import { FS, Utils } from '../../lib';
import { SYNCED_FILE } from '../../data/mods/gen9ssbx/synced-sets';
import type { SSBXSet } from '../../data/mods/gen9ssbx/types';

const CHECK_EVERY = 2000;
/** Si en este tiempo no ha respondido nadie, no hay VM (p. ej. el servidor corre en un PC). */
const NO_ANSWER = 60 * 1000;
const GIVE_UP = 40 * 60 * 1000;

const requestFile = () => FS(Monitor.logPath('ssbx-update-request').path);
const statusFile = () => FS(Monitor.logPath('ssbx-update-status.json').path);

interface UpdateStatus { id: string; state: string; message: string; time: number }
let pending: {
	id: string, by: string, start: number, reloaded: boolean, timer: NodeJS.Timeout, sync?: boolean,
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

/** Pide a la VM que actualice y compile. Con `sync`, solo que compile el cliente (el "sync-" lo entiende ssbx-update.sh). */
function askVM(user: User, sync = false) {
	const id = `${sync ? 'sync-' : ''}${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
	const userid = user.id;
	const tell = (msg: string) => {
		const u = Users.get(userid);
		if (u?.connected) u.send(`|pm|~|${u.tempGroup}${u.name}|/raw <b>SSB X:</b> ${Utils.escapeHTML(msg)}`);
	};
	statusFile().unlinkIfExistsSync();
	requestFile().writeSync(id);
	pending = { id, by: user.name, start: Date.now(), reloaded: sync, timer: setInterval(check, CHECK_EVERY), tell, sync };
}

function check() {
	if (!pending) return;
	const status = readStatus();
	const waited = Date.now() - pending.start;
	if (!status || status.id !== pending.id) {
		if (waited > NO_ANSWER && pending.sync) {
			return finish(`Los combates ya usan lo nuevo, pero aquí no hay VM que compile el cliente: hazlo en el PC (node build full --no-update).`);
		}
		if (waited > NO_ANSWER) finish(`La VM no ha respondido: ¿está instalado ssbx-update.path? (Solo funciona en la VM.)`);
		return;
	}
	if (status.state === 'failed' && pending.sync) {
		return finish(`Los combates ya usan lo nuevo, pero el cliente no se ha podido compilar: ${status.message}`);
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

// ----- /ssbxsync -----
const requireFresh = createRequire(__filename);
const currentSets = (): SSBXSet[] => requireFresh('../../data/mods/gen9ssbx/sets').ssbxSets;
let syncing = false;

/** Lo que lleva un set y no existe en el servidor (un custom sin programar o un nombre mal escrito). */
function missingParts(s: SSBXSet) {
	const dex = Dex.mod('gen9ssbx');
	const missing: string[] = [];
	if (!dex.species.get(s.species).exists) missing.push(s.species);
	for (const item of s.items || [s.item]) if (item && !dex.items.get(item).exists) missing.push(item);
	for (const ability of [...(s.abilities || [s.ability]), s.customAbility || '']) {
		if (ability && !dex.abilities.get(ability).exists) missing.push(ability);
	}
	for (const move of [...s.moves.flat(), s.customMove || '']) if (move && !dex.moves.get(move).exists) missing.push(move);
	return [...new Set(missing)];
}

/** Qué cambia de un set, en una línea (vacío si nada). */
function setChanges(old: SSBXSet, now: SSBXSet) {
	const out: string[] = [];
	const same = (key: keyof SSBXSet) => JSON.stringify(old[key]) === JSON.stringify(now[key]);
	if (!same('approved')) out.push(now.approved ? 'aprobado' : 'vuelve a pendiente');
	if (!same('tier')) out.push(`${old.tier || 'sin tier'} → ${now.tier || 'sin tier'}`);
	if (!same('moves')) {
		const before = old.moves.map(m => m.join(' / '));
		const after = now.moves.map(m => m.join(' / '));
		out.push(`${before.filter(m => !after.includes(m)).join(', ') || '-'} → ${after.filter(m => !before.includes(m)).join(', ') || '-'}`);
	}
	if (!same('item') || !same('items')) out.push(`objeto: ${(now.items || [now.item]).join(' / ') || 'ninguno'}`);
	if (!same('ability') || !same('abilities')) out.push(`habilidad: ${(now.abilities || [now.ability]).join(' / ')}`);
	if (!same('customData')) {
		const data = now.customData || {};
		out.push(`${now.customMove}: ${[data.bp && `${data.bp} BP`, data.acc && `${data.acc}%`, data.pp && `${data.pp} PP`].filter(Boolean).join(', ')}`);
	}
	if (['nature', 'evs', 'ivs', 'level', 'gender'].some(key => !same(key as keyof SSBXSet))) out.push('EVs, IVs o naturaleza');
	if (!same('types') || !same('baseStats') || !same('species')) out.push('tipos o stats base');
	if (!same('description')) out.push('descripción');
	return out.join('; ');
}

/** Trae La cocina, comprueba que todo está programado y guarda los sets. Devuelve lo que ha cambiado. */
async function syncCocina() {
	const file = path.resolve(__dirname, '../../../tools/ssbx/cocina.js');
	delete requireFresh.cache[requireFresh.resolve(file)];
	const { API, convertAll } = requireFresh(file) as { API: string, convertAll: (data: unknown) => SSBXSet[] };
	// (Con la hora, para que no conteste la caché de la web.)
	const res = await fetch(`${API}&t=${Date.now()}`, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/json' } });
	if (!res.ok) throw new Chat.ErrorMessage(`La cocina no responde (${res.status}). No se ha cambiado nada.`);
	const old = currentSets();
	const oldById = new Map(old.map(s => [toID(s.name), s]));
	const sets: SSBXSet[] = [];
	const changes: string[] = [];
	const unprogrammed: string[] = [];
	for (const s of convertAll(await res.json())) {
		const before = oldById.get(toID(s.name));
		oldById.delete(toID(s.name));
		const missing = missingParts(s);
		let now = s;
		if (missing.length) {
			unprogrammed.push(`${s.name} (${s.species}): ${missing.join(', ')}${before ? ' (sigue con su set de antes)' : ''}`);
			if (!before) continue;
			// Lo que no depende de programar nada sí se actualiza.
			now = { ...before, approved: s.approved, tier: s.tier };
		}
		sets.push(now);
		const text = before ? setChanges(before, now) : 'nuevo';
		if (text) changes.push(`${now.name} (${now.species}): ${text}`);
	}
	for (const s of oldById.values()) changes.push(`${s.name} (${s.species}): ya no está`);
	const changed = JSON.stringify(sets) !== JSON.stringify(old);
	if (changed) {
		fs.writeFileSync(`${SYNCED_FILE}.tmp`, JSON.stringify({ time: new Date().toISOString(), sets }));
		fs.renameSync(`${SYNCED_FILE}.tmp`, SYNCED_FILE);
	}
	return { sets, changed, changes, unprogrammed };
}

/** Lista plegable para el resumen. */
function detailsList(title: string, lines: string[], open: boolean) {
	if (!lines.length) return '';
	return `<details${open ? ' open' : ''}><summary><b>${title} (${lines.length})</b></summary>` +
		`${lines.map(line => `- ${Utils.escapeHTML(line)}`).join('<br />')}</details>`;
}

export const commands: Chat.ChatCommands = {
	sincronizar: 'ssbxsync',
	async ssbxsync(target, room, user) {
		// Solo ~, como /ssbxupdate.
		this.checkCan('lockdown');
		if (Config.nofswriting) throw new Chat.ErrorMessage(`Este servidor no puede escribir ficheros (nofswriting).`);
		if (pending || syncing) throw new Chat.ErrorMessage(`Ya hay una actualización o sincronización en marcha. Espera a que acabe.`);
		syncing = true;
		try {
			this.sendReply(`Mirando La cocina...`);
			const { sets, changed, changes, unprogrammed } = await syncCocina();
			const warning = detailsList('Sin programar, no entran todavía', unprogrammed, true);
			if (!changed) {
				this.sendReplyBox(`<b>El servidor ya estaba igual que La cocina.</b> ${sets.length} sets.${warning}`);
				return;
			}
			reloadFormats();
			this.addGlobalModAction(`${user.name} used /ssbxsync`);
			this.sendReplyBox(`<b>Servidor sincronizado con La cocina.</b> ${sets.length} sets. Los combates nuevos ya usan los sets, tiers y ` +
				`descripciones de ahora; los empezados siguen como estaban. El teambuilder y los tooltips tardan unos minutos: te aviso ` +
				`cuando haya que recargar la página.${detailsList('Cambios', changes, changes.length <= 15)}${warning}`);
			askVM(user, true);
		} finally {
			syncing = false;
		}
	},
	ssbxsynchelp: [
		`/ssbxsync - Pone el servidor igual que La cocina, sin reiniciar: sets, tiers, aprobados, descripciones y la potencia, precisión y PP de los ` +
		`movimientos custom. Los customs sin programar se avisan y no entran. Requires: ~`,
	],
	ssbxupdate(target, room, user) {
		// Solo ~ (los administradores tienen "lockdown"). No da consola ni /eval.
		this.checkCan('lockdown');
		if (Config.nofswriting) throw new Chat.ErrorMessage(`Este servidor no puede escribir ficheros (nofswriting).`);
		if (pending || syncing) throw new Chat.ErrorMessage(`Ya hay una actualización en marcha${pending ? ` (la pidió ${pending.by})` : ''}.`);
		askVM(user);
		this.addGlobalModAction(`${user.name} used /ssbxupdate`);
		this.sendReply(`Pidiendo a la VM que descargue de GitHub la última versión y la compile. ` +
			`Te aviso por mensaje privado cuando esté (el servidor, en 1-3 minutos; el cliente, algo más).`);
	},
	ssbxupdatehelp: [
		`/ssbxupdate - Descarga de GitHub la última versión del servidor y del cliente, la compila y recarga formatos y ` +
		`combates sin reiniciar (los combates empezados siguen con el código anterior). Requires: ~`,
	],
};
