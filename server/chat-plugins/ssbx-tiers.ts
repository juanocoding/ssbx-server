/**
 * SSB X: /permitidos [tier] enseña qué Pokémon se pueden usar en cada tier de los torneos y cuáles no (y por qué), y sus
 * reglas. Juanobot lo pone en la sala al crear cada torneo. Las reglas están en data/mods/gen9ssbx/tiers.ts.
 */
import { createRequire } from 'module';
import { Utils } from '../../lib';

const requireFresh = createRequire(__filename);
/** Se pide cada vez: /ssbxupdate y /ssbxsync vacían la caché de módulos. */
const tiers = (): typeof import('../../data/mods/gen9ssbx/tiers') => requireFresh('../../data/mods/gen9ssbx/tiers');
const sets = () => (requireFresh('../../data/mods/gen9ssbx/sets') as typeof import('../../data/mods/gen9ssbx/sets')).ssbxSets;

const e = (s: unknown) => Utils.escapeHTML(String(s ?? ''));
const ORDER = ['S', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D'];

/** "No Pivot", "ssb uu", "gen9ssbxnopivot"... → id de la tier, o '' si no es ninguna. */
function findTier(target: string) {
	const { SSBX_TIERS } = tiers();
	const id = toID(target).replace(/^gen9/, '').replace(/^ssbx?/, '');
	if (id in SSBX_TIERS) return id;
	const alias: { [k: string]: string } = { dou: 'doublesou', duu: 'doublesuu', aggresivemons: 'aggressivemons' };
	return alias[id] || '';
}

const icon = (species: string, title: string) => `<psicon pokemon="${e(species)}" title="${e(title)}" />`;
const list = (html: string) => `<div style="max-height:190px;overflow-y:auto;padding:3px 0">${html}</div>`;

export function tierHTML(id: string) {
	const { SSBX_TIERS, bannedSets } = tiers();
	const tier = SSBX_TIERS[id];
	const banned = bannedSets(id, Dex.mod('gen9ssbx'));
	let html = `<strong style="font-size:11pt">SSB X ${e(tier.name)}</strong><br />${e(tier.desc)}`;
	if (!tier.restriction) return `${html}<br /><small>Se pueden usar todos los Pokémon.</small>`;
	const out = new Set(banned.map(b => b.set));
	const allowed = sets().filter(s => s.approved && !out.has(s));
	const rank = (s: { tier: string | null }) => (ORDER.indexOf(s.tier!) + 1 || 99);
	html += `<details open style="margin-top:5px"><summary><strong>🚫 No se pueden usar (${banned.length})</strong></summary>` +
		list(banned.sort((a, b) => rank(a.set) - rank(b.set))
			.map(b => icon(b.set.species, `${b.set.species} (${b.set.name}): ${b.reasons.join(', ')}`)).join('')) + `</details>`;
	html += `<details><summary><strong>✅ Se pueden usar (${allowed.length})</strong></summary>` + list([...ORDER, null].map(t => {
		const mons = allowed.filter(s => (t ? s.tier === t : !ORDER.includes(s.tier!)));
		return mons.length ? `<div><strong>${t || 'Sin tier'}</strong> ${mons.map(s => icon(s.species, `${s.species} (${s.name})`)).join('')}</div>` : '';
	}).join('')) + `</details>`;
	return html;
}

export const commands: Chat.ChatCommands = {
	baneados: 'permitidos',
	permitidos(target, room, user) {
		if (!this.runBroadcast()) return;
		const { SSBX_TIERS } = tiers();
		// Sin tier: la del torneo que haya en la sala.
		const id = findTier(target || room?.getGame(Tournaments.Tournament)?.fullFormat || '');
		if (id) return this.sendReplyBox(tierHTML(id));
		if (target) throw new Chat.ErrorMessage(`No conozco la tier "${target}". Son: ${Object.values(SSBX_TIERS).map(t => t.name).join(', ')}.`);
		this.sendReplyBox(`<strong>Tiers de los torneos</strong><br />` + Object.values(SSBX_TIERS).map(t =>
			`<button class="button" name="send" value="/permitidos ${e(t.name)}">${e(t.name)}</button>`).join(' '));
	},
	permitidoshelp: [
		`/permitidos [tier] - Enseña qué Pokémon se pueden usar y cuáles no en una tier de los torneos. Sin tier, la del torneo que haya en la sala.`,
		`!permitidos [tier] - Se lo enseña a toda la sala. Requires: + % @ # ~`,
	],
};
