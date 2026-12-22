export const toID = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
/** Como toID, pero á → a (para lo que escribe la gente: "eliminación"). */
export const normalizar = s => toID(String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
export const sleep = ms => new Promise(resolve => { setTimeout(resolve, ms); });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
