/**
 * SSB X: /ssb [mote o Pokémon] enseña el set tal cual se ve en La cocina del SSB
 * (sprite, etiquetas, paste y la explicación del custom).
 * Todo lo que escriben los jugadores (nombres, paste, descripciones) va escapado.
 */
import { Utils } from '../../lib';
import { ssbxSets } from '../../data/mods/gen9ssbx/sets';
import type { SSBXSet } from '../../data/mods/gen9ssbx/types';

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
	const byName = ssbxSets.filter(s => toID(s.name) === id);
	if (byName.length) return byName;
	return ssbxSets.filter(s => {
		const species = Dex.species.get(s.species);
		return toID(s.species) === id || species.id === id || toID(species.baseSpecies) === id;
	});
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
		if (c.custom.line) info.push(`<p style="${P}"><b>Datos:</b> ${e(c.custom.line)}</p>`);
	}
	if (c?.customAbilityName) {
		info.push(`<p style="${P}"><b>Habilidad custom "${e(c.customAbilityName)}":</b> ${e(c.abilityDescription)}</p>`);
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
};
