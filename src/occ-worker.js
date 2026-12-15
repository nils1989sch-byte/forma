// Worker für den CAD-Kern. Lädt OpenCascade beim ersten Auftrag (gut 50 MB, danach im Zwischenspeicher).
import initOC from 'opencascade.js/dist/opencascade.full.js';
import { createKernel } from './occkernel.js';

let kernel = null;
let loading = null;
function boot() {
  if (!loading) {
    loading = initOC({
      locateFile: (p) => (p.endsWith('.wasm') ? new URL('occ/opencascade.full.wasm', self.location.href).href : p),
      print: () => {}, printErr: () => {},
    }).then((oc) => { kernel = createKernel(oc); return kernel; });
  }
  return loading;
}
self.onmessage = async (e) => {
  const { seq, cmd, data } = e.data;
  try {
    const k = await boot();
    if (cmd === 'ping') { self.postMessage({ seq, ok: true, res: {} }); return; }
    const res = k[cmd](data);
    const tr = [];
    if (res.mesh) tr.push(res.mesh.pos.buffer, res.mesh.idx.buffer, res.mesh.fid.buffer);
    if (res.brep) tr.push(res.brep.buffer);
    if (res.bytes) tr.push(res.bytes.buffer);
    self.postMessage({ seq, ok: true, res }, tr);
  } catch (err) {
    let msg = err?.message || String(err);
    if (typeof err === 'number') msg = 'Der CAD-Kern konnte das nicht berechnen.';
    self.postMessage({ seq, ok: false, err: msg });
  }
};
