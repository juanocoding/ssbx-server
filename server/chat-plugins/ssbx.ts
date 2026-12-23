/**
 * SSB X: /ssb [mote o Pokémon] enseña el set tal cual se ve en La cocina del SSB
 * (sprite, etiquetas, paste y la explicación del custom). /vr enseña el Viability Ranking de La cocina,
 * /calc enlaza a su calculadora de SSB X y la sala de testeos lleva de presentación todos los sets aprobados.
 * Todo lo que escriben los jugadores (nombres, paste, descripciones) va escapado.
 */
import { createRequire } from 'module';
import { Utils } from '../../lib';
import { TIER_ORDER } from '../../data/mods/gen9ssbx/validator';
import { SSBX_NOTES } from '../../data/mods/gen9ssbx/descs';
import type { SSBXSet } from '../../data/mods/gen9ssbx/types';

const requireFresh = createRequire(__filename);
/**
 * Los sets se piden cada vez (no al cargar el plugin): /ssbxupdate vacía la caché de módulos, y así /ssb, /vr y la
 * presentación de la sala enseñan los sets nuevos sin reiniciar.
 */
const ssbxSets = (): SSBXSet[] => requireFresh('../../data/mods/gen9ssbx/sets').ssbxSets;

const SPRITES = 'https://play.pokemonshowdown.com/sprites/gen5';
const e = (s: unknown) => Utils.escapeHTML(String(s ?? ''));

const CARD = 'background:#141416;border:1px solid #2a2a2f;border-radius:12px;color:#e8e8ea;padding:10px 12px;' +
	'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:4px 0';
const TAG = 'display:inline-block;font-size:0.72rem;background:#232328;padding:2px 8px;border-radius:99px;margin:2px 4px 0 0';
const PRE = 'margin:8px 0;white-space:pre-wrap;word-break:break-word;font-size:0.82rem;line-height:1.5;' +
	'font-family:ui-monospace,Cascadia Code,Consolas,monospace;background:#1b1b1e;border:1px solid #2a2a2f;' +
	'border-radius:10px;padding:10px 12px;color:#e8e8ea';
const P = 'margin:6px 0 0;font-size:0.9rem;line-height:1.55';

const tag = (text: string, color: string) => `<span style="${TAG};color:${color}">${e(text)}</span>`;

function findSets(target: string): SSBXSet[] {
	const id = toID(target);
	if (!id) return [];
	const byName = ssbxSets().filter(s => toID(s.name) === id);
	if (byName.length) return byName;
	return ssbxSets().filter(s => {
		const species = Dex.species.get(s.species);
		return toID(s.species) === id || species.id === id || toID(species.baseSpecies) === id;
	});
}

/** La nota del servidor de un custom (descs.ts), si hace algo distinto de lo que explica su autor. */
function noteHTML(name?: string) {
	const note = SSBX_NOTES[toID(name)];
	return note ? `<p style="${P}"><b>En el servidor:</b> ${e(note)}</p>` : '';
}

const TYPE_NAMES: { [type: string]: string } = { Light: 'Luz' };

/** "Dragon · Físico · 80 BP · 24 PP · 100%" con el tipo, la potencia, los PP y la precisión que tiene en el servidor. */
function moveLine(s: SSBXSet, line: string) {
	const move = Dex.mod('gen9ssbx').moves.get(s.customMove || '');
	if (!move.exists || move.isNonstandard !== 'Custom') return line;
	const hits = typeof move.multihit === 'number' ? `${move.multihit}x` : '';
	return line.split(' · ').map((part, i) => {
		if (!i) return TYPE_NAMES[move.type] || move.type;
		if (/^\d+ BP$/.test(part) && move.basePower) return `${hits}${move.basePower} BP`;
		if (/^\d+ PP$/.test(part)) return `${move.pp} PP`;
		if (/^\d+%$/.test(part) && typeof move.accuracy === 'number') return `${move.accuracy}%`;
		return part;
	}).join(' · ');
}

export function ssbCard(s: SSBXSet) {
	const c = s.card;
	const isTypeMode = ['type', 'typecustom', 'typestats'].includes(s.mode);
	const types = s.types || c?.origTypes || [];
	const tags = [s.approved ?
		tag(c?.approvalNumber ? `Aprobado nº ${c.approvalNumber}` : 'Aprobado', '#4cc38a') :
		tag('Pendiente', '#e0a43c')];
	if (s.tier) tags.push(tag(`Tier ${s.tier}`, '#8b8b93'));
	if (isTypeMode) tags.push(tag(types.join(' / '), '#9fd0ee'));
	if (c?.custom) tags.push(tag(`${c.custom.kind === 'move' ? 'Movimiento' : 'Habilidad'} custom`, '#f3b1b3'));
	if (c?.customAbilityName) tags.push(tag('Habilidad custom', '#f3b1b3'));
	if (c?.statsLine) tags.push(tag('Stats reordenadas', '#c9b3f5'));
	if (s.mode === 'slashes') tags.push(tag('Con "/"', '#8b8b93'));

	const info: string[] = [];
	if (isTypeMode && c) {
		info.push(`<p style="${P}"><b>Tipos:</b> ${e(c.origTypes.join(' / '))} → ${e(types.join(' / '))}</p>`);
	}
	if (c?.statsLine) info.push(`<p style="${P}"><b>Stats reordenadas:</b> ${e(c.statsLine)}</p>`);
	if (c?.custom) {
		const kind = c.custom.kind === 'move' ? 'Movimiento' : 'Habilidad';
		info.push(`<p style="${P}"><b>${kind} custom "${e(c.custom.name)}":</b> ${e(s.description)}</p>`);
		if (c.custom.line) info.push(`<p style="${P}"><b>Datos:</b> ${e(moveLine(s, c.custom.line))}</p>`);
		info.push(noteHTML(s.customMove || s.customAbility));
	}
	if (c?.customAbilityName) {
		info.push(`<p style="${P}"><b>Habilidad custom "${e(c.customAbilityName)}":</b> ${e(c.abilityDescription)}</p>`);
		info.push(noteHTML(s.customAbility));
	}

	const sprite = Dex.species.get(s.species).spriteid || toID(s.species);
	return `<div style="${CARD}">` +
		`<table style="border-collapse:collapse"><tr>` +
		`<td style="vertical-align:middle;padding:0 12px 0 0"><img src="${SPRITES}/${e(sprite)}.png" width="64" height="64" alt="" /></td>` +
		`<td style="vertical-align:middle"><b style="font-size:1.05rem">${e(s.name)}</b><br />` +
		`<span style="color:#8b8b93;font-size:0.82rem">${e(s.species)}</span><br />${tags.join('')}</td>` +
		`</tr></table>` +
		`<pre style="${PRE}">${e(c?.text || '')}</pre>${info.join('')}</div>`;
}

const COCINA = 'https://la-cocina-del-ssb.vercel.app';
const CALC_URL = `${COCINA}/calc/ssbx/`;
const VR_API = `${COCINA}/api/sets?approved=1`;
const TIER_POINTS: { [tier: string]: number } = {};
TIER_ORDER.forEach((t, i) => { TIER_POINTS[t] = TIER_ORDER.length - 1 - i; });

/** Un set aprobado tal como lo necesitan el VR y la presentación de la sala. */
interface VRSet { name: string; species: string; tier: string | null }

/** Los aprobados de este servidor (sets.ts), por si La cocina no responde. Ya vienen en el orden del VR. */
function localVR(): VRSet[] {
	return ssbxSets().filter(s => s.approved).map(s => ({ name: s.name, species: s.species, tier: s.tier }));
}

let liveVR: { sets: VRSet[], at: number } | null = null;
let fetching: Promise<void> | null = null;
const VR_TTL = 60 * 1000;

/** El VR actualizado de La cocina (aprobados en orden del ranking), con caché de un minuto. */
function refreshVR() {
	if (fetching) return fetching;
	fetching = (async () => {
		try {
			const res = await fetch(VR_API, { signal: AbortSignal.timeout(6000), headers: { accept: 'application/json' } });
			if (!res.ok) return;
			const data: any = await res.json();
			if (!Array.isArray(data?.approved)) return;
			const sets: VRSet[] = [];
			for (const s of data.approved.slice(0, 200)) {
				if (typeof s?.name !== 'string' || typeof s?.species !== 'string') continue;
				const tier = typeof s.tier === 'string' && TIER_ORDER.includes(s.tier) ? s.tier : null;
				sets.push({ name: s.name.slice(0, 60), species: s.species.slice(0, 40), tier });
			}
			liveVR = { sets, at: Date.now() };
			updateIntros();
		} catch {} finally {
			fetching = null;
		}
	})();
	return fetching;
}
async function getVR() {
	if (!liveVR || Date.now() - liveVR.at > VR_TTL) await refreshVR();
	return { sets: liveVR?.sets || localVR(), live: !!liveVR };
}

/** Botón con el icono del Pokémon que enseña su set (/ssb) solo a quien lo pulsa. */
function setButton(s: VRSet, style: string, withName = false) {
	const label = `${s.name} (${s.species})`;
	return `<button class="button" name="send" value="/ssb ${e(toID(s.name) || toID(s.species))}" title="${e(label)}" ` +
		`style="${style}"><psicon pokemon="${e(s.species)}" />${withName ? ` ${e(s.name)}` : ''}</button>`;
}

const VR_BOX = 'background:#141416;border:1px solid #2a2a2f;border-radius:12px;color:#e8e8ea;padding:8px 12px;' +
	'font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
const VR_BTN = 'background:#232328;color:#e8e8ea;border:1px solid #34343a;border-radius:99px;padding:1px 8px 1px 2px;' +
	'margin:2px 3px;font-size:0.8rem;cursor:pointer';

function vrHTML(sets: VRSet[], live: boolean) {
	const rows: string[] = [];
	let letter = '';
	for (const tier of TIER_ORDER) {
		const inTier = sets.filter(s => s.tier === tier);
		if (!inTier.length) continue;
		const gap = letter && letter !== tier[0] ? 'margin-top:8px;' : '';
		letter = tier[0];
		rows.push(`<div style="${gap}padding:2px 0"><b style="display:inline-block;min-width:3.6em">${e(tier)} (${TIER_POINTS[tier]})</b>` +
			inTier.map(s => setButton(s, VR_BTN, true)).join('') + `</div>`);
	}
	const unranked = sets.filter(s => !s.tier);
	if (unranked.length) {
		rows.push(`<div style="margin-top:8px;padding:2px 0"><b style="color:#8b8b93">Sin rankear:</b> ` +
			unranked.map(s => setButton(s, VR_BTN, true)).join('') + `</div>`);
	}
	return `<div style="${VR_BOX}"><b style="font-size:1.05rem">Viability Ranking de SSB X</b> ` +
		`<a href="${COCINA}/ssb/" style="color:#9fd0ee;font-size:0.8rem">(La cocina del SSB)</a>` +
		(live ? '' : ' <small style="color:#e0a43c">(La cocina no responde: es el de este servidor)</small>') +
		`<div style="margin-top:6px">${rows.join('') || 'Aún no hay sets rankeados.'}</div>` +
		`<div style="margin-top:6px;color:#8b8b93;font-size:0.75rem">Pulsa un Pokémon para ver su set.</div></div>`;
}

// ----- Presentación de la sala de testeos: todos los aprobados (en orden del VR); al pulsar uno, su /ssb. -----
/** Marca de la presentación automática: si alguien pone otra a mano, no se toca. */
const INTRO_MARK = 'ssbx-approved-intro';
const INTRO_BTN = 'background:#fff3b0;border:1px solid #d8b200;border-radius:5px;width:40px;height:34px;padding:0;' +
	'margin:2px;cursor:pointer;vertical-align:top';
const isTesteos = (room: BasicRoom) => toID(room.title).includes('testeos');

function introHTML() {
	const sets = liveVR?.sets || localVR();
	return `<div class="${INTRO_MARK}" style="text-align:center">` +
		`<div style="font-size:1.25rem;font-weight:bold;color:#e8a33b;margin:2px 0 6px">` +
		`\u{1F33F} \u2694\uFE0F SSB X \u2014 Testeos \u2694\uFE0F \u{1F33F}</div>` +
		`<div>${sets.map(s => setButton(s, INTRO_BTN)).join('')}</div>` +
		`<div style="font-size:0.8rem;margin-top:4px">${sets.length} sets aprobados. Pulsa uno para ver su set ` +
		`(/ssb), <code>!vr</code> para el Viability Ranking y <code>/calc</code> para la calculadora.</div></div>`;
}
function updateIntro(room: BasicRoom) {
	if (!isTesteos(room)) return;
	const current = room.settings.introMessage || '';
	if (current && !current.includes(INTRO_MARK)) return;
	// Solo en memoria (no se guarda en chatrooms.json): se rehace al arrancar con los sets de ese momento.
	room.settings.introMessage = introHTML();
}
function updateIntros() {
	if (typeof Rooms === 'undefined' || !Rooms.rooms) return;
	for (const room of Rooms.rooms.values()) updateIntro(room);
}

let introTimer: NodeJS.Timeout | null = null;
export function start() {
	setTimeout(() => {
		updateIntros();
		void refreshVR();
	}, 2000);
	// El VR de La cocina cambia sin reiniciar el servidor: la presentación se pone al día cada 10 minutos.
	introTimer = setInterval(() => void refreshVR(), 10 * 60 * 1000);
}
export function destroy() {
	if (introTimer) clearInterval(introTimer);
}
export const handlers: Chat.Handlers = {
	onBeforeRoomJoin(room) {
		updateIntro(room);
	},
};

export const commands: Chat.ChatCommands = {
	ssb(target) {
		if (!this.runBroadcast()) return;
		target = target.trim();
		if (!target) return this.parse('/help ssb');
		const sets = findSets(target);
		if (!sets.length) {
			throw new Chat.ErrorMessage(`No hay ningún set de La cocina del SSB con el mote o Pokémon "${target}".`);
		}
		this.sendReplyBox(sets.slice(0, 5).map(ssbCard).join(''));
	},
	ssbhelp: [
		`/ssb [mote o Pokémon] - Enseña el set de La cocina del SSB como se ve en la web: paste y explicación del custom. Con ! lo ven todos.`,
	],
	viabilityranking: 'vr',
	async vr() {
		if (!this.runBroadcast()) return;
		const { sets, live } = await getVR();
		this.sendReplyBox(vrHTML(sets, live));
	},
	vrhelp: [
		`/vr - Enseña el Viability Ranking actualizado de La cocina del SSB (al pulsar un Pokémon sale su set). Con ! lo ven todos.`,
	],
	ssbcalc: 'calc',
	damagecalc: 'calc',
	calculator: 'calc',
	calc(target, room, user, connection, cmd) {
		if (cmd === 'calc' && target) return this.run('calculate');
		if (!this.runBroadcast()) return;
		this.sendReplyBox(`Calculadora de daño de SSB X (La cocina del SSB): con los sets aprobados, sus tipos y sus customs.<br />` +
			`- <a href="${CALC_URL}">Calculadora de SSB X</a>`);
	},
	calchelp: [
		`/calc - Enlace a la calculadora de daño de SSB X de La cocina del SSB. Con ! lo ven todos.`,
		`/calc [operación] - Hace una cuenta (como /calculate).`,
	],
};
