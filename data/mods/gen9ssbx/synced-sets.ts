/**
 * SSB X: los sets que ha traído /ssbxsync de La cocina (server/chat-plugins/ssbx-sync.ts). Están en config/ssbx-cocina.json,
 * fuera de git: así un /ssbxupdate no los borra. Solo son datos (JSON): lo programado sigue en moves.ts y abilities.ts.
 */
import * as fs from 'fs';
import * as path from 'path';
import type { SSBXSet } from './types';

// (Desde dist/data/mods/gen9ssbx; el cliente también lo lee por aquí al compilar.)
export const SYNCED_FILE = path.resolve(__dirname, '../../../../config/ssbx-cocina.json');

/** Los sets sincronizados, si los hay y son más nuevos que los que vienen con el código. */
export function syncedSets(generatedAt: string): SSBXSet[] | null {
	try {
		const { time, sets } = JSON.parse(fs.readFileSync(SYNCED_FILE, 'utf8'));
		if (!Array.isArray(sets) || !sets.length || !(Date.parse(time) > Date.parse(generatedAt))) return null;
		return sets;
	} catch {
		return null; // no hay (lo normal en el PC) o está roto: los del código
	}
}
