// Verbindung zum CAD-Kern im Worker: Laden, Aufträge mit Zeitlimit, Neustart nach Hängern.
import { deflateSync, inflateSync } from 'fflate';

export const b64 = {
  enc(bytes) { let s = ''; const CH = 0x8000; for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); },
  dec(str) { const s = atob(str); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; },
};
export const pack = (bytes) => b64.enc(deflateSync(bytes, { level: 9 }));
export const unpack = (str) => inflateSync(b64.dec(str));

export function createCad() {
  let worker = null, gen = 0, seq = 0, booted = false;
  const pending = new Map();
  function start() {
    worker = new Worker(new URL('occ-worker.js', location.href).href, { type: 'module' });
    gen++;
    worker.onmessage = (e) => { const p = pending.get(e.data.seq); if (!p) return; pending.delete(e.data.seq); clearTimeout(p.t); e.data.ok ? p.res(e.data.res) : p.rej(new Error(e.data.err)); };
    worker.onerror = (e) => { for (const p of pending.values()) { clearTimeout(p.t); p.rej(new Error(e.message || 'CAD-Kern abgestürzt')); } pending.clear(); restart(); };
  }
  function restart() { try { worker?.terminate(); } catch (e) { /* weg */ } worker = null; booted = false; }
  function call(cmd, data, ms = 45000) {
    if (!worker) start();
    const myGen = gen;
    return new Promise((res, rej) => {
      const id = ++seq;
      const t = setTimeout(() => {
        pending.delete(id);
        if (gen === myGen) restart();
        rej(new Error('Das hat zu lange gedauert. Der CAD-Kern wurde neu gestartet, dein Teil ist unverändert.'));
      }, ms);
      pending.set(id, { res, rej, t });
      worker.postMessage({ seq: id, cmd, data });
    });
  }
  return {
    get generation() { return gen; },
    get ready() { return booted && !!worker; },
    async boot() { if (booted && worker) return; await call('ping', null, 180000); booted = true; },
    call,
    restart,
  };
}
