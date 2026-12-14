// Projektliste für die Web-/iPad-Fassung: Projekte liegen in der IndexedDB des Browsers.
const DB = 'forma-projects', ST = 'projects';
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(ST, mode); const s = t.objectStore(ST);
    const out = fn(s);
    t.oncomplete = () => res(out?.result ?? out); t.onerror = () => rej(t.error);
  });
}
export const projects = {
  async list() { const all = await tx('readonly', (s) => s.getAll()); return (all || []).sort((a, b) => b.updated - a.updated); },
  async get(id) { return tx('readonly', (s) => s.get(id)); },
  async put(p) { p.updated = Date.now(); await tx('readwrite', (s) => s.put(p)); return p; },
  async remove(id) { await tx('readwrite', (s) => s.delete(id)); },
  newId() { return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); },
};
