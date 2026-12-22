// La web (La cocina del SSB) guarda las stats y manda los mensajes a Discord como Juanobot (POST /api/evento). Así el
// token de Discord no está en esta máquina: solo una clave que no vale para nada más.
export class ErrorWeb extends Error {
	constructor(mensaje, estado) { super(mensaje); this.estado = estado; }
}
export class Web {
	constructor({ url, clave }) { this.url = url.replace(/\/+$/, ''); this.clave = clave; }
	async pedir(cuerpo) {
		const res = await fetch(`${this.url}/api/evento`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.clave()}` },
			body: JSON.stringify(cuerpo),
			signal: AbortSignal.timeout(45_000),
		});
		const d = await res.json().catch(() => null);
		if (!res.ok || !d?.ok) throw new ErrorWeb(d?.error ?? `la web ha contestado ${res.status}`, res.status);
		return d;
	}
	discord(canal, mensaje, { imagen = null, editar = null } = {}) {
		return this.pedir({ accion: 'discord', canal, mensaje, editar, imagen: imagen ? imagen.toString('base64') : null });
	}
}
