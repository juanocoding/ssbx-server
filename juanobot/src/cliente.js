// Cliente del servidor de SSB X (WebSocket), sacado del bot de futbolito: se reconecta solo, vigila que la conexión
// siga viva y manda los mensajes en cola. El login va por /ssbx-login/bot (client/tools/ssbx-login.js) con su clave.
import { EventEmitter } from 'node:events';
import { toID, sleep } from './util.js';

const VIGILANCIA = { cada: 60_000, comprobar: 2 * 60_000, limite: 4 * 60_000 };

/** "#Fulano@!" → { rango: '#', nombre: 'Fulano', id: 'fulano' }. */
export function identidad(texto = '') {
	const rango = /^[\p{L}\p{N}]/u.test(texto) ? '' : texto.charAt(0);
	const nombre = (rango ? texto.slice(1) : texto).replace(/@!?.*$/, '').trim();
	return { rango: rango.trim(), nombre, id: toID(nombre) };
}

/**
 * Eventos: 'listo' (sesión iniciada), 'chat' { sala, rango, nombre, id, texto } (sin el historial), 'pm' (igual, sin sala),
 * 'entrado' (sala, líneas) y 'linea' { sala, cmd, p, historial } con cualquier línea del protocolo.
 */
export class Cliente extends EventEmitter {
	constructor({ servidor, login, clave, avatar = '', pausa = 250, espera = 5_000 }) {
		super();
		Object.assign(this, { servidor, login, clave, avatar, pausa, espera });
		this.nombre = 'Juanobot';
		this.cuentas = {};
		this.cola = [];
		this.salas = new Set();
		this.listo = false;
	}
	conectar() {
		const ws = new WebSocket(this.servidor);
		this.ws = ws;
		this.ultimo = Date.now();
		this.vigia ??= setInterval(() => this.vigilar(), VIGILANCIA.cada);
		ws.addEventListener('message', e => {
			if (ws !== this.ws) return;
			this.ultimo = Date.now();
			this.recibir(String(e.data));
		});
		ws.addEventListener('error', () => {});
		ws.addEventListener('close', () => { if (ws === this.ws) this.alCerrar(); });
	}
	alCerrar() {
		this.ws = null;
		if (this.listo) console.warn('[ssbx] Desconectado: reintento en unos segundos.');
		this.listo = false;
		if (this.parado) return;
		this.emit('desconectado');
		this.reintento = setTimeout(() => this.conectar(), this.espera);
	}
	vigilar() {
		if (this.parado || !this.ws) return;
		const quieto = Date.now() - this.ultimo;
		if (quieto > VIGILANCIA.limite) {
			const viejo = this.ws;
			this.alCerrar();
			try { viejo.close(); } catch {}
		} else if (this.listo && quieto > VIGILANCIA.comprobar) this.ws.send(`|/cmd userdetails ${toID(this.nombre)}`);
	}
	cerrar() {
		this.parado = true;
		clearInterval(this.vigia);
		clearTimeout(this.reintento);
		this.ws?.close();
	}

	decir(sala, texto) { this.encolar(`${sala}|${texto}`); }
	pm(id, texto) { this.encolar(`|/pm ${id}, ${texto}`); }
	entrar(sala) {
		this.salas.add(sala);
		if (this.listo) this.encolar(`|/join ${sala}`);
	}
	encolar(mensaje) {
		this.cola.push(mensaje);
		if (this.cola.length > 200) this.cola.shift();
		this.vaciar();
	}
	async vaciar() {
		if (this.enviando) return;
		this.enviando = true;
		while (this.cola.length && this.listo && this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(this.cola.shift());
			await sleep(this.pausa);
		}
		this.enviando = false;
	}

	recibir(datos) {
		let lineas = datos.split('\n');
		let sala = 'lobby';
		if (lineas[0].startsWith('>')) sala = lineas.shift().slice(1).trim();
		const historial = lineas.some(l => l.startsWith('|init|'));
		for (const l of lineas) {
			if (!l.startsWith('|')) continue;
			// Un fallo con una línea no puede tumbar el bot ni saltarse las siguientes.
			try { this.linea(sala, l.slice(1).split('|'), historial); } catch (e) { console.error('[ssbx] Error con una línea:', e); }
		}
		if (historial) this.emit('entrado', sala);
	}
	linea(sala, p, historial) {
		const cmd = p[0];
		this.emit('linea', { sala, cmd, p, historial });
		if (cmd === 'challstr') this.iniciarSesion(p.slice(1).join('|'));
		else if (cmd === 'updateuser') {
			if (p[2] !== '1' || identidad(p[1]).id !== toID(this.nombre) || this.listo) return;
			this.listo = true;
			console.log(`[ssbx] Sesión iniciada como ${p[1].trim()}.`);
			this.cola.unshift(...(this.avatar ? [`|/avatar ${this.avatar}`] : []), ...[...this.salas].map(s => `|/join ${s}`));
			this.emit('listo');
			this.vaciar();
		} else if ((cmd === 'c' || cmd === 'c:') && !historial) {
			const n = cmd === 'c:' ? 2 : 1;
			this.emit('chat', { sala, ...identidad(p[n]), texto: p.slice(n + 1).join('|') });
		} else if (cmd === 'pm') {
			const de = identidad(p[1]);
			if (de.id !== toID(this.nombre)) this.emit('pm', { ...de, texto: p.slice(3).join('|') });
		}
	}

	async pedirLogin(challstr = '') {
		const res = await fetch(this.login, {
			method: 'POST',
			headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
			body: new URLSearchParams({ token: this.clave(), challstr }),
			signal: AbortSignal.timeout(10_000),
		});
		if (!res.ok) throw new Error(`el login ha contestado ${res.status}`);
		const d = await res.json();
		this.nombre = d.name;
		this.cuentas = d.accounts ?? {};
		return d;
	}
	async iniciarSesion(challstr) {
		const ws = this.ws;
		try {
			const d = await this.pedirLogin(challstr);
			if (!d.assertion) throw new Error('sin firma');
			if (ws === this.ws && ws.readyState === WebSocket.OPEN) ws.send(`|/trn ${d.name},0,${d.assertion}`);
		} catch (e) {
			console.error('[ssbx] No se pudo iniciar sesión:', e.message);
			try { ws.close(); } catch {} // se reintenta con otra conexión
		}
	}
}
