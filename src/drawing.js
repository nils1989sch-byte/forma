// Technische Zeichnung (A4 quer, Projektionsmethode 1 nach DIN ISO 5456-2)
// Erzeugt eine Liste von Grundelementen in Papier-Millimetern (y nach unten).
// Daraus werden SVG (Anzeige, PDF) und DXF erzeugt.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ROUND_TYPES, objectMatrix, threadLabel, meshCylinders } from './geometry.js';

const PAPER_W = 297, PAPER_H = 210;
const FRAME = { x0: 20, y0: 10, x1: 287, y1: 200 };
const TB = { x: 107, y: 164, w: 180, h: 36 }; // Schriftfeld
const STD_SCALES = [20, 10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100];
const ROW = 7;       // Abstand zwischen Maßlinien
const FIRST = 9;     // Abstand erste Maßlinie zur Körperkante
const TXT = 3.5;     // Schrifthöhe Maßzahlen

const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function basis(f) {
  const F = v3(f).normalize();
  let R = new THREE.Vector3().crossVectors(F, new THREE.Vector3(0, 0, 1));
  if (R.lengthSq() < 1e-9) R.set(1, 0, 0);
  R.normalize();
  const U = new THREE.Vector3().crossVectors(R, F).normalize();
  return { f: F, r: R, u: U };
}
const VIEWS = {
  front: basis([0, 1, 0]),
  top: basis([0, 0, -1]),
  left: basis([1, 0, 0]),
  iso: basis([-1, 1, -1]),
};

export function fmt(v) {
  const r = Math.round(v * 100) / 100;
  return String(Object.is(r, -0) ? 0 : r).replace('.', ',');
}
export function scaleLabel(s) {
  if (s >= 1) return `${Math.round(s * 100) / 100}:1`;
  return `1:${Math.round(100 / s) / 100}`;
}

// ---------- Kanten-Analyse ----------
function prepareMesh(mesh) {
  const pos = mesh.positions, idx = mesh.indices;
  const nV = pos.length / 3, nT = idx.length / 3;
  const fn = new Float64Array(nT * 3);
  const ok = new Uint8Array(nT);
  for (let t = 0; t < nT; t++) {
    const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l > 1e-12) { fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l; ok[t] = 1; }
  }
  const map = new Map();
  const edges = [];
  for (let t = 0; t < nT; t++) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t * 3 + k], b = idx[t * 3 + ((k + 1) % 3)];
      const key = a < b ? a * nV + b : b * nV + a;
      const e = map.get(key);
      if (e === undefined) { map.set(key, edges.length); edges.push({ a, b, f1: t, f2: -1 }); }
      else edges[e].f2 = t;
    }
  }
  const COS = Math.cos(THREE.MathUtils.degToRad(25));
  for (const e of edges) {
    if (e.f2 < 0) { e.crease = true; continue; }
    if (!ok[e.f1] || !ok[e.f2]) { e.crease = false; e.skip = true; continue; }
    const d = fn[e.f1 * 3] * fn[e.f2 * 3] + fn[e.f1 * 3 + 1] * fn[e.f2 * 3 + 1] + fn[e.f1 * 3 + 2] * fn[e.f2 * 3 + 2];
    e.crease = d < COS;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const bvh = new MeshBVH(geo);
  const box = new THREE.Box3().setFromBufferAttribute(geo.attributes.position);
  return { pos, idx, fn, edges, bvh, box, diag: box.getSize(new THREE.Vector3()).length() };
}

function sgn(d) { return d > 1e-7 ? 1 : d < -1e-7 ? -1 : 0; }

function viewLines(ctx, view, wantHidden) {
  const { pos, fn, edges, bvh, diag } = ctx;
  const { f, r, u } = view;
  const eps = Math.max(2e-3, diag * 2e-5);
  const step = diag / 160;
  const ray = new THREE.Ray();
  const back = f.clone().negate();
  const vis = [], hid = [];
  const P = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const e of edges) {
    if (e.skip) continue;
    let draw = e.crease;
    if (!draw) {
      const s1 = sgn(fn[e.f1 * 3] * f.x + fn[e.f1 * 3 + 1] * f.y + fn[e.f1 * 3 + 2] * f.z);
      const s2 = sgn(fn[e.f2 * 3] * f.x + fn[e.f2 * 3 + 1] * f.y + fn[e.f2 * 3 + 2] * f.z);
      draw = s1 !== s2;
    }
    if (!draw) continue;
    A.set(pos[e.a * 3], pos[e.a * 3 + 1], pos[e.a * 3 + 2]);
    B.set(pos[e.b * 3], pos[e.b * 3 + 1], pos[e.b * 3 + 2]);
    const pa = [A.dot(r), A.dot(u)], pb = [B.dot(r), B.dot(u)];
    const len = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]);
    if (len < 1e-6) continue;
    const n = Math.min(48, Math.max(1, Math.ceil(len / step)));
    let runStart = 0, runHidden = null;
    const flush = (i0, i1, h) => {
      if (h && !wantHidden) return;
      const t0 = i0 / n, t1 = i1 / n;
      const seg = [pa[0] + (pb[0] - pa[0]) * t0, pa[1] + (pb[1] - pa[1]) * t0,
        pa[0] + (pb[0] - pa[0]) * t1, pa[1] + (pb[1] - pa[1]) * t1];
      (h ? hid : vis).push(seg);
    };
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      P.lerpVectors(A, B, t).addScaledVector(f, -eps);
      ray.origin.copy(P); ray.direction.copy(back);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
      const h = !!hit && hit.distance > eps * 2;
      if (runHidden === null) runHidden = h;
      else if (h !== runHidden) { flush(runStart, i, runHidden); runStart = i; runHidden = h; }
    }
    flush(runStart, n, runHidden);
  }
  // verdeckte Linien entfernen, die unter einer sichtbaren Linie liegen
  if (hid.length && vis.length) {
    const tol = Math.max(1e-3, diag * 2e-4);
    const cell = Math.max(diag / 60, 1e-3);
    const grid = new Map();
    const key = (i, j) => i * 100003 + j;
    vis.forEach((s, k) => {
      const i0 = Math.floor(Math.min(s[0], s[2]) / cell), i1 = Math.floor(Math.max(s[0], s[2]) / cell);
      const j0 = Math.floor(Math.min(s[1], s[3]) / cell), j1 = Math.floor(Math.max(s[1], s[3]) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const kk = key(i, j); let l = grid.get(kk); if (!l) grid.set(kk, (l = [])); l.push(k);
      }
    });
    const onVisible = (x, y) => {
      const l = grid.get(key(Math.floor(x / cell), Math.floor(y / cell)));
      if (!l) return false;
      for (const k of l) {
        const s = vis[k];
        const dx = s[2] - s[0], dy = s[3] - s[1];
        const L2 = dx * dx + dy * dy; if (L2 < 1e-12) continue;
        let t = ((x - s[0]) * dx + (y - s[1]) * dy) / L2;
        if (t < -1e-6 || t > 1 + 1e-6) continue;
        t = Math.max(0, Math.min(1, t));
        if (Math.hypot(s[0] + dx * t - x, s[1] + dy * t - y) < tol) return true;
      }
      return false;
    };
    for (let i = hid.length - 1; i >= 0; i--) {
      const s = hid[i];
      const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2;
      if (onVisible(mx, my)) hid.splice(i, 1);
    }
  }
  return { vis, hid };
}

function viewExtent(ctx, view) {
  const { pos } = ctx;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] * view.r.x + pos[i + 1] * view.r.y + pos[i + 2] * view.r.z;
    const y = pos[i] * view.u.x + pos[i + 1] * view.u.y + pos[i + 2] * view.u.z;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}

// Kreisförmige Merkmale (Bohrungen, Zylinder) aus den Objekten
// Bereich entlang der Achse, in dem das Merkmal tatsächlich im Material liegt
function featureSpan(ctx, c, axis, r, h) {
  const p1 = new THREE.Vector3(1, 0, 0);
  if (Math.abs(axis.dot(p1)) > 0.9) p1.set(0, 1, 0);
  p1.addScaledVector(axis, -axis.dot(p1)).normalize();
  const p2 = new THREE.Vector3().crossVectors(axis, p1);
  const ray = new THREE.Ray();
  let t0 = Infinity, t1 = -Infinity;
  const start = h / 2 + 1;
  for (const k of [0.9, 1.1]) {
    for (const d of [p1, p2, p1.clone().negate(), p2.clone().negate()]) {
      ray.origin.copy(c).addScaledVector(d, r * k).addScaledVector(axis, -start);
      ray.direction.copy(axis);
      for (const hit of ctx.bvh.raycast(ray, THREE.DoubleSide)) {
        const t = hit.distance - start;
        if (t < -h / 2 - 1e-6 || t > h / 2 + 1e-6) continue;
        t0 = Math.min(t0, t); t1 = Math.max(t1, t);
      }
    }
  }
  return t0 < t1 ? [t0, t1] : null;
}

function roundFeatures(objects, ctx) {
  const out = [];
  for (const o of objects) {
    if (!o.hidden && o.type === 'mesh') {
      // erkannte Bohrungen und Zapfen aus STEP-Dateien
      const seen = [];
      for (const cy of meshCylinders(o)) {
        if (seen.some((q) => q.c.distanceTo(cy.c) < 0.01 && Math.abs(q.r - cy.r) < 0.01)) continue;
        seen.push(cy);
        out.push({ c: cy.c, axis: cy.axis, d: 2 * cy.r, h: cy.h, hole: cy.hole, type: 'cylinder', isSphere: false, span: [-cy.h / 2, cy.h / 2], di: null, note: null, noteD: null });
      }
      continue;
    }
    if (o.hidden || !ROUND_TYPES.has(o.type)) continue;
    if (o.type !== 'sphere' && (o.segments || 64) < 12) continue; // z. B. Sechskant
    if (Math.abs(o.size[0] - o.size[1]) > 1e-6) continue;
    const m = objectMatrix(o);
    const axis = new THREE.Vector3(0, 0, 1).transformDirection(m);
    const isSphere = o.type === 'sphere' && Math.abs(o.size[2] - o.size[0]) < 1e-6;
    const c = v3(o.pos);
    const span = isSphere ? null : featureSpan(ctx, c, axis, o.size[0] / 2, o.size[2]);
    if (!isSphere && !span) continue; // liegt nicht im Bauteil
    out.push({
      c, axis, d: o.size[0], h: o.size[2], hole: o.hole, type: o.type, isSphere, span,
      di: o.type === 'tube' ? o.size[0] - 2 * (o.wall ?? 2) : null,
      note: o.dimLabel || (o.type === 'thread' ? threadLabel(o) : null), noteD: o.dimD ?? null,
    });
  }
  return out;
}

function uniqueVals(vals, max) {
  const out = [];
  for (const v of vals.sort((a, b) => a - b)) {
    if (v < 0.005) continue;
    if (!out.some((w) => Math.abs(w - v) < 0.01)) out.push(v);
  }
  return out.slice(0, max);
}

// ---------- Hauptfunktion ----------
export function buildDrawing(mesh, objects, sheet, extra = {}) {
  const prims = [];
  const L = (a, b, layer) => prims.push({ t: 'line', a, b, L: layer });
  const T = (x, y, s, o = {}) => prims.push({ t: 'text', x, y, s: String(s), h: o.h ?? TXT, anchor: o.anchor ?? 'start', rot: o.rot ?? 0, L: o.L ?? 'text' });
  const arrow = (tip, dir) => { // dir: Einheitsvektor, zeigt von der Pfeilbasis zur Spitze
    const len = 2.8, w = 0.55;
    const bx = tip[0] - dir[0] * len, by = tip[1] - dir[1] * len;
    prims.push({ t: 'tri', p: [tip, [bx - dir[1] * w, by + dir[0] * w], [bx + dir[1] * w, by - dir[0] * w]], L: 'dim' });
  };

  drawFrame(prims, L, T, sheet);

  const info = { scale: null, isoScale: null, empty: !mesh };
  if (!mesh || !mesh.indices.length) {
    T(20 + (287 - 20) / 2, 90, 'Noch kein Körper vorhanden – füge links einen Grundkörper hinzu.', { anchor: 'middle', h: 4 });
    return { prims, info };
  }

  const ctx = prepareMesh(mesh);
  const ext = { front: viewExtent(ctx, VIEWS.front), top: viewExtent(ctx, VIEWS.top), left: viewExtent(ctx, VIEWS.left) };
  const W = ext.front.w, H = ext.front.h, D = ext.top.h;

  // Kreismerkmale je Ansicht
  const feats = sheet.showCenter !== false || sheet.showDims !== false ? roundFeatures(objects, ctx) : [];
  const perView = {};
  for (const name of ['front', 'top', 'left']) {
    const v = VIEWS[name], e = ext[name];
    const circles = [], axes = [];
    for (const ft of feats) {
      const c2 = [ft.c.dot(v.r), ft.c.dot(v.u)];
      // nur Merkmale, die im Bauteil liegen
      if (c2[0] < e.x0 - 1e-3 || c2[0] > e.x1 + 1e-3 || c2[1] < e.y0 - 1e-3 || c2[1] > e.y1 + 1e-3) continue;
      const along = Math.abs(ft.axis.dot(v.f));
      if (ft.isSphere || along > 0.999) circles.push({ ...ft, c2 });
      else if (along < 0.001) {
        const a2 = [ft.axis.dot(v.r), ft.axis.dot(v.u)];
        const l = Math.hypot(a2[0], a2[1]);
        axes.push({ ...ft, c2, a2: [a2[0] / l, a2[1] / l] });
      }
    }
    const dims = sheet.showDims !== false;
    perView[name] = {
      circles, axes,
      hx: dims ? uniqueVals(circles.map((c) => c.c2[0] - e.x0).filter((x) => x < e.w - 0.005), 3) : [],
      hy: dims ? uniqueVals(circles.map((c) => c.c2[1] - e.y0).filter((y) => y < e.h - 0.005), 3) : [],
    };
  }

  // Höhenstufen (waagerechte Flächen) in der Vorderansicht bemaßen, z. B. Plattendicke
  if (sheet.showDims !== false) {
    const area = new Map();
    const { pos, idx, fn } = ctx;
    for (let t = 0; t < idx.length / 3; t++) {
      if (Math.abs(fn[t * 3 + 2]) < 0.999) continue;
      const a = idx[t * 3] * 3, b = idx[t * 3 + 1] * 3, c = idx[t * 3 + 2] * 3;
      const ar = Math.abs((pos[b] - pos[a]) * (pos[c + 1] - pos[a + 1]) - (pos[c] - pos[a]) * (pos[b + 1] - pos[a + 1])) / 2;
      const z = Math.round((pos[a + 2] - ext.front.y0) * 100) / 100;
      area.set(z, (area.get(z) || 0) + ar);
    }
    const maxA = Math.max(0, ...area.values());
    const steps = [...area.entries()].filter(([z, ar]) => z > 0.005 && z < H - 0.005 && ar > maxA * 0.02)
      .sort((p, q) => q[1] - p[1]).slice(0, 3).map(([z]) => z);
    perView.front.hy = uniqueVals([...perView.front.hy, ...steps], 4);
  }

  // Beschriftungen der Kreise vorab bilden: gleichachsige zusammenfassen, gleiche zählen ("2× Ø4,5")
  {
    const spheresSeen = new Set();
    for (const name of ['front', 'top', 'left']) {
      const byCenter = new Map();
      for (const c of perView[name].circles) {
        if (c.isSphere) { const sk = `${c.c.x}|${c.c.y}|${c.c.z}|${c.d}`; if (spheresSeen.has(sk)) continue; spheresSeen.add(sk); }
        const key = `${c.c2[0].toFixed(2)}|${c.c2[1].toFixed(2)}`;
        if (!byCenter.has(key)) byCenter.set(key, []);
        byCenter.get(key).push(c);
      }
      const byLabel = new Map();
      for (const list of byCenter.values()) {
        list.sort((a, b) => a.d - b.d);
        const parts = [];
        for (const c of list) {
          const p = c.note || ((c.isSphere ? 'SØ' : 'Ø') + fmt(c.d) + (c.di ? ` / Ø${fmt(c.di)}` : ''));
          if (!parts.includes(p)) parts.push(p);
        }
        const label = parts.join(' / ');
        if (byLabel.has(label)) byLabel.get(label).count++;
        else byLabel.set(label, { c: list[list.length - 1], label, count: 1 });
      }
      perView[name].labels = [...byLabel.values()].map((x) => ({ c: x.c, label: (x.count > 1 ? `${x.count}× ` : '') + x.label }));
    }
  }
  const labelRoom = sheet.showDims === false ? 0 : Math.max(0, ...perView.front.labels.map((x) => x.label.length * TXT * 0.6 + 12));

  const dimsOn = sheet.showDims !== false;
  const need = (rows) => (rows > 0 ? FIRST + ROW * (rows - 1) + 5 : 4);
  const frontAbove = dimsOn ? 1 + perView.front.hx.length : 0;
  const frontLeft = dimsOn ? 1 + perView.front.hy.length : 0;
  const topLeft = dimsOn ? 1 + perView.top.hy.length : 0;
  const topAbove = perView.top.hx.length;
  const leftAbove = perView.left.hx.length;
  const leftLeft = perView.left.hy.length;
  const marginL = need(Math.max(frontLeft, topLeft));
  const marginT = need(Math.max(frontAbove, leftAbove));
  const gapH = Math.max(16, need(leftLeft) + 8, labelRoom);
  const gapV = Math.max(16, need(topAbove) + 8);

  const bomItems = sheet.showBom ? (extra.items || []) : [];
  const bomH = bomItems.length ? (bomItems.length + 1) * 5.5 + 2 : 0;
  const AX0 = FRAME.x0 + 4, AX1 = FRAME.x1 - 4, AY0 = FRAME.y0 + 4, AY1 = TB.y - 4 - bomH;
  const availW = AX1 - AX0 - marginL - gapH - 6;
  const availH = AY1 - AY0 - marginT - gapV - 4;
  let s;
  if (sheet.scale && sheet.scale !== 'auto') s = Number(sheet.scale);
  else {
    s = STD_SCALES[STD_SCALES.length - 1];
    for (const c of STD_SCALES) {
      if (c * (W + D) <= availW && c * (H + D) <= availH) { s = c; break; }
    }
  }
  info.scale = s;

  const extraW = availW - s * (W + D), extraH = availH - s * (H + D);
  const fx0 = AX0 + marginL + Math.max(0, Math.min(extraW * 0.12, 12));
  const fy0 = AY0 + marginT + Math.max(0, Math.min(extraH * 0.3, 14));
  const sx0 = fx0 + s * W + gapH;
  const ty0 = fy0 + s * H + gapV;

  const map = {
    front: (x, y) => [fx0 + s * (x - ext.front.x0), fy0 + s * (ext.front.y1 - y)],
    top: (x, y) => [fx0 + s * (x - ext.top.x0), ty0 + s * (ext.top.y1 - y)],
    left: (x, y) => [sx0 + s * (x - ext.left.x0), fy0 + s * (ext.left.y1 - y)],
  };

  const hiddenOn = sheet.showHidden !== false;
  const section = extra.section && sheet.section ? extra.section : null;
  const viewData = {};
  info.snaps = [];
  info.viewRects = {
    front: [fx0, fy0, fx0 + s * W, fy0 + s * H], top: [fx0, ty0, fx0 + s * W, ty0 + s * D], left: [sx0, fy0, sx0 + s * D, fy0 + s * H],
  };
  for (const name of ['front', 'top', 'left']) {
    const useSec = section && name === 'front';
    const { vis, hid } = useSec ? viewLines(prepareMesh(section.mesh), VIEWS.front, false) : viewLines(ctx, VIEWS[name], hiddenOn);
    viewData[name] = { vis, hid };
    const m = map[name];
    for (const q of hid) L(m(q[0], q[1]), m(q[2], q[3]), 'hid');
    for (const q of vis) L(m(q[0], q[1]), m(q[2], q[3]), 'vis');
    // Fangpunkte für eigene Maße
    const seen = new Set();
    for (const q of vis) for (const [mx, my] of [[q[0], q[1]], [q[2], q[3]]]) {
      const key = `${mx.toFixed(2)}|${my.toFixed(2)}`;
      if (seen.has(key)) continue; seen.add(key);
      info.snaps.push({ view: name, p: m(mx, my), m: [mx, my] });
    }
  }
  info.maps = map;
  info.inverse = {
    front: (px, py) => [(px - fx0) / s + ext.front.x0, ext.front.y1 - (py - fy0) / s],
    top: (px, py) => [(px - fx0) / s + ext.top.x0, ext.top.y1 - (py - ty0) / s],
    left: (px, py) => [(px - sx0) / s + ext.left.x0, ext.left.y1 - (py - fy0) / s],
  };
  info.viewSize = { front: [W, H], top: [W, D], left: [D, H] };

  // Schnitt A-A: Schnittfläche schraffieren, Schnittverlauf in der Draufsicht
  if (section) {
    const polys = section.polys.map((poly) => poly.map(([x, z]) => map.front(x, z)));
    for (const poly of polys) for (let i = 0; i < poly.length; i++) L(poly[i], poly[(i + 1) % poly.length], 'vis');
    hatch(polys, 2.2, L);
    const yp = section.pos;
    const xa = ext.top.x0 - 5 / s, xb = ext.top.x1 + 5 / s;
    const pa = map.top(xa, yp), pb = map.top(xb, yp);
    L(pa, pb, 'ctr');
    for (const [p, sg] of [[pa, 1], [pb, -1]]) {
      L(p, [p[0] + sg * 5, p[1]], 'frame');
      arrow([p[0] + sg * 2.5, p[1] - 7], [0, -1]);
      L([p[0] + sg * 2.5, p[1]], [p[0] + sg * 2.5, p[1] - 5], 'vis');
      T(p[0] + sg * 2.5 + sg * 2.5, p[1] - 8, 'A', { anchor: sg > 0 ? 'start' : 'end', h: 5 });
    }
    T(fx0 + s * W, fy0 + s * H + 7, 'A–A', { anchor: 'end', h: 5 });
  }

  // Mittellinien
  if (sheet.showCenter !== false) {
    const over = 3;
    for (const name of ['front', 'top', 'left']) {
      const m = map[name];
      for (const c of perView[name].circles) {
        const [cx, cy] = m(c.c2[0], c.c2[1]);
        const rr = (c.d / 2) * s + over;
        L([cx - rr, cy], [cx + rr, cy], 'ctr');
        L([cx, cy - rr], [cx, cy + rr], 'ctr');
      }
      for (const a of perView[name].axes) {
        const [t0, t1] = a.span;
        const p1 = m(a.c2[0] + a.a2[0] * t0, a.c2[1] + a.a2[1] * t0);
        const p2 = m(a.c2[0] + a.a2[0] * t1, a.c2[1] + a.a2[1] * t1);
        const dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1;
        L([p1[0] - dx / l * over, p1[1] - dy / l * over], [p2[0] + dx / l * over, p2[1] + dy / l * over], 'ctr');
      }
    }
  }

  // Bemaßung
  if (dimsOn) {
    const dimH = (xa, xb, yEdge, yLine, txt) => {
      const dir = Math.sign(yLine - yEdge) || -1;
      for (const x of [xa, xb]) L([x, yEdge + dir * 1.2], [x, yLine + dir * 2], 'dim');
      const span = xb - xa;
      if (span >= 9) { L([xa, yLine], [xb, yLine], 'dim'); arrow([xa, yLine], [-1, 0]); arrow([xb, yLine], [1, 0]); }
      else { L([xa - 6, yLine], [xb + 6, yLine], 'dim'); arrow([xa, yLine], [1, 0]); arrow([xb, yLine], [-1, 0]); }
      T((xa + xb) / 2, yLine - 1.1, txt, { anchor: 'middle' });
    };
    const dimV = (ya, yb, xEdge, xLine, txt) => {
      const dir = Math.sign(xLine - xEdge) || -1;
      for (const y of [ya, yb]) L([xEdge + dir * 1.2, y], [xLine + dir * 2, y], 'dim');
      const lo = Math.min(ya, yb), hi = Math.max(ya, yb);
      if (hi - lo >= 9) { L([xLine, lo], [xLine, hi], 'dim'); arrow([xLine, lo], [0, -1]); arrow([xLine, hi], [0, 1]); }
      else { L([xLine, lo - 6], [xLine, hi + 6], 'dim'); arrow([xLine, lo], [0, 1]); arrow([xLine, hi], [0, -1]); }
      T(xLine - 1.1, (lo + hi) / 2, txt, { anchor: 'middle', rot: -90 });
    };

    // Gesamtmaße
    const fTop = fy0, fLeft = fx0;
    const rowsAboveFront = perView.front.hx.length;
    dimH(fx0, fx0 + s * W, fTop, fTop - FIRST - ROW * rowsAboveFront, fmt(W));
    const rowsLeftFront = perView.front.hy.length;
    dimV(fy0, fy0 + s * H, fLeft, fLeft - FIRST - ROW * rowsLeftFront, fmt(H));
    const rowsLeftTop = perView.top.hy.length;
    dimV(ty0, ty0 + s * D, fLeft, fLeft - FIRST - ROW * rowsLeftTop, fmt(D));

    // Lagemaße der Kreismerkmale (Bezugsbemaßung von der linken/unteren Kante)
    const origin = {
      front: [fx0, fy0 + s * H, fy0, fx0],
      top: [fx0, ty0 + s * D, ty0, fx0],
      left: [sx0, fy0 + s * H, fy0, sx0],
    };
    for (const name of ['front', 'top', 'left']) {
      const pv = perView[name];
      const [ox, oyBottom, yTop, xLeft] = origin[name];
      pv.hx.forEach((val, i) => {
        dimH(ox, ox + val * s, yTop, yTop - FIRST - ROW * i, fmt(val));
      });
      pv.hy.forEach((val, i) => {
        dimV(oyBottom, oyBottom - val * s, xLeft, xLeft - FIRST - ROW * i, fmt(val));
      });
    }

    // Durchmesser mit Hinweislinie
    const spheresDone = new Set();
    const viewRects = {
      front: [fx0, fy0, fx0 + s * W, fy0 + s * H],
      left: [sx0, fy0, sx0 + s * D, fy0 + s * H],
      top: [fx0, ty0, fx0 + s * W, ty0 + s * D],
    };
    const dimBands = [
      [fx0 - marginL, fy0, fx0, fy0 + s * H], [fx0 - marginL, ty0, fx0, ty0 + s * D],
      [fx0, fy0 - marginT, fx0 + s * W, fy0], ...(leftLeft ? [[sx0 - need(leftLeft), fy0, sx0, fy0 + s * H]] : []),
    ];
    for (const name of ['front', 'top', 'left']) {
      const m = map[name];
      for (const { c, label } of perView[name].labels) {
        const [cx, cy] = m(c.c2[0], c.c2[1]);
        const rr = (c.noteD ?? c.d) / 2 * s;
        const tw = label.length * TXT * 0.6 + 1;
        // Richtung der Hinweislinie so wählen, dass sie anderen Kreisen ausweicht
        const others = perView[name].circles.filter((o) => o !== c).map((o) => { const p = m(o.c2[0], o.c2[1]); return [p[0], p[1], (o.d / 2) * s]; });
        let best = null;
        for (const [ddx, ddy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
          const kx = cx + ddx * Math.SQRT1_2 * (rr + 7), ky = cy + ddy * Math.SQRT1_2 * (rr + 7);
          const pts = [[kx, ky], [kx + ddx * tw / 2, ky - 2], [kx + ddx * tw, ky - 2]];
          let score = 60;
          for (const [ox, oy, orr] of others) for (const [px, py] of pts) score = Math.min(score, Math.hypot(px - ox, py - oy) - orr);
          // Beschriftung möglichst nicht in andere Ansichten oder über die eigene Kontur legen
          const lx0 = Math.min(kx, kx + ddx * tw), lx1 = Math.max(kx, kx + ddx * tw), ly0 = ky - 4.5, ly1 = ky + 0.5;
          for (const [vn, R] of Object.entries(viewRects)) {
            if (lx0 < R[2] + 2 && lx1 > R[0] - 2 && ly0 < R[3] + 2 && ly1 > R[1] - 2) score -= vn === name ? 6 : 25;
          }
          if (lx0 < FRAME.x0 + 2 || lx1 > FRAME.x1 - 2) score -= 30;
          for (const R of dimBands) if (lx0 < R[2] && lx1 > R[0] && ly0 < R[3] && ly1 > R[1]) score -= 15;
          if (ddy > 0) score -= 1.5; // nach oben bevorzugt
          if (!best || score > best.score + 0.5) best = { score, ddx, ddy };
        }
        const sx = best.ddx, leftSide = sx < 0;
        const dir = [sx * Math.SQRT1_2, best.ddy * Math.SQRT1_2];
        const tip = [cx + dir[0] * rr, cy + dir[1] * rr];
        const knee = [cx + dir[0] * (rr + 7), cy + dir[1] * (rr + 7)];
        L(tip, knee, 'dim');
        L(knee, [knee[0] + sx * tw, knee[1]], 'dim');
        arrow(tip, [-dir[0], -dir[1]]);
        T(knee[0] + sx * 0.8, knee[1] - 1, label, { anchor: leftSide ? 'end' : 'start' });
      }
    }
  }

  // Isometrische Ansicht (ohne verdeckte Kanten, ohne Maße)
  if (sheet.showIso !== false) {
    const iv = VIEWS.iso, ie = viewExtent(ctx, iv);
    const rects = [
      { x0: fx0 + s * W + gapH, y0: ty0, x1: AX1, y1: AY1 },
      { x0: sx0 + s * D + 14, y0: AY0, x1: AX1, y1: AY1 },
      { x0: Math.max(TB.x, fx0 + s * W + 10), y0: fy0 + s * H + 10, x1: AX1, y1: AY1 },
    ].map((r) => ({ ...r, w: r.x1 - r.x0 - 8, h: r.y1 - r.y0 - 8 }))
      .filter((r) => r.w > 25 && r.h > 25);
    if (rects.length) {
      const fit = (r) => Math.min(r.w / ie.w, r.h / ie.h);
      rects.sort((a, b) => fit(b) - fit(a));
      const r = rects[0];
      let si = Math.min(s, fit(r));
      if (si < s) { const c = STD_SCALES.find((x) => x <= si); si = c ?? si; }
      info.isoScale = si;
      const ox = r.x0 + 4 + (r.w - ie.w * si) / 2, oy = r.y0 + 4 + (r.h - ie.h * si) / 2;
      const m = (x, y) => [ox + si * (x - ie.x0), oy + si * (ie.y1 - y)];
      info.isoMap = m;
      info.isoRect = { x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1 };
      const { vis } = viewLines(ctx, iv, false);
      for (const q of vis) L(m(q[0], q[1]), m(q[2], q[3]), 'vis');
      if (Math.abs(si - s) > 1e-9) T(ox + ie.w * si / 2, oy + ie.h * si + 6, `Isometrie ${scaleLabel(si)}`, { anchor: 'middle', h: 2.5 });
    }
  }

  // Eigene Maße (vom Nutzer gesetzt, in Modellkoordinaten der Ansicht gespeichert)
  // Die automatischen Maße liegen oben und links, eigene daher unten bzw. rechts der Ansicht
  const stack = {};
  for (const dm of sheet.dims || []) {
    const m = map[dm.view]; if (!m) continue;
    const pa = m(dm.a[0], dm.a[1]), pb = m(dm.b[0], dm.b[1]);
    const off = dm.off ?? 8;
    const vr = info.viewRects?.[dm.view];
    const sk = dm.view + dm.kind; const n = stack[sk] = (stack[sk] ?? -1) + 1;
    if (dm.kind === 'h') {
      const yl = (vr ? vr[3] : Math.max(pa[1], pb[1])) + off + n * 7;
      for (const p of [pa, pb]) L([p[0], p[1] + 1.2], [p[0], yl + 2], 'dim');
      const x0 = Math.min(pa[0], pb[0]), x1 = Math.max(pa[0], pb[0]);
      L([x0, yl], [x1, yl], 'dim'); arrow([x0, yl], [-1, 0]); arrow([x1, yl], [1, 0]);
      T((x0 + x1) / 2, yl - 1.1, fmt(Math.abs(dm.b[0] - dm.a[0])), { anchor: 'middle' });
    } else if (dm.kind === 'v') {
      const xl = (vr ? vr[2] : Math.max(pa[0], pb[0])) + off + n * 7;
      for (const p of [pa, pb]) L([p[0] + 1.2, p[1]], [xl + 2, p[1]], 'dim');
      const y0 = Math.min(pa[1], pb[1]), y1 = Math.max(pa[1], pb[1]);
      L([xl, y0], [xl, y1], 'dim'); arrow([xl, y0], [0, -1]); arrow([xl, y1], [0, 1]);
      T(xl - 1.1, (y0 + y1) / 2, fmt(Math.abs(dm.b[1] - dm.a[1])), { anchor: 'middle', rot: -90 });
    } else {
      const dx = pb[0] - pa[0], dy = pb[1] - pa[1], len = Math.hypot(dx, dy) || 1;
      const u = [dx / len, dy / len], n = [u[1], -u[0]];
      const qa = [pa[0] + n[0] * off, pa[1] + n[1] * off], qb = [pb[0] + n[0] * off, pb[1] + n[1] * off];
      L(pa, [qa[0] + n[0] * 2, qa[1] + n[1] * 2], 'dim'); L(pb, [qb[0] + n[0] * 2, qb[1] + n[1] * 2], 'dim');
      L(qa, qb, 'dim'); arrow(qa, [-u[0], -u[1]]); arrow(qb, u);
      let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang < -90) ang += 180;
      const mx = (qa[0] + qb[0]) / 2 + n[0] * 1.1, my = (qa[1] + qb[1]) / 2 + n[1] * 1.1;
      T(mx, my, fmt(Math.hypot(dm.b[0] - dm.a[0], dm.b[1] - dm.a[1])), { anchor: 'middle', rot: ang });
    }
  }

  // Detailansicht X
  const dt = sheet.detail;
  if (dt && viewData[dt.view]) {
    const m = map[dt.view];
    const c = m(dt.c[0], dt.c[1]);
    prims.push({ t: 'circle', c, r: dt.r * s, L: 'thin' });
    T(c[0] + dt.r * s * 0.75 + 1, c[1] - dt.r * s * 0.75 - 1, 'X', { h: 5 });
    let sd = STD_SCALES.slice().reverse().find((x) => x >= s * 1.9) || s * 2;
    const need2 = 2 * dt.r * sd + 12;
    const spots = [
      { x0: AX0, y0: ty0 + s * D + 12, x1: TB.x - 4, y1: FRAME.y1 - 4 },
      { x0: sx0 + s * D + 14, y0: AY0, x1: AX1, y1: AY1 },
      { x0: fx0 + s * W + gapH, y0: ty0, x1: AX1, y1: AY1 },
    ].filter((rr) => !info.isoRect || rr.x1 <= info.isoRect.x0 || rr.x0 >= info.isoRect.x1 || rr.y1 <= info.isoRect.y0 || rr.y0 >= info.isoRect.y1);
    let spot = spots.find((rr) => rr.x1 - rr.x0 >= need2 && rr.y1 - rr.y0 >= need2);
    if (!spot && spots.length) {
      spot = spots.sort((a, b) => Math.min(b.x1 - b.x0, b.y1 - b.y0) - Math.min(a.x1 - a.x0, a.y1 - a.y0))[0];
      const room = Math.min(spot.x1 - spot.x0, spot.y1 - spot.y0) - 12;
      sd = STD_SCALES.find((x) => 2 * dt.r * x <= room) || sd;
    }
    if (spot) {
      const R = dt.r * sd;
      const cx = (spot.x0 + spot.x1) / 2, cy = (spot.y0 + spot.y1) / 2 + 2;
      const md = (x, y) => [cx + sd * (x - dt.c[0]), cy - sd * (y - dt.c[1])];
      prims.push({ t: 'circle', c: [cx, cy], r: R, L: 'thin' });
      for (const [list, layer] of [[viewData[dt.view].hid, 'hid'], [viewData[dt.view].vis, 'vis']]) {
        for (const q of list) {
          const seg = clipCircle(q, dt.c, dt.r); if (!seg) continue;
          L(md(seg[0], seg[1]), md(seg[2], seg[3]), layer);
        }
      }
      T(cx, cy - R - 3, `X (${scaleLabel(sd)})`, { anchor: 'middle', h: 3.5 });
    }
  }

  // Stückliste über dem Schriftfeld, Positionsnummern an der Isometrie
  if (bomItems.length) {
    const X = TB.x, rowH = 5.5;
    const y0 = TB.y - bomH;
    const cols = [0, 12, 26, 100, 180];
    const rows = [['Pos', 'Menge', 'Benennung', 'Maße / Werkstoff'], ...bomItems.map((it) => [String(it.pos), String(it.qty), it.name, it.size + (it.material ? ' · ' + it.material : '')])];
    rows.slice().reverse().forEach((row, i) => {
      const yTop = y0 + 2 + i * rowH;
      L([X, yTop], [X + 180, yTop], i === rows.length - 1 ? 'frame' : 'thin');
      row.forEach((cell, ci) => T(X + cols[ci] + 1.5, yTop + rowH - 1.6, String(cell).slice(0, ci === 2 ? 34 : 40), { h: ci === 0 && i === rows.length - 1 ? 2.5 : 2.6 }));
    });
    for (const cx of cols) L([X + cx, y0 + 2], [X + cx, TB.y], 'thin');
    if (info.isoMap) {
      bomItems.forEach((it, k) => {
        if (!it.center) return;
        const v = VIEWS.iso;
        const p3 = new THREE.Vector3(...it.center);
        const pp = info.isoMap(p3.dot(v.r), p3.dot(v.u));
        const ang = -Math.PI / 4 + (k % 4) * 0.35;
        const bp = [pp[0] + Math.cos(ang) * 12, pp[1] + Math.sin(ang) * 12 - 4];
        L(pp, [bp[0] - Math.cos(ang) * 3.2, bp[1] - Math.sin(ang) * 3.2], 'thin');
        prims.push({ t: 'circle', c: pp, r: 0.5, L: 'thin' });
        prims.push({ t: 'circle', c: bp, r: 3.2, L: 'thin' });
        T(bp[0], bp[1] + 1.2, String(it.pos), { anchor: 'middle', h: 3.2 });
      });
    }
  }

  // Maßstab ins Schriftfeld
  T(TB.x + 57, TB.y + 22, scaleLabel(s), { h: 3.5 });
  return { prims, info, volume: mesh.volume };
}

// Schraffur 45° für Schnittflächen (gerade-ungerade-Regel), Abstand in Papier-mm
function hatch(polys, gap, L) {
  const edges = [];
  for (const poly of polys) for (let i = 0; i < poly.length; i++) edges.push([poly[i], poly[(i + 1) % poly.length]]);
  if (!edges.length) return;
  // Koordinate entlang der Schraffurrichtung: u = x + y (Linien x - y = k haben Normale (1,-1))
  let kMin = Infinity, kMax = -Infinity;
  for (const [a] of edges) { const k = a[0] - a[1]; kMin = Math.min(kMin, k); kMax = Math.max(kMax, k); }
  for (let k = Math.ceil(kMin / gap) * gap; k <= kMax; k += gap) {
    const ts = [];
    for (const [a, b] of edges) {
      const fa = a[0] - a[1] - k, fb = b[0] - b[1] - k;
      if ((fa > 0) === (fb > 0)) continue;
      const t = fa / (fa - fb);
      const x = a[0] + (b[0] - a[0]) * t;
      ts.push(x);
    }
    ts.sort((p, q) => p - q);
    for (let i = 0; i + 1 < ts.length; i += 2) L([ts[i], ts[i] - k], [ts[i + 1], ts[i + 1] - k], 'thin');
  }
}
// Strecke auf einen Kreis zuschneiden (Modellkoordinaten)
function clipCircle(q, c, rr) {
  const [x0, y0, x1, y1] = q;
  const dx = x1 - x0, dy = y1 - y0;
  const fx = x0 - c[0], fy = y0 - c[1];
  const a = dx * dx + dy * dy; if (a < 1e-12) return null;
  const b = 2 * (fx * dx + fy * dy), cc = fx * fx + fy * fy - rr * rr;
  const disc = b * b - 4 * a * cc;
  if (disc <= 0) return null;
  const sq = Math.sqrt(disc);
  const t0 = Math.max(0, (-b - sq) / (2 * a)), t1 = Math.min(1, (-b + sq) / (2 * a));
  if (t0 >= t1) return null;
  return [x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1];
}

function drawFrame(prims, L, T, sheet) {
  const { x0, y0, x1, y1 } = FRAME;
  const rect = (ax, ay, bx, by, layer) => { L([ax, ay], [bx, ay], layer); L([bx, ay], [bx, by], layer); L([bx, by], [ax, by], layer); L([ax, by], [ax, ay], layer); };
  rect(x0, y0, x1, y1, 'frame');
  // Mittenmarken
  L([(x0 + x1) / 2, y0], [(x0 + x1) / 2, y0 - 5], 'frame');
  L([(x0 + x1) / 2, y1], [(x0 + x1) / 2, y1 + 5], 'frame');
  L([x0, (y0 + y1) / 2], [x0 - 5, (y0 + y1) / 2], 'frame');
  L([x1, (y0 + y1) / 2], [x1 + 5, (y0 + y1) / 2], 'frame');

  const X = TB.x, Y = TB.y;
  rect(X, Y, X + TB.w, Y + TB.h, 'frame');
  const v = (x, ya, yb) => L([X + x, Y + ya], [X + x, Y + yb], 'thin');
  const h = (xa, xb, y) => L([X + xa, Y + y], [X + xb, Y + y], 'thin');
  v(55, 0, 36); v(105, 0, 36); v(80, 24, 36); v(155, 28, 36);
  h(0, 55, 18); h(55, 105, 12); h(55, 105, 24); h(105, 180, 12); h(105, 180, 28);
  const lab = (x, y, s) => T(X + x + 1.2, Y + y + 2.6, s, { h: 1.9, L: 'label' });
  const val = (x, y, s, hh = 3.5) => T(X + x + 1.5, Y + y, s || '', { h: hh });
  lab(0, 0, 'Erstellt von'); val(0, 12, sheet.author);
  lab(0, 18, 'Datum'); val(0, 30, sheet.date || new Date().toLocaleDateString('de-DE'));
  lab(55, 0, 'Werkstoff'); val(55, 9.5, sheet.material, 3);
  lab(55, 12, 'Maßstab');
  lab(55, 24, 'Allgemeintol.'); val(55, 33.5, sheet.tolerance || 'ISO 2768-m', 2.5);
  lab(80, 24, 'Projektion');
  lab(105, 0, 'Firma'); val(105, 9.5, sheet.company, 3);
  lab(105, 12, 'Benennung'); val(105, 24.5, sheet.title || 'Bauteil', 5);
  lab(105, 28, 'Zeichnungsnr.'); val(105, 34.5, sheet.number, 3);
  lab(155, 28, 'Blatt'); val(155, 34.5, '1/1', 3);

  // Projektionssymbol Methode 1 (Kegelstumpf links, Kreise rechts)
  const cx = X + 86, cy = Y + 31.5;
  L([cx, cy - 1.4], [cx + 7, cy - 2.8], 'thin'); L([cx, cy + 1.4], [cx + 7, cy + 2.8], 'thin');
  L([cx, cy - 1.4], [cx, cy + 1.4], 'thin'); L([cx + 7, cy - 2.8], [cx + 7, cy + 2.8], 'thin');
  prims.push({ t: 'circle', c: [cx + 14, cy], r: 2.8, L: 'thin' });
  prims.push({ t: 'circle', c: [cx + 14, cy], r: 1.4, L: 'thin' });
  L([cx - 1.5, cy], [cx + 18.5, cy], 'ctr');
}

// ---------- Ausgabe ----------
const STYLE = {
  vis: 'stroke:#000;stroke-width:0.5;stroke-linecap:round',
  hid: 'stroke:#000;stroke-width:0.25;stroke-dasharray:2.4 1.2',
  ctr: 'stroke:#000;stroke-width:0.18;stroke-dasharray:8 1.5 1 1.5',
  dim: 'stroke:#000;stroke-width:0.18',
  thin: 'stroke:#000;stroke-width:0.25',
  frame: 'stroke:#000;stroke-width:0.7',
};

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const n2 = (v) => Math.round(v * 1000) / 1000;

export function toSVG(prims, { forPrint = false } = {}) {
  const paths = {};
  let extra = '';
  let tris = '';
  for (const p of prims) {
    if (p.t === 'line') (paths[p.L] ||= []).push(`M${n2(p.a[0])} ${n2(p.a[1])}L${n2(p.b[0])} ${n2(p.b[1])}`);
    else if (p.t === 'tri') tris += `M${n2(p.p[0][0])} ${n2(p.p[0][1])}L${n2(p.p[1][0])} ${n2(p.p[1][1])}L${n2(p.p[2][0])} ${n2(p.p[2][1])}Z`;
    else if (p.t === 'circle') extra += `<circle cx="${n2(p.c[0])}" cy="${n2(p.c[1])}" r="${n2(p.r)}" fill="none" style="${STYLE[p.L] || STYLE.thin}"/>`;
    else if (p.t === 'text') {
      const tr = p.rot ? ` transform="rotate(${p.rot} ${n2(p.x)} ${n2(p.y)})"` : '';
      const fill = p.L === 'label' ? '#333' : '#000';
      extra += `<text x="${n2(p.x)}" y="${n2(p.y)}" font-size="${p.h}" text-anchor="${p.anchor}" fill="${fill}"${tr}>${esc(p.s)}</text>`;
    }
  }
  let body = '';
  for (const k of ['hid', 'ctr', 'dim', 'thin', 'vis', 'frame']) {
    if (paths[k]) body += `<path d="${paths[k].join('')}" fill="none" style="${STYLE[k]}"/>`;
  }
  if (tris) body += `<path d="${tris}" fill="#000" stroke="none"/>`;
  const size = forPrint ? 'width="297mm" height="210mm"' : 'width="100%" height="100%"';
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${PAPER_W} ${PAPER_H}" font-family="'Arial Narrow', Arial, Helvetica, sans-serif">` +
    `<rect x="0" y="0" width="${PAPER_W}" height="${PAPER_H}" fill="#fff"/>${body}${extra}</svg>`;
}

// DXF (R12, Millimeter, Blattkoordinaten)
export function toDXF(prims) {
  const out = [];
  const w = (code, val) => out.push(String(code), String(val));
  const Y = (y) => n2(PAPER_H - y);
  const LAYERS = { vis: ['SICHTBAR', 7, 'CONTINUOUS'], hid: ['VERDECKT', 8, 'HIDDEN'], ctr: ['MITTELLINIE', 1, 'CENTER'], dim: ['BEMASSUNG', 3, 'CONTINUOUS'], thin: ['RAHMEN', 7, 'CONTINUOUS'], frame: ['RAHMEN', 7, 'CONTINUOUS'], text: ['TEXT', 7, 'CONTINUOUS'], label: ['TEXT', 7, 'CONTINUOUS'] };
  w(0, 'SECTION'); w(2, 'HEADER'); w(9, '$ACADVER'); w(1, 'AC1009'); w(9, '$INSUNITS'); w(70, 4); w(9, '$LTSCALE'); w(40, 1); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'TABLES');
  w(0, 'TABLE'); w(2, 'LTYPE'); w(70, 3);
  const lt = (name, desc, pattern) => {
    w(0, 'LTYPE'); w(2, name); w(70, 0); w(3, desc); w(72, 65); w(73, pattern.length);
    w(40, pattern.reduce((a, b) => a + Math.abs(b), 0)); for (const p of pattern) w(49, p);
  };
  lt('CONTINUOUS', 'Solid line', []);
  lt('HIDDEN', '__ __ __', [2.4, -1.2]);
  lt('CENTER', '____ _ ____', [8, -1.5, 1, -1.5]);
  w(0, 'ENDTAB');
  const uniq = [...new Map(Object.values(LAYERS).map((l) => [l[0], l])).values()];
  w(0, 'TABLE'); w(2, 'LAYER'); w(70, uniq.length);
  for (const [name, color, ltype] of uniq) { w(0, 'LAYER'); w(2, name); w(70, 0); w(62, color); w(6, ltype); }
  w(0, 'ENDTAB'); w(0, 'ENDSEC');
  w(0, 'SECTION'); w(2, 'ENTITIES');
  for (const p of prims) {
    const layer = (LAYERS[p.L] || LAYERS.thin)[0];
    if (p.t === 'line') {
      w(0, 'LINE'); w(8, layer); w(10, n2(p.a[0])); w(20, Y(p.a[1])); w(30, 0); w(11, n2(p.b[0])); w(21, Y(p.b[1])); w(31, 0);
    } else if (p.t === 'tri') {
      w(0, 'SOLID'); w(8, layer);
      const q = [p.p[0], p.p[1], p.p[2], p.p[2]];
      q.forEach((pt, i) => { w(10 + i, n2(pt[0])); w(20 + i, Y(pt[1])); w(30 + i, 0); });
    } else if (p.t === 'circle') {
      w(0, 'CIRCLE'); w(8, layer); w(10, n2(p.c[0])); w(20, Y(p.c[1])); w(30, 0); w(40, n2(p.r));
    } else if (p.t === 'text') {
      const h = { start: 0, middle: 1, end: 2 }[p.anchor] ?? 0;
      w(0, 'TEXT'); w(8, layer); w(10, n2(p.x)); w(20, Y(p.y)); w(30, 0); w(40, p.h); w(1, p.s);
      if (p.rot) w(50, -p.rot);
      if (h) { w(72, h); w(11, n2(p.x)); w(21, Y(p.y)); w(31, 0); }
    }
  }
  w(0, 'ENDSEC'); w(0, 'EOF');
  return out.join('\n');
}
