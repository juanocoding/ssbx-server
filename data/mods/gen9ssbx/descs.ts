/**
 * SSB X: descripciones de los customs. Se enseña la explicación que escribió el autor en La cocina del SSB (sale de
 * sets.ts, así que se actualiza sola con cada sincronización) y, debajo, una nota solo donde el servidor hace algo
 * distinto o concreta algo que el autor no decía. La descripción corta (shortDesc) sigue en moves.ts y abilities.ts.
 */
import { ssbxSets } from './sets';

export const SSBX_NOTES: { [id: string]: string } = {
	// Habilidades
	chiquitapia: "Mountaineer: Stealth Rock no le hace daño y, el turno en que entra, es inmune a los ataques de tipo Roca.",
	mediotempo: "Si Trick Room ya está puesto al entrar, lo deja como está. Le afectan las bajadas de precisión y las " +
		"subidas de evasión; los movimientos que nunca fallan siguen sin fallar.",
	eclipsesurge: "Dura 5 turnos (8 con Terrain Extender) y, como todo campo, solo afecta a los que tocan el suelo. Lo que " +
		"baja un 25% es el daño de los movimientos de tipo Hada y Fuego.",
	predator: "Sube una sola vez al entrar, aunque haya varios rivales que lo cumplan.",
	labellaylabestia: "La Bella no se elige: es el primer Pokémon de tipo Hada del equipo, en el orden del teambuilder.",
	itsdarkandhellishot: "El cambio de forma va antes del ataque y se mantiene al salir del campo.",
	happyday: "El sol es el de Desolate Land. Si Trick Room ya está puesto al entrar, lo deja como está, y el Trick Room " +
		"de otro Pokémon lo quita.",
	iceage: "La Defensa x1.5 es para los de tipo Hielo y el clima no hace daño. Solo lo sustituyen Desolate Land, " +
		"Primordial Sea, November Rain y Delta Stream.",
	wonderofu: "Una debilidad x4 pasa a x0.25. Future Sight va contra el Pokémon que le ha dado el tercer golpe.",
	thefool: "No le afectan Spikes, Toxic Spikes ni Sticky Web; Stealth Rock y las demás rocas sí.",
	plantera: "Leech Seed va a un rival que no esté ya plantado. Sus movimientos de tipo Planta ya no pegan neutro por debajo " +
		"del 50% de PS: tienen siempre su eficacia normal.",
	espadadeyato: "Atraviesa Protect y los movimientos parecidos, pero el Sustituto sí lo para. Contra un Pokémon con dos tipos, " +
		"el Fantasma cuenta x2 y el otro como siempre. Ignora también Prism Armor, Shadow Shield y Antiheroe; Ability Shield " +
		"protege de esto. Los ataques especiales no cambian.",
	darksurge: "Dura 5 turnos (8 con Terrain Extender) y afecta también a los que no tocan el suelo. Los climas y las " +
		"trampas siguen haciendo daño. Terrain Pulse es de tipo Fantasma.",
	antiheroe: "Megaevoluciona sin megapiedra y conserva esta habilidad.",
	vaporizacion: "El clima (Extreme Humidity) dura 5 turnos.",
	hawai50: "Ignora los cambios de stats del rival, como Unaware. Mold Breaker se salta la habilidad.",
	uncegarroamego: "Un rival de un solo tipo se queda sin tipo (???), no pasa a tipo Normal. No roba el tipo a un " +
		"Pokémon teracristalizado.",
	novemberrain: "Dura 5 turnos (8 con Damp Rock) y ningún otro clima la puede quitar. El peso se duplica a todos los " +
		"Pokémon, y la fórmula de Grass Knot es solo para los ataques del usuario.",
	glitch: "Sticky Web, en vez de bajarle la Velocidad, se la sube 1 nivel.",
	trainingarc: "Scalemons: las cinco stats base que no son los PS se escalan para que el total sume 600.",
	trampaonrica: "La somnolencia es la de Yawn: el rival se duerme al final del turno siguiente.",
	powerofthetide: "Es de tipo Agua puro mientras tenga la habilidad.",
	snowball: "Los PS también suben. El máximo son 4 veces (+40) en todo el combate.",
	downburstsurge: "Dura 5 turnos (8 con Terrain Extender) y afecta también a los que no tocan el suelo.",
	tarjetaroja: "Entra otro Pokémon rival al azar, como con Roar. No funciona contra Ingrain, Suction Cups o Guard Dog.",
	madeinheaven: "Leftovers y lo que drena sí le curan. Healing Wish y Lunar Dance se guardan para el siguiente aliado que entre.",
	valardohaeris: "Solo al debilitarse, no al cambiar. Los PS no cuentan como estadística más alta.",
	tevoyarobar: "Vale para todos sus ataques mientras el rival esté a la mitad de sus PS o menos, no solo para el siguiente.",
	enbuscadelaperfeccion: "Cada ataque cuenta como una sola absorción. El tema de Cell no está puesto.",
	// Movimientos
	cuervopunzada: "Hemorragia es un estado, como la quemadura o la parálisis: no se junta con otro y se cura igual. Por " +
		"debajo del 50% de PS es crítico siempre si el ataque o el atacante suben el ratio de crítico.",
	ragebait: "Si no puede envenenarlo (Acero, Veneno, ya tiene un estado, Safeguard, Misty Terrain...), falla y no hace " +
		"nada más.",
	pressurizedsteam: "Quita también las trampas custom.",
	nuhhuh: "Quita también las trampas custom, Safeguard y Mist.",
	switchingjail: "Bloquea también Teleport, Shed Tail, Chilly Reception y los custom que hacen cambiar. Si el rival ya " +
		"había elegido uno este turno, tampoco le sale.",
	didsparty: "Su potencia pasa a 120 si está quemado, envenenado o paralizado, y la quemadura no le baja el daño.",
	firegotcha: "Cura el 50% del daño que hace, tiene un 20% de quemar y descongela.",
	sweepup: "Quita las trampas de su lado (también las custom), pero no las pone en el lado rival. Cada capa de Spikes y " +
		"Toxic Spikes cuenta por separado.",
	burningrock: "Si el Pokémon tiene dos tipos, se multiplican, como con Stealth Rock. El resto recibe un 12.5%.",
	patitamaosa: "También el STAB es el del Pokémon original.",
	electrodynamics: "Tiene 100% de precisión. El tipo no se alterna: se queda en Roca/Eléctrico el resto del combate.",
	papacaliente: "Cae en el usuario o en el rival, y solo puede haber una a la vez. Al pasarla conserva los turnos que le " +
		"quedaban.",
	thesis: "A la tercera vez recupera todos los PP. El 25% (de los PS que le queden) se lo quita solo al rival golpeado.",
	doblevoto: "Sale uno de los dos al azar: el pantano, en el campo rival (Velocidad a un cuarto), o el arcoíris, en el " +
		"tuyo (doble de probabilidad de efectos secundarios).",
	mayonakahearttune: "El campo puede ser también el Eclipse, el Oscuro o el de Vientos.",
	perlanegra: "Una subida de +2 pasa a -2; las stats que ya estaban bajadas no cambian.",
	poooin: "El x1.5 es contra un rival que ha entrado al campo este mismo turno.",
	furioso: "Los otros movimientos cuentan desde que entró al campo.",
	laverdad: "Iron Valiant es de tipo Luz todo el combate. La cura del equipo es al golpear con él.",
	drivecheck: "Si el rival se va a ir del campo, tira antes de que se vaya: con Critical Trigger golpea al que se va; si no, " +
		"golpea al que entre. Stand Trigger da +3 de prioridad solo en el turno siguiente.",
	vipersting: "El turno en que golpea ya cuenta como el primero de Heal Block.",
	obsidianblade: "Tiene 8 PP. Si el primer golpe quema, el segundo no puede congelar. Descongela a un rival congelado. " +
		"Para las inmunidades (Flash Fire...) cuenta como un ataque de tipo Fuego.",
};

const toKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

const plain = (name: string) => toKey(name.normalize('NFD'));

/** El texto del autor en una línea y sin nada que se pueda leer como HTML (los sets se envían desde un formulario). */
function authorText(text: string, name: string) {
	let out = text.replace(/[\u200b-\u200f\u2028-\u202e\u2060\ufeff]/g, '').replace(/\*\*/g, '')
		.split(/\n+/).map(line => line.trim()).filter(Boolean).join(' / ')
		.replace(/</g, '‹').replace(/>/g, '›').replace(/&/g, 'y').replace(/\s+/g, ' ').trim();
	// "Glitch: El usuario se cura..." → "El usuario se cura..."
	const prefix = /^([^:/]{2,40}):\s+(?=\S)/.exec(out);
	if (prefix && plain(prefix[1]) === plain(name)) out = out.slice(prefix[0].length);
	out = out.charAt(0).toUpperCase() + out.slice(1);
	return /[.!?)(›]$/.test(out) ? out : `${out}.`;
}

/** id del custom → descripción completa: la del autor y la nota del servidor. */
export function ssbxDescs() {
	const out: { [id: string]: string } = {};
	const add = (name: string | undefined, text: string | undefined) => {
		if (!name || !text?.trim()) return;
		const note = SSBX_NOTES[toKey(name)];
		out[toKey(name)] = authorText(text, name) + (note ? ` — En el servidor: ${note}` : '');
	};
	for (const s of ssbxSets) {
		const custom = s.card?.custom;
		if (s.customMove) add(s.customMove, s.description);
		if (s.customAbility) add(s.customAbility, custom?.kind === 'ability' ? s.description : s.card?.abilityDescription);
	}
	return out;
}
