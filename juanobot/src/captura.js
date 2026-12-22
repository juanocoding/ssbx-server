// Capturas de la página de stats de La cocina con un Chromium invisible que solo se abre mientras hace falta.
import { chromium } from 'playwright-core';

export class Capturas {
	constructor({ url, navegador = '', clave }) { this.url = url.replace(/\/+$/, ''); this.navegador = navegador; this.clave = clave; }
	/** PNG de /stats/?captura=<que>&...: solo el recuadro #captura. */
	async hacer(parametros) {
		const opciones = this.navegador.startsWith('canal:') ? { channel: this.navegador.slice(6) } : { executablePath: this.navegador || undefined };
		const navegador = await chromium.launch({ ...opciones, headless: true, args: ['--disable-gpu', '--disable-dev-shm-usage'], timeout: 60_000 });
		try {
			const pagina = await navegador.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
			// Las stats son solo para admins: la petición de los datos (y ninguna otra) lleva la clave del bot.
			await pagina.route(u => u.href.startsWith(`${this.url}/api/evento`), ruta =>
				ruta.continue({ headers: { ...ruta.request().headers(), authorization: `Bearer ${this.clave()}` } }));
			await pagina.goto(`${this.url}/stats/?${new URLSearchParams({ ...parametros, v: Date.now() })}`, { waitUntil: 'load', timeout: 45_000 });
			await pagina.waitForSelector('#captura[data-listo]', { timeout: 30_000 });
			await pagina.evaluate(() => document.fonts.ready);
			return await pagina.locator('#captura').screenshot({ type: 'png' });
		} finally {
			await navegador.close().catch(() => {});
		}
	}
}
