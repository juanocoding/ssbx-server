// Movimientos custom de SSB X. Uno por set, con el nombre del dueño encima.
const WEATHERS = ['sunnyday', 'raindance', 'sandstorm', 'snowscape'];
const TERRAINS = ['electricterrain', 'grassyterrain', 'mistyterrain', 'psychicterrain'];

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
		onPrepareHit(target, source) {
			this.attrLastMove('[still]');
			this.add('-anim', source, 'Psychic', source);
		},
		onHitField(target, source, move) {
			this.field.setWeather(this.sample(WEATHERS), source, move);
			this.field.setTerrain(this.sample(TERRAINS), source, move);
			// "Genera" Gravity y Trick Room: si ya están, se quedan (Trick Room normal se quitaría al repetirlo).
			if (!this.field.getPseudoWeather('gravity')) this.field.addPseudoWeather('gravity', source, move);
			if (!this.field.getPseudoWeather('trickroom')) this.field.addPseudoWeather('trickroom', source, move);
		},
		target: "all",
		type: "Psychic",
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
					if (move.isNonstandard === 'Custom' && move.id !== 'patitamaosa') options.push({ id: move.id, owner: ally });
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
		isNonstandard: "Custom",
	},
};
