// Deckel zu einem ausgehöhlten Quader oder Zylinder.
// Alle Maße im lokalen System des Behälters: Mitte im Ursprung, Oberkante bei z = H/2.
// Der Deckel wird im eigenen System gebaut: Platte unten bei z = 0 … t, so wie er gedruckt wird.

import { coarsePitch } from './geometry.js';

export const LID_KINDS = [
  { key: 'push', title: 'Stöpseldeckel', text: 'Platte mit Rand, der innen in die Öffnung gesteckt wird.', shapes: ['box', 'cylinder'] },
  { key: 'over', title: 'Stülpdeckel', text: 'Deckel mit Schürze, die außen über den Rand greift.', shapes: ['box', 'cylinder'] },
  { key: 'flat', title: 'Eingelegt', text: 'Flache Platte, die bündig in einem Falz am Rand liegt.', shapes: ['box', 'cylinder'] },
  { key: 'screwon', title: 'Schraubdeckel', text: 'Außengewinde am Hals des Behälters, Deckel mit Innengewinde.', shapes: ['cylinder'] },
  { key: 'screwin', title: 'Einschraubdeckel', text: 'Innengewinde in der Öffnung, Deckel mit Gewindezapfen.', shapes: ['cylinder'] },
  { key: 'bayonet', title: 'Bajonett', text: 'Drei Stifte am Behälter, Deckel mit L-Nuten. Aufsetzen und drehen.', shapes: ['cylinder'] },
  { key: 'slide', title: 'Schiebedeckel', text: 'Platte läuft in Nuten der Seitenwände und wird von vorn eingeschoben.', shapes: ['box'] },
];

const box = (o) => ({ type: 'box', rot: [0, 0, 0], ...o });
const cyl = (o) => ({ type: 'cylinder', rot: [0, 0, 0], segments: 96, ...o });
// z-Lage: Unterkante zb, Höhe h
const zc = (zb, h) => zb + h / 2;

// senkrechte Kanten eines Quaders mit Radius r (für Deckelplatten, die der Form folgen sollen)
function vEdges(r) {
  if (!(r > 0.05)) return undefined;
  const e = {}; for (const k of ['z++', 'z+-', 'z-+', 'z--']) e[k] = { t: 'round', r }; return e;
}
function bodyVRadius(o) {
  if (o.type !== 'box') return 0;
  let r = (o.round || 0) > 0.01 && o.edgeType !== 'chamfer' ? o.round : 0;
  for (const k of ['z++', 'z+-', 'z-+', 'z--']) { const v = o.edges?.[k]; if (v && v.t !== 'sharp' && v.r > r) r = v.r; }
  return r;
}

export function defaultLidParams(o) {
  const W = Math.min(o.size[0], o.size[1]);
  return { t: 2, L: Math.max(4, Math.min(12, Math.round(o.size[2] * 0.2))), gap: 0.2, pitch: Math.min(2.5, Math.max(1, Math.round(W / 30 * 2) / 2)) };
}

export function buildLid(o, kind, p) {
  const K = LID_KINDS.find((k) => k.key === kind);
  if (!K) throw new Error(`Unbekannte Deckelart: ${kind}`);
  if (!K.shapes.includes(o.type)) throw new Error(`${K.title} geht nur bei ${K.shapes.includes('box') ? 'Quadern' : 'Zylindern'}`);
  const sh = o.shell;
  if (!sh || sh.open !== 'top') throw new Error('Der Behälter muss oben offen ausgehöhlt sein');
  const [W, D, H] = o.size; const w = sh.wall;
  const Wi = W - 2 * w, Di = D - 2 * w, zt = H / 2;
  const t = Math.max(0.6, p.t), g = Math.max(0, p.gap);
  const L = Math.max(1, Math.min(p.L, H - w - 0.5));
  const lw = Math.max(1.2, Math.min(w, 2.4));               // Wandstärke von Rand/Schürze am Deckel
  const rv = bodyVRadius(o);
  const isBox = o.type === 'box';
  const body = [], lid = []; let note = null, shorten = 0;
  const plate = (sx, sy, h, r, extra = {}) => (isBox
    ? box({ size: [sx, sy, h], edges: vEdges(r), ...extra })
    : cyl({ size: [sx, sx, h], ...extra }));

  if (kind === 'push') {
    const ow = Wi - 2 * g, od = Di - 2 * g;
    lid.push({ ...plate(W, D, t, rv), name: 'Deckelplatte', pos: [0, 0, zc(0, t)] });
    lid.push({ ...plate(ow, od, L, rv - w - g), name: 'Steckrand', pos: [0, 0, zc(t - 0.01, L + 0.01)] });
    lid.push({ ...plate(ow - 2 * lw, od - 2 * lw, L + 1, rv - w - g - lw), name: 'Innenraum Rand', hole: true, noFit: true, pos: [0, 0, zc(t, L + 1)] });
  } else if (kind === 'over') {
    const iw = W + 2 * g, id = D + 2 * g;
    lid.push({ ...plate(iw + 2 * lw, id + 2 * lw, t + L, rv + g + lw), name: 'Stülpdeckel', pos: [0, 0, zc(0, t + L)] });
    lid.push({ ...plate(iw, id, L + 1, rv + g), name: 'Innenraum', hole: true, noFit: true, pos: [0, 0, zc(t, L + 1)] });
  } else if (kind === 'flat') {
    const fw = Wi + w, fd = Di + w;                          // Falz: halbe Wandstärke
    const ft = Math.min(t, H - w - 1);
    body.push({ ...plate(fw, fd, ft + 1, rv - w / 2), name: 'Falz', hole: true, noFit: true, pos: [0, 0, zc(zt - ft, ft + 1)] });
    lid.push({ ...plate(fw - 2 * g, fd - 2 * g, ft, rv - w / 2 - g), name: 'Deckel', pos: [0, 0, zc(0, ft)] });
    note = `Der Falz ist ${fmt(ft)} mm tief und eine halbe Wandstärke breit. Bei dünnen Wänden hält der Deckel nur locker.`;
  } else if (kind === 'screwon') {
    const P = p.pitch || coarsePitch(W), depth = 0.5413 * P;
    const Dt = W - 1.2, core = Dt - 2 * depth;
    const minW = (Dt - Wi) / 2 - depth;
    if (core < Wi + 2.4) throw Object.assign(new Error(`Die Wand ist zu dünn für ein Außengewinde mit Steigung ${fmt(P)}. Wandstärke mindestens ${fmt(Math.ceil((depth + 1.8) * 10) / 10)} mm oder kleinere Steigung.`), { needWall: Math.ceil((depth + 1.8) * 10) / 10 });
    // Behälter wird um die Halshöhe kürzer, oben sitzt ein Gewindering mit der Öffnung als Bohrung
    shorten = L;
    body.push({ type: 'thread', name: 'Außengewinde', size: [Dt, Dt, L], bore: Wi, pitch: P, rot: [0, 0, 0], pos: [0, 0, zc(zt - L, L)], edgeTop: { t: 'chamfer', r: depth }, edgeBottom: null });
    const Do = Dt + 2 * g + 2 * lw + 2 * depth * 0.2;
    lid.push(cyl({ name: 'Schraubdeckel', size: [Do, Do, t + L - 0.4], pos: [0, 0, zc(0, t + L - 0.4)] }));
    lid.push({ type: 'thread', name: 'Innengewinde', hole: true, noFit: true, size: [Dt + 2 * g, Dt + 2 * g, L + 1], pitch: P, rot: [0, 0, 0], pos: [0, 0, zc(t, L + 1)] });
    note = `Gewinde M${fmt(Dt)}×${fmt(P)} mit ${fmt(g)} mm Spiel. Wandstärke am Gewindegrund: ${fmt(minW)} mm.`;
  } else if (kind === 'screwin') {
    const P = p.pitch || coarsePitch(Wi), depth = 0.5413 * P;
    const Dm = Wi + 1.0825 * P;
    if ((W - Dm) / 2 < 1) throw Object.assign(new Error(`Die Wand ist zu dünn für ein Innengewinde mit Steigung ${fmt(P)}. Wandstärke mindestens ${fmt(Math.ceil((0.55 * P + 1) * 10) / 10)} mm.`), { needWall: Math.ceil((0.55 * P + 1) * 10) / 10 });
    body.push({ type: 'thread', name: 'Innengewinde', hole: true, noFit: true, size: [Dm, Dm, L + 1], pitch: P, rot: [0, 0, 0], pos: [0, 0, zc(zt - L, L + 1)] });
    lid.push(cyl({ name: 'Deckelplatte', size: [W, W, t], pos: [0, 0, zc(0, t)] }));
    const Dp = Dm - 2 * g;
    lid.push({ type: 'thread', name: 'Gewindezapfen', size: [Dp, Dp, L - 0.4], pitch: P, rot: [0, 0, 0], pos: [0, 0, zc(t - 0.01, L - 0.4)], edgeBottom: null });
    const inner = Dp - 2 * depth - 2 * lw;
    if (inner > 2) lid.push(cyl({ name: 'Zapfen hohl', hole: true, noFit: true, size: [inner, inner, L + 1], pos: [0, 0, zc(t, L + 1)] }));
    note = `Gewinde M${fmt(Dm)}×${fmt(P)}, Zapfen mit ${fmt(g)} mm Spiel.`;
  } else if (kind === 'bayonet') {
    const pd = Math.max(2, Math.min(4, L * 0.35)), pl = Math.max(1.2, Math.min(2.2, lw + 0.4));
    const a = Math.max(pd / 2 + 1, L / 2);
    const R = W / 2;
    for (const th of [0, 120, 240]) {
      const rc = R + pl / 2 - 0.2, rad = (th * Math.PI) / 180;
      body.push(cyl({ name: `Stift ${th / 120 + 1}`, size: [pd, pd, pl + 0.2], segments: 32, rot: [90, th + 90, 0], pos: [rc * Math.cos(rad), rc * Math.sin(rad), zt - a] }));
    }
    const Iw = W + 2 * g, Do = Iw + 2 * (pl + lw * 0.8);
    lid.push(cyl({ name: 'Bajonettdeckel', size: [Do, Do, t + L], pos: [0, 0, zc(0, t + L)] }));
    lid.push(cyl({ name: 'Innenraum', hole: true, noFit: true, size: [Iw, Iw, L + 1], pos: [0, 0, zc(t, L + 1)] }));
    // L-förmige Fenster durch die Schürze
    const ring = (Do - Iw) / 2, nd = ring + 1;
    const sw = pd + 2 * g, zp = t + a;
    for (const th of [0, 120, 240]) {
      const rc = (Iw + Do) / 4;
      const slot = (ang, zb, h, name) => {
        const rad = (ang * Math.PI) / 180;
        lid.push(box({ name, hole: true, noFit: true, size: [nd, sw, h], rot: [0, 0, ang], pos: [rc * Math.cos(rad), rc * Math.sin(rad), zc(zb, h)] }));
      };
      slot(th, zp - sw / 2, t + L + 1 - (zp - sw / 2), `Einführnut ${th / 120 + 1}`);
      const steps = 8, span = 35;
      for (let j = 1; j <= steps; j++) slot(th + (span * j) / steps, zp - sw / 2, sw, `Drehnut ${th / 120 + 1}.${j}`);
    }
    note = 'Deckel aufsetzen, sodass die Stifte in die senkrechten Nuten gleiten, dann etwa 35° drehen.';
  } else if (kind === 'slide') {
    const gd = Math.max(0.6, w / 2), gh = t + 2 * g, ztop = zt - 1;
    if (H - w < gh + 2) throw new Error('Der Behälter ist für einen Schiebedeckel zu flach');
    // eine Ausfräsung für beide Seitennuten und die hintere Nut
    const gy0 = -D / 2 - 1, gy1 = Di / 2 + gd;
    body.push(box({ name: 'Nut', hole: true, noFit: true, size: [Wi + 2 * gd, gy1 - gy0, gh], pos: [0, (gy0 + gy1) / 2, ztop - gh / 2] }));
    body.push(box({ name: 'Einschub', hole: true, noFit: true, size: [Wi + 2 * gd, w + 2, zt + 1 - (ztop - gh)], pos: [0, -D / 2 + w / 2, zc(ztop - gh, zt + 1 - (ztop - gh))] }));
    const lw2 = Wi + 2 * gd - 2 * g, ll = gy1 - g - (-D / 2);
    lid.push(box({ name: 'Schiebedeckel', size: [lw2, ll, t], pos: [0, 0, zc(0, t)] }));
    lid.push(box({ name: 'Griffmulde', hole: true, noFit: true, size: [Math.min(20, lw2 * 0.5), 3, t], pos: [0, -ll / 2 + 4, zc(t * 0.5, t)], edges: { 'x++': { t: 'round', r: 1.4 }, 'x-+': { t: 'round', r: 1.4 } } }));
    note = 'Der Deckel wird von vorn in die Nuten geschoben. Die vordere Wand ist dafür oben ausgespart.';
  }
  return { body, lid, note, title: K.title, shorten };
}

function fmt(v) { return String(Math.round(v * 100) / 100).replace('.', ','); }
