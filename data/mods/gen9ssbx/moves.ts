// Movimientos custom de SSB X. Uno por set, con el nombre del dueño encima.
// Tipo, categoría, potencia, PP, precisión y flags salen del formulario de La cocina (los PP ya son los finales).
import { Moves as BaseMoves } from '../../moves';
import { BAG_MAX, bagExtras, ceterisActive, fullBag, showBag, syncBag } from './helpers';
import { executorReady, ssbxDirectHeal, ssbxRefusesHeal } from './conditions';

const WEATHERS = ['sunnyday', 'raindance', 'sandstorm', 'snowscape'];
const TERRAINS = ['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain'];
/** Mayonaka Heart Tune (Wamr): los 4 campos normales y los de SSB X (Eclipse, Soul Terrain y de Vientos). */
const HEART_TUNE_TERRAINS = [...TERRAINS, 'eclipseterrain', 'soulterrain', 'downburstterrain'];

/** Trampas de rocas custom: Rocas Ardientes (Burning Rock) y Rocas Eléctricas (Electrodynamics). */
const SSBX_ROCKS: [string, string][] = [['burningrocks', 'Burning Rocks'], ['electricrocks', 'Electric Rocks']];
/** Las rocas custom también se quitan con Rapid Spin, Mortal Spin, Defog y Tidy Up. */
function removeBurningRocks(battle: Battle, side: Side, ...from: string[]) {
	let removed = false;
	for (const [id, name] of SSBX_ROCKS) {
		if (!side.removeSideCondition(id)) continue;
		battle.add('-sideend', side, name, ...from);
		removed = true;
	}
	return removed;
}
/** Todas las trampas, también las custom (las quitan Sweep Up y Nuh-Huh). */
const SSBX_HAZARDS = ['spikes', 'toxicspikes', 'stealthrock', 'stickyweb', 'gmaxsteelsurge', ...SSBX_ROCKS.map(([id]) => id)];
/** Capas de trampas de un lado: cada capa de Spikes y de Toxic Spikes cuenta por separado. */
function hazardLayers(side: Side) {
	let layers = 0;
	for (const id of SSBX_HAZARDS) {
		const state = side.sideConditions[id];
		if (state) layers += state.layers || 1;
	}
	return layers;
}
/** Quita esas condiciones de un lado con su "-sideend". Devuelve si ha quitado alguna. */
function removeSideConditions(battle: Battle, side: Side, ids: string[], ...from: string[]) {
	let removed = false;
	for (const id of ids) {
		if (!side.removeSideCondition(id)) continue;
		// Las pantallas, Safeguard y Mist ya dicen que se acaban (como con Defog).
		const condition = battle.dex.conditions.get(id);
		if (!(condition as AnyObject).onSideEnd) battle.add('-sideend', side, condition.name, ...from);
		removed = true;
	}
	return removed;
}

/** Pressurized Steam (Fran): al golpear, limpia las trampas del lado del usuario y las pantallas del rival. */
function steamClean(battle: Battle, target: Pokemon, source: Pokemon, move: ActiveMove) {
	const from = [`[from] move: ${move.name}`, `[of] ${source}`];
	removeSideConditions(battle, source.side, SSBX_HAZARDS, ...from);
	if (target.side !== source.side) removeSideConditions(battle, target.side, ['reflect', 'lightscreen', 'auroraveil'], ...from);
}

/** Drive Check (Flowey): cada tirada tiene un 10% de cada efecto y un 60% de que no salga nada. */
const DRIVE_TRIGGERS = ['critical', 'draw', 'heal', 'stand'];
/** Hace las dos tiradas y las enseña (la carta). Un efecto repetido solo cuenta una vez. */
function driveCheck(battle: Battle, pokemon: Pokemon) {
	const rolls = [0, 1].map(() => DRIVE_TRIGGERS[battle.random(10)] || 'none');
	const triggers = rolls.filter((roll, i) => roll !== 'none' && rolls.indexOf(roll) === i);
	// (En dos líneas: el resultado se escribe cuando la carta ha terminado de girar.)
	const texts = triggers.length ? triggers.map(t => `drive${t}`) : ['drivenone'];
	battle.add('-activate', pokemon, 'move: Drive Check', '[ssbxmsg] drivecheck', `[ssbxroll] ${rolls.join(',')}`);
	battle.add('-activate', pokemon, 'move: Drive Check', `[ssbxmsg] ${texts.join(',')}`);
	return triggers;
}

/** Triple Ejecutor (R.para ti): pega dos veces (la mitad cada una) a quien aguantaría el golpe. */
const executesTwice = (target: Pokemon | null) => !!target &&
	(!!target.volatiles['substitute'] || target.hasAbility('sturdy') || target.hasItem(['focussash', 'focusband']));
/** Protect y los que bloquean igual un ataque (Detect usa el de Protect). */
const PROTECTIONS = [
	'protect', 'banefulbunker', 'burningbulwark', 'kingsshield', 'spikyshield', 'silktrap', 'obstruct', 'maxguard',
];
/** Movimientos de dos turnos: cargan, obligan a recargar o a repetirlos (Outrage, Rollout, Uproar, Bide...). */
function ssbxMultiTurn(move: Move) {
	return !!(move.flags['charge'] || move.flags['recharge'] || move.self?.volatileStatus === 'lockedmove' ||
		['rollout', 'iceball', 'uproar', 'bide'].includes(move.id));
}

/**
 * Switching Jail (ExcaEmeBe): bloquea todos los movimientos de pivote, los que hacen cambiar al usuario (U-turn, Volt
 * Switch, Flip Turn, Teleport, Baton Pass, Parting Shot, Shed Tail, Chilly Reception y los custom que lo hagan).
 */
const isPivotMove = (battle: Battle, id: string) => !!battle.dex.moves.get(id).selfSwitch;

/** Papa Caliente (Platanomajoncho): pasa la patata (con los turnos que le quedaban) de un Pokémon a otro. */
function passPotato(battle: Battle, from: Pokemon, to: Pokemon, move: ActiveMove) {
	const state = from.volatiles['papacaliente'];
	if (!state || (move as any).ssbxPotatoPassed || !to.hp || to === from || to.volatiles['papacaliente']) return;
	(move as any).ssbxPotatoPassed = true;
	battle.add('-activate', from, 'move: Papa Caliente', '[ssbxmsg] potatopass', `[of] ${to}`);
	const { time, source } = state;
	from.removeVolatile('papacaliente');
	(battle as any).ssbxPotatoTime = time;
	to.addVolatile('papacaliente', source);
	(battle as any).ssbxPotatoTime = 0;
}
/** La patata explota: 25% de los PS máximos y 50% de quemar (también a los de tipo Fuego). */
function potatoBoom(battle: Battle, pokemon: Pokemon) {
	const state = pokemon.volatiles['papacaliente'];
	if (!state) return;
	const source = state.source;
	pokemon.removeVolatile('papacaliente');
	battle.add('-activate', pokemon, 'move: Papa Caliente', '[ssbxmsg] potatoboom');
	const effect = battle.dex.conditions.get('papacaliente');
	battle.damage(pokemon.baseMaxhp / 4, pokemon, source, effect);
	if (pokemon.hp && !pokemon.status && battle.randomChance(1, 2)) pokemon.setStatus('brn', source, effect, true);
}

/**
 * The Fool (Dorriggy): Spikes, Toxic Spikes y Sticky Web no le afectan, como a un Pokémon volador (Stealth Rock y el
 * resto de rocas sí). Solo avisa si la trampa le habría hecho algo.
 */
function foolAvoids(battle: Battle, pokemon: Pokemon, hazard: 'spikes' | 'toxicspikes' | 'stickyweb') {
	if (!pokemon.hasAbility('thefool') || !pokemon.isGrounded()) return false;
	// Un tipo Veneno en el suelo absorbería las Toxic Spikes; flotando, no las toca (sin aviso: no le libra de nada).
	if (hazard === 'toxicspikes' && pokemon.hasType('Poison')) return true;
	if (pokemon.hasItem('heavydutyboots') || (hazard === 'toxicspikes' && pokemon.hasType('Steel'))) return false;
	battle.add('-activate', pokemon, 'ability: The Fool', `[ssbxmsg] fool${hazard}`);
	return true;
}

/** 1000 Goles (LunaSnow): como Stored Power (20 + 20 por cada subida), con un máximo de 160. */
const GOLES_MAX = 160;

/** Moon On Glacial River (Vistar): si a su equipo no le queda nadie más. */
const lastOneLeft = (pokemon: Pokemon) => !pokemon.side.pokemon.some(p => p !== pokemon && !p.fainted && p.hp);
/** Lo que pagará el siguiente aliado que entre: 1/3 de sus PS, o 2/3 si es el segundo turno seguido que lo usa. */
function glacialCost(battle: Battle, pokemon: Pokemon) {
	const again = !!pokemon.volatiles['ssbxglacial'];
	const old = pokemon.side.sideConditions['ssbxglacialdebt'];
	// (Con Magic Guard por medio puede quedar algo pendiente de otro: se suma.)
	const layers = again || (old && old.source !== pokemon) ? 2 : 1;
	if (!old) pokemon.side.addSideCondition('ssbxglacialdebt', pokemon);
	const debt = pokemon.side.sideConditions['ssbxglacialdebt'];
	if (!debt) return;
	debt.source = pokemon;
	debt.layers = layers;
	pokemon.addVolatile('ssbxglacial');
	battle.add('-activate', pokemon, 'move: Moon On Glacial River', `[ssbxmsg] glacial${layers}`, `[ssbxdebt] ${layers}`);
}

/**
 * Imaginary Technique: Purple (Z de Infinity, Roren): borra todo lo que hay en el campo de los dos lados (climas,
 * campos, Trick Room y demás, trampas, pantallas, Tailwind...), los objetos y los cambios de stats de los Pokémon en
 * el campo, y deja el Vacío Púrpura (4 turnos contando este: no se puede poner nada; ver scripts.ts).
 */
function purpleVoid(battle: Battle, source: Pokemon, move: ActiveMove) {
	if ((move as any).ssbxVoidDone) return;
	(move as any).ssbxVoidDone = true;
	const from = `[from] move: ${move.name}`;
	battle.add('-activate', source, `move: ${move.name}`, '[ssbxmsg] purplevoid');
	battle.field.clearWeather();
	battle.field.clearTerrain();
	for (const id of Object.keys(battle.field.pseudoWeather)) {
		// Las reglas del formato (Sleep Clause, SSB X Sets...) también se guardan aquí: esas no se tocan.
		const effectType = battle.dex.conditions.get(id).effectType as string;
		if (effectType !== 'Rule' && effectType !== 'Format') battle.field.removePseudoWeather(id);
	}
	for (const side of battle.sides) {
		// Las condiciones internas de SSB X (daño pendiente de Transfixión...) no son algo puesto en el campo.
		removeSideConditions(battle, side, Object.keys(side.sideConditions).filter(id => !id.startsWith('ssbx')), from);
	}
	for (const pokemon of battle.getAllActive()) {
		// (Cleptomano: también los que lleva guardados.)
		for (const id of bagExtras(pokemon).splice(0)) battle.add('-enditem', pokemon, battle.dex.items.get(id).name, from);
		if (!pokemon.item) continue;
		const item = pokemon.getItem();
		if (pokemon.setItem('')) battle.add('-enditem', pokemon, item.name, from);
	}
	battle.add('-clearallboost');
	for (const pokemon of battle.getAllActive()) pokemon.clearBoosts();
	battle.field.addPseudoWeather('purplevoid', source, move);
}

/**
 * Furioso (francofrancofranco): una vez por combate, y solo con el resto de movimientos ya usados en algún momento del
 * combate, aunque se haya cambiado entre medias (los apunta deductPP, en scripts.ts).
 */
function canFurioso(pokemon: Pokemon) {
	if (pokemon.m.ssbxFuriosoDone || !pokemon.moveSlots.some(slot => slot.id === 'furioso')) return false;
	const others = pokemon.moveSlots.filter(slot => slot.id !== 'furioso');
	return !!others.length && others.every(slot => pokemon.m.ssbxUsedMoves?.includes(slot.id));
}

/** Draconids' Fervent Wish (francofrancofranco): ataques que mejoran al megaevolucionar. */
const DRACONIDS_UPGRADES: { [id: string]: string } = {
	peck: 'dragonascent', flamewheel: 'vcreate', tackle: 'extremespeed', bulldoze: 'earthquake',
};
/**
 * Draconids' Fervent Wish: cuenta las curaciones de Wish (hacen falta 2) y de Healing Wish / Lunar Dance (basta 1)
 * que han funcionado (salen en el registro). Al llegar, megaevoluciona y mejora sus ataques.
 */
export function ssbxFerventWish(battle: Battle, pokemon: Pokemon, kind: 'wish' | 'healingwish') {
	if (!pokemon.hp || !pokemon.isActive || pokemon.m.ssbxDraconidsDone) return;
	if (!pokemon.hasAbility('draconidsferventwish')) return;
	pokemon.m.ssbxDraconids = (pokemon.m.ssbxDraconids || 0) + (kind === 'wish' ? 1 : 2);
	if (pokemon.m.ssbxDraconids < 2) {
		battle.add('-activate', pokemon, "ability: Draconids' Fervent Wish", '[ssbxmsg] wishcount');
		return;
	}
	pokemon.m.ssbxDraconidsDone = true;
	battle.add('-activate', pokemon, "ability: Draconids' Fervent Wish", '[ssbxmsg] wishmega');
	const mega = battle.dex.species.get('Rayquaza-Mega');
	if (pokemon.species.id === 'rayquaza') {
		pokemon.formeChange(mega, battle.dex.abilities.get('draconidsferventwish'), true);
	}
	// Ataques mejorados (también los de base, para que se mantengan al cambiar). Los PP se conservan en proporción.
	const renamed: { [from: string]: string } = {};
	for (const slots of [pokemon.moveSlots, pokemon.baseMoveSlots]) {
		for (const [i, slot] of slots.entries()) {
			const to = DRACONIDS_UPGRADES[slot.id];
			if (!to) continue;
			const move = battle.dex.moves.get(to);
			const maxpp = slot.maxpp === 1 ? 1 : (move.noPPBoosts ? move.pp : move.pp * 8 / 5);
			const pp = slot.maxpp ? Math.ceil(maxpp * slot.pp / slot.maxpp) : maxpp;
			slots[i] = { ...slot, move: move.name, id: move.id, pp, maxpp };
			renamed[slot.id] = move.id;
		}
	}
	// Si estaba bloqueado en uno (Choice, Encore, Disable), pasa a ser el mejorado.
	for (const volatile of ['choicelock', 'encore', 'disable']) {
		const state = pokemon.volatiles[volatile];
		if (state?.move && renamed[state.move]) state.move = renamed[state.move];
	}
	if (pokemon.lastMove && renamed[pokemon.lastMove.id]) pokemon.lastMove = battle.dex.getActiveMove(renamed[pokemon.lastMove.id]);
}

/** Electrodynamics (Music): el tipo secundario del usuario pasa a ser Eléctrico (Aurorus: Roca/Eléctrico) para siempre. */
function electrodynamicsType(battle: Battle, source: Pokemon) {
	if (!source.hp || source.terastallized) return;
	const types = source.getTypes(true);
	const next = types[0] === 'Electric' || types[0] === '???' ? ['Electric'] : [types[0], 'Electric'];
	if (next.join('/') === types.join('/') || !source.setType(next)) return;
	// Lo aplica de nuevo la regla "SSB X Sets" cada vez que vuelve a entrar.
	source.m.ssbxTypes = next;
	battle.add('-start', source, 'typechange', next.join('/'), '[from] move: Electrodynamics');
}

/** Volcanic Power (Volcan): pasa a ser [su primer tipo]/Tierra y resiste el Agua mientras siga en el campo. */
function volcanicPower(battle: Battle, source: Pokemon) {
	if (!source.hp || source.volatiles['ssbxvolcanic']) return;
	source.addVolatile('ssbxvolcanic');
	if (source.terastallized) return;
	const types = source.getTypes(true);
	const next = types[0] === 'Ground' || types[0] === '???' ? ['Ground'] : [types[0], 'Ground'];
	if (next.join('/') === types.join('/') || !source.setType(next)) return;
	battle.add('-start', source, 'typechange', next.join('/'), '[from] move: Volcanic Power');
}

export const Moves: import('../../../sim/dex-moves').ModdedMoveDataTable = {
	// Totogito45
	newworld: {
		num: -2001,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "New World",
		shortDesc: "Clima aleatorio, terreno aleatorio, Gravity y Trick Room.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { metronome: 1 },
		// Animación propia en el cliente (battle-animations-moves.ts).
		onHitField(target, source, move) {
			this.field.setWeather(this.sample(WEATHERS), source, move);
			this.field.setTerrain(this.sample(TERRAINS), source, move);
			// "Genera" Gravity y Trick Room: si ya están, se quedan (Trick Room normal se quitaría al repetirlo).
			if (!this.field.pseudoWeather['gravity']) this.field.addPseudoWeather('gravity', source, move);
			if (!this.field.pseudoWeather['trickroom']) this.field.addPseudoWeather('trickroom', source, move);
		},
		target: "all",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Jozar
	patitamaosa: {
		num: -2002,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Patita Mañosa",
		shortDesc: "Usa un movimiento custom aleatorio de un compañero (aunque esté debilitado), con su Atk/SpA.",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { failencore: 1, nosleeptalk: 1, noassist: 1, failcopycat: 1, failmimic: 1, failinstruct: 1 },
		onHit(pokemon) {
			const options: { id: ID, owner: Pokemon }[] = [];
			for (const ally of pokemon.side.pokemon) {
				if (ally === pokemon) continue;
				for (const slot of ally.baseMoveSlots) {
					const move = this.dex.moves.get(slot.id);
					if (move.isNonstandard === 'Custom' && move.id !== 'patitamaosa' && move.id !== 'cucharas') {
						options.push({ id: move.id, owner: ally });
					}
				}
			}
			if (!options.length) return false;
			const choice = this.sample(options);
			const move = this.dex.getActiveMove(choice.id);
			(move as any).ssbxOwner = choice.owner;
			pokemon.addVolatile('ssbxborrowedstat');
			this.actions.useMove(move, pokemon);
			pokemon.removeVolatile('ssbxborrowedstat');
		},
		callsMove: true,
		target: "self",
		type: "Grass",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Kroevitz. "[ssbxrings]" le dice al cliente cuándo quitar los anillos.
	espejodeanillos: {
		num: -2050,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Espejo de Anillos",
		shortDesc: "Usa el movimiento custom de un rival vivo al azar. Si no tiene, ataque aleatorio de 80 BP.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { failencore: 1, nosleeptalk: 1, noassist: 1, failcopycat: 1, failmimic: 1, failinstruct: 1 },
		onHit(pokemon) {
			const rivals: Pokemon[] = [];
			for (const side of this.sides) {
				if (side === pokemon.side || side === pokemon.side.allySide) continue;
				rivals.push(...side.pokemon.filter(p => !p.fainted && p.hp));
			}
			if (!rivals.length) return false;
			const chosen = this.sample(rivals);
			// (El suyo propio, en otro Hoopa, no se copia: no acabaría nunca.)
			const custom = chosen.baseMoveSlots.map(slot => this.dex.moves.get(slot.id))
				.filter(move => move.isNonstandard === 'Custom' && !['espejodeanillos', 'cucharas'].includes(move.id));
			let move: ActiveMove;
			if (custom.length) {
				move = this.dex.getActiveMove(this.sample(custom).id);
				this.add('-activate', pokemon, 'move: Espejo de Anillos', '[ssbxmsg] mirror', `[ssbxeffect] ${chosen.name}`,
					`[ssbxmove] ${move.name}`);
			} else {
				move = this.dex.getActiveMove('disparodelportal');
				move.type = this.sample(this.dex.types.names().filter(type => !['Stellar', 'Light'].includes(type)));
				move.category = this.sample(['Physical', 'Special']);
				this.add('-activate', pokemon, 'move: Espejo de Anillos', '[ssbxmsg] mirrorshot', `[ssbxeffect] ${chosen.name}`,
					`[ssbxmove] ${move.type}`, `[ssbxshot] ${move.type},${move.category}`);
			}
			this.actions.useMove(move, pokemon);
			this.add('-activate', pokemon, 'move: Espejo de Anillos', '[silent]', '[ssbxrings] off');
		},
		callsMove: true,
		target: "self",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// El ataque de Espejo de Anillos cuando no hay nada que copiar (tipo y categoría los pone él). No lo lleva ningún set.
	disparodelportal: {
		num: -2102,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Disparo del Portal",
		shortDesc: "El ataque aleatorio de Espejo de Anillos: tipo y categoría al azar.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, failencore: 1, nosleeptalk: 1, noassist: 1, failcopycat: 1, failmimic: 1, failinstruct: 1 },
		target: "normal",
		type: "Normal",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Claude. (Sin la tilde de "Razón", que toID quita: tienestodalarazn.)
	tienestodalarazn: {
		num: -2052,
		accuracy: 100,
		basePower: 50,
		category: "Special",
		name: "Tienes Toda la Razón",
		shortDesc: "Quita los hazards de tu lado. Si el rival le ha golpeado este turno, le baja 1 la stat con la que atacó.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, sound: 1, bypasssub: 1 },
		onHit(target, source, move) {
			const mistakes = SSBX_HAZARDS.filter(id => source.side.sideConditions[id]);
			if (mistakes.length) {
				const names = mistakes.map(id => this.dex.conditions.get(id).name).join(', ');
				this.add('-activate', source, `move: ${move.name}`, '[ssbxmsg] razon', `[ssbxeffect] ${names}`);
				removeSideConditions(this, source.side, mistakes, `[from] move: ${move.name}`, `[of] ${source}`);
			}
			const hit = source.attackedBy.filter(a => a.source === target && a.thisTurn && a.damage > 0).pop();
			if (!hit || !target.hp) return;
			// (La categoría con la que salió: Photon Geyser, Tera Blast... la cambian.)
			const last = target.lastMoveUsed;
			const used = last && last.id === hit.move ? last : this.dex.moves.get(hit.move);
			this.boost({ [used.category === 'Special' ? 'spa' : 'atk']: -1 }, target, source, move);
		},
		target: "normal",
		type: "Electric",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Rafaxsg
	flood: {
		num: -2051,
		accuracy: 95,
		basePower: 90,
		category: "Special",
		name: "Flood",
		shortDesc: "Supereficaz contra Planta. Golpea a todos los rivales y los deja mojados 3 turnos: los ataques Eléctricos les hacen x1.5.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Grass') return 1;
		},
		secondary: { chance: 100, volatileStatus: 'ssbxwet' },
		target: "allAdjacentFoes",
		type: "Water",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ddex
	bugtaser: {
		num: -2053,
		accuracy: 100,
		basePower: 95,
		category: "Physical",
		name: "Bug Taser",
		shortDesc: "Prioridad +2. Baja 1 todas las stats del rival. Solo funciona el primer turno. Atraviesa Protect.",
		desc: "Prioridad +2. Baja un nivel el Ataque, la Defensa, el Ataque Especial, la Defensa Especial y la Velocidad del " +
			"rival. Falla si no es el primer turno del usuario en el campo. Golpea aunque el rival se proteja.",
		pp: 16,
		noPPBoosts: true,
		priority: 2,
		// (Sin la marca "protect": atraviesa las protecciones.)
		flags: { mirror: 1 },
		onTry(source) {
			if (source.activeMoveActions > 1) {
				this.hint("Bug Taser only works on your first turn out.");
				return false;
			}
		},
		secondary: { chance: 100, boosts: { atk: -1, def: -1, spa: -1, spd: -1, spe: -1 } },
		target: "normal",
		type: "Bug",
		gen: 9,
		isNonstandard: "Custom",
	},
	// #JesucristoOsAma
	liberationbeat: {
		num: -2054,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Liberation Beat",
		shortDesc: "El usuario cambia por otro miembro del equipo y le cura el estado al que entra.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		selfSwitch: true,
		self: { volatileStatus: 'ssbxlatido' },
		target: "normal",
		type: "Fairy",
		gen: 9,
		isNonstandard: "Custom",
	},
	// +juano
	cuervopunzada: {
		num: -2003,
		accuracy: 100,
		basePower: 75,
		category: "Physical",
		name: "Cuervopunzada",
		shortDesc: "El usuario cambia a otro miembro del equipo. Causa Hemorragia al rival.",
		desc: "El usuario cambia a otro miembro del equipo. El rival queda con Hemorragia (estado como quemadura o " +
			"parálisis): por debajo del 50% de PS los ataques que recibe son crítico el 50% de las veces, y siempre si " +
			"el ataque o el atacante suben el ratio de crítico. Se cura como cualquier otro estado.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, slicing: 1 },
		secondary: { chance: 100, status: 'hem' },
		selfSwitch: true,
		target: "normal",
		type: "Flying",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ILSB
	souldrain: {
		num: -2044,
		accuracy: 100,
		basePower: 75,
		category: "Physical",
		name: "Soul Drain",
		shortDesc: "Si golpea, deja fantasmas que drenan 1/8 de los PS cada turno (Leech Seed). No a los Fantasma.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, punch: 1, metronome: 1 },
		// Es el mismo estado que Leech Seed (una sola cosa que drene a la vez; Rapid Spin lo quita, Liquid Ooze, Big Root...),
		// con fantasmas en vez de semillas. Solo se libran los de tipo Fantasma: a los de tipo Planta sí les afecta.
		onHit(target, source, move) {
			if (target.hp && !target.hasType('Ghost')) target.addVolatile('leechseed', source, move);
		},
		target: "normal",
		type: "Ghost",
		gen: 9,
		isNonstandard: "Custom",
	},
	leechseed: {
		inherit: true,
		condition: {
			...(BaseMoves.leechseed.condition as any),
			onStart(target: Pokemon, source: Pokemon, effect: Effect) {
				const souls = effect?.id === 'souldrain';
				this.add('-start', target, 'move: Leech Seed', ...(souls ? ['[ssbxsouls]'] : []));
			},
		},
	},
	// R.para ti
	tripleejecutor: {
		num: -2045,
		accuracy: 95,
		basePower: 100,
		basePowerCallback(pokemon, target, move) {
			const power = pokemon.volatiles['ssbxejecutor']?.ready ? 150 : 100;
			return (move as any).ssbxTwice ?? executesTwice(target) ? power / 2 : power;
		},
		category: "Special",
		name: "Tr.iple Ejecutor",
		shortDesc: "Crítico alto. 150 si el rival lo bloqueó o curó 25%+ en un turno. Substitute/Sturdy/Sash: pega 2 veces.",
		pp: 8,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		critRatio: 2,
		onModifyMove(move, pokemon, target) {
			(move as any).ssbxTwice = !!target && executesTwice(target);
			if ((move as any).ssbxTwice) move.multihit = 2;
		},
		onAfterMove(pokemon, target, move) {
			if (!target || move.totalDamage || target.isAlly(pokemon)) return;
			const blocked = PROTECTIONS.some(id => target.volatiles[id]) || !!target.side.sideConditions['matblock'];
			if (blocked) executorReady(this, pokemon);
		},
		target: "normal",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Loriu
	nahidwin: {
		num: -2046,
		accuracy: 100,
		basePower: 0,
		category: "Status",
		name: "Nah I'd Win",
		shortDesc: "+2 Atk al rival, Encore y Taunt 3 turnos. El usuario aguanta con 1 PS (una de cada 2 veces seguidas).",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, reflectable: 1, mirror: 1, bypasssub: 1, dance: 1 },
		// Lo del usuario va antes de darle al rival: aguanta aunque se proteja o sea inmune (Prankster contra Siniestro).
		onPrepareHit(target, source) {
			if (source.volatiles['ssbxnahused']) {
				source.removeVolatile('ssbxnahused');
				this.add('-activate', source, "move: Nah I'd Win", '[ssbxmsg] nahtwice');
				return;
			}
			source.addVolatile('ssbxnahidwin');
			source.addVolatile('ssbxnahused');
		},
		onHit(target, source, move) {
			this.boost({ atk: 2 }, target, source, move);
			// Encore en su último movimiento. Si era un ataque (o no ha usado ninguno), además no puede usar los de estado.
			const last = target.lastMove;
			const encored = !!last && !!target.addVolatile('encore', source, move);
			if (!encored || last.category !== 'Status') target.addVolatile('taunt', source, move);
		},
		target: "normal",
		type: "Dark",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Vistar. El coste (lo que pierde el siguiente aliado que entre) está en ssbxglacialdebt, conditions.ts.
	moononglacialriver: {
		num: -2054,
		accuracy: 100,
		basePower: 130,
		basePowerCallback(pokemon, target, move) {
			return lastOneLeft(pokemon) ? 70 : move.basePower;
		},
		category: "Physical",
		name: "Moon On Glacial River",
		shortDesc: "Pone nieve. El siguiente aliado en entrar pierde 1/3 de sus PS (2/3 si se usa seguido). 70 BP si es el último.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, slicing: 1 },
		// (Al usarlo: el aliado paga aunque el rival se proteja o el golpe falle.)
		onTryMove(pokemon) {
			if (!lastOneLeft(pokemon)) glacialCost(this, pokemon);
		},
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!lastOneLeft(pokemon)) this.field.setWeather('snowscape', pokemon, move);
		},
		target: "allAdjacentFoes",
		type: "Ice",
		gen: 9,
		isNonstandard: "Custom",
	},
	// (%Dipu) G-Max Cannonade dura 5 turnos.
	gmaxcannonade: {
		inherit: true,
		shortDesc: "Quita 1/6 de sus PS a los rivales que no sean de tipo Agua durante 5 turnos.",
		condition: {
			...(BaseMoves.gmaxcannonade.condition as any),
			duration: 5,
		},
	},

	// KiRU
	obsidianblade: {
		num: -2041,
		accuracy: 95,
		basePower: 50,
		// Se calcula antes que la eficacia y el STAB, así que el tipo de cada golpe cuenta para todo.
		basePowerCallback(pokemon, target, move) {
			if (move.type === 'Fire' || move.type === 'Ice') move.type = move.hit === 2 ? 'Ice' : 'Fire';
			return move.basePower;
		},
		category: "Physical",
		name: "Obsidianblade",
		shortDesc: "Pega 2 veces: Fuego (10% de quemar) y Hielo (10% de congelar). Descongela al rival.",
		desc: "Pega dos veces, con 50 de potencia cada golpe: el primero es de tipo Fuego (10% de quemar) y el segundo de " +
			"tipo Hielo (10% de congelar). Si el primero quema, el segundo ya no puede congelar. Si el objetivo estaba " +
			"congelado, lo descongela. Para las inmunidades (Flash Fire...) cuenta como un ataque de tipo Fuego.",
		pp: 8,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, slicing: 1, metronome: 1 },
		multihit: 2,
		thawsTarget: true,
		onTryHit(target, source, move) {
			if (target.status === 'frz') (move as any).ssbxThawed = true;
		},
		secondary: {
			chance: 10,
			onHit(target, source, move) {
				if (move.hit !== 2) target.trySetStatus('brn', source, move);
				else if (!(move as any).ssbxThawed) target.trySetStatus('frz', source, move);
			},
		},
		target: "normal",
		type: "Fire",
		gen: 9,
		isNonstandard: "Custom",
	},

	// Flowey
	drivecheck: {
		num: -2042,
		accuracy: 100,
		basePower: 75,
		category: "Special",
		name: "Drive Check",
		shortDesc: "Tira 2 veces: 10% x2 de daño, 10% +1 a una stat, 10% cura el 50%, 10% +3 prioridad el turno siguiente.",
		desc: "Antes de atacar tira dos veces. En cada tirada: 10% Critical Trigger (hace el doble de daño), 10% Draw Trigger " +
			"(+1 a una característica al azar), 10% Heal Trigger (cura el 50% del daño), 10% Stand Trigger (su movimiento del " +
			"turno siguiente tiene prioridad +3) y 60% nada. Pueden salir dos distintos; si se repite, cuenta una vez. Si el " +
			"rival se va a ir del campo, tira antes: con Critical Trigger golpea al que se va; si no, al que entre.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		beforeTurnCallback(pokemon) {
			pokemon.addVolatile('drivecheck');
		},
		onModifyMove(move, pokemon) {
			// Si ya ha tirado porque el rival se iba, valen esas tiradas.
			pokemon.addVolatile('drivecheck');
			const state = pokemon.volatiles['drivecheck'];
			const triggers: string[] = state.triggers || driveCheck(this, pokemon);
			state.triggers = null;
			(move as any).ssbxTriggers = triggers;
			if (triggers.includes('heal')) move.drain = [1, 2];
			if (triggers.includes('stand')) pokemon.addVolatile('ssbxstandtrigger');
			if (triggers.includes('draw')) {
				const stats = (['atk', 'def', 'spa', 'spd', 'spe'] as const).filter(stat => pokemon.boosts[stat] < 6);
				if (stats.length) this.boost({ [this.sample(stats)]: 1 }, pokemon, pokemon, move);
			}
		},
		condition: {
			duration: 1,
			onFoeBeforeSwitchOut(pokemon) {
				const source: Pokemon = this.effectState.target;
				const action = this.queue.willMove(source);
				if (!action || action.move.id !== 'drivecheck' || !source.hp || !source.isAdjacent(pokemon)) return;
				if (['slp', 'frz'].includes(source.status) || this.effectState.triggers) return;
				const encored = source.volatiles['encore']?.move;
				if (encored && encored !== 'drivecheck') return;
				// En dobles, solo si iba a por el que se va.
				if (this.gameType !== 'singles' && source.getAtLoc(action.targetLoc) !== pokemon) return;
				this.effectState.triggers = driveCheck(this, source);
				if (!this.effectState.triggers.includes('critical')) return;
				this.queue.cancelMove(source);
				pokemon.pursuitActivated = true;
				pokemon.removeVolatile('destinybond');
				this.actions.runMove('drivecheck', source, source.getLocOf(pokemon));
			},
			onModifyDamage(damage, source, target, move) {
				if ((move as any).ssbxTriggers?.includes('critical')) return this.chainModify(2);
			},
		},
		target: "normal",
		type: "Fighting",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Gian
	vipersting: {
		num: -2043,
		accuracy: 100,
		basePower: 70,
		category: "Special",
		name: "Viper Sting",
		shortDesc: "100% de bajar la Def. Esp. del rival en 1 y de dejarlo con Heal Block 2 turnos.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		secondary: {
			chance: 100,
			boosts: { spd: -1 },
			onHit(target, source, move) {
				// (Como con Psychic Noise: el turno en que golpea ya cuenta.)
				if (target.addVolatile('healblock', source, move)) target.volatiles['healblock'].duration = 2;
			},
		},
		target: "normal",
		type: "Water",
		gen: 9,
		isNonstandard: "Custom",
	},

	// ROSADITO
	dragonbreak: {
		num: -2004,
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		name: "Dragon Break",
		shortDesc: "Es del tipo principal del usuario. Luego cambia Dragón <-> Hada (se mantiene al cambiar).",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onModifyType(move, pokemon) {
			const primary = pokemon.getTypes()[0];
			if (primary && primary !== '???') move.type = primary;
		},
		onHit(target, source) {
			const current = source.getTypes();
			const next = current.map(t => (t === 'Dragon' ? 'Fairy' : t === 'Fairy' ? 'Dragon' : t));
			if (next.join('/') === current.join('/') || !source.setType(next)) return;
			// Lo aplica de nuevo la regla "SSB X Sets" cada vez que vuelve a entrar.
			source.m.ssbxTypes = next;
			this.add('-start', source, 'typechange', next.join('/'), '[from] move: Dragon Break');
		},
		target: "normal",
		type: "Dragon",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Dorron
	betrayal: {
		num: -2005,
		accuracy: 99,
		basePower: 85,
		category: "Physical",
		name: "Betrayal",
		shortDesc: "Al golpear pasa al rival las bajadas de stats, el estado y la confusión del usuario (como Psycho Shift). Si falla por precisión, el usuario cae.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		// Se hace al calcular el daño: ya ha acertado y el Ataque del usuario cuenta sin sus bajadas.
		onBasePower(basePower, source, target, move) {
			// En el cálculo de la potencia del tooltip (scripts.ts) no se pasa nada.
			if ((move as any).ssbxBetrayed || (this as any).ssbxBPPreview) return;
			(move as any).ssbxBetrayed = true;
			const drops: SparseBoostsTable = {};
			let boost: BoostID;
			for (boost in source.boosts) {
				if (source.boosts[boost] < 0) {
					drops[boost] = source.boosts[boost];
					source.boosts[boost] = 0;
				}
			}
			if (Object.keys(drops).length) {
				this.add('-clearnegativeboost', source, '[from] move: Betrayal');
				this.boost(drops, target, source, move);
			}
			// Estado y confusión, como Psycho Shift: el usuario solo se cura si el rival los recibe.
			const status = source.status;
			if (status && !target.status && target.trySetStatus(status, source, move)) source.cureStatus();
			if (source.volatiles['confusion'] && !target.volatiles['confusion'] && target.addVolatile('confusion', source, move)) {
				source.removeVolatile('confusion');
			}
		},
		// Falla por precisión: el usuario se debilita (con Protect, inmunidades, etc. no pasa nada).
		// Un fallo por precisión deja "-miss" en el log; Protect e inmunidades no (Fly/Dig también dan "-miss": se excluyen).
		onMoveFail(target, source, move) {
			if ((move as any).ssbxBetrayed || !target || target.isSemiInvulnerable()) return;
			const start = this.log.map(l => l.startsWith(`|move|${source}|`)).lastIndexOf(true);
			if (!this.log.slice(start).some(l => l.startsWith(`|-miss|${source}`))) return;
			this.damage(source.baseMaxhp, source, source, this.dex.conditions.get('Betrayal'));
		},
		target: "normal",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
	},
	// &Crocs
	ragebait: {
		num: -2006,
		accuracy: 100,
		basePower: 0,
		category: "Status",
		name: "Rage Bait",
		shortDesc: "Envenena al rival y, solo si lo envenena, le provoca (Taunt) y el usuario cambia. Si no, falla.",
		desc: "Envenena al rival. Si lo consigue, además le provoca (Taunt) y el usuario cambia a otro miembro del " +
			"equipo. Si no puede envenenarlo (tipos Acero y Veneno, rivales que ya tienen un estado, Safeguard, " +
			"Misty Terrain...), falla y no hace nada más.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, reflectable: 1, mirror: 1, sound: 1, bypasssub: 1 },
		// Los casos claros fallan antes de la animación (sin cambiar).
		onTryHit(target, source, move) {
			if (target.status) {
				this.add('-fail', target);
			} else if (!target.runStatusImmunity('psn') && !source.hasAbility('corrosion')) {
				this.add('-immune', target);
			} else {
				return;
			}
			delete move.selfSwitch;
			this.attrLastMove('[still]');
			return null;
		},
		onHit(target, source, move) {
			// El resto (Safeguard, Misty Terrain, habilidades...) se ve al intentar envenenar.
			if (!target.trySetStatus('psn', source, move)) {
				delete move.selfSwitch;
				return false;
			}
			target.addVolatile('taunt', source, move);
		},
		selfSwitch: true,
		target: "normal",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ahmed adil
	lamaldicindeahmedadil: {
		num: -2007,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "La Maldición de Ahmed Adil",
		shortDesc: "Pone lluvia, sol, nieve y arena (en ese orden: acaba en arena), Tailwind y +1 Atk al usuario.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { wind: 1 },
		onHit(pokemon, source, move) {
			for (const weather of ['raindance', 'sunnyday', 'snowscape', 'sandstorm']) {
				this.field.setWeather(weather, pokemon, move);
			}
			pokemon.side.addSideCondition('tailwind', pokemon, move);
			this.boost({ atk: 1 }, pokemon, pokemon, move);
		},
		target: "self",
		type: "Ground",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Fran
	pressurizedsteam: {
		num: -2008,
		accuracy: 100,
		basePower: 60,
		category: "Special",
		name: "Pressurized Steam",
		shortDesc: "Al golpear quita las trampas de su lado y las pantallas del rival.",
		desc: "Si golpea, quita todas las trampas del lado del usuario (también las custom) y Reflect, Light Screen y " +
			"Aurora Veil del lado del rival.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onAfterHit(target, source, move) {
			steamClean(this, target, source, move);
		},
		onAfterSubDamage(damage, target, source, move) {
			steamClean(this, target, source, move);
		},
		target: "normal",
		type: "Water",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Wamr
	mayonakahearttune: {
		num: -2034,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Mayonaka Heart Tune",
		shortDesc: "Neutro contra Fantasma y Acero. Cura 50% del daño. Campo al azar. No se puede usar 2 turnos seguidos.",
		desc: "Ataque de sonido que hace daño neutro a los tipos Fantasma y Acero y cura al usuario un 50% del daño hecho. " +
			"Si golpea, invoca un campo al azar: Electric, Grassy, Misty, Psychic, Eclipse, Dark o Downburst Terrain (si toca el que ya está " +
			"puesto, renueva sus turnos). El usuario no puede usarlo dos turnos seguidos, tampoco si ha fallado o lo ha parado Protect.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, sound: 1, bypasssub: 1, heal: 1, metronome: 1, cantusetwice: 1 },
		ignoreImmunity: { 'Normal': true },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Ghost' || type === 'Steel') return 0;
		},
		drain: [1, 2],
		onAfterMoveSecondarySelf(source, target, move) {
			if (!source.hp) return;
			const terrain = this.sample(HEART_TUNE_TERRAINS);
			// También puede tocar el que ya está puesto: vuelve a empezar con todos sus turnos.
			if (this.field.terrain === terrain) this.field.terrain = '';
			this.field.setTerrain(terrain, source, move);
		},
		target: "normal",
		type: "Normal",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Hairoll
	psychicvampire: {
		num: -2009,
		accuracy: 99,
		basePower: 0,
		category: "Status",
		name: "Psychic Vampire",
		shortDesc: "Solo si el rival entró este turno: quita 4 PP a su movimiento con menos PP. Prioridad -7.",
		pp: 16,
		noPPBoosts: true,
		priority: -7,
		flags: { protect: 1, mirror: 1 },
		onHit(target) {
			// Como Stakeout: el rival tiene que haber entrado este turno (cambio o pivot).
			if (target.activeTurns) return false;
			const slots = target.moveSlots.filter(slot => slot.pp > 0);
			if (!slots.length) return false;
			const fewest = Math.min(...slots.map(slot => slot.pp));
			const slot = this.sample(slots.filter(s => s.pp === fewest));
			const deducted = target.deductPP(slot.id, 4);
			if (!deducted) return false;
			this.add('-activate', target, 'move: Spite', slot.move, deducted);
		},
		target: "normal",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// +Clorodulce (antes "tesis"; en La cocina ahora se llama Thesis)
	thesis: {
		num: -2010,
		accuracy: 100,
		basePower: 100,
		category: "Special",
		name: "Thesis",
		shortDesc: "Supereficaz contra Fantasma, Acero y Roca. A la 3ª vez, PP infinitos. 10% por boost de quitar 25% PS.",
		desc: "Supereficaz contra los tipos Fantasma, Acero y Roca (a los Fantasma también les da). Cuando el usuario " +
			"lo ha usado 3 veces, recupera todos sus PP y sus movimientos ya no gastan PP en todo el combate. Al golpear, por cada subida de " +
			"stats que tenga el usuario hay un 10% de probabilidad de quitarle al rival además un 25% de los PS que le queden.",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, heal: 1 },
		ignoreImmunity: { Normal: true },
		onEffectiveness(typeMod, target, type) {
			if (['Ghost', 'Steel', 'Rock'].includes(type)) return 1;
		},
		onAfterMoveSecondarySelf(source, target, move) {
			if (!target || target === source || !target.hp || !source.hp) return;
			let stages = 0;
			let stat: BoostID;
			for (stat in source.boosts) if (source.boosts[stat] > 0) stages += source.boosts[stat];
			if (!stages || !this.randomChance(Math.min(stages, 10), 10)) return;
			this.add('-activate', source, 'move: Thesis', `[of] ${target}`, '[ssbxmsg] tesiscut');
			this.damage(Math.max(1, Math.floor(target.hp / 4)), target, source, move);
		},
		onAfterMove(source) {
			if (source.m.ssbxInfinitePP) return;
			source.m.ssbxTesisUses = (source.m.ssbxTesisUses || 0) + 1;
			if (source.m.ssbxTesisUses < 3) return;
			source.m.ssbxInfinitePP = true;
			// Recupera los PP gastados: a partir de aquí no se gastan.
			for (const slot of source.moveSlots) slot.pp = slot.maxpp;
			this.add('-activate', source, 'move: Thesis', '[ssbxmsg] tesispp');
		},
		target: "normal",
		type: "Normal",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Tanyapon
	cantoangelical: {
		num: -2020,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Canto Angelical",
		shortDesc: "Cura los problemas de estado de todo el equipo del usuario (como Heal Bell).",
		desc: "Ataque de sonido. Después de golpear, cura los problemas de estado de todo el equipo del usuario, " +
			"como Heal Bell (los aliados con Soundproof no se curan).",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, sound: 1, bypasssub: 1, metronome: 1 },
		onAfterMoveSecondarySelf(source) {
			if (!source.hp) return;
			this.add('-activate', source, 'move: Canto Angelical', '[ssbxmsg] angelsong');
			for (const ally of source.side.pokemon) {
				if (!ally.status || ally.status === 'fnt') continue;
				if (ally !== source && ally.hasAbility('soundproof') && !this.suppressingAbility(ally)) {
					this.add('-immune', ally, '[from] ability: Soundproof');
					continue;
				}
				ally.cureStatus();
			}
		},
		target: "normal",
		type: "Fairy",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Dids
	didsparty: {
		num: -2022,
		accuracy: 100,
		basePower: 60,
		category: "Physical",
		name: "Dids Party",
		shortDesc: "Facade de tipo Volador: x2 de potencia si el usuario está quemado, envenenado o paralizado.",
		desc: "Como Facade pero de tipo Volador y con contacto: su potencia se duplica (120) si el usuario está " +
			"quemado, envenenado o paralizado, y la quemadura no le baja el daño.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1 },
		onBasePower(basePower, pokemon) {
			if (!pokemon.status || pokemon.status === 'slp') return;
			// Como Facade, la quemadura no le baja el daño: el simulador solo se lo perdona a Facade, así que se compensa aquí.
			const burnCut = pokemon.status === 'brn' && !pokemon.hasAbility('guts');
			return this.chainModify(burnCut ? 4 : 2);
		},
		target: "normal",
		type: "Flying",
		gen: 9,
		isNonstandard: "Custom",
	},
	// StevenCox
	megashuriken: {
		num: -2011,
		accuracy: 100,
		basePower: 90,
		category: "Special",
		name: "Mega Shuriken",
		shortDesc: "Sin efecto adicional.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		target: "normal",
		type: "Water",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Low
	innerfire: {
		num: -2012,
		accuracy: 100,
		basePower: 20,
		basePowerCallback(pokemon) {
			return 20 + 20 * pokemon.positiveBoosts();
		},
		category: "Special",
		name: "Inner Fire",
		shortDesc: "+20 de potencia por cada nivel de stat subido (Stored Power de tipo Fuego).",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		target: "normal",
		type: "Fire",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Flamita
	burningrock: {
		num: -2013,
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		name: "Burning Rock",
		shortDesc: "Si golpea, deja Rocas Ardientes en el campo rival (Stealth Rock de tipo Fuego).",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, bullet: 1 },
		onAfterHit(target, source) {
			if (source.hp) target.side.addSideCondition('burningrocks', source);
		},
		target: "normal",
		type: "Fire",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Irpachuza
	sharptongue: {
		num: -2014,
		accuracy: 100,
		basePower: 55,
		category: "Physical",
		name: "Sharp Tongue",
		shortDesc: "Provoca (Taunt) al rival. Es de corte y de sonido.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, slicing: 1, sound: 1, bypasssub: 1 },
		secondary: {
			chance: 100,
			volatileStatus: 'taunt',
		},
		target: "normal",
		type: "Ghost",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ExcaEmeBe
	switchingjail: {
		num: -2015,
		accuracy: 100,
		basePower: 0,
		category: "Status",
		name: "Switching Jail",
		shortDesc: "Prioridad +1. Este turno y el siguiente el rival no puede usar movimientos de pivote (U-turn, Teleport, Baton Pass...).",
		desc: "Prioridad +1. Este turno y el siguiente, el rival no puede usar ningún movimiento que le haga cambiar: " +
			"U-turn, Volt Switch, Flip Turn, Teleport, Baton Pass, Parting Shot, Shed Tail, Chilly Reception y los custom " +
			"que hagan cambiar al usuario. Si ya había elegido uno de ellos este turno, tampoco le sale.",
		pp: 16,
		noPPBoosts: true,
		priority: 1,
		flags: { protect: 1, reflectable: 1, mirror: 1 },
		volatileStatus: 'switchingjail',
		condition: {
			// Puesto este turno (con prioridad, antes de que el rival actúe), dura hasta el final del siguiente.
			duration: 2,
			onStart(pokemon) {
				this.add('-start', pokemon, 'move: Switching Jail');
			},
			onDisableMove(pokemon) {
				for (const slot of pokemon.moveSlots) {
					if (isPivotMove(this, slot.id)) pokemon.disableMove(slot.id);
				}
			},
			// Lo que ya hubiera elegido este turno tampoco sale.
			onBeforeMovePriority: 7,
			onBeforeMove(pokemon, target, move) {
				if (!isPivotMove(this, move.id)) return;
				this.add('cant', pokemon, 'move: Switching Jail', move);
				return false;
			},
			onEnd(pokemon) {
				this.add('-end', pokemon, 'move: Switching Jail', '[silent]');
			},
		},
		target: "normal",
		type: "Steel",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ZetaAlfa
	jetshout: {
		num: -2016,
		accuracy: 100,
		basePower: 45,
		category: "Special",
		name: "Jet Shout",
		shortDesc: "Prioridad +1. Movimiento de sonido.",
		pp: 24,
		noPPBoosts: true,
		priority: 1,
		flags: { protect: 1, mirror: 1, sound: 1, bypasssub: 1 },
		target: "normal",
		type: "Normal",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Yui
	furystinger: {
		num: -2017,
		accuracy: 95,
		basePower: 20,
		category: "Physical",
		name: "Fury Stinger",
		shortDesc: "Golpea de 2 a 5 veces. Cada golpe tiene un 5% de envenenar.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1 },
		multihit: [2, 5],
		secondary: { chance: 5, status: 'psn' },
		target: "normal",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
	},
	// GhiteOff
	mmfood: {
		num: -2018,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "MM..FOOD",
		shortDesc: "Se come su baya (hace efecto), recupera 25% PS y obtiene Petaya, Apicot o Ganlon Berry.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { snatch: 1, heal: 1 },
		onHit(pokemon) {
			// Si lleva baya se la come (hace efecto aunque no le toque). Si no puede comérsela (Magic Room, Embargo...),
			// se pierde igual: el movimiento consiste en comérsela.
			const held = pokemon.getItem();
			if (held.isBerry && !pokemon.eatItem(true)) {
				pokemon.setItem('');
				this.add('-enditem', pokemon, held.name, '[from] move: MM..FOOD');
			}
			const healed = this.heal(pokemon.baseMaxhp / 4, pokemon, pokemon);
			// Baya nueva siempre que no tenga objeto (ya se la había comido, se la quitaron con Knock Off, Thief...).
			let gotBerry = false;
			if (!pokemon.item) {
				const berry = this.sample(['petayaberry', 'apicotberry', 'ganlonberry']);
				if (pokemon.setItem(berry)) {
					this.add('-item', pokemon, pokemon.getItem(), '[from] move: MM..FOOD');
					gotBerry = true;
				}
			}
			if (!healed && !gotBerry && !held.isBerry) return false;
		},
		target: "self",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Music
	electrodynamics: {
		num: -2019,
		accuracy: 100,
		basePower: 60,
		category: "Special",
		name: "Electrodynamics",
		shortDesc: "Pone Rocas Eléctricas (Stealth Rock de tipo Eléctrico) y el usuario pasa a ser de tipo Roca/Eléctrico.",
		desc: "Si golpea, pone Rocas Eléctricas en el campo rival (como Stealth Rock, pero con la tabla de tipos del tipo " +
			"Eléctrico: no afectan a los de tipo Tierra) y el tipo secundario del usuario pasa a ser Eléctrico (Aurorus " +
			"queda Roca/Eléctrico) aunque cambie.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onAfterHit(target, source, move) {
			if (!move.hasSheerForce && source.hp) {
				for (const side of source.side.foeSidesWithConditions()) side.addSideCondition('electricrocks', source);
			}
			electrodynamicsType(this, source);
		},
		onAfterSubDamage(damage, target, source, move) {
			if (!move.hasSheerForce && source.hp) {
				for (const side of source.side.foeSidesWithConditions()) side.addSideCondition('electricrocks', source);
			}
			electrodynamicsType(this, source);
		},
		target: "normal",
		type: "Electric",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Michexlr9
	doblevoto: {
		num: -2036,
		accuracy: 100,
		basePower: 0,
		category: "Status",
		name: "Doble Voto",
		shortDesc: "Al azar, 5 turnos: Pantano (Vel. rival x0.25) o Arcoíris (x2 efectos secundarios). Falla si hay uno.",
		desc: "Al azar, uno de los dos durante 5 turnos (contando este). Pantano: la Velocidad de los rivales baja a un " +
			"cuarto. Arcoíris: los ataques de tu equipo tienen el doble de probabilidad de causar efectos secundarios, y " +
			"se acumula con Serene Grace. Falla si ya hay un pantano en el campo rival o un arcoíris en el tuyo.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { metronome: 1 },
		onTry(source) {
			return !source.side.sideConditions['waterpledge'] &&
				!source.side.foeSidesWithConditions().some(side => side.sideConditions['grasspledge']);
		},
		onHitSide(side, source, move) {
			const swamp = this.randomChance(1, 2);
			const sides = swamp ? source.side.foeSidesWithConditions() : [source.side];
			const id = swamp ? 'grasspledge' : 'waterpledge';
			// Con el Vacío Púrpura no se puede poner nada: sin animación.
			if (this.field.pseudoWeather['purplevoid']) return false;
			this.add('-activate', source, 'move: Doble Voto', `[ssbxmsg] ${swamp ? 'votoswamp' : 'votorainbow'}`);
			for (const s of sides) {
				// (Los Votos normales duran 4; este, 5.)
				if (s.addSideCondition(id, source, move)) s.sideConditions[id].duration = 5;
			}
		},
		target: "foeSide",
		type: "Dragon",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Arcoíris: se acumula del todo con Serene Grace (en el juego, el retroceso no).
	waterpledge: {
		inherit: true,
		condition: {
			...(BaseMoves.waterpledge.condition as any),
			onModifyMove(move: ActiveMove) {
				if (move.id === 'secretpower') return;
				for (const secondary of move.secondaries || []) {
					if (secondary.chance) secondary.chance *= 2;
				}
				if (move.self?.chance) move.self.chance *= 2;
			},
		},
	},
	// Los ataques físicos de Espada de Yato (ZeusCTM!) ignoran las pantallas; el Sustituto no (por eso no es "infiltrates").
	reflect: {
		inherit: true,
		condition: {
			...(BaseMoves.reflect.condition as any),
			onAnyModifyDamage(damage: number, source: Pokemon, target: Pokemon, move: ActiveMove) {
				if ((move as any).ssbxYato) return;
				return (BaseMoves.reflect.condition as any).onAnyModifyDamage.call(this, damage, source, target, move);
			},
		},
	},
	auroraveil: {
		inherit: true,
		condition: {
			...(BaseMoves.auroraveil.condition as any),
			onAnyModifyDamage(damage: number, source: Pokemon, target: Pokemon, move: ActiveMove) {
				if ((move as any).ssbxYato) return;
				return (BaseMoves.auroraveil.condition as any).onAnyModifyDamage.call(this, damage, source, target, move);
			},
		},
	},
	// King
	perlanegra: {
		num: -2037,
		accuracy: 100,
		basePower: 70,
		category: "Physical",
		name: "Perla Negra",
		shortDesc: "Invierte las subidas de stats del rival. Si no tenía ninguna, le baja 1 nivel una al azar.",
		desc: "Si golpea, las subidas de estadísticas del rival pasan a ser bajadas (+2 se queda en -2); las que ya " +
			"estaban bajadas no cambian. Si no tenía ninguna subida, le baja un nivel una estadística al azar (Ataque, " +
			"Defensa, At. Esp., Def. Esp. o Velocidad).",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onHit(target, source, move) {
			if (!target.hp) return;
			const raised = (Object.keys(target.boosts) as BoostID[]).filter(stat => target.boosts[stat] > 0);
			if (raised.length) {
				for (const stat of raised) {
					target.boosts[stat] = -target.boosts[stat];
					this.add('-setboost', target, stat, target.boosts[stat], '[from] move: Perla Negra', '[silent]');
				}
				this.add('-activate', source, 'move: Perla Negra', '[ssbxmsg] perlanegra', `[of] ${target}`);
				return;
			}
			const stats = (['atk', 'def', 'spa', 'spd', 'spe'] as const).filter(stat => target.boosts[stat] > -6);
			if (stats.length) this.boost({ [this.sample(stats)]: -1 }, target, source, move);
		},
		target: "normal",
		type: "Dark",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Atoq (el id pierde las eñes: "Poñoñoin" -> "poooin")
	poooin: {
		num: -2038,
		accuracy: 100,
		basePower: 70,
		category: "Physical",
		name: "Poñoñoin",
		shortDesc: "50% de paralizar. Hace x1.5 de daño si el rival ha entrado este turno.",
		desc: "Tiene un 50% de probabilidad de paralizar. Como Stakeout, pero con x1.5: pega más fuerte si el rival ha " +
			"entrado al campo en este mismo turno.",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, metronome: 1 },
		onBasePower(basePower, source, target) {
			if (!target.activeTurns) return this.chainModify(1.5);
		},
		secondary: {
			chance: 50,
			status: 'par',
		},
		target: "normal",
		type: "Fairy",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Volcan
	volcanicpower: {
		num: -2035,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "Volcanic Power",
		shortDesc: "A todos los rivales. Tras golpear, su 2º tipo pasa a ser Tierra y resiste el Agua (x0.5).",
		desc: "Golpea a todos los rivales. Si hace daño, el segundo tipo del usuario pasa a ser Tierra (o se le añade si " +
			"solo tiene uno: Typhlosion queda Fuego/Tierra) y los ataques de tipo Agua le resultan poco eficaces (x0.5 " +
			"en total, en vez de x4). Las dos cosas se van cuando sale del campo.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, pulse: 1 },
		onAfterHit(target, source) {
			volcanicPower(this, source);
		},
		onAfterSubDamage(damage, target, source) {
			volcanicPower(this, source);
		},
		target: "allAdjacentFoes",
		type: "Ground",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Low
	sweepup: {
		num: -2023,
		accuracy: 100,
		basePower: 0,
		// Se cuenta antes de quitarlas: 20 por capa (1 Spikes = 20, 2 Spikes = 40, Stealth Rock = 20...).
		basePowerCallback(pokemon) {
			return 20 * hazardLayers(pokemon.side);
		},
		category: "Physical",
		name: "Sweep Up",
		shortDesc: "20 BP por cada capa de trampas de su lado y las quita todas. -1 Vel. Falla si no hay ninguna.",
		desc: "Quita todas las trampas del lado del usuario (también las custom: Rocas Ardientes, Rocas Eléctricas...) " +
			"y tiene 20 de potencia por cada capa quitada: cada capa de Spikes y de Toxic Spikes cuenta por separado. " +
			"Después el usuario baja 1 nivel su Velocidad. Falla si no hay trampas en su lado.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onTry(source) {
			if (!hazardLayers(source.side)) return false;
		},
		onAfterHit(target, pokemon) {
			removeSideConditions(this, pokemon.side, SSBX_HAZARDS, '[from] move: Sweep Up', `[of] ${pokemon}`);
		},
		onAfterSubDamage(damage, target, pokemon) {
			removeSideConditions(this, pokemon.side, SSBX_HAZARDS, '[from] move: Sweep Up', `[of] ${pokemon}`);
		},
		self: {
			boosts: { spe: -1 },
		},
		target: "normal",
		type: "Steel",
		gen: 9,
		isNonstandard: "Custom",
	},
	// JereRetorno
	nuhhuh: {
		num: -2024,
		accuracy: true,
		basePower: 0,
		category: "Status",
		name: "Nuh-Huh",
		shortDesc: "Quita las trampas, pantallas y campos de los dos lados y los cambios de stats de todos.",
		desc: "Como G-Max Windsurge y Haze a la vez: quita las trampas (también las custom), Reflect, Light Screen, " +
			"Aurora Veil, Safeguard y Mist de los dos lados, el campo que haya (Electric, Grassy, Misty, Psychic, " +
			"Eclipse...) y los cambios de estadísticas de todos los Pokémon en el campo.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { bypasssub: 1, metronome: 1 },
		onHitField(target, source) {
			const ids = [...SSBX_HAZARDS, 'reflect', 'lightscreen', 'auroraveil', 'safeguard', 'mist'];
			for (const side of this.sides) {
				removeSideConditions(this, side, ids, '[from] move: Nuh-Huh', `[of] ${source}`);
			}
			this.field.clearTerrain();
			this.add('-clearallboost');
			for (const pokemon of this.getAllActive()) pokemon.clearBoosts();
		},
		target: "all",
		type: "Normal",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Corazones
	espadadellago: {
		num: -2025,
		accuracy: 100,
		basePower: 100,
		category: "Physical",
		name: "Espada del Lago",
		shortDesc: "Golpea de forma neutra a los de tipo Hada.",
		desc: "Los de tipo Hada no son inmunes: contra ese tipo es neutro (un Hada/Acero lo resiste por el Acero).",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1, wind: 1 },
		ignoreImmunity: { Dragon: true },
		onEffectiveness(typeMod, target, type) {
			if (type === 'Fairy') return 0;
		},
		target: "normal",
		type: "Dragon",
		gen: 9,
		isNonstandard: "Custom",
	},
	// TrollYui
	moonstare: {
		num: -2026,
		accuracy: 100,
		basePower: 80,
		// Hasta que se usa la primera vez no hace daño (y el tooltip no enseña potencia).
		basePowerCallback(pokemon, target, move) {
			return pokemon.m.ssbxMoonstare ? move.basePower : 0;
		},
		category: "Special",
		name: "Moonstare",
		shortDesc: "1ª vez: pierde 50% PS y deja Maldito al rival. Después: ataque Psíquico de 80 BP.",
		desc: "La primera vez que el usuario lo usa con éxito no hace daño: el usuario pierde un 50% de sus PS máximos " +
			"y el rival queda Maldito (estado como el veneno, uno a la vez: pierde un 10% de sus PS máximos al final de " +
			"cada turno; se cura como cualquier otro estado). Falla si el rival ya tiene un estado. A partir de ahí es " +
			"un ataque especial de tipo Psíquico de 80 de potencia sin efecto.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		onModifyMove(move, pokemon) {
			if (pokemon.m.ssbxMoonstare) return;
			move.category = 'Status';
			move.basePower = 0;
			(move as any).ssbxCurse = true;
		},
		onPrepareHit(target, source, move) {
			// La animación de la luna solo sale con la maldición; después es un ataque psíquico normal.
			if (!(move as any).ssbxCurse) this.attrLastMove('[anim] Psychic');
		},
		onHit(target, source, move) {
			if (!(move as any).ssbxCurse) return;
			if (!target.trySetStatus('mal', source, move)) return false;
			source.m.ssbxMoonstare = true;
			this.directDamage(source.maxhp / 2, source, source);
		},
		target: "normal",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Pecharunt
	schizophrenicparanoia: {
		num: -2027,
		accuracy: true,
		basePower: 0,
		category: "Special",
		name: "Schizophrenic Paranoia",
		shortDesc: "Pierde 50% PS actuales y cura 50% máx. Si no es Veneno/Acero: -2 Evasión y Torment.",
		desc: "Si el usuario no es Pecharunt, se debilita. Nunca falla. El usuario se golpea a sí mismo y pierde la mitad " +
			"de sus PS actuales (si con eso baja al 50% o menos y tiene Berserk, se activa) y después recupera un 50% de " +
			"sus PS máximos. Si golpea a un rival que no es de tipo Veneno ni Acero, le baja 2 niveles la Evasión y le " +
			"aplica Torment (no puede usar el mismo movimiento dos veces seguidas). No hace daño al rival: no activa Red Card, " +
			"Eject Button ni nada que responda a un ataque.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, heal: 1 },
		ignoreImmunity: true,
		onTry(source, target, move) {
			if (source.species.baseSpecies === 'Pecharunt') return;
			// Si lo usa otro (con Patita Mañosa, por ejemplo), se debilita y no hace nada más.
			this.attrLastMove('[still]');
			this.faint(source, source, move);
			return null;
		},
		// Lo que se hace a sí mismo va antes de golpear: pasa aunque el rival se proteja.
		onPrepareHit(target, source, move) {
			const lastHP = source.hp;
			const damage = Math.floor(source.hp / 2);
			if (damage) this.damage(damage, source, source, move);
			if (source.hp && source.hp <= source.maxhp / 2 && lastHP > source.maxhp / 2 && source.hasAbility('berserk')) {
				this.boost({ spa: 1 }, source, source, this.dex.abilities.get('berserk'));
			}
			if (source.hp) this.heal(source.baseMaxhp / 2, source, source, move);
		},
		onHit(target, source, move) {
			if (target.hasType(['Poison', 'Steel'])) return;
			this.boost({ evasion: -2 }, target, source, move);
			target.addVolatile('torment', source, move);
		},
		target: "normal",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
	},
	// francofrancofranco (Annihilape). Con el resto de movimientos ya usados; mientras debilite al rival se repite solo (como Outrage, sin
	// confusión). Con 1 PP y sin poder volver a elegirlo después.
	furioso: {
		num: -2039,
		accuracy: 100,
		basePower: 150,
		category: "Physical",
		name: "Furioso",
		shortDesc: "Falla si no ha usado antes el resto. Si debilita al rival, se repite al turno siguiente. 1 vez.",
		desc: "Solo se puede usar si el usuario ya ha usado todos sus otros movimientos en algún momento del combate, aunque " +
			"se haya cambiado entre medias. Si debilita al rival, al turno siguiente se vuelve a usar solo (como Outrage: ni cambia ni elige " +
			"otro movimiento), y así hasta que un golpe no debilite al rival. No confunde al acabar. Después no se puede " +
			"volver a elegir en todo el combate.",
		pp: 1,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, punch: 1, failcopycat: 1, failmefirst: 1, noassist: 1, nosleeptalk: 1 },
		onDisableMove(pokemon) {
			if (!pokemon.volatiles['furioso'] && !canFurioso(pokemon)) pokemon.disableMove('furioso');
		},
		onTry(source) {
			return !!source.volatiles['furioso'] || canFurioso(source);
		},
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.isAlly(pokemon) || (!target.fainted && target.hp > 0)) return;
			(move as any).ssbxFuriosoKO = true;
		},
		onAfterMove(pokemon, target, move) {
			pokemon.m.ssbxFuriosoDone = true;
			if ((move as any).ssbxFuriosoKO && pokemon.hp) {
				pokemon.addVolatile('furioso', pokemon, move);
			} else {
				pokemon.removeVolatile('furioso');
			}
		},
		condition: {
			// Este turno y el siguiente; cada KO lo alarga. Si no llega a atacar (dormido, paralizado...), se acaba solo.
			duration: 2,
			noCopy: true,
			onRestart() {
				this.effectState.duration = 2;
			},
			onLockMove: 'furioso',
		},
		target: "normal",
		type: "Ghost",
		gen: 9,
		isNonstandard: "Custom",
	},
	// lanzallamasmou
	firegotcha: {
		num: -2028,
		accuracy: 90,
		basePower: 90,
		category: "Special",
		name: "Fire Gotcha",
		shortDesc: "El usuario recupera el 50% del daño que hace. 20% de quemar. Descongela.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, defrost: 1, heal: 1, metronome: 1 },
		drain: [1, 2],
		thawsTarget: true,
		secondary: { chance: 20, status: 'brn' },
		target: "allAdjacentFoes",
		type: "Fire",
		gen: 9,
		isNonstandard: "Custom",
	},
	// AuruINK
	transfixin: {
		num: -2029,
		accuracy: 100,
		basePower: 85,
		category: "Physical",
		name: "Transfixión",
		shortDesc: "Si debilita al rival, el daño que sobra se lo lleva el siguiente Pokémon que entre en su lado.",
		desc: "Si debilita al objetivo, el daño que no ha podido absorber (el que pasa de los PS que le quedaban) se lo " +
			"lleva directamente el siguiente Pokémon que entre en ese lado del campo.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, pulse: 1, metronome: 1 },
		// El último en mirar el daño (después de Sturdy, Focus Sash...): lo que pase de los PS que le quedan.
		onDamagePriority: -200,
		onDamage(damage, target, source, effect) {
			if (effect?.id !== 'transfixin' || typeof damage !== 'number') return;
			(effect as any).ssbxOverflow = damage - target.hp;
		},
		onAfterHit(target, source, move) {
			const overflow = Math.floor((move as any).ssbxOverflow || 0);
			if (target.hp || overflow <= 0) {
				// No lo ha debilitado: las jeringuillas vuelven al usuario (solo la animación).
				this.add('-activate', source, 'move: Transfixión', '[ssbxmsg] transfixreturn');
				return;
			}
			const side = target.side;
			const state = side.sideConditions['ssbxtransfix'];
			if (state) {
				state.damage += overflow;
			} else {
				side.addSideCondition('ssbxtransfix', source);
				side.sideConditions['ssbxtransfix'].damage = overflow;
			}
			this.add('-activate', source, 'move: Transfixión', '[ssbxmsg] transfixwait');
		},
		target: "normal",
		type: "Psychic",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Platanomajoncho
	papacaliente: {
		num: -2030,
		accuracy: 100,
		basePower: 0,
		category: "Status",
		name: "Papa Caliente",
		shortDesc: "Patata a uno al azar: explota en 1-3 turnos (25% PS, 50% quemar). Se pasa con contacto.",
		desc: "Lanza una patata ardiendo que cae al azar en el usuario o en el rival. Explota al final del turno, pasados " +
			"de 1 a 3 turnos (al azar): quita un 25% de los PS máximos y quema la mitad de las veces, también a los de tipo " +
			"Fuego. Cuando el que la tiene golpea con contacto, o lo golpean con contacto, la patata pasa al otro con los " +
			"turnos que le quedaban. Si el que la tiene sale del campo (cambio, U-turn, Roar...), explota antes de salir. " +
			"Solo puede haber una patata: si ya hay una, falla.",
		pp: 8,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, bullet: 1 },
		onTry(source) {
			if (!this.getAllActive().some(pokemon => pokemon.volatiles['papacaliente'])) return;
			this.add('-fail', source);
			this.attrLastMove('[still]');
			return null;
		},
		onHit(target, source) {
			const holder = this.randomChance(1, 2) ? source : target;
			if (!holder.addVolatile('papacaliente', source)) return false;
		},
		condition: {
			noCopy: true,
			onStart(pokemon) {
				// Al pasarla sigue la cuenta que llevaba; si es nueva, de 1 a 3 turnos.
				const passed = (this as any).ssbxPotatoTime;
				this.effectState.time = passed || this.random(1, 4);
				if (passed) {
					this.add('-start', pokemon, 'Papa Caliente', '[silent]');
				} else {
					this.add('-start', pokemon, 'Papa Caliente');
				}
			},
			onEnd(pokemon) {
				this.add('-end', pokemon, 'Papa Caliente', '[silent]');
			},
			// El que la tiene golpea con contacto: pasa al rival.
			onSourceDamagingHit(damage, target, source, move) {
				if (this.checkMoveMakesContact(move, source, target)) passPotato(this, source, target, move);
			},
			// Al que la tiene lo golpean con contacto: pasa al atacante.
			onDamagingHit(damage, target, source, move) {
				if (this.checkMoveMakesContact(move, source, target)) passPotato(this, target, source, move);
			},
			onResidualOrder: 24,
			onResidual(pokemon) {
				if (--this.effectState.time > 0) return;
				potatoBoom(this, pokemon);
			},
			// Explota al salir del campo, sea como sea (si lo debilita, el cambio se cancela).
			onSwitchOut(pokemon) {
				potatoBoom(this, pokemon);
			},
		},
		target: "normal",
		type: "Ice",
		gen: 9,
		isNonstandard: "Custom",
	},
	// LunaSnow
	'1000goles': {
		num: -2031,
		accuracy: 100,
		basePower: 20,
		basePowerCallback(pokemon, target, move) {
			const bp = Math.min(GOLES_MAX, move.basePower + 20 * pokemon.positiveBoosts());
			this.debug(`BP: ${bp}`);
			return bp;
		},
		category: "Physical",
		name: "1000 Goles",
		shortDesc: "Stored Power de tipo Acero: 20 + 20 por cada subida de stats del usuario (máximo 160).",
		desc: "Stored Power pero de tipo Acero (y físico): su potencia es 20 más 20 por cada subida de stats que tenga " +
			"el usuario, con un máximo de 160.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1, bullet: 1, metronome: 1 },
		target: "normal",
		type: "Steel",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Roren
	infinity: {
		num: -2032,
		accuracy: 100,
		basePower: 85,
		category: "Special",
		name: "Infinity",
		shortDesc: "Alto ratio de crítico. Con Darkinium Z: Imaginary Technique: Purple.",
		desc: "Alto ratio de crítico. Con el Darkinium Z, su " +
			"movimiento Z es Imaginary Technique: Purple (185 de potencia): borra todo lo del campo de los dos lados " +
			"(climas, campos, trampas, pantallas...), los objetos y los cambios de stats, y durante los 3 turnos " +
			"siguientes no se puede poner nada en el campo. Protect solo para el 30% de su daño.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		critRatio: 2,
		flags: { protect: 1, mirror: 1, metronome: 1 },
		target: "normal",
		type: "Dark",
		zMove: { basePower: 185 },
		gen: 9,
		isNonstandard: "Custom",
	},
	// Movimiento Z de Infinity (Roren, con Darkinium Z): ver getZMove en scripts.ts.
	imaginarytechniquepurple: {
		num: -2033,
		accuracy: true,
		basePower: 185,
		category: "Special",
		name: "Imaginary Technique: Purple",
		shortDesc: "Borra todo del campo, objetos y stats; 3 turnos sin poder poner nada. Protect solo para el 30%.",
		desc: "Movimiento Z de Infinity. Al impactar borra los climas, campos, Trick Room y demás, trampas, pantallas " +
			"y todo lo que haya en los dos lados del campo, los objetos y los cambios de stats de los Pokémon en el campo. " +
			"Durante los 3 turnos siguientes no se puede poner nada en el campo (ni clima, ni campo, ni trampas, ni " +
			"pantallas...). Si el rival se protege, solo para el 30% del daño.",
		pp: 1,
		priority: 0,
		flags: {},
		isZ: "darkiniumz",
		// El simulador deja pasar el 25% de un movimiento Z a través de Protect: 0.25 x 2.8 = 70%.
		onBasePower(basePower, source, target, move) {
			if (target.getMoveHitData(move).bypassProtect) return this.chainModify(2.8);
		},
		onAfterHit(target, source, move) {
			purpleVoid(this, source, move);
		},
		onAfterSubDamage(damage, target, source, move) {
			purpleVoid(this, source, move);
		},
		target: "normal",
		type: "Dark",
		gen: 9,
		isNonstandard: "Custom",
	},
	// Cleptomano (Titi~Wii): Knock Off siempre potenciado; se queda el objeto del rival (hasta 4 y ninguno repetido) y, con
	// el inventario lleno, le cambia uno suyo al azar por el del rival.
	knockoff: {
		inherit: true,
		onBasePower(basePower, source, target, move) {
			if (source.hasAbility('cleptomano')) return this.chainModify(1.5);
			return (BaseMoves.knockoff as any).onBasePower.call(this, basePower, source, target, move);
		},
		onAfterHit(target, source, move) {
			if (!source.hp || !source.hasAbility('cleptomano')) {
				(BaseMoves.knockoff as any).onAfterHit.call(this, target, source, move);
				return;
			}
			const item = target.takeItem(source);
			if (!item) return;
			this.add('-enditem', target, item.name, '[from] move: Knock Off', `[of] ${source}`);
			const bag = fullBag(source);
			// Uno que ya tiene no lo guarda: el rival lo pierde, como con cualquier Knock Off.
			if (bag.includes(item.id)) return;
			source.m.ssbxBag ||= [];
			let given = '';
			if (bag.length >= BAG_MAX) {
				given = this.sample(bag);
				if (given === source.item) {
					source.item = '';
					this.clearEffectState(source.itemState);
				} else {
					source.m.ssbxBag.splice(source.m.ssbxBag.indexOf(given), 1);
				}
			}
			this.add('-activate', source, 'ability: Cleptomano', `[ssbxmsg] ${given ? 'cleptoswap' : 'cleptosteal'}`,
				`[ssbxeffect] ${item.name}`, `[of] ${target}`);
			source.m.ssbxBag.push(item.id);
			syncBag(this, source);
			showBag(this, source);
			if (given && target.setItem(given, source, move)) {
				this.add('-item', target, this.dex.items.get(given).name, '[silent]');
			}
		},
	},
	// Ataque de la habilidad Cucharero (Eternity_Showdown). No lo lleva ningún set.
	cucharas: {
		num: -2101,
		accuracy: true,
		basePower: 10,
		category: "Special",
		name: "Cucharas",
		shortDesc: "Golpea 5 veces. Lo usa la habilidad Cucharero al final de cada turno.",
		pp: 1,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1 },
		multihit: 5,
		target: "normal",
		type: "Steel",
		gen: 9,
		isNonstandard: "Custom",
	},

	// Belly Drum (Umbreon, +Kaipro): Umbreon lo puede usar siempre, también con +6 de Ataque o con la mitad de los PS o
	// menos (si no le llegan los PS para pagarlo, se debilita). Con Soul Terrain, lo que cuesta cura en vez de hacer daño.
	bellydrum: {
		inherit: true,
		onHit(target) {
			const always = target.baseSpecies.baseSpecies === 'Umbreon';
			if (!always && (target.hp <= target.maxhp / 2 || target.boosts.atk >= 6 || target.maxhp === 1)) return false;
			if (this.field.isTerrain('soulterrain')) {
				this.heal(Math.floor(target.maxhp / 2), target, target, this.dex.conditions.get('soulterrain'));
			} else {
				this.directDamage(target.maxhp / 2);
			}
			this.boost({ atk: 12 }, target);
		},
		shortDesc: "Pierde el 50% de los PS. Ataque al máximo. Umbreon lo puede usar siempre. Soul Terrain: cura el 50%.",
		desc: "El usuario pierde la mitad de sus PS máximos y su Ataque sube al máximo. Falla si no le quedan PS para pagarlo " +
			"o si ya tiene el Ataque al máximo, menos con Umbreon, que lo puede usar siempre (si no le llegan los PS, se " +
			"debilita). Con Soul Terrain, en vez de perder la mitad de los PS, los recupera.",
	},

	// The Fool (Dorriggy): Spikes, Toxic Spikes y Sticky Web no le afectan.
	spikes: {
		inherit: true,
		condition: {
			...(BaseMoves.spikes.condition as any),
			onSwitchIn(pokemon: Pokemon) {
				if (foolAvoids(this, pokemon, 'spikes')) return;
				(BaseMoves.spikes.condition as any).onSwitchIn.call(this, pokemon);
			},
		},
	},
	toxicspikes: {
		inherit: true,
		condition: {
			...(BaseMoves.toxicspikes.condition as any),
			onSwitchIn(pokemon: Pokemon) {
				if (foolAvoids(this, pokemon, 'toxicspikes')) return;
				(BaseMoves.toxicspikes.condition as any).onSwitchIn.call(this, pokemon);
			},
		},
	},
	stickyweb: {
		inherit: true,
		condition: {
			...(BaseMoves.stickyweb.condition as any),
			onSwitchIn(pokemon: Pokemon) {
				if (foolAvoids(this, pokemon, 'stickyweb')) return;
				(BaseMoves.stickyweb.condition as any).onSwitchIn.call(this, pokemon);
			},
		},
	},
	// Quitar las rocas custom igual que el resto de trampas.
	rapidspin: {
		inherit: true,
		onAfterHit(target, pokemon, move) {
			(BaseMoves.rapidspin as any).onAfterHit.call(this, target, pokemon, move);
			if (!move.hasSheerForce) removeBurningRocks(this, pokemon.side, '[from] move: Rapid Spin', `[of] ${pokemon}`);
		},
		onAfterSubDamage(damage, target, pokemon, move) {
			(BaseMoves.rapidspin as any).onAfterSubDamage.call(this, damage, target, pokemon, move);
			if (!move.hasSheerForce && pokemon.hp) {
				removeBurningRocks(this, pokemon.side, '[from] move: Rapid Spin', `[of] ${pokemon}`);
			}
		},
	},
	mortalspin: {
		inherit: true,
		onAfterHit(target, pokemon, move) {
			(BaseMoves.mortalspin as any).onAfterHit.call(this, target, pokemon, move);
			if (!move.hasSheerForce) removeBurningRocks(this, pokemon.side, '[from] move: Mortal Spin', `[of] ${pokemon}`);
		},
		onAfterSubDamage(damage, target, pokemon, move) {
			(BaseMoves.mortalspin as any).onAfterSubDamage.call(this, damage, target, pokemon, move);
			if (!move.hasSheerForce && pokemon.hp) {
				removeBurningRocks(this, pokemon.side, '[from] move: Mortal Spin', `[of] ${pokemon}`);
			}
		},
	},
	defog: {
		inherit: true,
		onHit(target, source, move) {
			let success = (BaseMoves.defog as any).onHit.call(this, target, source, move);
			for (const side of [target.side, source.side]) {
				if (removeBurningRocks(this, side, '[from] move: Defog', `[of] ${source}`)) success = true;
			}
			return success;
		},
	},
	tidyup: {
		inherit: true,
		onHit(pokemon, target, move) {
			let removed = false;
			for (const side of [pokemon.side, ...pokemon.side.foeSidesWithConditions()]) {
				if (removeBurningRocks(this, side)) removed = true;
			}
			return (BaseMoves.tidyup as any).onHit.call(this, pokemon, target, move) || removed;
		},
	},
	gmaxwindrage: {
		inherit: true,
		self: {
			onHit(source) {
				let success = (BaseMoves.gmaxwindrage.self as any).onHit.call(this, source);
				for (const side of [source.side.foe, source.side]) {
					if (removeBurningRocks(this, side, '[from] move: G-Max Wind Rage', `[of] ${source}`)) success = true;
				}
				return success;
			},
		},
	},
	// Weather Ball y Terrain Pulse también cambian con los climas y campos custom: Ice Age (Hielo), Extreme Humidity (Agua) y
	// Eclipse (Siniestro).
	weatherball: {
		inherit: true,
		onModifyType(move, pokemon) {
			(BaseMoves.weatherball as any).onModifyType.call(this, move, pokemon);
			if (pokemon.effectiveWeather() === 'iceage') move.type = 'Ice';
			if (pokemon.effectiveWeather() === 'extremehumidity') move.type = 'Water';
		},
		onModifyMove(move, pokemon) {
			(BaseMoves.weatherball as any).onModifyMove.call(this, move, pokemon);
			if (['iceage', 'extremehumidity'].includes(pokemon.effectiveWeather())) move.basePower *= 2;
		},
	},
	terrainpulse: {
		inherit: true,
		onModifyType(move, pokemon) {
			if (ceterisActive(this)) return; // (Ceteris Paribus: como si no hubiera campo)
			(BaseMoves.terrainpulse as any).onModifyType.call(this, move, pokemon);
			// El Campo de Vientos afecta a todos, también a los que no tocan el suelo.
			if (this.field.isTerrain('downburstterrain')) move.type = 'Flying';
			if (!pokemon.isGrounded()) return;
			if (this.field.isTerrain('eclipseterrain')) move.type = 'Dark';
			if (this.field.isTerrain('soulterrain')) move.type = 'Ghost';
		},
		// La potencia ya se duplica con cualquier campo en el Terrain Pulse normal, pero solo si toca el suelo.
		onModifyMove(move, pokemon) {
			if (ceterisActive(this)) return;
			(BaseMoves.terrainpulse as any).onModifyMove.call(this, move, pokemon);
			if (this.field.isTerrain('downburstterrain') && !pokemon.isGrounded()) move.basePower *= 2;
		},
	},
	// Entropía (ElTintas): si el Metronome de la habilidad saca un movimiento de dos turnos, falla.
	metronome: {
		inherit: true,
		onHit(pokemon) {
			const moves = this.dex.moves.all().filter(move => (
				(!move.isNonstandard || move.isNonstandard === 'Unobtainable') &&
				move.flags['metronome']
			));
			let randomMove = '';
			if (moves.length) {
				moves.sort((a, b) => a.num - b.num);
				randomMove = this.sample(moves).id;
			}
			if (!randomMove) return false;
			if (pokemon.m.ssbxEntropiaMetronome && ssbxMultiTurn(this.dex.moves.get(randomMove))) {
				this.hint(`Entropia: Metronome picked ${this.dex.moves.get(randomMove).name}, a two-turn move, so it fails.`);
				return false;
			}
			this.actions.useMove(randomMove, pokemon);
		},
	},
	// Draconids' Fervent Wish: estas curaciones cuentan (solo si funcionan, es decir, si salen en el registro).
	wish: {
		inherit: true,
		condition: {
			...(BaseMoves.wish.condition as any),
			onEnd(target: Pokemon) {
				// Falta Envido (31-33): el Heal Bell llega con el Wish y solo cura a quien está en ese hueco.
				if (this.effectState.ssbxBell && target && !target.fainted && target.status) {
					this.add('-activate', target, 'move: Falta Envido', '[ssbxmsg] envidobell');
					target.cureStatus();
				}
				if (target && !target.fainted && !ssbxRefusesHeal(this, target, this.effectState.source)) {
					const damage = this.heal(this.effectState.hp, target, target);
					if (damage) {
						this.add('-heal', target, target.getHealth, '[from] move: Wish', '[wisher] ' + this.effectState.source.name);
						ssbxFerventWish(this, target, 'wish');
					}
				}
			},
		},
	},
	healpulse: {
		inherit: true,
		onHit(target, source, move) {
			// Made In Heaven: ya sale su propio aviso, sin el de "PS al máximo".
			if (target.hp < target.maxhp && ssbxRefusesHeal(this, target, source, move)) return this.NOT_FAIL;
			return (BaseMoves.healpulse as any).onHit.call(this, target, source, move);
		},
	},
	floralhealing: {
		inherit: true,
		onHit(target, source, move) {
			// Made In Heaven: ya sale su propio aviso, sin el de "PS al máximo".
			if (target.hp < target.maxhp && ssbxRefusesHeal(this, target, source, move)) return this.NOT_FAIL;
			return (BaseMoves.floralhealing as any).onHit.call(this, target, source, move);
		},
	},
	healingwish: {
		inherit: true,
		condition: {
			...(BaseMoves.healingwish.condition as any),
			onSwap(target: Pokemon) {
				if (ssbxRefusesHeal(this, target, this.effectState.source)) return;
				if (!target.fainted && (target.hp < target.maxhp || target.status)) {
					ssbxDirectHeal(this, target, target.maxhp);
					target.clearStatus();
					// Con Soul Terrain no cura (hace daño): sin el aviso de curación.
					if (!this.field.isTerrain('soulterrain')) this.add('-heal', target, target.getHealth, '[from] move: Healing Wish');
					target.side.removeSlotCondition(target, 'healingwish');
					ssbxFerventWish(this, target, 'healingwish');
				}
			},
		},
	},
	lunardance: {
		inherit: true,
		condition: {
			...(BaseMoves.lunardance.condition as any),
			onSwap(target: Pokemon) {
				if (ssbxRefusesHeal(this, target, this.effectState.source)) return;
				if (
					!target.fainted && (
						target.hp < target.maxhp ||
						target.status ||
						target.moveSlots.some(moveSlot => moveSlot.pp < moveSlot.maxpp)
					)
				) {
					ssbxDirectHeal(this, target, target.maxhp);
					target.clearStatus();
					for (const moveSlot of target.moveSlots) {
						moveSlot.pp = moveSlot.maxpp;
					}
					// Con Soul Terrain no cura (hace daño): sin el aviso de curación.
					if (!this.field.isTerrain('soulterrain')) this.add('-heal', target, target.getHealth, '[from] move: Lunar Dance');
					target.side.removeSlotCondition(target, 'lunardance');
					ssbxFerventWish(this, target, 'healingwish');
				}
			},
		},
	},
	courtchange: {
		inherit: true,
		onHitField(target, source, move) {
			// Intercambia también las rocas custom (solo en combates de 2 lados).
			let swapped = false;
			if (this.gameType !== 'freeforall') {
				for (const [id] of SSBX_ROCKS) {
					const mine = source.side.sideConditions[id];
					const theirs = source.side.foe.sideConditions[id];
					delete source.side.sideConditions[id];
					delete source.side.foe.sideConditions[id];
					if (mine) {
						source.side.foe.sideConditions[id] = mine;
						mine.target = source.side.foe;
					}
					if (theirs) {
						source.side.sideConditions[id] = theirs;
						theirs.target = source.side;
					}
					if (mine || theirs) swapped = true;
				}
			}
			const result = (BaseMoves.courtchange as any).onHitField.call(this, target, source, move);
			if (result === false && swapped) {
				this.add('-swapsideconditions');
				this.add('-activate', source, 'move: Court Change');
				return;
			}
			return result;
		},
	},
};
