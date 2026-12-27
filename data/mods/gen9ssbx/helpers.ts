/**
 * SSB X: lo que comparten varios ficheros del mod para The Situation (Cloud), Cleptomano (Titi~Wii) y Ceteris Paribus
 * (JuanS13), y Whitesnake (DorronBot).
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
	'labellaylabestia', 'selloroto',
];
/** Multiplicador de sus ataques: +0.1 por cada debilitado con The Situation, -0.1 por cada vez que otro le ha intimidado. */
export function situationFactor(pokemon: Pokemon) {
	return Math.max(1, 10 + (pokemon.m.ssbxSouls || 0) - (pokemon.m.ssbxFear || 0)) / 10;
}

// ----- Whitesnake -----
/** Lo que hace un ataque además de quitar PS (también lo que le cuesta a quien lo usa). */
const MOVE_EFFECTS = [
	'secondary', 'self', 'selfBoost', 'selfSwitch', 'forceSwitch', 'selfdestruct', 'drain', 'recoil', 'mindBlownRecoil', 'hasCrashDamage',
	'boosts', 'status', 'volatileStatus', 'sideCondition', 'slotCondition', 'weather', 'terrain', 'pseudoWeather', 'stealsBoosts', 'heal',
	'onHit', 'onAfterHit', 'onAfterSubDamage', 'onAfterMove', 'onAfterMoveSecondary', 'onAfterMoveSecondarySelf',
];
/** Los que quitan pantallas antes de golpear. */
const BREAK_SCREENS = ['brickbreak', 'psychicfangs', 'ragingbull'];
/** Su onAfterMove no es un efecto: solo lleva la cuenta de sus usos. */
const KEEP_AFTER_MOVE = ['furioso', 'tripleejecutor'];
/**
 * Lo que cambia el daño de un ataque aparte de su tipo, categoría y potencia (lo que pone en su tarjeta de /dt): potencia
 * variable, críticos, usar otra stat, ignorar subidas o tener otra eficacia.
 */
const POWER_EFFECTS = [
	'basePowerCallback', 'onBasePower', 'multiaccuracy', 'onEffectiveness', 'overrideOffensiveStat', 'overrideDefensiveStat',
	'overrideOffensivePokemon', 'overrideDefensivePokemon', 'ignoreOffensive', 'ignoreDefensive', 'ignoreNegativeOffensive',
	'ignorePositiveDefensive',
];
/** Deja el ataque como en su tarjeta de /dt: un golpe, sin críticos propios y con la potencia que pone. */
function cardMove(battle: Battle, move: ActiveMove) {
	const data = move as any;
	const card = battle.dex.moves.get(move.id);
	let changed = false;
	// Los que no tienen potencia en la tarjeta (Low Kick, Frustration...) siguen con la suya: no hay otra que usar.
	const hasPower = card.basePower > 0 && !move.isZ && !move.isMax;
	for (const key of POWER_EFFECTS) {
		if (!data[key] || (key === 'basePowerCallback' && !hasPower)) continue;
		changed = true;
		delete data[key];
	}
	// (Weather Ball, Terrain Pulse, Tera Blast... la cambian antes de golpear.)
	if (hasPower && (card as any).onModifyMove && move.basePower !== card.basePower) {
		changed = true;
		move.basePower = card.basePower;
	}
	if (move.willCrit || (move.critRatio || 1) > 1) {
		changed = true;
		delete data.willCrit;
		move.critRatio = 1;
	}
	// Varios golpes: solo los del propio ataque (Parental Bond y Enotomy son habilidades de quien ataca).
	if (move.multihit && move.multihitType !== 'parentalbond' && !data.ssbxEnotomy) {
		changed = true;
		delete data.multihit;
	}
	// Drive Check: Critical Trigger (daño x2).
	if (data.ssbxTriggers?.includes('critical')) {
		changed = true;
		data.ssbxTriggers = data.ssbxTriggers.filter((trigger: string) => trigger !== 'critical');
	}
	return changed;
}
/** El ataque con el que se calcula el daño: contra Whitesnake, solo lo de su tarjeta (sin tocar el que golpea a los demás). */
export function whitesnakeCard(battle: Battle, source: Pokemon, target: Pokemon, move: ActiveMove) {
	if (move.category === 'Status' || !onlyDamage(battle, target, source, move)) return move;
	target.getMoveHitData(move);
	const card = Object.assign(Object.create(Object.getPrototypeOf(move)), move) as ActiveMove;
	cardMove(battle, card);
	return card;
}
const onlyDamage = (battle: Battle, target: Pokemon, source: Pokemon, move: ActiveMove) => (
	target !== source && target.hasAbility('whitesnake') && !(move.ignoreAbility && battle.suppressingAbility(target))
);
/**
 * Whitesnake (DorronBot): de los ataques que recibe solo queda el daño, con la potencia de su tarjeta de /dt. Lo que añaden la habilidad o el objeto del
 * atacante (Poison Touch, King's Rock, Cleptomano...) sí funciona. Si el ataque golpea a más Pokémon, a ellos les hace
 * lo de siempre, y lo que le pasa al usuario también.
 */
export function whitesnakeStrip(battle: Battle, targets: Pokemon[], source: Pokemon, move: ActiveMove) {
	if (move.category === 'Status') return;
	const holders = targets.filter(target => onlyDamage(battle, target, source, move));
	if (!holders.length) return;
	const data = move as any;
	const own: any[] = data.ssbxOwnSecondaries || [];
	const keepsHit = move.id === 'knockoff' && source.hasAbility('cleptomano');
	const all = holders.length === targets.length;
	let changed = own.length > 0 || !!data.ssbxNoBoom;
	if (all) {
		for (const key of MOVE_EFFECTS) {
			if (!data[key] || (key === 'onAfterHit' && keepsHit) || (key === 'onAfterMove' && KEEP_AFTER_MOVE.includes(move.id))) continue;
			changed = true;
			delete data[key];
		}
		if (BREAK_SCREENS.includes(move.id)) {
			changed = true;
			delete data.onTryHit;
		}
		// Final Gambit: quita los mismos PS sin que el usuario se debilite.
		if (move.id === 'finalgambit') data.damageCallback = (pokemon: Pokemon) => pokemon.hp;
		if (own.length) move.secondaries = (move.secondaries || []).filter(s => !own.includes(s));
		if (cardMove(battle, move)) changed = true;
	} else {
		data.ssbxOnlyDamage = holders;
		for (const key of ['onHit', 'onAfterHit']) {
			const run = data[key];
			if (!run || keepsHit) continue;
			changed = true;
			data[key] = function (this: Battle, target: Pokemon, ...rest: any[]) {
				if (!holders.includes(target)) return run.call(this, target, ...rest);
			};
		}
	}
	if (!changed) return;
	for (const target of holders) battle.add('-activate', target, 'ability: Whitesnake', '[ssbxmsg] whitesnake', `[ssbxmove] ${move.name}`);
}
