// Objetos cambiados en SSB X.
export const Items: import('../../../sim/dex-items').ModdedItemDataTable = {
	// Toma Jeito Vagabunda (Luna): la Sablenite es la piedra activadora de Wigglytuff, así que no se le puede quitar.
	sablenite: {
		inherit: true,
		onTakeItem(item, source) {
			if (source.baseSpecies.baseSpecies === 'Wigglytuff' && source.baseAbility === 'tomajeitovagabunda') return false;
			return !item.megaStone?.[source.baseSpecies.baseSpecies];
		},
	},
};
