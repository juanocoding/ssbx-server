'use strict';
/**
 * Configuración de SSB X. Se copia a config/config.js (lo hace deploy/deploy.sh y start-local.ps1).
 * Parte de config-example.js y cambia solo lo necesario, sobre todo por seguridad.
 */
Object.assign(exports, require('./config-example.js'));

// Escucha solo en local: desde fuera se entra por Caddy (HTTPS/wss) en la VM.
exports.port = 8000;
exports.bindaddress = '127.0.0.1';
// Solo en el PC con start-local.ps1: deja jugar a varios usuarios desde la misma IP (los rivales automáticos).
if (process.env.SSBX_LOCAL === '1') exports.noipchecks = exports.nothrottle = true;
// Solo se fía de la cabecera X-Forwarded-For que pone Caddy (en la misma máquina).
exports.proxyip = ['127.0.0.1'];

// Nada de ejecutar código desde el chat ni de acceso de administración ajeno.
exports.consoleips = [];
exports.backdoor = false;
exports.repl = false;
exports.disablehotpatchall = true;

// Una VM pequeña (1 OCPU): un proceso de cada tipo.
exports.subprocesses = {
	network: 1, simulator: 1, validator: 1, verifier: 1,
	// (El registro de moderación es pequeño: va en el proceso principal.)
	modlog: 0,
};


// Login con Discord: las "assertions" las firma el servicio ssbx-login del cliente (client/tools/ssbx-login.js)
// con su propia clave; aquí solo se acepta esa clave. La pública se copia a config/ssbx-login-public.pem
// (start-testers.ps1 / deploy.sh). Sin ese fichero no se acepta ningún login (solo invitados).
// Las peticiones del servidor al "servidor de login" (estadísticas...) van a ese servicio, no a Showdown.
{
	const fs = require('fs');
	const path = require('path');
	const pub = path.join(__dirname, 'ssbx-login-public.pem');
	exports.loginserver = process.env.SSBX_LOGIN_URL || 'http://127.0.0.1:8080/ssbx-login/';
	exports.loginserverkeyalgo = 'RSA-SHA256';
	exports.loginserverpublickeyid = 1;
	exports.loginserverpublickey = fs.existsSync(pub) ? fs.readFileSync(pub, 'utf8') : '';
	exports.legalhosts = ['ssbx'];

	// Replays: el servidor las manda a ese mismo servicio (client/tools/ssbx-replays.js) con este token secreto
	// (config/ssbx-servertoken.txt, lo copia start-testers.ps1) y quedan en https://<dominio>/replay/<id>.
	const token = path.join(__dirname, 'ssbx-servertoken.txt');
	exports.servertoken = fs.existsSync(token) ? fs.readFileSync(token, 'utf8').trim() : '';
	exports.routes = { ...exports.routes, replays: `${process.env.SSBX_PUBLIC_HOST || '127.0.0.1:8080'}/replay` };
}

// Todas las replays se guardan solas al acabar el combate (las publica Juanobot, carpeta juanobot/).
exports.autosavereplays = true;
// Y cada una con una contraseña al azar en su dirección (también las de combates públicos): sin el enlace no se encuentran.
exports.secretreplays = true;

// Registro de las salas, solo para el staff: los mensajes (/chatlog y /searchlogs, en logs/chat/<sala>) y lo que hace la
// moderación (/modlog, en databases/modlog.db). Los mensajes privados no se guardan.
exports.logchat = true;
exports.loguserstats = 0;
exports.usesqlitemodlog = true;
