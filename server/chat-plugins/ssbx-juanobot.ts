/**
 * SSB X: lo que el servidor le da a Juanobot (el bot del evento, carpeta juanobot/).
 *
 * - Crea la sala Chiqui Mafias, donde también está y se pueden hacer torneos de test (.torneotest).
 * - Le da su rango de Bot (*): el nombre "juanobot" está reservado en el login y solo lo puede usar el bot.
 * - Al acabar cada combate deja un JSON en SSBX_PARTIDAS_DIR (o logs/ssbx-partidas) con los equipos, el
 *   registro (el que ve un espectador), el ganador, el torneo y el id de su replay. El bot lo lee, saca las stats y lo
 *   borra. Así no se pierde ningún combate aunque el bot esté apagado o el combate sea privado.
 *
 * - /ssbxcalendario: el bot deja aquí el calendario con los ganadores. Se ve con /calendario (solo tú) o !calendario
 *   (toda la sala), en cualquier sala o por privado.
 * - /ssbxdescansos: el bot trae cuántas veces ha pasado libre cada uno en los torneos oficiales, para repartirlo en el suizo.
 * - Los torneos a mano (/tour create) son solo para el rango ~: ver server/tournaments/index.ts.
 *
 * Todas las replays se guardan solas (Config.autosavereplays en deploy/config.js).
 */
import * as fs from 'fs';
import * as path from 'path';
import type { RoomBattle } from '../room-battle';
import { FS } from '../../lib';
import { roomFaqs, saveRoomFaqs } from './room-faqs';
import { swissRests } from '../tournaments/generator-swiss';

const BOT = 'juanobot' as ID;
/** Si el bot lleva mucho apagado, no se acumulan ficheros sin fin. */
const MAX_FILES = 3000;

const folder = () => process.env.SSBX_PARTIDAS_DIR || Monitor.logPath('ssbx-partidas').path;

interface TeamMember { species: string; name: string }

/** Lo que hace falta de cada Pokémon del equipo (nunca los movimientos ni los EVs). */
function publicTeam(team: unknown): TeamMember[] {
	if (!Array.isArray(team)) return [];
	return team.slice(0, 24).map(set => ({
		species: String(set?.species || set?.name || ''), name: String(set?.name || ''),
	}));
}

function record(battle: RoomBattle, winner: ID) {
	const room = battle.room;
	const data = battle.logData as AnyObject | null;
	const tour = room.tour;
	const parent = room.parent?.game?.constructor.name === 'BestOfGame' ? room.parent : null;
	const format = Dex.formats.get(room.format, true);
	return {
		version: 1,
		roomid: room.roomid,
		time: Date.now(),
		format: { id: format.id, name: format.name, picked: Dex.formats.getRuleTable(format).pickedTeamSize || 0 },
		players: battle.players.map(p => ({
			slot: p.slot, id: toID(p.name), name: p.name, team: publicTeam(data?.[`${p.slot}team`]),
		})),
		winner,
		endType: battle.endType,
		turns: battle.turn,
		// Un combate de un Bo3 de torneo cuelga de la sala del Bo3, y esta del torneo.
		tour: tour || (parent as GameRoom | null)?.tour ? {
			name: (tour || (parent as GameRoom).tour!).name,
			room: (tour || (parent as GameRoom).tour!).roomid,
		} : null,
		bestOf: parent?.roomid || null,
		log: room.getLog(0),
		replay: '',
	};
}

export const handlers: Chat.Handlers = {
	onBattleEnd(battle, winner) {
		if (Config.nofswriting) return;
		try {
			const data = record(battle, winner);
			// La contraseña de las privadas se decide al subir la replay, justo después de este aviso.
			setTimeout(() => {
				try {
					const replay = battle.room.getReplayData();
					const password = battle.password || replay.password;
					data.replay = password ? `${replay.id}-${password}pw` : replay.id;
					const dir = folder();
					fs.mkdirSync(dir, { recursive: true });
					if (fs.readdirSync(dir).length >= MAX_FILES) return;
					const file = path.join(dir, `${data.time}-${toID(replay.id)}`);
					fs.writeFileSync(`${file}.tmp`, JSON.stringify(data));
					fs.renameSync(`${file}.tmp`, `${file}.json`);
				} catch (e: any) {
					Monitor.warn(`SSB X Juanobot: no se pudo guardar la partida ${data.roomid}: ${e.message}`);
				}
			}, 500);
		} catch (e: any) {
			Monitor.warn(`SSB X Juanobot: ${e.message}`);
		}
	},
};

function giveRank() {
	if (Users.globalAuth.get(BOT) !== '*') Users.globalAuth.set(BOT, '*' as GroupSymbol);
}
setTimeout(giveRank, 3000).unref?.();

/**
 * Chiqui Mafias: sala oculta para G+ (voz global) en adelante, con Juanobot dentro. Se crea sola una vez (queda apuntado en
 * config/chat-plugins/ssbx-salas.json): si un administrador la borra o la cambia, así se queda.
 */
const SALAS_FILE = 'config/chat-plugins/ssbx-salas.json';
function crearSalas() {
	if (Config.nofswriting || FS(SALAS_FILE).existsSync()) return;
	const title = 'Chiqui Mafias';
	if (!Rooms.get(toID(title)) && !Rooms.global.addChatRoom(title)) return;
	const room = Rooms.get(toID(title))!;
	room.setPrivate('hidden');
	room.settings.modjoin = '+';
	room.saveSettings();
	FS(SALAS_FILE).writeSync(JSON.stringify({ [room.roomid]: new Date().toISOString() }));
	Users.get(BOT)?.joinRoom(room.roomid);
}
/** Sus torneos los maneja cualquiera que pueda entrar (+): allí nadie tiene rango de sala. Se cambia con /permissions. */
function permisosSalas() {
	const room = Rooms.get('chiquimafias');
	if (Config.nofswriting || !room?.persist || room.settings.permissions?.tournaments) return;
	room.settings.permissions = { ...room.settings.permissions, tournaments: '+' };
	room.saveSettings();
}
setTimeout(() => { crearSalas(); permisosSalas(); }, 3000).unref?.();

const CALENDARIO_FILE = 'config/chat-plugins/ssbx-calendario.html';
let calendario = FS(CALENDARIO_FILE).readIfExistsSync();
// Antes era una FAQ de la sala (!rfaq calendario): se pasa aquí y se quita de allí.
for (const roomid in roomFaqs) {
	const old = roomFaqs[roomid].calendario;
	if (!old?.html) continue;
	if (!calendario) {
		calendario = old.source;
		FS(CALENDARIO_FILE).writeUpdate(() => calendario);
	}
	delete roomFaqs[roomid].calendario;
	saveRoomFaqs();
}

export const commands: Chat.ChatCommands = {
	calendario(target, room, user) {
		if (!this.runBroadcast()) return;
		if (!calendario) throw new Chat.ErrorMessage('El calendario todavía no está: lo pone Juanobot al entrar en el servidor.');
		this.sendReplyBox(calendario);
	},
	calendariohelp: [
		`/calendario - Enseña el calendario del Super Sala Bros con los ganadores y la guía de restricciones.`,
		`!calendario - Se lo enseña a toda la sala. Requires: + % @ # ~`,
	],

	ssbxcalendario(target, room, user) {
		if (user.id !== BOT) throw new Chat.ErrorMessage('Es solo para Juanobot. El calendario se ve con /calendario');
		const source = this.checkHTML(target);
		if (!source) return false;
		if (calendario === source) return;
		calendario = source;
		FS(CALENDARIO_FILE).writeUpdate(() => calendario);
	},
	ssbxdescansos(target, room, user) {
		if (user.id !== BOT) throw new Chat.ErrorMessage('Es solo para Juanobot.');
		// { "nick": veces }, con todos los nicks de cada persona.
		let data: AnyObject;
		try { data = JSON.parse(target); } catch { throw new Chat.ErrorMessage('Lista no válida.'); }
		swissRests.clear();
		for (const [id, times] of Object.entries(data)) {
			if (toID(id) === id && Number.isInteger(times) && times > 0) swissRests.set(id, times);
		}
	},
};
