// Habilidades custom de SSB X. Una por set, con el nombre del dueño encima.
const GAMBLER_MOVES = [
	'quiverdance', 'shellsmash', 'nastyplot', 'disable', 'taunt', 'courtchange', 'lightthatburnsthesky', 'partingshot',
	'growl', 'harden', 'metronome', 'lunardance', 'attract', 'forestscurse', 'holdhands', 'grudge', 'healingwish',
];
/** Trampas que hacen daño al entrar (Glitch cura en vez de dañar). */
const DAMAGE_HAZARDS = ['stealthrock', 'spikes', 'gmaxsteelsurge', 'burningrocks'];
/** Climas que pueden sustituir a Ice Age. */
const ICE_AGE_BREAKERS = ['desolateland', 'primordialsea', 'deltastream'];

/** Para habilidades que actúan al final del turno sobre un rival al azar. */
function randomFoe(pokemon: Pokemon, filter?: (foe: Pokemon) => boolean) {
	const foes = pokemon.foes().filter(foe => foe.hp && (!filter || filter(foe)));
	return foes.length ? pokemon.battle.sample(foes) : null;
}
// Las habilidades que usan un movimiento no añaden su propio "-activate": la línea del movimiento ya lleva
// "[from] ability: ..." y el cliente enseñaría el aviso dos veces.

/** Quita la carga de los movimientos de dos turnos (como Power Herb, sin gastar objeto). */
function skipCharge(battle: Battle, pokemon: Pokemon, target: Pokemon, move: ActiveMove, ability: string) {
	battle.add('-activate', pokemon, `ability: ${ability}`, '[ssbxmsg] charge');
	battle.attrLastMove('[still]');
	battle.addMove('-anim', pokemon, move.name, target);
	return false;
}
export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	// Ngolatria
	novemberrain: {
		shortDesc: "Al entrar: lluvia pesada (5 turnos, 8 con Damp Rock), insustituible. Los demás pesan el doble.",
		desc: "Al entrar al campo invoca lluvia pesada durante 5 turnos (8 con Damp Rock). La lluvia pesada tiene los " +
			"mismos efectos que la lluvia normal (Agua x1.5, Fuego x0.5), ningún otro clima la puede sustituir mientras " +
			"dura y duplica el peso de todos los Pokémon que no tengan November Rain.",
		name: "November Rain",
		onStart(source) {
			this.field.setWeather('primordialsea', source);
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
		shortDesc: "Al final de cada turno usa Leech Seed (sin fallar) sobre un rival al azar que no esté ya plantado.",
		name: "Plantera",
		onResidualOrder: 29,
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			const target = randomFoe(pokemon, foe => !foe.volatiles['leechseed'] && !foe.hasType('Grass'));
			if (!target) return;
			const move = this.dex.getActiveMove('leechseed');
			move.accuracy = true;
			this.actions.useMove(move, pokemon, { target });
		},
		// Aviso silencioso al entrar: el cliente le pone detrás la imagen de Plantera, transparente como un aura.
		onStart(pokemon) {
			this.add('-activate', pokemon, 'ability: Plantera', '[silent]');
		},
		flags: {},
		num: -1006,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Gogods
	mediotempo: {
		shortDesc: "Al entrar usa Trick Room (si ya estaba, lo quita, como el movimiento).",
		name: "Medio tempo",
		onStart(pokemon) {
			this.actions.useMove('trickroom', pokemon);
		},
		flags: {},
		num: -1007,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Lits
	eclipsesurge: {
		shortDesc: "Al entrar crea el Campo Eclipse (5 turnos): Siniestro x1.25 y cura 1/16; Hada y Fuego -25% Atk/SpA.",
		desc: "Al entrar al campo crea el Campo Eclipse durante 5 turnos (8 con Terrain Extender). Como cualquier " +
			"campo, afecta a los Pokémon en el suelo: los de tipo Siniestro recuperan 1/16 de sus PS al final de cada " +
			"turno, los movimientos de tipo Siniestro tienen un 25% más de potencia y los Pokémon de tipo Hada o Fuego " +
			"tienen un 25% menos de Ataque y At. Esp.",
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
		shortDesc: "Al entrar pone Tailwind. Además tiene Levitate.",
		name: "Made In Heaven",
		onStart(pokemon) {
			this.add('-activate', pokemon, 'ability: Made In Heaven');
			pokemon.side.addSideCondition('tailwind', pokemon, this.effect);
		},
		// La parte de Levitate está en scripts.ts (isGrounded).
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
		shortDesc: "Las trampas de daño le curan; Sticky Web no le baja stats; Toxic Spikes no le envenena.",
		name: "Glitch",
		onDamage(damage, target, source, effect) {
			if (!effect || !DAMAGE_HAZARDS.includes(effect.id)) return;
			this.heal(damage, target, target, this.effect);
			return false;
		},
		onTryBoost(boost, target, source, effect) {
			if (effect?.id !== 'stickyweb') return;
			let showMsg = false;
			let i: BoostID;
			for (i in boost) {
				if (boost[i]! < 0) {
					delete boost[i];
					showMsg = true;
				}
			}
			if (showMsg) this.add('-activate', target, 'ability: Glitch', '[ssbxmsg] stickyweb');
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
		shortDesc: "Enlazado al 1er Hada del equipo: ambos +1 Vel al entrar; si un rival la debilita, +2 Atk al entrar.",
		desc: "La Bella es el primer Pokémon de tipo Hada del equipo, en el orden del teambuilder. Mientras los dos " +
			"sigan con vida, ambos ganan +1 de Velocidad cada vez que entran al campo. Si un ataque de un rival " +
			"debilita a La Bella, este Pokémon gana +2 de Ataque cada vez que entra (y ya no +1 de Velocidad).",
		name: "La Bella y la Bestia",
		// El enlace, el +1 de La Bella y lo de "debilitada por un rival" están en la regla SSB X Sets (rulesets.ts).
		// "[ssbx] strong": el cliente le pone el aura rosa fuerte, que se queda el resto del combate.
		onStart(pokemon) {
			const bella: Pokemon | undefined = pokemon.m.ssbxBella;
			if (!bella) return;
			if (pokemon.m.ssbxBellaKilled) {
				this.add('-activate', pokemon, 'ability: La Bella y la Bestia', '[ssbx] strong', '[ssbxmsg] beast');
				this.boost({ atk: 2 }, pokemon, pokemon, null, true);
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
		shortDesc: "Al entrar pone Ice Age mientras esté en el campo: sin Fuego, Agua pasa a Hielo x1.2, Hielo x1.5 Def.",
		desc: "Al entrar pone el clima Ice Age, que dura mientras este Pokémon siga en el campo (como Desolate Land). " +
			"Ice Age: no se pueden usar movimientos de tipo Fuego; los movimientos de daño de tipo Agua pasan a ser de " +
			"tipo Hielo con un 20% más de potencia; los de tipo Hielo tienen x1.5 de Defensa. No hace daño de " +
			"granizo. Solo lo pueden sustituir Desolate Land, Primordial Sea (y November Rain) y Delta Stream.",
		name: "Ice Age",
		onStart(source) {
			this.field.setWeather('iceage');
		},
		onAnySetWeather(target, source, weather) {
			if (this.field.getWeather().id === 'iceage' && !ICE_AGE_BREAKERS.includes(weather.id)) return false;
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
		shortDesc: "Unaware. Al recibir un ataque, quita 3 PP al movimiento del atacante (como Eerie Spell).",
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
			const deducted = source.deductPP(lastMove.id, 3);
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
		shortDesc: "Al final de cada turno usa Metronome.",
		name: "Entropia",
		onResidualOrder: 29,
		// No actúa el turno en que entra a mitad de turno (como Speed Boost). Lo que haga el Metronome es solo para
		// este turno: los efectos "de un turno" (retroceso de Ice Fang, Protect, Roost, Follow Me, Quick Guard...)
		// se quitan al acabar, si no durarían todo el turno siguiente.
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive || !pokemon.activeTurns) return;
			const before = new Map<Pokemon | Side, Set<string>>();
			for (const p of this.getAllActive()) before.set(p, new Set(Object.keys(p.volatiles)));
			for (const side of this.sides) before.set(side, new Set(Object.keys(side.sideConditions)));
			this.actions.useMove('metronome', pokemon);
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
			if (this.field.getPseudoWeather('wonderroom')) return;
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
};
