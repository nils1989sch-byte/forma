import { repairMesh } from './meshrepair.js';
// Geometrie-Kern: Grundkörper und Boolesche Operationen über manifold-3d (WASM).
// Alle Maße in Millimeter, Z zeigt nach oben.
import Module from 'manifold-3d';
import * as THREE from 'three';
import { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import helvetikerBold from 'three/examples/fonts/helvetiker_bold.typeface.json';
import optimerBold from 'three/examples/fonts/optimer_bold.typeface.json';

let M = null, CS = null, MeshCls = null;

export async function initGeometry() {
  const wasm = await Module({ locateFile: (f) => new URL(f, document.baseURI).href });
  wasm.setup();
  M = wasm.Manifold;
  CS = wasm.CrossSection;
  MeshCls = wasm.Mesh;
}

export const ROUND_TYPES = new Set(['cylinder', 'cone', 'sphere', 'tube', 'thread']);

// ---------- Metrisches Gewinde (ISO 68-1, Regelgewinde nach ISO 261) ----------
export const ISO_COARSE = [[1.6, 0.35], [2, 0.4], [2.5, 0.45], [3, 0.5], [4, 0.7], [5, 0.8], [6, 1], [8, 1.25], [10, 1.5], [12, 1.75], [14, 2], [16, 2], [18, 2.5], [20, 2.5], [22, 2.5], [24, 3], [27, 3], [30, 3.5], [36, 4]];
export function coarsePitch(d) {
  let best = ISO_COARSE[0];
  for (const e of ISO_COARSE) if (Math.abs(e[0] - d) < Math.abs(best[0] - d)) best = e;
  return Math.abs(best[0] - d) < 0.3 ? best[1] : Math.max(0.25, Math.round(d * 0.15 * 20) / 20);
}
export function threadLabel(o) {
  const d = Math.min(o.size[0], o.size[1]);
  const p = o.pitch || coarsePitch(d);
  const f = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const coarse = ISO_COARSE.find((e) => Math.abs(e[0] - d) < 1e-6);
  return `M${f(d)}` + (coarse && Math.abs(coarse[1] - p) < 1e-6 ? '' : `×${f(p)}`) + (o.leftHand ? ' LH' : '');
}

// ---------- Schriften ----------
// Helvetiker hat keine Umlaute: aus Grundbuchstabe + "¨" zusammensetzen
function addUmlauts(data) {
  const g = data.glyphs;
  const dia = g['¨'];
  if (!dia) return data;
  const shift = (o, dx, dy) => {
    const t = o.trim().split(/\s+/); const out = [];
    for (let i = 0; i < t.length;) {
      const c = t[i++]; out.push(c);
      const n = c === 'm' || c === 'l' ? 1 : c === 'q' ? 2 : c === 'b' ? 3 : 0;
      for (let k = 0; k < n; k++) { out.push(+t[i++] + dx, +t[i++] + dy); }
    }
    return out.join(' ');
  };
  const dMid = (212 + 609) / 2;
  for (const [u, base, dy] of [['ä', 'a', -250], ['ö', 'o', -250], ['ü', 'u', -250], ['Ä', 'A', 50], ['Ö', 'O', 50], ['Ü', 'U', 50]]) {
    if (g[u] || !g[base]) continue;
    const b = g[base];
    const dx = (b.x_min + b.x_max) / 2 - dMid;
    g[u] = { ...b, o: `${b.o} ${shift(dia.o, dx, dy)}` };
  }
  return data;
}
export const FONTS = {
  helvetiker: { label: 'Helvetiker fett', font: new Font(addUmlauts(structuredClone(helvetikerBold))), noSz: true },
  optimer: { label: 'Optimer fett', font: new Font(optimerBold) },
};
function textPolygons(text, fontKey) {
  const f = FONTS[fontKey] || FONTS.helvetiker;
  const t = f.noSz ? String(text).replace(/ß/g, 'ss') : String(text);
  const shapes = f.font.generateShapes(t, 10);
  const polys = [];
  for (const s of shapes) {
    const { shape, holes } = s.extractPoints(5);
    polys.push(shape.map((p) => [p.x, p.y]));
    for (const h of holes) polys.push(h.map((p) => [p.x, p.y]));
  }
  return polys.filter((p) => p.length >= 3);
}
export function textAspect(text, fontKey) {
  const polys = textPolygons(text, fontKey);
  if (!polys.length) return 1;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return (x1 - x0) / Math.max(1e-6, y1 - y0);
}

// ---------- Grundkörper ----------
// ---------- Kanten und Ecken einzeln ----------
// Kantenschlüssel: Achse, zu der die Kante parallel liegt, plus Vorzeichen in den beiden anderen Achsen
// (Reihenfolge u/v: z -> x,y   x -> y,z   y -> z,x), z. B. "z+-" = senkrechte Kante bei x+ / y-.
export const EDGE_UV = { x: [1, 2], y: [2, 0], z: [0, 1] };
export const EDGE_KEYS = [];
for (const ax of ['x', 'y', 'z']) for (const su of ['+', '-']) for (const sv of ['+', '-']) EDGE_KEYS.push(ax + su + sv);
export const CORNER_KEYS = [];
for (const a of ['+', '-']) for (const b of ['+', '-']) for (const c of ['+', '-']) CORNER_KEYS.push(a + b + c);

// wirksame Kanten: Standard aus dem Regler, einzeln überschrieben durch o.edges
export function edgeSpecs(o) {
  const out = {};
  const r = o.round || 0;
  if (r > 0.01) {
    const t = o.edgeType === 'chamfer' ? 'chamfer' : 'round';
    for (const k of EDGE_KEYS) if (o.edgeMode !== 'vertical' || k[0] === 'z') out[k] = { t, r };
  }
  for (const [k, v] of Object.entries(o.edges || {})) {
    if (!v || v.t === 'sharp' || !(v.r > 0)) delete out[k]; else out[k] = { t: v.t === 'chamfer' ? 'chamfer' : 'round', r: v.r };
  }
  return out;
}
export function cornerSpecs(o) {
  const out = {};
  if ((o.round || 0) > 0.01 && o.edgeMode !== 'vertical' && o.edgeType !== 'chamfer') for (const k of CORNER_KEYS) out[k] = o.round;
  for (const [k, v] of Object.entries(o.corners || {})) { if (v > 0) out[k] = v; else delete out[k]; }
  return out;
}

// Rechteck-Profil (Halbmaße a, b) mit einzeln gerundeten/gefasten Ecken, gegen den Uhrzeigersinn
function profilePts(a, b, cs) {
  const pts = [];
  const order = ['++', '-+', '--', '+-'];
  order.forEach((key, i) => {
    const sx = key[0] === '+' ? 1 : -1, sy = key[1] === '+' ? 1 : -1;
    const x = sx * a, y = sy * b;
    const s = cs[key];
    if (!s) { pts.push([x, y]); return; }
    const r = Math.min(s.r, a * 0.999, b * 0.999);
    const cx = x - sx * r, cy = y - sy * r;
    const a0 = (i * Math.PI) / 2;
    if (s.t === 'chamfer') {
      pts.push([cx + Math.cos(a0) * r, cy + Math.sin(a0) * r], [cx + Math.cos(a0 + Math.PI / 2) * r, cy + Math.sin(a0 + Math.PI / 2) * r]);
    } else {
      const n = Math.max(6, Math.min(16, Math.round(r * 3)));
      for (let k = 0; k <= n; k++) { const ang = a0 + (Math.PI / 2) * (k / n); pts.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]); }
    }
  });
  return pts;
}

function boxShape(o, t) {
  const size = o.size;
  const half = size.map((v) => v / 2);
  const edges = edgeSpecs(o), corners = cornerSpecs(o);
  const prisms = [];
  for (const ax of ['x', 'y', 'z']) {
    const keys = Object.keys(edges).filter((k) => k[0] === ax);
    if (!keys.length) continue;
    const [iu, iv] = EDGE_UV[ax];
    const iw = 3 - iu - iv;
    const cs = {};
    for (const k of keys) cs[k.slice(1)] = edges[k];
    const prof = t(new CS([profilePts(half[iu], half[iv], cs)], 'EvenOdd'));
    const ext = t(prof.extrude(size[iw], 0, 0, [1, 1], true));
    // Spalten der Matrix: u -> Achse iu, v -> Achse iv, w -> Achse iw (zyklisch, also ohne Spiegelung)
    const col = (i) => [0, 1, 2].map((j) => (j === i ? 1 : 0));
    const m = [...col(iu), 0, ...col(iv), 0, ...col(iw), 0, 0, 0, 0, 1];
    prisms.push(t(ext.transform(m)));
  }
  let shape = !prisms.length ? t(M.cube(size, true)) : prisms.length === 1 ? prisms[0] : t(M.intersection(prisms));
  const cutters = [];
  for (const [k, rr] of Object.entries(corners)) {
    const r = Math.min(rr, ...half.map((h) => h * 0.999));
    const sg = [...k].map((c) => (c === '+' ? 1 : -1));
    const boxC = sg.map((sgn, i) => sgn * (half[i] - r / 2 + 0.0005));
    const cube = t(t(M.cube([r + 0.001, r + 0.001, r + 0.001], true)).translate(boxC));
    const sph = t(t(M.sphere(r, Math.max(24, Math.round(r * 6) * 4))).translate(sg.map((sgn, i) => sgn * (half[i] - r))));
    cutters.push(t(M.difference(cube, sph)));
  }
  if (cutters.length) shape = t(M.difference([shape, ...cutters]));
  return shape;
}

// Zylinder mit Rundung oder Fase an Ober- und Unterkante, jeweils einzeln einstellbar
export function cylEdgeSpecs(o) {
  const t = o.edgeType === 'chamfer' ? 'chamfer' : 'round';
  const r = o.round || 0;
  const mode = o.edgeMode === 'top' || o.edgeMode === 'bottom' ? o.edgeMode : 'all';
  let top = r > 0.01 && mode !== 'bottom' ? { t, r } : null;
  let bottom = r > 0.01 && mode !== 'top' ? { t, r } : null;
  if (o.edgeTop !== undefined) top = o.edgeTop && o.edgeTop.t !== 'sharp' && o.edgeTop.r > 0 ? o.edgeTop : null;
  if (o.edgeBottom !== undefined) bottom = o.edgeBottom && o.edgeBottom.t !== 'sharp' && o.edgeBottom.r > 0 ? o.edgeBottom : null;
  return { top, bottom };
}
function roundCylinder(o, seg, t) {
  const [sx, sy, sz] = o.size;
  const r = Math.min(sx, sy) / 2, h = sz / 2;
  const { top: T, bottom: B } = cylEdgeSpecs(o);
  const both = T && B;
  const lim = Math.min(r, both ? h : sz) * 0.999;
  const top = T ? Math.min(T.r, lim) : 0, bot = B ? Math.min(B.r, lim) : 0;
  const pts = [[0, -h]];
  if (bot > 0) {
    if (B.t === 'chamfer') pts.push([r - bot, -h], [r, -h + bot]);
    else for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (Math.PI / 2) * i / 10; pts.push([r - bot + Math.cos(a) * bot, -h + bot + Math.sin(a) * bot]); }
  } else pts.push([r, -h]);
  if (top > 0) {
    if (T.t === 'chamfer') pts.push([r, h - top], [r - top, h]);
    else for (let i = 0; i <= 10; i++) { const a = (Math.PI / 2) * i / 10; pts.push([r - top + Math.cos(a) * top, h - top + Math.sin(a) * top]); }
  } else pts.push([r, h]);
  pts.push([0, h]);
  const cs = t(new CS([pts], 'EvenOdd'));
  return t(t(cs.revolve(seg)).scale([sx / 2 / r, sy / 2 / r, 1]));
}

function textShape(o, t) {
  const [sx, sy, sz] = o.size;
  const polys = textPolygons(o.text || 'Text', o.font);
  if (!polys.length) return t(M.cube([sx, sy, sz], true));
  const cs = t(new CS(polys, 'EvenOdd'));
  const b = cs.bounds();
  const w = b.max[0] - b.min[0], h = b.max[1] - b.min[1];
  const placed = t(t(t(cs.translate([-(b.min[0] + w / 2), -(b.min[1] + h / 2)])).scale([sx / w, sy / h])).extrude(sz));
  return t(placed.translate([0, 0, -sz / 2]));
}


// ---------- Umriss aus Bild oder SVG ----------
// o.shape = { polys: [[[x,y],...],...] } in beliebigen Einheiten; wird auf size x/y skaliert und um size z hochgezogen
// Linie mit Dicke: jede Strecke als Langloch, alles vereinigt (runde Ecken und Enden)
function thickPathCS(pts0, r, closed, t) {
  const pts = closed ? [...pts0, pts0[0]] : pts0;
  const parts = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const c1 = t(t(CS.circle(r, 24)).translate([x1, y1])), c2 = t(t(CS.circle(r, 24)).translate([x2, y2]));
    parts.push(t(CS.hull([c1, c2])));
  }
  return t(CS.union(parts));
}
// Grundriss eines Umriss-Körpers in seiner Endgröße, mittig um den Ursprung
function shape2dCS(o, t) {
  const [sx, sy] = o.size;
  let cs;
  const path = o.shape?.path;
  if (path && path.pts?.length >= 2) {
    cs = thickPathCS(path.pts, Math.max(0.05, (path.thick || 3) / 2), path.closed, t);
  } else {
    const polys = (o.shape?.polys || []).filter((p) => p.length >= 3);
    if (!polys.length) return t(CS.square([sx, sy], true));
    cs = t(new CS(polys, 'EvenOdd'));
  }
  const b = cs.bounds();
  const w = Math.max(1e-6, b.max[0] - b.min[0]), h = Math.max(1e-6, b.max[1] - b.min[1]);
  return t(t(cs.translate([-(b.min[0] + w / 2), -(b.min[1] + h / 2)])).scale([sx / w, sy / h]));
}
function shape2dShape(o, t) {
  return t(t(shape2dCS(o, t).extrude(o.size[2])).translate([0, 0, -o.size[2] / 2]));
}
export function shape2dAspectOf(shape) {
  if (shape?.path) {
    const r = (shape.path.thick || 3) / 2;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of shape.path.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    return (x1 - x0 + 2 * r) / Math.max(1e-6, y1 - y0 + 2 * r);
  }
  return shape2dAspect(shape?.polys || []);
}

// Zylinderflächen eines importierten STEP-Körpers in Weltkoordinaten (für Messen und Zeichnung)
export function meshCylinders(o) {
  if (o.type !== 'mesh' || !o.mesh?.faces?.length) return [];
  const s0 = o.mesh.size0, k = o.size.map((v, i) => v / s0[i]);
  const m = objectMatrix(o);
  const out = [];
  for (const f of o.mesh.faces) {
    if (f.type !== 'cyl') continue;
    const a = new THREE.Vector3(f.a[0] * k[0], f.a[1] * k[1], f.a[2] * k[2]);
    const al = a.length(); a.normalize();
    // Radius skaliert mit den Faktoren quer zur Achse (bei gleichmäßiger Skalierung exakt)
    const kr = Math.sqrt(Math.max(1e-9, (k[0] * k[0] * (1 - a.x * a.x) + k[1] * k[1] * (1 - a.y * a.y) + k[2] * k[2] * (1 - a.z * a.z)) / 2));
    const c = new THREE.Vector3(f.c[0] * k[0], f.c[1] * k[1], f.c[2] * k[2]).applyMatrix4(m);
    const axis = a.clone().transformDirection(m);
    out.push({ c, axis, r: f.r * kr, h: f.h * al, hole: f.hole });
  }
  return out;
}

// ---------- Importierte Netze (STL, OBJ, 3MF, STEP) ----------
// o.mesh = { pos: Base64 Float32 (zentriert), idx: Base64 Uint32, size0: [x,y,z], hash }
const meshDecoded = new Map();
export const meshState = new Map();   // hash -> 'ok' | 'hull'
function decodeMesh(m) {
  let d = meshDecoded.get(m.hash);
  if (!d) {
    const pb = b64ToBytes(m.pos), ib = b64ToBytes(m.idx);
    d = { pos: new Float32Array(pb.buffer, pb.byteOffset, pb.byteLength / 4), idx: new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength / 4) };
    meshDecoded.set(m.hash, d);
    if (meshDecoded.size > 40) meshDecoded.delete(meshDecoded.keys().next().value);
  }
  return d;
}
function meshShape(o, t) {
  const m = o.mesh; if (!m?.pos) return t(M.cube(o.size, true));
  const d = decodeMesh(m);
  let man = null;
  try {
    const mesh = new MeshCls({ numProp: 3, vertProperties: d.pos, triVerts: d.idx });
    mesh.merge();
    man = t(new M(mesh));
    if (man.isEmpty() || man.status() !== 'NoError') throw new Error('kaputt');
    meshState.set(m.hash, 'ok');
  } catch (e) {
    // fast geschlossen? Punkte verschweißen, T-Stöße auftrennen, kleine Löcher füllen
    try {
      const r = repairMesh(d.pos, d.idx);
      const mesh = new MeshCls({ numProp: 3, vertProperties: r.pos, triVerts: r.idx });
      mesh.merge();
      man = t(new M(mesh));
      if (man.isEmpty() || man.status() !== 'NoError') throw new Error('kaputt');
      meshState.set(m.hash, 'ok');
    } catch (e2) {
      // nicht geschlossenes Netz: geschlossene Hülle als Ersatz, damit Bohrungen und Verbinden gehen
      const pts = []; for (let i = 0; i < d.pos.length; i += 3) pts.push([d.pos[i], d.pos[i + 1], d.pos[i + 2]]);
      man = t(M.hull(pts));
      meshState.set(m.hash, 'hull');
    }
  }
  const s0 = m.size0;
  return t(man.scale([o.size[0] / s0[0], o.size[1] / s0[1], o.size[2] / s0[2]]));
}

// ---------- Drehkörper aus einem Profil (x = Radius, y = Höhe, in mm) ----------
function revolveShape(o, t) {
  const [sx, sy, sz] = o.size;
  let cs;
  if (o.profilePath?.pts?.length >= 2) {
    // hohler Drehkörper: die Profillinie mit Wandstärke, nur rechts der Achse
    const th = Math.max(0.2, o.profilePath.thick || 2);
    const line = t(thickPathCS(o.profilePath.pts, th / 2, false, t));
    const lb = line.bounds();
    const half = t(t(CS.square([lb.max[0] + 10, lb.max[1] - lb.min[1] + 10])).translate([0, lb.min[1] - 5]));
    cs = t(CS.intersection([line, half]));
  } else {
    const prof = (o.profile || []).filter((p) => p.length >= 3);
    if (!prof.length) return t(M.cylinder(sz, sx / 2, sx / 2, 48, true));
    cs = t(new CS(prof, 'EvenOdd'));
  }
  const b = cs.bounds();
  const R = Math.max(1e-6, b.max[0]), H = Math.max(1e-6, b.max[1] - b.min[1]);
  const seg = Math.max(24, Math.round(o.segments || 96));
  const m = t(cs.revolve(seg));
  // revolve dreht um Y, Y wird zu Z
  return t(t(m.translate([0, 0, -(b.min[1] + H / 2)])).scale([sx / (2 * R), sy / (2 * R), sz / H]));
}

// ---------- Oberflächen: Rillen am Zylinder, Wellen auf der Oberseite, Rillen an den Seiten ----------
export function ribProfile(style, n, th) {
  const s = Math.abs(Math.sin((n * th) / 2));
  if (style === 'flute') return Math.sqrt(s);             // runde Rinnen, scharfe Grate
  if (style === 'wave') return (1 - Math.cos(n * th)) / 2;  // weich gewellt
  return 1 - Math.sqrt(s);                                  // runde Rippen, schmale Kerben
}
function ribbedCylinder(o, t, seg) {
  const [sx, sy, sz] = o.size;
  const rb = o.ribs;
  const n = Math.max(3, Math.min(400, Math.round(rb.n || 40)));
  const d = Math.max(0.05, Math.min(rb.depth || 1, Math.min(sx, sy) / 2 - 0.2));
  const R = Math.min(sx, sy) / 2;
  const N = Math.min(1600, Math.max(96, n * 16));
  const pts = [];
  for (let k = 0; k < N; k++) {
    const th = (2 * Math.PI * k) / N;
    const rr = R - d * ribProfile(rb.style, n, th);
    pts.push([rr * Math.cos(th), rr * Math.sin(th)]);
  }
  const tw = rb.twist || 0;
  const div = tw ? Math.max(1, Math.ceil(Math.abs(tw) / 2)) : 0;
  let shape = t(t(new CS([pts], 'EvenOdd')).extrude(sz, div, tw, [1, 1], true));
  if (sx !== sy) shape = t(shape.scale([sx / (2 * R), sy / (2 * R), 1]));
  const ce = cylEdgeSpecs(o);
  if (ce.top || ce.bottom) {
    const Re = R / Math.cos(Math.PI / 96) + 0.01;
    shape = t(M.intersection(shape, roundCylinder({ ...o, size: [2 * Re * sx / (2 * R), 2 * Re * sy / (2 * R), sz] }, 96, t)));
  }
  return shape;
}
function wavyBox(o, t, base) {
  const [sx, sy, sz] = o.size;
  const wv = o.waves;
  const dirY = wv.dir === 'y';
  const Lu = dirY ? sy : sx, Lv = dirY ? sx : sy;
  const n = Math.max(1, Math.min(200, wv.n || 6));
  const amp = Math.max(0.05, Math.min(wv.amp || 1, sz - 0.3));
  const k = Math.max(24, Math.round(n * (wv.style && wv.style !== 'wave' ? 48 : 24)));
  const pts = [];
  const u0 = -Lu / 2 - 0.5, u1 = Lu / 2 + 0.5;
  for (let i = 0; i <= k; i++) {
    const u = u0 + ((u1 - u0) * i) / k;
    const ph = ((u + Lu / 2) / Lu) * n * 2 * Math.PI + (wv.phase || 0);
    pts.push([u, sz / 2 - amp * ribProfile(wv.style || 'wave', 1, ph)]);
  }
  pts.push([u1, -sz / 2 - 1], [u0, -sz / 2 - 1]);
  let cut = t(t(t(new CS([pts], 'EvenOdd')).extrude(Lv + 2)).translate([0, 0, -(Lv + 2) / 2]));
  cut = t(cut.rotate([90, 0, 0]));
  if (dirY) cut = t(cut.rotate([0, 0, 90]));
  return t(M.intersection(base, cut));
}
// Senkrechte Rillen rund um einen Grundriss (Quader, Skizze). Die Kontur wird gleichmäßig abgetastet
// und je nach Profil nach innen versetzt, oben und unten bleiben Kantenrundungen über einen Schnitt erhalten.
function ribbedOutline(o, t, base) {
  const [sx, sy, sz] = o.size;
  const rb = o.ribs;
  const n = Math.max(2, Math.min(600, Math.round(rb.n || 40)));
  const d = Math.max(0.05, Math.min(rb.depth || 1, Math.min(sx, sy) / 2 - 0.3));
  const polys = footprintCS(o, t).toPolygons();
  const out = [];
  const total = polys.reduce((a, pl) => a + perim(pl), 0) || 1;
  for (const pl of polys) {
    const L = perim(pl); if (L < 1e-6) continue;
    const share = Math.max(2, Math.round((n * L) / total));
    const N = Math.min(6000, Math.max(200, share * 20));
    const pts = resample(pl, N);
    const area = pts.reduce((a, p, i) => { const q = pts[(i + 1) % N]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
    const sgn = area > 0 ? 1 : -1; // Außenkontur gegen Uhrzeigersinn: innen = links
    const res = [];
    for (let i = 0; i < N; i++) {
      const a = pts[(i - 2 + N) % N], b = pts[(i + 2) % N];
      let nx = -(b[1] - a[1]), ny = b[0] - a[0];
      const l = Math.hypot(nx, ny) || 1; nx = (nx / l) * sgn; ny = (ny / l) * sgn;
      const off = d * ribProfile(rb.style, share, (2 * Math.PI * i) / N);
      res.push([pts[i][0] + nx * off, pts[i][1] + ny * off]);
    }
    out.push(res);
  }
  const tw = rb.twist || 0;
  const div = tw ? Math.max(1, Math.ceil(Math.abs(tw) / 2)) : 0;
  const prism = t(t(t(new CS(out, 'Positive')).extrude(sz, div, tw, [1, 1], true)));
  return base && !tw ? t(M.intersection(prism, base)) : prism;
}
function perim(pl) { let L = 0; for (let i = 0; i < pl.length; i++) { const a = pl[i], b = pl[(i + 1) % pl.length]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); } return L; }
function resample(pl, N) {
  const L = perim(pl), step = L / N, res = [];
  let i = 0, acc = 0, a = pl[0], b = pl[1 % pl.length], seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
  for (let k = 0; k < N; k++) {
    const target = k * step;
    while (acc + seg < target && i < pl.length) { acc += seg; i++; a = pl[i % pl.length]; b = pl[(i + 1) % pl.length]; seg = Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const f = seg > 1e-9 ? (target - acc) / seg : 0;
    res.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return res;
}
// Grundriss für Seitenrillen
function footprintCS(o, t) {
  const [sx, sy] = o.size;
  if (o.type === 'shape2d') return shape2dCS(o, t);
  if (o.type === 'cylinder') return t(t(CS.circle(1, Math.max(24, Math.round(o.segments || 64)))).scale([sx / 2, sy / 2]));
  const cs = {}; const es = edgeSpecs(o);
  for (const k of Object.keys(es)) if (k[0] === 'z') cs[k.slice(1)] = es[k];
  return t(new CS([profilePts(sx / 2, sy / 2, cs)], 'EvenOdd'));
}
function sideRibbed(o, t) {
  const sz = o.size[2], sr = o.sideRibs;
  const n = Math.max(1, Math.min(100, Math.round(sr.n || 5)));
  const d = Math.max(0.05, sr.depth || 0.6);
  const fp = footprintCS(o, t);
  const parts = [t(t(t(fp.offset(-d, 'Round', 2, 32)).extrude(sz)).translate([0, 0, -sz / 2]))];
  const hb = sz / n, m = 8;
  for (let k = 0; k < n; k++) for (let j = 0; j < m; j++) {
    const sMid = (j + 0.5) / m;
    const off = -d * (1 - Math.sin(Math.PI * sMid));
    if (off < -d + 0.01) continue;
    const layer = Math.abs(off) < 1e-3 ? fp : t(fp.offset(off, 'Round', 2, 32));
    parts.push(t(t(layer.extrude(hb / m + 0.002)).translate([0, 0, -sz / 2 + k * hb + (j * hb) / m - 0.001])));
  }
  return t(M.union(parts));
}
export function shape2dAspect(polys) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return (x1 - x0) / Math.max(1e-6, y1 - y0);
}

// ---------- Relief / Lithophane aus einem Höhenfeld ----------
// o.relief = { nx, ny, data: Base64 (Uint8, 0..255, zeilenweise von oben) }, o.minT = Grunddicke
function b64ToBytes(b64) { const s = atob(b64); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
const reliefCache = new Map();
function reliefShape(o, t) {
  const [W, D, H] = o.size;
  const rf = o.relief;
  if (!rf || !rf.nx || !rf.ny) return t(M.cube([W, D, H], true));
  const key = `${rf.data.length}|${rf.data.slice(0, 64)}|${rf.nx}|${rf.ny}`;
  let hv = reliefCache.get(key);
  if (!hv) { hv = b64ToBytes(rf.data); reliefCache.set(key, hv); if (reliefCache.size > 8) reliefCache.delete(reliefCache.keys().next().value); }
  const nx = rf.nx, ny = rf.ny, minT = Math.min(Math.max(0.2, o.minT ?? 0.8), H);
  const N = nx * ny;
  const vp = new Float32Array(N * 2 * 3);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    const x = -W / 2 + (W * i) / (nx - 1), y = D / 2 - (D * j) / (ny - 1);
    const z = -H / 2 + minT + ((H - minT) * hv[k]) / 255;
    vp.set([x, y, z], k * 3);
    vp.set([x, y, -H / 2], (N + k) * 3);
  }
  const tris = [];
  const T = (i, j) => j * nx + i, B = (i, j) => N + j * nx + i;
  for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = T(i, j), b = T(i, j + 1), c = T(i + 1, j), d = T(i + 1, j + 1);
    tris.push(a, b, c, c, b, d);
    const a2 = B(i, j), b2 = B(i, j + 1), c2 = B(i + 1, j), d2 = B(i + 1, j + 1);
    tris.push(a2, c2, b2, c2, d2, b2);
  }
  // Rand gegen den Uhrzeigersinn (von oben gesehen)
  const loop = [];
  for (let i = 0; i < nx - 1; i++) loop.push([i, ny - 1]);
  for (let j = ny - 1; j > 0; j--) loop.push([nx - 1, j]);
  for (let i = nx - 1; i > 0; i--) loop.push([i, 0]);
  for (let j = 0; j < ny - 1; j++) loop.push([0, j]);
  for (let k = 0; k < loop.length; k++) {
    const [i0, j0] = loop[k], [i1, j1] = loop[(k + 1) % loop.length];
    const t0 = T(i0, j0), t1 = T(i1, j1), b0 = B(i0, j0), b1 = B(i1, j1);
    tris.push(b0, b1, t1, b0, t1, t0);
  }
  const mesh = new MeshCls({ numProp: 3, vertProperties: vp, triVerts: new Uint32Array(tris) });
  let man = t(new M(mesh));
  if (man.volume() < 0) { // Sicherheitsnetz: falsch herum orientiert
    const flipped = new Uint32Array(tris.length);
    for (let q = 0; q < tris.length; q += 3) { flipped[q] = tris[q]; flipped[q + 1] = tris[q + 2]; flipped[q + 2] = tris[q + 1]; }
    man = t(new M(new MeshCls({ numProp: 3, vertProperties: vp, triVerts: flipped })));
  }
  return man;
}

// ---------- Tropfenform für waagerechte Bohrungen (druckt ohne Stützen) ----------
function teardrop(o, cyl, t) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rot.map(THREE.MathUtils.degToRad), 'XYZ'));
  const up = new THREE.Vector3(0, 0, 1).applyQuaternion(q.invert());
  const len = Math.hypot(up.x, up.y);
  if (len < 0.3) return cyl; // Achse steht fast senkrecht, keine Spitze nötig
  const ang = Math.atan2(up.y, up.x) * 180 / Math.PI;
  const rr = Math.min(o.size[0], o.size[1]) / 2;
  const a = rr, c = rr / Math.SQRT2;
  const sq = t(t(t(M.cube([a, a, o.size[2]], true)).rotate([0, 0, 45])).translate([c, 0, 0]));
  return t(M.union(cyl, t(sq.rotate([0, 0, ang]))));
}

// Querschnitt mit Gewindeprofil, verdrillt extrudiert ergibt die Schraubenfläche
function threadShape(o, t) {
  const D = Math.min(o.size[0], o.size[1]), L = o.size[2];
  const P = Math.max(0.2, Math.min(D / 2, o.pitch || coarsePitch(D)));
  const R = D / 2, depth = 0.5413 * P;          // 5/8 H, H = 0,866 P
  const Rmin = Math.max(R * 0.25, R - depth);
  const f = (u) => {
    const a = P / 8, b = a + (5 * P) / 16, c = b + P / 4;
    if (u < a) return R;
    if (u < b) return R - (R - Rmin) * (u - a) / (b - a);
    if (u < c) return Rmin;
    return Rmin + (R - Rmin) * (u - c) / (P - c);
  };
  // Punkte pro Umdrehung = Schichten pro Umdrehung: dann liegt jeder Punkt der nächsten Schicht genau
  // über dem Nachbarpunkt und die Dreiecke folgen der Schraubenlinie (saubere, schlanke Netze).
  // Vielfache von 16 treffen die Knickstellen des Profils (P/8, 5P/16, P/4) genau.
  const n = D > 24 ? 64 : D > 12 ? 48 : 32;
  const hand = o.leftHand ? -1 : 1;
  const pts = [];
  for (let k = 0; k < n; k++) {
    const th = (2 * Math.PI * k) / n;
    let u = ((-hand * th) / (2 * Math.PI)) * P; u = ((u % P) + P) % P;
    const rr = f(u); pts.push([rr * Math.cos(th), rr * Math.sin(th)]);
  }
  const div = Math.max(n, Math.ceil(((L + 2 * P) / P) * n));
  const Lx = (div * P) / n;
  const sec = t(new CS([pts], 'EvenOdd'));
  let shape = t(sec.extrude(Lx, div - 1, hand * 360 * (div / n), [1, 1], true));
  if (!o.hole) {
    // Enden anfasen wie bei einer echten Schraube, außer der Nutzer hat eigene Kanten gesetzt
    const ch = { t: 'chamfer', r: Math.min(depth * 1.1, L / 2.2) };
    const De = 2 * (R / Math.cos(Math.PI / (2 * n)) + 0.01); // Hülle etwas größer, sonst schneidet ihr Vieleck die Spitzen an
    const env = roundCylinder({ size: [De, De, L], edgeTop: o.edgeTop !== undefined ? o.edgeTop : ch, edgeBottom: o.edgeBottom !== undefined ? o.edgeBottom : ch }, n * 2, t);
    shape = t(M.intersection(shape, env));
    if (o.bore > 0.1 && o.bore < 2 * Rmin - 0.4) shape = t(M.difference(shape, t(M.cylinder(L + 2, o.bore / 2, o.bore / 2, Math.max(48, n * 2), true))));
  } else {
    const Rc = R / Math.cos(Math.PI / n) + 0.01;
    shape = t(M.intersection(shape, t(M.cylinder(L, Rc, Rc, n, true))));
  }
  return shape;
}

// Körper im lokalen Koordinatensystem (zentriert im Ursprung)
// ---------- Aushöhlen: Körper mit Wandstärke, oben/unten offen oder geschlossen ----------
export const SHELL_TYPES = new Set(['box', 'cylinder', 'sphere', 'cone']);
export function shellSpec(o) {
  const s = o.shell;
  if (!s || !(s.wall > 0) || o.hole || !SHELL_TYPES.has(o.type)) return null;
  const open = o.type === 'sphere' ? 'none' : o.type === 'cone' && s.open === 'top' ? 'none' : (s.open || 'top');
  return { wall: s.wall, open };
}
function innerShape(o, sh, bin) {
  const t = (x) => (bin.push(x), x);
  const w = sh.wall, [sx, sy, sz] = o.size;
  if (sx - 2 * w < 0.05 || sy - 2 * w < 0.05 || sz - (sh.open === 'none' ? 2 : 1) * w < 0.05) return null;
  const base = { type: o.type, segments: o.segments, size: [sx - 2 * w, sy - 2 * w, sz - 2 * w], pos: [0, 0, 0], rot: [0, 0, 0] };
  let dz = 0;
  if (sh.open === 'top') { base.size[2] = sz - w + 1; dz = (w + 1) / 2; }
  if (sh.open === 'bottom') { base.size[2] = sz - w + 1; dz = -(w + 1) / 2; }
  const shrink = (v) => (v && v.r - w > 0.05 ? { t: v.t, r: v.r - w } : null);
  if (o.type === 'box') {
    const es = edgeSpecs(o), edges = {};
    for (const k of EDGE_KEYS) {
      const zs = k[0] === 'z' ? 0 : k[2] === '+' ? 1 : -1;     // Kante oben (+1) oder unten (-1)
      const gone = (sh.open === 'top' && zs > 0) || (sh.open === 'bottom' && zs < 0);
      const v = gone ? null : shrink(es[k]);
      edges[k] = v || { t: 'sharp', r: 0 };
    }
    const cs = cornerSpecs(o), corners = {};
    for (const k of CORNER_KEYS) { const v = (cs[k] || 0) - w; const gone = (sh.open === 'top' && k[2] === '+') || (sh.open === 'bottom' && k[2] === '-'); corners[k] = !gone && v > 0.05 ? v : 0; }
    base.edges = edges; base.corners = corners;
  } else if (o.type === 'cylinder') {
    const ce = cylEdgeSpecs(o);
    base.edgeTop = sh.open === 'top' ? null : shrink(ce.top);
    base.edgeBottom = sh.open === 'bottom' ? null : shrink(ce.bottom);
  } else if (o.type === 'cone') {
    // Innenkegel parallel zur Außenfläche: Spitze um w/sin(φ) tiefer, Boden um w höher
    const R = Math.min(sx, sy) / 2, H = sz, phi = Math.atan2(R, H);
    const top = H / 2 - w / Math.sin(phi), bot = sh.open === 'bottom' ? -H / 2 - 1 : -H / 2 + w;
    const Hi = top - bot; if (Hi < 0.1) return null;
    const k = (Hi * Math.tan(phi)) / R;
    const inner = t(t(M.cylinder(Hi, 1, 0, Math.max(3, Math.round(o.segments || 64)), true)).scale([sx / 2 * k, sy / 2 * k, 1]));
    return t(inner.translate([0, 0, (top + bot) / 2]));
  }
  return t(baseShape(base, bin).translate([0, 0, dz]));
}
function localShape(o, bin) {
  const t = (x) => (bin.push(x), x);
  const shape = baseShape(o, bin);
  const sh = shellSpec(o);
  if (!sh) return shape;
  const inner = innerShape({ ...o, size: o.size.map((v) => Math.max(0.01, v)) }, sh, bin);
  return inner ? t(M.difference(shape, inner)) : shape;
}
function baseShape(o, bin) {
  const t = (x) => (bin.push(x), x);
  const size = o.size.map((v) => Math.max(0.01, v));
  const [sx, sy, sz] = size;
  const p = { ...o, size };
  const seg = Math.max(3, Math.round(o.segments || 64));
  switch (o.type) {
    case 'box': {
      if (o.sideRibs && !o.hole) return sideRibbed(p, t);
      const b = boxShape(p, t);
      if (o.ribs && o.ribs.depth > 0 && !o.hole) return ribbedOutline(p, t, b);
      return o.waves && o.waves.amp > 0 && !o.hole ? wavyBox(p, t, b) : b;
    }
    case 'revolve': return revolveShape(p, t);
    case 'mesh': return meshShape(p, t);
    case 'cylinder': {
      if (o.sideRibs && !o.hole) return sideRibbed(p, t);
      if (o.ribs && o.ribs.depth > 0 && !o.hole) return ribbedCylinder(p, t, seg);
      const ce = cylEdgeSpecs(p);
      const cyl = ce.top || ce.bottom ? roundCylinder(p, seg, t) : t(t(M.cylinder(sz, 1, 1, seg, true)).scale([sx / 2, sy / 2, 1]));
      return o.hole && o.teardrop ? teardrop(p, cyl, t) : cyl;
    }
    case 'thread': return threadShape(p, t);
    case 'cone': return t(t(M.cylinder(sz, 1, 0, seg, true)).scale([sx / 2, sy / 2, 1]));
    case 'sphere': return t(t(M.sphere(1, seg)).scale([sx / 2, sy / 2, sz / 2]));
    case 'text': return textShape(p, t);
    case 'shape2d': return o.sideRibs && !o.hole ? sideRibbed(p, t) : o.ribs && o.ribs.depth > 0 && !o.hole ? ribbedOutline(p, t, null) : shape2dShape(p, t);
    case 'relief': return reliefShape(p, t);
    case 'tube': {
      const outer = t(t(M.cylinder(sz, 1, 1, seg, true)).scale([sx / 2, sy / 2, 1]));
      const w = Math.max(0.05, o.wall ?? 2);
      const ix = sx / 2 - w, iy = sy / 2 - w;
      if (ix <= 0.01 || iy <= 0.01) return outer;
      const inner = t(t(M.cylinder(sz + 2, 1, 1, seg, true)).scale([ix, iy, 1]));
      return t(M.difference(outer, inner));
    }
    case 'wedge': {
      const x = sx / 2, y = sy / 2, z = sz / 2;
      return t(M.hull([[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [-x, y, z]]));
    }
    case 'pyramid': {
      const x = sx / 2, y = sy / 2, z = sz / 2;
      return t(M.hull([[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [0, 0, z]]));
    }
    default: return t(M.cube([sx, sy, sz], true));
  }
}

function meshToArrays(man) {
  const mesh = man.getMesh();
  const np = mesh.numProp;
  const nv = mesh.vertProperties.length / np;
  const positions = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    positions[i * 3] = mesh.vertProperties[i * np];
    positions[i * 3 + 1] = mesh.vertProperties[i * np + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * np + 2];
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}
function freeAll(bin) { for (const m of bin) { try { m.delete(); } catch (e) { /* schon frei */ } } }

export function shapeArrays(o) {
  const bin = [];
  try { return meshToArrays(localShape(o, bin)); } finally { freeAll(bin); }
}

export function objectMatrix(o) {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
    THREE.MathUtils.degToRad(o.rot[0]), THREE.MathUtils.degToRad(o.rot[1]), THREE.MathUtils.degToRad(o.rot[2]), 'XYZ'));
  const m = o.mirror || [];
  return new THREE.Matrix4().compose(new THREE.Vector3(...o.pos), q, new THREE.Vector3(m[0] ? -1 : 1, m[1] ? -1 : 1, m[2] ? -1 : 1));
}

// Passung: Bohrungen beim Rechnen etwas größer machen (nicht bei Text-Gravuren)
function withFit(o, fit) {
  if (!fit || !o.hole || o.noFit || o.type === 'text' || o.type === 'shape2d' || o.type === 'relief') return o;
  const r = { ...o, size: o.size.map((s) => s + fit), wall: o.wall };
  if (o.type === 'thread') { r.pitch = o.pitch || coarsePitch(Math.min(o.size[0], o.size[1])); r.size[2] = o.size[2]; }
  return r;
}

function placed(o, fit, t, bin) {
  return t(localShape(withFit(o, fit), bin).transform(objectMatrix(o).elements));
}

// ---------- Öffnungskante einer Bohrung (Rundung oder Fase am Rand des Lochs) ----------
// Für jede Seite der Bohrung wird geprüft, ob sie dort aus dem Körper austritt. An dieser Fläche
// entsteht ein trichterförmiger Zusatzschnitt: Profil der Bohrung, nach außen um r vergrößert.
export function lipSpec(o) {
  const l = o.lip;
  return o.hole && l && l.t !== 'sharp' && l.r > 0 && (o.type === 'box' || o.type === 'cylinder') ? l : null;
}
function lipCutters(o, solid, fit, t) {
  const L = lipSpec(o); if (!L || !solid) return [];
  const p = withFit(o, fit);
  const half = p.size.map((v) => Math.max(0.005, v / 2));
  const mat = objectMatrix(o);
  const inv = mat.clone().invert();
  const local = t(solid.transform(inv.elements));
  const out = [];
  const axes = o.type === 'cylinder' ? ['z'] : ['x', 'y', 'z'];
  const BIG = 2000;
  for (const ax of axes) {
    const iw = { x: 0, y: 1, z: 2 }[ax];
    const [iu, iv] = EDGE_UV[ax];
    let prof;
    if (o.type === 'cylinder') {
      const seg = Math.max(24, Math.round(o.segments || 64));
      prof = t(CS.circle(1, seg).scale([half[0], half[1]]));
    } else {
      const cs = {}; const es = edgeSpecs(p);
      for (const k of Object.keys(es)) if (k[0] === ax) cs[k.slice(1)] = es[k];
      prof = t(new CS([profilePts(half[iu], half[iv], cs)], 'EvenOdd'));
    }
    const col = (i) => [0, 1, 2].map((j) => (j === i ? 1 : 0));
    const toLocal = [...col(iu), 0, ...col(iv), 0, ...col(iw), 0, 0, 0, 0, 1];
    for (const sg of [1, -1]) {
      // Material vor dieser Seite innerhalb des Bohrungsquerschnitts
      const prism = t(t(t(prof.extrude(BIG)).translate([0, 0, sg > 0 ? 0 : -BIG])).transform(toLocal));
      const inter = t(M.intersection(local, prism));
      if (inter.isEmpty()) continue;
      const bb = inter.boundingBox();
      const e = sg > 0 ? bb.max[iw] : -bb.min[iw];
      if (e > half[iw] + 0.01 || e < -half[iw] + 0.05) continue; // Bohrung tritt hier nicht aus
      const r = Math.min(L.r, e + half[iw] - 0.01);
      if (r <= 0.02) continue;
      const lv = [];
      if (L.t === 'chamfer') lv.push([0, r], [r, 0]);
      else { const n = 8; for (let k = 0; k <= n; k++) { const z = (r * k) / n; lv.push([z, r - Math.sqrt(Math.max(0, r * r - (r - z) * (r - z)))]); } }
      const ring = (off) => (off > 0.001 ? t(prof.offset(off, 'Round', 2, 48)) : prof).toPolygons().flat();
      const pt = (q, w) => { const v = [0, 0, 0]; v[iu] = q[0]; v[iv] = q[1]; v[iw] = sg * w; return v; };
      const slab = (w, off) => ring(off).map((q) => pt(q, w));
      // über der Oberfläche etwas weiter schneiden, damit nichts stehen bleibt
      let prev = [...slab(e + 1, r), ...slab(e, r)];
      for (let k = 1; k < lv.length; k++) {
        const [z, off] = lv[k];
        const cur = slab(e - z, off);
        out.push(t(t(M.hull([...prev, ...cur])).transform(mat.elements)));
        prev = cur;
      }
    }
  }
  return out;
}

function subtractHoles(solid, holes, holeObjs, fit, t) {
  const extra = [];
  for (const o of holeObjs) extra.push(...lipCutters(o, solid, fit, t));
  const all = [...holes, ...extra];
  return all.length ? t(M.difference([solid, ...all])) : solid;
}

// Gruppe: eigene Volumen minus eigene Bohrungen (wie bei Tinkercad)
function groupManifold(members, fit, t, bin) {
  const solids = [], holes = [], holeObjs = [];
  for (const o of members) { if (o.hidden) continue; (o.hole ? holes : solids).push(placed(o, fit, t, bin)); if (o.hole && lipSpec(o)) holeObjs.push(o); }
  if (!solids.length) return holes.length ? (holes.length === 1 ? holes[0] : t(M.union(holes))) : null;
  const res = solids.length === 1 ? solids[0] : t(M.union(solids));
  return subtractHoles(res, holes, holeObjs, fit, t);
}

function resultManifold(objects, groups, fit, t, bin) {
    const solids = [], holes = [], holeObjs = [];
    const byGroup = new Map();
    for (const o of objects) {
      if (o.hidden) continue;
      if (o.groupId && groups[o.groupId]) {
        if (!byGroup.has(o.groupId)) byGroup.set(o.groupId, []);
        byGroup.get(o.groupId).push(o);
      } else { (o.hole ? holes : solids).push(placed(o, fit, t, bin)); if (o.hole && lipSpec(o)) holeObjs.push(o); }
    }
    for (const [gid, members] of byGroup) {
      const g = groupManifold(members, fit, t, bin);
      if (!g || g.isEmpty()) continue;
      (groups[gid].hole ? holes : solids).push(g);
    }
    if (!solids.length) return null;
    let res = solids.length === 1 ? solids[0] : t(M.union(solids));
    res = subtractHoles(res, holes, holeObjs, fit, t);
    return res.isEmpty() ? null : res;
}
export function computeResult(objects, groups = {}, opts = {}) {
  const bin = [];
  const t = (x) => (bin.push(x), x);
  try {
    const res = resultManifold(objects, groups, opts.fit || 0, t, bin);
    if (!res) return null;
    const arr = meshToArrays(res);
    arr.volume = res.volume();
    return arr;
  } finally { freeAll(bin); }
}

// Schnitt A-A: Ebene senkrecht zur Y-Achse bei y = pos, Blick von vorne.
// Liefert den hinteren Teil als Netz und die Schnittfläche als Polygone in (x, z).
export function sectionData(objects, groups = {}, opts = {}, pos = 0) {
  const bin = [];
  const t = (x) => (bin.push(x), x);
  try {
    const res = resultManifold(objects, groups, 0, t, bin);
    if (!res) return null;
    const back = t(res.trimByPlane([0, 1, 0], pos));
    if (back.isEmpty()) return null;
    // y -> z drehen, damit slice() an der Höhe pos schneiden kann; (x, y') = (x, -z)
    const rot = t(res.rotate([90, 0, 0]));
    const cs = t(rot.slice(pos));
    const polys = cs.toPolygons().map((poly) => poly.map(([x, y]) => [x, -y]));
    const arr = meshToArrays(back);
    return { mesh: arr, polys };
  } finally { freeAll(bin); }
}

// Anzeige-Netz einer Gruppe in Weltkoordinaten
export function groupArrays(members, fit = 0) {
  const bin = [];
  const t = (x) => (bin.push(x), x);
  try {
    const g = groupManifold(members, fit, t, bin);
    if (!g || g.isEmpty()) return null;
    return meshToArrays(g);
  } finally { freeAll(bin); }
}
