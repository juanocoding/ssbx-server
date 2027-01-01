import { BattleActions } from '../../../sim/battle-actions';
import { GAS_ABILITIES } from './abilities';
import { ssbxDescs } from './descs';
import {
	SITUATION_INERT, bagExtras, bagHas, ceterisActive, ceterisBlocks, ceterisHandlers, fullBag, roomWorks, syncBag,
	whitesnakeCard, whitesnakeStrip,
} from './helpers';
import { ssbxSets } from './sets';

/**
 * Toma Jeito Vagabunda (Luna): Wigglytuff megaevoluciona con la Sablenite como en Mix and Mega. Sigue siendo
 * Wigglytuff (mismo sprite y tipos) con las diferencias de stats y peso de Sableye a Mega Sableye y Magic Bounce.
 */
const canWigglyMega = (pokemon: Pokemon) => pokemon.baseSpecies.baseSpecies === 'Wigglytuff' &&
	pokemon.baseAbility === 'tomajeitovagabunda' && pokemon.getItem().id === 'sablenite';
function wigglyMegaSpecies(battle: Battle, pokemon: Pokemon): Species {
	const dex = battle.dex;
	const from = dex.species.get('Sableye');
	const to = dex.species.get('Sableye-Mega');
	const species = dex.deepClone(pokemon.baseSpecies) as Species;
	const stats = species.baseStats as StatsTable;
	for (const stat of Object.keys(stats) as StatID[]) {
		stats[stat] = battle.clampIntRange(stats[stat] + to.baseStats[stat] - from.baseStats[stat], 1, 255);
	}
	(species as any).abilities = { 0: to.abilities['0'] };
	(species as any).weighthg = Math.max(1, species.weighthg + to.weighthg - from.weighthg);
	(species as any).requiredItem = 'Sablenite';
	(species as any).isMega = true;
	return species;
}

/** Movimientos cuyo cálculo de potencia cambia el combate (no se calculan por adelantado). */
const BP_PREVIEW_SKIP = ['furycutter'];
/** Movimientos cuya potencia cambia en su propio onModifyMove (clima, campo): ese paso también se calcula. */
const BP_PREVIEW_MODIFYMOVE = ['weatherball', 'terrainpulse'];

/**
 * Potencia con la que saldría ahora cada ataque contra el rival (la misma cuenta que al atacar: cambios de tipo,
 * potencia variable, habilidades, objetos, campos...). Va en la petición para que el cliente la enseñe en el
 * tooltip. Lo que se escriba en el registro o la aleatoriedad que se gaste al calcularla se deshacen.
 */
function ssbxBasePowers(pokemon: Pokemon) {
	const battle = pokemon.battle;
	const target = pokemon.foes().find(foe => foe.hp) || null;
	if (!target) return null;
	const out: { [id: string]: number } = {};
	const logLength = battle.log.length;
	const seed = battle.prng.getSeed();
	// Los efectos que cambian el combate al calcular la potencia (Betrayal) miran esto para no hacer nada.
	(battle as any).ssbxBPPreview = true;
	try {
		for (const slot of pokemon.moveSlots) {
			if (BP_PREVIEW_SKIP.includes(slot.id)) continue;
			const move = battle.dex.getActiveMove(slot.id);
			if (move.category === 'Status') continue;
			try {
				battle.singleEvent('ModifyType', move, null, pokemon, target, move, move);
				battle.runEvent('ModifyType', pokemon, target, move, move);
				if (BP_PREVIEW_MODIFYMOVE.includes(move.id)) battle.singleEvent('ModifyMove', move, null, pokemon, target, move, move);
				const used = whitesnakeCard(battle, pokemon, target, move);
				let basePower = used.basePower;
				if (used.basePowerCallback) basePower = used.basePowerCallback.call(battle, pokemon, target, used) as number;
				if (!basePower) continue;
				basePower = battle.runEvent('BasePower', pokemon, target, used, basePower, true);
				if (typeof basePower === 'number' && basePower > 0) out[move.id] = Math.max(1, battle.trunc(basePower));
			} catch {}
		}
	} finally {
		(battle as any).ssbxBPPreview = false;
		battle.log.length = logLength;
		battle.prng.setSeed(seed);
	}
	return out;
}

/** Añadidos a Pokemon (los tipos de ModdedBattlePokemon no incluyen getSwitchRequestData). */
const ssbxPokemon: any = {
	/** Thesis: tras usarlo 3 veces, los movimientos del usuario no gastan PP (Pressure, Spite, etc. tampoco quitan). */
	deductPP(this: Pokemon, move: string | Move, amount?: number | null, target?: Pokemon | null | false) {
		// Furioso: los movimientos que ha usado en todo el combate (sin cantidad; con cantidad son Pressure, Spite...).
		if (!amount) (this.m.ssbxUsedMoves ||= []).push(this.battle.toID(move));
		if (!this.m.ssbxInfinitePP) return Object.getPrototypeOf(this).deductPP.call(this, move, amount, target);
		const ppData = this.getMoveData(move);
		if (!ppData) return 0;
		ppData.used = true;
		// Al usar un movimiento (sin cantidad) cuenta como gastado para que no falle; lo demás no quita nada.
		return amount ? 0 : 1;
	},
	// Potencia real de cada ataque (ver ssbxBasePowers), solo para el Pokémon en el campo y al elegir movimiento.
	getSwitchRequestData(this: Pokemon, forAlly?: boolean) {
		const data = Object.getPrototypeOf(this).getSwitchRequestData.call(this, forAlly);
		if (!forAlly && this.isActive && this.hp && this.battle.requestState === 'move') {
			const bp = ssbxBasePowers(this);
			if (bp) data.ssbxBP = bp;
		}
		return data;
	},
};

/**
 * Vacío Púrpura (Imaginary Technique: Purple, de Roren): mientras dura no se puede poner nada en el campo (climas,
 * campos, Trick Room y demás, trampas, pantallas, Tailwind...). Las condiciones internas de SSB X (ssbx...) sí.
 */
function purpleVoidBlocks(battle: Battle, id: string, sourceEffect?: Effect | null) {
	if (id === 'purplevoid' || id.startsWith('ssbx') || !battle.field.pseudoWeather['purplevoid']) return false;
	if (sourceEffect?.effectType === 'Move' || sourceEffect?.effectType === 'Ability') {
		battle.hint(`The Purple Void swallows everything: nothing can be placed on the field for now.`, true);
	}
	return true;
}
/** Infinity (Roren): con el Darkinium Z su movimiento Z es Imaginary Technique: Purple (no Black Hole Eclipse). */
const hasPurple = (move: Move, pokemon: Pokemon) => move.id === 'infinity' && pokemon?.getItem().id === 'darkiniumz';

/**
 * Las habilidades que reaccionan al clima (Astral Conversion, Weather Blessing, Forecast, Protosynthesis...) lo hacen
 * con el último que queda, no con cada uno que pasa: el aviso de cambio de clima se guarda y se da al acabar la acción
 * (justo antes del siguiente "Update"). Así, con La Maldición de Ahmed Adil solo cuenta la arena del final, y si varios
 * ponen clima al entrar a la vez, el que se queda.
 */
const ssbxWeatherLast: any = {
	eachEvent(
		this: Battle & { ssbxWeatherChanged?: { effect: Effect | null } | null },
		eventid: string, effect?: Effect | null, relayVar?: boolean
	) {
		const run = (id: string, eff?: Effect | null, relay?: boolean) => {
			Object.getPrototypeOf(this).eachEvent.call(this, id, eff, relay);
		};
		if (eventid === 'WeatherChange') {
			this.ssbxWeatherChanged = { effect: effect || this.effect || null };
			return;
		}
		// (Repite por si una de esas habilidades cambia otra vez el clima; el límite es por seguridad.)
		if (eventid === 'Update') {
			for (let i = 0; this.ssbxWeatherChanged && i < 5; i++) {
				const changed = this.ssbxWeatherChanged;
				this.ssbxWeatherChanged = null;
				run('WeatherChange', changed.effect);
			}
		}
		run(eventid, effect, relayVar);
	},
};

/** Ceteris Paribus (JuanS13): los campos, pantallas, Rooms... siguen puestos, pero no hacen nada mientras esté. */
const ssbxCeteris: any = {
	findFieldEventHandlers(this: Battle, field: Field, name: string, ...rest: any[]) {
		return ceterisHandlers(this, Object.getPrototypeOf(this).findFieldEventHandlers.call(this, field, name, ...rest), name);
	},
	findSideEventHandlers(this: Battle, side: Side, name: string, ...rest: any[]) {
		return ceterisHandlers(this, Object.getPrototypeOf(this).findSideEventHandlers.call(this, side, name, ...rest), name);
	},
};
/** Wonder Room y Magic Room se miran directamente en el campo: con Ceteris Paribus se apartan mientras se calcula. */
function withoutRoom<T>(battle: Battle, id: string, run: () => T): T {
	const { field } = battle;
	if (!field.pseudoWeather[id] || !ceterisActive(battle)) return run();
	const all = field.pseudoWeather;
	field.pseudoWeather = { ...all };
	delete field.pseudoWeather[id];
	try {
		return run();
	} finally {
		field.pseudoWeather = all;
	}
}

/**
 * Cleptomano (Titi~Wii): objetos de más. Lo que use, se coma o le quiten puede ser uno de los guardados; el resto del
 * simulador solo conoce el que lleva (pokemon.item), así que se ponen un momento en su sitio.
 */
const ssbxBag: any = {
	hasItem(this: Pokemon, item: string | string[]) {
		const own = Object.getPrototypeOf(this).hasItem.call(this, item);
		if (own || !this.m.ssbxBag?.length) return own;
		return [item].flat().map(i => this.battle.toID(i)).some(id => {
			if (!bagHas(this, id) || this.ignoringItem()) return false;
			// Blunder Policy la gasta el propio simulador después de preguntar si la lleva.
			if (id === 'blunderpolicy') this.m.ssbxUseNext = id;
			return true;
		});
	},
	ssbxWithItem(this: Pokemon, id: string | null, run: () => any) {
		const bag = bagExtras(this);
		if (!id || !bag.includes(id)) return run();
		const key = `item:${id}`;
		const old = this.item;
		const oldState = this.itemState;
		this.item = id as ID;
		this.itemState = this.volatiles[key] || this.battle.initEffectState({ id: id as ID, target: this });
		const done = run();
		if (!this.item) {
			bag.splice(bag.indexOf(id), 1);
			delete this.volatiles[key];
		}
		this.item = old;
		this.itemState = oldState;
		return done;
	},
	/** El objeto guardado que se está usando (por el efecto que lo pide), o null si es el que lleva. */
	ssbxUsing(this: Pokemon, effect?: Effect | null) {
		const next = this.m.ssbxUseNext;
		delete this.m.ssbxUseNext;
		const id = String((effect || this.battle.effect)?.id || '');
		if (id.startsWith('item:')) return id.slice(5);
		return next || null;
	},
	useItem(this: any, source?: Pokemon, sourceEffect?: Effect) {
		const id = this.m.ssbxBag ? this.ssbxUsing(sourceEffect) : null;
		const effect = id ? this.battle.dex.items.get(id) : sourceEffect;
		const run = () => Object.getPrototypeOf(this).useItem.call(this, source, effect);
		if (!this.m.ssbxBag) return run();
		const done = this.ssbxWithItem(id, run);
		if (done) syncBag(this.battle, this);
		return done;
	},
	eatItem(this: any, force?: boolean, source?: Pokemon, sourceEffect?: Effect) {
		const id = this.m.ssbxBag ? this.ssbxUsing(sourceEffect) : null;
		const effect = id ? this.battle.dex.items.get(id) : sourceEffect;
		const run = () => Object.getPrototypeOf(this).eatItem.call(this, force, source, effect);
		if (!this.m.ssbxBag) return run();
		const done = this.ssbxWithItem(id, run);
		if (done) syncBag(this.battle, this);
		return done;
	},
	/** Le quitan uno al azar (Bug Bite, Pluck e Incinerate, que miran antes la baya, el que lleva). */
	takeItem(this: any, source?: Pokemon) {
		const run = () => Object.getPrototypeOf(this).takeItem.call(this, source);
		if (!this.m.ssbxBag?.length) return run();
		const mirando = ['bugbite', 'pluck', 'incinerate'].includes(this.battle.activeMove?.id || '');
		const id = mirando ? this.item : this.battle.sample(fullBag(this));
		const taken = id === this.item ? run() : this.ssbxWithItem(id, run);
		if (taken) syncBag(this.battle, this);
		return taken;
	},
	/** Con objetos guardados, el que le den (Trick) se suma al inventario; '' le quita el que lleva y sale otro. */
	setItem(this: any, item: string | Item, source?: Pokemon, effect?: Effect) {
		const id = typeof item === 'string' ? this.battle.toID(item) : item.id;
		if (this.m.ssbxBag && id && this.item && this.hp && this.isActive) {
			if (!fullBag(this).includes(id)) this.m.ssbxBag.push(id);
			syncBag(this.battle, this);
			return true;
		}
		const done = Object.getPrototypeOf(this).setItem.call(this, item, source, effect);
		if (done && this.m.ssbxBag) syncBag(this.battle, this);
		return done;
	},
};

export const Scripts: ModdedBattleScriptsData = {
	/** Los customs llevan la misma descripción que en La cocina, también la corta (descs.ts). */
	init() {
		const descs = ssbxDescs();
		for (const table of [this.data.Moves, this.data.Abilities] as { [id: string]: AnyObject }[]) {
			for (const id in descs) {
				if (table[id]?.isNonstandard === 'Custom') table[id] = { ...table[id], desc: descs[id], shortDesc: descs[id] };
			}
		}
		// Los cambios de balance hechos en La cocina: potencia, precisión y PP de los movimientos custom.
		const moves = this.data.Moves as { [id: string]: AnyObject };
		for (const { customMove, customData } of ssbxSets) {
			const id = String(customMove || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
			const move = moves[id];
			if (!customData || move?.isNonstandard !== 'Custom') continue;
			const { bp, acc, pp } = customData;
			moves[id] = {
				...move,
				...(bp && move.basePower ? { basePower: bp } : {}),
				...(acc && typeof move.accuracy === 'number' ? { accuracy: Math.min(100, acc) } : {}),
				...(pp ? { pp } : {}),
			};
		}
	},
	gen: 9,
	inherit: 'gen9',
	...ssbxWeatherLast,
	...ssbxCeteris,
	actions: {
		// Whitesnake: justo antes de golpear (ya se sabe a quién y que ha acertado).
		hitStepStealBoosts(targets, pokemon, move) {
			whitesnakeStrip(this.battle, targets, pokemon, move);
			return BattleActions.prototype.hitStepStealBoosts.call(this, targets, pokemon, move);
		},
		// (En un ataque a varios, a los demás les hace lo de siempre: aquí se aparta lo que no cuenta contra Whitesnake.)
		getDamage(source, target, move, suppressMessages) {
			const used = typeof move === 'object' ? whitesnakeCard(this.battle, source, target, move) : move;
			return BattleActions.prototype.getDamage.call(this, source, target, used, suppressMessages);
		},
		runMoveEffects(damage, targets, source, move, moveData, isSecondary, isSelf) {
			const holders: Pokemon[] = (moveData as any).ssbxOnlyDamage || [];
			const others = holders.length ? targets.map(target => (target && holders.includes(target) ? false : target)) : targets;
			return BattleActions.prototype.runMoveEffects.call(this, damage, others, source, move, moveData, isSecondary, isSelf);
		},
		// Schizophrenic Paranoia es especial pero no golpea al rival: no activa Red Card, Tarjeta Roja, Eject Button...
		afterMoveSecondaryEvent(targets, pokemon, move) {
			if (move.id === 'schizophrenicparanoia') return undefined;
			return BattleActions.prototype.afterMoveSecondaryEvent.call(this, targets, pokemon, move);
		},
		getZMove(move, pokemon, skipChecks) {
			if (!hasPurple(move, pokemon)) return BattleActions.prototype.getZMove.call(this, move, pokemon, skipChecks);
			if (!skipChecks) {
				if (pokemon.side.zMoveUsed) return;
				if (!pokemon.getMoveData(move)?.pp) return;
			}
			return 'Imaginary Technique: Purple';
		},
		getActiveZMove(move, pokemon) {
			if (!hasPurple(move, pokemon)) return BattleActions.prototype.getActiveZMove.call(this, move, pokemon);
			const zMove = this.dex.getActiveMove('imaginarytechniquepurple');
			zMove.isZOrMaxPowered = true;
			return zMove;
		},
		canMegaEvo(pokemon) {
			if (canWigglyMega(pokemon)) return pokemon.species.isMega ? null : 'Sableye-Mega';
			return BattleActions.prototype.canMegaEvo.call(this, pokemon);
		},
		runMegaEvo(pokemon) {
			if (!canWigglyMega(pokemon) || !pokemon.canMegaEvo || pokemon.species.isMega) {
				return BattleActions.prototype.runMegaEvo.call(this, pokemon);
			}
			pokemon.formeChange(wigglyMegaSpecies(this.battle, pokemon), pokemon.getItem(), true);
			for (const ally of pokemon.side.pokemon) ally.canMegaEvo = false;
			this.battle.runEvent('AfterMega', pokemon);
			return true;
		},
	},
	field: {
		setWeather(status, source, sourceEffect) {
			const id = this.battle.dex.conditions.get(status).id;
			if (purpleVoidBlocks(this.battle, id, sourceEffect || this.battle.effect)) return false;
			return Object.getPrototypeOf(this).setWeather.call(this, status, source, sourceEffect);
		},
		setTerrain(status, source, sourceEffect) {
			const id = this.battle.dex.conditions.get(status as string).id;
			if (purpleVoidBlocks(this.battle, id, sourceEffect || this.battle.effect)) return false;
			return Object.getPrototypeOf(this).setTerrain.call(this, status, source, sourceEffect);
		},
		addPseudoWeather(status, source, sourceEffect) {
			const id = this.battle.dex.conditions.get(status).id;
			if (purpleVoidBlocks(this.battle, id, sourceEffect || this.battle.effect)) return false;
			return Object.getPrototypeOf(this).addPseudoWeather.call(this, status, source, sourceEffect);
		},
		// Ceteris Paribus: como si no hubiera campo, Trick Room, Gravity...
		effectiveTerrain(target) {
			if (this.terrain && ceterisActive((this as any).battle)) return '';
			return Object.getPrototypeOf(this).effectiveTerrain.call(this, target);
		},
		getPseudoWeather(status) {
			const found = Object.getPrototypeOf(this).getPseudoWeather.call(this, status);
			return found && ceterisBlocks((this as any).battle, found.id) ? null : found;
		},
	},
	side: {
		addSideCondition(status, source, sourceEffect) {
			const id = this.battle.dex.conditions.get(status).id;
			if (purpleVoidBlocks(this.battle, id, sourceEffect || this.battle.effect)) return false;
			return Object.getPrototypeOf(this).addSideCondition.call(this, status, source, sourceEffect);
		},
	},
	pokemon: {
		...ssbxPokemon,
		...ssbxBag,
		calculateStat(statName: StatIDExceptHP, boost: number, modifier?: number, statUser?: Pokemon) {
			return withoutRoom(this.battle, 'wonderroom', () => (
				Object.getPrototypeOf(this).calculateStat.call(this, statName, boost, modifier, statUser)));
		},
		getStat(statName: StatIDExceptHP, unboosted?: boolean, unmodified?: boolean) {
			return withoutRoom(this.battle, 'wonderroom', () => (
				Object.getPrototypeOf(this).getStat.call(this, statName, unboosted, unmodified)));
		},
		ignoringItem(isFling = false) {
			return withoutRoom(this.battle, 'magicroom', () => Object.getPrototypeOf(this).ignoringItem.call(this, isFling));
		},
		// (Stored Power, Punishment, 1000 Goles...)
		positiveBoosts(this: any) {
			return ceterisActive(this.battle) ? 0 : Object.getPrototypeOf(this).positiveBoosts.call(this);
		},
		// Chiqui Tapia (#faku) anula las habilidades como Neutralizing Gas (el simulador solo mira el id de este).
		ignoringAbility() {
			if (this.battle.gen >= 5 && !this.isActive) return true;
			// The Situation (Cloud): las que Haxorus roba pero no le hacen nada.
			if (this.m.ssbxSituation && SITUATION_INERT.includes(this.ability)) return true;
			if (this.getAbility().flags['notransform'] && this.transformed) return true;
			if (this.getAbility().flags['cantsuppress']) return false;
			if (this.volatiles['gastroacid']) return true;
			if (this.hasItem('Ability Shield') || GAS_ABILITIES.includes(this.ability)) return false;
			for (const pokemon of this.battle.getAllActive()) {
				// can't use hasAbility because it would lead to infinite recursion
				if (GAS_ABILITIES.includes(pokemon.ability) && !pokemon.volatiles['gastroacid'] &&
					!pokemon.transformed && !pokemon.abilityState.ending && !this.volatiles['commanding']) {
					return true;
				}
			}
			return false;
		},
		// Made In Heaven (RalseiDarkPrince) y Bañense Sucios (LOLO) incluyen Levitate.
		isGrounded(negateImmunity = false) {
			if (roomWorks(this.battle, 'gravity')) return true;
			// La lluvia pesada de November Rain (Ngolatria) tampoco deja flotar a nadie.
			if (this.battle.field.isWeather('primordialsea')) return true;
			if ('ingrain' in this.volatiles && this.battle.gen >= 4) return true;
			if ('smackdown' in this.volatiles) return true;
			const item = (this.ignoringItem() ? '' : this.item);
			const bag = (id: string) => bagHas(this, id) && !this.ignoringItem();
			if (item === 'ironball' || bag('ironball')) return true;
			// If a Fire/Flying type uses Burn Up and Roost, it becomes ???/Flying-type, but it's still grounded.
			if (!negateImmunity && this.hasType('Flying') && !(this.hasType('???') && 'roost' in this.volatiles)) return false;
			if (this.hasAbility(['levitate', 'madeinheaven', 'baensesucios']) && !this.battle.suppressingAbility(this)) return null;
			if ('magnetrise' in this.volatiles) return false;
			if ('telekinesis' in this.volatiles) return false;
			return item !== 'airballoon' && !bag('airballoon');
		},
	},
};
