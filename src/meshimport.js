// Import von STL, OBJ, 3MF (Dreiecksnetze) und STEP/IGES (über OpenCascade, occt-import-js).
// Ergebnis je Teil: { name, pos: Float32Array, idx: Uint32Array, faces?: [...] } in mm.
import { unzipSync, strFromU8 } from 'fflate';

// ---------- Hilfen ----------
export function b64FromBytes(u8) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
export function bytesFromB64(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

// Gleiche Punkte zusammenführen (Netze aus STL haben jede Ecke dreimal)
export function weld(pos, idx, tol) {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pos.length; i++) { const v = pos[i]; if (v < x0) x0 = v; if (v > x1) x1 = v; }
  const q = tol || Math.max(1e-5, (x1 - x0) * 1e-6);
  const map = new Map(), out = [], remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${Math.round(pos[3 * i] / q)},${Math.round(pos[3 * i + 1] / q)},${Math.round(pos[3 * i + 2] / q)}`;
    let j = map.get(k);
    if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]); }
    remap[i] = j;
  }
  const src = idx || Uint32Array.from({ length: pos.length / 3 }, (_, i) => i);
  const tri = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = remap[src[t]], b = remap[src[t + 1]], c = remap[src[t + 2]];
    if (a !== b && b !== c && a !== c) tri.push(a, b, c);   // entartete Dreiecke weg
  }
  return { pos: new Float32Array(out), idx: new Uint32Array(tri) };
}

// ---------- STL ----------
export function parseSTL(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  const n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
  const isBinary = buf.byteLength === 84 + n * 50 || !/^\s*solid[\s\S]*facet/i.test(strFromU8(u8.subarray(0, Math.min(1000, u8.length))));
  if (isBinary && buf.byteLength >= 84 + n * 50) {
    const pos = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) {
      const o = 84 + i * 50 + 12;
      for (let k = 0; k < 9; k++) pos[i * 9 + k] = dv.getFloat32(o + k * 4, true);
    }
    return [{ name: 'STL', ...weld(pos) }];
  }
  const txt = new TextDecoder().decode(u8);
  const pts = [];
  const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  let m; while ((m = re.exec(txt))) pts.push(+m[1], +m[2], +m[3]);
  if (pts.length < 9) throw new Error('Die STL-Datei enthält keine Dreiecke');
  return [{ name: 'STL', ...weld(new Float32Array(pts)) }];
}

// ---------- OBJ ----------
export function parseOBJ(text) {
  const v = [], tri = [];
  const parts = [];
  let name = 'OBJ';
  const flush = () => { if (tri.length) { parts.push({ name, tri: tri.splice(0) }); } };
  for (const line of text.split(/\r?\n/)) {
    const s = line.trim();
    if (s.startsWith('v ')) { const [, x, y, z] = s.split(/\s+/); v.push(+x, +y, +z); }
    else if (s.startsWith('f ')) {
      const ids = s.split(/\s+/).slice(1).map((t) => { let k = parseInt(t.split('/')[0], 10); if (k < 0) k = v.length / 3 + k + 1; return k - 1; });
      for (let i = 1; i < ids.length - 1; i++) tri.push(ids[0], ids[i], ids[i + 1]);
    } else if (s.startsWith('o ') || s.startsWith('g ')) { flush(); name = s.slice(2).trim() || name; }
  }
  flush();
  if (!parts.length) throw new Error('Die OBJ-Datei enthält keine Flächen');
  const all = new Float32Array(v);
  // OBJ ist meist Y-oben: in Z-oben drehen
  for (let i = 0; i < all.length; i += 3) { const y = all[i + 1], z = all[i + 2]; all[i + 1] = -z; all[i + 2] = y; }
  return parts.map((p) => { const pos = new Float32Array(p.tri.length * 3); p.tri.forEach((k, i) => { pos[3 * i] = all[3 * k]; pos[3 * i + 1] = all[3 * k + 1]; pos[3 * i + 2] = all[3 * k + 2]; }); return { name: p.name, ...weld(pos) }; });
}

// ---------- 3MF ----------
const UNIT = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
export function parse3MF(buf) {
  const files = unzipSync(new Uint8Array(buf));
  const key = Object.keys(files).find((k) => /3dmodel\.model$/i.test(k)) || Object.keys(files).find((k) => /\.model$/i.test(k));
  if (!key) throw new Error('Keine 3D-Daten in der 3MF-Datei gefunden');
  const doc = new DOMParser().parseFromString(strFromU8(files[key]), 'application/xml');
  const model = doc.getElementsByTagName('model')[0];
  const unit = UNIT[model?.getAttribute('unit') || 'millimeter'] || 1;
  const objs = new Map();
  for (const o of doc.getElementsByTagName('object')) {
    const mesh = o.getElementsByTagName('mesh')[0];
    const id = o.getAttribute('id');
    if (mesh) {
      const vs = mesh.getElementsByTagName('vertex'), ts = mesh.getElementsByTagName('triangle');
      const pos = new Float32Array(vs.length * 3);
      for (let i = 0; i < vs.length; i++) { pos[3 * i] = +vs[i].getAttribute('x') * unit; pos[3 * i + 1] = +vs[i].getAttribute('y') * unit; pos[3 * i + 2] = +vs[i].getAttribute('z') * unit; }
      const idx = new Uint32Array(ts.length * 3);
      for (let i = 0; i < ts.length; i++) { idx[3 * i] = +ts[i].getAttribute('v1'); idx[3 * i + 1] = +ts[i].getAttribute('v2'); idx[3 * i + 2] = +ts[i].getAttribute('v3'); }
      objs.set(id, { name: o.getAttribute('name') || `Teil ${id}`, pos, idx });
    } else {
      const comps = [...o.getElementsByTagName('component')].map((c) => ({ id: c.getAttribute('objectid'), tf: c.getAttribute('transform') }));
      objs.set(id, { name: o.getAttribute('name') || `Teil ${id}`, comps });
    }
  }
  const mat = (s) => { if (!s) return null; const m = s.trim().split(/\s+/).map(Number); return m.length === 12 ? m : null; };
  const apply = (p, m) => { if (!m) return p; const o = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; o[i] = x * m[0] + y * m[3] + z * m[6] + m[9] * unit; o[i + 1] = x * m[1] + y * m[4] + z * m[7] + m[10] * unit; o[i + 2] = x * m[2] + y * m[5] + z * m[8] + m[11] * unit; } return o; };
  const out = [];
  const emit = (id, tfs, name) => {
    const o = objs.get(id); if (!o) return;
    if (o.pos) { let p = o.pos; for (const t of tfs) p = apply(p, t); out.push({ name: name || o.name, ...weld(p, o.idx) }); }
    else for (const c of o.comps) emit(c.id, [mat(c.tf), ...tfs], name || o.name);
  };
  const items = [...doc.getElementsByTagName('item')];
  if (items.length) for (const it of items) emit(it.getAttribute('objectid'), [mat(it.getAttribute('transform'))]);
  else for (const [id, o] of objs) if (o.pos) emit(id, []);
  if (!out.length) throw new Error('Die 3MF-Datei enthält keine Netze');
  return out;
}

// ---------- STEP / IGES über OpenCascade ----------
let occtPromise = null;
function loadOcct() {
  if (!occtPromise) occtPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'occt/occt-import-js.js';
    s.onload = () => window.occtimportjs({ locateFile: (f) => 'occt/' + f }).then(res, rej);
    s.onerror = () => rej(new Error('CAD-Kern konnte nicht geladen werden'));
    document.head.appendChild(s);
  });
  return occtPromise;
}
export async function parseSTEP(buf, kind = 'step') {
  const occt = await loadOcct();
  const params = { linearUnit: 'millimeter', linearDeflectionType: 'bounding_box_ratio', linearDeflection: 0.0015, angularDeflection: 0.35 };
  const r = kind === 'iges' ? occt.ReadIgesFile(new Uint8Array(buf), params) : occt.ReadStepFile(new Uint8Array(buf), params);
  if (!r.success || !r.meshes?.length) throw new Error('Die STEP-Datei ließ sich nicht lesen');
  return r.meshes.map((m, i) => {
    const pos = new Float32Array(m.attributes.position.array);
    const idx = new Uint32Array(m.index.array);
    const faces = classifyFaces(pos, idx, m.brep_faces || []);
    // Punkte zusammenführen, Dreiecksreihenfolge bleibt dabei erhalten (wichtig für die Flächenzuordnung)
    const w = weldKeepOrder(pos, idx);
    return { name: m.name || `Teil ${i + 1}`, pos: w.pos, idx: w.idx, faces, color: m.color };
  });
}
function weldKeepOrder(pos, idx) {
  let x0 = Infinity, x1 = -Infinity;
  for (let i = 0; i < pos.length; i++) { if (pos[i] < x0) x0 = pos[i]; if (pos[i] > x1) x1 = pos[i]; }
  const q = Math.max(1e-5, (x1 - x0) * 1e-6), map = new Map(), out = [], remap = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${Math.round(pos[3 * i] / q)},${Math.round(pos[3 * i + 1] / q)},${Math.round(pos[3 * i + 2] / q)}`;
    let j = map.get(k); if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]); }
    remap[i] = j;
  }
  return { pos: new Float32Array(out), idx: Uint32Array.from(idx, (k) => remap[k]) };
}

// Flächen der STEP-Datei erkennen: eben oder zylindrisch (Bohrung bzw. Zapfen) mit Durchmesser
function eigenSmallest(M) {
  // Jacobi für symmetrische 3x3-Matrix, gibt Eigenvektor zum kleinsten Eigenwert
  const a = M.map((r) => [...r]); const V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 30; it++) {
    let p = 0, q = 1; for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) if (Math.abs(a[i][j]) > Math.abs(a[p][q])) { p = i; q = j; }
    if (Math.abs(a[p][q]) < 1e-12) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
    for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
    for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
  }
  let m = 0; for (let i = 1; i < 3; i++) if (a[i][i] < a[m][m]) m = i;
  return [V[0][m], V[1][m], V[2][m]];
}
export function classifyFaces(pos, idx, bfaces) {
  const out = [];
  const P = (k) => [pos[3 * k], pos[3 * k + 1], pos[3 * k + 2]];
  for (const f of bfaces) {
    const tris = []; const ns = []; const pts = [];
    for (let t = f.first; t <= f.last; t++) {
      const a = P(idx[3 * t]), b = P(idx[3 * t + 1]), c = P(idx[3 * t + 2]);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n); if (l < 1e-12) continue;
      ns.push(n.map((x) => x / l)); pts.push(a, b, c); tris.push(t);
    }
    if (!ns.length) continue;
    const mean = ns.reduce((s, n) => s.map((x, i) => x + n[i]), [0, 0, 0]); const ml = Math.hypot(...mean);
    const rec = { first: f.first, last: f.last };
    if (ml > 0 && ns.every((n) => (n[0] * mean[0] + n[1] * mean[1] + n[2] * mean[2]) / ml > 0.9998)) { rec.type = 'plane'; rec.n = mean.map((x) => x / ml); out.push(rec); continue; }
    // Zylinder: alle Normalen stehen senkrecht auf der Achse
    const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const n of ns) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += n[i] * n[j];
    const ax = eigenSmallest(M);
    if (!ns.every((n) => Math.abs(n[0] * ax[0] + n[1] * ax[1] + n[2] * ax[2]) < 0.03)) { rec.type = 'other'; out.push(rec); continue; }
    // Kreis in der Ebene senkrecht zur Achse einpassen
    const e1 = Math.abs(ax[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const u = [ax[1] * e1[2] - ax[2] * e1[1], ax[2] * e1[0] - ax[0] * e1[2], ax[0] * e1[1] - ax[1] * e1[0]]; const ul = Math.hypot(...u); u.forEach((x, i) => (u[i] = x / ul));
    const w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0, n = 0, h0 = Infinity, h1 = -Infinity;
    for (const p of pts) {
      const x = p[0] * u[0] + p[1] * u[1] + p[2] * u[2], y = p[0] * w[0] + p[1] * w[1] + p[2] * w[2], h = p[0] * ax[0] + p[1] * ax[1] + p[2] * ax[2], z = x * x + y * y;
      sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sxz += x * z; syz += y * z; sz += z; n++; h0 = Math.min(h0, h); h1 = Math.max(h1, h);
    }
    // Kasa-Kreisfit: x² + y² + D x + E y + F = 0
    const A = [[sxx, sxy, sx], [sxy, syy, sy], [sx, sy, n]], B = [-sxz, -syz, -sz];
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const d0 = det(A); if (Math.abs(d0) < 1e-12) { rec.type = 'other'; out.push(rec); continue; }
    const col = (k) => A.map((r, i) => r.map((x, j) => (j === k ? B[i] : x)));
    const D = det(col(0)) / d0, E = det(col(1)) / d0, Fz = det(col(2)) / d0;
    const cx = -D / 2, cy = -E / 2, r = Math.sqrt(Math.max(0, cx * cx + cy * cy - Fz));
    if (!(r > 0.01)) { rec.type = 'other'; out.push(rec); continue; }
    const hm = (h0 + h1) / 2;
    const c = [0, 1, 2].map((i) => cx * u[i] + cy * w[i] + hm * ax[i]);
    // Bohrung, wenn die Normalen zur Achse zeigen
    let inward = 0;
    for (let k = 0; k < ns.length; k++) { const p = pts[3 * k]; const d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]]; inward += -(d[0] * ns[k][0] + d[1] * ns[k][1] + d[2] * ns[k][2]); }
    Object.assign(rec, { type: 'cyl', c, a: ax, r, h: h1 - h0, hole: inward > 0 });
    out.push(rec);
  }
  return out;
}

export function fileKind(name) {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'stl') return 'stl';
  if (ext === 'obj') return 'obj';
  if (ext === '3mf') return '3mf';
  if (ext === 'step' || ext === 'stp') return 'step';
  if (ext === 'iges' || ext === 'igs') return 'iges';
  return null;
}
export async function parseAny(name, buf) {
  const k = fileKind(name);
  if (k === 'stl') return parseSTL(buf);
  if (k === 'obj') return parseOBJ(new TextDecoder().decode(new Uint8Array(buf)));
  if (k === '3mf') return parse3MF(buf);
  if (k === 'step' || k === 'iges') return parseSTEP(buf, k);
  throw new Error('Dieses Format kennt Forma nicht. Möglich sind STL, OBJ, 3MF, STEP und IGES.');
}
