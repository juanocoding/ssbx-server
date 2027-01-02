/**
 * SSB X: suizo hasta que solo queda un invicto.
 *
 * - Nadie se elimina: en cada ronda todos juegan contra alguien con sus mismas victorias, sin repetir rival.
 * - Siendo impares, uno pasa libre y suma la victoria: de los que menos victorias llevan, el que menos veces ha pasado
 *   libre en los torneos anteriores (`swissRests`, lo trae Juanobot). Nadie pasa libre dos veces en el mismo torneo
 *   mientras quede otro que no lo haya hecho. Si luego se va sin haber jugado ningún combate, pierde esa victoria.
 * - Acaba al terminar la ronda en la que queda un solo invicto. Si no queda ninguno (se han ido), sigue hasta que haya
 *   uno con más victorias que los demás.
 */
import { Utils } from '../../lib/utils';
import type { TournamentPlayer } from './index';

/** userid → veces que ha pasado libre en los torneos oficiales. Se rellena con /ssbxdescansos. */
export const swissRests = new Map<string, number>();

interface SwissMatch {
	p1: TournamentPlayer;
	p2: TournamentPlayer;
	winner: TournamentPlayer | null;
}
interface SwissRound {
	matches: SwissMatch[];
	rest: TournamentPlayer | null;
}
interface Entry {
	wins: number;
	losses: number;
	rested: number;
	/** Ha empezado algún combate, o lo ha ganado porque su rival no estaba. */
	played: boolean;
	out: boolean;
	opponents: TournamentPlayer[];
}

/** Hasta cuántas combinaciones se prueban antes de permitir que se repita algún rival. */
const MAX_TRIES = 20000;

export class Swiss {
	readonly name = 'Swiss';
	/** Un empate no cuenta: se repite el combate. */
	readonly isDrawingSupported = false;
	isBracketFrozen = false;
	players: TournamentPlayer[] = [];
	entries = new Map<TournamentPlayer, Entry>();
	rounds: SwissRound[] = [];
	ended = false;
	/** Al acabar, quien ha perdido la final (o el combate entre invictos que la decidió): queda segundo aunque empate a victorias. */
	finalist: TournamentPlayer | null = null;
	/** Los que se descalifican a la vez por no presentarse: si faltan los dos de un combate, no lo gana nadie. */
	noShows = new Set<TournamentPlayer>();

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor
	constructor(modifier?: string) {}

	getPendingBracketData(players: TournamentPlayer[]) {
		return { type: 'tree', rootNode: null };
	}
	getBracketData() {
		return {
			type: 'swiss',
			round: this.rounds.length,
			ended: this.ended,
			standings: this.standings().map(p => {
				const { wins, losses, rested, out } = this.entries.get(p)!;
				return {
					name: p.name, wins, losses, rested, out, strength: this.strength(p), finalist: this.ended && p === this.finalist,
					rounds: this.rounds.map(round => {
						if (round.rest === p) return { state: 'rest' };
						const match = round.matches.find(m => m.p1 === p || m.p2 === p);
						if (!match) return null;
						const vs = match.p1 === p ? match.p2 : match.p1;
						if (match.winner) return { state: match.winner === p ? 'win' : 'loss', vs: vs.name };
						if (this.isOver(match)) return { state: 'loss', vs: vs.name };
						const battle = match.p1.inProgressMatch?.to === match.p2 ? match.p1.inProgressMatch.room.roomid : null;
						return battle ? { state: 'inprogress', vs: vs.name, room: battle } : { state: 'available', vs: vs.name };
					}),
				};
			}),
		};
	}
	freezeBracket(players: TournamentPlayer[]) {
		this.players = players;
		this.isBracketFrozen = true;
		for (const p of players) this.entries.set(p, { wins: 0, losses: 0, rested: 0, played: false, out: false, opponents: [] });
		this.nextRound();
	}

	/** Un combate que ya no se va a jugar y no ha ganado nadie: faltaron los dos. */
	isOver(match: SwissMatch) {
		return !!match.winner || (this.entries.get(match.p1)!.out && this.entries.get(match.p2)!.out);
	}
	active() {
		return this.players.filter(p => !this.entries.get(p)!.out);
	}
	unbeaten() {
		return this.active().filter(p => !this.entries.get(p)!.losses);
	}
	/** Las victorias que suman los rivales que le han tocado: con las mismas victorias, va delante quien los tuvo mejores. */
	strength(p: TournamentPlayer) {
		return this.entries.get(p)!.opponents.reduce((sum, o) => sum + this.entries.get(o)!.wins, 0);
	}
	/** La clasificación: victorias y, a igualdad, las victorias de los rivales que le han tocado (no da puntos). */
	standings() {
		const champion = this.ended ? this.leader() : null;
		return Utils.sortBy([...this.players], p => {
			const { wins, losses, out } = this.entries.get(p)!;
			const place = p === champion ? 0 : this.ended && p === this.finalist ? 1 : 2;
			return [place, -wins, -this.strength(p), losses];
		});
	}
	/** El único invicto o, si no queda ninguno, el que más victorias lleva él solo. */
	leader(): TournamentPlayer | null {
		const unbeaten = this.unbeaten();
		if (unbeaten.length) return unbeaten.length === 1 ? unbeaten[0] : null;
		const active = this.active();
		const most = Math.max(...active.map(p => this.entries.get(p)!.wins));
		const top = active.filter(p => this.entries.get(p)!.wins === most);
		return top.length === 1 ? top[0] : null;
	}

	nextRound() {
		const active = this.active();
		if (active.length < 2) {
			this.ended = true;
			return;
		}
		const order = Utils.sortBy(Utils.shuffle([...active]), p => -this.entries.get(p)!.wins);
		// Entre los que pueden pasar libre, el primero con el que nadie tenga que repetir rival.
		const rests: (TournamentPlayer | null)[] = active.length % 2 ? this.restCandidates(active) : [null];
		// Los dos últimos invictos juegan siempre entre ellos, aunque por abajo se repita un cruce (pasa con 5 jugadores).
		const unbeaten = this.unbeaten();
		const final: [TournamentPlayer, TournamentPlayer][] = unbeaten.length === 2 && !rests.includes(unbeaten[0]) && !rests.includes(unbeaten[1]) ?
			[[unbeaten[0], unbeaten[1]]] : [];
		const without = (rest: TournamentPlayer | null) => order.filter(p => p !== rest && !final.flat().includes(p));
		let rest = rests[0], pairs = null;
		for (const candidate of rests) {
			pairs = this.pair(without(candidate), false);
			if (!pairs) continue;
			rest = candidate;
			break;
		}
		pairs ||= this.pair(without(rest), true)!;
		if (rest) {
			const entry = this.entries.get(rest)!;
			entry.rested++;
			entry.wins++;
		}
		pairs.unshift(...final);
		for (const [p1, p2] of pairs) {
			this.entries.get(p1)!.opponents.push(p2);
			this.entries.get(p2)!.opponents.push(p1);
		}
		const round: SwissRound = { matches: pairs.map(([p1, p2]) => ({ p1, p2, winner: null })), rest };
		this.rounds.push(round);
	}
	/** Quién puede pasar libre: los que menos victorias llevan; primero, los que menos veces lo han hecho en otros torneos. */
	restCandidates(active: TournamentPlayer[]) {
		const fewest = (list: TournamentPlayer[], key: 'rested' | 'wins') => {
			const min = Math.min(...list.map(p => this.entries.get(p)![key]));
			return list.filter(p => this.entries.get(p)![key] === min);
		};
		return Utils.sortBy(Utils.shuffle(fewest(fewest([...active], 'rested'), 'wins')), p => swissRests.get(p.id) || 0);
	}
	/**
	 * Empareja la lista (ya ordenada por victorias): cada uno con el más cercano a sus victorias con quien no haya jugado.
	 * Si no se puede sin repetir rival, devuelve null; con `repeat`, se repite lo menos posible.
	 */
	pair(list: TournamentPlayer[], repeat: boolean): [TournamentPlayer, TournamentPlayer][] | null {
		let tries = 0;
		const met = (a: TournamentPlayer, b: TournamentPlayer) => this.entries.get(a)!.opponents.filter(o => o === b).length;
		const solve = (rest: TournamentPlayer[]): [TournamentPlayer, TournamentPlayer][] | null => {
			if (!rest.length) return [];
			if (++tries > MAX_TRIES) return null;
			const [p1, ...others] = rest;
			for (const p2 of repeat ? Utils.sortBy([...others], o => met(p1, o)) : others) {
				if (!repeat && met(p1, p2)) continue;
				const pairs = solve(others.filter(o => o !== p2));
				if (pairs) return [[p1, p2], ...pairs];
			}
			return null;
		};
		return solve(list);
	}

	getAvailableMatches() {
		if (!this.isBracketFrozen) return 'BracketNotFrozen';
		const matches: [TournamentPlayer, TournamentPlayer][] = [];
		for (const match of this.rounds[this.rounds.length - 1]?.matches || []) {
			if (!this.isOver(match) && !match.p1.isBusy && !match.p2.isBusy) matches.push([match.p1, match.p2]);
		}
		return matches;
	}
	/**
	 * ¿Es la final? Sí, si son los dos últimos invictos. 'possible', si hay algún invicto más, pero todos juegan contra
	 * alguien que ya ha perdido: si pierden, este combate ha decidido el torneo.
	 */
	isFinal(p1: TournamentPlayer, p2: TournamentPlayer): boolean | 'possible' {
		const unbeaten = this.unbeaten();
		if (!unbeaten.includes(p1) || !unbeaten.includes(p2)) return false;
		if (unbeaten.length === 2) return true;
		const pending = this.rounds[this.rounds.length - 1].matches.filter(m => !m.winner);
		const canLose = (p: TournamentPlayer) => {
			const match = pending.find(m => m.p1 === p || m.p2 === p);
			return !!match && !unbeaten.includes(match.p1 === p ? match.p2 : match.p1);
		};
		return unbeaten.every(p => p === p1 || p === p2 || canLose(p)) && 'possible';
	}
	setMatchResult([p1, p2]: [TournamentPlayer, TournamentPlayer], result: string, score?: number[]) {
		if (!this.isBracketFrozen) return 'BracketNotFrozen';
		if (!['win', 'loss'].includes(result)) return 'InvalidMatchResult';
		if (!this.entries.has(p1) || !this.entries.has(p2)) return 'UserNotAdded';
		const match = this.rounds[this.rounds.length - 1].matches.find(m => m.p1 === p1 && m.p2 === p2);
		if (!match || match.winner) return 'InvalidMatch';
		this.entries.get(p1)!.played = this.entries.get(p2)!.played = true;
		this.finish(match, result === 'win' ? p1 : p2);
		this.advance();
	}
	finish(match: SwissMatch, winner: TournamentPlayer) {
		const loser = winner === match.p1 ? match.p2 : match.p1;
		match.winner = winner;
		this.entries.get(winner)!.wins++;
		this.entries.get(loser)!.losses++;
	}
	/**
	 * Se va del torneo con lo que lleve ganado, menos la victoria de pasar libre si no ha jugado nada. Si tenía un combate
	 * pendiente, lo gana su rival.
	 */
	disqualifyUser(user: TournamentPlayer) {
		if (!this.isBracketFrozen) return 'BracketNotFrozen';
		const entry = this.entries.get(user)!;
		const match = this.rounds[this.rounds.length - 1].matches.find(m => !m.winner && (m.p1 === user || m.p2 === user));
		if (match) {
			const rival = match.p1 === user ? match.p2 : match.p1;
			if (user.inProgressMatch?.to === rival || rival.inProgressMatch?.to === user) entry.played = true;
			if (this.entries.get(rival)!.out) {
				// (el otro se fue antes y no se presentó: no gana ninguno)
				entry.losses++;
			} else if (this.noShows.has(rival)) {
				entry.losses++;
			} else {
				this.entries.get(rival)!.played = true;
				this.finish(match, rival);
			}
		}
		if (!entry.played) {
			entry.wins -= entry.rested;
			entry.rested = 0;
		}
		entry.out = true;
		user.game.setPlayerUser(user, null);
		this.advance();
	}
	/** Si ha terminado la ronda, acaba el torneo o empieza la siguiente. */
	advance() {
		if (this.ended) return;
		if (this.rounds[this.rounds.length - 1].matches.some(m => !this.isOver(m))) return;
		if (this.leader() || this.active().length < 2) {
			this.ended = true;
			const champion = this.leader();
			const last = this.rounds[this.rounds.length - 1].matches.find(m => m.winner === champion);
			if (champion && last && !this.entries.get(champion)!.losses) {
				const loser = last.p1 === champion ? last.p2 : last.p1;
				if (this.entries.get(loser)!.losses === 1) this.finalist = loser;
			}
			return;
		}
		this.nextRound();
	}

	isTournamentEnded() {
		return this.isBracketFrozen && this.ended;
	}
	/** El ganador, el finalista (si ha habido final) y, detrás, los demás agrupados por victorias. */
	getResults() {
		if (!this.isTournamentEnded()) return 'TournamentNotEnded';
		const [champion, ...others] = this.standings();
		const results: TournamentPlayer[][] = [[champion]];
		if (others[0] && others[0] === this.finalist) results.push([others.shift()!]);
		let wins = -1;
		for (const p of others) {
			if (this.entries.get(p)!.wins !== wins) results.push([]);
			wins = this.entries.get(p)!.wins;
			results[results.length - 1].push(p);
		}
		return results;
	}
}
