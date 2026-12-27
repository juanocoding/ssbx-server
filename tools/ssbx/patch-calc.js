#!/usr/bin/env node
/**
 * SSB X: pone en el motor de la calculadora de La cocina (calc/calc, compilado de smogon/damage-calc) los puntos de
 * enganche que usa calc/js/ssbx_engine.js (el archivo con los efectos custom). Sin ese archivo cargado no cambia nada:
 * la calculadora normal sigue igual. Se puede ejecutar varias veces; hay que repetirlo si se reconstruye el motor.
 *
 *   node tools/ssbx/patch-calc.js [carpeta calc/calc]
 */
'use strict';
const fs = require('fs');
const path = require('path');

const DIR = path.resolve(process.argv[2] || path.join(__dirname, '../../../../SSB testing/calc/calc'));

/** [archivo, texto original, texto nuevo] */
const EDITS = [
	// Los objetos llevan los datos de SSB X (estado de los efectos custom) y los conservan al copiarse.
	['pokemon.js', "        this.moves = options.moves || [];\n", "        this.moves = options.moves || [];\n        this.ssbx = options.ssbx;\n"],
	['pokemon.js', "            moves: this.moves.slice(),\n", "            moves: this.moves.slice(),\n            ssbx: this.ssbx,\n"],
	['field.js', "        this.attackerSide = new Side(field.attackerSide || {});\n", "        this.ssbx = field.ssbx;\n        this.attackerSide = new Side(field.attackerSide || {});\n"],
	['field.js', "            isVesselOfRuin: this.isVesselOfRuin\n", "            isVesselOfRuin: this.isVesselOfRuin,\n            ssbx: this.ssbx\n"],
	['field.js', "        this.isSwitching = side.isSwitching;\n", "        this.isSwitching = side.isSwitching;\n        this.ssbx = side.ssbx;\n"],

	// Antes de nada: climas, habilidades que actúan al entrar, cambios de tipo y de stats.
	['mechanics/gen789.js', "function calculateSMSSSV(gen, attacker, defender, move, field) {\n    var _a;\n",
		"function calculateSMSSSV(gen, attacker, defender, move, field) {\n    var _a;\n    if (exports.SSBX) exports.SSBX.start(gen, attacker, defender, move, field);\n"],
	['mechanics/gen789.js', "    if (defenderAbilityIgnored && (attackerIgnoresAbility || moveIgnoresAbility)) {",
		"    if (exports.SSBX && exports.SSBX.breakable(defender)) defenderAbilityIgnored = true;\n    if (defenderAbilityIgnored && (attackerIgnoresAbility || moveIgnoresAbility)) {"],
	['mechanics/gen789.js', "'Searing Sunraze Smash', 'Sunsteel Strike');\n",
		"'Searing Sunraze Smash', 'Sunsteel Strike');\n    if (exports.SSBX && exports.SSBX.ignoresAbility()) moveIgnoresAbility = true;\n"],
	['mechanics/gen789.js', "    var isCritical = !defender.hasAbility('Battle Armor', 'Shell Armor') &&",
		"    if (exports.SSBX) exports.SSBX.abilitiesReady(gen, attacker, defender, move, field, desc);\n    var isCritical = !defender.hasAbility('Battle Armor', 'Shell Armor') &&"],
	// Tipo del movimiento (antes y después de las habilidades que lo cambian).
	['mechanics/gen789.js', "    var hasAteAbilityTypeChange = false;\n    var isAerilate",
		"    if (exports.SSBX) type = exports.SSBX.moveType(type, attacker, defender, move, field, desc);\n    var hasAteAbilityTypeChange = false;\n    var isAerilate"],
	['mechanics/gen789.js', "    move.type = type;\n    var isGhostRevealed",
		"    if (exports.SSBX) type = exports.SSBX.lateMoveType(type, attacker, defender, move, field, desc);\n    move.type = type;\n    var isGhostRevealed"],
	// Eficacia total, ya con los dos tipos del rival.
	['mechanics/gen789.js', "    if (typeEffectiveness === 0 && move.hasType('Ground') &&\n",
		"    if (exports.SSBX) {\n        typeEffectiveness = exports.SSBX.effectiveness(typeEffectiveness, gen, attacker, defender, move, field, desc);\n" +
		"        if (exports.SSBX.fails(attacker, defender, move, field, desc)) return result;\n    }\n" +
		"    if (typeEffectiveness === 0 && move.hasType('Ground') &&\n"],
	['mechanics/gen789.js', "        !move.named('Facade');\n    desc.isBurned", "        !move.named('Facade', 'Dids Party');\n    desc.isBurned"],
	// Potencia, ataque, defensa y daño final.
	['mechanics/gen789.js', "            basePower = move.bp;\n    }\n    if (basePower === 0) {\n",
		"            basePower = move.bp;\n    }\n    if (exports.SSBX) basePower = exports.SSBX.basePower(basePower, gen, attacker, defender, move, field, desc);\n    if (basePower === 0) {\n"],
	['mechanics/gen789.js', "    return bpMods;\n", "    if (exports.SSBX) exports.SSBX.bpMods(bpMods, gen, attacker, defender, move, field, desc, basePower);\n    return bpMods;\n"],
	['mechanics/gen789.js', "        : (move.category === 'Special' ? 'spa' : 'atk');\n    desc.attackEVs =",
		"        : (move.category === 'Special' ? 'spa' : 'atk');\n    if (exports.SSBX) attackStat = exports.SSBX.attackStat(attackStat, attacker, move, desc);\n    desc.attackEVs ="],
	['mechanics/gen789.js', "    var dfMods = calculateDfModsSMSSSV(",
		"    if (exports.SSBX) defense = exports.SSBX.defense(defense, defender, move, field, desc, hitsPhysical);\n    var dfMods = calculateDfModsSMSSSV("],
	['mechanics/gen789.js', "    return atMods;\n", "    if (exports.SSBX) exports.SSBX.atMods(atMods, attacker, defender, move, field, desc);\n    return atMods;\n"],
	['mechanics/gen789.js', "    return dfMods;\n", "    if (exports.SSBX) exports.SSBX.dfMods(dfMods, attacker, defender, move, field, desc, hitsPhysical);\n    return dfMods;\n"],
	['mechanics/gen789.js', "    if (isCritical) {\n        baseDamage = Math.floor(",
		"    if (exports.SSBX) baseDamage = exports.SSBX.weatherDamage(baseDamage, attacker, defender, move, field, desc);\n    if (isCritical) {\n        baseDamage = Math.floor("],
	['mechanics/gen789.js', "    return finalMods;\n", "    if (exports.SSBX) exports.SSBX.finalMods(finalMods, gen, attacker, defender, move, field, desc, typeEffectiveness, hitCount);\n    return finalMods;\n"],

	// Textos, trampas y daño de final de turno.
	['desc.js', "function getHazards(gen, defender, defenderSide) {\n",
		"function getHazards(gen, defender, defenderSide) {\n    if (exports.SSBX) return exports.SSBX.hazards(gen, defender, defenderSide);\n"],
	['desc.js', "function getEndOfTurn(gen, attacker, defender, move, field) {\n",
		"function getEndOfTurn(gen, attacker, defender, move, field) {\n    var r = getEndOfTurnBase(gen, attacker, defender, move, field);\n" +
		"    return exports.SSBX ? exports.SSBX.endOfTurn(r, gen, attacker, defender, move, field) : r;\n}\n" +
		"function getEndOfTurnBase(gen, attacker, defender, move, field) {\n"],
	['desc.js', "function buildDescription(description, attacker, defender) {\n",
		"function buildDescription(description, attacker, defender) {\n    var output = buildDescriptionBase(description, attacker, defender);\n" +
		"    return exports.SSBX ? exports.SSBX.describe(output, description) : output;\n}\n" +
		"function buildDescriptionBase(description, attacker, defender) {\n"],
];

const files = {};
let done = 0, already = 0;
for (const [file, from, to] of EDITS) {
	const full = path.join(DIR, file);
	if (!files[file]) {
		const raw = fs.readFileSync(full, 'utf8');
		files[file] = { full, crlf: raw.includes('\r\n'), text: raw.replace(/\r\n/g, '\n') };
	}
	const f = files[file];
	if (f.text.includes(to)) { already++; continue; }
	if (f.text.split(from).length !== 2) throw new Error(`${file}: no encuentro (una sola vez) el punto de enganche:\n${from}`);
	f.text = f.text.replace(from, () => to);
	done++;
}
for (const f of Object.values(files)) fs.writeFileSync(f.full, f.crlf ? f.text.replace(/\n/g, '\r\n') : f.text);
console.log(`Motor de la calculadora: ${done} enganches puestos, ${already} ya estaban.`);
