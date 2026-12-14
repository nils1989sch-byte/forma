// Generatoren: fertige Bauteile aus ein paar Maßen.
// Jeder Generator liefert { objects, groups } mit Positionen im lokalen Raum um (0,0), Unterkante z = 0.
import * as THREE from 'three';
import { drillObjects } from './drill.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const RB = (r, mode = 'vertical') => ({ round: r, edgeMode: mode, edgeType: 'round' });

// Hilfen zum Aufbauen; z ist hier die Unterkante
function mk(list, o) {
  const size = o.size;
  const obj = { type: 'box', rot: [0, 0, 0], hole: false, color: o.color || '#2e86ab', ...o, size };
  obj.pos = [o.x ?? 0, o.y ?? 0, r3((o.z ?? 0) + (o.zCenter ? 0 : size[2] / 2))];
  delete obj.x; delete obj.y; delete obj.z; delete obj.zCenter;
  list.push(obj);
  return obj;
}

// Maße metrischer Normteile: Steigung, Schlüsselweite/Kopfhöhe (ISO 4017), Zylinderkopf (ISO 4762), Mutterhöhe (ISO 4032)
const METRIC = {
  3: { p: 0.5, af: 5.5, k: 2, dk: 5.5, s: 2.5, m: 2.4 },
  4: { p: 0.7, af: 7, k: 2.8, dk: 7, s: 3, m: 3.2 },
  5: { p: 0.8, af: 8, k: 3.5, dk: 8.5, s: 4, m: 4.7 },
  6: { p: 1, af: 10, k: 4, dk: 10, s: 5, m: 5.2 },
  8: { p: 1.25, af: 13, k: 5.3, dk: 13, s: 6, m: 6.8 },
  10: { p: 1.5, af: 16, k: 6.4, dk: 16, s: 8, m: 8.4 },
  12: { p: 1.75, af: 18, k: 7.5, dk: 18, s: 10, m: 10.8 },
  16: { p: 2, af: 24, k: 10, dk: 24, s: 14, m: 14.8 },
  20: { p: 2.5, af: 30, k: 12.5, dk: 30, s: 17, m: 18 },
};
const SIZES = Object.keys(METRIC).map(Number);

export const GENERATORS = [
  {
    key: 'box', title: 'Box mit Deckel', text: 'Dose mit Steckdeckel, Ecken gerundet.',
    params: [
      { k: 'L', label: 'Länge', def: 60, min: 10, max: 300, unit: 'mm' },
      { k: 'W', label: 'Breite', def: 40, min: 10, max: 300, unit: 'mm' },
      { k: 'H', label: 'Höhe', def: 30, min: 5, max: 300, unit: 'mm' },
      { k: 'wall', label: 'Wandstärke', def: 2, min: 0.8, max: 10, step: 0.2, unit: 'mm' },
      { k: 'r', label: 'Eckenradius', def: 4, min: 0, max: 30, step: 0.5, unit: 'mm' },
      { k: 'gap', label: 'Spiel Deckel', def: 0.2, min: 0, max: 1, step: 0.05, unit: 'mm' },
    ],
    build: (p) => {
      const o = [];
      const ri = Math.max(0, p.r - p.wall);
      mk(o, { name: 'Außen', size: [p.L, p.W, p.H], ...RB(p.r), groupId: 'G1' });
      mk(o, { name: 'Innen', hole: true, size: [p.L - 2 * p.wall, p.W - 2 * p.wall, p.H], z: p.wall, ...RB(ri), groupId: 'G1' });
      const y = p.W + 10;
      mk(o, { name: 'Deckelplatte', size: [p.L, p.W, p.wall], y, ...RB(p.r), groupId: 'G2' });
      const lipW = p.wall * 1.5;
      mk(o, { name: 'Steckrand', size: [p.L - 2 * p.wall - 2 * p.gap, p.W - 2 * p.wall - 2 * p.gap, 4], y, z: p.wall, ...RB(Math.max(0, ri - p.gap)), groupId: 'G2' });
      mk(o, { name: 'Steckrand innen', hole: true, size: [p.L - 2 * p.wall - 2 * p.gap - 2 * lipW, p.W - 2 * p.wall - 2 * p.gap - 2 * lipW, 6], y, z: p.wall, ...RB(Math.max(0, ri - p.gap - lipW)), groupId: 'G2' });
      return { objects: o, groups: { G1: { name: 'Box', hole: false }, G2: { name: 'Deckel', hole: false } } };
    },
  },
  {
    key: 'cable', title: 'Kabelhalter', text: 'Mehrere Clips auf einer Platte, mit Senkbohrungen.',
    params: [
      { k: 'n', label: 'Anzahl Kabel', def: 3, min: 1, max: 12, step: 1 },
      { k: 'd', label: 'Kabel-Ø', def: 6, min: 2, max: 30, step: 0.5, unit: 'mm' },
      { k: 'w', label: 'Clip-Wand', def: 1.6, min: 0.8, max: 5, step: 0.2, unit: 'mm' },
      { k: 'depth', label: 'Tiefe', def: 12, min: 4, max: 60, unit: 'mm' },
      { k: 'screws', label: 'Schraublöcher (0/1)', def: 1, min: 0, max: 1, step: 1 },
    ],
    build: (p) => {
      const o = [];
      const pitch = p.d + 2 * p.w + 3;
      const margin = p.screws ? 14 : 4;
      const L = p.n * pitch + 2 * margin - 3;
      const base = 3;
      mk(o, { name: 'Grundplatte', size: [L, p.depth, base], ...RB(2), groupId: 'G1' });
      const D = p.d + 2 * p.w;
      for (let i = 0; i < p.n; i++) {
        const x = -L / 2 + margin + D / 2 + i * pitch;
        mk(o, { type: 'tube', name: `Clip ${i + 1}`, size: [D, D, p.depth], wall: p.w, x, y: 0, z: base - 0.4 + D / 2, zCenter: true, rot: [90, 0, 0], segments: 64, groupId: 'G1' });
        mk(o, { name: `Öffnung ${i + 1}`, hole: true, size: [p.d * 0.72, p.depth + 2, D / 2], x, z: base - 0.4 + D / 2 + p.d * 0.15, groupId: 'G1' });
      }
      let n = 2;
      if (p.screws) {
        for (const x of [-L / 2 + 7, L / 2 - 7]) {
          for (const h of drillObjects({ point: new THREE.Vector3(x, 0, base), normal: new THREE.Vector3(0, 0, 1), preset: 'm3s', thickness: base })) {
            o.push({ ...h, color: '#5c6b7a', groupId: 'G' + n });
          }
          n++;
        }
      }
      const groups = { G1: { name: 'Kabelhalter', hole: false } };
      for (let k = 2; k < n; k++) groups['G' + k] = { name: 'Schraubloch', hole: true };
      return { objects: o, groups };
    },
  },
  {
    key: 'hook', title: 'Wandhaken', text: 'Haken mit zwei Senkbohrungen.',
    params: [
      { k: 'W', label: 'Breite', def: 30, min: 10, max: 120, unit: 'mm' },
      { k: 'H', label: 'Höhe Rückwand', def: 60, min: 20, max: 200, unit: 'mm' },
      { k: 'A', label: 'Armlänge', def: 35, min: 10, max: 150, unit: 'mm' },
      { k: 't', label: 'Materialstärke', def: 6, min: 3, max: 20, step: 0.5, unit: 'mm' },
      { k: 'tip', label: 'Höhe Spitze', def: 16, min: 5, max: 60, unit: 'mm' },
    ],
    build: (p) => {
      const o = [];
      mk(o, { name: 'Rückwand', size: [p.W, p.t, p.H], y: p.t / 2, color: '#e4572e', groupId: 'G1' });
      mk(o, { name: 'Arm', size: [p.W, p.A, p.t], y: -p.A / 2 + p.t, color: '#e4572e', groupId: 'G1' });
      mk(o, { name: 'Spitze', size: [p.W, p.t, p.tip], y: -p.A + p.t * 1.5, color: '#e4572e', round: Math.min(2, p.t / 3), edgeMode: 'all', edgeType: 'round', groupId: 'G1' });
      for (const [i, z] of [[2, p.H * 0.45], [3, p.H * 0.82]]) {
        for (const h of drillObjects({ point: new THREE.Vector3(0, 0, z), normal: new THREE.Vector3(0, -1, 0), preset: 'wood', thickness: p.t })) o.push({ ...h, color: '#5c6b7a', groupId: 'G' + i });
      }
      return { objects: o, groups: { G1: { name: 'Wandhaken', hole: false }, G2: { name: 'Schraubloch 1', hole: true }, G3: { name: 'Schraubloch 2', hole: true } } };
    },
  },
  {
    key: 'gridfinity', title: 'Gridfinity-Behälter', text: '42-mm-Raster, Höhe in 7-mm-Einheiten, ohne Stapelrand.',
    params: [
      { k: 'ux', label: 'Einheiten X', def: 2, min: 1, max: 6, step: 1 },
      { k: 'uy', label: 'Einheiten Y', def: 1, min: 1, max: 6, step: 1 },
      { k: 'hu', label: 'Höhe (×7 mm)', def: 3, min: 2, max: 12, step: 1 },
      { k: 'wall', label: 'Wandstärke', def: 1.2, min: 0.8, max: 3, step: 0.1, unit: 'mm' },
      { k: 'magnets', label: 'Magnetlöcher (0/1)', def: 0, min: 0, max: 1, step: 1 },
    ],
    build: (p) => {
      // Maße nach der offenen Gridfinity-Spezifikation: Raster 42 mm, Behälter 0,5 mm kleiner,
      // Fuß 4,75 mm hoch (0,8 Fase, 1,8 senkrecht, 2,15 Fase), Eckenradius 3,75 mm, Magnete 6,5 × 2,4 mm
      const o = [];
      const L = p.ux * 42 - 0.5, W = p.uy * 42 - 0.5, Htot = p.hu * 7;
      for (let i = 0; i < p.ux; i++) for (let j = 0; j < p.uy; j++) {
        const x = -L / 2 + 20.75 + i * 42, y = -W / 2 + 20.75 + j * 42;
        const lower = mk(o, { name: 'Fuß unten', size: [37.2, 37.2, 2.6], x, y, z: 0, groupId: 'G1' });
        lower.edges = {}; for (const k of ['x+-', 'x--', 'y-+', 'y--']) lower.edges[k] = { t: 'chamfer', r: 0.8 };
        for (const k of ['z++', 'z+-', 'z-+', 'z--']) lower.edges[k] = { t: 'round', r: 1.6 };
        const upper = mk(o, { name: 'Fuß oben', size: [41.5, 41.5, 2.15], x, y, z: 2.6, groupId: 'G1' });
        upper.edges = {}; for (const k of ['x+-', 'x--', 'y-+', 'y--']) upper.edges[k] = { t: 'chamfer', r: 2.149 };
        for (const k of ['z++', 'z+-', 'z-+', 'z--']) upper.edges[k] = { t: 'round', r: 3.75 };
        if (p.magnets) for (const [dx, dy] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) {
          mk(o, { type: 'cylinder', name: 'Magnet', hole: true, noFit: true, size: [6.5, 6.5, 2.4 + 0.5], x: x + dx, y: y + dy, z: -0.5, segments: 48, groupId: 'G1' });
        }
      }
      mk(o, { name: 'Körper', size: [L, W, Htot - 4.75], z: 4.75, ...RB(3.75), groupId: 'G1' });
      mk(o, { name: 'Innenraum', hole: true, size: [L - 2 * p.wall, W - 2 * p.wall, Htot], z: 4.75 + 1, ...RB(Math.max(0.5, 3.75 - p.wall)), groupId: 'G1' });
      return { objects: o, groups: { G1: { name: `Gridfinity ${p.ux}×${p.uy}×${p.hu}`, hole: false } } };
    },
  },
  {
    key: 'washer', title: 'Scheibe / Abstandshalter', text: 'Ring mit Innen- und Außendurchmesser.',
    params: [
      { k: 'D', label: 'Außen-Ø', def: 12, min: 2, max: 200, step: 0.5, unit: 'mm' },
      { k: 'd', label: 'Innen-Ø', def: 5.3, min: 0.5, max: 190, step: 0.1, unit: 'mm' },
      { k: 't', label: 'Dicke', def: 2, min: 0.4, max: 100, step: 0.2, unit: 'mm' },
    ],
    check: (p) => (p.d >= p.D - 0.8 ? 'Der Innen-Ø muss mindestens 0,8 mm kleiner sein als der Außen-Ø' : null),
    build: (p) => {
      const o = [];
      mk(o, { type: 'cylinder', name: 'Scheibe', size: [p.D, p.D, p.t], segments: 96, groupId: 'G1' });
      mk(o, { type: 'cylinder', name: 'Loch', hole: true, size: [p.d, p.d, p.t + 2], z: -1, segments: 64, groupId: 'G1' });
      return { objects: o, groups: { G1: { name: `Scheibe Ø${p.D}`, hole: false } } };
    },
  },
  {
    key: 'sign', title: 'Schild mit Text', text: 'Platte mit erhabenem Text und Aufhängeloch.',
    params: [
      { k: 'text', label: 'Text', def: 'NAME', type: 'text' },
      { k: 'h', label: 'Schrifthöhe', def: 12, min: 4, max: 80, unit: 'mm' },
      { k: 't', label: 'Plattendicke', def: 3, min: 1, max: 10, step: 0.2, unit: 'mm' },
      { k: 'hole', label: 'Loch (0/1)', def: 1, min: 0, max: 1, step: 1 },
    ],
    build: (p, helpers) => {
      const o = [];
      const tw = p.h * helpers.textAspect(p.text || 'Text', 'helvetiker');
      const L = tw + 16 + (p.hole ? 10 : 0), W = p.h + 12;
      mk(o, { name: 'Platte', size: [L, W, p.t], ...RB(Math.min(5, W / 3)), groupId: 'G1' });
      mk(o, { type: 'text', name: 'Text', text: p.text || 'Text', font: 'helvetiker', size: [tw, p.h, 2], x: p.hole ? 5 : 0, z: p.t, color: '#f2a541', groupId: 'G1' });
      if (p.hole) mk(o, { type: 'cylinder', name: 'Loch', hole: true, size: [5, 5, p.t + 2], x: -L / 2 + 6, z: -1, segments: 48, groupId: 'G1' });
      return { objects: o, groups: { G1: { name: `Schild ${p.text}`, hole: false } } };
    },
  },
  {
    key: 'tolerance', title: 'Toleranz-Testteil', text: 'Platte mit gestuften Löchern und passenden Stiften. Zeigt, welche Passung dein Drucker braucht.',
    params: [
      { k: 'd', label: 'Nenn-Ø', def: 5, min: 2, max: 20, step: 0.5, unit: 'mm' },
      { k: 'steps', label: 'Stufen', def: 6, min: 3, max: 8, step: 1 },
      { k: 'inc', label: 'Schritt', def: 0.1, min: 0.05, max: 0.3, step: 0.05, unit: 'mm' },
    ],
    build: (p) => {
      const o = [];
      const pitch = p.d + 8;
      const L = p.steps * pitch + 6, W = p.d + 22, T = 4;
      mk(o, { name: 'Testplatte', size: [L, W, T], ...RB(3), groupId: 'G1' });
      for (let i = 0; i < p.steps; i++) {
        const x = -L / 2 + 3 + pitch / 2 + i * pitch;
        const dd = r3(p.d + i * p.inc);
        mk(o, { type: 'cylinder', name: `Loch +${(i * p.inc).toFixed(2)}`, hole: true, noFit: true, size: [dd, dd, T + 2], x, y: 3, z: -1, segments: 64, groupId: 'G1' });
        mk(o, { type: 'text', name: `Wert ${i}`, hole: true, text: '+' + (i * p.inc).toFixed(2).replace('.', ','), font: 'helvetiker', size: [pitch - 2.5, 3.2, 0.6], x, y: -W / 2 + 3.6, z: T - 0.6, groupId: 'G1' });
      }
      // Stifte: zwei Stück im Nennmaß, mit Fase an der Spitze
      for (let i = 0; i < 2; i++) {
        mk(o, { type: 'cylinder', name: `Stift ${i + 1}`, noFit: true, size: [p.d, p.d, 10], x: -L / 2 + 6 + i * (p.d + 6), y: W / 2 + p.d / 2 + 6, segments: 64, edgeTop: { t: 'chamfer', r: 0.5 }, color: '#f2a541' });
      }
      return { objects: o, groups: { G1: { name: 'Toleranz-Testplatte', hole: false } }, note: 'Drucke Platte und Stifte. Der Wert neben dem ersten Loch, in das der Stift saugend passt, ist deine Passung (Druckeinstellungen > Passung).' };
    },
  },
  {
    key: 'screw', title: 'Schraube', text: 'Metrische Schraube mit Sechskant- oder Zylinderkopf (Maße nach ISO 4017 / ISO 4762).',
    params: [
      { k: 'd', label: 'Gewinde', def: 'M8', type: 'select', options: SIZES.map((d) => [`M${d}`, `M${d}`]) },
      { k: 'L', label: 'Länge (ohne Kopf)', def: 30, min: 3, max: 300, unit: 'mm' },
      { k: 'head', label: 'Kopf', def: 'hex', type: 'select', options: [['hex', 'Sechskant'], ['socket', 'Zylinder mit Innensechskant']] },
    ],
    build: (p) => {
      const d = Number(String(p.d).replace('M', '')), T = METRIC[d];
      const o = [];
      if (p.head === 'socket') {
        mk(o, { type: 'cylinder', name: 'Kopf', size: [T.dk, T.dk, d], segments: 64, edgeTop: { t: 'round', r: d * 0.08 }, groupId: 'G1' });
        mk(o, { type: 'cylinder', name: 'Innensechskant', hole: true, size: [T.s / Math.cos(Math.PI / 6), T.s / Math.cos(Math.PI / 6), d * 0.6 + 1], z: -1, segments: 6, noFit: true, groupId: 'G1' });
        mk(o, { type: 'thread', name: `Gewinde M${d}`, size: [d, d, p.L], z: d, pitch: T.p, groupId: 'G1' });
      } else {
        mk(o, { type: 'cylinder', name: 'Sechskantkopf', size: [T.af / Math.cos(Math.PI / 6), T.af / Math.cos(Math.PI / 6), T.k], segments: 6, groupId: 'G1' });
        mk(o, { type: 'thread', name: `Gewinde M${d}`, size: [d, d, p.L], z: T.k, pitch: T.p, groupId: 'G1' });
      }
      return { objects: o, groups: { G1: { name: `Schraube M${d}×${p.L}`, hole: false } } };
    },
  },
  {
    key: 'nut', title: 'Mutter', text: 'Sechskantmutter nach ISO 4032 mit Innengewinde.',
    params: [
      { k: 'd', label: 'Gewinde', def: 'M8', type: 'select', options: SIZES.map((d) => [`M${d}`, `M${d}`]) },
    ],
    build: (p) => {
      const d = Number(String(p.d).replace('M', '')), T = METRIC[d];
      const o = [];
      const ac = T.af / Math.cos(Math.PI / 6);
      mk(o, { type: 'cylinder', name: 'Sechskant', size: [ac, ac, T.m], segments: 6, groupId: 'G1' });
      mk(o, { type: 'thread', name: `Innengewinde M${d}`, hole: true, size: [d, d, T.m + 2], z: -1, pitch: T.p, groupId: 'G1' });
      return { objects: o, groups: { G1: { name: `Mutter M${d}`, hole: false } } };
    },
  },
  {
    key: 'snap', title: 'Schnapphaken', text: 'Biegebalken mit Rastnase und passendem Gegenstück mit Fenster.',
    params: [
      { k: 'L', label: 'Balkenlänge', def: 15, min: 4, max: 80, unit: 'mm' },
      { k: 'w', label: 'Breite', def: 6, min: 2, max: 40, unit: 'mm' },
      { k: 't', label: 'Balkendicke', def: 1.6, min: 0.6, max: 6, step: 0.1, unit: 'mm' },
      { k: 'h', label: 'Nasenhöhe', def: 1, min: 0.3, max: 5, step: 0.1, unit: 'mm' },
      { k: 'plate', label: 'Gegenstück-Dicke', def: 2, min: 0, max: 10, step: 0.5, unit: 'mm' },
      { k: 'gap', label: 'Spiel', def: 0.2, min: 0, max: 1, step: 0.05, unit: 'mm' },
    ],
    build: (p) => {
      const o = [];
      const nose = Math.max(p.h * 2.5, 2);
      mk(o, { name: 'Sockel', size: [p.t + 6, p.w + 4, 4], groupId: 'G1' });
      mk(o, { name: 'Biegebalken', size: [p.t, p.w, p.L], x: 0, z: 4, groupId: 'G1' });
      mk(o, { type: 'wedge', name: 'Rastnase', size: [p.h, p.w, nose], x: p.t / 2 + p.h / 2, z: 4 + p.L - nose, groupId: 'G1' });
      const groups = { G1: { name: 'Schnapphaken', hole: false } };
      if (p.plate > 0) {
        const y = p.w + 14;
        const fw = p.t + p.h + 2 * p.gap, fl = p.w + 2 * p.gap;
        mk(o, { name: 'Platte', size: [fw + 10, fl + 10, p.plate], y, groupId: 'G2', color: '#3bb273' });
        mk(o, { name: 'Fenster', hole: true, size: [fw, fl, p.plate + 2], x: p.h / 2, y, z: -1, groupId: 'G2' });
        groups.G2 = { name: 'Gegenstück', hole: false };
      }
      return { objects: o, groups, note: p.plate > 0 ? `Die Rastnase sitzt ${p.L - nose > 0 ? 'oben am Balken' : 'am Balken'}. Das Gegenstück muss ${String(p.plate).replace('.', ',')} mm dick sein und ${String(r3(4 + p.L - nose)).replace('.', ',')} mm über dem Sockel liegen, damit die Nase einrastet.` : null };
    },
  },
  {
    key: 'clip', title: 'Rohrclip', text: 'Offener Clip für Rohre, Stangen oder Kabelbündel, mit Fuß und Schraubloch.',
    params: [
      { k: 'D', label: 'Rohr-Ø', def: 16, min: 3, max: 120, step: 0.5, unit: 'mm' },
      { k: 'wall', label: 'Wandstärke', def: 2, min: 0.8, max: 10, step: 0.2, unit: 'mm' },
      { k: 'H', label: 'Breite', def: 10, min: 3, max: 80, unit: 'mm' },
      { k: 'open', label: 'Öffnung (% vom Ø)', def: 80, min: 30, max: 98, unit: '%' },
      { k: 'screw', label: 'Schraubloch-Ø (0 = keins)', def: 4.5, min: 0, max: 10, step: 0.1, unit: 'mm' },
    ],
    build: (p) => {
      const o = [];
      const Do = p.D + 2 * p.wall, foot = Math.max(3, p.wall * 1.5);
      mk(o, { type: 'tube', name: 'Ring', size: [Do, Do, p.H], wall: p.wall, segments: 96, groupId: 'G1' });
      const ow = p.D * p.open / 100;
      const y0 = Math.sqrt(Math.max(0, (p.D / 2) ** 2 - (ow / 2) ** 2)); // dort ist der Ring so breit wie die Öffnung
      mk(o, { name: 'Öffnung', hole: true, size: [ow, Do, p.H + 2], y: y0 + Do / 2, z: -1, groupId: 'G1' });
      mk(o, { name: 'Fuß', size: [Do + 8, foot, p.H], y: -(p.D / 2 + p.wall / 2 + foot / 2), groupId: 'G1' });
      mk(o, { name: 'Steg', size: [Math.min(Do, p.D * 0.6), p.wall + 1, p.H], y: -(p.D / 2 + p.wall / 2), groupId: 'G1' });
      if (p.screw > 0) mk(o, { type: 'cylinder', name: 'Schraubloch', hole: true, size: [p.screw, p.screw, Do + 2 * foot + 4], rot: [90, 0, 0], x: Do / 2 + 1.5, y: -(p.D / 2 + foot), z: p.H / 2, zCenter: true, segments: 48, groupId: 'G1' });
      return { objects: o, groups: { G1: { name: `Rohrclip Ø${p.D}`, hole: false } } };
    },
  },
  {
    key: 'hinge', title: 'Scharnier', text: 'Zwei Flügel mit ineinandergreifenden Rollen und Stift. Die Flügel sind zwei Gruppen.',
    params: [
      { k: 'L', label: 'Länge', def: 40, min: 10, max: 300, unit: 'mm' },
      { k: 'W', label: 'Flügelbreite', def: 15, min: 5, max: 100, unit: 'mm' },
      { k: 't', label: 'Flügeldicke', def: 2, min: 0.8, max: 10, step: 0.2, unit: 'mm' },
      { k: 'd', label: 'Rollen-Ø', def: 7, min: 3, max: 40, step: 0.5, unit: 'mm' },
      { k: 'pin', label: 'Stift-Ø', def: 3, min: 1, max: 30, step: 0.2, unit: 'mm' },
      { k: 'n', label: 'Anzahl Rollen (ungerade)', def: 5, min: 3, max: 15, step: 1 },
      { k: 'gap', label: 'Spiel', def: 0.3, min: 0.05, max: 1.5, step: 0.05, unit: 'mm' },
      { k: 'holes', label: 'Schraubloch-Ø (0 = keins)', def: 3.5, min: 0, max: 10, step: 0.1, unit: 'mm' },
    ],
    check: (p) => (p.pin > p.d - 1.2 ? 'Der Stift muss mindestens 1,2 mm dünner sein als die Rolle' : null),
    build: (p) => {
      const o = [];
      const n = p.n % 2 ? p.n : p.n + 1;
      const seg = (p.L - (n - 1) * p.gap) / n;
      const zc = p.d / 2;
      const cyl = (name, dia, len, x, group, extra = {}) => mk(o, { type: 'cylinder', name, size: [dia, dia, len], rot: [0, 90, 0], x, z: zc, zCenter: true, segments: 64, groupId: group, ...extra });
      const xs = Array.from({ length: n }, (_, i) => -p.L / 2 + seg / 2 + i * (seg + p.gap));
      mk(o, { name: 'Flügel A', size: [p.L, p.W, p.t], y: -p.W / 2, groupId: 'G1' });
      mk(o, { name: 'Flügel B', size: [p.L, p.W, p.t], y: p.W / 2, groupId: 'G2', color: '#f2a541' });
      cyl('Stift', p.pin, p.L, 0, 'G1');
      xs.forEach((x, i) => {
        const mine = i % 2 === 0 ? 'G1' : 'G2', other = i % 2 === 0 ? 'G2' : 'G1';
        cyl(`Rolle ${i + 1}`, p.d, seg, x, mine, mine === 'G2' ? { color: '#f2a541' } : {});
        // Freiraum im anderen Flügel; bei Flügel A bleibt der Stift stehen (Ring statt Vollzylinder)
        const fd = p.d + 2 * p.gap, fl = seg + 2 * p.gap;
        if (other === 'G1') mk(o, { type: 'tube', name: `Freiraum ${i + 1}`, hole: true, size: [fd, fd, fl], wall: (fd - p.pin) / 2, rot: [0, 90, 0], x, z: zc, zCenter: true, segments: 64, noFit: true, groupId: 'G1' });
        else cyl(`Freiraum ${i + 1}`, fd, fl, x, 'G2', { hole: true, noFit: true });
      });
      cyl('Stiftloch', p.pin + 2 * p.gap, p.L + 2, 0, 'G2', { hole: true, noFit: true });
      if (p.holes > 0) for (const sx of [-1, 1]) {
        const x = sx * p.L / 3;
        mk(o, { type: 'cylinder', name: 'Schraubloch A', hole: true, size: [p.holes, p.holes, p.t + 2], x, y: -p.W * 0.62, z: -1, segments: 32, groupId: 'G1' });
        mk(o, { type: 'cylinder', name: 'Schraubloch B', hole: true, size: [p.holes, p.holes, p.t + 2], x, y: p.W * 0.62, z: -1, segments: 32, groupId: 'G2' });
      }
      return { objects: o, groups: { G1: { name: 'Scharnier Flügel A', hole: false }, G2: { name: 'Scharnier Flügel B', hole: false, color: '#f2a541' } } };
    },
  },
];
