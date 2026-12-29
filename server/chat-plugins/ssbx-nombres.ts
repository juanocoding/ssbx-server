/**
 * SSB X: /desvincular y /vincular. Cada nombre va ligado a la cuenta de Discord que lo eligió (máximo 3 por cuenta) y eso
 * lo guarda el servicio de login (client/tools/ssbx-login.js). Aquí solo se le pide que suelte uno: el nombre queda
 * bloqueado para todos y su dueño puede elegir otro con la misma cuenta. Nunca se enseña de qué cuenta de Discord es.
 */
interface Respuesta { error?: string; nombres?: string[]; quedan?: string[] }

async function pedir(act: string, data: AnyObject) {
	const [res, error] = await LoginServer.request(act, data) as [Respuesta | null, Error | null];
	if (error || !res) throw new Chat.ErrorMessage(`El login no ha respondido. Prueba otra vez en un momento.`);
	if (res.error) throw new Chat.ErrorMessage(res.error);
	return { nombres: res.nombres || [], quedan: res.quedan || [] };
}

export const commands: Chat.ChatCommands = {
	async desvincular(target, room, user) {
		this.checkCan('lockdown'); // solo ~
		const [nombre, opcion, ...sobra] = target.split(',').map(part => part.trim());
		const todos = toID(opcion) === 'todos';
		if (!toID(nombre) || (opcion && !todos) || sobra.length) return this.parse('/help desvincular');
		if (toID(nombre) === user.id) throw new Chat.ErrorMessage(`Ese es el nombre que estás usando.`);
		const { nombres, quedan } = await pedir('ssbxdesvincular', { nombre: toID(nombre), todos });
		const rangos = [];
		for (const name of nombres) {
			const rango = Users.globalAuth.get(toID(name));
			if (rango.trim()) rangos.push(`${name} (${rango})`);
			const conectado = Users.getExact(name);
			if (!conectado) continue;
			Ladders.cancelSearches(conectado);
			conectado.resetName(true);
			conectado.send(`|nametaken||El nombre ${name} ya no se puede usar. Elige otro.`);
		}
		this.globalModlog('DESVINCULAR', toID(nombres[0] || nombre), nombres.join(', '));
		this.addGlobalModAction(`${nombres.join(', ')} ${nombres.length > 1 ? 'were' : 'was'} unlinked by ${user.name}.`);
		this.sendReply(`Desvinculado y bloqueado: ${nombres.join(', ')}. ` +
			(quedan.length ? `A esa cuenta le queda: ${quedan.join(', ')}.` : `Esa cuenta elegirá un nombre nuevo al entrar.`));
		if (rangos.length) this.sendReply(`Tenía rango: ${rangos.join(', ')}. Dáselo a su nombre nuevo.`);
	},
	desvincularhelp: [
		`/desvincular [nombre] - Quita ese nombre a su cuenta de Discord y lo bloquea, para que elija otro. Requires: ~`,
		`/desvincular [nombre], todos - Lo mismo con todos los nombres de esa cuenta. Requires: ~`,
		`/vincular [nombre] - Devuelve un nombre desvinculado a su dueño. Requires: ~`,
	],
	async vincular(target, room, user) {
		this.checkCan('lockdown'); // solo ~
		if (!toID(target)) return this.parse('/help desvincular');
		const { nombres, quedan } = await pedir('ssbxvincular', { nombre: toID(target) });
		this.globalModlog('VINCULAR', toID(target));
		this.addGlobalModAction(`${nombres.join(', ')} was linked again by ${user.name}.`);
		this.sendReply(`${nombres.join(', ')} vuelve a ser de su dueño. Nombres de esa cuenta: ${quedan.join(', ')}.`);
	},
	vincularhelp: 'desvincularhelp',
};
