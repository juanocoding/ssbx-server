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
/** Quita la carga de los movimientos de dos turnos (como Power Herb, sin gastar objeto). */
function skipCharge(battle: Battle, pokemon: Pokemon, target: Pokemon, move: ActiveMove, ability: string) {
	battle.add('-activate', pokemon, `ability: ${ability}`);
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
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			const target = randomFoe(pokemon);
			if (!target) return;
			this.add('-activate', pokemon, 'ability: Cucharero');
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
			"movimientos de contacto usan su At. Esp. si es mayor que su Ataque, al entrar al campo usa Snarl y no " +
			"recibe daño indirecto (como Magic Guard).",
		name: "Medio Malo",
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			if (move.type === 'Dark') return this.chainModify(1.5);
		},
		onModifyMove(move, pokemon) {
			if (!pokemon.item || !move.flags['contact'] || move.category === 'Status') return;
			if (pokemon.getStat('spa', false, true) > pokemon.getStat('atk', false, true)) move.overrideOffensiveStat = 'spa';
		},
		onStart(pokemon) {
			if (!pokemon.item) return;
			this.add('-activate', pokemon, 'ability: Medio Malo');
			this.actions.useMove('snarl', pokemon);
		},
		onDamage(damage, target, source, effect) {
			if (target.item && effect.effectType !== 'Move') {
				if (effect.effectType === 'Ability') this.add('-activate', source, 'ability: ' + effect.name);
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
			this.add('-activate', source, "ability: Gambler's Fallacy");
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
			this.add('-activate', pokemon, 'ability: Plantera');
			this.actions.useMove(move, pokemon, { target });
		},
		flags: {},
		num: -1006,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Gogods
	mediotempo: {
		shortDesc: "Al entrar pone Trick Room (si ya está, no lo quita).",
		name: "Medio tempo",
		onStart(pokemon) {
			if (this.field.getPseudoWeather('trickroom')) return;
			this.add('-activate', pokemon, 'ability: Medio tempo');
			this.field.addPseudoWeather('trickroom', pokemon, this.effect);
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
				this.add('-ability', target, 'Temporada de Primavera');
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
		shortDesc: "Al entrar, los rivales pasan a tener Mummy hasta que cambien.",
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
			if (showMsg) this.add('-activate', target, 'ability: Glitch');
		},
		onSetStatus(status, target, source, effect) {
			if (effect?.id === 'toxicspikes') {
				this.add('-activate', target, 'ability: Glitch');
				return false;
			}
		},
		flags: {},
		num: -1012,
		gen: 9,
		isNonstandard: "Custom",
	},
	// Justfranco (PENDIENTE: hay que decidir cómo se elige "La Bella")
	labellaylabestia: {
		shortDesc: "(Efecto pendiente de aclarar: de momento no hace nada.)",
		name: "La Bella y la Bestia",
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
		shortDesc: "Hada y Volador x1.25. Confundido no se golpea: en vez de eso ese ataque va con +15%.",
		desc: "Los movimientos de tipo Hada y Volador tienen un 25% más de potencia. Cuando está confundido, en los " +
			"turnos en los que se golpearía a sí mismo (33%) no lo hace: usa su movimiento con un 15% más de potencia.",
		name: "Lucy in the sky with diamonds",
		onBasePowerPriority: 21,
		onBasePower(basePower, attacker, defender, move) {
			if (move.type === 'Fairy' || move.type === 'Flying') return this.chainModify([5120, 4096]);
		},
		// La parte de la confusión está en conditions.ts (confusion y ssbxlucy).
		flags: {},
		num: -1015,
		gen: 9,
		isNonstandard: "Custom",
	},
	// +daniel UX mur
	iceage: {
		shortDesc: "Al entrar pone Ice Age mientras esté en el campo (granizo fuerte: ver descripción).",
		desc: "Al entrar pone el clima Ice Age, que dura mientras este Pokémon siga en el campo (como Desolate Land). " +
			"Ice Age: los que no son de tipo Hielo pierden 1/16 de sus PS cada turno; no se pueden usar movimientos de " +
			"tipo Fuego; los movimientos de daño de tipo Agua pasan a ser de tipo Hielo con un 20% más de potencia; los " +
			"de tipo Hielo tienen x1.5 de Defensa y son inmunes a los ataques de tipo Hielo. Solo lo pueden sustituir " +
			"Desolate Land, Primordial Sea (y November Rain) y Delta Stream.",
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
		flags: {},
		num: -1017,
		gen: 9,
		isNonstandard: "Custom",
	},
	// %Buchi
	bosquebrumoso: {
		shortDesc: "Solo en Ivysaur: al entrar +4 Def y +4 SpD; tiene siempre los efectos de Mist y Safeguard.",
		name: "Bosque Brumoso",
		onStart(pokemon) {
			if (pokemon.species.baseSpecies !== 'Ivysaur') return;
			this.boost({ def: 4, spd: 4 }, pokemon);
		},
		// Mist: los rivales no le pueden bajar stats.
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
			if (showMsg && !(effect as ActiveMove).secondaries) this.add('-activate', target, 'ability: Bosque Brumoso');
		},
		// Safeguard: los rivales no le pueden poner estados, confusión ni Yawn.
		onSetStatus(status, target, source, effect) {
			if (target.species.baseSpecies !== 'Ivysaur' || !effect || !source || target === source) return;
			if (effect.id === 'yawn') return;
			if (effect.effectType === 'Move' && !effect.secondaries) this.add('-activate', target, 'ability: Bosque Brumoso');
			return null;
		},
		onTryAddVolatile(status, target, source, effect) {
			if (target.species.baseSpecies !== 'Ivysaur' || !source || target === source) return;
			if (status.id === 'confusion' || status.id === 'yawn') {
				if (effect?.effectType === 'Move' && !effect.secondaries) this.add('-activate', target, 'ability: Bosque Brumoso');
				return null;
			}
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
			this.add('-activate', source, 'move: Eerie Spell', lastMove.name, deducted, '[from] ability: Réquiem', `[of] ${target}`);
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
		onBasePower(basePower, pokemon, target, move) {
			if (move.typeChangerBoosted === this.effect) return this.chainModify([4915, 4096]);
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
		onResidual(pokemon) {
			if (!pokemon.hp || !pokemon.isActive) return;
			this.add('-activate', pokemon, 'ability: Entropia');
			this.actions.useMove('metronome', pokemon);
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
