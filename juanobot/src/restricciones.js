// La guía de cada restricción del evento, que sale en el desplegable de debajo del calendario (/calendario).
// Es solo texto: las reglas de verdad están en data/mods/gen9ssbx/tiers.ts del servidor.
const C = 'Restricción clásica.';

/** [nombre, regla], en el orden del calendario. */
export const RESTRICCIONES = [
	['Random Battle', 'Los equipos a utilizar serán generados aleatoriamente, siguiendo la restricción clásica.'],
	['No Recovery', 'Los Pokémon que contengan en su set cualquier tipo de recovery no se permitirán. Esto incluye: movimientos de curación directa (Heal Order, Recover, etc.), movimientos de robo de vida (Drain Punch, Leech Life, etc.), ' +
		`objetos de curación (Leftovers, Black Sludge, Berries, etc.) y habilidades que permitan curar (Grassy Surge, Regenerator, Hospitality, etc.). SÍ SE PERMITEN MOVIMIENTOS QUE CUREN STATUS. ${C}`],
	['Super Rank Bros', 'Formato estándar del SSB. Restricción clásica de puntos.'],
	['SSB VGC', `Formato Bring 6 pick 4 en doubles. ${C}`],
	['Clean Field', `Los Pokémon legales este día no podrán afectar al campo de ninguna forma. Esto incluye: pantallas, hazards, campos, climas, Trick Room, Magic Room y Tailwind. ${C}`],
	['SSB UU / DUU', 'Los Pokémon legales este día serán aquellos de la tier B+ e inferior. Adicionalmente, solo se podrá llevar un máximo de 2 B+ por equipo, y este deberá incluir al menos 1 C y 1 D.'],
	['No Pivot', `Los Pokémon que contengan en su set movimientos de pivot no se permitirán. ${C}`],
	['Inverse', `La tabla de tipos se invertirá para los combates del torneo. ${C}`],
	['SSB Time Machine', 'Los Pokémon disponibles estos días serán elegidos de una pool preestablecida que incluye Pokémon de ediciones anteriores del evento; los equipos se generarán aleatoriamente de entre ellos. En el torneo CC1v1, cada ronda será al mejor de 5.'],
	['Aggressive Mons', `Solo se permitirán Pokémon con 4 ataques de categoría física o especial, sin excepción. ${C}`],
	['Bajando de Peso', `Solo se permitirán Pokémon de peso inferior a 100 kg. ${C}`],
	['SSB Battle Spot', `Formato Bring 6 pick 3 en singles. Cada ronda será al mejor de 3. ${C}`],
	['SSB OU / DOU', 'Formatos donde la restricción de puntos aumenta a un máximo de 52 y se eliminan los requisitos de D+S y de doble A+.'],
	['Gen Par / Impar', `Los Pokémon legales estos días deberán ser originalmente de una gen par o impar. Los Pokémon CAP serán contados como gen par por balanceo. ${C}`],
	['Mucho Cuidado', `Solo se permitirán Pokémon con al menos una debilidad x4 o un mínimo de 4 debilidades normales. Cualquier habilidad que neutralice una debilidad la restará respectivamente. ${C}`],
	['Twisted Dimension', `El campo se verá afectado permanentemente con Trick Room; utilizar el movimiento manualmente lo desactiva por 5 turnos. ${C}`],
	['SSB Worst Ones', `Los Pokémon legales este día serán el 50% menos usado del evento. La lista se saca el día anterior (Gen Impar), a la vez que la de All Stars. ${C}`],
	['SSB All Stars', `Los Pokémon legales este día serán el 50% más usado del evento. La lista se saca el día anterior a Worst Ones (Gen Impar), a la vez que la de ese día. ${C}`],
];
