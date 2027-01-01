'use strict';
// SSB X: en un mejor de 3 o de 5 de torneo, todos los combates llevan la marca del torneo y el número de la serie.
const assert = require('assert').strict;
const { makeUser } = require('../users-utils');

describe('Best-of tournament battles', () => {
	it('mark every game with the tournament and the number of the series', async () => {
		const users = [1, 2].map(i => makeUser(`Serie Player ${i}`, `127.0.2.${i}`));
		const room = Rooms.createChatRoom('serietest', 'Serie test', { isPrivate: true });
		const tour = { room, name: 'x', allowModjoin: true, onBattleWin() {}, onBattleJoin() {} };
		const team = 'Gengar||||lick||252,252,4,,,|||||';
		const game = Rooms.createBattle({
			format: 'gen9customgame@@@Best of = 3', tour, tourFinal: true, parentid: room.roomid, players: users.map(user => ({ user, team })),
		});
		await new Promise(resolve => { setTimeout(resolve, 300); });
		const battle = Rooms.get(game.bestOf.games[0].room);
		const number = /-(\d+)$/.exec(game.roomid)[1];
		try {
			assert(battle.log.log.includes(`|rated|Tournament battle (Final)|${number}`), battle.log.log.join('\n').slice(0, 500));
		} finally {
			battle.destroy();
			game.destroy();
			room.destroy();
			for (const user of users) {
				user.disconnectAll();
				user.destroy();
			}
		}
	});
});
