// Habilidades custom de SSB X. Una por set, con el nombre del dueño encima.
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
};
