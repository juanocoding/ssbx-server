'use strict';
/**
 * Configuración de SSB X. Se copia a config/config.js (lo hace deploy/deploy.sh y start-local.ps1).
 * Parte de config-example.js y cambia solo lo necesario, sobre todo por seguridad.
 */
Object.assign(exports, require('./config-example.js'));

// Escucha solo en local: desde fuera se entra por Caddy (HTTPS/wss) en la VM.
exports.port = 8000;
exports.bindaddress = '127.0.0.1';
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
};

