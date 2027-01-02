'use strict';
// SSB X: torneos suizos, equipo fijo y descalificación por no presentarse.

const assert = require('assert').strict;
const { makeUser } = require('../users-utils');
const { Swiss, swissRests } = require('../../dist/server/tournaments/generator-swiss');

const range = n => Array.from({ length: n }, (_, i) => i);
const fakePlayers = n => range(n).map(i => ({
	id: `j${i}`, name: `j${i}`, isBusy: false, inProgressMatch: null, game: { setPlayerUser() {} },
}));
/** Juega el torneo entero comprobando las reglas en cada ronda. */
function play(n, { drops = 0, win = () => Math.random() < 0.5 } = {}) {
	const players = fakePlayers(n);
	const gen = new Swiss();
	gen.freezeBracket(players);
	const met = new Set();
	let seen = 0, steps = 0, repeats = 0;
	while (!gen.isTournamentEnded()) {
		assert(++steps < 2000, 'se queda atascado');
		if (gen.rounds.length > seen) {
			seen = gen.rounds.length;
			const { matches, rest } = gen.rounds[seen - 1];
			const playing = matches.flatMap(m => [m.p1, m.p2]);
			if (rest) playing.push(rest);
			assert.deepEqual(playing.map(p => p.id).sort(), gen.active().map(p => p.id).sort(), 'todos juegan o descansan una vez');
			for (const { p1, p2 } of matches) {
				const key = [p1.id, p2.id].sort().join();
				if (met.has(key)) repeats++;
				met.add(key);
			}
			if (rest) {
				const wins = p => gen.entries.get(p).wins - (p === rest ? 1 : 0);
				const others = gen.active().filter(p => p !== rest && !gen.entries.get(p).rested);
				if (gen.entries.get(rest).rested === 1) assert(others.every(p => wins(p) >= wins(rest)), 'descansa de los que menos llevan');
				else assert.equal(others.length, 0, 'nadie repite descanso si queda otro');
			}
		}
		if (drops && Math.random() < 0.1) {
			drops--;
			const active = gen.active();
			gen.disqualifyUser(active[Math.floor(Math.random() * active.length)]);
			continue;
		}
		const match = gen.getAvailableMatches()[0];
		assert(match, 'hay combates');
		assert.equal(gen.setMatchResult(match, win(...match) ? 'win' : 'loss'), undefined);
	}
	return { gen, players, repeats };
}

describe('Swiss tournament generator', () => {
	beforeEach(() => swissRests.clear());

	it('ends with a single unbeaten player for every size, without rematches', () => {
		for (let n = 2; n <= 40; n++) {
			for (let k = 0; k < 15; k++) {
				const { gen, players, repeats } = play(n);
				// (con 5 puede no haber otra, según quién haya pasado libre)
				if (n !== 5) assert.equal(repeats, 0, `se repite un cruce con ${n}`);
				assert.equal(gen.unbeaten().length, 1);
				assert(gen.rounds.length <= Math.ceil(Math.log2(n)), `${gen.rounds.length} rondas con ${n}`);
				const results = gen.getResults();
				assert.deepEqual(results[0], gen.unbeaten());
				assert.equal(results.flat().length, n);
				const fights = gen.rounds.reduce((s, r) => s + r.matches.length + (r.rest ? 1 : 0), 0);
				assert.equal(players.reduce((s, p) => s + gen.entries.get(p).wins, 0), fights);
			}
		}
	});

	it('always finishes when players leave', () => {
		for (let k = 0; k < 1500; k++) {
			const n = 2 + Math.floor(Math.random() * 20);
			const { gen } = play(n, { drops: Math.floor(Math.random() * n) });
			const [winner] = gen.getResults();
			assert.equal(winner.length, 1);
			if (gen.active().length) assert(!gen.entries.get(winner[0]).out, 'no gana quien se ha ido');
		}
	});

	it('gives the first bye to whoever has had the fewest in past tournaments', () => {
		for (let k = 0; k < 50; k++) {
			for (const i of range(7)) swissRests.set(`j${i}`, i === 3 || i === 5 ? 1 : 2);
			const gen = new Swiss();
			gen.freezeBracket(fakePlayers(7));
			assert(['j3', 'j5'].includes(gen.rounds[0].rest.id));
		}
		// Quien no está en la lista no ha pasado libre nunca.
		swissRests.delete('j6');
		const gen = new Swiss();
		gen.freezeBracket(fakePlayers(7));
		assert.equal(gen.rounds[0].rest.id, 'j6');
	});

	it('always announces the battle that decides the tournament, and its loser is second', () => {
		let possible = 0;
		for (let k = 0; k < 4000; k++) {
			const n = 6 + k % 35;
			const gen = new Swiss();
			gen.freezeBracket(fakePlayers(n));
			let announced = new Map();
			let round = 0;
			while (!gen.isTournamentEnded()) {
				if (gen.rounds.length !== round) {
					round = gen.rounds.length;
					announced = new Map(gen.getAvailableMatches().map(m => [m, gen.isFinal(...m)]).filter(x => x[1]));
					assert(announced.size <= 1, 'un aviso por ronda como mucho');
				}
				const matches = gen.getAvailableMatches();
				gen.setMatchResult(matches[Math.floor(Math.random() * matches.length)], Math.random() < 0.5 ? 'win' : 'loss');
			}
			const [champion, second] = gen.standings();
			const [[match, kind]] = [...announced, [[], false]];
			assert(match.includes(champion) && match.includes(second), `${n}: sin anunciar`);
			if (kind === 'possible') possible++;
		}
		assert(possible > 100);
	});

	it('marks only the battle between the last two unbeaten players as the final', () => {
		for (let k = 0; k < 100; k++) {
			const gen = new Swiss();
			gen.freezeBracket(fakePlayers(16));
			let loser;
			while (!gen.isTournamentEnded()) {
				const match = gen.getAvailableMatches()[0];
				const final = gen.isFinal(...match);
				if (final) loser = match[1];
				const round = gen.rounds.length;
				gen.setMatchResult(match, 'win');
				if (final) assert.equal(round, 4);
				else if (gen.rounds.length === round && round === 4) assert(gen.unbeaten().length >= 1);
			}
			assert.equal(gen.rounds.length, 4);
			assert.equal(gen.standings()[1], loser);
		}
	});
});

describe('Swiss tournaments in a room', () => {
	let Tournament, tour, room, users, battles, originalPrep, originalCreate, log;
	const context = user => ({ connection: user.connections[0], sendReply() {}, modlog() {} });
	const ready = player => tour.ready(Users.getExact(player.id), context(Users.getExact(player.id)));
	const start = () => {
		tour.startTournament(context(users[0]));
	};
	const create = n => {
		room = Rooms.createChatRoom('swisstest', 'Swiss test', { isPrivate: true });
		log = [];
		const add = room.add.bind(room);
		room.add = message => { log.push(message); return add(message); };
		tour = new Tournament(room, Dex.formats.get('gen9customgame'), new Swiss(), '0', false);
		room.game = tour;
		users = range(n).map(i => {
			const user = makeUser(`Swiss Player ${i}`, `127.0.1.${i + 1}`);
			user.battleSettings.team = 'Pikachu||||thunderbolt|||||||]Gengar||||shadowball|||||||';
			user.joinRoom(room.roomid);
			tour.addUser(user, context(user));
			return user;
		});
	};

	before(() => {
		({ Tournament } = require('../../dist/server/tournaments'));
	});
	beforeEach(() => {
		swissRests.clear();
		battles = [];
		originalPrep = Ladders.Ladder.prototype.prepBattle;
		Ladders.Ladder.prototype.prepBattle = async function (connection) {
			return new Ladders.BattleReady(connection.user.id, this.formatid, { ...connection.user.battleSettings });
		};
		originalCreate = Rooms.createBattle;
		Rooms.createBattle = options => {
			const battle = {
				roomid: `battle-swisstest-${battles.length + 1}`,
				p1: options.players[0].user, p2: options.players[1].user,
				game: { score: [1, 0], startTimer() {} },
				setParent() {}, addRaw() { return this; }, update() {},
				options,
			};
			battles.push(battle);
			return battle;
		};
	});
	afterEach(() => {
		Ladders.Ladder.prototype.prepBattle = originalPrep;
		Rooms.createBattle = originalCreate;
		if (!tour.ended) tour.forceEnd();
		room.destroy();
		for (const user of users) {
			user.disconnectAll();
			user.destroy();
		}
	});
	const playRound = async () => {
		const done = battles.length;
		const round = tour.generator.rounds.length;
		for (const player of tour.players) if (player.id && player.pendingMatch) await ready(player);
		const mine = battles.slice(done);
		for (const battle of mine) tour.onBattleWin(battle, battle.p1.id);
		return { mine, round };
	};

	it('plays a whole tournament, announcing every round and sending the standings at the end', async () => {
		create(7);
		start();
		for (let i = 0; !tour.ended; i++) {
			assert(i < 4);
			const { mine } = await playRound();
			assert.equal(mine.length, 3);
		}
		assert.equal(battles.length, 9);
		assert.equal(battles.filter(b => b.options.tourFinal).length, 1);
		assert.equal(log.filter(l => /^\|tournament\|battlestart\|.*\|final$/.test(l)).length, 1);
		assert.equal(log.filter(l => l.includes('FINAL:')).length, 1);
		assert.deepEqual(log.filter(l => l.includes('<strong>Ronda')).map(l => /Ronda \d/.exec(l)[0]), ['Ronda 1', 'Ronda 2', 'Ronda 3']);
		const end = JSON.parse(log.find(l => l.startsWith('|tournament|end|')).slice('|tournament|end|'.length));
		assert.equal(end.generator, 'Swiss');
		assert.deepEqual(end.results.map(r => r.length), [1, 1, 2, 3]);
		const final = battles.find(b => b.options.tourFinal);
		assert.equal(end.results[1][0], final.p2.name); // gana siempre el p1
		assert.equal(end.bracketData.standings[1].finalist, true);
		assert.equal(end.bracketData.type, 'swiss');
		assert.equal(end.bracketData.standings[0].wins, 3);
		assert.equal(end.bracketData.standings.filter(p => p.rested).length, 3);
		assert(end.bracketData.standings.every(p => typeof p.name === 'string' && p.rounds.length === 3));
	});

	it('does not accept another team after the first battle, but accepts the same one in another order', async () => {
		create(4);
		start();
		await playRound();
		const player = tour.players.find(p => p.pendingMatch);
		const user = Users.getExact(player.id);
		const team = user.battleSettings.team;
		let popups = 0;
		user.popup = () => popups++;
		user.battleSettings.team = team.replace('shadowball', 'thunder');
		await ready(player);
		assert.equal(player.ready, null);
		assert.equal(popups, 1);
		user.battleSettings.team = team.split(']').reverse().join(']');
		await ready(player);
		assert(player.ready);
	});

	it('disqualifies both players if neither shows up, and nobody gets the win', () => {
		create(4);
		start();
		tour.autoDisqualifyTimeout = 300000;
		const [[p1, p2], [p3, p4]] = tour.generator.getAvailableMatches();
		const now = Date.now();
		for (const p of [p1, p2]) Object.assign(p, { lastActionTime: now - 301000, autoDisqualifyWarned: true });
		tour.runAutoDisqualify();
		assert(p1.isDisqualified && p2.isDisqualified);
		assert(!p3.isDisqualified && !p4.isDisqualified);
		assert.deepEqual([p1, p2].map(p => tour.generator.entries.get(p).wins), [0, 0]);
		p3.lastActionTime = now - 301000;
		p3.autoDisqualifyWarned = true;
		tour.runAutoDisqualify();
		assert(tour.ended);
		assert.equal(tour.generator.getResults()[0][0], p4);
	});

	it('warns 30 seconds before and disqualifies right when the time is over', () => {
		create(2);
		start();
		tour.autoDisqualifyTimeout = 300000;
		const [p1, p2] = tour.players;
		p1.lastActionTime = p2.lastActionTime = Date.now() - 265000;
		tour.runAutoDisqualify();
		assert(!p1.autoDisqualifyWarned);
		p1.lastActionTime -= 10000;
		tour.runAutoDisqualify();
		assert(p1.autoDisqualifyWarned && !p2.autoDisqualifyWarned);
		p1.lastActionTime -= 26000;
		tour.runAutoDisqualify();
		assert(p1.isDisqualified && tour.ended);
	});

	it('takes the win of the bye from whoever leaves without having played, but not from whoever has', async () => {
		create(5);
		start();
		const { rest } = tour.generator.rounds[0];
		assert.equal(tour.generator.entries.get(rest).wins, 1);
		tour.disqualifyUser(rest.id);
		let { wins, rested, losses } = tour.generator.entries.get(rest);
		assert.deepEqual([wins, rested, losses], [0, 0, 0]);

		tour.forceEnd();
		room.destroy();
		for (const user of users) {
			user.disconnectAll();
			user.destroy();
		}
		create(5);
		start();
		const player = tour.generator.rounds[0].rest;
		await playRound();
		await ready(player);
		await ready(player.pendingMatch[0] === player ? player.pendingMatch[1] : player.pendingMatch[0]);
		assert(player.isBusy);
		tour.disqualifyUser(player.id); // a mitad del combate: ese sí lo ha jugado
		({ wins, rested, losses } = tour.generator.entries.get(player));
		assert.deepEqual([wins, rested, losses], [1, 1, 1]);
	});

	it('hands out the win of a player who leaves in the middle of a battle', async () => {
		create(4);
		start();
		for (const p of tour.players) await ready(p);
		const quitter = tour.players.find(p => p.inProgressMatch);
		const rival = quitter.inProgressMatch.to;
		tour.disqualifyUser(quitter.id);
		assert.equal(tour.generator.entries.get(rival).wins, 1);
		assert(!rival.isBusy);
		const other = battles.find(b => ![b.p1.id, b.p2.id].includes(rival.id));
		tour.onBattleWin(other, other.p1.id);
		assert.equal(tour.generator.rounds.length, 2);
		assert(tour.generator.rounds[1].rest);
	});
});
