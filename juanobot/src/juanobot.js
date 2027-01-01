// Juanobot en SSB X: crea los torneos del calendario, apunta todos los combates y publica las stats, la tabla y las replays.
import fs from 'node:fs';
import path from 'node:path';
import { analizar } from './analisis.js';
import { textoAviso, tocaAvisar } from './aviso.js';
import { CALENDARIO, SISTEMA, SISTEMAS, TIERS, fechaCorta, leerPedido } from './calendario.js';
import { calendarioHTML } from './calendario-html.js';
import { clasificar } from './cuadro.js';
import { esc, sleep, toID } from './util.js';

const DUENOS = new Set(['#', '&', '~']);
/** Quién puede crear torneos de test en las otras salas (Chiqui Mafias, donde solo entran G+ y nadie tiene rango de sala). */
const VOCES = new Set(['+', '%', '@', '*', ...DUENOS]);
const BLOQUE = 200; // combates por bloque en la web: solo se vuelven a subir los bloques que cambian
const TIPOS = {
	oficial: { texto: '🏆 Torneo oficial', color: 0xe0a43c },
	test: { texto: '🧪 Torneo de test', color: 0x6e8bff },
	amistosa: { texto: '🤝 Amistosa', color: 0x8b8b93 },
	antes: { texto: '🤝 Amistosa', color: 0x8b8b93 },
};
const LISTA_SISTEMAS = 'suizo (si no pones nada), round robin, elimination o double elimination';
/** Minutos para presentarse a cada combate de torneo. */
const PLAZO = 5;
/** Texto de un jugador en Discord: sin formato ni menciones. */
const plano = s => String(s).replace(/[*_~`|\\<>@#:[\]()]/g, c => (c === '@' ? '@\u200b' : `\\${c}`));
/** Texto en el chat de Showdown: sin su formato (**, __, ``, [[ ]]). */
const chat = s => String(s).replace(/[*_~`[\]\\^]/g, '');

/** [comando, para qué sirve, ejemplo, quién puede] */
export const AYUDA = [
	['.torneo TIER', 'Crea el torneo oficial que toca en el calendario, siempre suizo: 1 punto por victoria y 2 extra para el ganador.', '.torneo SSB Random Battle', '#'],
	['.torneo', 'Dice qué torneo oficial toca ahora.', '', '#'],
	['.torneotest TIER, SISTEMA', 'Torneo de prueba de cualquier tier. No cuenta para la tabla.', '.torneotest SSB UU', '#'],
	['.empezarssb', 'Empieza el SSB: desde entonces se pueden crear torneos oficiales.', '', 'juano'],
	['.forcetorneo TIER, SISTEMA', 'Torneo oficial con otra tier en lugar de la que toca ese día.', '.forcetorneo No Pivot', 'juano'],
	['/calendario', 'Enseña el calendario con los ganadores y la guía de restricciones. Con !calendario lo ve toda la sala.', '', 'Todos (con !, +)'],
	['.ayuda', 'Enseña esta lista.', '', 'Todos'],
];
/** En las otras salas, solo lo que se puede usar allí. */
const AYUDA_OTRAS = AYUDA.filter(([c]) => /^(\.torneotest|\/calendario|\.ayuda)/.test(c)).map(([c, que, ej, quien]) => [c, que, ej, c.startsWith('.torneotest') ? '+' : quien]);
const ayudaHTML = lista => `<b>Comandos de Juanobot</b><table border="1" cellspacing="0" cellpadding="4" style="border-collapse:collapse;margin:4px 0">` +
	`<tr><th>Comando</th><th>Para qué sirve</th><th>Quién</th></tr>${lista.map(([c, que, ej, quien]) =>
		`<tr><td><b>${esc(c)}</b></td><td>${esc(que)}${ej ? `<br /><small>Ejemplo: <code>${esc(ej)}</code></small>` : ''}</td><td>${esc(quien)}</td></tr>`).join('')}</table>` +
	`<b>SISTEMA:</b> ${LISTA_SISTEMAS}.<br /><b>TIER:</b> ${Object.values(TIERS).map(t => esc(t.nombre)).join(', ')}.`;

export class Juanobot {
	constructor({ cliente, datos, web, capturas, carpetaPartidas, enlaceReplay, sala = 'lobby', otrasSalas = [], admin = 'juano', esperas = {} }) {
		Object.assign(this, { cliente, datos, web, capturas, carpetaPartidas, enlaceReplay, sala, otrasSalas, admin });
		this.esperas = { crear: 10_000, comprobar: 10_000, cierre: 4_000, partidas: 2_000, reintento: 30_000, ...esperas };
		datos.cuentas = () => cliente.cuentas;
		this.mesas = new Map(); // sala → mesa(sala)
		this.calendario = null; // el último mandado al servidor (null: aún no está en la sala)
		this.descansos = null; // igual, con cuántas veces ha pasado libre cada uno
		this.sucio = true; // hay cambios sin subir a la web
		this.subidos = new Map(); // bloque → texto ya subido
		this.fallos = 0;
		cliente.on('chat', m => this.alChat(m));
		cliente.on('linea', l => this.alLinea(l));
		cliente.on('entrado', s => this.alEntrar(s));
		cliente.on('desconectado', () => { this.calendario = this.descansos = null; for (const m of this.mesas.values()) { m.vivo = false; m.pendiente = null; } });
	}
	get e() { return this.datos.estado; }
	esMia(sala) { return sala === this.sala || this.otrasSalas.includes(sala); }
	/**
	 * El torneo de una sala: cada una lleva el suyo. pendiente: pedido con /tour create, aún no ha salido en la sala.
	 * vivo: el activo se ha visto en la sala desde la última conexión. activo: se guarda en estado.json.
	 */
	mesa(sala = this.sala) {
		const { datos } = this, principal = sala === this.sala;
		if (!this.mesas.has(sala)) {
			this.mesas.set(sala, {
				sala, principal, pendiente: null, vivo: false,
				get activo() { return datos.estado.torneos[principal ? datos.estado.activo : datos.estado.activos[sala]] ?? null; },
				set activo(t) {
					if (principal) datos.estado.activo = t?.id ?? null;
					else if (t) datos.estado.activos[sala] = t.id;
					else delete datos.estado.activos[sala];
				},
			});
		}
		return this.mesas.get(sala);
	}

	iniciar() {
		for (const sala of [this.sala, ...this.otrasSalas]) this.cliente.entrar(sala);
		this.cliente.conectar();
		this.bucle(() => this.recogerPartidas(), this.esperas.partidas);
		this.bucle(() => this.trabajar(), 1_000);
	}
	async bucle(fn, pausa) {
		while (!this.parado) {
			try { await fn(); } catch (err) { console.error('[bot]', err); }
			await sleep(pausa);
		}
	}
	parar() { this.parado = true; this.cliente.cerrar(); }
	decir(texto, sala = this.sala) { this.cliente.decir(sala, texto); }

	// ─────────────── Comandos ───────────────

	alChat({ sala, rango, nombre, id, texto }) {
		if (!this.esMia(sala)) return;
		const mesa = this.mesa(sala), { principal } = mesa;
		const m = /^\.([a-z]+)(?:\s+(.*))?$/i.exec(texto.trim());
		if (!m) return;
		const cmd = m[1].toLowerCase(), resto = (m[2] ?? '').trim();
		const esAdmin = id === this.admin && rango === '~';
		const quien = { nombre, esAdmin, esDueno: esAdmin || DUENOS.has(rango), puedeTest: esAdmin || (principal ? DUENOS : VOCES).has(rango) };
		const comandos = { torneo: 'cmdTorneo', forcetorneo: 'cmdForce', torneotest: 'cmdTest', empezarssb: 'cmdEmpezar' };
		// En las otras salas (Chiqui Mafias), solo torneos de test: los oficiales son de la principal.
		if (comandos[cmd] && cmd !== 'torneotest' && !principal) return this.decir('Los torneos oficiales se crean en la sala principal. Aquí puedes usar .torneotest TIER, SISTEMA.', sala);
		if (comandos[cmd]) return this[comandos[cmd]](quien, resto, mesa);
		// Un # la enseña a toda la sala; a los demás se les contesta solo a ellos, para no llenar el chat.
		if (cmd === 'ayuda' || cmd === 'comandos') this.cliente.decir(sala, `${quien.esDueno ? '/addhtmlbox ' : `/sendprivatehtmlbox ${id}, `}${ayudaHTML(principal ? AYUDA : AYUDA_OTRAS)}`);
	}
	cmdEmpezar({ esAdmin }) {
		if (!esAdmin) return this.decir('Solo juano puede empezar el SSB.');
		if (this.e.empezado) return this.decir(`El SSB ya ha empezado. ${this.textoSiguiente()}`);
		this.e.empezado = new Date().toISOString();
		this.cambio();
		this.decir(`**¡Empieza el Super Sala Bros!** ${this.textoSiguiente()}`);
	}
	textoSiguiente() {
		const d = CALENDARIO[this.e.siguiente];
		if (!d) return 'El calendario de la temporada ya está completo.';
		return `Toca ${TIERS[d.tier].nombre} (${fechaCorta(d.fecha)}${d.x > 1 ? `, puntos x${d.x}` : ''}): .torneo ${TIERS[d.tier].nombre}`;
	}
	/** Lo común a los tres comandos. Devuelve el pedido o null (ya ha contestado). */
	leer(resto, cmd, mesa) {
		const hay = mesa.activo ?? mesa.pendiente;
		if (hay) {
			this.decir(`Ya hay un torneo en marcha (${hay.tierNombre}). Cuando acabe, se puede crear otro.`, mesa.sala);
			return null;
		}
		const p = leerPedido(resto);
		if (!p.tier) {
			this.decir(p.textoTier ? `No conozco la tier "${chat(p.textoTier).slice(0, 40)}". Son: ${Object.values(TIERS).map(t => t.nombre).join(', ')}.` : `Escribe .${cmd} TIER${cmd === 'torneo' ? '' : `, SISTEMA. Sistemas: ${LISTA_SISTEMAS}`}.`, mesa.sala);
			return null;
		}
		return p;
	}
	cmdTorneo({ esDueno, nombre }, resto, mesa) {
		if (!esDueno) return this.decir('Los torneos los crean los # de la sala.');
		if (!this.e.empezado) return this.decir('Todavía no ha empezado el SSB: juano tiene que usar .empezarssb. Para probar, .torneotest TIER.');
		const toca = CALENDARIO[this.e.siguiente];
		if (mesa.activo && !resto) return this.decir(`Ahora mismo se juega ${mesa.activo.tierNombre}.`);
		if (!toca || !resto) return this.decir(this.textoSiguiente());
		const p = this.leer(resto, 'torneo', mesa);
		if (!p) return;
		if (p.tier !== toca.tier) return this.decir(`${TIERS[p.tier].nombre} no es la que toca. ${this.textoSiguiente()}`);
		if ((p.sistema ?? SISTEMA) !== SISTEMA || p.sobra) return this.decir(`Los torneos oficiales son siempre suizos: .torneo ${TIERS[p.tier].nombre}`);
		this.crear({ tipo: 'oficial', p, x: toca.x, fecha: toca.fecha, nombre }, mesa);
	}
	cmdForce({ esAdmin, nombre }, resto, mesa) {
		if (!esAdmin) return this.decir('.forcetorneo solo lo puede usar juano.');
		if (!this.e.empezado) return this.decir('Primero empieza el SSB con .empezarssb.');
		const p = this.leer(resto, 'forcetorneo', mesa);
		if (!p) return;
		const toca = CALENDARIO[this.e.siguiente];
		if (!toca) return this.decir('El calendario de la temporada ya está completo: no hay día que sustituir.');
		this.crear({ tipo: 'oficial', p, x: toca.x, fecha: toca.fecha, sustituye: p.tier === toca.tier ? null : toca.tier, nombre }, mesa);
	}
	cmdTest({ puedeTest, nombre }, resto, mesa) {
		if (!puedeTest) return this.decir(`Los torneos los crean los ${mesa.principal ? '#' : '+'} de la sala.`, mesa.sala);
		const p = this.leer(resto, 'torneotest', mesa);
		if (p) this.crear({ tipo: 'test', p, x: 1, nombre }, mesa);
	}

	/** La hora, sin repetir la de otro torneo (dos salas pueden crear a la vez). */
	idNuevo(letra) {
		const usados = new Set([...Object.keys(this.e.torneos), ...[...this.mesas.values()].map(m => m.pendiente?.id)]);
		let n = Date.now();
		while (usados.has(letra + n.toString(36))) n++;
		return letra + n.toString(36);
	}
	crear({ tipo, p, x, fecha = null, sustituye = null, nombre }, mesa) {
		const tier = TIERS[p.tier];
		if (!p.sistema && p.sobra) return this.decir(`No conozco el sistema "${chat(p.sobra).slice(0, 40)}". Son: ${LISTA_SISTEMAS}.`, mesa.sala);
		const sistema = p.sistema ?? SISTEMA;
		if (tipo === 'oficial' && !tier.formato) return this.decir(`${tier.nombre} todavía no tiene sus reglas en el servidor, así que no puede ser oficial. Se puede probar con .torneotest.`);
		// (contando el que se esté creando a la vez en otra sala)
		const numero = (tipo === 'oficial' ? this.e.oficiales : this.e.tests) + 1 + [...this.mesas.values()].filter(m => m !== mesa && m.pendiente?.tipo === tipo).length;
		const formato = tier.formato ?? tier.provisional;
		const este = mesa.pendiente = {
			id: this.idNuevo(tipo === 'oficial' ? 'o' : 't'), tipo, numero, tier: p.tier, tierNombre: tier.nombre, sistema, formato, x, fecha, sustituye,
			nombre: `SSB X ${tipo === 'oficial' ? `nº ${numero}` : `Test ${numero}`}: ${tier.nombre}`,
			creadoPor: nombre, creado: Date.now(), inicio: null, fin: null, estado: 'abierto', puestos: [], salas: [],
		};
		this.ponerDescansos();
		this.decir(`/tour create ${formato}, ${SISTEMAS[sistema].orden}, ${este.nombre}`, mesa.sala);
		setTimeout(() => {
			if (mesa.pendiente !== este) return;
			mesa.pendiente = null;
			this.decir('No he podido crear el torneo (¿hay otro juego en la sala o el servidor se va a reiniciar?).', mesa.sala);
		}, this.esperas.crear).unref?.();
	}

	// ─────────────── Torneos ───────────────

	alLinea({ sala, cmd, p, historial }) {
		if (!this.esMia(sala) || cmd !== 'tournament') return;
		const mesa = this.mesa(sala), { activo } = mesa;
		const [, que, ...r] = p;
		// Al (re)entrar, la sala repite lo último que pasó: de ahí solo interesa si acabó el torneo que había en marcha.
		if (historial) {
			if (que === 'end' && activo) this.alAcabar(JSON.parse(r.join('|')), true, mesa);
			return;
		}
		if (que === 'create') this.alCrear({ formato: r[0], sistema: r[1], nombre: r[3] || r[0] }, mesa);
		else if (que === 'update') {
			const d = JSON.parse(r.join('|') || '{}');
			if (d.format && d.generator && d.format === activo?.nombre) mesa.vivo = true;
			else if (d.format && d.generator && !activo && !mesa.pendiente) this.alCrear({ formato: d.teambuilderFormat ?? d.format, sistema: d.generator, nombre: d.format }, mesa);
		} else if (que === 'start' && activo) {
			Object.assign(activo, { estado: 'jugando', inicio: Date.now() });
			this.cambio();
		} else if (que === 'battlestart' && activo) {
			activo.salas.push(r[2]);
			const aviso = { final: `¡EMPIEZA LA FINAL de ${activo.tierNombre}!`, possiblefinal: `¡Duelo de invictos en ${activo.tierNombre}, PUEDE SER LA FINAL!` }[r[3]];
			if (aviso && !activo.aMano) this.decir(`/wall 🏆 ${aviso} ${chat(r[0])} vs. ${chat(r[1])}: <<${r[2]}>>`, mesa.sala);
			this.datos.guardar();
		} else if (que === 'forceend' && activo) this.anular('El torneo se ha cancelado', mesa);
		else if (que === 'end') this.alAcabar(JSON.parse(r.join('|')), false, mesa);
	}
	alCrear({ formato, sistema, nombre }, mesa) {
		let t = mesa.pendiente?.nombre === nombre ? mesa.pendiente : null;
		if (t) mesa.pendiente = null;
		else {
			if (mesa.activo?.nombre === nombre) return;
			// Creado a mano con /tour (solo puede un ~): no es de los del bot, así que sus combates van al resto de partidas.
			const tier = Object.keys(TIERS).find(k => TIERS[k].formato === toID(formato)) ?? null;
			t = {
				id: this.idNuevo('t'), tipo: 'amistosa', numero: 0, tier, tierNombre: tier ? TIERS[tier].nombre : nombre, sistema: toID(sistema).replace(/^single/, ''),
				formato: toID(formato), x: 1, fecha: null, sustituye: null, nombre, creadoPor: '', creado: Date.now(), inicio: null, fin: null, estado: 'abierto', puestos: [], salas: [],
				aMano: true,
			};
		}
		if (t.tipo === 'oficial') this.e.oficiales = t.numero;
		else if (t.tipo === 'test') this.e.tests = Math.max(this.e.tests, t.numero);
		this.e.torneos[t.id] = t;
		mesa.activo = t;
		mesa.vivo = true;
		this.cambio();
		if (t.aMano) return;
		// Quien no se presenta en PLAZO minutos queda fuera, y los combates llevan siempre el temporizador.
		const { mejorDe } = TIERS[t.tier];
		if (mejorDe) this.decir(`/tour rules Best Of = ${mejorDe}`, mesa.sala);
		this.decir('/tour forcetimer on', mesa.sala);
		this.decir(`/tour autodq ${PLAZO}`, mesa.sala);
		const partes = [t.tipo === 'oficial' ? `**Torneo oficial nº ${t.numero}: ${t.tierNombre}**` : `**Torneo de test: ${t.tierNombre}** (no cuenta para la tabla)`];
		if (t.x > 1) partes.push(`¡Puntos x${t.x}!`);
		if (t.sustituye) partes.push(`Sustituye a ${TIERS[t.sustituye].nombre}.`);
		if (!TIERS[t.tier].formato) partes.push('Las reglas de esta tier aún no están: se juega con las normales de SSB X.');
		if (mejorDe) partes.push(`Cada ronda es al mejor de ${mejorDe}.`);
		partes.push(`${mesa.principal ? 'Un #' : 'Cualquiera de la sala'} lo empieza con el botón Start o /tour start.`);
		this.decir(partes.join(' '), mesa.sala);
		// Las reglas del día y los Pokémon baneados (server/chat-plugins/ssbx-tiers.ts).
		if (TIERS[t.tier].formato && !/^gen9ssbx(randombattle|doublesrandombattle|timemachine.*)?$/.test(t.formato)) this.decir(`!permitidos ${t.formato}`, mesa.sala);
	}
	/** Tras entrar en la sala: si el torneo que había ya no está, es que el servidor se reinició. */
	alEntrar(sala) {
		if (!this.esMia(sala)) return;
		if (sala === this.sala) this.calendario = this.descansos = ''; // se vuelve a mandar, por si el servidor no lo tiene
		const mesa = this.mesa(sala), t = mesa.activo;
		if (!t) return;
		setTimeout(() => {
			if (mesa.activo === t && !mesa.vivo && this.cliente.listo) this.anular('El servidor se ha reiniciado y el torneo se ha perdido', mesa);
		}, this.esperas.comprobar).unref?.();
	}
	anular(motivo, mesa) {
		const t = mesa.activo;
		Object.assign(t, { estado: 'anulado', fin: Date.now() });
		if (t.tipo === 'oficial') this.e.oficiales = t.numero - 1; // no gasta ni su número ni su día
		mesa.activo = null;
		this.cambio();
		if (!t.aMano) this.decir(`${motivo}: no cuenta.${t.tipo === 'oficial' ? ` ${this.textoSiguiente()}` : ''}`, mesa.sala);
	}
	alAcabar(fin, historial, mesa) {
		const t = mesa.activo;
		if (!t || fin.format !== t.nombre) return;
		const { puestos } = clasificar(fin, t.tipo === 'oficial' ? t.x : 0);
		t.puestos = puestos.map(j => ({ p: this.datos.persona(j.nick, this.cliente.cuentas), nick: j.nick, puesto: j.puesto, puntos: j.puntos, v: j.v, d: j.d, e: j.e, ...(j.l ? { l: j.l } : {}) }));
		Object.assign(t, { estado: 'fin', fin: Date.now() });
		mesa.activo = null;
		if (t.tipo === 'oficial') this.e.siguiente++;
		const para = Date.now() + this.esperas.cierre; // el último combate llega un poco después
		if (t.tipo !== 'amistosa') this.e.tareas.push({ que: 'resumen', id: t.id, para });
		if (t.tipo === 'oficial') this.e.tareas.push({ que: 'tabla', para });
		this.cambio();
		if (historial) return;
		const de = n => t.puestos.filter(j => j.puesto === n).map(j => `${chat(j.nick)}${j.puntos ? ` (+${j.puntos})` : ''}`).join(' y ');
		this.decir(`🏆 **${de(1)}** gana ${t.tipo === 'oficial' ? `el torneo oficial nº ${t.numero}` : 'el torneo'} de ${t.tierNombre}.` +
			(t.sistema === 'swiss' ? `${de(2) ? ` 2.º: ${de(2)}.` : ''}${de(3) ? ` 3.º: ${de(3)}.` : ''}` :
				`${de(2) ? ` Finalista: ${de(2)}.` : ''}${de(3) ? ` ${t.sistema === 'elimination' ? 'Semis' : '3.º y 4.º'}: ${de(3)}.` : ''}`), mesa.sala);
		if (t.tipo === 'oficial') this.decir(this.textoSiguiente());
	}

	// ─────────────── Combates ───────────────

	/** Lee los combates que ha dejado el servidor, los apunta y borra el fichero. */
	async recogerPartidas() {
		let ficheros;
		try { ficheros = fs.readdirSync(this.carpetaPartidas).filter(f => f.endsWith('.json')).sort(); } catch { return; }
		if (ficheros.length && !Object.keys(this.cliente.cuentas).length) return; // sin las cuentas no se sabe de quién es cada nick
		for (const f of ficheros) {
			const ruta = path.join(this.carpetaPartidas, f);
			try {
				const cruda = JSON.parse(fs.readFileSync(ruta, 'utf8'));
				if (cruda.players.some(j => !this.cliente.cuentas[j.id])) await this.cliente.pedirLogin().catch(() => {});
				this.apuntar(cruda);
			} catch (err) {
				console.error(`[bot] No he podido leer la partida ${f}:`, err);
				try { fs.renameSync(ruta, `${ruta}.mala`); } catch {}
				continue;
			}
			fs.unlinkSync(ruta);
		}
	}
	apuntar(cruda) {
		const a = analizar(cruda);
		// Su torneo: el que anunció ese combate en la sala; si el bot no lo vio, el último con ese nombre.
		const conNombre = cruda.tour ? Object.values(this.e.torneos).filter(t => t.nombre === cruda.tour.name && t.creado <= cruda.time) : [];
		const torneo = conNombre.find(t => t.salas.includes(cruda.bestOf ?? cruda.roomid)) ?? conNombre.sort((x, y) => y.creado - x.creado)[0];
		const id = cruda.roomid.replace(/^battle-/, '').replace(/-[a-z0-9]+pw$/, '');
		const partida = {
			id, r: cruda.replay, t: cruda.time, f: cruda.format.name, n: a.turnos, g: a.ganador,
			...(cruda.tour ? { tour: cruda.tour.name, to: torneo?.id ?? null } : {}),
			...(cruda.bestOf ? { bo: cruda.bestOf } : {}),
			j: a.jugadores.map(j => ({
				p: this.datos.persona(j.nick, this.cliente.cuentas), n: j.nick,
				m: j.mons.map(({ e, a: mote, k, x, u }) => ({ e, ...(mote !== e ? { a: mote } : {}), k, x, u })),
			})),
		};
		if (!this.datos.anadirPartida(partida)) return;
		for (const j of partida.j) this.e.personas[j.p].nicks[toID(j.n)].c++;
		if (!cruda.importada) this.e.tareas.push({ que: 'replay', id }); // las de antes del bot, solo a las stats
		this.cambio();
	}

	// ─────────────── Web y Discord ───────────────

	cambio() { this.sucio = true; this.datos.guardar(); }

	/** Deja en el servidor el calendario con los ganadores (/calendario), si ha cambiado. */
	ponerCalendario() {
		if (this.calendario === null || !this.cliente.listo) return;
		const html = calendarioHTML({
			torneos: Object.values(this.e.torneos), siguiente: this.e.siguiente,
			persona: p => ({ nombre: this.datos.nombre(p), pokemon: this.e.personas[p]?.set?.e ?? null }),
		});
		if (html === this.calendario) return;
		this.calendario = html;
		this.decir(`/ssbxcalendario ${html}`);
	}

	/** Le dice al servidor cuántas veces ha pasado libre cada uno, para el reparto del suizo. */
	ponerDescansos() {
		if (this.descansos === null || !this.cliente.listo || !Object.keys(this.cliente.cuentas).length) return;
		const lista = JSON.stringify(this.datos.descansos());
		if (lista === this.descansos) return;
		this.descansos = lista;
		this.decir(`/ssbxdescansos ${lista}`);
	}
	/** A las 21:30 de cada día de torneo, el aviso del canal de noticias. Una vez al día. */
	avisar(ahora = Date.now()) {
		const d = tocaAvisar(ahora);
		if (!d || this.e.avisado === d.fecha) return;
		this.e.avisado = d.fecha;
		this.e.tareas.unshift({ que: 'aviso', fecha: d.fecha });
		this.datos.guardar();
	}
	async mandarAviso({ fecha }) {
		const d = tocaAvisar();
		if (d?.fecha !== fecha) return; // se ha hecho tarde (la web o Discord no iban): mejor no avisar que avisar mal
		await this.web.discord('noticias', { content: textoAviso(d) });
	}

	/** Sube lo que haya cambiado y hace las tareas pendientes en orden. Si falla, lo reintenta; nada se pierde. */
	async trabajar() {
		this.ponerCalendario();
		this.ponerDescansos();
		this.avisar();
		if (Date.now() < (this.hasta ?? 0) || !Object.keys(this.cliente.cuentas).length) return;
		try {
			if (this.sucio) await this.publicar();
			const tarea = this.e.tareas[0];
			if (!tarea || Date.now() < (tarea.para ?? 0)) return;
			if (tarea.para) {
				await this.recogerPartidas();
				if (this.sucio) await this.publicar();
			}
			await this[{ replay: 'mandarReplay', resumen: 'mandarResumen', tabla: 'mandarTabla', aviso: 'mandarAviso' }[tarea.que]](tarea);
			this.e.tareas.splice(this.e.tareas.indexOf(tarea), 1);
			this.datos.guardar();
			this.fallos = 0;
		} catch (err) {
			this.fallos++;
			console.error(`[bot] No he podido publicar (intento ${this.fallos}):`, err.message);
			// Un mensaje que Discord o la web rechazan siempre no puede atascar los siguientes.
			const tarea = this.e.tareas[0];
			if (this.fallos >= 5 && [400, 413, 422].includes(err.estado) && tarea) {
				console.error('[bot] Descarto la tarea', JSON.stringify(tarea));
				this.e.tareas.shift();
				this.datos.guardar();
				this.fallos = 0;
			}
			this.hasta = Date.now() + Math.min(this.esperas.reintento * Math.max(1, this.fallos), 5 * 60_000);
		}
	}

	async publicar() {
		this.sucio = false;
		try {
			await this.ponerSets();
			const { datos } = this;
			const bloques = {};
			const lista = datos.partidas.map(({ tour, ...p }) => (void tour, { ...p, k: datos.tipo({ ...p, tour }) }));
			for (let i = 0; i * BLOQUE < lista.length; i++) {
				const b = lista.slice(i * BLOQUE, (i + 1) * BLOQUE);
				if (this.subidos.get(i) !== JSON.stringify(b)) bloques[i] = b;
			}
			const d = CALENDARIO[this.e.siguiente];
			const meta = {
				actualizado: Date.now(),
				personas: Object.fromEntries(Object.entries(this.e.personas).map(([k, p]) => [k, { n: datos.nombre(k), nicks: Object.values(p.nicks).map(x => x.n), set: p.set }])),
				torneos: Object.values(this.e.torneos).filter(t => t.estado !== 'anulado' && t.tipo !== 'amistosa').map(({ creadoPor, nombre, aMano, salas, sustituye, ...t }) => ({ ...t, sustituye: sustituye ? TIERS[sustituye].nombre : null })),
				tabla: datos.tabla(),
				temporada: { empezado: this.e.empezado, jugados: this.e.siguiente, total: CALENDARIO.length, siguiente: d ? { tier: TIERS[d.tier].nombre, fecha: d.fecha, x: d.x } : null },
			};
			// De pocos en pocos, para no pasar del límite de tamaño de la web. La portada va la última.
			const nuevos = Object.entries(bloques);
			for (let i = 0; i < nuevos.length; i += 5) await this.web.pedir({ accion: 'bloques', bloques: Object.fromEntries(nuevos.slice(i, i + 5)) });
			await this.web.pedir({ accion: 'meta', meta });
			for (const [i, b] of nuevos) this.subidos.set(Number(i), JSON.stringify(b));
		} catch (err) {
			this.sucio = true;
			throw err;
		}
	}
	/** El Pokémon que mandó cada uno al SSB (lo sabe la web), para su icono en la tabla. Se mira cada 10 minutos. */
	async ponerSets() {
		const { personas } = this.e;
		const claves = Object.keys(personas);
		if (!claves.length || (this.setsVistos?.n === claves.length && Date.now() - this.setsVistos.en < 10 * 60_000)) return;
		const { sets } = await this.web.pedir({ accion: 'sets', personas: Object.fromEntries(claves.map(k => [k, { discord: personas[k].discord, nicks: Object.keys(personas[k].nicks) }])) });
		for (const k of claves) personas[k].set = sets[k] ?? null;
		this.setsVistos = { n: claves.length, en: Date.now() };
		this.datos.guardar();
	}

	async mandarReplay({ id }) {
		const p = this.datos.partidas.find(x => x.id === id);
		if (p) await this.web.discord('replays', this.mensajeReplay(p));
	}
	mensajeReplay(p) {
		const tipo = TIPOS[this.datos.tipo(p)];
		const t = this.e.torneos[p.to];
		const vivos = j => j.m.filter(m => !m.x).length;
		const oficial = t && t.tipo === 'oficial' && t.estado !== 'anulado';
		const nombre = t ? `${tipo.texto}${oficial ? ` nº ${t.numero}` : ''}` : tipo.texto;
		return {
			embeds: [{
				title: p.j.map(j => plano(j.n)).join(' vs ').slice(0, 250),
				url: this.enlaceReplay + p.r,
				color: tipo.color,
				description: [
					`**${nombre}**`,
					`Tier: **${plano(t && t.tierNombre !== t.nombre ? t.tierNombre : p.f.replace(/^\[Gen \d+\] /, ''))}**`,
					p.g < 0 ? 'Resultado: **empate**' : `Gana **${plano(p.j[p.g].n)}**${p.j.length === 2 && p.n ? ` (${vivos(p.j[p.g])}-${vivos(p.j[1 - p.g])})` : ''}`,
					`${p.n} ${p.n === 1 ? 'turno' : 'turnos'} · [Ver la replay](${this.enlaceReplay + p.r})`,
				].join('\n'),
				// El equipo de cada uno como lo escribe Showdown al empezar un combate: "Arceus / Aurumoth / ...".
				fields: p.j.map(j => ({
					name: `Equipo de ${plano(j.n)}`.slice(0, 250),
					value: j.m.map(m => plano(m.e)).join(' / ').slice(0, 1000) || '—',
				})),
				timestamp: new Date(p.t).toISOString(),
			}],
		};
	}
	async mandarResumen({ id }) {
		const t = this.e.torneos[id];
		if (!t || t.estado !== 'fin') return;
		const imagen = await this.capturas.hacer({ captura: 'resumen', torneo: id });
		await this.web.discord('resumen', {
			content: `**${TIPOS[t.tipo].texto}${t.tipo === 'oficial' ? ` nº ${t.numero}` : ''} · ${plano(t.tierNombre)}** — stats completas: <${this.web.url}/stats/#${t.tipo === 'oficial' ? 'oficiales' : 'test'}>`,
		}, { imagen });
	}
	async mandarTabla() {
		const imagen = await this.capturas.hacer({ captura: 'tabla' });
		const mensaje = { content: `**Tabla del SSB** · ${this.e.siguiente} de ${CALENDARIO.length} torneos · <${this.web.url}/stats/#oficiales>` };
		const r = await this.web.discord('tabla', mensaje, { imagen, editar: this.e.mensajeTabla });
		this.e.mensajeTabla = r.id;
		this.datos.guardar();
	}
}
