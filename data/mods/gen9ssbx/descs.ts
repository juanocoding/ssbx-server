/**
 * SSB X: descripciones de los customs. Es la explicación que escribió el autor en La cocina del SSB (sale de sets.ts, así
 * que se actualiza sola con cada sincronización). Si un custom cambia respecto a lo que escribió, se corrige ese trozo del
 * texto en La cocina (api/_lib/ssb-names.js, TEXTS), no aquí. La descripción corta (shortDesc) sigue en moves.ts y
 * abilities.ts.
 */
import { ssbxSets } from './sets';

const toKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

const plain = (name: string) => toKey(name.normalize('NFD'));

/** El texto del autor en una línea y sin nada que se pueda leer como HTML (los sets se envían desde un formulario). */
function authorText(text: string, name: string) {
	let out = text.replace(/[\u200b-\u200f\u2028-\u202e\u2060\ufeff]/g, '').replace(/\*\*/g, '')
		.split(/\n+/).map(line => line.trim()).filter(Boolean).join(' / ')
		.replace(/</g, '‹').replace(/>/g, '›').replace(/&/g, 'y').replace(/\s+/g, ' ').trim();
	// "Glitch: El usuario se cura..." → "El usuario se cura..."
	const prefix = /^([^:/]{2,40}):\s+(?=\S)/.exec(out);
	if (prefix && plain(prefix[1]) === plain(name)) out = out.slice(prefix[0].length);
	out = out.charAt(0).toUpperCase() + out.slice(1);
	return /[.!?)(›]$/.test(out) ? out : `${out}.`;
}

/** id del custom → descripción completa. */
export function ssbxDescs() {
	const out: { [id: string]: string } = {};
	const add = (name: string | undefined, text: string | undefined) => {
		if (!name || !text?.trim()) return;
		out[toKey(name)] = authorText(text, name);
	};
	for (const s of ssbxSets) {
		const custom = s.card?.custom;
		if (s.customMove) add(s.customMove, s.description);
		if (s.customAbility) add(s.customAbility, custom?.kind === 'ability' ? s.description : s.card?.abilityDescription);
	}
	return out;
}
