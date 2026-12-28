// Habilidades custom de SSB X. Una por set, con el nombre del dueño encima.
import { Abilities as BaseAbilities } from '../../abilities';
import { ssbxDirectHeal } from './conditions';
import { ceterisBlocks } from './helpers';
const GAMBLER_MOVES = [
	'quiverdance', 'shellsmash', 'nastyplot', 'disable', 'taunt', 'courtchange', 'lightthatburnsthesky', 'partingshot',
	'growl', 'harden', 'metronome', 'lunardance', 'attract', 'forestscurse', 'holdhands', 'grudge', 'healingwish',
];
/** Trampas que hacen daño al entrar (Glitch cura en vez de dañar). */
const DAMAGE_HAZARDS = ['stealthrock', 'spikes', 'gmaxsteelsurge', 'burningrocks', 'electricrocks'];
/** Si el daño es el de una trampa al entrar (no el golpe del ataque que la pone: G-Max Steelsurge se llama igual). */
const isHazardDamage = (effect?: Effect | null) =>
	!!effect && effect.effectType !== 'Move' && DAMAGE_HAZARDS.includes(effect.id);
/** Tipos a los que Escama Elemental da STAB. */
const ELEMENTAL_TYPES = ['Electric', 'Fire', 'Water'];
/** Climas primigenios: solo los puede quitar otro primigenio. */
const PRIMAL_WEATHERS = ['desolateland', 'primordialsea', 'deltastream', 'iceage'];
/**
 * Si un clima primigenio puesto (`id`) impide que `source` ponga otro. November Rain usa por dentro "primordialsea",
 * pero no es primigenio: ni los sustituye ni bloquea a los demás.
 */
function primalBlocks(battle: Battle, id: string, source: Pokemon, weather: Condition) {
	if (battle.field.getWeather().id !== id) return false;
	return !PRIMAL_WEATHERS.includes(weather.id) || (weather.id === 'primordialsea' && source.hasAbility('novemberrain'));
}

/**
 * Espada de Yato (ZeusCTM!): sus ataques físicos se saltan también las habilidades defensivas que Mold Breaker no ignora
 * (Prism Armor, Shadow Shield y Antiheroe). Ability Shield las protege, como de Mold Breaker.
 */
const yatoIgnores = (target: Pokemon, move: ActiveMove) => !!(move as any).ssbxYato && !target.hasItem('abilityshield');

/** Worryggius (Lalo): avisa de que Gengar desaparece o vuelve a verse (el cliente lo pinta). */
function worryggius(battle: Battle, pokemon: Pokemon, hidden: boolean) {
	battle.add('-activate', pokemon, 'ability: Worryggius', `[ssbxmsg] ${hidden ? 'worryhide' : 'worryshow'}`);
}

/** Para habilidades que actúan al final del turno sobre un rival al azar. */
function randomFoe(pokemon: Pokemon, filter?: (foe: Pokemon) => boolean) {
	const foes = pokemon.foes().filter(foe => foe.hp && (!filter || filter(foe)));
	return foes.length ? pokemon.battle.sample(foes) : null;
}
// Las habilidades que usan un movimiento no añaden su propio "-activate": la línea del movimiento ya lleva
// "[from] ability: ..." y el cliente enseñaría el aviso dos veces.

/**
 * Antiheroe (Caspell): Tyranitar megaevoluciona sin megapiedra (se queda con su objeto) y sigue con Antiheroe en
 * vez de Sand Stream. El "-mega" va sin objeto, y el cliente dice que reacciona a la Key Stone del entrenador.
 */
function antiheroeMega(battle: Battle, pokemon: Pokemon) {
	pokemon.m.ssbxAntiheroeMega = true;
	if (pokemon.transformed || pokemon.species.isMega || pokemon.baseSpecies.baseSpecies !== 'Tyranitar') return;
	const species = battle.dex.deepClone(battle.dex.species.get('Tyranitar-Mega')) as Species;
	(species as any).abilities = { 0: pokemon.getAbility().name };
	(species as any).requiredItem = '';
	pokemon.formeChange(species, battle.dex.items.get('tyranitarite'), true);
}
/** Astral Conversion (TrollYui): climas que convierten a Cosmoem en Solgaleo y en Lunala. */
const ASTRAL_SUN = ['sunnyday', 'desolateland', 'sandstorm', 'extremehumidity'];
const ASTRAL_MOON = ['raindance', 'primordialsea', 'hail', 'snowscape', 'snow', 'iceage', 'deltastream'];
function astralForme(battle: Battle, pokemon: Pokemon) {
	const weather = battle.field.effectiveWeather();
	if (ASTRAL_SUN.includes(weather)) return 'Solgaleo';
	if (ASTRAL_MOON.includes(weather)) return 'Lunala';
	return null;
}
/** Para siempre, conservando la habilidad. Los PS máximos pasan a los de la nueva forma (el daño se queda). */
function astralConvert(battle: Battle, pokemon: Pokemon, forme: string) {
	pokemon.m.ssbxAstralDone = true;
	battle.add('-activate', pokemon, 'ability: Astral Conversion', `[ssbxmsg] astral${forme.toLowerCase()}`);
	const species = battle.dex.deepClone(battle.dex.species.get(forme)) as Species;
	(species as any).abilities = { 0: pokemon.getAbility().name };
	pokemon.formeChange(species, battle.dex.abilities.get('astralconversion'), true);
}
/** En Busca de la Perfeccion (Moreno): ataques con los que absorbe células y las formas por las que pasa. */
const CELL_MOVES = ['gigadrain', 'paraboliccharge'];
const CELL_FORMES = ['Solosis', 'Duosion', 'Reuniclus'];
/** 0 = Solosis, 1 = Duosion, 2 = Reuniclus; -1 si no es ninguno (no hace nada). */
const cellStage = (pokemon: Pokemon) => (pokemon.transformed ? -1 : CELL_FORMES.indexOf(pokemon.species.baseSpecies));
/** Quita la carga de los movimientos de dos turnos (como Power Herb, sin gastar objeto). */
function skipCharge(battle: Battle, pokemon: Pokemon, target: Pokemon, move: ActiveMove, ability: string) {
	battle.add('-activate', pokemon, `ability: ${ability}`, '[ssbxmsg] charge');
	battle.attrLastMove('[still]');
	battle.addMove('-anim', pokemon, move.name, target);
	return false;
}
/** Raider: anula (Disable) un ataque al azar del rival que tenga PP. */
function raiderDisable(battle: Battle, target: Pokemon, source: Pokemon) {
	if (target.volatiles['disable']) return false;
	if (!target.moveSlots.length) return false;
	// Los 4 con la misma probabilidad (si sale uno sin PP, no pasa nada).
	const slot = battle.sample(target.moveSlots);
	if (slot.pp <= 0) return false;
	// Disable anula el último movimiento usado: se le hace creer que el último es el elegido al azar.
	const lastMove = target.lastMove;
	target.lastMove = battle.dex.getActiveMove(slot.id);
	const ok = target.addVolatile('disable', source, battle.dex.abilities.get('raider'));
	target.lastMove = lastMove;
	return !!ok;
}
/** Raider: le pone Embargo al rival (no puede usar su objeto durante 5 turnos). */
function raiderEmbargo(battle: Battle, target: Pokemon, source: Pokemon) {
	if (target.volatiles['embargo']) return false;
	return !!target.addVolatile('embargo', source, battle.dex.abilities.get('raider'));
}

/**
 * Soul Linker (~lmena): `victim` (el atacante) pierde los mismos PS que ha quitado con el golpe. Daño directo: ni Magic
 * Guard ni Soul Terrain lo tratan como daño por efecto.
 */
function soulLink(battle: Battle, holder: Pokemon, other: Pokemon, victim: Pokemon, damage: number, move: ActiveMove) {
	if (!damage || move.category === 'Status' || holder === other) return;
	if (!holder.hp || !other.hp || !holder.isActive || !other.isActive) return;
	battle.add('-activate', holder, 'ability: Soul Linker', `[ssbxmsg] ${victim === holder ? 'soulself' : 'soulfoe'}`, `[of] ${other}`);
	battle.directDamage(damage, victim, holder, battle.dex.abilities.get('soullinker'));
}

/** Blood Wall (Rebecca): retroceso de un ataque (también Steel Beam, Mind Blown...) o de Life Orb. */
function isRecoil(effect: Effect, target: Pokemon, source: Pokemon | null) {
	if (['recoil', 'lifeorb'].includes(effect.id)) return true;
	return source === target && ['mindblown', 'steelbeam', 'chloroblast'].includes(effect.id);
}
/** Con un 20% de sus PS máximos acumulado pone el muro, y la cuenta vuelve a cero. */
function bloodWall(this: Battle, pokemon: Pokemon) {
	const need = pokemon.maxhp / 5;
	if (!pokemon.hp || !pokemon.isActive || (pokemon.m.ssbxBlood || 0) < need || pokemon.volatiles['substitute']) return;
	// (A mitad de un ataque espera: el golpe que rompe un muro no hace salir el siguiente antes de acabar.)
	if (this.activeMove && this.activePokemon !== pokemon) return;
	pokemon.m.ssbxBlood = 0;
	this.add('-activate', pokemon, 'ability: Blood Wall', '[ssbxmsg] bloodwall', '[ssbxwall]');
	pokemon.addVolatile('substitute', pokemon, this.dex.abilities.get('bloodwall'));
}
/** Lo que se cura al salir del campo (Regenerator, Gold Experience), con la barra subiendo antes de irse. */
function ssbxExitHeal(battle: Battle, pokemon: Pokemon, amount: number, ability: string) {
	if (!ssbxDirectHeal(battle, pokemon, amount)) return;
	battle.add('-heal', pokemon, pokemon.getHealth, `[from] ability: ${ability}`, '[silent]');
}
/** Lavos Shell (Scizor Boladao): turnos desde que Landorus-Therian entra por primera vez (la cuenta está en conditions.ts). */
export function lavosAwake(battle: Battle, pokemon: Pokemon) {
	if (pokemon.fainted || !pokemon.hp || pokemon.baseSpecies.id !== 'landorustherian') return;
	const species = battle.dex.deepClone(battle.dex.species.get('Landorus')) as Species;
	(species as any).abilities = { 0: 'Lavos Core' };
	const effect = battle.dex.abilities.get('lavosshell');
	if (pokemon.isActive) {
		battle.add('-activate', pokemon, 'ability: Lavos Shell', '[ssbxmsg] lavos');
		pokemon.formeChange(species, effect, true);
		return;
	}
	// En el banquillo: cambia igual, y el cliente sabe quién es cuando vuelva a entrar.
	pokemon.setSpecies(species, effect);
	pokemon.baseSpecies = pokemon.species;
	pokemon.details = pokemon.getUpdatedDetails();
	pokemon.updateMaxHp();
	pokemon.setAbility('lavoscore', null, null, true);
	pokemon.baseAbility = pokemon.ability;
	battle.add('-activate', pokemon, 'ability: Lavos Shell', '[ssbxmsg] lavos', `[ssbxdetails] ${pokemon.details}`);
}
/** Neutralizing Gas y Chiqui Tapia (#faku, que lo lleva incluido): anulan las habilidades de los demás. */
export const GAS_ABILITIES = ['neutralizinggas', 'chiquitapia'];
/** Lo que se acaba en cuanto le anulan la habilidad a su Pokémon (como Desolate Land, o el tipo Agua de Power of the Tide). */
const FIELD_LOCK_ABILITIES = ['desolateland', 'primordialsea', 'deltastream', 'iceage', 'happyday', 'powerofthetide', 'ceterisparibus'];
/** Al entrar con Neutralizing Gas o Chiqui Tapia (como Neutralizing Gas, con sus climas y campos de habilidad). */
function gasSwitchIn(battle: Battle, pokemon: Pokemon) {
	battle.add('-ability', pokemon, pokemon.getAbility().name);
	pokemon.abilityState.ending = false;
	for (const target of battle.getAllActive()) {
		if (target.hasItem('Ability Shield')) {
			battle.add('-block', target, 'item: Ability Shield');
			continue;
		}
		// Can't suppress a Tatsugiri inside of Dondozo already
		if (target.volatiles['commanding']) continue;
		if (target.illusion) {
			battle.singleEvent('End', battle.dex.abilities.get('Illusion'), target.abilityState, target, pokemon, 'neutralizinggas');
		}
		if (target.volatiles['slowstart']) {
			delete target.volatiles['slowstart'];
			battle.add('-end', target, 'Slow Start', '[silent]');
		}
		if (FIELD_LOCK_ABILITIES.includes(target.getAbility().id)) {
			battle.singleEvent('End', target.getAbility(), target.abilityState, target, pokemon, 'neutralizinggas');
		}
	}
}
/** Al salir el último Pokémon con Neutralizing Gas o Chiqui Tapia: las demás habilidades vuelven a empezar. */
function gasEnd(battle: Battle, source: Pokemon) {
	if (source.transformed) return;
	for (const pokemon of battle.getAllActive()) {
		if (pokemon !== source && pokemon.hasAbility(GAS_ABILITIES)) return;
	}
	battle.add('-end', source, `ability: ${source.getAbility().name}`);
	if (source.abilityState.ending) return;
	source.abilityState.ending = true;
	const sortedActive = battle.getAllActive();
	battle.speedSort(sortedActive);
	for (const pokemon of sortedActive) {
		if (pokemon === source) continue;
		if (pokemon.getAbility().flags['cantsuppress']) continue;
		if (pokemon.hasItem('abilityshield')) continue;
		battle.singleEvent('Start', pokemon.getAbility(), pokemon.abilityState, pokemon);
		if (pokemon.ability === "gluttony") pokemon.abilityState.gluttony = false;
	}
}

/** Cambia las stats base de un Pokémon en el campo por las que da ahora la regla SSB X Sets (Snowball, Training Arc). */
export function refreshBaseStats(battle: Battle, pokemon: Pokemon, effect?: Effect | null) {
	const raw = battle.dex.species.get(pokemon.species.id);
	const types = pokemon.types;
	pokemon.species = battle.runEvent('ModifySpecies', pokemon, null, effect || null, raw) || raw;
	pokemon.types = types;
	const stats = battle.spreadModify(pokemon.species.baseStats, pokemon.set);
	let stat: StatIDExceptHP;
	for (stat in pokemon.storedStats) pokemon.storedStats[stat] += stats[stat] - pokemon.baseStoredStats[stat];
	pokemon.baseStoredStats = stats;
	pokemon.updateMaxHp();
}

/**
 * The Situation (Cloud): roba la habilidad de quien ha debilitado y la cambia por la que tenía, para el resto del combate
 * o hasta que robe otra. Entra en juego como si acabara de entrar con ella (climas, campos, Trick Room...).
 */
export function situationSteal(battle: Battle, pokemon: Pokemon, id: string, from: Pokemon) {
	const ability = battle.dex.abilities.get(id);
	if (!ability.exists || ability.id === 'noability') return;
	const old = pokemon.getAbility();
	battle.add('-activate', pokemon, 'ability: The Situation', '[ssbxmsg] situation', `[of] ${from}`, `[ssbxeffect] ${ability.name}`,
		`[ssbxsouls] ${pokemon.m.ssbxSouls}`);
	if (old.id === ability.id) return;
	const training = [old.id, ability.id].includes('trainingarc' as ID);
	// La Verdad: el tipo Luz se va con ella.
	if (old.id === 'laverdad' && pokemon.m.ssbxTypes) {
		delete pokemon.m.ssbxTypes;
		const types = pokemon.species.types;
		if (pokemon.setType(types)) battle.add('-start', pokemon, 'typechange', types.join('/'));
	}
	// (true = como un cambio de forma: ni las que no se pueden quitar lo impiden, y el aviso ya ha salido.)
	pokemon.baseAbility = ability.id;
	delete pokemon.m.ssbxTruth;
	const gas = GAS_ABILITIES.includes(ability.id);
	pokemon.setAbility(ability, null, null, true);
	battle.add('-ability', pokemon, ability.name, '[silent]');
	if (gas) gasSwitchIn(battle, pokemon);
	if (ability.id === 'laverdad' && !pokemon.terastallized) {
		pokemon.m.ssbxTypes = ['Light'];
		if (pokemon.setType('Light')) battle.add('-start', pokemon, 'typechange', 'Light');
	}
	if (training) refreshBaseStats(battle, pokemon, ability);
}

export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	// GabyIsHere2
	doubletap: {
		shortDesc: "Sus ataques de su mismo tipo golpean 2 veces seguidas, cada golpe con el 60% de la potencia.",
		desc: "Los ataques del usuario que sean de uno de sus tipos golpean dos veces seguidas (como Parental Bond), pero " +
			"cada golpe tiene solo el 60% de la potencia. No afecta a los ataques que ya golpean varias veces, a los de " +
			"carga ni a los que golpean a varios objetivos.",
		name: "Double Tap",
		onPrepareHit(source, target, move) {
			if (move.category === 'Status' || move.multihit || move.flags['noparentalbond'] || move.flags['charge'] ||
				move.flags['futuremove'] || move.spreadHit || move.isZ || move.isMax || move.callsMove) return;
			if (!source.hasType(move.type)) return;
			move.multihit = 2;
			(move as any).ssbxDoubleTap = true;
			// (No se anuncia si el rival es inmune: el ataque no va a golpear.)
			if (!target || target.runImmunity(move)) this.add('-activate', source, 'ability: Double Tap', '[ssbxmsg] doubletap');
		},
		onBasePowerPriority: 7,
		onBasePower(basePower, attacker, defender, move) {
			if ((move as any).ssbxDoubleTap) return this.chainModify([2458, 4096]);
		},
		flags: {},
		num: -1033,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Ngolatria
	novemberrain: {
		shortDesc: "Al entrar: lluvia pesada (5 turnos, 8 con Damp Rock): nadie flota y pesan el doble. Pega según el peso rival.",
		desc: "Al entrar al campo invoca lluvia pesada durante 5 turnos (8 con Damp Rock). La lluvia pesada tiene los " +
			"mismos efectos que la lluvia normal (Agua x1.5, Fuego x0.5), hace que todos los Pokémon toquen el suelo (como " +
			"Gravity, pero sin cambiar la precisión) y duplica el peso de todos. Otro clima la puede sustituir. Mientras dura, la potencia de los ataques del usuario depende del peso del rival, como Grass " +
			"Knot (los que golpean varias veces no cambian).",
		name: "November Rain",
		onStart(source) {
			this.field.setWeather('primordialsea', source);
		},
		// Potencia de Grass Knot (por el peso del rival) antes que cualquier potenciador, que se aplican después.
		onBasePowerPriority: 100,
		onBasePower(basePower, attacker, defender, move) {
			if (move.multihit || !this.field.isWeather('primordialsea')) return;
			return this.dex.moves.get('grassknot').basePowerCallback!.call(this, attacker, defender, move) as number;
		},
		flags: {},
		num: -1001,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Seven7h
	planning: {
		shortDesc: "+1 Def cada vez que este Pokémon usa un movimiento de estado.",
		name: "Planning",
		onAfterMove(source, target, move) {
			if (move.category !== 'Status') return;
			this.boost({ def: 1 }, source, source, this.effect);
		},
		flags: {},
		num: -1002,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Eternity_Showdown
	cucharero: {
		shortDesc: "Al final de cada turno: 5 golpes de 10 BP de tipo Acero especiales a un rival al azar (nunca falla).",
		name: "Cucharero",
		onResidualOrder: 29,
		// No se activa el turno en que entra a mitad de turno (como Speed Boost).
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive || !pokemon.activeTurns) return;
			const target = randomFoe(pokemon);
			if (!target) return;
			this.actions.useMove('cucharas', pokemon, { target });
		},
		flags: {},
		num: -1003,
		gen: 9,
		isNonstandard: "Custom",
	},
	// ~lmena
	mediomalo: {
		shortDesc: "Siniestro x1.5. Con objeto: contacto usa su mayor stat de ataque, Snarl al entrar y Magic Guard.",
		desc: "Los movimientos de tipo Siniestro tienen un 50% más de potencia. Mientras lleve un objeto: sus " +
			"movimientos de contacto usan su At. Esp. contra la Def. Esp. del rival si su At. Esp. es mayor que su " +
			"Ataque, al entrar al campo usa Snarl y no recibe daño indirecto (como Magic Guard).",
		name: "Medio Malo",
		// El aviso de la habilidad sale cada vez que hace algo (una vez por ataque, al calcular el daño).
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			if (move.type !== 'Dark' && !(move as any).ssbxMedioMaloSpA) return;
			// El Snarl de la propia habilidad ya lleva "[from] ability: Medio Malo" en la línea del movimiento.
			if (!(move as any).ssbxMedioMaloShown && move.sourceEffect !== 'mediomalo') {
				(move as any).ssbxMedioMaloShown = true;
				// Debajo del aviso el cliente dice qué ha hecho: potenciar el ataque Siniestro y/o usar su At. Esp.
				const msgs = [];
				if (move.type === 'Dark') msgs.push('boost');
				if ((move as any).ssbxMedioMaloSpA) msgs.push('spa');
				this.add('-activate', attacker, 'ability: Medio Malo', `[ssbxmsg] ${msgs.join(',')}`, `[ssbxmove] ${move.name}`);
			}
			if (move.type === 'Dark') return this.chainModify(1.5);
		},
		onModifyMove(move, pokemon) {
			if (!pokemon.item || !move.flags['contact'] || move.category === 'Status') return;
			if (pokemon.getStat('spa', false, true) > pokemon.getStat('atk', false, true)) {
				move.overrideOffensiveStat = 'spa';
				move.overrideDefensiveStat = 'spd';
				(move as any).ssbxMedioMaloSpA = true;
			}
		},
		onStart(pokemon) {
			if (!pokemon.item) return;
			this.actions.useMove('snarl', pokemon);
		},
		onDamage(damage, target, source, effect) {
			if (target.item && effect.effectType !== 'Move') {
				if (effect.effectType === 'Ability') this.add('-activate', source, 'ability: ' + effect.name);
				this.add('-activate', target, 'ability: Medio Malo', '[ssbxmsg] block', `[ssbxeffect] ${effect.name}`);
				return false;
			}
		},
		flags: {},
		num: -1004,
		gen: 9,
		isNonstandard: "Custom",
	},
	// desi
	gamblersfallacy: {
		shortDesc: "Después de usar Chatter, usa uno de 17 movimientos al azar (Quiver Dance, Shell Smash, Metronome...).",
		desc: "Después de usar Chatter, usa al azar uno de estos movimientos: Quiver Dance, Shell Smash, Nasty Plot, " +
			"Disable, Taunt, Court Change, Light That Burns The Sky, Parting Shot, Growl, Harden, Metronome, Lunar Dance, " +
			"Attract, Forest's Curse, Hold Hands, Grudge y Healing Wish.",
		name: "Gambler's Fallacy",
		onAfterMove(source, target, move) {
			if (move.id !== 'chatter' || !source.hp) return;
			this.actions.useMove(this.sample(GAMBLER_MOVES), source);
		},
		flags: {},
		num: -1005,
		gen: 9,
		isNonstandard: "Custom",
	},
	// GGius
	plantera: {
		shortDesc: "Leech Seed sin fallar cada 2 turnos; bajo el 50% de PS, todos los turnos.",
		desc: "Al final de cada 2 turnos en el campo usa Leech Seed (sin fallar) sobre un rival que no esté ya plantado; " +
			"si sale del campo, la cuenta empieza de nuevo. Mientras tenga menos del 50% de PS lo usa al final de todos " +
			"los turnos. Si vuelve a tener el 50% o más, vuelve al estado inicial (cada 2 turnos, contando desde cero).",
		name: "Plantera",
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			const low = pokemon.hp * 2 < pokemon.maxhp;
			// Al recuperar el 50% vuelve al estado inicial: la cuenta de 2 turnos empieza otra vez.
			if (!low && this.effectState.low) this.effectState.turns = 0;
			this.effectState.low = low;
			this.effectState.turns = (this.effectState.turns || 0) + 1;
			if (!low && this.effectState.turns % 2) return;
			const target = randomFoe(pokemon, foe => !foe.volatiles['leechseed'] && !foe.hasType('Grass'));
			if (!target) return;
			const move = this.dex.getActiveMove('leechseed');
			move.accuracy = true;
			// "[from] ability: Plantera": el cliente enseña las raíces en vez de la animación de Leech Seed.
			this.actions.useMove(move, pokemon, { target, sourceEffect: this.effect });
		},
		// Al entrar se activa (sin Leech Seed): le salen raíces alrededor de los pies y Plantera crece detrás.
		// La cuenta de turnos va en el estado de la habilidad, que se crea de nuevo cada vez que entra.
		onStart(pokemon) {
			if (pokemon.m.ssbxSituation) return; // (robada por Haxorus: solo Leech Seed, sin raíces)
			const low = pokemon.hp * 2 < pokemon.maxhp;
			this.effectState.shownLow = low;
			this.add('-activate', pokemon, 'ability: Plantera', '[ssbxmsg] planteraroots', `[ssbxplantera] ${low ? 'low' : 'high'}`);
		},
		// Por debajo del 50%: ojos rojos y raíces más grandes (el cliente lo dibuja); al recuperarse, vuelve a lo normal.
		onUpdate(pokemon) {
			if (!pokemon.hp || !pokemon.isActive || this.effectState.shownLow === undefined) return;
			const low = pokemon.hp * 2 < pokemon.maxhp;
			if (low === this.effectState.shownLow) return;
			this.effectState.shownLow = low;
			if (low) {
				this.add('-activate', pokemon, 'ability: Plantera', '[ssbxmsg] planterarage', '[ssbxplantera] low');
			} else {
				this.add('-activate', pokemon, 'ability: Plantera', '[silent]', '[ssbxplantera] high');
			}
		},
		flags: {},
		num: -1006,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Gogods
	mediotempo: {
		shortDesc: "Al entrar usa Trick Room si no está puesto. Sus ataques tienen 100% de precisión (le afectan las bajadas).",
		desc: "Al entrar usa Trick Room, salvo que ya esté puesto (entonces lo deja como está). Todos sus ataques tienen " +
			"un 100% de precisión, pero siguen afectándoles las bajadas de precisión del usuario y las subidas de evasión " +
			"del rival. Los que nunca fallan siguen sin fallar.",
		name: "Medio Tempo",
		onStart(pokemon) {
			if (this.field.pseudoWeather['trickroom']) return;
			this.actions.useMove('trickroom', pokemon);
		},
		onModifyMovePriority: -10,
		onModifyMove(move) {
			if (typeof move.accuracy === 'number' && move.accuracy < 100) move.accuracy = 100;
		},
		flags: {},
		num: -1007,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Lits
	eclipsesurge: {
		shortDesc: "Al entrar crea el Campo Eclipse (5 turnos): Siniestro x1.25 y cura 1/16; ataques Hada y Fuego x0.75.",
		desc: "Al entrar al campo crea el Campo Eclipse durante 5 turnos (8 con Terrain Extender). Como cualquier " +
			"campo, afecta a los Pokémon en el suelo: los de tipo Siniestro recuperan 1/16 de sus PS al final de cada " +
			"turno, los movimientos de tipo Siniestro tienen un 25% más de potencia y los de tipo Hada y Fuego hacen un 25% " +
			"menos de daño.",
		name: "Eclipse Surge",
		onStart(source) {
			this.field.setTerrain('eclipseterrain');
		},
		flags: {},
		num: -1008,
		gen: 9,
		isNonstandard: "Custom",
	},
	// LXNA SXOW
	temporadadeprimavera: {
		shortDesc: "Sturdy + Compound Eyes.",
		name: "Temporada de Primavera",
		onTryHit(pokemon, target, move) {
			if (move.ohko) {
				this.add('-immune', pokemon, '[from] ability: Temporada de Primavera');
				return null;
			}
		},
		onDamagePriority: -30,
		onDamage(damage, target, source, effect) {
			if (target.hp === target.maxhp && damage >= target.hp && effect?.effectType === 'Move') {
				this.add('-activate', target, 'ability: Temporada de Primavera', '[ssbxmsg] endure');
				return target.hp - 1;
			}
		},
		onSourceModifyAccuracyPriority: -1,
		onSourceModifyAccuracy(accuracy) {
			if (typeof accuracy !== 'number') return;
			return this.chainModify([5325, 4096]);
		},
		flags: { breakable: 1 },
		num: -1009,
		gen: 9,
		isNonstandard: "Custom",
	},
	// RalseiDarkPrince
	madeinheaven: {
		shortDesc: "Al entrar pone Tailwind. Además tiene Levitate. Otros Pokémon no le pueden curar PS.",
		name: "Made In Heaven",
		onStart(pokemon) {
			this.add('-activate', pokemon, 'ability: Made In Heaven');
			pokemon.side.addSideCondition('tailwind', pokemon, this.effect);
		},
		// La parte de Levitate está en scripts.ts (isGrounded) y la de no aceptar curas, en conditions.ts (ssbxRefusesHeal).
		flags: { breakable: 1 },
		num: -1010,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Zambetsu
	yesmommymummy: {
		shortDesc: "Al entrar, los rivales pasan a tener Mummy hasta que cambien (aunque este Pokémon se vaya).",
		name: "Yes Mommy (Mummy)",
		onStart(pokemon) {
			for (const foe of pokemon.foes()) {
				if (foe.ability === 'mummy') continue;
				foe.setAbility('mummy', pokemon);
			}
		},
		flags: {},
		num: -1011,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Masterofthemaster
	glitch: {
		shortDesc: "Las trampas de daño le curan lo que le quitarían; Sticky Web le da +1 Vel; Toxic Spikes no le envenena.",
		name: "Glitch",
		onDamage(damage, target, source, effect) {
			if (!isHazardDamage(effect)) return;
			this.heal(damage, target, target, this.effect);
			return false;
		},
		// Sticky Web: en vez de -1 de Velocidad, +1.
		onTryBoost(boost, target, source, effect) {
			if (effect?.id !== 'stickyweb') return;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) delete boost[i];
			}
			boost.spe = 1;
			this.add('-activate', target, 'ability: Glitch', '[ssbxmsg] stickyweb');
		},
		onSetStatus(status, target, source, effect) {
			if (effect?.id === 'toxicspikes') {
				this.add('-activate', target, 'ability: Glitch', '[ssbxmsg] toxicspikes');
				return false;
			}
		},
		flags: {},
		num: -1012,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Justfranco. La Bella es el primer Pokémon de tipo Hada del equipo (en el orden del teambuilder).
	labellaylabestia: {
		shortDesc: "Enlazado al 1er Hada del equipo: ambos +1 Vel al entrar; si un rival la debilita, +1 Atk al entrar.",
		desc: "La Bella es el primer Pokémon de tipo Hada del equipo, en el orden del teambuilder. Mientras los dos " +
			"sigan con vida, ambos ganan +1 de Velocidad cada vez que entran al campo. Si un ataque de un rival " +
			"debilita a La Bella, este Pokémon gana +1 de Ataque cada vez que entra (y ya no +1 de Velocidad).",
		name: "La Bella y la Bestia",
		// El enlace, el +1 de La Bella y lo de "debilitada por un rival" están en la regla SSB X Sets (rulesets.ts).
		// "[ssbx] strong": el cliente le pone el aura rosa fuerte, que se queda el resto del combate.
		onStart(pokemon) {
			const bella: Pokemon | undefined = pokemon.m.ssbxBella;
			if (!bella) return;
			if (pokemon.m.ssbxBellaKilled) {
				this.add('-activate', pokemon, 'ability: La Bella y la Bestia', '[ssbx] strong', '[ssbxmsg] beast');
				this.boost({ atk: 1 }, pokemon, pokemon, null, true);
			} else if (!bella.fainted) {
				this.add('-activate', pokemon, 'ability: La Bella y la Bestia', '[ssbxmsg] beauty');
				this.boost({ spe: 1 }, pokemon, pokemon, null, true);
			}
		},
		flags: {},
		num: -1013,
		gen: 9,
		isNonstandard: "Custom",
	},
	// lathe
	divineprovidence: {
		shortDesc: "Los movimientos de carga se usan en un turno y calculan el daño con su At. Esp.",
		name: "Divine Providence",
		onChargeMove(pokemon, target, move) {
			return skipCharge(this, pokemon, target, move, 'Divine Providence');
		},
		onModifyMove(move) {
			if (move.flags['charge'] && move.category !== 'Status') move.overrideOffensiveStat = 'spa';
		},
		flags: {},
		num: -1014,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Isaac579
	lucyintheskywithdiamonds: {
		shortDesc: "Hada y Volador x1.25. Confundido: nunca se golpea, +15% de potencia y solo se cura cambiando.",
		desc: "Los movimientos de tipo Hada y Volador tienen un 25% más de potencia. Mientras está confundido nunca " +
			"se golpea a sí mismo y sus ataques tienen un 15% más de potencia; la confusión no se le pasa con los " +
			"turnos, solo cambiando.",
		name: "Lucy in the sky with diamonds",
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			const typeBoost = move.type === 'Fairy' || move.type === 'Flying';
			const confused = !!attacker.volatiles['confusion'];
			if (!typeBoost && !confused) return;
			// Aviso una vez por ataque (el cliente añade los diamantes al ataque).
			if (!(move as any).ssbxLucyShown) {
				(move as any).ssbxLucyShown = true;
				const msgs = [];
				if (typeBoost) msgs.push('boost');
				if (confused) msgs.push('confused');
				this.add('-activate', attacker, 'ability: Lucy in the sky with diamonds',
					`[ssbxmsg] ${msgs.join(',')}`, `[ssbxmove] ${move.name}`);
			}
			if (typeBoost) this.chainModify([5120, 4096]);
			if (confused) this.chainModify([4710, 4096]);
		},
		// Que no se golpee ni se le pase la confusión está en conditions.ts (confusion).
		flags: {},
		num: -1015,
		gen: 9,
		isNonstandard: "Custom",
	},
	// +daniel UX mur
	iceage: {
		shortDesc: "Al entrar pone Ice Age mientras esté en el campo: sin Fuego, Agua pasa a Hielo, Hielo x1.5 Def.",
		desc: "Al entrar pone el clima Ice Age, que dura mientras este Pokémon siga en el campo (como Desolate Land). " +
			"Ice Age: no se pueden usar movimientos de tipo Fuego; los movimientos de daño de tipo Agua pasan a ser de " +
			"tipo Hielo (misma potencia); los de tipo Hielo tienen x1.5 de Defensa. No hace daño de " +
			"granizo. Es un clima primigenio: solo lo puede sustituir otro (Desolate Land, Primordial Sea o Delta Stream).",
		name: "Ice Age",
		onStart(source) {
			this.field.setWeather('iceage');
		},
		onAnySetWeather(target, source, weather) {
			if (primalBlocks(this, 'iceage', source, weather)) return false;
		},
		onEnd(pokemon) {
			if (this.field.weatherState.source !== pokemon) return;
			for (const target of this.getAllActive()) {
				if (target === pokemon) continue;
				if (target.hasAbility('iceage')) {
					this.field.weatherState.source = target;
					return;
				}
			}
			this.field.clearWeather();
		},
		flags: {},
		num: -1016,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Izuri
	trainingarc: {
		shortDesc: "Sus stats base son las de Scalemons (las 5 sin PS escaladas para sumar 600 con los PS).",
		name: "Training Arc",
		// Las stats se cambian en la regla "SSB X Sets" (rulesets.ts) para que valgan desde el principio.
		// El aviso al entrar es para que el cliente le ponga el aura roja.
		onStart(pokemon) {
			this.add('-activate', pokemon, 'ability: Training Arc', '[ssbxmsg] training');
		},
		flags: {},
		num: -1017,
		gen: 9,
		isNonstandard: "Custom",
	},
	// %Buchi
	bosquebrumoso: {
		shortDesc: "Solo en Ivysaur: al entrar +4 Def y +4 SpD; siempre tiene Neblina (Mist) y Conjuro (Lucky Chant).",
		desc: "Solo se activa en Ivysaur. Cada vez que entra al combate gana +4 de Defensa y +4 de Def. Esp. Mientras " +
			"siga en el campo tiene los efectos de Neblina (los rivales no le pueden bajar las stats) y de Conjuro " +
			"(no recibe golpes críticos).",
		name: "Bosque Brumoso",
		onStart(pokemon) {
			if (pokemon.species.baseSpecies !== 'Ivysaur') return;
			// Aviso con lo que hace (niebla y conjuro) y luego las subidas, sin repetir el aviso.
			this.add('-activate', pokemon, 'ability: Bosque Brumoso', '[ssbxmsg] forest');
			this.boost({ def: 4, spd: 4 }, pokemon, pokemon, null, true);
			// Para que se vea en la barra de PS (y el cliente ponga la niebla verde). Se quitan solos al cambiar.
			this.add('-start', pokemon, 'Mist', '[silent]');
			this.add('-start', pokemon, 'Lucky Chant', '[silent]');
		},
		// Neblina: los rivales no le pueden bajar stats.
		onTryBoost(boost, target, source, effect) {
			if (target.species.baseSpecies !== 'Ivysaur' || !source || target === source) return;
			let showMsg = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) {
					delete boost[i];
					showMsg = true;
				}
			}
			if (showMsg && !(effect as ActiveMove).secondaries) this.add('-activate', target, 'move: Mist');
		},
		// Conjuro: no recibe golpes críticos.
		onCriticalHit(target) {
			if (target.species.baseSpecies === 'Ivysaur') return false;
		},
		flags: { breakable: 1 },
		num: -1018,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Bictero
	rquiem: {
		shortDesc: "Unaware. Al recibir un ataque, quita 2 PP más al movimiento del atacante (3 en total).",
		name: "Réquiem",
		onAnyModifyBoost(boosts, pokemon) {
			const unawareUser = this.effectState.target;
			if (unawareUser === pokemon) return;
			if (unawareUser === this.activePokemon && pokemon === this.activeTarget) {
				boosts['def'] = 0;
				boosts['spd'] = 0;
				boosts['evasion'] = 0;
			}
			if (pokemon === this.activePokemon && unawareUser === this.activeTarget) {
				boosts['atk'] = 0;
				boosts['def'] = 0;
				boosts['spa'] = 0;
				boosts['accuracy'] = 0;
			}
		},
		onDamagingHit(damage, target, source, move) {
			if (!source.hp || source === target) return;
			let lastMove: Move | ActiveMove | null = source.lastMove;
			if (!lastMove || lastMove.isZ) return;
			if (lastMove.isMax && lastMove.baseMove) lastMove = this.dex.moves.get(lastMove.baseMove);
			const deducted = source.deductPP(lastMove.id, 2);
			if (!deducted) return;
			// Primero el aviso de la habilidad y luego el de los PP, con el Pokémon que los pierde.
			this.add('-activate', target, 'ability: Réquiem');
			this.add('-activate', source, 'move: Eerie Spell', lastMove.name, deducted);
		},
		flags: { breakable: 1 },
		num: -1019,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Imperial
	arcticresilience: {
		shortDesc: "Refrigerate + Ice Scales.",
		name: "Arctic Resilience",
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			const noModifyType = [
				'judgment', 'multiattack', 'naturalgift', 'revelationdance', 'technoblast', 'terrainpulse', 'weatherball',
			];
			if (move.type === 'Normal' && (!noModifyType.includes(move.id) || this.activeMove?.isMax) &&
				!(move.isZ && move.category !== 'Status') && !(move.name === 'Tera Blast' && pokemon.terastallized)) {
				move.type = 'Ice';
				move.typeChangerBoosted = this.effect;
			}
		},
		onBasePowerPriority: 23,
		// El aviso solo sale al atacar (Refrigerate), no al defender (Ice Scales).
		onBasePower(basePower, pokemon, target, move) {
			if (move.typeChangerBoosted !== this.effect) return;
			if (!(move as any).ssbxArcticShown) {
				(move as any).ssbxArcticShown = true;
				this.add('-activate', pokemon, 'ability: Arctic Resilience', '[ssbxmsg] refrigerate', `[ssbxmove] ${move.name}`);
			}
			return this.chainModify([4915, 4096]);
		},
		onSourceModifyDamage(damage, source, target, move) {
			if (move.category === 'Special') return this.chainModify(0.5);
		},
		flags: { breakable: 1 },
		num: -1020,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Kiss
	trampaonrica: {
		shortDesc: "Al entrar da somnolencia (Yawn) a los rivales. Los rivales dormidos con todos sus PS no pueden cambiar.",
		name: "Trampa Onírica",
		onStart(pokemon) {
			let activated = false;
			for (const foe of pokemon.foes()) {
				if (foe.status || foe.volatiles['yawn'] || !foe.runStatusImmunity('slp')) continue;
				if (!activated) {
					this.add('-activate', pokemon, 'ability: Trampa Onírica');
					activated = true;
				}
				foe.addVolatile('yawn', pokemon);
				// Si entra al acabar el turno (por un debilitado) o al empezar el combate, este turno ya no cuenta: el rival
				// se duerme al final del siguiente, como con Yawn.
				const yawn = (foe.volatiles as { [id: string]: EffectState | undefined })['yawn'];
				if (yawn && !this.queue.list.some(action => action.choice === 'residual')) yawn.duration = 1;
			}
		},
		onFoeTrapPokemon(pokemon) {
			if (pokemon.status === 'slp' && pokemon.hp === pokemon.maxhp && pokemon.isAdjacent(this.effectState.target)) {
				pokemon.tryTrap(true);
			}
		},
		onFoeMaybeTrapPokemon(pokemon, source) {
			if (!source) source = this.effectState.target;
			if (!source || !pokemon.isAdjacent(source)) return;
			if (pokemon.status === 'slp' && pokemon.hp === pokemon.maxhp) pokemon.maybeTrapped = true;
		},
		flags: {},
		num: -1021,
		gen: 9,
		isNonstandard: "Custom",
	},
	// ElTintas
	entropia: {
		shortDesc: "Al final de cada turno, si tiene un 80% de PS o menos, usa Metronome (falla si sale uno de 2 turnos).",
		name: "Entropia",
		onResidualOrder: 29,
		// No actúa el turno en que entra a mitad de turno (como Speed Boost). Lo que haga el Metronome es solo para
		// este turno: los efectos "de un turno" (retroceso de Ice Fang, Protect, Roost, Follow Me, Quick Guard...)
		// se quitan al acabar, si no durarían todo el turno siguiente.
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive || !pokemon.activeTurns) return;
			if (pokemon.hp * 5 > pokemon.maxhp * 4) return;
			const before = new Map<Pokemon | Side, Set<string>>();
			for (const p of this.getAllActive()) before.set(p, new Set(Object.keys(p.volatiles)));
			for (const side of this.sides) before.set(side, new Set(Object.keys(side.sideConditions)));
			// Si le toca un movimiento de dos turnos (carga, recarga o que obliga a repetirlo) falla: ver metronome en moves.ts.
			pokemon.m.ssbxEntropiaMetronome = true;
			try {
				this.actions.useMove('metronome', pokemon);
			} finally {
				pokemon.m.ssbxEntropiaMetronome = false;
			}
			for (const p of this.getAllActive()) {
				for (const [id, state] of Object.entries(p.volatiles)) {
					if (before.get(p)?.has(id)) continue;
					if (id === 'flinch' || state.duration === 1) p.removeVolatile(id);
				}
			}
			for (const side of this.sides) {
				for (const [id, state] of Object.entries(side.sideConditions)) {
					if (!before.get(side)?.has(id) && state.duration === 1) side.removeSideCondition(id);
				}
			}
		},
		flags: {},
		num: -1022,
		gen: 9,
		isNonstandard: "Custom",
	},
	// RenaTheos
	wonderwintertide: {
		shortDesc: "Al entrar pone Wonder Room (5 turnos). Si es de tipo Hielo, los movimientos de carga van en 1 turno.",
		name: "Wonder Wintertide",
		onStart(pokemon) {
			if (this.field.pseudoWeather['wonderroom']) return;
			this.add('-activate', pokemon, 'ability: Wonder Wintertide');
			this.field.addPseudoWeather('wonderroom', pokemon, this.effect);
		},
		onChargeMove(pokemon, target, move) {
			if (pokemon.hasType('Ice')) return skipCharge(this, pokemon, target, move, 'Wonder Wintertide');
		},
		flags: {},
		num: -1023,
		gen: 9,
		isNonstandard: "Custom",
	},
	// francofrancofranco. La cuenta y la megaevolución están en moves.ts (ssbxFerventWish), que la llaman Wish,
	// Healing Wish y Lunar Dance cuando curan.
	draconidsferventwish: {
		shortDesc: "Tras recibir 2 Wish o 1 Healing Wish/Lunar Dance que funcionen: megaevoluciona y mejora sus ataques.",
		desc: "Al recibir con éxito 2 Wish, o 1 Healing Wish o Lunar Dance (con éxito = sale en el registro: no cuenta si " +
			"estaba al 100% de PS, sin estado y, con Lunar Dance, sin PP gastados), megaevoluciona y sus ataques mejoran: " +
			"Peck → Dragon Ascent, Flame Wheel → V-create, Tackle → Extreme Speed, Bulldoze → Earthquake.",
		name: "Draconids' Fervent Wish",
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1 },
		num: -1024,
		gen: 9,
		isNonstandard: "Custom",
	},
	// DYA
	uncegarroamego: {
		shortDesc: "Al entrar roba los cambios de stats y el tipo primario del rival y pasa a ser de ese tipo.",
		desc: "Al entrar al campo le roba al rival que tiene enfrente sus cambios de stats (subidas y bajadas) y su tipo primario: el " +
			"rival lo pierde y este Pokémon pasa a ser de ese tipo. Si el rival solo tiene un tipo, se queda sin tipo " +
			"(tipo ???). No roba tipos a Pokémon teracristalizados.",
		name: "Un Cegarro Amego",
		onStart(pokemon) {
			// En dobles, al que tiene justo enfrente (los huecos van cruzados: su izquierda es la derecha del rival); si ese
			// hueco está vacío, al otro.
			const { active } = pokemon.side.foe;
			const front = active[active.length - 1 - pokemon.position];
			const foe = front?.hp ? front : pokemon.foes().find(p => p.hp);
			if (!foe) return;
			const stolen: SparseBoostsTable = {};
			let anyBoost = false;
			let stat: BoostID;
			for (stat in foe.boosts) {
				if (!foe.boosts[stat]) continue;
				stolen[stat] = foe.boosts[stat];
				anyBoost = true;
			}
			// Siempre roba el tipo primario; si el rival solo tenía ese, se queda sin tipo (???).
			const [type, ...rest] = foe.getTypes();
			const stealType = !!type && type !== '???' && !foe.terastallized && !pokemon.terastallized;
			if (!anyBoost && !stealType) return;
			// Un solo aviso (y una sola animación de la navaja) con todo lo que hace; el resto de líneas van sin "[from]".
			const msgs = ['cegarro'];
			if (anyBoost) msgs.push('steal');
			if (stealType) msgs.push('typesteal');
			this.add('-activate', pokemon, 'ability: Un Cegarro Amego', `[of] ${foe}`, `[ssbxmsg] ${msgs.join(',')}`,
				...(stealType ? [`[ssbxeffect] ${type}`] : []));
			if (anyBoost) {
				foe.clearBoosts();
				this.add('-clearboost', foe, '[silent]');
				// Efecto que no es la habilidad, para que el sim no vuelva a anunciarla con "-ability ... boost".
				this.boost(stolen, pokemon, pokemon, this.dex.conditions.get('ssbxcegarrosteal'), true, true);
			}
			if (!stealType) return;
			const foeTypes = rest.length ? rest : ['???'];
			if (foe.setType(foeTypes)) this.add('-start', foe, 'typechange', foeTypes.join('/'));
			if (pokemon.getTypes().join() !== type && pokemon.setType(type)) {
				this.add('-start', pokemon, 'typechange', type);
			}
		},
		flags: {},
		num: -1025,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Buchi
	hawai50: {
		shortDesc: "Recibe todos los ataques con su Defensa (también los especiales). Unaware. No recibe críticos.",
		desc: "Al recibir un ataque, el daño se calcula siempre con su Defensa, aunque el ataque sea especial. Además " +
			"ignora los cambios de stats del rival, como Unaware, y no se le pueden dar golpes críticos (Mold Breaker se " +
			"salta la habilidad).",
		name: "Hawai 5.0",
		onCriticalHit: false,
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (move.category !== 'Status' && target !== source) move.overrideDefensiveStat = 'def';
		},
		onAnyModifyBoost(boosts, pokemon) {
			const unawareUser = this.effectState.target;
			if (unawareUser === pokemon) return;
			if (unawareUser === this.activePokemon && pokemon === this.activeTarget) {
				boosts['def'] = 0;
				boosts['spd'] = 0;
				boosts['evasion'] = 0;
			}
			if (pokemon === this.activePokemon && unawareUser === this.activeTarget) {
				boosts['atk'] = 0;
				boosts['def'] = 0;
				boosts['spa'] = 0;
				boosts['accuracy'] = 0;
			}
		},
		flags: { breakable: 1 },
		num: -1029,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Ezpark
	tevoyarobar: {
		shortDesc: "Respondón (Contrary). Si el rival está a la mitad de PS o menos: sus ataques +1 prioridad y x2 daño.",
		desc: "Siempre tiene el efecto de Respondón (Contrary): los cambios de stats le afectan al revés. Además, si el " +
			"rival está a la mitad de sus PS o menos, sus ataques tienen +1 de prioridad y hacen el doble de daño.",
		name: "Te voy a robar",
		// Respondón
		onChangeBoost(boost, target, source, effect) {
			if (effect && effect.id === 'zpower') return;
			let i: BoostID;
			for (i in boost) {
				boost[i]! *= -1;
			}
		},
		onModifyPriority(priority, pokemon, target, move) {
			if (move.category === 'Status') return;
			const foe = target && target !== pokemon ? target : pokemon.foes().find(p => p.hp);
			if (foe && foe.hp * 2 <= foe.maxhp) return priority + 1;
		},
		onModifyMove(move, pokemon, target) {
			(move as any).ssbxRobar = false;
			if (move.category === 'Status' || !target || target === pokemon || target.isAlly(pokemon)) return;
			if (!target.hp || target.hp * 2 > target.maxhp) return;
			(move as any).ssbxRobar = true;
			this.add('-activate', pokemon, 'ability: Te voy a robar', `[of] ${target}`, '[ssbxmsg] robar', `[ssbxmove] ${move.name}`);
		},
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			// Al atacar lo decide onModifyMove; en la potencia que enseña el tooltip, la vida actual del rival.
			let robar = (move as any).ssbxRobar;
			if (robar === undefined) robar = defender && defender !== attacker && defender.hp * 2 <= defender.maxhp;
			if (robar) return this.chainModify(2);
		},
		flags: { breakable: 1 },
		num: -1026,
		gen: 9,
		isNonstandard: "Custom",
	},
	// SoyProYeah
	wonderofu: {
		shortDesc: "Sus debilidades son resistencias (trampas incluidas). Cada 3 golpes recibidos: Future Sight neutro.",
		desc: "Todas sus debilidades pasan a ser resistencias (x2 → x0.5, x4 → x0.25), también con las trampas. Cada 3 " +
			"golpes de ataque recibidos (cada golpe de un multigolpe cuenta; los de estado no) lanza un Future Sight al " +
			"Pokémon que le ha dado el tercero: hace daño neutro a todos los tipos (también a los de tipo Siniestro) y " +
			"tiene STAB si el usuario es de tipo Psíquico. La cuenta vuelve a 0 al cambiar.",
		name: "Wonder of U",
		onEffectiveness(typeMod, target, type, move) {
			if (!target || !move) return;
			const types = target.getTypes();
			// Se mira la eficacia total (no tipo a tipo) y se corrige al llegar al último tipo.
			if (type !== types[types.length - 1]) return;
			let total = 0;
			for (const t of types) {
				total += this.singleEvent('Effectiveness', move, null, target, t, move, this.dex.getEffectiveness(move, t));
			}
			if (total <= 0) return;
			return typeMod - 2 * total;
		},
		onDamagingHit(damage, target, source, move) {
			if (!source || source === target || move.category === 'Status') return;
			this.effectState.hits = (this.effectState.hits || 0) + 1;
			if (this.effectState.hits < 3) return;
			this.effectState.hits = 0;
			if (!target.hp || !source.isActive) return;
			if (!source.side.addSlotCondition(source, 'futuremove')) return;
			Object.assign(source.side.slotConditions[source.position]['futuremove'], {
				move: 'futuresight',
				source: target,
				moveData: {
					id: 'futuresight',
					name: "Future Sight",
					accuracy: 100,
					basePower: 120,
					category: "Special",
					priority: 0,
					flags: { futuremove: 1 },
					// Daño neutro a todos los tipos, también a los de tipo Siniestro.
					ignoreImmunity: true,
					onEffectiveness() {
						return 0;
					},
					effectType: 'Move',
					type: 'Psychic',
				},
			});
			this.add('-activate', target, 'ability: Wonder of U');
			this.add('-start', target, 'move: Future Sight');
		},
		flags: { breakable: 1 },
		num: -1027,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Animero
	raider: {
		shortDesc: "Tras golpear, 50%: Embargo; 50%: anula uno de los 4 ataques del rival. Máx. 2 veces por rival hasta que cambie.",
		desc: "Después de golpear a un rival, al azar (50% cada uno) le pone Embargo o le anula (Disable) uno de sus 4 " +
			"movimientos, todos con la misma probabilidad. Puede tocar un efecto que ya tenía: entonces no pasa nada, ni se " +
			"alarga ni se acumula. Hace efecto como mucho 2 veces por rival, hasta que ese rival cambie o se debilite.",
		name: "Raider",
		onAfterMoveSecondarySelf(source, target, move) {
			if (!move || move.category === 'Status' || !move.hitTargets) return;
			for (const foe of move.hitTargets) {
				if (!foe.hp || !foe.isActive || foe.isAlly(source)) continue;
				const state = foe.volatiles['ssbxraider'] || (foe.addVolatile('ssbxraider') && foe.volatiles['ssbxraider']);
				if (!state || (state.count || 0) >= 2) continue;
				// Si sale algo que ya tenía, la tirada se pierde (no cuenta para el máximo de 2).
				const worked = this.randomChance(1, 2) ? raiderEmbargo(this, foe, source) : raiderDisable(this, foe, source);
				if (worked) state.count = (state.count || 0) + 1;
			}
		},
		flags: {},
		num: -1028,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Kuro
	weatherblessing: {
		shortDesc: "Con cualquier clima: recupera 6% de sus PS cada turno, no le daña el clima y Def y SpD x1.2.",
		desc: "Con cualquier clima, el usuario recupera un 6% de sus PS máximos al final de cada turno, su Defensa y su " +
			"Defensa Especial se multiplican por 1.2 y es inmune al daño residual de los climas (Sandstorm, Hail...). Se " +
			"activa al entrar con un clima puesto o al empezar un clima.",
		name: "Weather Blessing",
		// Al acabar la acción, con el clima que haya quedado (no con cada uno que pase).
		onUpdate(pokemon) {
			const weather = this.field.effectiveWeather();
			if (!weather) delete pokemon.m.ssbxBlessingWeather;
			if (!weather || !pokemon.hp || pokemon.m.ssbxBlessingWeather === weather) return;
			pokemon.m.ssbxBlessingWeather = weather;
			this.add('-activate', pokemon, 'ability: Weather Blessing', '[ssbxmsg] blessing');
		},
		onResidualOrder: 5,
		onResidualSubOrder: 3,
		onResidual(pokemon) {
			if (!this.field.effectiveWeather() || pokemon.hp >= pokemon.maxhp) return;
			this.heal(pokemon.baseMaxhp * 6 / 100, pokemon, pokemon);
		},
		onImmunity(type) {
			if (type === 'sandstorm' || type === 'hail') return false;
		},
		onModifyDefPriority: 6,
		onModifyDef(def) {
			if (this.field.effectiveWeather()) return this.chainModify(1.2);
		},
		onModifySpDPriority: 6,
		onModifySpD(spd) {
			if (this.field.effectiveWeather()) return this.chainModify(1.2);
		},
		onSwitchOut(pokemon) {
			delete pokemon.m.ssbxBlessingWeather;
		},
		flags: { breakable: 1 },
		num: -1029,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Luna. La megaevolución (Mix and Mega con la Sablenite) está en scripts.ts.
	tomajeitovagabunda: {
		shortDesc: "Wigglytuff puede megaevolucionar con la Sablenite (Mix and Mega): stats de Mega Sableye y Magic Bounce.",
		desc: "Permite a Wigglytuff utilizar la Sablenite y megaevolucionar en Mega-Wigglytuff, como en Mix and Mega: " +
			"gana las diferencias de stats de Sableye a Mega Sableye (+10 Atk, +50 Def, +20 SpA, +50 SpD, -30 Vel) y su " +
			"habilidad, Magic Bounce. La Sablenite no se le puede quitar.",
		name: "Toma Jeito Vagabunda",
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1 },
		num: -1030,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Caspell
	antiheroe: {
		shortDesc: "1 vez: golpe supereficaz -50%, +1 SpA y Vel y Mega Tyranitar. Ya Mega: los pivoteos rivales no cambian.",
		desc: "Una sola vez por combate, cuando Tyranitar recibe un ataque supereficaz, el daño de ese golpe se reduce " +
			"a la mitad, sube +1 su At. Esp. y su Velocidad y megaevoluciona a Mega Tyranitar (sin megapiedra, conservando " +
			"esta habilidad) por el resto del combate. Mientras esté en el campo ya megaevolucionado, si un rival usa un " +
			"movimiento de pivoteo (U-turn, Flip Turn, Volt Switch, Parting Shot, Teleport, Chilly Reception, Shed Tail, " +
			"Baton Pass...), el movimiento hace todo lo demás pero el rival no cambia. No impide los cambios manuales.",
		name: "Antiheroe",
		onSourceModifyDamagePriority: -1,
		onSourceModifyDamage(damage, source, target, move) {
			if (target.m.ssbxAntiheroeUsed || target.getMoveHitData(move).typeMod <= 0) return;
			if (yatoIgnores(target, move)) return;
			// El golpe a un sustituto no le llega a él.
			if (target.volatiles['substitute'] && !move.flags['bypasssub'] && !move.infiltrates && source !== target) return;
			target.m.ssbxAntiheroeUsed = true;
			target.m.ssbxAntiheroePending = true;
			this.add('-activate', target, 'ability: Antiheroe', '[ssbxmsg] antiheroehalve');
			return this.chainModify(0.5);
		},
		onDamagingHitOrder: 1,
		onDamagingHit(damage, target) {
			if (!target.m.ssbxAntiheroePending) return;
			delete target.m.ssbxAntiheroePending;
			if (!target.hp) return;
			this.add('-activate', target, 'ability: Antiheroe', '[ssbxmsg] antiheroe');
			// (Como secundario: el aviso de la habilidad ya ha salido justo antes.)
			this.boost({ spa: 1, spe: 1 }, target, target, this.effect, true);
			antiheroeMega(this, target);
		},
		// Ya megaevolucionado: el pivoteo de un rival hace todo lo demás, pero el rival se queda en el campo.
		onFoeAfterMove(source, target, move) {
			const pokemon = this.effectState.target as Pokemon;
			if (!pokemon.m.ssbxAntiheroeMega || !pokemon.hp || !pokemon.isActive) return;
			// switchFlag es el id del movimiento que hace cambiar (Eject Button, Emergency Exit... ponen true).
			if (typeof source.switchFlag !== 'string' || source.switchFlag === 'revivalblessing' || !source.hp) return;
			source.switchFlag = false;
			source.skipPursuit = false;
			this.add('-activate', pokemon, 'ability: Antiheroe', `[of] ${source}`, '[ssbxmsg] noescape,eddie');
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1 },
		num: -1031,
		gen: 9,
		isNonstandard: "Custom",
	},
	// GhiteOff. Cambio de forma permanente (se mantiene al cambiar), conservando esta habilidad. El cliente hace la
	// animación con el "-activate" ([ssbxmsg] tomoltres / tomoltresgalar) y el "detailschange" que le sigue.
	itsdarkandhellishot: {
		shortDesc: "Fiery Dance: pasa a Moltres. Fiery Wrath: vuelve a Moltres-Galar (50%: +1 Vel). Se mantiene al cambiar.",
		desc: "Al usar Fiery Dance siendo Moltres-Galar se convierte en Moltres, y al usar Fiery Wrath siendo Moltres " +
			"vuelve a ser Moltres-Galar, con un 50% de probabilidad de subir 1 nivel su Velocidad. El cambio es antes " +
			"del ataque (como Stance Change), conserva esta habilidad y la forma se mantiene al cambiar.",
		name: "It's Dark and Hell Is Hot",
		onModifyMovePriority: 1,
		onModifyMove(move, pokemon) {
			if (pokemon.transformed || pokemon.baseSpecies.baseSpecies !== 'Moltres') return;
			const toGalar = move.id === 'fierywrath';
			if (!toGalar && move.id !== 'fierydance') return;
			const forme = toGalar ? 'Moltres-Galar' : 'Moltres';
			if (pokemon.species.name === forme) return;
			this.add('-activate', pokemon, `ability: ${this.effect.name}`, `[ssbxmsg] ${toGalar ? 'tomoltresgalar' : 'tomoltres'}`);
			const species = this.dex.deepClone(this.dex.species.get(forme)) as Species;
			(species as any).abilities = { 0: pokemon.getAbility().name };
			pokemon.formeChange(species, this.effect, true);
			if (toGalar && this.randomChance(1, 2)) this.boost({ spe: 1 }, pokemon, pokemon, this.effect, true);
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1 },
		num: -1032,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Dorriggy
	thefool: {
		shortDesc: "Inmune a los ataques Tierra; Spikes, Toxic Spikes y Sticky Web no le afectan; x2 a los débiles a Tierra.",
		desc: "Es inmune a todos los movimientos de tipo Tierra (como Earth Eater, pero sin curarse). Para las trampas " +
			"cuenta como si volara: no le afectan Spikes, Toxic Spikes ni Sticky Web (Stealth Rock y las demás rocas sí). " +
			"Sus ataques hacen el doble de daño a los Pokémon débiles al tipo Tierra (por sus tipos). La habilidad se " +
			"anuncia cada vez que hace algo.",
		name: "The Fool",
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (target !== source && move.type === 'Ground') {
				this.add('-immune', target, '[from] ability: The Fool');
				return null;
			}
		},
		onModifyDamage(damage, source, target, move) {
			if (!target || target === source || move.category === 'Status') return;
			if (!this.dex.getImmunity('Ground', target) || this.dex.getEffectiveness('Ground', target) <= 0) return;
			this.add('-activate', source, 'ability: The Fool', '[ssbxmsg] foolhit', `[of] ${target}`);
			return this.chainModify(2);
		},
		// Lo de las trampas está en moves.ts (spikes, toxicspikes, stickyweb).
		flags: { breakable: 1 },
		num: -1034,
		gen: 9,
		isNonstandard: "Custom",
	},
	// joaqo
	happyday: {
		shortDesc: "Al entrar pone Desolate Land y Trick Room, que duran mientras este Pokémon siga en el campo.",
		desc: "Al entrar pone el sol abrasador de Desolate Land y Trick Room. Los dos duran mientras este Pokémon siga " +
			"en el campo con la habilidad (Trick Room no se acaba a los 5 turnos). Si Trick Room ya estaba puesto, lo deja " +
			"como está. Un Trick Room usado por otro Pokémon lo quita, como siempre.",
		name: "Happy Day",
		onStart(source) {
			this.field.setWeather('desolateland');
			if ('trickroom' in this.field.pseudoWeather) return;
			if (!this.field.addPseudoWeather('trickroom', source, this.effect)) return;
			const state: EffectState = this.field.pseudoWeather['trickroom'];
			// Sin duración: se quita al salir (onEnd).
			state.duration = 0;
			state.ssbxHappyDay = true;
		},
		onAnySetWeather(target, source, weather) {
			if (primalBlocks(this, 'desolateland', source, weather)) return false;
		},
		onEnd(pokemon) {
			const others = this.getAllActive().filter(p => p !== pokemon && p.hasAbility('happyday'));
			if (this.field.weather === 'desolateland' && this.field.weatherState.source === pokemon) {
				const heir = others[0] || this.getAllActive().find(p => p !== pokemon && p.hasAbility('desolateland'));
				if (heir) {
					this.field.weatherState.source = heir;
				} else {
					this.field.clearWeather();
				}
			}
			const tr = this.field.pseudoWeather['trickroom'];
			if (tr?.ssbxHappyDay && !others.length) this.field.removePseudoWeather('trickroom');
		},
		flags: {},
		num: -1035,
		gen: 9,
		isNonstandard: "Custom",
	},
	// +Kaipro
	soulterrain: {
		shortDesc: "Al entrar, Soul Terrain (5 turnos): curar hace daño (la mitad); retroceso y daño residual curan.",
		desc: "Al entrar crea Soul Terrain durante 5 turnos (8 con Terrain Extender). Afecta a todos los Pokémon " +
			"(también a los que no tocan el suelo y al usuario). Todos los efectos de curación (movimientos, objetos, climas, " +
			"habilidades, Regenerator, Poison Heal...) en vez de curar hacen daño: la mitad de lo que habrían curado. El " +
			"retroceso de los ataques (también Steel Beam o Mind Blown), lo que cuesta Belly Drum y el daño residual que " +
			"dejan los ataques (Salt Cure, Fire Spin y demás atrapes, Leech Seed, Curse...) curan en vez de hacer daño. El veneno, la quemadura, " +
			"los climas y las trampas siguen haciendo daño. Terrain Pulse es de tipo Fantasma.",
		name: "Soul Terrain",
		onStart(source) {
			this.field.setTerrain('soulterrain');
		},
		flags: {},
		num: -1036,
		gen: 9,
		isNonstandard: "Custom",
	},
	// #faku
	chiquitapia: {
		shortDesc: "Neutralizing Gas + Mountaineer.",
		desc: "Neutralizing Gas: mientras esté en el campo, se anulan las habilidades de todos los demás Pokémon. " +
			"Mountaineer: Stealth Rock no le hace daño, y el turno en que entra es inmune a los ataques de tipo Roca.",
		name: "Chiqui Tapia",
		onSwitchInPriority: 2,
		onSwitchIn(pokemon) {
			gasSwitchIn(this, pokemon);
		},
		onEnd(source) {
			gasEnd(this, source);
		},
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'stealthrock') return false;
		},
		onTryHit(target, source, move) {
			if (move.type === 'Rock' && !target.activeTurns) {
				this.add('-immune', target, '[from] ability: Chiqui Tapia');
				return null;
			}
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, notransform: 1, breakable: 1 },
		num: -1037,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Rayitto
	vaporizacion: {
		shortDesc: "Al entrar pone Extreme Humidity 5 turnos: Fuego y Agua x1.3, quemar y congelar x0.5, peso x1.2...",
		desc: "Al entrar invoca durante 5 turnos un clima de humedad extrema (Extreme Humidity): los ataques de tipo Fuego y " +
			"Agua x1.3; todos los Pokémon pesan x1.2; la probabilidad de quemar y de congelar se reduce a la mitad; Thunder y " +
			"Hurricane tienen 90% de precisión; Hydro Steam recibe un x1.2 extra; Solar Beam pega un 40% menos; Life Dew cura " +
			"1/3 de los PS.",
		name: "Vaporizacion",
		onStart(source) {
			this.field.setWeather('extremehumidity');
		},
		flags: {},
		num: -1039,
		gen: 9,
		isNonstandard: "Custom",
	},
	// ~lmena
	soullinker: {
		shortDesc: "El rival recibe el mismo daño que le hace con sus ataques, y el usuario el que le hace a él.",
		desc: "Encadena su alma a la del rival. Cada golpe de un ataque físico o especial que reciba le hace al atacante el " +
			"mismo daño que le ha hecho, y cada golpe que dé el usuario le quita a él los mismos PS que al rival. Es daño " +
			"reflejado: Magic Guard no lo evita. No actúa si uno de los dos se debilita con el golpe.",
		name: "Soul Linker",
		// Al entrar y cada vez que cambia el rival (la marca se quita sola, ver ssbxsoullink).
		onUpdate(pokemon) {
			if (!pokemon.hp || pokemon.abilityState.ending) return;
			for (const foe of pokemon.foes()) {
				if (foe.hp && !foe.volatiles['ssbxsoullink']) foe.addVolatile('ssbxsoullink', pokemon, this.effect);
			}
		},
		onDamagingHit(damage, target, source, move) {
			soulLink(this, target, source, source, damage, move);
		},
		onSourceDamagingHit(damage, target, source, move) {
			// Con Soul Linker en los dos, cada golpe se refleja una sola vez.
			if (target.hasAbility('soullinker')) return;
			soulLink(this, source, target, source, damage, move);
		},
		onEnd(pokemon) {
			for (const foe of pokemon.foes(true)) {
				if (foe.volatiles['ssbxsoullink']?.source === pokemon) foe.removeVolatile('ssbxsoullink');
			}
		},
		flags: {},
		num: -1040,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Desi Chiquito
	powerofthetide: {
		shortDesc: "Se convierte en tipo Agua. Poison Heal. Las trampas no le hacen daño.",
		desc: "Al entrar, antes que las trampas, el usuario pasa a ser de tipo Agua puro. Si está envenenado recupera 1/8 de " +
			"sus PS máximos cada turno en vez de perderlos (Poison Heal). Las trampas no le hacen daño. Si pierde la " +
			"habilidad o se la anulan, vuelve a su tipo original (y si es Acero, se le va el veneno).",
		name: "Power of the Tide",
		onSwitchInPriority: 2,
		onStart(pokemon) {
			if (pokemon.getTypes().join() === 'Water' || !pokemon.setType('Water')) return;
			this.add('-activate', pokemon, 'ability: Power of the Tide', '[ssbxmsg] tide');
			this.add('-start', pokemon, 'typechange', 'Water');
			this.effectState.tide = true;
		},
		// Al salir del campo también salta onEnd, pero ahí el tipo ya se restaura solo.
		onSwitchOut() {
			this.effectState.tide = false;
		},
		// Se la quitan, cambian o anulan: vuelve a su tipo (si otra cosa no se lo ha cambiado después).
		onEnd(pokemon) {
			if (!this.effectState.tide) return;
			this.effectState.tide = false;
			if (!pokemon.hp || pokemon.getTypes().join() !== 'Water') return;
			const types = pokemon.species.types;
			if (!pokemon.setType(types)) return;
			this.add('-start', pokemon, 'typechange', types.join('/'));
			// Al ser otra vez Acero, el veneno que tuviera deja de afectarle.
			if (['psn', 'tox'].includes(pokemon.status) && !this.dex.getImmunity('psn', types)) pokemon.cureStatus();
		},
		onDamagePriority: 1,
		onDamage(damage, target, source, effect) {
			if (isHazardDamage(effect)) return false;
			if (effect?.id === 'psn' || effect?.id === 'tox') {
				this.heal(target.baseMaxhp / 8);
				return false;
			}
		},
		flags: {},
		num: -1041,
		gen: 9,
		isNonstandard: "Custom",
	},
	// PandaG
	valardohaeris: {
		shortDesc: "Al debilitarse, el siguiente en entrar: cura 25% de PS y su estado, y +1 en su mejor stat.",
		desc: "Cuando se debilita (no al cambiar), el Pokémon que entra en su lugar recupera un 25% de sus PS máximos, se " +
			"cura de cualquier problema de estado y sube 1 nivel su característica más alta (sin contar los PS).",
		name: "Valar Dohaeris",
		onFaint(pokemon) {
			pokemon.side.addSlotCondition(pokemon, 'ssbxvalar', pokemon, this.effect);
		},
		flags: {},
		num: -1044,
		gen: 9,
		isNonstandard: "Custom",
	},
	// MaxiHuenu
	escamaelemental: {
		shortDesc: "Sus ataques de tipo Eléctrico, Fuego y Agua tienen STAB (x1.5).",
		desc: "Los ataques de tipo Eléctrico, Fuego y Agua del usuario hacen un 50% más de daño, como si fueran de su " +
			"mismo tipo.",
		name: "Escama Elemental",
		// La primera vez que la aprovecha en el combate se le pintan las alas (antes de que salga el ataque).
		onBeforeMovePriority: -100,
		onBeforeMove(source, target, move) {
			if (source.m.ssbxScale || move.category === 'Status' || !ELEMENTAL_TYPES.includes(move.type)) return;
			source.m.ssbxScale = true;
			this.add('-activate', source, 'ability: Escama Elemental', '[ssbxmsg] scale');
		},
		onModifySTAB(stab, source, target, move) {
			if (!ELEMENTAL_TYPES.includes(move.type)) return;
			// Si se teracristaliza en uno de los tres, es como teracristalizarse en un tipo propio.
			if (source.terastallized === move.type) return 2;
			if (stab === 1) return 1.5;
		},
		flags: {},
		num: -1045,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Pavo
	predator: {
		shortDesc: "Al entrar, si un rival puede evolucionar o mide 1 m o menos: +1 Atk y +1 Def.",
		desc: "Al entrar al campo, si alguno de los rivales que hay en el campo puede evolucionar o mide 1 metro o menos, " +
			"el usuario sube 1 nivel su Ataque y su Defensa (una sola vez, aunque haya varios).",
		name: "Predator",
		onStart(pokemon) {
			const prey = pokemon.foes().some(foe => foe.hp && (foe.species.nfe || foe.species.heightm <= 1));
			if (prey) this.boost({ atk: 1, def: 1 }, pokemon);
		},
		flags: {},
		num: -1043,
		gen: 9,
		isNonstandard: "Custom",
	},
	// CANCILLER DEL MAL
	snowball: {
		shortDesc: "Al final de cada turno en el campo, +10 a todas sus stats base (máximo 4 veces). Se mantiene al cambiar.",
		desc: "Al final de cada turno que el usuario está en el campo, todas sus stats base (PS incluidos) suben 10 puntos, " +
			"como mucho 4 veces (+40). Si sale, conserva lo que ha subido y sigue sumando cuando vuelve a entrar.",
		name: "Snowball",
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (!pokemon.hp || pokemon.transformed || pokemon.m.ssbxSnowball >= 4) return;
			pokemon.m.ssbxSnowball = (pokemon.m.ssbxSnowball || 0) + 1;
			this.add('-activate', pokemon, 'ability: Snowball', '[ssbxmsg] snowball', `[ssbxlevel] ${pokemon.m.ssbxSnowball}`);
			// Las stats base nuevas las da la regla "SSB X Sets" (rulesets.ts). Aquí se suma la diferencia, sin tocar el tipo ni
			// otros cambios del combate.
			refreshBaseStats(this, pokemon, this.effect);
		},
		flags: { notransform: 1 },
		num: -1042,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Abraham
	downburstsurge: {
		shortDesc: "Al entrar, Campo de Vientos (5 turnos): Volador Def/DefEsp x1.2 y sus ataques Volador no fallan; resto -1/12.",
		desc: "Al entrar crea el Campo de Vientos (vientos extremadamente fuertes) durante 5 turnos (8 con Terrain " +
			"Extender). Es un campo, así que quita el que hubiera, pero afecta a todos (también a los que no tocan el suelo): " +
			"los Pokémon de tipo Volador tienen x1.2 en Defensa y en Defensa Especial, los ataques de tipo Volador no " +
			"fallan, y los Pokémon que no son de tipo Volador pierden 1/12 de sus PS al final de cada turno.",
		name: "Downburst Surge",
		onStart(source) {
			this.field.setTerrain('downburstterrain');
		},
		flags: {},
		num: -1044,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Moreno. Solosis → Duosion → Reuniclus, para siempre (como Power Construct: suma los PS de más).
	enbuscadelaperfeccion: {
		shortDesc: "Solosis evoluciona al golpear con Giga Drain o Parabolic Charge a rivales distintos (máx. 2).",
		desc: "Empieza como Solosis. Al golpear a un rival con Giga Drain o Parabolic Charge evoluciona para siempre a " +
			"Duosion: suma los PS de más (como Power Construct) y gana Magic Guard. Si Duosion golpea a otro rival " +
			"distinto con uno de esos ataques, evoluciona para siempre a Reuniclus: suma los PS de más, mantiene Magic " +
			"Guard, cura un 30% más con sus drenajes (Big Root) y tiene STAB (x1.5) en sus ataques de tipo Eléctrico.",
		name: "En Busca de la Perfeccion",
		onSourceDamagingHit(damage, target, source, move) {
			if (!CELL_MOVES.includes(move.id) || target.isAlly(source)) return;
			const stage = cellStage(source);
			if (stage !== 0 && stage !== 1) return;
			const absorbed: Pokemon[] = (source.m.ssbxCells ||= []);
			// Una absorción por ataque: si Parabolic Charge da a dos rivales a la vez, solo cuenta el primero.
			if (absorbed.includes(target) || absorbed.length > stage) return;
			absorbed.push(target);
		},
		// Al acabar el ataque (ya con lo que ha curado el drenaje).
		onAfterMoveSecondarySelf(source, target, move) {
			const stage = cellStage(source);
			if (!source.hp || (stage !== 0 && stage !== 1) || (source.m.ssbxCells?.length || 0) <= stage) return;
			const forme = CELL_FORMES[stage + 1];
			this.add('-activate', source, 'ability: En Busca de la Perfeccion', `[ssbxmsg] cells${forme.toLowerCase()}`);
			const species = this.dex.deepClone(this.dex.species.get(forme)) as Species;
			(species as any).abilities = { 0: source.getAbility().name };
			source.formeChange(species, this.effect, true);
		},
		// Magic Guard
		onDamage(damage, target, source, effect) {
			if (cellStage(target) < 1 || effect.effectType === 'Move') return;
			if (effect.effectType === 'Ability') this.add('-activate', source, 'ability: ' + effect.name);
			return false;
		},
		// Big Root
		onTryHealPriority: 1,
		onTryHeal(damage, target, source, effect) {
			if (cellStage(target) === 2 && ['drain', 'leechseed', 'ingrain', 'aquaring', 'strengthsap'].includes(effect?.id)) {
				return this.chainModify([5324, 4096]);
			}
		},
		onModifySTAB(stab, source, target, move) {
			if (move.type !== 'Electric' || cellStage(source) !== 2) return;
			if (source.terastallized === 'Electric') return 2;
			if (stab === 1) return 1.5;
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, notransform: 1 },
		num: -1048,
		gen: 9,
		isNonstandard: "Custom",
	},
	// TrollYui. Solo funciona en Cosmoem. La transformación es permanente (se mantiene al cambiar) y conserva esta habilidad.
	astralconversion: {
		shortDesc: "Cosmoem, 1 vez: Solgaleo (sol/arena/humedad) o Lunala (lluvia/nieve/viento); ataca con su mejor stat.",
		desc: "Solo funciona si el Pokémon es Cosmoem. Una vez por combate, si al entrar al campo o mientras está en él hay " +
			"un clima, se transforma para siempre (conservando esta habilidad): en Solgaleo con sol, Sol abrasador, Tormenta " +
			"de arena o Humedad Extrema, y en Lunala con lluvia, Diluvio, November Rain, Granizo/Nieve, Ice Age o Delta " +
			"Stream. Si no hay clima, la segunda vez que entra al campo se transforma igualmente en uno de los dos al azar. " +
			"Ya transformado, sus ataques usan la mayor de sus stats ofensivas (Ataque o Ataque Especial, con sus cambios).",
		name: "Astral Conversion",
		onStart(pokemon) {
			if (pokemon.species.id !== 'cosmoem' || pokemon.m.ssbxAstralDone) return;
			pokemon.m.ssbxAstralEntries = (pokemon.m.ssbxAstralEntries || 0) + 1;
			pokemon.abilityState.ssbxEntering = true;
		},
		// Al acabar la acción (cuando ya han entrado todos o ha terminado el movimiento), con el último clima que haya quedado.
		onUpdate(pokemon) {
			if (pokemon.species.id !== 'cosmoem' || pokemon.m.ssbxAstralDone || !pokemon.hp || !pokemon.isActive) return;
			const entering = pokemon.abilityState.ssbxEntering;
			delete pokemon.abilityState.ssbxEntering;
			const forme = astralForme(this, pokemon);
			if (forme) return astralConvert(this, pokemon, forme);
			if (entering && pokemon.m.ssbxAstralEntries >= 2) astralConvert(this, pokemon, this.sample(['Solgaleo', 'Lunala']));
		},
		onModifyMovePriority: -5,
		onModifyMove(move, pokemon) {
			if (!pokemon.m.ssbxAstralDone || move.category === 'Status') return;
			const atk = pokemon.getStat('atk', false, true);
			const spa = pokemon.getStat('spa', false, true);
			move.overrideOffensiveStat = atk > spa ? 'atk' : 'spa';
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, notransform: 1 },
		num: -1045,
		gen: 9,
		isNonstandard: "Custom",
	},
	// LOLO. Levitate (en isGrounded, scripts.ts) + Intimidate.
	baensesucios: {
		shortDesc: "Levitate + Intimidate.",
		desc: "Tiene a la vez Levitate (inmune a los ataques de tipo Tierra, no toca el suelo) e Intimidate (al entrar baja " +
			"1 nivel el Ataque de los rivales que tiene al lado).",
		name: "Bañense Sucios",
		onStart(pokemon) {
			// Con el efecto de Intimidate, para que Guard Dog, Rattled, Oblivious... reaccionen igual que con Intimidate.
			const intimidate = this.dex.abilities.get('intimidate');
			let activated = false;
			for (const target of pokemon.adjacentFoes()) {
				if (!activated) {
					this.add('-ability', pokemon, 'Bañense Sucios', 'boost');
					activated = true;
				}
				if (target.volatiles['substitute']) {
					this.add('-immune', target);
				} else {
					this.boost({ atk: -1 }, target, pokemon, intimidate, true);
				}
			}
		},
		flags: { breakable: 1 },
		num: -1046,
		gen: 9,
		isNonstandard: "Custom",
	},
	// JuanoBot (Skarmory-Mega). Una Red Card en cada golpe, sin gastarse.
	tarjetaroja: {
		shortDesc: "Cada vez que le golpea un ataque, expulsa al atacante: entra otro Pokémon rival al azar.",
		desc: "Cada vez que recibe el golpe de un ataque y sigue en pie, saca la tarjeta roja: el atacante sale del campo y " +
			"entra otro Pokémon de su equipo al azar, como con Roar. No funciona si al rival no le quedan más Pokémon, contra " +
			"los que no se pueden sacar del campo (Ingrain, Suction Cups, Guard Dog) ni con golpes al sustituto.",
		name: "Tarjeta Roja",
		onAfterMoveSecondary(target, source, move) {
			if (!source || source === target || source.isAlly(target) || !source.hp || !target.hp) return;
			if (!move || move.category === 'Status' || !source.isActive || !this.canSwitch(source.side)) return;
			if (source.forceSwitchFlag || target.forceSwitchFlag || !this.runEvent('DragOut', source, target, move)) return;
			this.add('-activate', target, 'ability: Tarjeta Roja', `[of] ${source}`, '[ssbxmsg] tarjetaroja');
			source.forceSwitchFlag = true;
		},
		flags: {},
		num: -1047,
		gen: 9,
		isNonstandard: "Custom",
	},
	// #Grillo». Era un movimiento y ahora es la habilidad. Iron Valiant es de tipo Luz desde el principio (los tipos de su
	// set, ver sync-cocina.js); la animación sale la primera vez que entra y se queda transformado todo el combate.
	laverdad: {
		shortDesc: "Tipo Luz. Sus ataques Hada: +5 de potencia, tipo Luz e ignoran las habilidades defensivas.",
		name: "La Verdad",
		onStart(pokemon) {
			if (pokemon.m.ssbxTruth) return;
			pokemon.m.ssbxTruth = true;
			this.add('-activate', pokemon, 'ability: La Verdad', '[ssbxmsg] verdad');
		},
		onModifyTypePriority: -1,
		onModifyType(move, pokemon) {
			if (move.type !== 'Fairy' || move.category === 'Status') return;
			move.type = 'Light';
			(move as any).ssbxTruth = true;
		},
		onBasePowerPriority: 23,
		onBasePower(basePower, attacker, defender, move) {
			if ((move as any).ssbxTruth) return basePower + 5;
		},
		onModifyMove(move) {
			if ((move as any).ssbxTruth) move.ignoreAbility = true;
		},
		// No se le puede quitar, cambiar ni anular.
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, cantsuppress: 1 },
		num: -1048,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Mery
	aguapurificadora: {
		shortDesc: "Inmune a los movimientos de tipo Agua. 50% de curarse el estado al final de cada turno.",
		name: "Agua Purificadora",
		onTryHit(target, source, move) {
			if (target === source || move.type !== 'Water') return;
			this.add('-immune', target, '[from] ability: Agua Purificadora');
			return null;
		},
		onResidualOrder: 5,
		onResidualSubOrder: 3,
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.status || !this.randomChance(1, 2)) return;
			this.add('-activate', pokemon, 'ability: Agua Purificadora', '[ssbxmsg] aguapurificadora');
			pokemon.cureStatus();
		},
		flags: { breakable: 1 },
		num: -1049,
		gen: 9,
		isNonstandard: "Custom",
	},
	// %Dipu
	faltaenvidoytruco: {
		shortDesc: "Cada turno tira cartas de espadas (1-33): 18-24 -1 a 2 stats rivales; 25-30 Wish; 31-33 Wish que cura.",
		name: "Falta Envido y Truco",
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			const roll = this.random(1, 34);
			// (En dos líneas: el resultado se escribe cuando ya se han visto las cartas.)
			this.add('-activate', pokemon, 'ability: Falta Envido y Truco', '[ssbxmsg] envido', `[ssbxroll] ${roll}`);
			const result = (msg: string, ...extra: string[]) => {
				this.add('-activate', pokemon, 'move: Falta Envido', `[ssbxmsg] ${msg}`, `[ssbxeffect] ${roll}`, ...extra);
			};
			if (roll <= 17) return result('envidonone');
			if (roll <= 24) {
				const foe = randomFoe(pokemon);
				if (!foe) return result('envidonone');
				result('envidodrop', `[of] ${foe}`);
				if (foe.volatiles['substitute']) {
					this.add('-immune', foe);
					return;
				}
				const stats = (['atk', 'def', 'spa', 'spd', 'spe'] as const).filter(stat => foe.boosts[stat] > -6);
				this.prng.shuffle(stats);
				const boost: SparseBoostsTable = {};
				for (const stat of stats.slice(0, 2)) boost[stat] = -1;
				// (Con this.effect diría que la habilidad es del rival.)
				if (stats.length) this.boost(boost, foe, pokemon, this.dex.conditions.get('faltaenvido'));
				return;
			}
			const wish = this.dex.getActiveMove('wish');
			if (!pokemon.side.addSlotCondition(pokemon, 'wish', pokemon, wish)) return result('envidofail');
			if (roll >= 31) pokemon.side.slotConditions[pokemon.position]['wish'].ssbxBell = true;
			result(roll >= 31 ? 'envidowishbell' : 'envidowish');
		},
		flags: {},
		num: -1050,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Lalo
	worryggius: {
		shortDesc: "Un turno visible y otro invisible: inmune a todos los movimientos, pero hace la mitad de daño.",
		name: "Worryggius",
		// Entra visible, menos si salió con un movimiento de pivote estando visible.
		onStart(pokemon) {
			this.effectState.hidden = !!pokemon.m.ssbxWorry;
			pokemon.m.ssbxWorry = false;
			if (this.effectState.hidden) worryggius(this, pokemon, true);
		},
		onBeforeSwitchOut(pokemon) {
			// (switchFlag es el id del movimiento de pivote; con Eject Button es true y al cambiar a mano, false.)
			pokemon.m.ssbxWorry = typeof pokemon.switchFlag === 'string' && !this.effectState.hidden;
		},
		onSwitchOut() {
			this.effectState.hidden = false;
		},
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			this.effectState.hidden = !this.effectState.hidden;
			worryggius(this, pokemon, this.effectState.hidden);
		},
		onTryHitPriority: 10,
		onTryHit(target, source, move) {
			if (!this.effectState.hidden || target === source) return;
			this.add('-immune', target, '[from] ability: Worryggius');
			return null;
		},
		onModifyDamage(damage, source, target, move) {
			if (this.effectState.hidden) return this.chainModify(0.5);
		},
		// Se la quitan o se la anulan: vuelve a verse.
		onEnd(pokemon) {
			if (!this.effectState.hidden) return;
			this.effectState.hidden = false;
			if (pokemon.hp && pokemon.isActive) worryggius(this, pokemon, false);
		},
		// (Defensiva: la ignoran Espada de Yato, Mold Breaker, Teravolt, La Verdad...)
		flags: { breakable: 1 },
		num: -1051,
		gen: 9,
		isNonstandard: "Custom",
	},
	// woo
	maliciousroots: {
		shortDesc: "Los rivales con un estado alterado quedan sembrados (Leech Seed). No afecta a los de tipo Planta.",
		name: "Malicious Roots",
		// Mira siempre: vale si el rival ya venía con el estado, si se lo ponen ahora o si entra después.
		onUpdate(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			for (const foe of pokemon.foes()) {
				if (!foe.hp || !foe.status || foe.volatiles['leechseed'] || foe.volatiles['substitute'] || foe.hasType('Grass')) continue;
				this.add('-ability', pokemon, 'Malicious Roots');
				foe.addVolatile('leechseed', pokemon, this.effect);
			}
		},
		flags: {},
		num: -1052,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Kjinno. Los golpes que siguen al primero los dibuja el cliente como cabezas de Falinks.
	enotomy: {
		shortDesc: "Sus ataques golpean 5 veces, cada golpe con el 20% de la potencia.",
		name: "Enotomy",
		onPrepareHit(source, target, move) {
			if (move.category === 'Status' || move.multihit || move.flags['noparentalbond'] || move.flags['charge'] ||
				move.flags['futuremove'] || move.isZ || move.isMax || move.callsMove) return;
			move.multihit = 5;
			(move as any).ssbxEnotomy = true;
			if (!target || target.runImmunity(move)) this.add('-activate', source, 'ability: Enotomy', '[ssbxmsg] enotomy');
		},
		onBasePowerPriority: 7,
		onBasePower(basePower, attacker, defender, move) {
			if ((move as any).ssbxEnotomy) return this.chainModify([819, 4096]);
		},
		flags: {},
		num: -1053,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Titi~Wii. Robar el objeto está en knockoff (moves.ts); que funcionen todos, en helpers.ts y scripts.ts.
	cleptomano: {
		shortDesc: "Knock Off siempre potenciado: roba el objeto y lo usa. Hasta 4 distintos; lleno, cambia uno al azar.",
		name: "Cleptomano",
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1 },
		num: -1054,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Heres
	froyugular: {
		shortDesc: "Al recibir un ataque supereficaz o daño de Stealth Rock, su Ataque x2 hasta que cambie.",
		name: "Frío Yugular",
		onDamagingHit(damage, target, source, move) {
			if (!target.hp || this.effectState.cold || target.getMoveHitData(move).typeMod <= 0) return;
			this.effectState.cold = true;
			this.add('-activate', target, 'ability: Frío Yugular', '[ssbxmsg] yugular');
		},
		onDamagePriority: -101,
		onDamage(damage, target, source, effect) {
			if (effect?.id === 'stealthrock' && effect.effectType !== 'Move' && damage > 0) this.effectState.rocks = true;
		},
		// (Cuando ya se ha visto el daño de las rocas, y solo si sigue en pie.)
		onUpdate(pokemon) {
			if (!this.effectState.rocks) return;
			this.effectState.rocks = false;
			if (!pokemon.hp || this.effectState.cold) return;
			this.effectState.cold = true;
			this.add('-activate', pokemon, 'ability: Frío Yugular', '[ssbxmsg] yugular');
		},
		onModifyAtkPriority: 5,
		onModifyAtk() {
			if (this.effectState.cold) return this.chainModify(2);
		},
		// Se la quitan o se la anulan: se le va el aura (al salir del campo se va sola).
		onEnd(pokemon) {
			if (!this.effectState.cold) return;
			this.effectState.cold = false;
			if (pokemon.hp && pokemon.isActive) this.add('-activate', pokemon, 'ability: Frío Yugular', '[silent]', '[ssbxcold] off');
		},
		flags: {},
		num: -1055,
		gen: 9,
		isNonstandard: "Custom",
	},
	// AminitraboTTT
	panchitadahistrica: {
		shortDesc: "Gana las resistencias e inmunidades de Planta y Acero, sin sus debilidades.",
		name: "Panchitada Histórica",
		onStart(pokemon) {
			this.add('-ability', pokemon, 'Panchitada Histórica');
		},
		onEffectiveness(typeMod, target, type, move) {
			// (Se suma una sola vez, con su primer tipo.)
			if (!target || type !== target.getTypes()[0]) return;
			for (const extra of ['Grass', 'Steel']) typeMod += Math.min(0, this.dex.getEffectiveness(move.type, extra));
			return typeMod;
		},
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (target === source) return;
			if ((move.type === 'Poison' && move.category !== 'Status') || move.flags['powder'] || move.id === 'leechseed') {
				this.add('-immune', target, '[from] ability: Panchitada Histórica');
				return null;
			}
		},
		onSetStatus(status, target, source, effect) {
			if (!['psn', 'tox'].includes(status.id) || source?.hasAbility('corrosion')) return;
			if ((effect as Move)?.status) this.add('-immune', target, '[from] ability: Panchitada Histórica');
			return false;
		},
		onTryAddVolatile(status, target, source, effect) {
			// (Los fantasmas de Soul Drain usan el mismo estado, pero no son semillas.)
			if (status.id === 'leechseed' && effect?.id !== 'souldrain') return null;
		},
		onImmunity(type) {
			if (type === 'sandstorm' || type === 'powder') return false;
		},
		flags: { breakable: 1 },
		num: -1057,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Kroevitz: como Power Construct. (El cliente dibuja la esfera oscura con "[ssbxseal]".)
	selloroto: {
		shortDesc: "Hoopa: al final del turno con el 50% de PS o menos, pasa a Hoopa-Unbound y cura un 30%.",
		name: "Sello Roto",
		onStart(pokemon) {
			if (pokemon.species.id === 'hoopa') this.add('-activate', pokemon, 'ability: Sello Roto', '[silent]', '[ssbxseal] on');
		},
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (pokemon.baseSpecies.baseSpecies !== 'Hoopa' || pokemon.transformed || !pokemon.hp) return;
			if (pokemon.species.id === 'hoopaunbound' || pokemon.hp > pokemon.maxhp / 2) return;
			this.add('-activate', pokemon, 'ability: Sello Roto', '[ssbxmsg] seal');
			const species = this.dex.deepClone(this.dex.species.get('Hoopa-Unbound')) as Species;
			(species as any).abilities = { 0: 'Sello Roto' };
			pokemon.formeChange(species, this.effect, true);
			pokemon.formeRegression = true;
			this.heal(pokemon.maxhp * 0.3, pokemon, pokemon, this.effect);
		},
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, cantsuppress: 1 },
		num: -1058,
		gen: 9,
		isNonstandard: "Custom",
	},
	// DorronBot. Lo que se borra de cada ataque está en helpers.ts (whitesnakeStrip).
	whitesnake: {
		shortDesc: "Los ataques que recibe solo hacen el daño de su potencia base: ni efectos, ni críticos, ni varios golpes.",
		name: "Whitesnake",
		onAnyModifyMove(move, source, target) {
			if (move.category === 'Status') return;
			// Los efectos secundarios del propio ataque (King's Rock y Stench añaden los suyos después, con prioridad -1).
			(move as any).ssbxOwnSecondaries = move.secondaries?.slice() || [];
			// Explosion y Self-Destruct debilitan al usuario antes de golpear.
			const holder = this.effectState.target;
			if (move.selfdestruct && target === holder && source !== holder && !source.adjacentAllies().length &&
				source.adjacentFoes().every(foe => foe === holder)) {
				delete move.selfdestruct;
				(move as any).ssbxNoBoom = true;
			}
		},
		onModifySecondaries(secondaries, target, source, move) {
			if (!(move as any).ssbxOnlyDamage) return;
			return secondaries.filter(s => !!s.self || !(move as any).ssbxOwnSecondaries.includes(s));
		},
		onSourceTryHeal(damage, target, source, effect) {
			if (effect?.id === 'drain' && source === this.effectState.target) return false;
		},
		flags: { breakable: 1 },
		num: -1059,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Rebecca. El muro es un Substitute gratis (lo dibuja el cliente con "[ssbxwall]").
	bloodwall: {
		shortDesc: "Al perder un 20% de sus PS por retroceso pone un Substitute gratis. La cuenta sigue al cambiar; con uno puesto, no cuenta.",
		name: "Blood Wall",
		onDamagePriority: -101,
		onDamage(damage, target, source, effect) {
			if (!effect || !damage) return;
			// (Los muros no se acumulan: lo que pierda con uno puesto no cuenta para el siguiente.)
			if (target.volatiles['substitute']) return;
			if (isRecoil(effect, target, source)) target.m.ssbxBlood = (target.m.ssbxBlood || 0) + Math.min(damage, target.hp);
		},
		onUpdate: bloodWall,
		onResidualOrder: 29,
		onResidual: bloodWall,
		flags: {},
		num: -1060,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Scizor Boladao. La transformación (15 turnos) está en lavosAwake y en ssbxlavos, conditions.ts.
	lavosshell: {
		shortDesc: "Intimidate. A los 15 turnos de entrar por primera vez, se vuelve Landorus-Incarnate con Lavos Core.",
		name: "Lavos Shell",
		onStart(pokemon) {
			// Con el efecto de Intimidate, como Bañense Sucios.
			const intimidate = this.dex.abilities.get('intimidate');
			let activated = false;
			for (const target of pokemon.adjacentFoes()) {
				if (!activated) {
					this.add('-ability', pokemon, 'Lavos Shell', 'boost');
					activated = true;
				}
				if (target.volatiles['substitute']) {
					this.add('-immune', target);
				} else {
					this.boost({ atk: -1 }, target, pokemon, intimidate, true);
				}
			}
		},
		flags: {},
		num: -1063,
		gen: 9,
		isNonstandard: "Custom",
	},
	lavoscore: {
		shortDesc: "Todos sus ataques hacen x1.3 de daño.",
		desc: "Lavos Shell se convierte en Lavos Core cuando Landorus se transforma: todos sus ataques hacen x1.3 de daño, como " +
			"con Life Orb pero sin perder vida.",
		name: "Lavos Core",
		onStart(pokemon) {
			this.add('-ability', pokemon, 'Lavos Core');
		},
		onModifyDamage(damage, source, target, move) {
			return this.chainModify([5324, 4096]);
		},
		flags: {},
		num: -1064,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Woo
	seismicsensor: {
		shortDesc: "El turno en que entra, si le dan con un ataque Tierra no recibe daño y se lo devuelve al rival.",
		name: "Seismic Sensor",
		onTryHitPriority: 1,
		onTryHit(target, source, move) {
			if (target === source || move.type !== 'Ground' || move.hasBounced || !target.newlySwitched) return;
			this.add('-activate', target, 'ability: Seismic Sensor', '[ssbxmsg] seismic', `[of] ${source}`, `[ssbxmove] ${move.name}`);
			const newMove = this.dex.getActiveMove(move.id);
			newMove.hasBounced = true;
			newMove.pranksterBoosted = false;
			// (Earthquake y compañía, en dobles, solo a quien atacó.)
			newMove.target = 'normal';
			this.actions.useMove(newMove, target, { target: source });
			return null;
		},
		flags: { breakable: 1 },
		num: -1065,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Miojo
	mrselfdestruct: {
		shortDesc: "Si el rival cambia, sus ataques Normal le golpean antes de que salga, con la mitad de daño.",
		name: "Mr. Self Destruct",
		onBeforeTurn(pokemon) {
			pokemon.addVolatile('ssbxselfdestruct');
		},
		onModifyMove(move, source, target) {
			if (!source.volatiles['ssbxselfdestruct']?.chasing) return;
			(move as any).ssbxChase = true;
			move.accuracy = true;
			move.tracksTarget = true;
		},
		onModifyDamage(damage, source, target, move) {
			if ((move as any).ssbxChase) return this.chainModify(0.5);
		},
		flags: {},
		num: -1061,
		gen: 9,
		isNonstandard: "Custom",
	},
	// AdrielDX. El cliente pinta el cuerpo de Dragapult del tipo que tenga.
	colormatch: {
		shortDesc: "Cada turno es del tipo de uno de sus ataques. Si usa ese tipo: +1 al azar, Clear Body y Comatose; si no, -1.",
		name: "Color Match",
		onBeforeTurn(pokemon) {
			if (!pokemon.hp || pokemon.terastallized || this.queue.willSwitch(pokemon)) return;
			const types = pokemon.moveSlots.map(slot => this.dex.moves.get(slot.id).type).filter(type => type !== '???');
			if (!types.length) return;
			const type = this.sample(types);
			if (!pokemon.setType(type)) return;
			this.add('-start', pokemon, 'typechange', type, '[from] ability: Color Match');
		},
		onAfterMove(pokemon, target, move) {
			if (!pokemon.hp || !pokemon.isActive) return;
			const match = pokemon.hasType(move.type);
			const stats = (['atk', 'def', 'spd', 'spe'] as const).filter(stat => (match ? pokemon.boosts[stat] < 6 : pokemon.boosts[stat] > -6));
			this.add('-activate', pokemon, 'ability: Color Match', `[ssbxmsg] ${match ? 'colormatch' : 'colormiss'}`);
			if (match) pokemon.addVolatile('ssbxcolormatch');
			if (stats.length) this.boost({ [this.sample(stats)]: match ? 1 : -1 }, pokemon, pokemon, null, true);
		},
		flags: {},
		num: -1062,
		gen: 9,
		isNonstandard: "Custom",
	},
	// JuanS13. Lo que deja sin efecto está en helpers.ts (CETERIS_FIELD y CETERIS_SIDE) y scripts.ts.
	ceterisparibus: {
		shortDesc: "En el campo: los cambios de stats, campos, Rooms y pantallas se ignoran. Climas y trampas, no.",
		name: "Ceteris Paribus",
		onSwitchInPriority: 3,
		onStart(pokemon) {
			this.add('-activate', pokemon, 'ability: Ceteris Paribus', '[ssbxmsg] ceteris');
			// Quark Drive, Mimicry, los que dependen del campo...: como si no hubiera.
			if (this.field.terrain) this.eachEvent('TerrainChange');
		},
		onAnyModifyBoost(boosts) {
			let i: BoostID;
			for (i in boosts) boosts[i] = 0;
		},
		onEnd(pokemon) {
			if (pokemon.abilityState.ending) return;
			pokemon.abilityState.ending = true;
			this.add('-activate', pokemon, 'ability: Ceteris Paribus', '[ssbxmsg] ceterisend');
			if (this.field.terrain) this.eachEvent('TerrainChange');
		},
		flags: {},
		num: -1056,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Cloud ☁️. Lo que pasa al debilitar está en rulesets.ts (sigue aunque ya tenga otra habilidad).
	thesituation: {
		shortDesc: "Al debilitar: roba la habilidad y +10% a sus ataques. En dobles, los de al lado pierden un 10%.",
		name: "The Situation",
		flags: { failroleplay: 1, noreceiver: 1, noentrain: 1, notrace: 1, failskillswap: 1, notransform: 1 },
		num: -1057,
		gen: 9,
		isNonstandard: "Custom",
	},
	// El Campo de Vientos (Downburst Surge) también activa Wind Rider, como Tailwind: al ponerse y al entrar con él puesto.
	windrider: {
		inherit: true,
		shortDesc: "+1 Atk si le da un ataque de viento o empieza Tailwind o el Campo de Vientos. Inmune al viento.",
		desc: "Sube 1 nivel su Ataque al recibir un ataque de viento (es inmune a ellos), al empezar Tailwind en su lado, al " +
			"ponerse el Campo de Vientos (Downburst Surge) y al entrar con cualquiera de los dos puesto.",
		onStart(pokemon) {
			const wind = this.field.isTerrain('downburstterrain') && !pokemon.abilityState.ssbxWindField;
			if (wind) pokemon.abilityState.ssbxWindField = true;
			if (wind || (pokemon.side.sideConditions['tailwind'] && !ceterisBlocks(this, 'tailwind'))) this.boost({ atk: 1 }, pokemon, pokemon);
		},
		onTerrainChange(pokemon) {
			const wind = this.field.isTerrain('downburstterrain');
			// (Si el campo se pone al entrar a la vez que él, no lo activa otra vez en onStart.)
			pokemon.abilityState.ssbxWindField = wind;
			if (wind) this.boost({ atk: 1 }, pokemon, pokemon);
		},
	},
	// Mimicry (Wamr) también cambia con los campos de SSB X, como Terrain Pulse: Eclipse Siniestro, Soul Terrain Fantasma,
	// de Vientos Volador.
	mimicry: {
		inherit: true,
		onTerrainChange(pokemon) {
			const type = this.field.isTerrain('eclipseterrain') ? 'Dark' : this.field.isTerrain('soulterrain') ? 'Ghost' :
				this.field.isTerrain('downburstterrain') ? 'Flying' : '';
			if (!type) {
				(BaseAbilities.mimicry as any).onTerrainChange.call(this, pokemon);
				return;
			}
			if (pokemon.getTypes().join() === type || !pokemon.setType(type)) return;
			this.add('-start', pokemon, 'typechange', type, '[from] ability: Mimicry');
		},
	},
	// Los climas primigenios se pueden sustituir también por Ice Age (y no por November Rain).
	desolateland: {
		inherit: true,
		onAnySetWeather(target, source, weather) {
			if (primalBlocks(this, 'desolateland', source, weather)) return false;
		},
	},
	primordialsea: {
		inherit: true,
		onAnySetWeather(target, source, weather) {
			if (primalBlocks(this, 'primordialsea', source, weather)) return false;
		},
	},
	deltastream: {
		inherit: true,
		onAnySetWeather(target, source, weather) {
			if (primalBlocks(this, 'deltastream', source, weather)) return false;
		},
	},
	// Neutralizing Gas también acaba con los climas y campos de las habilidades custom (y cuenta con Chiqui Tapia).
	neutralizinggas: {
		inherit: true,
		onSwitchIn(pokemon) {
			gasSwitchIn(this, pokemon);
		},
		onEnd(source) {
			gasEnd(this, source);
		},
	},
	// LongSpirit
	goldexperience: {
		shortDesc: "Recupera 1/16 de sus PS al final de cada turno y un 20% al salir del campo.",
		desc: "Como unos Leftovers incorporados (recupera 1/16 de sus PS máximos al final de cada turno, además de su " +
			"objeto) y un Regenerator pequeño: al salir del campo recupera un 20% de sus PS máximos.",
		name: "Gold Experience",
		onResidualOrder: 5,
		onResidualSubOrder: 4,
		onResidual(pokemon) {
			this.heal(pokemon.baseMaxhp / 16);
		},
		onSwitchOut(pokemon) {
			ssbxExitHeal(this, pokemon, pokemon.baseMaxhp / 5, 'Gold Experience');
		},
		flags: {},
		num: -1038,
		gen: 9,
		isNonstandard: "Custom",
	},
	// ZeusCTM!
	espadadeyato: {
		shortDesc: "Sus ataques físicos ignoran pantallas, Protect, habilidades y stats del rival. x2 a Fantasma.",
		desc: "Los ataques físicos del usuario ignoran Reflect y Aurora Veil, Protect y los movimientos parecidos (sin sufrir " +
			"lo que hacen al contacto), las habilidades defensivas del rival y sus cambios de Defensa y evasión. Además, son " +
			"supereficaces (x2) contra el tipo Fantasma; si el rival tiene otro tipo, se multiplica como siempre.",
		name: "Espada de Yato",
		onStart(pokemon) {
			this.add('-ability', pokemon, 'Espada de Yato');
		},
		onModifyMovePriority: -5,
		onModifyMove(move) {
			if (move.category !== 'Physical') return;
			(move as any).ssbxYato = true; // (pantallas en moves.ts; Prism Armor, Shadow Shield y Antiheroe aquí)
			move.ignoreAbility = true;
			move.ignoreDefensive = true;
			move.ignoreEvasion = true;
			delete move.flags['protect'];
			// Normal y Lucha también le dan al tipo Fantasma.
			if (!move.ignoreImmunity) move.ignoreImmunity = {};
			if (move.ignoreImmunity !== true) {
				move.ignoreImmunity['Normal'] = true;
				move.ignoreImmunity['Fighting'] = true;
			}
		},
		onAnyEffectiveness(typeMod, target, type, move) {
			if (type === 'Ghost' && (move as any).ssbxYato && this.activePokemon === this.effectState.target) return 1;
		},
		flags: {},
		num: -1039,
		gen: 9,
		isNonstandard: "Custom",
	},
	prismarmor: {
		inherit: true,
		onSourceModifyDamage(damage, source, target, move) {
			if (yatoIgnores(target, move)) return;
			return (BaseAbilities.prismarmor as any).onSourceModifyDamage.call(this, damage, source, target, move);
		},
	},
	shadowshield: {
		inherit: true,
		onSourceModifyDamage(damage, source, target, move) {
			if (yatoIgnores(target, move)) return;
			return (BaseAbilities.shadowshield as any).onSourceModifyDamage.call(this, damage, source, target, move);
		},
	},
	// Regenerator como en Champions: se ve la vida que gana antes de salir. (Con Soul Terrain hace daño en vez de curar.)
	regenerator: {
		inherit: true,
		onSwitchOut(pokemon) {
			ssbxExitHeal(this, pokemon, pokemon.baseMaxhp / 3, 'Regenerator');
		},
	},
	// StevenCox: en SSB X Battle Bond funciona en Greninja-Mega (además de en Greninja con Battle Bond).
	battlebond: {
		inherit: true,
		shortDesc: "Greninja-Mega: al debilitar a un rival con un ataque, +1 Atk, SpA y Vel (una vez por combate).",
		onSourceAfterFaint(length, target, source, effect) {
			if (source.bondTriggered) return;
			if (effect?.effectType !== 'Move') return;
			if (!['greninjabond', 'greninjamega'].includes(source.species.id)) return;
			if (!source.hp || source.transformed || !source.side.foePokemonLeft()) return;
			this.add('-activate', source, 'ability: Battle Bond');
			this.boost({ atk: 1, spa: 1, spe: 1 }, source, source, this.effect);
			source.bondTriggered = true;
		},
	},
};
