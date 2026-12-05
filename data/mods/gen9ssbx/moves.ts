// Movimientos custom de SSB X. Uno por set, con el nombre del dueño encima.
// Tipo, categoría, potencia, PP, precisión y flags salen del formulario de La cocina (los PP ya son los finales).
import { Moves as BaseMoves } from '../../moves';

const WEATHERS = ['sunnyday', 'raindance', 'sandstorm', 'snowscape'];
const TERRAINS = ['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain'];

/** Rocas Ardientes (de burning rock) también se quitan con Rapid Spin, Mortal Spin, Defog y Tidy Up. */
function removeBurningRocks(battle: Battle, side: Side, ...from: string[]) {
	if (!side.removeSideCondition('burningrocks')) return false;
	battle.add('-sideend', side, 'Burning Rocks', ...from);
	return true;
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
			if (!this.field.getPseudoWeather('gravity')) this.field.addPseudoWeather('gravity', source, move);
			if (!this.field.getPseudoWeather('trickroom')) this.field.addPseudoWeather('trickroom', source, move);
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
	// +juano
	cuervopunzada: {
		num: -2003,
		accuracy: 100,
		basePower: 75,
		category: "Physical",
		name: "Cuervopunzada",
		shortDesc: "Siempre es crítico. El usuario cambia a otro miembro del equipo.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1 },
		willCrit: true,
		selfSwitch: true,
		target: "normal",
		type: "Flying",
		gen: 9,
		isNonstandard: "Custom",
	},
	// ROSADITO
	dragonbreak: {
		num: -2004,
		accuracy: 100,
		basePower: 80,
		category: "Physical",
		name: "Dragon break",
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
			this.add('-start', source, 'typechange', next.join('/'), '[from] move: Dragon break');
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
		shortDesc: "Al golpear pasa al rival las bajadas de stats y el estado del usuario. Si falla por precisión, el usuario cae.",
		pp: 24,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		// Se hace al calcular el daño: ya ha acertado y el Ataque del usuario cuenta sin sus bajadas.
		onBasePower(basePower, source, target, move) {
			if ((move as any).ssbxBetrayed) return;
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
			const status = source.status;
			if (status) {
				source.cureStatus();
				target.trySetStatus(status, source, move);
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
		shortDesc: "Envenena y provoca (Taunt) al rival. Si hace algo, el usuario cambia a otro miembro del equipo.",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, reflectable: 1, mirror: 1, sound: 1, bypasssub: 1 },
		onHit(target, source, move) {
			const poisoned = target.trySetStatus('psn', source, move);
			const taunted = target.addVolatile('taunt', source, move);
			// Como Parting Shot: si no consigue ni envenenar ni provocar, no cambia.
			if (!poisoned && !taunted) {
				delete move.selfSwitch;
				return false;
			}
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
		name: "La maldición de ahmed adil",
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
		basePower: 80,
		category: "Special",
		name: "Pressurized Steam",
		shortDesc: "Supereficaz contra Planta, Dragón y Volador.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1 },
		onEffectiveness(typeMod, target, type) {
			if (['Grass', 'Dragon', 'Flying'].includes(type)) return 1;
		},
		target: "normal",
		type: "Water",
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
	// +Clorodulce (PENDIENTE: el efecto no está claro, de momento solo daña)
	tesis: {
		num: -2010,
		accuracy: 100,
		basePower: 80,
		category: "Special",
		name: "tesis",
		shortDesc: "(Efecto pendiente de aclarar: de momento solo hace daño.)",
		pp: 32,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, mirror: 1, heal: 1 },
		target: "normal",
		type: "Dark",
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
		name: "burning rock",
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
		accuracy: 95,
		basePower: 0,
		category: "Status",
		name: "Switching Jail",
		shortDesc: "En el siguiente turno el rival no puede usar movimientos que cambian (U-turn, Volt Switch...).",
		pp: 8,
		noPPBoosts: true,
		priority: 0,
		flags: { protect: 1, reflectable: 1, mirror: 1 },
		volatileStatus: 'switchingjail',
		condition: {
			// Puesto este turno, dura hasta el final del siguiente (que es cuando el rival elige movimiento).
			duration: 2,
			onStart(pokemon) {
				this.add('-start', pokemon, 'move: Switching Jail');
			},
			onDisableMove(pokemon) {
				for (const slot of pokemon.moveSlots) {
					if (this.dex.moves.get(slot.id).selfSwitch) pokemon.disableMove(slot.id);
				}
			},
			onEnd(pokemon) {
				this.add('-end', pokemon, 'move: Switching Jail', '[silent]');
			},
		},
		target: "normal",
		type: "Normal",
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
		accuracy: 100,
		basePower: 25,
		basePowerCallback(pokemon) {
			return 25 + 5 * pokemon.side.totalFainted;
		},
		category: "Physical",
		name: "Fury Stinger",
		shortDesc: "2-5 golpes. +5 de potencia por cada aliado debilitado. +1 Atk si debilita al rival.",
		pp: 16,
		noPPBoosts: true,
		priority: 0,
		flags: { contact: 1, protect: 1, mirror: 1 },
		multihit: [2, 5],
		onAfterMoveSecondarySelf(pokemon, target, move) {
			if (!target || target.fainted || target.hp <= 0) this.boost({ atk: 1 }, pokemon, pokemon, move);
		},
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
			if (pokemon.getItem().isBerry) pokemon.eatItem(true);
			this.heal(pokemon.baseMaxhp / 4, pokemon, pokemon);
			if (pokemon.item) return;
			const berry = this.sample(['petayaberry', 'apicotberry', 'ganlonberry']);
			if (pokemon.setItem(berry)) this.add('-item', pokemon, pokemon.getItem(), '[from] move: MM..FOOD');
		},
		target: "self",
		type: "Poison",
		gen: 9,
		isNonstandard: "Custom",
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

	// Quitar Rocas Ardientes (burning rock) igual que el resto de trampas.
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
	courtchange: {
		inherit: true,
		onHitField(target, source, move) {
			// Intercambia también las Rocas Ardientes (solo en combates de 2 lados).
			let swapped = false;
			if (this.gameType !== 'freeforall') {
				const mine = source.side.sideConditions['burningrocks'];
				const theirs = source.side.foe.sideConditions['burningrocks'];
				delete source.side.sideConditions['burningrocks'];
				delete source.side.foe.sideConditions['burningrocks'];
				if (mine) {
					source.side.foe.sideConditions['burningrocks'] = mine;
					mine.target = source.side.foe;
				}
				if (theirs) {
					source.side.sideConditions['burningrocks'] = theirs;
					theirs.target = source.side;
				}
				swapped = !!(mine || theirs);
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
