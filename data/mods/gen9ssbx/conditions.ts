import type { ModdedConditionData } from "../../../sim/dex-conditions";
import { ssbxSetOf } from "./rulesets";
import { lavosAwake } from "./abilities";
import { situationFactor } from "./helpers";

/**
 * Patita Mañosa: la habilidad del dueño original del ataque prestado, si es de las que cambian el tipo del
 * ataque (tienen onModifyType: Dragonize, Pixilate, Refrigerate, Arctic Resilience...). Si el usuario es el
 * propio dueño, su habilidad ya actúa sola.
 */
function ssbxOwnerTypeAbility(battle: Battle, move: ActiveMove, user: Pokemon): AnyObject | null {
	const owner = (move as any).ssbxOwner as Pokemon | undefined;
	if (!owner || owner === user) return null;
	const ability: AnyObject = battle.dex.abilities.get(owner.baseAbility);
	return typeof ability.onModifyType === 'function' ? ability : null;
}

/** Campo de Vientos: los que cuentan como Volador, también el turno en que usan Roost (que les quita ese tipo). */
function ssbxWindFlyer(pokemon: Pokemon) {
	return pokemon.hasType('Flying') || (!!pokemon.volatiles['roost'] && pokemon.types.includes('Flying'));
}

/** Soul Terrain: trampas (hacen daño al entrar, no son daño residual de un ataque): su daño no se invierte. */
const DARK_FORCE_HAZARDS = ['stealthrock', 'spikes', 'toxicspikes', 'stickyweb', 'gmaxsteelsurge', 'burningrocks', 'electricrocks'];
/**
 * Soul Terrain: el daño que pasa a curar. El retroceso de los ataques (también el de Steel Beam, Mind Blown, el de
 * fallar High Jump Kick...) y el daño residual que dejan los ataques (Salt Cure, Fire Spin y demás atrapes, Leech
 * Seed, Curse, Nightmare, Fire Pledge, G-Max Vine Lash...). Los estados (veneno, quemadura...), los climas y las
 * trampas siguen haciendo daño.
 */
function darkForceInverts(battle: Battle, target: Pokemon, source: Pokemon | null, effect: Effect) {
	if (effect.effectType === 'Move' || effect.effectType === 'Status' || effect.effectType === 'Weather') return false;
	if (['recoil', 'partiallytrapped', 'ssbxglacialdebt'].includes(effect.id)) return true;
	if (!battle.dex.moves.get(effect.id).exists || DARK_FORCE_HAZARDS.includes(effect.id)) return false;
	if (target === source) return true;
	return !!(target.volatiles[effect.id] || target.side.sideConditions[effect.id]);
}
/** Curaciones de otro Pokémon que no son un regalo: lo que el propio usuario le absorbe a otro. */
const ABSORB_HEALS = ['drain', 'leechseed', 'strengthsap'];
/**
 * Made In Heaven (Arceus, RalseiDarkPrince): su soberbia le impide que otro Pokémon le cure PS (Wish, Healing Wish, Lunar
 * Dance, Heal Pulse, Life Dew, Pollen Puff, Hospitality, Valar Dohaeris...). Es de Arceus, así que da igual que le quiten
 * o anulen la habilidad. Lo que se cura él solo (Leftovers, drenar) sigue igual. Devuelve true si la rechaza.
 */
export function ssbxRefusesHeal(battle: Battle, target: Pokemon, source: Pokemon | null, effect?: Effect | null) {
	if (target.baseAbility !== 'madeinheaven' || !source || source === target) return false;
	if (effect && (ABSORB_HEALS.includes(effect.id) || !['Move', 'Ability'].includes(effect.effectType))) return false;
	if (target.hp && target.hp < target.maxhp) battle.add('-activate', target, 'ability: Made In Heaven', '[ssbxmsg] pride');
	return true;
}
/**
 * Curaciones que no pasan por Battle#heal (Regenerator, Gold Experience, Healing Wish, Lunar Dance): con Soul Terrain
 * hacen daño, la mitad de lo que habrían curado. Devuelve lo curado (0 si no ha curado).
 */
export function ssbxDirectHeal(battle: Battle, pokemon: Pokemon, amount: number) {
	if (!battle.field.isTerrain('soulterrain')) return pokemon.heal(amount);
	const healed = Math.min(battle.trunc(amount), pokemon.maxhp - pokemon.hp);
	if (healed > 0) battle.damage(Math.max(1, Math.floor(healed / 2)), pokemon, pokemon, battle.dex.conditions.get('soulterrain'));
	return 0;
}

/** Triple Ejecutor: 150 de potencia desde ahora y hasta que elija otro movimiento o salga del campo. */
export function executorReady(battle: Battle, pokemon: Pokemon) {
	if (!pokemon.hp) return;
	pokemon.addVolatile('ssbxejecutor');
	const state = pokemon.volatiles['ssbxejecutor'];
	if (!state || state.ready) return;
	state.ready = true;
	battle.add('-activate', pokemon, 'move: Tr.iple Ejecutor', '[ssbxmsg] ejecutor', '[ssbxready]');
}

export const Conditions: { [id: IDEntry]: ModdedConditionData & { inherit?: true } } = {
	// Hemorragia (Cuervopunzada, +juano): estado como quemadura o parálisis (uno a la vez). Por debajo del 50% de PS,
	// los ataques que recibe son crítico la mitad de las veces y, si el ataque o el atacante suben el ratio de
	// crítico (Focus Energy, Scope Lens, Night Slash, Super Luck...), siempre. Se cura como cualquier otro estado
	// (Lum Berry, Heal Bell, Natural Cure, Rest...).
	hem: {
		name: 'hem',
		effectType: 'Status',
		onStart(target, source, sourceEffect) {
			if (sourceEffect?.effectType === 'Ability') {
				this.add('-status', target, 'hem', '[from] ability: ' + sourceEffect.name, `[of] ${source}`);
			} else {
				this.add('-status', target, 'hem');
			}
		},
		// Después de todo lo demás (Focus Energy, Super Luck...), para saber si el ratio ya estaba subido.
		onSourceModifyCritRatioPriority: -100,
		onSourceModifyCritRatio(critRatio, attacker, defender) {
			if (critRatio <= 0 || defender.hp * 2 >= defender.maxhp) return;
			// Índices de la tabla de críticos de gen 9: 3 = 1/2, 4 = siempre.
			return critRatio > 1 ? 4 : 3;
		},
	} as ModdedConditionData, // (los tipos no conocen onSourceModifyCritRatioPriority, pero el simulador sí lo usa)
	// Maldito (Moonstare, TrollYui): estado como quemadura o veneno (uno a la vez). Quita un 10% de los PS máximos al
	// final de cada turno. Se cura como cualquier otro estado (Lum Berry, Heal Bell, Natural Cure, Rest...).
	mal: {
		name: 'mal',
		effectType: 'Status',
		onStart(target, source, sourceEffect) {
			if (sourceEffect?.effectType === 'Ability') {
				this.add('-status', target, 'mal', '[from] ability: ' + sourceEffect.name, `[of] ${source}`);
			} else {
				this.add('-status', target, 'mal');
			}
		},
		onResidualOrder: 9,
		onResidual(pokemon) {
			this.damage(pokemon.baseMaxhp / 10);
		},
	},
	// Lluvia pesada de November Rain: dura 5 turnos (8 con Damp Rock), funciona como la lluvia
	// normal (Agua x1.5, Fuego x0.5, y todo lo que mira la lluvia: Thunder, Hurricane, Weather Ball,
	// Swift Swim...), duplica el peso de todos los Pokémon y hace que ninguno flote (esto último, en
	// isGrounded de scripts.ts). No es un clima primigenio: cualquier otro la puede sustituir.
	primordialsea: {
		inherit: true,
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('damprock')) return 8;
			return 5;
		},
		// A diferencia de la lluvia pesada normal, los ataques de Fuego no fallan.
		onTryMove() {},
		onWeatherModifyDamage(damage, attacker, defender, move) {
			if (defender.effectiveWeather() !== 'primordialsea') return;
			if (move.type === 'Water') return this.chainModify(1.5);
			if (move.type === 'Fire') return this.chainModify(0.5);
		},
		onModifyWeightPriority: 1,
		onModifyWeight(weighthg) {
			return weighthg * 2;
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'PrimordialSea', '[upkeep]');
			this.eachEvent('Weather');
		},
	},
	// Patita Mañosa: el ataque prestado se usa como si lo usara su dueño original: su Ataque / At. Esp., su STAB y
	// las habilidades que cambian el tipo del ataque (Dragonize, Pixilate, Arctic Resilience...) con su potenciador.
	ssbxborrowedstat: {
		name: "SSBX Borrowed Stat",
		duration: 1,
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			const ability = ssbxOwnerTypeAbility(this, move, pokemon);
			if (ability) (ability.onModifyType as any).call(this, move, pokemon);
		},
		onBasePowerPriority: 23,
		onBasePower(basePower, attacker, defender, move) {
			const ability = ssbxOwnerTypeAbility(this, move, attacker);
			// Las -ate marcan move.typeChangerBoosted con el efecto actual (esta condición) y potencian si coincide.
			if (ability && typeof ability.onBasePower === 'function') {
				return (ability.onBasePower as any).call(this, basePower, attacker, defender, move);
			}
		},
		onModifyAtkPriority: 100,
		onModifyAtk(atk, attacker, defender, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === attacker) return;
			return Math.floor(atk * owner.storedStats.atk / attacker.storedStats.atk);
		},
		onModifySpAPriority: 100,
		onModifySpA(spa, attacker, defender, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === attacker) return;
			return Math.floor(spa * owner.storedStats.spa / attacker.storedStats.spa);
		},
		// El STAB es el del dueño original: lo hay si el movimiento es de uno de sus tipos
		// (con sus cambios de tipo SSB X), aunque el usuario no lo tenga, y al revés.
		onModifySTAB(stab, source, target, move) {
			const owner = (move as any).ssbxOwner as Pokemon | undefined;
			if (!owner || owner === source || Array.isArray(stab)) return;
			const types = owner.previouslySwitchedIn ? owner.getTypes() :
				(ssbxSetOf(owner)?.types || owner.species.types);
			if (!types.includes(move.type)) return 1;
			return owner.baseAbility === 'adaptability' ? 2 : 1.5;
		},
	},
	// Campo Eclipse (Eclipse Surge, de Lits): como un campo normal, afecta a los Pokémon en el suelo.
	eclipseterrain: {
		name: "Eclipse Terrain",
		effectType: 'Terrain',
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('terrainextender')) return 8;
			return 5;
		},
		// Ataques de un Pokémon en el suelo: Siniestro +25%, Hada y Fuego -25%.
		onBasePowerPriority: 6,
		onBasePower(basePower, attacker, defender, move) {
			if (!attacker.isGrounded() || attacker.isSemiInvulnerable()) return;
			if (move.type === 'Dark') return this.chainModify([5120, 4096]);
			if (move.type === 'Fairy' || move.type === 'Fire') return this.chainModify(0.75);
		},
		onResidualOrder: 5,
		onResidualSubOrder: 2,
		onResidual(pokemon) {
			if (pokemon.hasType('Dark') && pokemon.isGrounded() && !pokemon.isSemiInvulnerable()) {
				this.heal(pokemon.baseMaxhp / 16, pokemon, pokemon);
			}
		},
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-fieldstart', 'Eclipse Terrain', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-fieldstart', 'Eclipse Terrain');
			}
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 7,
		onFieldEnd() {
			this.add('-fieldend', 'Eclipse Terrain');
		},
	},
	// Campo de Vientos (Downburst Surge, de Abraham): un campo que afecta a todos, también a los que no tocan el suelo
	// (nunca mira isGrounded; con Roost, un Volador sigue contando como Volador).
	// Volador: Def y DefEsp x1.2. Los ataques Volador no fallan. Los que no son Volador pierden 1/12 cada turno.
	downburstterrain: {
		name: "Downburst Terrain",
		effectType: 'Terrain',
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('terrainextender')) return 8;
			return 5;
		},
		onModifyDefPriority: 6,
		onModifyDef(def, pokemon) {
			if (ssbxWindFlyer(pokemon)) return this.chainModify(1.2);
		},
		onModifySpDPriority: 6,
		onModifySpD(spd, pokemon) {
			if (ssbxWindFlyer(pokemon)) return this.chainModify(1.2);
		},
		onModifyMovePriority: -2,
		onModifyMove(move) {
			if (move.type === 'Flying' && move.category !== 'Status') move.accuracy = true;
		},
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-fieldstart', 'Downburst Terrain', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-fieldstart', 'Downburst Terrain');
			}
		},
		onResidualOrder: 5,
		onResidualSubOrder: 3,
		onResidual(pokemon) {
			if (!pokemon.hp || ssbxWindFlyer(pokemon)) return;
			this.damage(pokemon.baseMaxhp / 12, pokemon, null, this.effect);
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 7,
		onFieldEnd() {
			this.add('-fieldend', 'Downburst Terrain');
		},
	},
	// Ice Age (habilidad de +daniel UX mur): granizo fuerte que dura mientras el Pokémon siga en el campo.
	iceage: {
		name: "Ice Age",
		effectType: 'Weather',
		duration: 0,
		// No se pueden usar movimientos de tipo Fuego (ni de estado).
		onTryMovePriority: 1,
		onTryMove(attacker, defender, move) {
			if (move.type === 'Fire') {
				this.add('-fail', attacker, move, '[from] Ice Age');
				this.attrLastMove('[still]');
				return null;
			}
		},
		// Los ataques de tipo Agua pasan a ser de tipo Hielo (sin cambio de potencia).
		onModifyTypePriority: -2,
		onModifyType(move) {
			if (move.type === 'Water' && move.category !== 'Status') move.type = 'Ice';
		},
		// Los de tipo Hielo: x1.5 de Defensa (como con nieve).
		onModifyDefPriority: 10,
		onModifyDef(def, pokemon) {
			if (pokemon.hasType('Ice')) return this.modify(def, 1.5);
		},
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-weather', 'Ice Age', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-weather', 'Ice Age');
			}
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'Ice Age', '[upkeep]');
		},
		onFieldEnd() {
			this.add('-weather', 'none');
		},
	},
	// Humedad extrema (Vaporizacion, de Rayitto): 5 turnos.
	extremehumidity: {
		name: "Extreme Humidity",
		effectType: 'Weather',
		duration: 5,
		// Fuego y Agua x1.3.
		onWeatherModifyDamage(damage, attacker, defender, move) {
			if (move.type === 'Fire' || move.type === 'Water') return this.chainModify(1.3);
		},
		// Hydro Steam x1.2 extra y Solar Beam un 40% menos.
		onBasePower(basePower, attacker, defender, move) {
			if (move.id === 'hydrosteam') return this.chainModify(1.2);
			if (move.id === 'solarbeam') return this.chainModify(0.6);
		},
		// Todos pesan x1.2.
		onModifyWeight(weighthg) {
			return this.trunc(weighthg * 1.2);
		},
		onModifyMove(move) {
			if (move.id === 'thunder' || move.id === 'hurricane') move.accuracy = 90;
			if (move.id === 'lifedew') move.heal = [1, 3];
		},
		// La probabilidad de quemar y congelar se reduce a la mitad: la de los ataques y la de las habilidades (Flame Body...)
		// y la de Papa Caliente. Lo que quema siempre (Will-O-Wisp, Flame Orb, Synchronize) no es una probabilidad.
		onSetStatus(status, target, source, effect) {
			if (status.id !== 'brn' && status.id !== 'frz') return;
			const isChance = effect && (
				(effect.effectType === 'Move' && (effect as Move).category !== 'Status') ||
				(effect.effectType === 'Ability' && effect.id !== 'synchronize') || effect.id === 'papacaliente'
			);
			if (isChance && this.randomChance(1, 2)) return null;
		},
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-weather', 'Extreme Humidity', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-weather', 'Extreme Humidity');
			}
		},
		onFieldResidualOrder: 1,
		onFieldResidual() {
			this.add('-weather', 'Extreme Humidity', '[upkeep]');
			this.eachEvent('Weather');
		},
		onFieldEnd() {
			this.add('-weather', 'none');
		},
	},
	// Soul Linker (~lmena): marca al rival encadenado (solo para enseñar las cadenas). Se va con él o con el de la habilidad.
	ssbxhearttune: {
		// Mayonaka Heart Tune (Wamr): si ha funcionado, no se puede usar al turno siguiente.
		name: 'ssbxhearttune',
		duration: 2,
		onDisableMove(pokemon) {
			pokemon.disableMove('mayonakahearttune');
		},
	},
	ssbxsoullink: {
		name: "SSBX Soul Link",
		noCopy: true,
		onStart(pokemon, source) {
			this.add('-start', pokemon, 'Soul Link', '[from] ability: Soul Linker', `[of] ${source}`);
		},
		onUpdate(pokemon) {
			const source = this.effectState.source as Pokemon;
			if (!source.isActive || !source.hp || !source.hasAbility('soullinker')) pokemon.removeVolatile('ssbxsoullink');
		},
		onEnd(pokemon) {
			this.add('-end', pokemon, 'Soul Link', '[silent]');
		},
	},
	// Rocas Ardientes (burning rock, de Flamita): Stealth Rock de tipo Fuego.
	burningrocks: {
		name: "Burning Rocks",
		onSideStart(side) {
			this.add('-sidestart', side, 'Burning Rocks');
		},
		onSwitchIn(pokemon) {
			if (pokemon.hasItem('heavydutyboots')) return;
			// Como Stealth Rock: cuenta como efecto de estado (no como ataque: Delta Stream, Tera Shell... no actúan).
			const move = this.dex.getActiveMove('burningrock');
			move.category = 'Status';
			const typeMod = this.clampIntRange(pokemon.runEffectiveness(move), -6, 6);
			this.damage(pokemon.maxhp * (2 ** typeMod) / 8);
		},
	},
	// Rocas Eléctricas (Electrodynamics, de Music): Stealth Rock de tipo Eléctrico. A los de tipo Tierra no les afectan.
	electricrocks: {
		name: "Electric Rocks",
		onSideStart(side) {
			this.add('-sidestart', side, 'Electric Rocks');
		},
		onSwitchIn(pokemon) {
			if (pokemon.hasItem('heavydutyboots')) return;
			const move = this.dex.getActiveMove('electrodynamics');
			move.category = 'Status';
			if (!pokemon.runImmunity(move)) return;
			const typeMod = this.clampIntRange(pokemon.runEffectiveness(move), -6, 6);
			this.damage(pokemon.maxhp * (2 ** typeMod) / 8);
		},
	},
	// Soul Terrain (+Kaipro): un campo de 5 turnos (8 con Terrain Extender) que afecta a todos, también a
	// los que no tocan el suelo y al usuario. Las curaciones hacen daño (la mitad de lo que habrían curado) y el retroceso
	// y el daño residual de los ataques curan.
	soulterrain: {
		name: "Soul Terrain",
		effectType: 'Terrain',
		duration: 5,
		durationCallback(source) {
			if (source?.hasItem('terrainextender')) return 8;
			return 5;
		},
		onFieldStart(field, source, effect) {
			if (effect?.effectType === 'Ability') {
				this.add('-fieldstart', 'Soul Terrain', '[from] ability: ' + effect.name, `[of] ${source}`);
			} else {
				this.add('-fieldstart', 'Soul Terrain');
			}
		},
		// Después de lo que impide curarse (Heal Block...).
		onTryHealPriority: -100,
		onTryHeal(damage, target, source, effect) {
			if (!damage || effect?.id === 'soulterrain' || !target?.hp || !target.isActive) return damage;
			// Lo que habría curado de verdad (a tope de PS no cura nada, así que tampoco hace daño).
			const healed = Math.min(damage, target.maxhp - target.hp);
			if (healed > 0) this.damage(Math.max(1, Math.floor(healed / 2)), target, source, this.effect);
			return 0;
		},
		onDamagePriority: -100,
		onDamage(damage, target, source, effect) {
			if (!effect || !darkForceInverts(this, target, source, effect)) return;
			this.heal(damage, target, source, this.effect);
			return false;
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 7,
		onFieldEnd() {
			this.add('-fieldend', 'Soul Terrain');
		},
	},
	// Vacío Púrpura (Imaginary Technique: Purple, de Roren): el turno en que se usa y los 3 siguientes no se puede poner
	// nada en el campo (ver field y side en scripts.ts).
	purplevoid: {
		name: "Purple Void",
		duration: 4,
		onFieldStart(field, source) {
			this.add('-fieldstart', 'Purple Void', `[of] ${source}`);
		},
		onFieldResidualOrder: 27,
		onFieldResidualSubOrder: 9,
		onFieldEnd() {
			this.add('-fieldend', 'Purple Void');
		},
	},
	// Flood (Rafaxsg): los ataques Eléctricos hacen x1.5; los de tipo Tierra dejan de ser inmunes y los resisten (sin el x1.5).
	ssbxwet: {
		name: "SSBX Wet",
		// (El turno en que se pone y los 3 siguientes, como Purple Void.)
		duration: 4,
		noCopy: true,
		onStart(pokemon) {
			this.add('-start', pokemon, 'SSBX Wet', '[silent]');
			this.add('-activate', pokemon, 'move: Flood', '[ssbxmsg] wet');
		},
		onRestart() {
			this.effectState.duration = 4;
		},
		onNegateImmunity(pokemon, type) {
			if (type === 'Electric' && pokemon.hasType('Ground')) return false;
		},
		onEffectiveness(typeMod, target, type, move) {
			if (move.type === 'Electric' && type === 'Ground') return -1;
		},
		onSourceModifyDamage(damage, source, target, move) {
			if (move.type === 'Electric' && !target.hasType('Ground')) return this.chainModify(1.5);
		},
		onResidualOrder: 20,
		onEnd(pokemon) {
			this.add('-end', pokemon, 'SSBX Wet', '[silent]');
			this.add('-activate', pokemon, 'move: Flood', '[ssbxmsg] wetend');
		},
	},
	// Mr. Self Destruct (Miojo): como Pursuit con cualquier ataque de tipo Normal (en la habilidad, la mitad de daño).
	ssbxselfdestruct: {
		name: "SSBX Self Destruct",
		duration: 1,
		noCopy: true,
		onFoeBeforeSwitchOut(pokemon) {
			const source: Pokemon = this.effectState.target;
			if (!source.hp || !pokemon.hp || !source.hasAbility('mrselfdestruct') || !source.isAdjacent(pokemon)) return;
			const action = this.queue.willMove(source);
			if (!action) return;
			const encored = source.volatiles['encore']?.move;
			if (encored && encored !== action.move.id) return;
			const move = this.dex.getActiveMove(action.move.id);
			if (move.category === 'Status') return;
			this.singleEvent('ModifyType', move, null, source, pokemon, move, move);
			this.runEvent('ModifyType', source, pokemon, move, move);
			if (move.type !== 'Normal' || !this.queue.cancelMove(source)) return;
			pokemon.pursuitActivated = true;
			this.add('-activate', source, 'ability: Mr. Self Destruct', '[ssbxmsg] selfdestruct', `[of] ${pokemon}`);
			pokemon.removeVolatile('destinybond');
			this.effectState.chasing = true;
			this.actions.runMove(action.move.id, source, source.getLocOf(pokemon), { zMove: action.zmove });
			this.effectState.chasing = false;
		},
	},
	// Color Match (AdrielDX): lo que gana al usar un ataque de su tipo, hasta el final del turno.
	ssbxcolormatch: {
		name: "SSBX Color Match",
		duration: 1,
		noCopy: true,
		onStart(pokemon) {
			this.add('-start', pokemon, 'SSBX Color Match', '[silent]');
		},
		// Como Clear Body...
		onTryBoost(boost, target, source, effect) {
			if (source && target === source) return;
			if ((effect as ActiveMove)?.ignoreAbility && this.suppressingAbility(target)) return;
			let showMsg = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! >= 0) continue;
				delete boost[i];
				showMsg = true;
			}
			if (showMsg && !(effect as ActiveMove).secondaries && effect.id !== 'octolock') {
				this.add('-fail', target, 'unboost', '[from] ability: Color Match', `[of] ${target}`);
			}
		},
		// ...y como Comatose.
		onSetStatus(status, target, source, effect) {
			if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Color Match');
			return false;
		},
		onTryAddVolatile(status, target) {
			if (status.id !== 'yawn') return;
			this.add('-immune', target, '[from] ability: Color Match');
			return null;
		},
		onEnd(pokemon) {
			this.add('-end', pokemon, 'SSBX Color Match', '[silent]');
		},
	},
	// Volcanic Power (Volcan): el Agua es poco eficaz (x0.5 en total) mientras siga en el campo.
	ssbxvolcanic: {
		name: "SSBX Volcanic",
		noCopy: true,
		onStart(pokemon) {
			this.add('-start', pokemon, 'SSBX Volcanic', '[silent]');
		},
		onEffectiveness(typeMod, target, type, move) {
			if (!target || move?.type !== 'Water') return;
			// Se cuenta la eficacia de todos sus tipos en el primero (los demás, 0), y como mucho es x0.5.
			const types = target.getTypes();
			if (type !== types[0]) return 0;
			let total = 0;
			for (const t of types) {
				total += this.singleEvent('Effectiveness', move, null, target, t, move, this.dex.getEffectiveness(move, t));
			}
			return Math.min(total, -1);
		},
	},
	// Valar Dohaeris (PandaG): lo que deja al debilitarse espera al siguiente que entre en su hueco.
	ssbxvalar: {
		name: "SSBX Valar",
		onSwitchIn(target) {
			if (target.fainted) return;
			const source = this.effectState.source as Pokemon;
			target.side.removeSlotCondition(target, 'ssbxvalar');
			this.add('-activate', target, 'move: Valar Dohaeris', '[ssbxmsg] valar', `[of] ${source}`);
			const healed = !ssbxRefusesHeal(this, target, source) && ssbxDirectHeal(this, target, target.maxhp / 4);
			if (healed) this.add('-heal', target, target.getHealth, '[silent]');
			target.cureStatus();
			this.boost({ [target.getBestStat(true, true)]: 1 }, target, target, this.effect);
		},
	},
	// Liberation Beat (#TheJesucristoOsAm): si el usuario se va con el movimiento, cura el estado de quien entra.
	ssbxlatido: {
		name: "SSBX Latido",
		duration: 1,
		noCopy: true,
		// (Al pedir el cambio: después ya no se sabe con qué movimiento se va.)
		onBeforeSwitchOut(pokemon) {
			if (pokemon.switchFlag === 'liberationbeat') pokemon.side.addSlotCondition(pokemon, 'ssbxlatidocura', pokemon);
		},
	},
	ssbxlatidocura: {
		name: "SSBX Latido Cura",
		// (Antes que las trampas: cura el estado que traía.)
		onSwitchInPriority: 1,
		onSwitchIn(target) {
			target.side.removeSlotCondition(target, 'ssbxlatidocura');
			if (target.fainted || !target.status) return;
			this.add('-activate', target, 'move: Liberation Beat', '[ssbxmsg] latido');
			target.cureStatus();
		},
	},
	// Transfixión (AuruINK): el daño que sobró al debilitar a un Pokémon espera al siguiente que entre en ese lado.
	ssbxtransfix: {
		name: "SSBX Transfix",
		onSwitchIn(pokemon) {
			const { damage, source } = this.effectState;
			pokemon.side.removeSideCondition('ssbxtransfix');
			if (!damage) return;
			this.add('-activate', pokemon, 'move: Transfixión', '[ssbxmsg] transfixhit');
			this.damage(damage, pokemon, source, this.dex.getActiveMove('transfixin'));
		},
	},
	// Moon On Glacial River (Vistar): los turnos seguidos usándolo. Con otro movimiento, el coste vuelve a 1/3.
	ssbxglacial: {
		name: "SSBX Glacial",
		noCopy: true,
		duration: 2,
		onRestart() {
			this.effectState.duration = 2;
		},
		onTryMove(pokemon, target, move) {
			// (Los que llaman a otro, como Patita Mañosa, no cuentan: cuenta el que sale.)
			if (move.id === 'moononglacialriver' || move.callsMove) return;
			pokemon.removeVolatile('ssbxglacial');
			const debt = pokemon.side.sideConditions['ssbxglacialdebt'];
			if (!debt || debt.source !== pokemon || debt.layers < 2) return;
			debt.layers = 1;
			this.add('-activate', pokemon, 'move: Moon On Glacial River', '[silent]', '[ssbxdebt] 1');
		},
	},
	// Lo que pierde el siguiente que entre en ese equipo. Si no le hace daño (Magic Guard), espera al siguiente.
	ssbxglacialdebt: {
		name: "SSBX Glacial Debt",
		onSwitchIn(pokemon) {
			if (!pokemon.hp || pokemon.fainted) return;
			const { layers, source } = this.effectState;
			const hp = pokemon.hp;
			this.damage(pokemon.maxhp * layers / 3, pokemon, source, this.effect);
			// (Con Soul Terrain cura en vez de dañar: cuenta como pagado.)
			if (pokemon.hp === hp && !this.field.isTerrain('soulterrain')) {
				this.add('-activate', pokemon, 'move: Moon On Glacial River', '[ssbxmsg] glacialguard');
				return;
			}
			pokemon.side.removeSideCondition('ssbxglacialdebt');
			this.add('-activate', pokemon, 'move: Moon On Glacial River', '[silent]', '[ssbxdebt] 0');
		},
	},
	// Lavos Shell (Scizor Boladao): 15 turnos desde la primera vez que entra Landorus-Therian, esté o no en el campo.
	ssbxlavos: {
		name: "SSBX Lavos",
		duration: 15,
		onSideStart(side) {
			this.add('-sidestart', side, 'Lavos Shell', '[silent]');
		},
		onFaint(pokemon) {
			if (pokemon === this.effectState.source) pokemon.side.removeSideCondition('ssbxlavos');
		},
		onSideResidualOrder: 28,
		onSideEnd(side) {
			this.add('-sideend', side, 'Lavos Shell', '[silent]');
			lavosAwake(this, this.effectState.source!);
		},
	},
	// Drive Check (Flowey) - Stand Trigger: el movimiento del turno siguiente tiene prioridad +3.
	ssbxstandtrigger: {
		name: "SSBX Stand Trigger",
		noCopy: true,
		duration: 2,
		onRestart() {
			this.effectState.duration = 2;
		},
		onModifyPriority(priority) {
			return priority + 3;
		},
	},
	// The Situation (Cloud): lo que ha ganado Haxorus y lo que han perdido los que tenía al lado (dobles). Dura todo el
	// combate: se vuelve a poner al entrar (rulesets.ts) y no depende de la habilidad que tenga.
	ssbxsituation: {
		name: "SSBX Situation",
		noCopy: true,
		onStart(pokemon) {
			this.add('-start', pokemon, 'SSBX Situation', '[silent]', `[ssbxfactor] ${situationFactor(pokemon)}`,
				`[ssbxsouls] ${pokemon.m.ssbxSouls || 0}`);
		},
		onRestart(pokemon) {
			this.add('-start', pokemon, 'SSBX Situation', '[silent]', `[ssbxfactor] ${situationFactor(pokemon)}`,
				`[ssbxsouls] ${pokemon.m.ssbxSouls || 0}`);
		},
		onModifyAtkPriority: 5,
		onModifyAtk(atk, pokemon) {
			return this.chainModify(situationFactor(pokemon));
		},
		onModifySpAPriority: 5,
		onModifySpA(spa, pokemon) {
			return this.chainModify(situationFactor(pokemon));
		},
	},
	// Triple Ejecutor (R.para ti): mientras está en el campo mira lo que se cura cada rival en el turno. `ready` = +50 de
	// potencia; lo pierde al elegir otro movimiento.
	ssbxejecutor: {
		name: "SSBX Ejecutor",
		noCopy: true,
		onBeforeTurn(pokemon) {
			this.effectState.healed = {};
			const action = this.queue.willMove(pokemon);
			if (!this.effectState.ready || !action || action.move.id === 'tripleejecutor') return;
			this.effectState.ready = false;
			this.add('-activate', pokemon, 'move: Tr.iple Ejecutor', '[silent]', '[ssbxreset]');
		},
		onFoeHeal(this: Battle, amount: number, target: Pokemon) {
			if (!amount) return;
			const healed: { [id: string]: number } = (this.effectState.healed ||= {});
			const id = target.fullname;
			healed[id] = (healed[id] || 0) + amount;
			if (healed[id] >= Math.floor(target.maxhp / 4)) executorReady(this, this.effectState.target);
		},
	} as ModdedConditionData,
	// Nah I'd Win (Loriu): ese turno aguanta cualquier ataque con 1 PS.
	ssbxnahidwin: {
		name: "SSBX Nah I'd Win",
		noCopy: true,
		duration: 1,
		onStart(pokemon) {
			this.add('-singleturn', pokemon, "move: Nah I'd Win");
		},
		onDamagePriority: -10,
		onDamage(damage, target, source, effect) {
			if (effect?.effectType !== 'Move' || damage < target.hp) return;
			this.add('-activate', target, "move: Nah I'd Win", '[ssbxmsg] nahendure');
			return target.hp - 1;
		},
	},
	// (Si ya aguantó el turno anterior, esta vez no.)
	ssbxnahused: {
		name: "SSBX Nah Used",
		noCopy: true,
		duration: 2,
	},
	// Raider (Animero): cuántas veces ha actuado ya sobre este Pokémon (máximo 2). Se pierde al cambiar.
	ssbxraider: {
		name: "SSBX Raider",
		noCopy: true,
	},
	// Wonder of U: su Future Sight sale en el combate como Calamity (Future Sight), con su propia animación.
	futuremove: {
		inherit: true,
		onEnd(target) {
			const data = this.effectState;
			const move = this.dex.moves.get(data.move);
			const name = data.calamity ? 'Calamity (Future Sight)' : move.name;
			if (target.fainted || target === data.source) {
				this.hint(`${name} did not hit because the target is ${(target.fainted ? 'fainted' : 'the user')}.`);
				return;
			}
			if (data.calamity) {
				this.add('-end', target, 'move: ' + move.name, '[ssbxcalamity]');
			} else {
				this.add('-end', target, 'move: ' + move.name);
			}
			if (data.source.hasAbility('infiltrator')) data.moveData.infiltrates = true;
			if (data.source.hasAbility('normalize')) data.moveData.type = 'Normal';
			const hitMove = new this.dex.Move(data.moveData) as ActiveMove;
			this.actions.trySpreadMoveHit([target], data.source, hitMove, true);
			if (data.source.isActive && data.source.hasItem('lifeorb')) {
				this.singleEvent('AfterMoveSecondarySelf', data.source.getItem(), data.source.itemState, data.source, target, data.source.getItem());
			}
			this.activeMove = null;
			this.checkWin();
		},
	},
	// Confusión: con Lucy in the sky with diamonds no se golpea ni se le pasa (el +15% está en la habilidad).
	confusion: {
		inherit: true,
		onBeforeMove(pokemon) {
			if (pokemon.hasAbility('lucyintheskywithdiamonds')) {
				this.add('-activate', pokemon, 'confusion');
				return;
			}
			pokemon.volatiles['confusion'].time--;
			if (!pokemon.volatiles['confusion'].time) {
				pokemon.removeVolatile('confusion');
				return;
			}
			this.add('-activate', pokemon, 'confusion');
			if (!this.randomChance(33, 100)) {
				return;
			}
			this.activeTarget = pokemon;
			const damage = this.actions.getConfusionDamage(pokemon, 40);
			if (typeof damage !== 'number') throw new Error("Confusion damage not dealt");
			const activeMove = { id: this.toID('confused'), effectType: 'Move', type: '???' };
			this.damage(damage, pokemon, pokemon, activeMove as ActiveMove);
			return false;
		},
	},
};
