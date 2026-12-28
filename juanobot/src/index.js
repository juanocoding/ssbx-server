// Arranque de Juanobot en SSB X. Todo lo que cambia entre la VM y las pruebas va en variables de entorno.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Capturas } from './captura.js';
import { Cliente } from './cliente.js';
import { Datos } from './datos.js';
import { Juanobot } from './juanobot.js';
import { Web } from './web.js';

const env = process.env;
const servidor = fileURLToPath(new URL('../../', import.meta.url));
const obligatoria = n => {
	if (!env[n]) { console.error(`Falta ${n}.`); process.exit(1); }
	return env[n];
};
// Las claves se leen del fichero cada vez que hacen falta.
const deFichero = ruta => () => fs.readFileSync(ruta, 'utf8').trim();

const url = env.JUANOBOT_WEB || 'https://la-cocina-del-ssb.vercel.app';
const bot = new Juanobot({
	cliente: new Cliente({
		servidor: env.JUANOBOT_SERVIDOR || 'ws://127.0.0.1:8080/showdown/websocket',
		login: env.JUANOBOT_LOGIN || 'http://127.0.0.1:8080/ssbx-login/bot',
		clave: deFichero(obligatoria('JUANOBOT_CLAVE_LOGIN')),
		avatar: env.JUANOBOT_AVATAR || '',
	}),
	datos: new Datos(obligatoria('JUANOBOT_DATOS')),
	web: new Web({ url, clave: deFichero(obligatoria('JUANOBOT_CLAVE_WEB')) }),
	capturas: new Capturas({ url, navegador: env.JUANOBOT_NAVEGADOR || '', clave: deFichero(env.JUANOBOT_CLAVE_WEB) }),
	carpetaPartidas: env.SSBX_PARTIDAS_DIR || path.join(servidor, 'logs/ssbx-partidas'),
	enlaceReplay: env.JUANOBOT_REPLAYS || 'https://ssbx.tailbf3eb2.ts.net/replay/',
	sala: env.JUANOBOT_SALA || 'lobby',
	otrasSalas: (env.JUANOBOT_OTRAS_SALAS ?? 'chiquimafias').split(',').map(s => s.trim()).filter(Boolean),
	admin: env.JUANOBOT_ADMIN || 'juano',
});
bot.iniciar();

process.on('unhandledRejection', e => console.error('[error]', e));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { bot.parar(); process.exit(0); });
