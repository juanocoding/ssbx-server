/**
 * SSB X: lo que comparten varios ficheros del mod para The Situation (Cloud), Cleptomano (Titi~Wii) y Ceteris Paribus
 * (JuanS13).
 */

// ----- Ceteris Paribus -----
/** Lo que no funciona con Ceteris Paribus en el campo: todos los campos (terrains), también los de SSB X, y esto. */
const CETERIS_FIELD = ['trickroom', 'magicroom', 'wonderroom', 'gravity', 'mudsport', 'watersport', 'iondeluge', 'fairylock'];
const CETERIS_SIDE = [
	'reflect', 'lightscreen', 'auroraveil', 'tailwind', 'safeguard', 'mist', 'luckychant', 'wideguard', 'quickguard',
	'craftyshield', 'matblock', 'gmaxwildfire', 'gmaxvinelash', 'gmaxvolcalith', 'gmaxcannonade',
	// Los de los Votos (Doble Voto): mar de fuego, pantano y arcoíris.
	'firepledge', 'grasspledge', 'waterpledge',
];
const GAS = ['neutralizinggas', 'chiquitapia'];
/**
 * Si hay un Pokémon con Ceteris Paribus activa. (Mira los datos a mano, sin hasAbility ni hasItem: esos preguntan por
 * Magic Room, que pregunta por Ceteris Paribus.)
 */
export function ceterisActive(battle: Battle) {
	for (const pokemon of battle.getAllActive()) {
		if (pokemon.ability !== 'ceterisparibus' || !pokemon.hp || pokemon.abilityState.ending) continue;
		if (pokemon.volatiles['gastroacid']) continue;
		const gas = pokemon.item !== 'abilityshield' && battle.getAllActive().some(p => (
			GAS.includes(p.ability) && !p.volatiles['gastroacid'] && !p.transformed && !p.abilityState.ending
		));
		if (!gas) return true;
	}
	return false;
}
/** Si Ceteris Paribus impide que funcione esa condición (de campo o de lado). */
export function ceterisBlocks(battle: Battle, id: string) {
	if (!CETERIS_FIELD.includes(id) && !CETERIS_SIDE.includes(id)) {
		if (battle.dex.conditions.getByID(id as ID).effectType !== 'Terrain' && battle.field.terrain !== id) return false;
	}
	return ceterisActive(battle);
}
/** Si Trick Room, Gravity... están puestos y funcionando. */
export const roomWorks = (battle: Battle, id: string) => !!battle.field.pseudoWeather[id] && !ceterisBlocks(battle, id);
/** Las condiciones siguen puestas y gastando turnos: solo pasan los avisos de empezar, seguir y acabar. */
const LIFECYCLE = /^on(?:Field|Side)(?:Start|Restart|Residual|End)$/;
export function ceterisHandlers(battle: Battle, handlers: AnyObject[], callbackName: string) {
	if (!handlers.length || LIFECYCLE.test(callbackName)) return handlers;
	return handlers.filter(h => !ceterisBlocks(battle, h.effect.id));
}

// ----- Cleptomano -----
/** Objetos que caben en el inventario (con el que lleva). */
export const BAG_MAX = 4;
/** Los objetos guardados además del que lleva (pokemon.item). */
export const bagExtras = (pokemon: Pokemon): string[] => pokemon.m.ssbxBag || [];
export const fullBag = (pokemon: Pokemon) => [pokemon.item as string, ...bagExtras(pokemon)].filter(Boolean);
/** Si lleva ese objeto en el inventario y funciona (con la habilidad activa). */
export function bagHas(pokemon: Pokemon, id: string) {
	return !!pokemon.m.ssbxBag?.includes(id) && pokemon.ability === 'cleptomano' && (id === 'abilityshield' || !pokemon.ignoringAbility());
}
/**
 * Los objetos guardados funcionan como los "item:..." de Sharing is Caring. El objeto elegido (Choice) va siempre como el
 * que lleva, porque el simulador mira ese para el bloqueo.
 */
export function syncBag(battle: Battle, pokemon: Pokemon) {
	const bag = bagExtras(pokemon);
	const isChoice = (id: string) => !!battle.dex.items.get(id).isChoice;
	const promote = !pokemon.item ? 0 : isChoice(pokemon.item) ? -1 : bag.findIndex(isChoice);
	if (promote >= 0 && bag[promote]) {
		const [id] = bag.splice(promote, 1);
		const key = `item:${id}`;
		const state = pokemon.volatiles[key];
		delete pokemon.volatiles[key];
		const old = pokemon.item;
		const oldState = pokemon.itemState;
		pokemon.item = id as ID;
		pokemon.itemState = Object.assign(battle.initEffectState({ target: pokemon }), state || {}, { id: id as ID, target: pokemon });
		if (old) {
			bag.push(old);
			pokemon.volatiles[`item:${old}`] = Object.assign(battle.initEffectState({ target: pokemon }), oldState, { id: `item:${old}`, target: pokemon });
		}
	}
	const works = pokemon.isActive && pokemon.hasAbility('cleptomano');
	for (const key of Object.keys(pokemon.volatiles)) {
		if (key.startsWith('item:') && (!works || !bag.includes(key.slice(5)))) delete pokemon.volatiles[key];
	}
	if (!works) return;
	for (const id of bag) {
		const key = `item:${id}`;
		if (pokemon.volatiles[key]) continue;
		pokemon.volatiles[key] = battle.initEffectState({ id: key, target: pokemon });
		const item = battle.dex.items.get(id);
		// (Al entrar al campo, su onStart ya salta con el evento SwitchIn.)
		if (pokemon.isStarted) battle.singleEvent('Start', item, pokemon.volatiles[key], pokemon);
	}
}
/** El cliente enseña el inventario en el tooltip. Solo se escribe cuando cambia. */
export function showBag(battle: Battle, pokemon: Pokemon) {
	const names = fullBag(pokemon).map(id => battle.dex.items.get(id).name).join(',');
	if (pokemon.m.ssbxBagShown === undefined && !bagExtras(pokemon).length) return;
	if (pokemon.m.ssbxBagShown === names) return;
	pokemon.m.ssbxBagShown = names;
	battle.add('-activate', pokemon, 'ability: Cleptomano', '[silent]', `[ssbxbag] ${names || '-'}`);
}

// ----- The Situation -----
/** Las que Haxorus roba pero no le hacen nada (decidido por juano, 2026-12-27). */
export const SITUATION_INERT = [
	'itsdarkandhellishot', 'divineprovidence', 'planning', 'antiheroe', 'astralconversion', 'enbuscadelaperfeccion',
	'labellaylabestia',
];
/** Multiplicador de sus ataques: +0.1 por cada debilitado con The Situation, -0.1 por cada vez que otro le ha intimidado. */
export function situationFactor(pokemon: Pokemon) {
	return Math.max(1, 10 + (pokemon.m.ssbxSouls || 0) - (pokemon.m.ssbxFear || 0)) / 10;
}
