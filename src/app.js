import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ISO_COARSE, coarsePitch, threadLabel, SHELL_TYPES, meshState, meshCylinders } from './geometry.js';
import { initGeometry, shapeArrays, computeResult, groupArrays, sectionData, shape2dAspect, objectMatrix, textAspect, FONTS, ROUND_TYPES, EDGE_UV, EDGE_KEYS, CORNER_KEYS, edgeSpecs, cornerSpecs, cylEdgeSpecs } from './geometry.js';
import { buildDrawing, toSVG, toDXF, scaleLabel, fmt } from './drawing.js';
import { platform, pdfHtml, isIOS } from './platform.js';
import { createViewCube } from './viewcube.js';
import { applyIcons, icon } from './uiicons.js';
import { projects } from './projects.js';
import { createCad, pack, unpack, b64 as B64 } from './cad.js';
import { DRILL_PRESETS, drillObjects } from './drill.js';
import { TEMPLATES } from './templates.js';
import { initFeatures } from './features.js';
import { initTips } from './tips.js';
import { parseAny, fileKind, b64FromBytes } from './meshimport.js';
import { buildLid, LID_KINDS, defaultLidParams } from './lids.js';
import { sketchOutline, sketchProfile, sketchPath, bounds as skBounds, selfIntersects } from './sketch.js';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const V3 = THREE.Vector3, M4 = THREE.Matrix4;

// ================================================================ Daten
const ICONS = {
  thread: '<path d="M8 3h8v3H8z"/><path d="M8 8l8 2M8 11l8 2M8 14l8 2M8 17l8 2M8 6v15M16 6v15"/>',
  box: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9"/>',
  rbox: '<path d="M7 5h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V8a3 3 0 013-3z"/><path d="M8 9h8"/>',
  cylinder: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6"/>',
  sphere: '<circle cx="12" cy="12" r="8"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  cone: '<path d="M12 3L5 18M12 3l7 15"/><ellipse cx="12" cy="18" rx="7" ry="2.5"/>',
  wedge: '<path d="M4 19H16L4 8Z M4 8L8 5L20 16L16 19"/>',
  pyramid: '<path d="M12 4L4 17L13 20L20 16Z M12 4L13 20"/>',
  tube: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><ellipse cx="12" cy="6" rx="3.6" ry="1.3"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6"/>',
  text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
};
const SHAPES = {
  box: { label: 'Quader', size: [20, 20, 20] },
  rbox: { label: 'Abgerundet', type: 'box', size: [30, 20, 10], extra: { round: 3, edgeMode: 'vertical', edgeType: 'round' } },
  cylinder: { label: 'Zylinder', size: [20, 20, 20] },
  sphere: { label: 'Kugel', size: [20, 20, 20], segments: 48 },
  cone: { label: 'Kegel', size: [20, 20, 20] },
  wedge: { label: 'Keil', size: [20, 20, 20] },
  pyramid: { label: 'Pyramide', size: [20, 20, 20] },
  tube: { label: 'Rohr', size: [20, 20, 20], extra: { wall: 2 } },
  text: { label: 'Text', size: [40, 10, 3], extra: { text: 'Text', font: 'helvetiker' } },
  thread: { label: 'Gewinde', size: [8, 8, 20], extra: { pitch: 1.25 } },
};
const HOLES = [
  { key: 'hcyl', type: 'cylinder', label: 'Rund', size: [6, 6, 30] },
  { key: 'hbox', type: 'box', label: 'Eckig', size: [10, 10, 30] },
  { key: 'htext', type: 'text', label: 'Gravur', size: [40, 10, 1], extra: { text: 'Text', font: 'helvetiker' } },
  { key: 'hthread', type: 'thread', label: 'Gewinde', size: [8, 8, 20], extra: { pitch: 1.25 } },
];
const COLORS = ['#e4572e', '#2e86ab', '#f2a541', '#3bb273', '#7768ae', '#d1495b', '#00a6a6', '#5c6b7a'];
const BEDS = {
  a1mini: { label: 'Bambu Lab A1 mini', w: 180, d: 180, h: 180 },
  a1: { label: 'Bambu Lab A1', w: 256, d: 256, h: 256 },
  p1s: { label: 'Bambu Lab P1S / X1C', w: 256, d: 256, h: 256 },
  mk4: { label: 'Prusa MK4', w: 250, d: 210, h: 220 },
  ender3: { label: 'Creality Ender-3', w: 220, d: 220, h: 250 },
  free: { label: 'Kein Drucker (200 mm Raster)', w: 200, d: 200, h: 0 },
};
const SHEET_KEYS = ['author', 'company', 'material', 'tolerance'];
const EYE = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF = '<svg viewBox="0 0 24 24"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><path d="M4 4l16 16"/></svg>';

function readLS(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }
function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* voll */ } }

function defaultSheet() {
  return {
    title: 'Bauteil', number: '', material: '', author: '', company: '', tolerance: 'ISO 2768-m',
    scale: 'auto', showDims: true, showHidden: true, showCenter: true, showIso: true, ...readLS('formwerk.sheetDefaults', {}),
  };
}
function defaultPrint() { return { bed: 'a1mini', fit: 0.2, ...readLS('formwerk.printDefaults', {}) }; }
function newDoc() { return { version: 3, nextId: 1, snap: 1, objects: [], groups: {}, vars: {}, versions: [], sheet: defaultSheet(), print: defaultPrint() }; }

let doc = newDoc();
let selIds = new Set();
let currentPath = null;
let savedState = JSON.stringify(doc);
let layout = 'split';
let showResult = false, showOverhang = false, overhangArea = 0;
let tool = 'select';
let clipboard = null;

const r3 = (v) => { const r = Math.round(v * 1000) / 1000; return Object.is(r, -0) ? 0 : r; };
const r2 = (v) => { const r = Math.round(v * 100) / 100; return Object.is(r, -0) ? 0 : r; };
const objById = (id) => doc.objects.find((o) => o.id === id);

// ================================================================ Hilfen
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}
const VAR_RE = /[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*/g;
function parseNum(str, depth = 0) {
  let s = String(str).trim().replace(/,/g, '.');
  if (!s || depth > 8) return NaN;
  if (/[A-Za-zÄÖÜäöüß_]/.test(s)) {
    let bad = false;
    s = s.replace(VAR_RE, (name) => {
      const ex = doc.vars?.[name];
      if (ex === undefined) { bad = true; return '0'; }
      const v = parseNum(ex, depth + 1);
      if (!Number.isFinite(v)) bad = true;
      return `(${v})`;
    });
    if (bad) return NaN;
  }
  if (!/^[\d\s+\-*/().e]+$/.test(s)) return NaN;
  try { const v = Function(`"use strict";return (${s})`)(); return Number.isFinite(v) ? v : NaN; } catch (e) { return NaN; }
}
const hasVar = (raw) => /[A-Za-zÄÖÜäöüß_]/.test(String(raw));
const snapV = (v, s = doc.snap) => Math.round(v / s) * s;

// ================================================================ Verlauf
let history = [], hIndex = -1;
function commit() {
  const s = JSON.stringify(doc);
  if (history[hIndex] === s) return;
  history = history.slice(0, hIndex + 1);
  history.push(s);
  if (history.length > 150) history.shift();
  hIndex = history.length - 1;
  try { localStorage.setItem('formwerk.autosave', s); } catch (e) { /* voll */ }
  updateTitle();
}
function restore(s) {
  doc = JSON.parse(s);
  selIds = new Set([...selIds].filter((id) => objById(id)));
  rebuildBed();
  afterDocChange(true);
}
function undo() {
  if (tool === 'faces') setTool('select'); if (hIndex > 0) { hIndex--; restore(history[hIndex]); } }
function redo() {
  if (tool === 'faces') setTool('select'); if (hIndex < history.length - 1) { hIndex++; restore(history[hIndex]); } }
const isDirty = () => JSON.stringify(doc) !== savedState;
function updateTitle() {
  const name = currentPath ? currentPath.split(/[\\/]/).pop() : (doc.sheet.title || 'Unbenannt');
  $('#docName').textContent = name + (isDirty() ? ' •' : '');
  platform.setTitle(`Forma – ${name}${isDirty() ? ' •' : ''}`);
}

// ================================================================ Auswahl
function selected() { return doc.objects.filter((o) => selIds.has(o.id)); }
// Ein Teil einer Gruppe lässt sich einzeln bearbeiten (Klick in der Liste oder Doppelklick im 3D-Fenster)
let memberFocus = null;
function single() {
  if (selIds.size !== 1) return null;
  const o = objById([...selIds][0]);
  return o && (!o.groupId || !doc.groups[o.groupId] || memberFocus === o.id) ? o : null;
}
function focusMember(id) {
  const o = objById(id); if (!o) return;
  memberFocus = id; selIds = new Set([id]);
  if (edgeSel && edgeSel.id !== id) edgeSel = null;
  syncScene(); renderInspector(); renderList(); renderEdgePanel();
}
function selGroup() {
  const objs = selected(); if (!objs.length) return null;
  const gid = objs[0].groupId;
  if (!gid || !doc.groups[gid] || objs.some((o) => o.groupId !== gid)) return null;
  return doc.objects.filter((o) => o.groupId === gid).length === objs.length ? gid : null;
}
function expandIds(ids) {
  const out = new Set();
  for (const id of ids) {
    const o = objById(id); if (!o) continue;
    if (o.groupId && doc.groups[o.groupId]) doc.objects.filter((m) => m.groupId === o.groupId).forEach((m) => out.add(m.id));
    else out.add(id);
  }
  return out;
}
function setSelectionIds(ids) { selIds = expandIds(ids.map(Number)); }
function setSelection(ids, additive = false, toggle = false) {
  memberFocus = null;
  const exp = expandIds(ids);
  if (toggle) {
    const allIn = [...exp].every((id) => selIds.has(id));
    exp.forEach((id) => (allIn ? selIds.delete(id) : selIds.add(id)));
  } else if (additive) exp.forEach((id) => selIds.add(id));
  else selIds = exp;
  if (edgeSel && !(selIds.size === 1 && selIds.has(edgeSel.id))) edgeSel = null;
  syncScene(); renderInspector(); renderList(); renderEdgePanel();
  if (!selIds.size) document.body.classList.remove('insp-open');
  document.body.classList.toggle('has-sel', selIds.size > 0);
}
// Einheiten der Auswahl: Gruppen zählen als ein Teil
function selItems() {
  const items = new Map();
  for (const o of selected()) {
    const k = o.groupId && doc.groups[o.groupId] ? 'g:' + o.groupId : 'o:' + o.id;
    if (!items.has(k)) items.set(k, []);
    items.get(k).push(o);
  }
  return [...items.values()];
}

// ================================================================ 3D-Szene
const canvas = $('#c3d');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.autoClear = false;
renderer.localClippingEnabled = true;
let layerZ = null;
const scene = new THREE.Scene();
const overlay = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 6000);
camera.position.set(140, -190, 150);
const controls = new OrbitControls(camera, canvas);
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
controls.screenSpacePanning = true;
controls.zoomToCursor = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x8d96a3, 1.6));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(80, -120, 200); scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(-120, 100, 60); scene.add(fill);

const bedGroup = new THREE.Group(); scene.add(bedGroup);
const partsGroup = new THREE.Group(); scene.add(partsGroup);
const groupViewsGroup = new THREE.Group(); scene.add(groupViewsGroup);
const resultGroup = new THREE.Group(); scene.add(resultGroup);
const groundPlane = new THREE.Plane(new V3(0, 0, 1), 0);
let bedOutline = null;

function rebuildBed() {
  bedGroup.clear();
  const B = BEDS[doc.print.bed] || BEDS.a1mini;
  const W = B.w, D = B.d;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
  plane.renderOrder = -2; bedGroup.add(plane);
  const minor = [], major = [];
  for (let x = Math.ceil(-W / 2); x <= W / 2; x++) (x % 10 === 0 ? major : minor).push(x, -D / 2, 0, x, D / 2, 0);
  for (let y = Math.ceil(-D / 2); y <= D / 2; y++) (y % 10 === 0 ? major : minor).push(-W / 2, y, 0, W / 2, y, 0);
  const mk = (arr, color, opacity) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    l.renderOrder = -1; return l;
  };
  bedGroup.add(mk(minor, 0x8fa0b5, 0.16), mk(major, 0x6c7f96, 0.42));
  const ax = (to, color) => new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(0, 0, 0.02), to]), new THREE.LineBasicMaterial({ color }));
  bedGroup.add(ax(new V3(W / 2, 0, 0.02), 0xd6453d), ax(new V3(0, D / 2, 0.02), 0x2f9e44));
  if (B.h > 0) {
    const g = new THREE.BufferGeometry().setFromPoints([new V3(-W / 2, -D / 2, 0.05), new V3(W / 2, -D / 2, 0.05), new V3(W / 2, D / 2, 0.05), new V3(-W / 2, D / 2, 0.05), new V3(-W / 2, -D / 2, 0.05)]);
    bedOutline = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0x3b4654 }));
    bedGroup.add(bedOutline);
    const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, D, B.h)), new THREE.LineBasicMaterial({ color: 0x6c7f96, transparent: true, opacity: 0.18 }));
    box.position.z = B.h / 2; bedGroup.add(box);
  } else bedOutline = null;
  requestRender();
}

// ---------- Geometrie-Cache ----------
const geoCache = new Map();
// Inhalte großer Formdaten (Umriss, Profil, Relief) als kurze Prüfsumme in den Schlüssel
const hashMemo = new WeakMap();
function hashOf(v) {
  if (!v || typeof v !== 'object') return '';
  if (v.hash) return v.hash;
  let h = hashMemo.get(v);
  if (h) return h;
  const str = JSON.stringify(v);
  let a = 2166136261, b = 0;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (b * 31 + c) | 0; }
  h = (a >>> 0).toString(36) + (b >>> 0).toString(36) + str.length;
  hashMemo.set(v, h);
  return h;
}
function geoKey(o) {
  return [o.type, ...o.size.map(r3), o.segments || 0, o.wall ?? 0, o.round || 0, o.edgeType || '', o.edgeMode || '', o.text ?? '', o.font || '', JSON.stringify(o.edges || ''), JSON.stringify(o.corners || ''), JSON.stringify(o.edgeTop ?? ''), JSON.stringify(o.edgeBottom ?? ''), o.pitch || 0, o.leftHand ? 1 : 0, JSON.stringify(o.shell || ''), o.bore || 0, JSON.stringify(o.ribs || ''), JSON.stringify(o.waves || ''), JSON.stringify(o.sideRibs || ''), hashOf(o.shape), hashOf(o.profile), hashOf(o.profilePath), hashOf(o.mesh), hashOf(o.relief), o.minT || 0].join('|');
}
function geometryFor(o) {
  const key = geoKey(o);
  let g = geoCache.get(key);
  if (!g) {
    const { positions, indices } = shapeArrays(o);
    const base = new THREE.BufferGeometry();
    base.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    base.setIndex(new THREE.BufferAttribute(indices, 1));
    g = { mesh: toCreasedNormals(base, THREE.MathUtils.degToRad(30)), edges: new THREE.EdgesGeometry(base, o.type === 'thread' ? 70 : 30), positions };
    geoCache.set(key, g);
    if (geoCache.size > 300) geoCache.delete(geoCache.keys().next().value);
  }
  return g;
}
// genaue Weltbox eines Objekts (optional mit eigener Matrix)
function boxOf(o, mat) {
  const m = mat || objectMatrix(o);
  const p = geometryFor(o).positions;
  const b = new THREE.Box3(); const v = new V3();
  for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); b.expandByPoint(v); }
  return b;
}
function boxOfMany(objs) {
  const b = new THREE.Box3();
  const doneG = new Set();
  for (const o of objs) {
    const gid = o.groupId && doc.groups[o.groupId] ? o.groupId : null;
    if (gid) {
      if (doneG.has(gid)) continue;
      const members = doc.objects.filter((m) => m.groupId === gid);
      if (members.every((m) => objs.includes(m))) {
        doneG.add(gid);
        const v = gviews.get(gid);
        const g = v?.mesh.geometry;
        if (g && g.attributes.position && g.attributes.position.count) {
          g.computeBoundingBox(); b.union(g.boundingBox.clone().applyMatrix4(v.group.matrixAutoUpdate ? v.group.matrixWorld : v.group.matrix));
          continue;
        }
      }
    }
    b.union(boxOf(o));
  }
  return b;
}

// ---------- Materialien ----------
const holeMat = new THREE.MeshStandardMaterial({ color: 0x8a94a3, transparent: true, opacity: 0.35, depthWrite: false, roughness: 0.8 });
const holeMatSel = new THREE.MeshStandardMaterial({ color: 0x5f8fe0, transparent: true, opacity: 0.45, depthWrite: false, roughness: 0.8 });
const edgeMat = new THREE.LineBasicMaterial({ color: 0x1b2129, transparent: true, opacity: 0.35 });
const edgeMatSel = new THREE.LineBasicMaterial({ color: 0x1f6feb });
const matCache = new Map();
function solidMat(color, selectedFlag) {
  const k = color + (selectedFlag ? 's' : '');
  if (!matCache.has(k)) {
    matCache.set(k, new THREE.MeshStandardMaterial({
      color, roughness: 0.55, metalness: 0.05,
      emissive: selectedFlag ? 0x1f6feb : 0x000000, emissiveIntensity: selectedFlag ? 0.2 : 0,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    }));
  }
  return matCache.get(k);
}

// ---------- Ansichten der Objekte und Gruppen ----------
const views = new Map();      // Objekt-ID -> { group, mesh, edges, key }
const gviews = new Map();     // Gruppen-ID -> { group, mesh, edges, key }
function syncScene() {
  try { updateLayerUi(); } catch (e) { /* vor dem Start */ }
  const ids = new Set(doc.objects.map((o) => o.id));
  for (const [id, v] of views) if (!ids.has(id)) { partsGroup.remove(v.group); views.delete(id); }
  for (const o of doc.objects) {
    let v = views.get(o.id);
    if (!v) {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(); mesh.userData.id = o.id;
      const edges = new THREE.LineSegments();
      group.add(mesh, edges); partsGroup.add(group);
      v = { group, mesh, edges, key: null }; views.set(o.id, v);
    }
    const key = geoKey(o);
    if (v.key !== key) { const g = geometryFor(o); v.mesh.geometry = g.mesh; v.edges.geometry = g.edges; v.key = key; }
    const isSel = selIds.has(o.id);
    v.mesh.material = o.hole ? (isSel ? holeMatSel : holeMat) : solidMat(o.color || '#8a94a3', isSel);
    v.mesh.renderOrder = o.hole ? 1 : 0;
    v.edges.material = isSel ? edgeMatSel : edgeMat;
    v.group.matrixAutoUpdate = true;
    v.group.position.set(...o.pos);
    v.group.rotation.set(...o.rot.map(THREE.MathUtils.degToRad), 'XYZ');
    v.group.scale.set(o.mirror?.[0] ? -1 : 1, o.mirror?.[1] ? -1 : 1, o.mirror?.[2] ? -1 : 1);
    v.group.scale.set(1, 1, 1);
    v.group.visible = !o.hidden && !(o.groupId && doc.groups[o.groupId]);
  }
  // Gruppen als zusammengerechneter Körper
  const gids = new Set(Object.keys(doc.groups).filter((g) => doc.objects.some((o) => o.groupId === g)));
  for (const [gid, v] of gviews) if (!gids.has(gid)) { groupViewsGroup.remove(v.group); gviews.delete(gid); }
  for (const gid of gids) {
    const G = doc.groups[gid];
    const members = doc.objects.filter((o) => o.groupId === gid);
    let v = gviews.get(gid);
    if (!v) {
      const group = new THREE.Group();
      const mesh = new THREE.Mesh(); mesh.userData.gid = gid;
      const edges = new THREE.LineSegments();
      group.add(mesh, edges); groupViewsGroup.add(group);
      v = { group, mesh, edges, key: null }; gviews.set(gid, v);
    }
    const key = JSON.stringify(members.map((o) => [geoKey(o), o.pos, o.rot, o.hole, o.hidden]));
    if (v.key !== key) {
      const arr = groupArrays(members);
      if (arr) {
        const base = new THREE.BufferGeometry();
        base.setAttribute('position', new THREE.BufferAttribute(arr.positions, 3));
        base.setIndex(new THREE.BufferAttribute(arr.indices, 1));
        v.mesh.geometry = toCreasedNormals(base, THREE.MathUtils.degToRad(30));
        v.edges.geometry = new THREE.EdgesGeometry(base, edgeAngle(members));
      } else { v.mesh.geometry = new THREE.BufferGeometry(); v.edges.geometry = new THREE.BufferGeometry(); }
      v.key = key;
    }
    const isSel = members.some((o) => selIds.has(o.id));
    v.mesh.material = G.hole ? (isSel ? holeMatSel : holeMat) : solidMat(G.color || members.find((o) => !o.hole)?.color || '#8a94a3', isSel);
    v.mesh.renderOrder = G.hole ? 1 : 0;
    v.edges.material = isSel ? edgeMatSel : edgeMat;
    v.group.matrixAutoUpdate = false; v.group.matrix.identity(); v.group.matrixWorldNeedsUpdate = true;
    v.group.visible = members.some((o) => !o.hidden);
  }
  partsGroup.visible = groupViewsGroup.visible = !showResult;
  resultGroup.visible = showResult;
  requestRender();
}
function pickTargets({ excludeSelected = false, solidsOnly = false } = {}) {
  const out = [];
  for (const o of doc.objects) {
    if (o.hidden || (o.groupId && doc.groups[o.groupId])) continue;
    if (excludeSelected && selIds.has(o.id)) continue;
    if (solidsOnly && o.hole) continue;
    out.push(views.get(o.id).mesh);
  }
  for (const [gid, v] of gviews) {
    if (!v.group.visible) continue;
    if (excludeSelected && doc.objects.some((o) => o.groupId === gid && selIds.has(o.id))) continue;
    if (solidsOnly && doc.groups[gid].hole) continue;
    out.push(v.mesh);
  }
  return out;
}

// ================================================================ Ergebnis & Zeichnung
let result = null, resultMesh = null, drawing = null, drawingStale = true, recomputeTimer = null;
let lastComputeMs = 0;
function scheduleRecompute(delay = 40) {
  clearTimeout(recomputeTimer);
  // Bei aufwendigen Modellen zuerst „rechnet …“ zeigen, damit man sieht, dass etwas passiert
  if (lastComputeMs > 350) { $('#busyPill').hidden = false; recomputeTimer = setTimeout(() => requestAnimationFrame(() => setTimeout(recompute, 0)), delay); }
  else recomputeTimer = setTimeout(recompute, delay);
}
function recompute() {
  const t0 = performance.now();
  try { result = computeResult(doc.objects, doc.groups, { fit: doc.print.fit }); }
  catch (e) { console.error(e); result = null; toast('Boolesche Operation fehlgeschlagen'); }
  buildResultMesh();
  updateStatus();
  if (layout === 'check') renderCheck();
  drawingStale = true;
  if (layout !== '3d') renderDrawing();
  requestRender();
  lastComputeMs = performance.now() - t0;
  $('#busyPill').hidden = true;
}
function buildResultMesh() {
  resultGroup.clear(); resultMesh = null;
  if (!result) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(result.positions, 3));
  g.setIndex(new THREE.BufferAttribute(result.indices, 1));
  let geo = toCreasedNormals(g, THREE.MathUtils.degToRad(30));
  const mat = new THREE.MeshStandardMaterial({ color: 0xb4bfcd, roughness: 0.45, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  if (showOverhang) {
    // Flächen, die steiler als 45° nach unten zeigen und nicht auf dem Druckbett liegen
    const pos = geo.attributes.position; const n = pos.count;
    const col = new Float32Array(n * 3);
    let minZ = Infinity; for (let i = 0; i < n; i++) minZ = Math.min(minZ, pos.getZ(i));
    let area = 0;
    const a = new V3(), b = new V3(), c = new V3(), nn = new V3();
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
      nn.subVectors(b, a).cross(new V3().subVectors(c, a)).normalize();
      const onBed = Math.max(a.z, b.z, c.z) < minZ + 0.05;
      const over = nn.z < -Math.SQRT1_2 && !onBed;
      if (over) area += new V3().subVectors(b, a).cross(new V3().subVectors(c, a)).length() / 2;
      const rgb = over ? [0.95, 0.18, 0.22] : [0.71, 0.75, 0.8];
      for (let k = 0; k < 3; k++) col.set(rgb, (i + k) * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    mat.vertexColors = true; mat.color.set(0xffffff);
    overhangArea = area;
  }
  if (layerZ != null) { mat.clippingPlanes = [new THREE.Plane(new V3(0, 0, -1), layerZ)]; mat.clipShadows = true; mat.side = THREE.DoubleSide; }
  resultMesh = new THREE.Mesh(geo, mat);
  let em = edgeMat;
  if (layerZ != null) { em = edgeMat.clone(); em.clippingPlanes = mat.clippingPlanes; }
  resultGroup.add(resultMesh, new THREE.LineSegments(new THREE.EdgesGeometry(g, edgeAngle(doc.objects)), em));
}
function renderDrawing() {
  const t0 = performance.now();
  try { drawing = buildDrawing(drawingMesh(), doc.objects, doc.sheet, drawingExtras()); }
  catch (e) { console.error(e); toast('Zeichnung konnte nicht erstellt werden'); return; }
  drawingStale = false;
  $('#sheetPaper').innerHTML = toSVG(drawing.prims);
  const ms = Math.round(performance.now() - t0);
  $('#sheetInfo').textContent = drawing.info.scale ? `A4 quer · M ${scaleLabel(drawing.info.scale)} · ${ms} ms` : 'A4 quer';
  if (!sheetView.init) fitSheet();
}
// Gewinde zeichnet man nach DIN vereinfacht als Zylinder, sonst entstehen tausende Profilkanten
// Gewindeflanken stehen 60° zueinander, ohne höhere Schwelle wird das Gewinde zur schwarzen Fläche
function edgeAngle(list) { return (list || []).some((o) => o.type === 'thread') ? 70 : 30; }
function drawingObjects() {
  return doc.objects.map((o) => {
    if (o.type !== 'thread') return o;
    const d = Math.min(o.size[0], o.size[1]), P = o.pitch || coarsePitch(d);
    const dd = o.hole ? r3(d - 1.0825 * P) : d;
    return { ...o, type: 'cylinder', size: [dd, dd, o.size[2]], segments: 64, noFit: true };
  });
}
let drawMeshCache = null;
function drawingMesh() {
  if (!doc.objects.some((o) => o.type === 'thread')) return result;
  if (drawMeshCache?.src === result) return drawMeshCache.mesh;
  let mesh = null;
  try { mesh = computeResult(drawingObjects(), doc.groups, {}); } catch (e) { console.error(e); }
  drawMeshCache = { src: result, mesh };
  return mesh;
}
function ensureDrawing() { if (drawingStale || !drawing) renderDrawing(); return drawing; }
function drawingExtras() {
  const ex = {};
  if (doc.sheet.section && result) {
    const b = new THREE.Box3().setFromArray(result.positions);
    const pos = doc.sheet.sectionPos ?? (b.min.y + b.max.y) / 2;
    try { const sd = sectionData(drawingObjects(), doc.groups, {}, pos); if (sd) ex.section = { ...sd, pos }; } catch (e) { console.error(e); }
  }
  if (doc.sheet.showBom) ex.items = bomItems();
  return ex;
}
// Stückliste: Gruppen und einzelne Volumenkörper, gleiche zusammengefasst
function bomItems() {
  const items = [];
  const seenG = new Set();
  for (const o of doc.objects) {
    if (o.hidden) continue;
    let name, objs;
    if (o.groupId && doc.groups[o.groupId]) {
      if (seenG.has(o.groupId) || doc.groups[o.groupId].hole) continue;
      seenG.add(o.groupId);
      name = doc.groups[o.groupId].name; objs = doc.objects.filter((m) => m.groupId === o.groupId);
    } else { if (o.hole) continue; name = o.name; objs = [o]; }
    const b = boxOfMany(objs); const sz = b.getSize(new V3());
    const size = `${fmt(sz.x)} × ${fmt(sz.y)} × ${fmt(sz.z)}`;
    const same = items.find((it) => it.name.replace(/\s*\d+$/, '') === name.replace(/\s*\d+$/, '') && it.size === size);
    if (same) { same.qty++; continue; }
    items.push({ name, size, qty: 1, material: doc.sheet.material || '', center: b.getCenter(new V3()).toArray() });
  }
  items.forEach((it, i) => { it.pos = i + 1; });
  return items.slice(0, 14);
}

function updateStatus() {
  const n = doc.objects.length;
  let txt = `${n} ${n === 1 ? 'Objekt' : 'Objekte'}`;
  const warn = $('#printWarn');
  warn.hidden = true; warn.className = 'warn';
  if (bedOutline) bedOutline.material.color.set(0x3b4654);
  if (result) {
    const b = new THREE.Box3().setFromArray(result.positions); const s = b.getSize(new V3());
    txt += ` · ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)} mm · ${fmt(result.volume / 1000)} cm³`;
    const B = BEDS[doc.print.bed];
    const msgs = [];
    if (B && B.h > 0) {
      const out = b.min.x < -B.w / 2 - 0.01 || b.max.x > B.w / 2 + 0.01 || b.min.y < -B.d / 2 - 0.01 || b.max.y > B.d / 2 + 0.01;
      if (out) msgs.push(`Das Teil ragt über das Druckbett (${B.w} × ${B.d} mm).`);
      if (b.max.z - Math.max(0, b.min.z) > B.h + 0.01) msgs.push(`Das Teil ist höher als der Bauraum (${B.h} mm).`);
      if (msgs.length && bedOutline) bedOutline.material.color.set(0xd6453d);
    }
    if (b.min.z < -0.01) msgs.push('Ein Teil liegt unter der Druckplatte. Mit D legst du die Auswahl auf die Ebene.');
    if (msgs.length) { warn.textContent = msgs.join(' '); warn.hidden = false; }
    else if (b.min.z > 0.01) { warn.textContent = `Das Teil schwebt ${fmt(b.min.z)} mm über der Platte. Der Slicer legt es beim Import meist automatisch ab.`; warn.className = 'warn info'; warn.hidden = false; }
  }
  $('#status3d').textContent = txt;
}

// Blatt-Ansicht
const sheetView = { x: 0, y: 0, k: 1, init: false };
function applySheetView() {
  const p = $('#sheetPaper');
  p.style.width = '297px'; p.style.height = '210px';
  p.style.transform = `translate(${sheetView.x}px, ${sheetView.y}px) scale(${sheetView.k})`;
}
function fitSheet() {
  const r = $('#sheetHost').getBoundingClientRect();
  if (r.width < 10) return;
  const k = Math.min((r.width - 32) / 297, (r.height - 32) / 210);
  sheetView.k = k; sheetView.x = (r.width - 297 * k) / 2; sheetView.y = (r.height - 210 * k) / 2;
  sheetView.init = true; applySheetView();
}
{
  const host = $('#sheetHost');
  host.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = host.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    const k = Math.min(40, Math.max(0.3, sheetView.k * Math.exp(-e.deltaY * 0.0015)));
    sheetView.x = mx - (mx - sheetView.x) * (k / sheetView.k);
    sheetView.y = my - (my - sheetView.y) * (k / sheetView.k);
    sheetView.k = k; applySheetView();
  }, { passive: false });
  let pan = null;
  host.addEventListener('pointerdown', (e) => { pan = { x: e.clientX - sheetView.x, y: e.clientY - sheetView.y }; host.setPointerCapture(e.pointerId); host.classList.add('panning'); });
  host.addEventListener('pointermove', (e) => { if (!pan) return; sheetView.x = e.clientX - pan.x; sheetView.y = e.clientY - pan.y; applySheetView(); });
  host.addEventListener('pointerup', () => { pan = null; host.classList.remove('panning'); });
  host.addEventListener('dblclick', fitSheet);
  new ResizeObserver(() => { if (!sheetView.init) fitSheet(); }).observe(host);
}

// ================================================================ Griffe (wie bei Tinkercad)
const handleGroup = new THREE.Group(); overlay.add(handleGroup);
const hMat = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
const H_WHITE = hMat(0xffffff), H_DARK = hMat(0x2a323d), H_HOVER = hMat(0x1f6feb), H_PICK = new THREE.MeshBasicMaterial({ visible: false });
const handleBox = new THREE.BoxGeometry(1, 1, 1);
const handleEdges = new THREE.EdgesGeometry(handleBox);
const handles = [];
function addHandle(def) {
  let mesh;
  if (def.kind === 'size' || def.kind === 'height') {
    mesh = new THREE.Mesh(handleBox, def.corner === false ? H_DARK : H_WHITE);
    mesh.add(new THREE.LineSegments(handleEdges, new THREE.LineBasicMaterial({ color: 0x2a323d, depthTest: false })));
  } else if (def.kind === 'lift') {
    const g = new THREE.ConeGeometry(0.5, 1.2, 20); g.rotateX(Math.PI / 2);
    mesh = new THREE.Mesh(g, H_DARK);
  } else {
    mesh = new THREE.Mesh(new THREE.BufferGeometry(), H_DARK);
    def.pick = new THREE.Mesh(new THREE.BufferGeometry(), H_PICK);
    def.pick.userData.handle = def; handleGroup.add(def.pick);
  }
  mesh.renderOrder = 10;
  mesh.userData.handle = def; def.mesh = mesh; def.base = mesh.material;
  handleGroup.add(mesh); handles.push(def);
}
for (const sx of [-1, 1]) for (const sy of [-1, 1]) addHandle({ kind: 'size', s: [sx, sy, -1], corner: true });
for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) addHandle({ kind: 'size', s: [sx, sy, -1], corner: false });
addHandle({ kind: 'height', s: [0, 0, 1] });
addHandle({ kind: 'lift' });
for (const axis of [0, 1, 2]) addHandle({ kind: 'rot', axis });

function wppAt(p) { // Weltmaß pro Bildschirmpixel
  const h = canvas.clientHeight || 600;
  return (2 * camera.position.distanceTo(p) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;
}
function selectionFrame() {
  const objs = selected(); if (!objs.length) return null;
  const s = single();
  if (s) return { M: objectMatrix(s), H: new V3(s.size[0] / 2, s.size[1] / 2, s.size[2] / 2), local: true };
  const b = boxOfMany(objs);
  const c = b.getCenter(new V3()), sz = b.getSize(new V3());
  return { M: new M4().makeTranslation(c.x, c.y, c.z), H: sz.multiplyScalar(0.5), local: false };
}
function arcPoints(axis, H, R, z) {
  const pts = [];
  const mid = axis === 2 ? Math.PI * 1.25 : Math.PI * 0.75, span = Math.PI / 3;
  for (let i = 0; i <= 24; i++) {
    const t = mid - span / 2 + (span * i) / 24, c = Math.cos(t) * R, s = Math.sin(t) * R;
    pts.push(axis === 2 ? new V3(c, s, z) : axis === 0 ? new V3(0, c, s) : new V3(c, 0, s));
  }
  return pts;
}
let hoverHandle = null;
function updateHandles() {
  const show = tool === 'select' && !showResult && selIds.size > 0 && (!drag || drag.type === 'handle');
  handleGroup.visible = show;
  if (!show) return;
  const fr = drag?.frameNow || selectionFrame();
  if (!fr) { handleGroup.visible = false; return; }
  const pos = new V3(), quat = new THREE.Quaternion(), scl = new V3();
  fr.M.decompose(pos, quat, scl);
  const H = fr.H;
  const center = pos.clone();
  const k = wppAt(center);
  const small = (2 * Math.max(H.x, H.y)) / k < 70; // Teil ist auf dem Bildschirm sehr klein
  for (const h of handles) {
    let active = drag?.type === 'handle' ? drag.handle === h : true;
    if (small && !drag && ((h.kind === 'size' && h.corner === false) || (h.kind === 'rot' && h.axis !== 2))) active = false;
    h.mesh.visible = active; if (h.pick) h.pick.visible = active && !drag;
    if (!active) continue;
    h.mesh.material = hoverHandle === h || drag?.handle === h ? H_HOVER : h.base;
    if (h.kind === 'size' || h.kind === 'height') {
      const local = new V3(h.s[0] * H.x, h.s[1] * H.y, h.s[2] * H.z);
      const w = local.clone().applyMatrix4(fr.M);
      h.mesh.position.copy(w); h.mesh.quaternion.copy(quat);
      h.mesh.scale.setScalar(wppAt(w) * (h.corner === false ? 8 : 10) * (touchUI ? 1.7 : 1));
    } else if (h.kind === 'lift') {
      const top = new V3(0, 0, H.z).applyMatrix4(fr.M);
      const kk = wppAt(top);
      h.mesh.position.copy(top).add(new V3(0, 0, (touchUI ? 42 : 30) * kk));
      h.mesh.quaternion.identity();
      h.mesh.scale.setScalar(kk * 14 * (touchUI ? 1.3 : 1));
    } else {
      const ax = h.axis;
      const R = ax === 2 ? Math.hypot(H.x, H.y) + 18 * k : ax === 0 ? Math.hypot(H.y, H.z) + 18 * k : Math.hypot(H.x, H.z) + 18 * k;
      const pts = arcPoints(ax, H, R, ax === 2 ? -H.z : 0);
      const curve = new THREE.CatmullRomCurve3(pts);
      h.mesh.geometry.dispose(); h.pick.geometry.dispose();
      h.mesh.geometry = new THREE.TubeGeometry(curve, 24, 2.2 * k, 6, false);
      h.pick.geometry = new THREE.TubeGeometry(curve, 12, 7 * k, 5, false);
      const noScale = new M4().compose(pos, quat, new V3(1, 1, 1));
      for (const m of [h.mesh, h.pick]) { m.matrixAutoUpdate = false; m.matrix.copy(noScale); m.matrixWorldNeedsUpdate = true; }
    }
  }
}

// ================================================================ Beschriftungen im 3D-Fenster
const labelPool = new Map();
let labelsUsed = new Set();
function label(key, worldPos, text, cls = '', onEdit = null) {
  let el = labelPool.get(key);
  if (!el) {
    el = document.createElement('div'); el.className = 'dimlabel';
    $('#labels').appendChild(el); labelPool.set(key, el);
    el.addEventListener('click', () => { if (el._onEdit && !el.querySelector('input')) startLabelEdit(el); });
  }
  labelsUsed.add(key);
  el._onEdit = onEdit;
  el.className = 'dimlabel ' + cls;
  if (!el.querySelector('input') && el.textContent !== text) el.textContent = text;
  const v = worldPos.clone().project(camera);
  const r = canvas.getBoundingClientRect();
  el.style.left = ((v.x + 1) / 2) * r.width + 'px';
  el.style.top = ((1 - v.y) / 2) * r.height + 'px';
  el.style.display = v.z > 1 ? 'none' : '';
}
function startLabelEdit(el) {
  const val = el.textContent.replace(/[^\d,.-]/g, '');
  el.innerHTML = `<input value="${val}">`;
  const inp = el.querySelector('input');
  inp.focus(); inp.select();
  const finish = (ok) => {
    const cb = el._onEdit; const v = inp.value;
    el.textContent = '';
    if (ok && cb) cb(v);
    requestRender();
  };
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true), { once: true });
}
function updateLabels() {
  labelsUsed = new Set();
  const fr = drag?.frameNow || (tool === 'select' && !showResult ? selectionFrame() : null);
  if (fr && (!drag || drag.type === 'handle') && !(drag && drag.handle.kind === 'rot')) {
    const pos = new V3(), quat = new THREE.Quaternion(), scl = new V3();
    fr.M.decompose(pos, quat, scl);
    const H = fr.H, k = wppAt(pos);
    const dims = [H.x * 2 * Math.abs(scl.x), H.y * 2 * Math.abs(scl.y), H.z * 2 * Math.abs(scl.z)];
    const live = drag ? 'live' : '';
    const at = (lx, ly, lz, ox, oy, oz) => new V3(lx, ly, lz).applyMatrix4(fr.M).add(new V3(ox, oy, oz).applyQuaternion(quat).multiplyScalar(k * 26));
    const kind = drag?.handle.kind;
    if (!drag || kind === 'size') {
      label('w', at(0, -H.y, -H.z, 0, -1, 0), fmt(dims[0]) + ' mm', live, (v) => setFrameSize(0, v));
      label('d', at(H.x, 0, -H.z, 1, 0, 0), fmt(dims[1]) + ' mm', live, (v) => setFrameSize(1, v));
    }
    if (!drag || kind === 'height' || (kind === 'size' && drag.shift)) label('h', at(-H.x, -H.y, 0, -0.7, -0.7, 0), fmt(dims[2]) + ' mm', live, (v) => setFrameSize(2, v));
    if (kind === 'lift') {
      const b = drag.frameNow.M.elements[14] - H.z;
      label('lift', at(0, 0, H.z, 0, 0, 2.5), `Z ${fmt(b)} mm`, 'live');
    }
  }
  if (drag?.type === 'handle' && drag.handle.kind === 'rot') label('rot', drag.cursorWorld || new V3(), `${fmt(drag.angleDeg || 0)}°`, 'live');
  if (meas.res) label('meas', meas.res.mid, fmt(meas.res.d) + ' mm', 'gap');
  if (pull.face && pull.phase === 'dragging') {
    const n = faceNormalWorld(pull.face), p = pullCenter(pull.face, pull.rect).addScaledVector(n, pull.dist + arrowLen(pull.face) * 0.5);
    label('pull', p, (pull.dist > 0 ? '+' : '') + fmt(pull.dist) + ' mm', 'gap');
  }
  if (drag?.type === 'move' && drag.gaps) drag.gaps.forEach((g, i) => label('gap' + i, g.mid, fmt(g.d) + ' mm', 'gap'));
  for (const [k, el] of labelPool) if (!labelsUsed.has(k)) { if (el.querySelector('input')) continue; el.style.display = 'none'; }
}

// Abstandslinien beim Verschieben
const gapLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xc28a00, depthTest: false }));
gapLines.renderOrder = 9; overlay.add(gapLines);
// Hilfslinien beim Einrasten an Kanten und Mitten anderer Teile
const alignLines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xe0367a, dashSize: 1.6, gapSize: 1.2, depthTest: false }));
alignLines.renderOrder = 9; alignLines.visible = false; overlay.add(alignLines);

// ================================================================ Messen
const meas = { pts: [], res: null, hover: null };
const measGroup = new THREE.Group(); measGroup.renderOrder = 12; overlay.add(measGroup);
const measDotGeo = new THREE.SphereGeometry(1, 16, 12);
const measMat = new THREE.MeshBasicMaterial({ color: 0xc2410c, depthTest: false });
const measHoverMat = new THREE.MeshBasicMaterial({ color: 0x1f6feb, depthTest: false, transparent: true, opacity: 0.85 });
const measLineMat = new THREE.LineBasicMaterial({ color: 0xc2410c, depthTest: false });
const measHelpMat = new THREE.LineDashedMaterial({ color: 0x6b7684, depthTest: false, dashSize: 1, gapSize: 0.6 });
function toScreenPx(p) {
  const v = p.clone().project(camera); const r = canvas.getBoundingClientRect();
  return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height];
}
// Fangpunkte: Eckpunkte des Dreiecks, Mittelpunkte runder Körper, Kanten des Ergebnisses
function measureSnap(e) {
  if (!resultMesh) return null;
  const hit = rayFrom(e).intersectObject(resultMesh, false)[0];
  const r = canvas.getBoundingClientRect();
  const m = [e.clientX - r.left, e.clientY - r.top];
  const d2 = (q) => (q[0] - m[0]) ** 2 + (q[1] - m[1]) ** 2;
  let best = null;
  const tryPt = (p, kind, n, tol) => { const dd = d2(toScreenPx(p)); if (dd < tol * tol && (!best || dd < best.dd)) best = { p: p.clone(), kind, n, dd }; };
  const n = hit ? worldNormal(hit) : null;
  // Mittelpunkte runder Körper und Bohrungen dort, wo ihre Achse die Oberfläche schneidet
  for (const c of centerCandidates()) tryPt(c.p, 'center', c.n, 14);
  if (hit) {
    const pos = resultMesh.geometry.attributes.position;
    for (const i of [hit.face.a, hit.face.b, hit.face.c]) tryPt(new V3().fromBufferAttribute(pos, i), 'vertex', n, 11);
  }
  if (best) return best;
  // Kanten: Liniensegmente der Kantendarstellung
  const lines = resultGroup.children.find((c) => c.isLineSegments);
  if (lines) {
    const lp = lines.geometry.attributes.position;
    let bestE = null;
    const a = new V3(), b = new V3();
    for (let i = 0; i < lp.count; i += 2) {
      a.fromBufferAttribute(lp, i); b.fromBufferAttribute(lp, i + 1);
      const sa = toScreenPx(a), sb = toScreenPx(b);
      const vx = sb[0] - sa[0], vy = sb[1] - sa[1], L2 = vx * vx + vy * vy || 1e-9;
      const tt = Math.max(0, Math.min(1, ((m[0] - sa[0]) * vx + (m[1] - sa[1]) * vy) / L2));
      const dd = (sa[0] + vx * tt - m[0]) ** 2 + (sa[1] + vy * tt - m[1]) ** 2;
      if (dd < 64 && (!bestE || dd < bestE.dd)) bestE = { p: a.clone().lerp(b, tt), kind: 'edge', n, dd, dir: b.clone().sub(a).normalize() };
    }
    if (bestE && hit && bestE.p.distanceTo(hit.point) > 0.5 && camera.position.distanceTo(bestE.p) > hit.distance + 0.5) bestE = null; // verdeckte Kante
    if (bestE) return bestE;
  }
  if (!hit) return null;
  return { p: hit.point.clone(), kind: 'face', n, planar: isPlanarHit(hit, n) };
}
let centerCache = null;
function centerCandidates() {
  if (centerCache?.mesh === resultMesh) return centerCache.list;
  const list = [];
  if (resultMesh) {
    resultMesh.material.side = THREE.DoubleSide;
    for (const o of doc.objects) {
      if (o.hidden || !ROUND_TYPES.has(o.type) || o.type === 'sphere') continue;
      const M4 = objectMatrix(o);
      const c = new V3(...o.pos), ax = new V3(0, 0, 1).transformDirection(M4);
      // Bei einer Bohrung trifft die Achse selbst nichts: knapp neben dem Rand parallel zur Achse
      // suchen und die gefundene Fläche auf die Achse zurückprojizieren
      const u = Math.abs(ax.z) < 0.9 ? new V3(0, 0, 1).cross(ax).normalize() : new V3(1, 0, 0).cross(ax).normalize();
      const rad = Math.max(o.size[0], o.size[1]) / 2;
      for (const off of [0, rad + 0.6]) for (const sgn of [1, -1]) {
        const dir = ax.clone().multiplyScalar(sgn);
        const start = c.clone().addScaledVector(u, off).addScaledVector(dir, -(o.size[2] / 2 + 50));
        const rc = new THREE.Raycaster(start, dir, 0, o.size[2] + 100);
        for (const h of rc.intersectObject(resultMesh, false)) {
          const n = worldNormal(h);
          if (Math.abs(n.dot(ax)) > 0.999) list.push({ p: c.clone().addScaledVector(ax, h.point.clone().sub(c).dot(ax)), n });
        }
      }
      if (!o.hole) for (const z of [-o.size[2] / 2, o.size[2] / 2]) list.push({ p: new V3(0, 0, z).applyMatrix4(M4), n: ax.clone().multiplyScalar(Math.sign(z)) });
    }
    for (const o of doc.objects) if (!o.hidden && o.type === 'mesh') for (const cy of meshCylinders(o)) {
      for (const sg of [-1, 1]) list.push({ p: cy.c.clone().addScaledVector(cy.axis, sg * cy.h / 2), n: cy.axis.clone().multiplyScalar(sg) });
    }
    resultMesh.material.side = THREE.FrontSide;
  }
  // doppelte zusammenfassen
  const uniq = [];
  for (const q of list) if (!uniq.some((u) => u.p.distanceTo(q.p) < 1e-3)) uniq.push(q);
  centerCache = { mesh: resultMesh, list: uniq };
  return uniq;
}
function isPlanarHit(hit, n) {
  // grob: Nachbardreiecke der Trefferstelle haben dieselbe Normale -> ebene Fläche
  const pos = resultMesh.geometry.attributes.position;
  const a = new V3().fromBufferAttribute(pos, hit.face.a), b = new V3().fromBufferAttribute(pos, hit.face.b), c = new V3().fromBufferAttribute(pos, hit.face.c);
  const area = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2;
  return area > 0.5 || Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) > 0.9999;
}
function measDot(p, mat) {
  const m = new THREE.Mesh(measDotGeo, mat); m.position.copy(p); m.scale.setScalar(wppAt(p) * 4.5); m.renderOrder = 13; return m;
}
function drawMeasure() {
  measGroup.clear();
  for (const q of meas.pts) measGroup.add(measDot(q.p, measMat));
  if (meas.hover && meas.pts.length < 2) measGroup.add(measDot(meas.hover.p, measHoverMat));
  if (meas.pts.length === 2) {
    const [A, B] = meas.pts;
    const g = new THREE.BufferGeometry().setFromPoints([A.p, B.p]);
    const l = new THREE.Line(g, measLineMat); l.renderOrder = 12; measGroup.add(l);
    // Hilfslinien für ΔX, ΔY, ΔZ
    const c1 = new V3(B.p.x, A.p.y, A.p.z), c2 = new V3(B.p.x, B.p.y, A.p.z);
    const hg = new THREE.BufferGeometry().setFromPoints([A.p, c1, c2, B.p]);
    const hl = new THREE.Line(hg, measHelpMat); hl.computeLineDistances(); hl.renderOrder = 12; measGroup.add(hl);
  }
  requestRender();
}
function measureHover(e) {
  meas.hover = measureSnap(e);
  canvas.style.cursor = meas.hover && meas.hover.kind !== 'face' ? 'cell' : 'crosshair';
  drawMeasure();
}
function measureClick(e) {
  const q = measureSnap(e); if (!q) return;
  if (meas.pts.length >= 2) meas.pts = [];
  meas.pts.push(q); meas.res = null;
  if (meas.pts.length === 2) computeMeasure();
  else renderMeasOut();
  drawMeasure(); updateLabels();
}
function computeMeasure() {
  const [A, B] = meas.pts;
  const dv = B.p.clone().sub(A.p);
  const res = { d: dv.length(), dx: Math.abs(dv.x), dy: Math.abs(dv.y), dz: Math.abs(dv.z), mid: A.p.clone().lerp(B.p, 0.5) };
  if (A.n && B.n) {
    const dot = Math.max(-1, Math.min(1, A.n.dot(B.n)));
    const ang = THREE.MathUtils.radToDeg(Math.acos(Math.abs(dot)));
    if (A.kind === 'face' && B.kind === 'face' && A.planar && B.planar && Math.abs(dot) > 0.9995) res.plane = Math.abs(dv.dot(A.n));
    else if (A.kind === 'face' && B.kind === 'face') res.angle = 180 - THREE.MathUtils.radToDeg(Math.acos(dot));
    res.faceAngle = ang;
  }
  meas.res = res;
  renderMeasOut();
}
const KIND = { vertex: 'Ecke', center: 'Mittelpunkt', edge: 'Kante', face: 'Fläche' };
// liegt ein Punkt auf einer erkannten Zylinderfläche eines STEP-Körpers?
function cylAt(p) {
  for (const o of doc.objects) if (!o.hidden && o.type === 'mesh') for (const cy of meshCylinders(o)) {
    const d = p.clone().sub(cy.c), t = d.dot(cy.axis);
    if (Math.abs(t) > cy.h / 2 + 0.05) continue;
    const rr = d.addScaledVector(cy.axis, -t).length();
    if (Math.abs(rr - cy.r) < Math.max(0.05, cy.r * 0.03)) return cy;
  }
  return null;
}
function cylNote() {
  const notes = [];
  for (const q of meas.pts) { const cy = q.kind === 'face' || q.kind === 'edge' ? cylAt(q.p) : null; if (cy && !notes.some((n) => Math.abs(n.r - cy.r) < 1e-3)) notes.push(cy); }
  return notes.map((cy) => `<tr><td>${cy.hole ? 'Bohrung' : 'Zapfen'}</td><td>Ø ${fmt(Math.round(cy.r * 200) / 100)} mm</td></tr>`).join('');
}
function renderMeasOut() {
  const out = $('#measOut');
  if (!meas.pts.length) { out.innerHTML = '<p class="hint">Zwei Punkte anklicken. Ecken, Kanten und Mittelpunkte runder Körper rasten ein.</p>'; return; }
  if (meas.pts.length === 1) { const cn = cylNote(); out.innerHTML = (cn ? `<table>${cn}</table>` : '') + `<p class="hint">Erster Punkt: ${KIND[meas.pts[0].kind]}. Jetzt den zweiten Punkt anklicken.</p>`; return; }
  const r = meas.res;
  const rows = [];
  if (r.plane !== undefined) rows.push(['main', 'Flächenabstand', fmt(r.plane) + ' mm']);
  rows.push([r.plane === undefined ? 'main' : '', 'Abstand', fmt(r.d) + ' mm']);
  rows.push(['', 'ΔX', fmt(r.dx) + ' mm'], ['', 'ΔY', fmt(r.dy) + ' mm'], ['', 'ΔZ', fmt(r.dz) + ' mm']);
  if (r.angle !== undefined) rows.push(['', 'Winkel zwischen den Flächen', fmt(r.angle) + '°']);
  out.innerHTML = `<table>${rows.map(([c, a, b]) => `<tr class="${c}"><td>${a}</td><td>${b}</td></tr>`).join('')}${cylNote()}</table>
    <p class="hint" style="margin:6px 0 0">${KIND[meas.pts[0].kind]} → ${KIND[meas.pts[1].kind]}. Ein dritter Klick startet neu.</p>`;
}
function clearMeasure() { meas.pts = []; meas.res = null; meas.hover = null; measGroup.clear(); renderMeasOut(); updateLabels(); requestRender(); }
$('#measClear').addEventListener('click', clearMeasure);
$('#measCopy').addEventListener('click', async () => {
  const r = meas.res; if (!r) { toast('Noch keine Messung'); return; }
  const t = (r.plane !== undefined ? `Flächenabstand ${fmt(r.plane)} mm, ` : '') + `Abstand ${fmt(r.d)} mm (ΔX ${fmt(r.dx)}, ΔY ${fmt(r.dy)}, ΔZ ${fmt(r.dz)})` + (r.angle !== undefined ? `, Winkel ${fmt(r.angle)}°` : '');
  try { await navigator.clipboard.writeText(t); toast('Messung kopiert'); } catch (e) { toast(t); }
});

// Bohr-Vorschau
const drillRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48), new THREE.MeshBasicMaterial({ color: 0x1f6feb, depthTest: false, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
drillRing.renderOrder = 11; drillRing.visible = false; overlay.add(drillRing);

// ================================================================ Rendern
let renderPending = false;
let cube = null;
function requestRender() {
  if (renderPending) return;
  renderPending = true;
  requestAnimationFrame(() => {
    renderPending = false;
    updateHandles();
    updateEdgeHighlights();
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(overlay, camera);
    updateLabels();
    cube?.render();
  });
}
controls.addEventListener('change', () => { requestRender(); if (meas.pts.length || meas.hover) drawMeasure(); });
function resize3d() {
  const r = $('#pane3d').getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return;
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  requestRender();
}
new ResizeObserver(resize3d).observe($('#pane3d'));

// ================================================================ Ziehen: Vorschau und Übernahme
function startSnapshot() {
  const members = selected();
  const mats = new Map(), sizes = new Map();
  for (const o of members) { mats.set(o.id, objectMatrix(o)); sizes.set(o.id, [...o.size]); }
  const gids = [...new Set(members.map((o) => o.groupId).filter((g) => g && doc.groups[g]))];
  return { members, mats, sizes, gids };
}
function applyPreview(snap, T) {
  for (const o of snap.members) {
    const v = views.get(o.id); if (!v) continue;
    v.group.matrixAutoUpdate = false;
    v.group.matrix.multiplyMatrices(T, snap.mats.get(o.id));
    v.group.matrixWorldNeedsUpdate = true;
  }
  for (const gid of snap.gids) {
    const v = gviews.get(gid); if (!v) continue;
    v.group.matrix.copy(T); v.group.matrixWorldNeedsUpdate = true;
  }
  requestRender();
}
function bake(snap, T) {
  const p = new V3(), q = new THREE.Quaternion(), s = new V3(), m = new M4(), e = new THREE.Euler();
  for (const o of snap.members) {
    m.multiplyMatrices(T, snap.mats.get(o.id)); m.decompose(p, q, s);
    o.pos = p.toArray().map(r3);
    e.setFromQuaternion(q, 'XYZ');
    o.rot = [e.x, e.y, e.z].map((a) => r2(THREE.MathUtils.radToDeg(a)));
    o.size = snap.sizes.get(o.id).map((v, i) => r3(Math.max(0.01, v * Math.abs(s.getComponent(i)))));
  }
}
function transformSelection(T) { const snap = startSnapshot(); bake(snap, T); afterDocChange(); }

// Größe des Auswahlrahmens setzen (Unterkante bleibt, X/Y um die Mitte)
function setFrameSize(axis, raw) {
  const v = parseNum(raw); if (!Number.isFinite(v) || v <= 0) return;
  const s = single();
  if (s) { applyField(`size.${axis}`, String(v)); return; }
  const fr = selectionFrame(); if (!fr) return;
  const cur = fr.H.getComponent(axis) * 2; if (cur <= 0) return;
  const lock = $('#lockChk').checked;
  const f = v / cur;
  const sc = lock ? new V3(f, f, f) : new V3(1, 1, 1).setComponent(axis, f);
  const c = new V3().setFromMatrixPosition(fr.M); const anchor = new V3(c.x, c.y, c.z - fr.H.z);
  const T = new M4().makeTranslation(anchor.x, anchor.y, anchor.z).multiply(new M4().makeScale(sc.x, sc.y, sc.z)).multiply(new M4().makeTranslation(-anchor.x, -anchor.y, -anchor.z));
  transformSelection(T);
}

// ================================================================ Maus
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function rayFrom(e) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster;
}
function hitHandle(e) {
  if (!handleGroup.visible) return null;
  handleGroup.updateMatrixWorld(true);
  const objs = handles.filter((h) => h.mesh.visible).flatMap((h) => (h.pick ? [h.pick, h.mesh] : [h.mesh]));
  const hit = rayFrom(e).intersectObjects(objs, false)[0];
  return hit ? hit.object.userData.handle : null;
}
function pickObject(e) {
  if (showResult) return null;
  const hit = rayFrom(e).intersectObjects(pickTargets(), false)[0];
  if (!hit) return null;
  const id = hit.object.userData.id ?? doc.objects.find((o) => o.groupId === hit.object.userData.gid)?.id;
  return { id, hit };
}
canvas.addEventListener('dblclick', (e) => onDoubleClick(e));
function onDoubleClick(e) {
  if (tool !== 'select') return;
  const meshes = doc.objects.filter((o) => !o.hidden && o.groupId && doc.groups[o.groupId]).map((o) => views.get(o.id)?.mesh).filter(Boolean);
  const hit = rayFrom(e).intersectObjects(meshes, false)[0];
  if (hit) { focusMember(hit.object.userData.id); toast(touchUI ? 'Teil der Gruppe ausgewählt. Neben das Teil tippen verlässt die Gruppe.' : 'Teil der Gruppe ausgewählt. Esc oder Klick daneben verlässt die Gruppe.'); }
}

// ================================================================ Touch (iPad)
// Ein Finger auf ein Teil: verschieben. Ein Finger ins Leere: drehen. Zwei Finger: zoomen und schieben.
let touchUI = matchMedia('(pointer: coarse)').matches || isIOS;
let multiMode = false;
const touchIds = new Set();
let lastTap = { t: 0, x: 0, y: 0 };
function setTouchUI(on) {
  if (on === touchUI) return;
  touchUI = on; document.body.classList.toggle('touch', on); requestRender();
}
document.body.classList.toggle('touch', touchUI);
function hoverAt(e) {
  if (tool === 'place') { placeHover(e); return; }
  if (tool === 'drill') { drillHover(e); return; }
  if (tool === 'measure') { measureHover(e); return; }
  if (tool === 'pull') { pullMove(e); return; }
  hoverHandle = hitHandle(e);
  hoverEdge = hoverHandle ? null : pickEdge(e);
  requestRender();
}
function cancelTouchDrag() {
  if (drag && (drag.type === 'move' || drag.type === 'handle')) { if (drag.dupe) undo(); drag = null; gapLines.visible = alignLines.visible = false; syncScene(); }
  else if (drag) drag.moved = true;
  if (tool === 'pull') { if (pull.phase === 'dragging') { liveCancel(); pull.phase = 'ready'; drawPull(); } else if (pull.phase === 'down') { pullReset(); pullPanel(); } }
}
canvas.parentElement.addEventListener('pointerdown', (e) => {
  if (e.target !== canvas) return;
  if (e.pointerType !== 'touch') { if (e.pointerType === 'mouse') setTouchUI(false); return; }
  setTouchUI(true);
  touchIds.add(e.pointerId);
  if (touchIds.size > 1) { cancelTouchDrag(); controls.touches.ONE = THREE.TOUCH.ROTATE; return; }
  hoverAt(e);
  let grab = false;
  if (tool === 'select') grab = !!(hoverHandle || pickObject(e));
  else if (tool === 'pull') grab = (pull.phase === 'ready' && onArrow(e)) || !!faceAt(e);
  else if (tool === 'place') grab = true;
  else if (tool === 'faces') grab = false;
  controls.touches.ONE = grab ? null : THREE.TOUCH.ROTATE;
}, true);
for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, (e) => {
  if (e.pointerType !== 'touch' || !touchIds.has(e.pointerId)) return;
  touchIds.delete(e.pointerId);
  if (ev === 'pointercancel') cancelTouchDrag();
  if (!touchIds.size && tool === 'select') { hoverEdge = null; hoverHandle = null; requestRender(); }
}, true);
document.addEventListener('gesturestart', (e) => e.preventDefault());

// ================================================================ Schnellmenü (rechte Maustaste / lange drücken)
const ctx = document.createElement('div');
ctx.id = 'ctxMenu'; ctx.className = 'menu ctx-menu'; ctx.hidden = true;
document.body.appendChild(ctx);
let rdown = null, longPress = null;
function hideCtx() { ctx.hidden = true; }
function showCtx(x, y) {
  const objs = selected();
  const it = (ic, label, run, opt = {}) => ({ ic, label, run, ...opt });
  let items;
  if (objs.length) {
    const gid = selGroup();
    const allHole = objs.every((o) => o.hole);
    const one = single();
    items = [
      it('duplicate', 'Duplizieren', () => COMMANDS.duplicate(), { key: 'Strg+D' }),
      one?.cad ? it('sketch', 'Flächen bearbeiten', () => enterFaceMode(one)) : null,
      it('swap', allHole ? 'Zu Körper machen' : 'Zu Bohrung machen', () => $(`#holeSeg button[data-hole="${allHole ? 0 : 1}"]`)?.click(), { key: 'H' }),
      it('drop', 'Auf die Ebene legen', () => COMMANDS.drop(), { key: 'D' }),
      '-',
      selItems().length > 1 && !gid ? it('group', 'Gruppieren', () => COMMANDS.group(), { key: 'Strg+G' }) : null,
      gid || objs.some((o) => o.groupId) ? it('ungroup', 'Gruppe lösen', () => COMMANDS.ungroup()) : null,
      it('mirror', 'Spiegeln …', () => COMMANDS.mirror()),
      it('pattern', 'Muster …', () => COMMANDS.pattern()),
      one ? it('split', 'Teilen …', () => COMMANDS.split()) : null,
      one?.shell ? it('lid', 'Deckel dazu …', () => COMMANDS.lid()) : null,
      it('lib-save', 'Als Bauteil speichern', () => COMMANDS['lib-save']()),
      it('hide', 'Ausblenden', () => { for (const o of objs) o.hidden = true; setSelection([]); afterDocChange(); toast('Ausgeblendet. In der Objektliste über das Auge wieder einblenden.'); }),
      '-',
      'colors',
      '-',
      it('delete', 'Löschen', () => COMMANDS.delete(), { key: 'Entf', danger: true }),
    ];
  } else {
    items = [
      it('fit', 'Alles zeigen', () => setView(null), { key: 'F' }),
      it('iso', 'Isometrische Ansicht', () => setView('iso')),
      '-',
      it('generators', 'Generatoren …', () => COMMANDS.generators()),
      it('import-3d', '3D-Datei importieren …', () => COMMANDS['import-3d']()),
      it('sketch', 'Skizze …', () => COMMANDS.sketch()),
    ];
  }
  ctx.innerHTML = '';
  let last = '-';
  for (const x of items) {
    if (!x) continue;
    if (x === '-') { if (last !== '-') ctx.appendChild(document.createElement('hr')); last = '-'; continue; }
    last = x;
    if (x === 'colors') {
      const row = document.createElement('div'); row.className = 'ctx-colors';
      for (const c of COLORS) { const b = document.createElement('button'); b.className = 'swatch'; b.style.background = c; b.title = 'Farbe'; b.onclick = () => { hideCtx(); $(`#colorRow .swatch[data-color="${c}"]`)?.click(); }; row.appendChild(b); }
      ctx.appendChild(row); continue;
    }
    const b = document.createElement('button');
    b.className = 'has-ic' + (x.danger ? ' danger' : '');
    b.innerHTML = `${icon(x.ic)}<span class="lbl">${x.label}</span>${x.key && !touchUI ? `<kbd>${x.key}</kbd>` : ''}`;
    b.onclick = () => { hideCtx(); x.run(); };
    ctx.appendChild(b);
  }
  if (ctx.lastChild?.tagName === 'HR') ctx.lastChild.remove();
  ctx.hidden = false;
  const r = ctx.getBoundingClientRect();
  ctx.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 6)) + 'px';
  ctx.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 6)) + 'px';
}
function ctxAt(e, x, y) {
  if (tool !== 'select') return;
  const p = pickObject(e);
  if (p && !selIds.has(p.id)) setSelection([p.id]);
  if (!p && !showResult) setSelection([]);
  showCtx(x, y);
}
canvas.addEventListener('pointerdown', (e) => { hideCtx(); if (e.button === 2) rdown = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (!rdown || Math.hypot(e.clientX - rdown.x, e.clientY - rdown.y) > 5) return; // rechts ziehen = verschieben der Ansicht
  ctxAt(e, e.clientX, e.clientY);
});
// Touch: lange auf ein Teil drücken
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType !== 'touch' || tool !== 'select') return;
  clearTimeout(longPress?.t);
  const p0 = { clientX: e.clientX, clientY: e.clientY };
  longPress = { x: e.clientX, y: e.clientY, t: setTimeout(() => {
    if (touchIds.size !== 1) return;
    if (drag && (drag.type === 'move' || drag.type === 'handle')) { drag = null; gapLines.visible = alignLines.visible = false; syncScene(); }
    else if (drag) drag.moved = true;
    controls.enabled = false; setTimeout(() => { controls.enabled = true; }, 0);
    ctxAt(p0, p0.clientX, p0.clientY);
    navigator.vibrate?.(10);
  }, 550) };
});
canvas.addEventListener('pointermove', (e) => { if (longPress && Math.hypot(e.clientX - longPress.x, e.clientY - longPress.y) > 9) { clearTimeout(longPress.t); longPress = null; } });
for (const ev of ['pointerup', 'pointercancel']) canvas.addEventListener(ev, () => { if (longPress) { clearTimeout(longPress.t); longPress = null; } });
document.addEventListener('pointerdown', (e) => { if (!ctx.hidden && !ctx.contains(e.target) && e.target !== canvas) hideCtx(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideCtx(); }, true);
window.addEventListener('blur', hideCtx);
if (platform.native) document.querySelectorAll('.web-only').forEach((el) => el.remove());
applyIcons();
// Telefon: Eigenschaften als Blatt von unten, öffnet sich bei einer Auswahl
const phone = matchMedia('(max-width: 700px)');
$('#inspOpen').addEventListener('click', () => document.body.classList.toggle('insp-open'));
$('#inspClose').addEventListener('click', () => document.body.classList.remove('insp-open'));
// Auf schmalen Bildschirmen mit der 3D-Ansicht starten statt geteilt
$('#multiBtn').addEventListener('click', () => { multiMode = !multiMode; $('#multiBtn').classList.toggle('on', multiMode); toast(multiMode ? 'Mehrfachauswahl an: jedes angetippte Teil kommt dazu oder fällt raus.' : 'Mehrfachauswahl aus'); });
function worldNormal(hit) { return hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(); }

let drag = null;
let downInfo = null;

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  canvas.focus({ preventScroll: true });
  if (e.button !== 0) return;
  const touch = e.pointerType === 'touch';
  if (touch && touchIds.size > 1) return;
  const shift = e.shiftKey || (touch && multiMode);
  downInfo = { x: e.clientX, y: e.clientY };
  if (touch && tool === 'select') {
    const now = performance.now();
    if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { lastTap.t = 0; onDoubleClick(e); return; }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
  }
  if (tool === 'place') { placeClick(e); return; }
  if (tool === 'faces') { downInfo.face = true; return; }
  if (tool === 'drill') { drillClick(e); return; }
  if (tool === 'measure') { measureClick(e); return; }
  if (tool === 'pull') { pullDown(e); canvas.setPointerCapture(e.pointerId); return; }
  const h = hitHandle(e);
  if (h) { startHandleDrag(h, e); canvas.setPointerCapture(e.pointerId); return; }
  const p = pickObject(e);
  if (p && hoverEdge && hoverEdge.id === p.id && !e.altKey) {
    // Klick auf eine Kante: nur auswählen, wenn nicht gezogen wird
    downInfo.edge = hoverEdge;
    if (shift) { selectEdge(hoverEdge, true); downInfo.edge = null; return; }
  }
  if (p) {
    if (shift) { setSelection([p.id], false, true); return; }
    if (!selIds.has(p.id)) setSelection([p.id]);
    if (e.altKey) duplicateSelection(0);
    startMoveDrag(e, p.hit);
    canvas.setPointerCapture(e.pointerId);
    return;
  }
  drag = { type: 'box', x0: e.clientX, y0: e.clientY, additive: shift, touchTap: touch };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag) {
    if (tool === 'place') { placeHover(e); return; }
    if (tool === 'faces') { faceHover(e); return; }
    if (tool === 'drill') { drillHover(e); return; }
    if (tool === 'measure') { measureHover(e); return; }
    if (tool === 'pull') { pullMove(e); return; }
    const h = hitHandle(e);
    if (h !== hoverHandle) { hoverHandle = h; requestRender(); }
    const he = h ? null : pickEdge(e);
    if (JSON.stringify(he) !== JSON.stringify(hoverEdge)) { hoverEdge = he; requestRender(); }
    canvas.style.cursor = h ? (h.kind === 'rot' ? 'grab' : 'pointer') : he ? 'pointer' : '';
    return;
  }
  if (drag.type === 'box') return updateBoxSelect(e);
  if (drag.type === 'move') return updateMoveDrag(e);
  if (drag.type === 'handle') return updateHandleDrag(e);
});
canvas.addEventListener('pointerup', (e) => {
  cursorTip(null);
  if (tool === 'faces') { if (downInfo?.face && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) < 5) faceClick(e); return; }
  if (tool === 'pull') { pullUp(e); return; }
  if (!drag) return;
  const d = drag;
  if (d.type === 'box') finishBoxSelect(e);
  else if (d.type === 'move' || d.type === 'handle') {
    drag = null;
    gapLines.visible = alignLines.visible = false;
    if (d.moved && d.T) { bake(d.snap, d.T); afterDocChange(); }
    else {
      if (d.dupe) undo(); syncScene();
      if (d.type === 'move' && downInfo?.edge) selectEdge(downInfo.edge, false);
    }
  }
  drag = null;
  requestRender();
});

// --- Rahmenauswahl
function updateBoxSelect(e) {
  if (drag.touchTap) { if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 8) drag.moved = true; return; }
  const r = canvas.getBoundingClientRect();
  const x = Math.min(drag.x0, e.clientX) - r.left, y = Math.min(drag.y0, e.clientY) - r.top;
  const w = Math.abs(e.clientX - drag.x0), h = Math.abs(e.clientY - drag.y0);
  if (w + h > 5) drag.active = true;
  const el = $('#boxsel'); el.hidden = !drag.active;
  Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  drag.rect = { x0: x, y0: y, x1: x + w, y1: y + h };
}
function finishBoxSelect() {
  $('#boxsel').hidden = true;
  if (drag.touchTap) { if (!drag.moved && !drag.additive) { if (memberFocus) memberFocus = null; setSelection([]); } return; }
  if (!drag.active) { if (!drag.additive) setSelection([]); return; }
  const r = canvas.getBoundingClientRect();
  const ids = [];
  for (const o of doc.objects) {
    if (o.hidden) continue;
    const c = boxOf(o).getCenter(new V3()).project(camera);
    const sx = ((c.x + 1) / 2) * r.width, sy = ((1 - c.y) / 2) * r.height;
    if (sx >= drag.rect.x0 && sx <= drag.rect.x1 && sy >= drag.rect.y0 && sy <= drag.rect.y1) ids.push(o.id);
  }
  setSelection(ids, drag.additive);
}

// --- Verschieben mit Absetzen auf Flächen
function startMoveDrag(e, hit) {
  const snap = startSnapshot();
  const box0 = boxOfMany(snap.members);
  const others = doc.objects.filter((o) => !selIds.has(o.id) && !o.hidden);
  const otherBoxes = others.map((o) => ({ o, b: boxOf(o) }));
  const resting = Math.abs(box0.min.z) < 0.02 || otherBoxes.some(({ o, b }) => !o.hole && Math.abs(b.max.z - box0.min.z) < 0.02 &&
    b.min.x < box0.max.x && b.max.x > box0.min.x && b.min.y < box0.max.y && b.max.y > box0.min.y);
  drag = {
    type: 'move', snap, box0, P0: hit.point.clone(), resting, otherBoxes, moved: false, dupe: e.altKey,
    plane: new THREE.Plane(new V3(0, 0, 1), -hit.point.z), targets: pickTargets({ excludeSelected: true, solidsOnly: true }),
  };
}
function updateMoveDrag(e) {
  const ray = rayFrom(e).ray;
  const d = drag;
  let dx, dy, dz = 0;
  if (d.resting && !e.ctrlKey) {
    let target = null, zBase = 0;
    const hit = raycaster.intersectObjects(d.targets, false)[0];
    if (hit && worldNormal(hit).z > 0.6) { target = hit.point; zBase = hit.point.z; }
    else { const p = new V3(); if (ray.intersectPlane(groundPlane, p)) target = p; }
    if (!target) return;
    dx = target.x - d.P0.x; dy = target.y - d.P0.y; dz = zBase - d.box0.min.z;
  } else {
    const p = new V3(); if (!ray.intersectPlane(d.plane, p)) return;
    dx = p.x - d.P0.x; dy = p.y - d.P0.y;
  }
  dx = snapV(dx); dy = snapV(dy);
  // an Kanten und Mitten der Nachbarn einrasten (Umschalt hält es aus)
  const guides = [];
  if (!e.shiftKey && d.otherBoxes.length) {
    const bb = d.box0.clone().translate(new V3(dx, dy, dz));
    const thr = wppAt(bb.getCenter(new V3())) * (touchUI ? 12 : 7);
    for (const ax of [0, 1]) {
      const k = ax ? 'y' : 'x';
      const mine = [bb.min[k], (bb.min[k] + bb.max[k]) / 2, bb.max[k]];
      let best = null;
      for (const { o, b: ob } of d.otherBoxes) {
        if (o.hole && !o.groupId) continue;
        const theirs = [ob.min[k], (ob.min[k] + ob.max[k]) / 2, ob.max[k]];
        for (const m of mine) for (const t of theirs) { const df = t - m; if (Math.abs(df) < thr && (!best || Math.abs(df) < Math.abs(best.df))) best = { df, at: t, ob }; }
      }
      if (best) {
        if (ax) dy += best.df; else dx += best.df;
        guides.push({ ax, at: best.at, ob: best.ob });
      }
    }
  }
  if (!d.moved && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) < 3) return;
  d.moved = true;
  d.T = new M4().makeTranslation(dx, dy, r3(dz));
  applyPreview(d.snap, d.T);
  {
    const bb = d.box0.clone().translate(new V3(dx, dy, dz));
    const pts = [];
    for (const g of guides) {
      const z = Math.min(bb.min.z, g.ob.min.z) + 0.2;
      const o2 = g.ax ? 'x' : 'y';
      const lo = Math.min(bb.min[o2], g.ob.min[o2]) - 4, hi = Math.max(bb.max[o2], g.ob.max[o2]) + 4;
      if (g.ax) pts.push(new V3(lo, g.at, z), new V3(hi, g.at, z)); else pts.push(new V3(g.at, lo, z), new V3(g.at, hi, z));
    }
    alignLines.geometry.dispose(); alignLines.geometry = new THREE.BufferGeometry().setFromPoints(pts); alignLines.computeLineDistances(); alignLines.visible = pts.length > 0;
  }
  const sg = (v) => (v > 0 ? '+' : v < 0 ? '−' : '±') + fmt(Math.abs(r3(v)));
  cursorTip(e, `X ${sg(dx)}  Y ${sg(dy)}${Math.abs(dz) > 0.001 ? `  Z ${sg(dz)}` : ''} mm${guides.length ? '  · bündig' : ''}`);
  // Abstände zu den Nachbarn
  const b = d.box0.clone().translate(new V3(dx, dy, dz));
  const gaps = [];
  const best = [null, null, null, null];
  for (const { b: ob } of d.otherBoxes) {
    const yOver = ob.min.y < b.max.y && ob.max.y > b.min.y, xOver = ob.min.x < b.max.x && ob.max.x > b.min.x;
    if (yOver && ob.min.x >= b.max.x - 1e-6) { const g = ob.min.x - b.max.x; if (!best[0] || g < best[0].d) best[0] = { d: g, a: new V3(b.max.x, 0, 0), b: new V3(ob.min.x, 0, 0), ax: 0, ob }; }
    if (yOver && ob.max.x <= b.min.x + 1e-6) { const g = b.min.x - ob.max.x; if (!best[1] || g < best[1].d) best[1] = { d: g, a: new V3(ob.max.x, 0, 0), b: new V3(b.min.x, 0, 0), ax: 0, ob }; }
    if (xOver && ob.min.y >= b.max.y - 1e-6) { const g = ob.min.y - b.max.y; if (!best[2] || g < best[2].d) best[2] = { d: g, a: new V3(0, b.max.y, 0), b: new V3(0, ob.min.y, 0), ax: 1, ob }; }
    if (xOver && ob.max.y <= b.min.y + 1e-6) { const g = b.min.y - ob.max.y; if (!best[3] || g < best[3].d) best[3] = { d: g, a: new V3(0, ob.max.y, 0), b: new V3(0, b.min.y, 0), ax: 1, ob }; }
  }
  const pts = [];
  const z = b.min.z + 0.3;
  for (const g of best) {
    if (!g || g.d > 400) continue;
    const ob = g.ob;
    if (g.ax === 0) { const y = (Math.max(b.min.y, ob.min.y) + Math.min(b.max.y, ob.max.y)) / 2; g.a.y = g.b.y = y; }
    else { const x = (Math.max(b.min.x, ob.min.x) + Math.min(b.max.x, ob.max.x)) / 2; g.a.x = g.b.x = x; }
    g.a.z = g.b.z = z;
    pts.push(g.a, g.b);
    gaps.push({ d: g.d, mid: g.a.clone().add(g.b).multiplyScalar(0.5) });
  }
  gapLines.geometry.dispose();
  gapLines.geometry = new THREE.BufferGeometry().setFromPoints(pts);
  gapLines.visible = pts.length > 0;
  d.gaps = gaps;
}

// --- Griffe ziehen
function startHandleDrag(h, e) {
  const fr = selectionFrame();
  const snap = startSnapshot();
  const pos = new V3(), quat = new THREE.Quaternion(), scl = new V3();
  fr.M.decompose(pos, quat, scl);
  const F = new M4().compose(pos, quat, new V3(1, 1, 1));
  drag = { type: 'handle', handle: h, snap, fr, F, Fi: F.clone().invert(), center: pos, quat, moved: false, frameNow: fr };
  const ray = rayFrom(e).ray;
  if (h.kind === 'height' || h.kind === 'lift') {
    const axisW = h.kind === 'lift' ? new V3(0, 0, 1) : new V3(0, 0, 1).applyQuaternion(quat);
    drag.axisW = axisW;
    drag.startT = axisParam(ray, pos, axisW);
  } else if (h.kind === 'rot') {
    const axisW = new V3().setComponent(h.axis, 1).applyQuaternion(quat);
    drag.axisW = axisW;
    drag.plane = new THREE.Plane().setFromNormalAndCoplanarPoint(axisW, pos);
    const p = new V3(); ray.intersectPlane(drag.plane, p);
    drag.v0 = p.sub(pos).normalize();
  }
}
function axisParam(ray, origin, axis) {
  // Parameter t des Punkts auf der Achse, der dem Strahl am nächsten liegt
  const w0 = origin.clone().sub(ray.origin);
  const a = axis.dot(axis), b = axis.dot(ray.direction), c = ray.direction.dot(ray.direction);
  const d = axis.dot(w0), e2 = ray.direction.dot(w0);
  const den = a * c - b * b;
  if (Math.abs(den) < 1e-9) return 0;
  return (b * e2 - c * d) / den;
}
function updateHandleDrag(e) {
  const d = drag, h = d.handle, H0 = d.fr.H;
  const ray = rayFrom(e).ray;
  const minS = Math.max(0.1, doc.snap);
  let Tl = null, T = null;
  d.shift = e.shiftKey;
  if (h.kind === 'size') {
    const lo = ray.origin.clone().applyMatrix4(d.Fi);
    const ld = ray.direction.clone().transformDirection(d.Fi);
    if (Math.abs(ld.z) < 1e-6) return;
    const t = (-H0.z - lo.z) / ld.z; if (t < 0) return;
    const p = lo.addScaledVector(ld, t);
    const sc = new V3(1, 1, 1), c = new V3();
    for (const i of [0, 1]) {
      const s = h.s[i]; if (!s) continue;
      const Hi = H0.getComponent(i); if (Hi <= 0) continue;
      const q = -s * Hi;
      const ns = Math.max(minS, snapV((p.getComponent(i) - q) * s));
      sc.setComponent(i, ns / (2 * Hi));
    }
    if (e.shiftKey && h.corner) { const f = Math.max(sc.x, sc.y); sc.set(f, f, f); }
    for (const i of [0, 1, 2]) {
      const s = i === 2 ? 1 : h.s[i];
      if (!s) continue;
      const q = -s * H0.getComponent(i);
      c.setComponent(i, q * (1 - sc.getComponent(i)));
    }
    Tl = new M4().makeTranslation(c.x, c.y, c.z).multiply(new M4().makeScale(sc.x, sc.y, sc.z));
  } else if (h.kind === 'height') {
    const t = axisParam(ray, d.center, d.axisW);
    const nh = Math.max(minS, snapV(2 * H0.z + (t - d.startT)));
    const f = nh / (2 * H0.z);
    Tl = new M4().makeTranslation(0, 0, -H0.z * (1 - f)).multiply(new M4().makeScale(1, 1, f));
  } else if (h.kind === 'lift') {
    const t = axisParam(ray, d.center, d.axisW);
    T = new M4().makeTranslation(0, 0, snapV(t - d.startT));
  } else if (h.kind === 'rot') {
    const p = new V3(); if (!ray.intersectPlane(d.plane, p)) return;
    d.cursorWorld = p.clone();
    const v = p.sub(d.center).normalize();
    let ang = Math.atan2(new V3().crossVectors(d.v0, v).dot(d.axisW), d.v0.dot(v));
    const step = THREE.MathUtils.degToRad(e.shiftKey ? 1 : 15);
    ang = Math.round(ang / step) * step;
    d.angleDeg = THREE.MathUtils.radToDeg(ang);
    const c = d.center;
    T = new M4().makeTranslation(c.x, c.y, c.z).multiply(new M4().makeRotationAxis(d.axisW, ang)).multiply(new M4().makeTranslation(-c.x, -c.y, -c.z));
  }
  if (Tl) T = d.F.clone().multiply(Tl).multiply(d.Fi);
  d.T = T; d.moved = true;
  d.frameNow = { M: T.clone().multiply(d.fr.M), H: H0, local: d.fr.local };
  applyPreview(d.snap, T);
  if (h.kind === 'rot') cursorTip(e, `${fmt(r2(d.angleDeg || 0))}°`);
  else { const b = d.snap.box0 || boxOfMany(d.snap.members); const bb = b.clone().applyMatrix4(T).getSize(new V3()); cursorTip(e, `${fmt(r2(bb.x))} × ${fmt(r2(bb.y))} × ${fmt(r2(bb.z))} mm`); }
}


// ================================================================ Kanten und Ecken anklicken
let hoverEdge = null;   // { id, kind: 'edge'|'corner'|'cyl', key }
let edgeSel = null;     // { id, kind, keys: [] }
const edgeHL = new THREE.Group(); overlay.add(edgeHL);
const EDGE_TYPES_LABEL = { sharp: 'Scharf', round: 'Rund', chamfer: 'Fase' };

function edgeTarget() {
  const s = single();
  return s && (s.type === 'box' || s.type === 'cylinder') && !s.hidden ? s : null;
}
function boxEdgeEnds(o, key) {
  const H = o.size.map((v) => v / 2);
  const [iu, iv] = EDGE_UV[key[0]]; const iw = 3 - iu - iv;
  const a = [0, 0, 0];
  a[iu] = (key[1] === '+' ? 1 : -1) * H[iu]; a[iv] = (key[2] === '+' ? 1 : -1) * H[iv];
  const b = [...a]; a[iw] = -H[iw]; b[iw] = H[iw];
  return [new V3(...a), new V3(...b)];
}
function cornerPos(o, key) { return new V3(...[...key].map((c, i) => (c === '+' ? 1 : -1) * o.size[i] / 2)); }
// Kanten lassen sich auch an Teilen einer ausgewählten Gruppe greifen (z. B. nach dem Ziehen eines Bereichs)
function edgeCandidates() {
  const t = edgeTarget(); if (t) return [t];
  const gid = selGroup() || (selIds.size === 1 && objById([...selIds][0])?.groupId);
  if (!gid || !doc.groups[gid]) return [];
  return doc.objects.filter((o) => o.groupId === gid && !o.hole && !o.hidden && (o.type === 'box' || o.type === 'cylinder'));
}
function pickEdge(e) {
  if (tool !== 'select' || showResult || drag) return null;
  const cands = edgeCandidates(); if (!cands.length) return null;
  const meshes = cands.map((c) => views.get(c.id)?.mesh).filter(Boolean);
  const hit = rayFrom(e).intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const o = objById(hit.object.userData.id); if (!o) return null;
  const inv = objectMatrix(o).invert();
  const lp = hit.point.clone().applyMatrix4(inv);
  const tol = wppAt(hit.point) * (touchUI ? 26 : 15);
  if (o.type === 'box') {
    const es = edgeSpecs(o), cs = cornerSpecs(o);
    let best = null;
    for (const k of CORNER_KEYS) {
      const d = lp.distanceTo(cornerPos(o, k));
      const adj = Math.max(cs[k] || 0, ...['x', 'y', 'z'].map((ax) => { const [iu, iv] = EDGE_UV[ax]; return es[ax + k[iu] + k[iv]]?.r || 0; }));
      if (d < tol * 1.6 + adj * 0.75 && (!best || d < best.d)) best = { d, kind: 'corner', key: k };
    }
    if (best) return { id: o.id, kind: best.kind, key: best.key };
    const seg = new THREE.Line3(); const tmp = new V3();
    for (const k of EDGE_KEYS) {
      const [a, b] = boxEdgeEnds(o, k);
      seg.set(a, b); seg.closestPointToPoint(lp, true, tmp);
      const d = tmp.distanceTo(lp);
      if (d < tol + (es[k]?.r || 0) * 1.1 && (!best || d < best.d)) best = { d, kind: 'edge', key: k };
    }
    return best ? { id: o.id, kind: 'edge', key: best.key } : null;
  }
  // Zylinder: Ober- oder Unterkante
  const rx = o.size[0] / 2, ry = o.size[1] / 2, h = o.size[2] / 2;
  const rn = Math.hypot(lp.x / rx, lp.y / ry);
  const radial = Math.abs(rn - 1) * Math.min(rx, ry);
  const ce = cylEdgeSpecs(o);
  for (const [key, z, spec] of [['top', h, ce.top], ['bottom', -h, ce.bottom]]) {
    const d = Math.hypot(radial, Math.abs(lp.z - z));
    if (d < tol + (spec?.r || 0) * 1.1) return { id: o.id, kind: 'cyl', key };
  }
  return null;
}
function selectEdge(h, add) {
  if (!edgeTarget() || edgeTarget().id !== h.id) { focusMember(h.id); add = false; }
  if (add && edgeSel && edgeSel.id === h.id && edgeSel.kind === h.kind) {
    const i = edgeSel.keys.indexOf(h.key);
    if (i >= 0) edgeSel.keys.splice(i, 1); else edgeSel.keys.push(h.key);
    if (!edgeSel.keys.length) edgeSel = null;
  } else edgeSel = { id: h.id, kind: h.kind, keys: [h.key] };
  renderEdgePanel(); requestRender();
}
function clearEdgeSel() { if (edgeSel) { edgeSel = null; renderEdgePanel(); requestRender(); } }

// wirksame Einstellung einer Kante oder Ecke
function edgeSpecOf(o, kind, key) {
  if (kind === 'edge') return edgeSpecs(o)[key] || { t: 'sharp', r: 0 };
  if (kind === 'corner') { const r = cornerSpecs(o)[key]; return r ? { t: 'round', r } : { t: 'sharp', r: 0 }; }
  return cylEdgeSpecs(o)[key] || { t: 'sharp', r: 0 };
}
function edgeLimit(o, kind, keys) {
  const H = o.size.map((v) => v / 2);
  if (o.type === 'cylinder') return Math.min(Math.min(H[0], H[1]), H[2] * (keys.length > 1 ? 1 : 2));
  if (kind === 'corner') return Math.min(...H);
  return Math.min(...keys.map((k) => { const [iu, iv] = EDGE_UV[k[0]]; return Math.min(H[iu], H[iv]); }));
}
function setEdgeSpec(o, kind, keys, spec) {
  if (kind === 'cyl') {
    for (const k of keys) o[k === 'top' ? 'edgeTop' : 'edgeBottom'] = spec.t === 'sharp' ? { t: 'sharp', r: 0 } : { t: spec.t, r: spec.r };
    return;
  }
  if (kind === 'corner') {
    o.corners = { ...(o.corners || {}) }; o.edges = { ...(o.edges || {}) };
    for (const k of keys) {
      o.corners[k] = spec.t === 'sharp' ? 0 : spec.r;
      // eine runde Ecke braucht runde Nachbarkanten mit demselben Radius
      if (spec.t !== 'sharp') {
        for (const ax of ['x', 'y', 'z']) {
          const [iu, iv] = EDGE_UV[ax];
          const ek = ax + k[iu] + k[iv];
          o.edges[ek] = { t: 'round', r: spec.r };
        }
      }
    }
    return;
  }
  o.edges = { ...(o.edges || {}) };
  for (const k of keys) {
    o.edges[k] = spec.t === 'sharp' ? { t: 'sharp', r: 0 } : { t: spec.t, r: spec.r };
    // Ecken an einer geschärften oder gefasten Kante dürfen nicht kugelig bleiben
    if (spec.t !== 'round' && o.corners) for (const c of CORNER_KEYS) {
      const [iu, iv] = EDGE_UV[k[0]];
      if (c[iu] === k[1] && c[iv] === k[2]) o.corners[c] = 0;
    }
  }
}
function edgeTitle(sel) {
  const n = sel.keys.length;
  if (sel.kind === 'corner') return n > 1 ? `${n} Ecken` : 'Ecke';
  if (sel.kind === 'cyl') return n > 1 ? 'Ober- und Unterkante' : sel.keys[0] === 'top' ? 'Oberkante' : 'Unterkante';
  return n > 1 ? `${n} Kanten` : 'Kante';
}
function renderEdgePanel() {
  const el = $('#edgePanel');
  const o = edgeSel && objById(edgeSel.id);
  if (!o || !edgeTarget() || edgeTarget().id !== o.id) { edgeSel = null; el.hidden = true; return; }
  const { kind, keys } = edgeSel;
  const cur = edgeSpecOf(o, kind, keys[0]);
  const lim = Math.max(0.1, Math.floor(edgeLimit(o, kind, keys) * 10) / 10);
  const types = kind === 'corner' ? ['sharp', 'round'] : ['sharp', 'round', 'chamfer'];
  const quick = kind === 'edge'
    ? `<div class="ep-quick"><span>Gleich setzen:</span><button data-eq="dir">diese Richtung</button><button data-eq="top">oben</button><button data-eq="bottom">unten</button><button data-eq="all">alle</button></div>`
    : kind === 'corner' ? '<div class="ep-quick"><span>Gleich setzen:</span><button data-eq="corners">alle Ecken</button></div>'
      : '<div class="ep-quick"><span>Gleich setzen:</span><button data-eq="both">oben und unten</button></div>';
  el.innerHTML = `<div class="fp-title">${edgeTitle(edgeSel)} <button class="ep-close" title="Schließen (Esc)">×</button></div>
    <div class="seg small full" id="epType">${types.map((t) => `<button data-t="${t}" class="${cur.t === t ? 'on' : ''}">${t === 'round' && kind === 'corner' ? 'Abrunden' : EDGE_TYPES_LABEL[t]}</button>`).join('')}</div>
    <div class="ep-row" ${cur.t === 'sharp' ? 'style="opacity:.45;pointer-events:none"' : ''}>
      <input type="range" id="epRange" min="0.1" max="${lim}" step="0.1" value="${Math.min(cur.r || Math.min(1, lim), lim)}">
      <span class="unit"><input id="epVal" inputmode="decimal" value="${fmt(Math.min(cur.r || Math.min(1, lim), lim))}"><i>mm</i></span>
    </div>
    ${quick}
    <p class="hint">${touchUI ? 'Mit „Mehrfach“ oben weitere' : 'Umschalt+Klick wählt weitere'} ${kind === 'corner' ? 'Ecken' : 'Kanten'} ${touchUI ? 'antippen' : 'dazu'}.</p>`;
  el.hidden = false;
  const apply = (commit) => {
    const t = $('#epType .on')?.dataset.t || 'sharp';
    const rr = Math.min(lim, Math.max(0.1, parseNum($('#epVal').value) || 1));
    setEdgeSpec(o, kind, edgeSel.keys, { t, r: r3(rr) });
    if (commit) afterDocChange(); else syncScene();
  };
  el.querySelector('.ep-close').onclick = clearEdgeSel;
  el.querySelectorAll('#epType button').forEach((b) => { b.onclick = () => { el.querySelectorAll('#epType button').forEach((x) => x.classList.toggle('on', x === b)); apply(true); renderEdgePanel(); }; });
  const rng = $('#epRange'), val = $('#epVal');
  rng.oninput = () => { val.value = fmt(Number(rng.value)); apply(false); };
  rng.onchange = () => apply(true);
  val.onchange = () => { rng.value = String(parseNum(val.value) || 1); apply(true); };
  val.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { rng.value = String(parseNum(val.value) || 1); apply(true); } };
  el.querySelectorAll('[data-eq]').forEach((b) => {
    b.onclick = () => {
      const q = b.dataset.eq;
      if (q === 'corners') edgeSel.keys = [...CORNER_KEYS];
      else if (q === 'both') edgeSel.keys = ['top', 'bottom'];
      else if (q === 'all') edgeSel.keys = [...EDGE_KEYS];
      else if (q === 'dir') edgeSel.keys = EDGE_KEYS.filter((k) => k[0] === keys[0][0]);
      else if (q === 'top' || q === 'bottom') {
        const sg = q === 'top' ? '+' : '-';
        edgeSel.keys = EDGE_KEYS.filter((k) => (k[0] === 'x' && k[2] === sg) || (k[0] === 'y' && k[1] === sg));
      }
      apply(true); renderEdgePanel(); requestRender();
    };
  });
}
// Hervorhebung zeichnen (wird bei jedem Bild neu aufgebaut)
const hlMatSel = new THREE.MeshBasicMaterial({ color: 0x1f6feb, depthTest: false, transparent: true, opacity: 0.95 });
const hlMatHover = new THREE.MeshBasicMaterial({ color: 0xf08a24, depthTest: false, transparent: true, opacity: 0.95 });
function updateEdgeHighlights() {
  for (const c of edgeHL.children) c.geometry.dispose();
  edgeHL.clear();
  if (tool !== 'select' || showResult || (drag && drag.type !== 'none')) return;
  const add = (h, mat) => {
    const o = objById(h.id); if (!o) return;
    const M = objectMatrix(o);
    const k = wppAt(new V3().setFromMatrixPosition(M));
    if (h.kind === 'corner') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(k * 6, 16, 12), mat);
      m.position.copy(cornerPos(o, h.key).applyMatrix4(M)); m.renderOrder = 12; edgeHL.add(m);
    } else if (h.kind === 'edge') {
      const [a, b] = boxEdgeEnds(o, h.key);
      const curve = new THREE.LineCurve3(a.applyMatrix4(M), b.applyMatrix4(M));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 1, k * 2.4, 6, false), mat); m.renderOrder = 12; edgeHL.add(m);
    } else {
      const z = (h.key === 'top' ? 1 : -1) * o.size[2] / 2;
      const pts = []; for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; pts.push(new V3(Math.cos(t) * o.size[0] / 2, Math.sin(t) * o.size[1] / 2, z).applyMatrix4(M)); }
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 64, k * 2.4, 6, true), mat); m.renderOrder = 12; edgeHL.add(m);
    }
  };
  if (edgeSel && edgeTarget()?.id === edgeSel.id) for (const key of edgeSel.keys) add({ id: edgeSel.id, kind: edgeSel.kind, key }, hlMatSel);
  if (hoverEdge && edgeCandidates().some((c) => c.id === hoverEdge.id) && !(edgeSel && edgeSel.id === hoverEdge.id && edgeSel.kind === hoverEdge.kind && edgeSel.keys.includes(hoverEdge.key))) add(hoverEdge, hlMatHover);
}

// ================================================================ Bohren per Klick
function drillHit(e) {
  if (!resultMesh) return null;
  const hit = rayFrom(e).intersectObject(resultMesh, false)[0];
  if (!hit) return null;
  const n = worldNormal(hit);
  const p = hit.point.clone();
  // Auf geraden Flächen die Mitte ins Raster legen
  const ax = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
  const main = ax.indexOf(Math.max(...ax));
  if (ax[main] > 0.999) for (let i = 0; i < 3; i++) if (i !== main) p.setComponent(i, snapV(p.getComponent(i)));
  return { p, n };
}
function drillParams() {
  const preset = $('#drillPreset').value;
  const P = DRILL_PRESETS.find((x) => x.key === preset);
  const dia = P?.d || parseNum($('#drillDia').value) || 5;
  const dv = $('#drillDepth').value.trim();
  const depth = dv ? parseNum(dv) : null;
  return { preset, dia, depth: Number.isFinite(depth) ? depth : null };
}
function drillHover(e) {
  const h = drillHit(e);
  drillRing.visible = !!h;
  if (h) {
    const { dia } = drillParams();
    drillRing.position.copy(h.p).addScaledVector(h.n, 0.05);
    drillRing.quaternion.setFromUnitVectors(new V3(0, 0, 1), h.n);
    drillRing.scale.setScalar(dia / 2);
  }
  requestRender();
}
function drillClick(e) {
  const h = drillHit(e); if (!h) return;
  const name = drillAt(h.p, h.n, drillParams());
  toast(`${name} gesetzt`);
}
function drillAt(p, n, { preset, dia, depth }) {
  const h = { p, n };
  let thickness = 10;
  if (!resultMesh) { clearTimeout(recomputeTimer); recompute(); }
  if (!resultMesh) throw new Error('Kein Körper zum Bohren vorhanden');
  const r = new THREE.Raycaster(h.p.clone().addScaledVector(h.n, -0.01), h.n.clone().negate());
  resultMesh.material.side = THREE.DoubleSide;
  const hits = r.intersectObject(resultMesh, false);
  resultMesh.material.side = THREE.FrontSide;
  if (hits.length) thickness = hits[0].distance;
  const objs = drillObjects({ point: h.p, normal: h.n, dia, depth, preset, thickness });
  let gid = null;
  if (objs.length > 1) {
    gid = 'g' + doc.nextId++;
    doc.groups[gid] = { id: gid, name: objs[0].name, hole: true, color: '#5c6b7a' };
  }
  const ids = [];
  for (const o of objs) { const obj = { id: doc.nextId++, color: '#5c6b7a', ...o }; if (gid) obj.groupId = gid; doc.objects.push(obj); ids.push(obj.id); }
  selIds = new Set(ids);
  afterDocChange();
  return objs[0].name;
}
function setTool(t) {
  tool = t;
  $$('#toolSeg button').forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
  $('#drillPanel').hidden = t !== 'drill';
  $('#measPanel').hidden = t !== 'measure';
  $('#pullPanel').hidden = t !== 'pull';
  $('#placePanel').hidden = t !== 'place';
  $('#facePanel').hidden = t !== 'faces';
  if (t !== 'faces' && face.pick) leaveFaceMode();
  if (t !== 'place') { placeGhost.visible = false; place.key = null; }
  document.body.classList.toggle('tool-active', t !== 'select');
  if (t !== 'pull') pullReset(); else pullPanel();
  drillRing.visible = false;
  if (t !== 'measure') clearMeasure();
  else if (!resultMesh) { clearTimeout(recomputeTimer); recompute(); }
  canvas.style.cursor = t === 'drill' || t === 'measure' || t === 'pull' || t === 'place' ? 'crosshair' : t === 'faces' ? 'pointer' : '';
  requestRender();
}

// ================================================================ Bearbeiten
// freien Platz neben vorhandenen Körpern suchen
function placeFree(x, y, size) {
  const boxes = doc.objects.filter((o) => !o.hidden).map((o) => boxOf(o));
  const hw = size[0] / 2 + 3, hd = size[1] / 2 + 3;
  const free = (px, py) => !boxes.some((b) => px - hw < b.max.x && px + hw > b.min.x && py - hd < b.max.y && py + hd > b.min.y);
  if (free(x, y)) return [x, y];
  const step = Math.max(5, snapV(Math.max(size[0], size[1]) / 2 + 5));
  for (let r = 1; r <= 14; r++) {
    for (let i = -r; i <= r; i++) for (const [dx, dy] of [[i, -r], [i, r], [-r, i], [r, i]]) {
      const px = snapV(x + dx * step), py = snapV(y + dy * step);
      if (free(px, py)) return [px, py];
    }
  }
  return [x + 10, y + 10];
}
function addShape(key, opts = {}) {
  const hDef = HOLES.find((x) => x.key === key);
  const def = hDef || SHAPES[key];
  const type = def.type || key;
  const hole = !!hDef;
  const size = opts.size ? [...opts.size] : [...def.size];
  const count = doc.objects.filter((o) => o.type === type && !!o.hole === hole).length + 1;
  let x = opts.at ? opts.at[0] : controls.target.x, y = opts.at ? opts.at[1] : controls.target.y;
  x = snapV(x); y = snapV(y);
  if (!opts.at) [x, y] = placeFree(x, y, size);
  const baseZ = opts.at?.[2] ?? 0;
  const o = {
    id: doc.nextId++, type, name: `${hole ? (type === 'text' ? 'Gravur' : type === 'thread' ? 'Innengewinde' : 'Bohrung') : def.label} ${count}`,
    hole, size, pos: [x, y, r3(baseZ + size[2] / 2)], rot: [0, 0, 0],
    color: COLORS[(doc.nextId - 2) % COLORS.length], ...(def.extra || {}),
  };
  if (ROUND_TYPES.has(type)) o.segments = def.segments || 64;
  if (type === 'text') o.size[0] = r3(o.size[1] * textAspect(o.text, o.font));
  doc.objects.push(o);
  selIds = new Set([o.id]);
  afterDocChange();
}
function deleteSelection() {
  if (!selIds.size) return;
  doc.objects = doc.objects.filter((o) => !selIds.has(o.id));
  cleanGroups(); selIds = new Set(); afterDocChange();
}
function cleanGroups() {
  for (const gid of Object.keys(doc.groups)) if (!doc.objects.some((o) => o.groupId === gid)) delete doc.groups[gid];
}
function cloneObjects(objs, offset) {
  const gmap = new Map(); const newIds = [];
  for (const o of objs) {
    const c = JSON.parse(JSON.stringify(o));
    c.id = doc.nextId++; c.pos[0] = r3(c.pos[0] + offset); c.pos[1] = r3(c.pos[1] + offset);
    if (o.groupId && doc.groups[o.groupId]) {
      if (!gmap.has(o.groupId)) {
        const ng = 'g' + doc.nextId++;
        doc.groups[ng] = { ...doc.groups[o.groupId], id: ng, name: doc.groups[o.groupId].name + ' Kopie' };
        gmap.set(o.groupId, ng);
      }
      c.groupId = gmap.get(o.groupId);
    } else { delete c.groupId; if (offset) c.name = o.name + ' Kopie'; }
    doc.objects.push(c); newIds.push(c.id);
  }
  return newIds;
}
function duplicateSelection(offset = 10) {
  const objs = selected(); if (!objs.length) return;
  selIds = new Set(cloneObjects(objs, offset));
  afterDocChange();
}
function copySelection() { const objs = selected(); if (objs.length) { clipboard = { objects: JSON.parse(JSON.stringify(objs)), groups: JSON.parse(JSON.stringify(doc.groups)) }; toast(`${objs.length} kopiert`); } }
function pasteClipboard() {
  if (!clipboard) return;
  for (const [k, g] of Object.entries(clipboard.groups)) if (!doc.groups[k]) doc.groups[k] = g;
  selIds = new Set(cloneObjects(clipboard.objects, 10));
  clipboard.objects.forEach((o) => { o.pos[0] += 10; o.pos[1] += 10; });
  cleanGroups(); afterDocChange();
}
function dropSelection() {
  const objs = selected(); if (!objs.length) return;
  const b = boxOfMany(objs);
  for (const o of objs) o.pos[2] = r3(o.pos[2] - b.min.z);
  afterDocChange();
}
function nudge(dx, dy, dz) {
  const objs = selected(); if (!objs.length) return;
  for (const o of objs) { o.pos[0] = r3(o.pos[0] + dx); o.pos[1] = r3(o.pos[1] + dy); o.pos[2] = r3(o.pos[2] + dz); }
  afterDocChange();
}
function alignSelection(axis, mode) {
  const items = selItems(); if (items.length < 2) { toast('Zum Ausrichten mindestens zwei Teile wählen'); return; }
  const all = boxOfMany(items.flat());
  const target = mode === 'min' ? all.min.getComponent(axis) : mode === 'max' ? all.max.getComponent(axis) : (all.min.getComponent(axis) + all.max.getComponent(axis)) / 2;
  for (const it of items) {
    const b = boxOfMany(it);
    const cur = mode === 'min' ? b.min.getComponent(axis) : mode === 'max' ? b.max.getComponent(axis) : (b.min.getComponent(axis) + b.max.getComponent(axis)) / 2;
    const d = target - cur;
    for (const o of it) o.pos[axis] = r3(o.pos[axis] + d);
  }
  afterDocChange();
}
function groupSelection() {
  const objs = selected(); if (objs.length < 2) { toast('Zum Gruppieren mindestens zwei Teile wählen'); return; }
  const gid = 'g' + doc.nextId++;
  const n = Object.keys(doc.groups).length + 1;
  const firstSolid = objs.find((o) => !o.hole);
  doc.groups[gid] = { id: gid, name: `Gruppe ${n}`, hole: !firstSolid, color: firstSolid?.color || '#5c6b7a' };
  for (const o of objs) o.groupId = gid;
  cleanGroups(); afterDocChange();
}
function ungroupSelection() {
  const gid = selGroup(); if (!gid) return;
  const G = doc.groups[gid];
  for (const o of doc.objects) if (o.groupId === gid) {
    delete o.groupId;
    // Gruppe als Bohrung: Volumen der Gruppe werden zu Bohrungen
    if (G.hole) o.hole = true;
  }
  delete doc.groups[gid];
  afterDocChange();
}
function afterDocChange(fromHistory = false) {
  syncScene(); renderInspector(); renderList(); renderSheetForm(); renderPrintForm();
  if (!$('#varList').contains(document.activeElement)) renderVars();
  renderDimList();
  if (edgeSel && !$('#edgePanel').contains(document.activeElement)) renderEdgePanel();
  if (!fromHistory) commit(); else updateTitle();
  scheduleRecompute();
  projectAutosave();
}

// ================================================================ Kamera
function modelBox() {
  const b = new THREE.Box3();
  for (const o of doc.objects) if (!o.hidden) b.union(boxOf(o));
  if (b.isEmpty()) b.set(new V3(-40, -40, 0), new V3(40, 40, 30));
  return b;
}
function setView(name) {
  const b = modelBox();
  const c = b.getCenter(new V3());
  const r = Math.max(b.getSize(new V3()).length() / 2, 12);
  const vf = THREE.MathUtils.degToRad(camera.fov / 2);
  const hf = Math.atan(Math.tan(vf) * camera.aspect);
  const dist = r / Math.sin(Math.min(vf, hf)) * 1.3;
  const dirs = { iso: [0.85, -1, 0.85], front: [0, -1, 0], top: [0, -0.0001, 1], left: [-1, 0, 0], right: [1, 0, 0] };
  let d = Array.isArray(name) ? name : dirs[name];
  if (!d) d = camera.position.clone().sub(controls.target).normalize().toArray();
  const dir = new V3(...d).normalize();
  if (Math.abs(dir.z) > 0.9999) dir.set(0, -0.0001 * Math.sign(dir.z || 1), Math.sign(dir.z)).normalize();
  controls.target.copy(c);
  camera.position.copy(c).addScaledVector(dir, dist);
  camera.near = Math.max(0.1, dist / 200); camera.far = dist * 50; camera.updateProjectionMatrix();
  controls.update(); requestRender();
}

// ================================================================ Palette & Inspektor
function buildPalette() {
  const make = (key, label, icon, hole) => {
    const b = document.createElement('button');
    b.className = 'shape' + (hole ? ' hole' : '');
    b.dataset.tip = hole ? 'hole-' + key : key;
    b.draggable = true;
    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg><span>${label}</span>`;
    b.title = label + (hole ? ' (Bohrung)' : ''); b.setAttribute('aria-label', b.title);
    b.addEventListener('click', () => { closeFly(); startPlace(key); });
    b.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/formwerk', key));
    return b;
  };
  for (const [k, s] of Object.entries(SHAPES)) $('#shapeList').appendChild(make(k, s.label, ICONS[k], false));
  for (const h of HOLES) $('#holeList').appendChild(make(h.key, h.label, ICONS[h.type], true));
  const cr = $('#colorRow');
  for (const c of COLORS) {
    const b = document.createElement('button');
    b.className = 'swatch'; b.style.background = c; b.dataset.color = c; b.title = c;
    cr.appendChild(b);
  }
  const lab = document.createElement('label');
  lab.className = 'swatch custom'; lab.title = 'Eigene Farbe';
  lab.innerHTML = '<input type="color" id="customColor">';
  cr.appendChild(lab);
  $('#fontSeg').innerHTML = Object.entries(FONTS).map(([k, f]) => `<button data-font="${k}">${f.label}</button>`).join('');
  $('#drillPreset').innerHTML = DRILL_PRESETS.map((p) => `<option value="${p.key}">${p.label}</option>`).join('');
  $('#bedSel').innerHTML = Object.entries(BEDS).map(([k, b]) => `<option value="${k}">${b.label}</option>`).join('');
}
$('#pane3d').addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('drop-target'); });
$('#pane3d').addEventListener('dragleave', () => document.body.classList.remove('drop-target'));
$('#pane3d').addEventListener('drop', (e) => {
  e.preventDefault(); document.body.classList.remove('drop-target');
  const key = e.dataTransfer.getData('text/formwerk'); if (!key) return;
  const rc = rayFrom(e);
  const hit = rc.intersectObjects(pickTargets({ solidsOnly: true }), false)[0];
  if (hit && worldNormal(hit).z > 0.6) { addShape(key, { at: [hit.point.x, hit.point.y, hit.point.z] }); return; }
  const p = new V3();
  if (rc.ray.intersectPlane(groundPlane, p)) addShape(key, { at: [p.x, p.y, 0] });
});

function fillInputs(map) {
  const s = single();
  for (const [f, v] of Object.entries(map)) {
    const inp = document.querySelector(`#objForm input[data-f="${f}"]`);
    if (!inp || document.activeElement === inp) continue;
    const ex = s?.expr?.[f];
    inp.value = ex ?? (typeof v === 'number' ? fmt(v) : v);
    inp.classList.toggle('has-expr', !!ex);
    inp.title = ex ? `${ex} = ${typeof v === 'number' ? fmt(v) : v}` : '';
  }
}
function renderInspector() {
  const objs = selected();
  const s = single();
  const gid = selGroup();
  $('#objEmpty').hidden = objs.length > 0; $('#objForm').hidden = !objs.length; $('#objActs').hidden = !objs.length;
  {
    const c1 = objs.length === 1 && objs[0].cad ? objs[0] : null;
    $('#cadRow').hidden = !c1;
    if (c1) $('#cadInfo').textContent = c1.cad.faces ? `${c1.cad.faces.length} Flächen, aus ${c1.mesh?.src === 'iges' ? 'IGES' : 'STEP'}` : `aus ${c1.cad.ext === 'igs' ? 'IGES' : 'STEP'}, noch nicht geöffnet`;
  }
  if (!objs.length) { $('#objTitle').textContent = 'Objekt'; return; }
  const multi = !s;
  $('#objTitle').textContent = s ? (memberFocus === s.id && s.groupId ? `Teil von „${doc.groups[s.groupId]?.name}“` : 'Objekt') : gid ? 'Gruppe' : `${selItems().length} Teile ausgewählt`;
  const nameInp = $('#objForm input[data-f="name"]');
  nameInp.hidden = !s && !gid;
  const isHole = s ? !!s.hole : gid ? !!doc.groups[gid].hole : objs.every((o) => o.hole);
  $$('#holeSeg button').forEach((b) => b.classList.toggle('on', (b.dataset.hole === '1') === isHole));
  const color = s ? s.color : gid ? doc.groups[gid].color : objs.find((o) => !o.hole)?.color;
  $('#colorRow').style.display = isHole ? 'none' : 'flex';
  $$('#colorRow .swatch').forEach((b) => b.classList.toggle('on', b.dataset.color === color));
  $('#textGroup').hidden = !(s && s.type === 'text');
  $$('#fontSeg button').forEach((b) => b.classList.toggle('on', s && b.dataset.font === (s.font || 'helvetiker')));
  const round = s && ROUND_TYPES.has(s.type);
  $('#diaGroup').hidden = !round || Math.abs(s.size[0] - s.size[1]) > 1e-9;
  $('#edgeGroup').hidden = !(s && (s.type === 'box' || s.type === 'cylinder'));
  $('#alignGroup').hidden = selItems().length < 2;
  $('#moreGroup').hidden = multi;
  $('#segGroup').hidden = !round;
  $('#wallGroup').hidden = !(s && s.type === 'tube');
  $('#holeOpts').hidden = !(s && s.hole);
  $('#tearRow').style.display = s && s.type === 'cylinder' ? '' : 'none';
  if (s) { $('#noFitChk').checked = !!s.noFit; $('#tearChk').checked = !!s.teardrop; }
  $('#shellGroup').hidden = !(s && !s.hole && SHELL_TYPES.has(s.type));
  if (s && !s.hole && SHELL_TYPES.has(s.type)) {
    const sh = s.shell;
    $('#shellChk').checked = !!sh;
    $('#shellOpts').hidden = !sh;
    const open = s.type === 'sphere' ? 'none' : sh?.open || 'top';
    document.querySelectorAll('#shellOpen button').forEach((b) => {
      b.classList.toggle('on', b.dataset.open === open);
      b.disabled = (s.type === 'sphere' && b.dataset.open !== 'none') || (s.type === 'cone' && b.dataset.open === 'top');
    });
    if (document.activeElement !== $('#shellWall')) $('#shellWall').value = fmt(sh?.wall || 2);
    const mx = Math.max(0.5, Math.floor(Math.min(...s.size.slice(0, 2)) / 2 * 10 - 2) / 10);
    $('#shellRange').max = String(mx); if (document.activeElement !== $('#shellRange')) $('#shellRange').value = String(sh?.wall || 2);
    $('#btnLid').hidden = !(s.type === 'box' || s.type === 'cylinder');
  }
  renderSurface(s);
  $('#sketchGroup').hidden = !(s && s.sketch);
  $('#threadGroup').hidden = !(s && s.type === 'thread');
  if (s && s.type === 'thread') {
    const d = Math.min(s.size[0], s.size[1]);
    const opts = ISO_COARSE.map(([dd]) => `<option value="${dd}">M${fmt(dd)}</option>`);
    const known = ISO_COARSE.some(([dd]) => Math.abs(dd - d) < 1e-6);
    $('#threadSize').innerHTML = (known ? '' : `<option value="">Ø ${fmt(d)} (frei)</option>`) + opts.join('');
    $('#threadSize').value = known ? String(ISO_COARSE.find(([dd]) => Math.abs(dd - d) < 1e-6)[0]) : '';
    fillInputs({ pitch: s.pitch || coarsePitch(d) });
    $('#lhChk').checked = !!s.leftHand;
  }
  $('#lipRow').style.display = s && s.hole && (s.type === 'box' || s.type === 'cylinder') ? '' : 'none';
  if (s && s.hole) {
    const lt = s.lip?.t && s.lip.r > 0 ? s.lip.t : 'sharp';
    document.querySelectorAll('#lipType button').forEach((b) => b.classList.toggle('on', b.dataset.lip === lt));
    if (document.activeElement !== $('#lipR')) $('#lipR').value = fmt(s.lip?.r || 1);
  }
  $('#reliefGroup').hidden = !(s && s.type === 'relief');
  if (s && s.type === 'relief') fillInputs({ minT: s.minT ?? 0.8 });
  $('#btnGroup').hidden = !(selItems().length >= 2);
  $('#btnUngroup').hidden = !gid;
  $('#groupActions').hidden = $('#btnGroup').hidden && $('#btnUngroup').hidden;
  $('#posLabel').textContent = 'Position (Mitte X/Y, Unterkante Z)';
  if (s) {
    fillInputs({
      name: s.name, dia: s.size[0], text: s.text ?? '',
      'size.0': s.size[0], 'size.1': s.size[1], 'size.2': s.size[2],
      'pos.0': s.pos[0], 'pos.1': s.pos[1], 'pos.2': boxOf(s).min.z,
      'rot.0': s.rot[0], 'rot.1': s.rot[1], 'rot.2': s.rot[2],
      segments: s.segments ?? '', wall: s.wall ?? '',
    });
    if (s.type === 'box' || s.type === 'cylinder') {
      const cyl = s.type === 'cylinder';
      const modes = cyl ? [['all', 'Oben + unten'], ['top', 'Oben'], ['bottom', 'Unten']] : [['all', 'Alle'], ['vertical', 'Nur senkrecht']];
      const want = modes.map((m) => m[0]).join();
      if ($('#edgeModeSeg').dataset.modes !== want) { $('#edgeModeSeg').innerHTML = modes.map(([k, l]) => `<button data-em="${k}">${l}</button>`).join(''); $('#edgeModeSeg').dataset.modes = want; }
      const r = Math.min(s.size[0], s.size[1]) / 2;
      const lim = cyl ? Math.min(r, (s.edgeMode || 'all') === 'all' ? s.size[2] / 2 : s.size[2]) : s.edgeMode === 'vertical' ? r : Math.min(...s.size) / 2;
      const rng = $('#edgeRange'); rng.step = lim < 5 ? '0.1' : '0.5'; rng.max = String(Math.max(0.5, Math.floor(lim * 10) / 10)); rng.value = String(s.round || 0);
      $('#edgeVal').textContent = s.round ? `${fmt(s.round)} mm` : 'scharf';
      $$('#edgeTypeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.et === (s.edgeType || 'round')));
      $$('#edgeModeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.em === (cyl && s.edgeMode === 'vertical' ? 'all' : s.edgeMode || 'all')));
    }
  } else {
    const b = boxOfMany(objs); const c = b.getCenter(new V3()); const z = b.getSize(new V3());
    fillInputs({ name: gid ? doc.groups[gid].name : '', 'size.0': z.x, 'size.1': z.y, 'size.2': z.z, 'pos.0': c.x, 'pos.1': c.y, 'pos.2': b.min.z });
  }
}
function applyField(f, raw) {
  const s = single();
  const gid = selGroup();
  if (f === 'name') {
    if (s) s.name = raw.trim() || s.name; else if (gid) doc.groups[gid].name = raw.trim() || doc.groups[gid].name;
    afterDocChange(); renderList(); return;
  }
  if (f === 'text') {
    if (!s) return;
    s.text = raw || 'Text';
    s.size[0] = r3(s.size[1] * textAspect(s.text, s.font));
    afterDocChange(); return;
  }
  const v = parseNum(raw);
  if (!Number.isFinite(v)) { renderInspector(); return; }
  if (!s) {
    const [k, i] = f.split('.'); const idx = Number(i);
    if (k === 'size') { setFrameSize(idx, String(v)); return; }
    if (k === 'pos') {
      const b = boxOfMany(selected()); const c = b.getCenter(new V3());
      const cur = idx === 2 ? b.min.z : c.getComponent(idx);
      const d = new V3().setComponent(idx, v - cur);
      transformSelection(new M4().makeTranslation(d.x, d.y, d.z));
    }
    return;
  }
  const o = s;
  o.expr = { ...(o.expr || {}) };
  if (hasVar(raw)) o.expr[f] = String(raw).trim(); else delete o.expr[f];
  if (!Object.keys(o.expr).length) delete o.expr;
  applyNumeric(o, f, v);
  afterDocChange();
}
// Zahlenwert in ein Objekt schreiben (ohne Speichern), Unterkante bleibt bei Größenänderungen
function applyNumeric(o, f, v, noLock = false) {
  const keepBottom = f === 'dia' || f.startsWith('size.');
  const minZ0 = keepBottom ? boxOf(o).min.z : null;
  if (f === 'dia') {
    if (o.type === 'thread' && o.pitch && Math.abs(o.pitch - coarsePitch(o.size[0])) < 1e-6) o.pitch = coarsePitch(v);
    o.size[0] = o.size[1] = Math.max(0.01, r3(v));
  }
  else if (f === 'segments') o.segments = Math.min(256, Math.max(3, Math.round(v)));
  else if (f === 'wall') o.wall = Math.max(0.05, r3(v));
  else if (f === 'pitch') o.pitch = Math.min(Math.min(o.size[0], o.size[1]) / 2, Math.max(0.2, r3(v)));
  else if (f === 'minT') o.minT = Math.min(o.size[2], Math.max(0.2, r3(v)));
  else {
    const [k, i] = f.split('.'); const idx = Number(i);
    if (k === 'size') {
      const nv = Math.max(0.01, r3(v));
      if (((!noLock && $('#lockChk').checked) || o.type === 'text') && o.size[idx] > 0) {
        const factor = nv / o.size[idx];
        o.size = o.size.map((x, j) => (o.type === 'text' && j === 2 && !$('#lockChk').checked ? x : r3(x * factor)));
      } else o.size[idx] = nv;
      if (o.type === 'thread' && idx < 2) {
        const old = o.size[1 - idx];
        if (o.pitch && Math.abs(o.pitch - coarsePitch(old)) < 1e-6) o.pitch = coarsePitch(o.size[idx]);
        o.size[1 - idx] = o.size[idx];
      }
    } else if (k === 'pos') o.pos[idx] = idx === 2 ? r3(o.pos[2] + v - boxOf(o).min.z) : r3(v);
    else if (k === 'rot') o.rot[idx] = r2(v);
  }
  if (minZ0 != null) { const b = boxOf(o); o.pos[2] = r3(o.pos[2] + (minZ0 - b.min.z)); }
}
// alle Felder mit Variablen neu ausrechnen
function reevaluateVars() {
  let bad = 0;
  for (const o of doc.objects) for (const [f, ex] of Object.entries(o.expr || {})) {
    const v = parseNum(ex);
    if (Number.isFinite(v)) applyNumeric(o, f, v, true); else bad++;
  }
  return bad;
}
function wireInspector() {
  const form = $('#objForm');
  form.addEventListener('change', (e) => { const f = e.target.dataset.f; if (f) applyField(f, e.target.value); });
  form.addEventListener('keydown', (e) => {
    const f = e.target.dataset.f; if (!f) return;
    if (e.key === 'Enter') { applyField(f, e.target.value); e.target.select(); e.preventDefault(); }
    if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && f !== 'name' && f !== 'text') {
      const step = f.startsWith('rot') ? 15 : f === 'segments' ? 4 : doc.snap;
      const cur = parseNum(e.target.value) || 0;
      const nv = cur + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1);
      e.target.value = fmt(nv); applyField(f, String(nv)); e.preventDefault();
    }
  });
  form.addEventListener('focusin', (e) => { if (e.target.tagName === 'INPUT' && e.target.type !== 'range') setTimeout(() => e.target.select(), 0); });
  $('#holeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const hole = b.dataset.hole === '1';
    const gid = selGroup();
    if (gid) doc.groups[gid].hole = hole;
    else for (const it of selItems()) {
      const g = it[0].groupId && doc.groups[it[0].groupId];
      if (g) g.hole = hole; else it.forEach((o) => { o.hole = hole; });
    }
    afterDocChange();
  });
  const setColor = (c) => {
    const gid = selGroup();
    if (gid) { doc.groups[gid].color = c; doc.objects.filter((o) => o.groupId === gid && !o.hole).forEach((o) => { o.color = c; }); }
    else for (const it of selItems()) {
      const g = it[0].groupId && doc.groups[it[0].groupId];
      if (g) g.color = c;
      it.forEach((o) => { if (!o.hole) o.color = c; });
    }
    afterDocChange();
  };
  $('#colorRow').addEventListener('click', (e) => { const b = e.target.closest('.swatch:not(.custom)'); if (b) setColor(b.dataset.color); });
  $('#colorRow').addEventListener('change', (e) => { if (e.target.id === 'customColor') setColor(e.target.value); });
  $('#fontSeg').addEventListener('click', (e) => {
    const b = e.target.closest('button'); const s = single(); if (!b || !s) return;
    s.font = b.dataset.font; s.size[0] = r3(s.size[1] * textAspect(s.text, s.font)); afterDocChange();
  });
  // Kanten
  const rng = $('#edgeRange');
  rng.addEventListener('input', () => {
    const s = single(); if (!s) return;
    s.round = Number(rng.value);
    $('#edgeVal').textContent = s.round ? `${fmt(s.round)} mm` : 'scharf';
    surfLive(s);
  });
  rng.addEventListener('change', () => { afterDocChange(); });
  const defRound = (s) => r3(Math.min(2, Math.min(...s.size) / 4));
  $('#edgeTypeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); const s = single(); if (!b || !s) return; s.edgeType = b.dataset.et; if (!s.round) s.round = defRound(s); afterDocChange(); });
  $('#edgeModeSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); const s = single(); if (!b || !s) return; s.edgeMode = b.dataset.em; if (!s.round) s.round = defRound(s); afterDocChange(); });
  $('#alignGroup').addEventListener('click', (e) => {
    const b = e.target.closest('[data-align]'); if (!b) return;
    const [ax, mode] = b.dataset.align.split(':'); alignSelection(Number(ax), mode);
  });
}

function renderList() {
  const ul = $('#objList'); ul.innerHTML = '';
  const rows = [];
  const seenG = new Set();
  for (const o of [...doc.objects].reverse()) {
    if (o.groupId && doc.groups[o.groupId]) {
      if (seenG.has(o.groupId)) continue;
      seenG.add(o.groupId);
      const G = doc.groups[o.groupId];
      const members = doc.objects.filter((m) => m.groupId === o.groupId);
      rows.push({ kind: 'g', G, members });
      for (const m of [...members].reverse()) rows.push({ kind: 'm', o: m });
    } else rows.push({ kind: 'o', o });
  }
  for (const r of rows) {
    const li = document.createElement('li');
    if (r.kind === 'g') {
      const sel = r.members.every((m) => selIds.has(m.id));
      li.className = 'grp' + (sel ? ' sel' : '');
      li.innerHTML = `<span class="dot ${r.G.hole ? 'hole' : ''}" style="${r.G.hole ? '' : `background:${r.G.color}`}"></span><span class="nm"></span>`;
      li.querySelector('.nm').textContent = `${r.G.name} (${r.members.length})`;
      li.addEventListener('click', (e) => setSelection([r.members[0].id], false, e.shiftKey || multiMode));
    } else {
      const o = r.o;
      li.className = (r.kind === 'm' ? 'member ' : '') + (selIds.has(o.id) ? 'sel ' : '') + (o.hidden ? 'off' : '');
      li.innerHTML = `<span class="dot ${o.hole ? 'hole' : ''}" style="${o.hole ? '' : `background:${o.color}`}"></span><span class="nm"></span><button class="eye" title="${o.hidden ? 'Einblenden' : 'Ausblenden'}">${o.hidden ? EYE_OFF : EYE}</button>`;
      li.querySelector('.nm').textContent = o.name;
      li.addEventListener('click', (e) => {
        if (e.target.closest('.eye')) { o.hidden = !o.hidden; afterDocChange(); return; }
        if (r.kind === 'm' && !e.shiftKey && !multiMode) focusMember(o.id); else setSelection([o.id], false, e.shiftKey || multiMode);
      });
    }
    ul.appendChild(li);
  }
  $('#objCount').textContent = doc.objects.length ? `(${doc.objects.length})` : '';
}

function renderSheetForm() {
  for (const el of $$('#sheetPanel [data-s]')) {
    const k = el.dataset.s;
    if (el.type === 'checkbox') el.checked = doc.sheet[k] !== false;
    else if (document.activeElement !== el) el.value = doc.sheet[k] ?? '';
  }
}
function wireSheetForm() {
  const onChange = (el) => {
    const k = el.dataset.s;
    doc.sheet[k] = el.type === 'checkbox' ? el.checked : el.value;
    if (SHEET_KEYS.includes(k)) { const d = {}; SHEET_KEYS.forEach((x) => { d[x] = doc.sheet[x]; }); writeLS('formwerk.sheetDefaults', d); }
    commit(); drawingStale = true; if (layout !== '3d') renderDrawing();
  };
  $('#sheetPanel').addEventListener('change', (e) => { if (e.target.dataset.s) onChange(e.target); });
  $('#sheetPanel').addEventListener('input', (e) => {
    if (e.target.dataset.s && e.target.type === 'text') { clearTimeout(wireSheetForm.t); wireSheetForm.t = setTimeout(() => onChange(e.target), 350); }
  });
}
function renderPrintForm() {
  $('#bedSel').value = doc.print.bed;
  $('#fitSel').value = String(doc.print.fit);
}
$('#bedSel').addEventListener('change', (e) => { doc.print.bed = e.target.value; writeLS('formwerk.printDefaults', doc.print); rebuildBed(); commit(); updateStatus(); });
$('#fitSel').addEventListener('change', (e) => { doc.print.fit = Number(e.target.value); writeLS('formwerk.printDefaults', doc.print); commit(); scheduleRecompute(); });

function setLayout(l) {
  layout = l;
  const ws = $('#workspace');
  ws.classList.toggle('w3d', l === '3d'); ws.classList.toggle('sheet', l === 'sheet'); ws.classList.toggle('split', l === 'split'); ws.classList.toggle('check', l === 'check');
  if (l === 'check') { if (!result) { clearTimeout(recomputeTimer); recompute(); } renderCheck(); }
  $$('#layoutSeg button').forEach((b) => b.classList.toggle('on', b.dataset.layout === l));
  if (l === 'split' || l === 'sheet') { ensureDrawing(); requestAnimationFrame(fitSheet); }
  requestAnimationFrame(resize3d);
}
{
  const sp = $('#splitter'); let on = false;
  sp.addEventListener('pointerdown', (e) => { on = true; sp.setPointerCapture(e.pointerId); });
  sp.addEventListener('pointermove', (e) => {
    if (!on) return;
    const r = $('#workspace').getBoundingClientRect();
    const f = Math.min(0.8, Math.max(0.2, (e.clientX - r.left) / r.width));
    $('#pane3d').style.flex = `${f} 1 0`; $('#paneSheet').style.flex = `${1 - f} 1 0`;
  });
  sp.addEventListener('pointerup', () => { on = false; fitSheet(); });
}

// ================================================================ Dialoge
function openModal(html) {
  $('#modalCard').className = 'modal-card'; $('#modalCard').innerHTML = html; $('#modal').hidden = false;
  document.body.classList.remove('insp-open');
}
function closeModal() { $('#modal').hidden = true; }
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.closest('[data-close]')) closeModal(); });
function showTemplates(first = false) {
  openModal(`<h2>${first ? 'Willkommen bei Forma' : 'Neues Projekt'}</h2>
    <p class="sub">Starte mit einer Vorlage und passe sie an, oder beginne leer.</p>
    <div class="tpl-grid">${TEMPLATES.map((t) => `<button class="tpl" data-tpl="${t.key}"><svg viewBox="0 0 100 70">${t.icon}</svg><b>${t.title}</b><small>${t.text}</small></button>`).join('')}</div>
    ${first ? '' : '<div class="close-row"><button data-close>Abbrechen</button></div>'}`);
  $$('#modalCard [data-tpl]').forEach((b) => b.addEventListener('click', () => { closeModal(); loadTemplate(b.dataset.tpl); }));
}
function loadTemplate(key) {
  const t = TEMPLATES.find((x) => x.key === key); if (!t) return;
  const built = t.build();
  for (const o of built.objects) if (o.type === 'text') o.size[0] = r3(o.size[1] * textAspect(o.text, o.font));
  const d = newDoc();
  d.objects = built.objects; d.groups = built.groups; d.sheet.title = built.title;
  d.nextId = Math.max(1, ...built.objects.map((o) => o.id + 1)) + 100;
  loadDoc(d, null);
  savedState = JSON.stringify(doc); updateTitle();
}
function showHelp() {
  const rows = touchUI ? [
    ['Teil auswählen', 'Antippen'], ['Teil verschieben', 'Mit einem Finger ziehen'], ['Ansicht drehen', 'Mit einem Finger ins Leere wischen'], ['Zoomen und verschieben', 'Zwei Finger'],
    ['Mehrere auswählen', '„Mehrfach“ einschalten, dann antippen'], ['Auswahl aufheben', 'Ins Leere tippen'], ['Teil einer Gruppe', 'Doppelt antippen'],
    ['Kante/Ecke runden oder fasen', 'Kante oder Ecke antippen'], ['Tipp mit Video', 'Werkzeug lange drücken'], ['Maß direkt eingeben', 'Auf die Maßzahl tippen'],
    ['Speichern und STL', 'Öffnet das Teilen-Menü (Dateien, Bambu Handy …)'], ['In Zahlenfeldern rechnen', 'z. B. 40/2+3'],
  ] : [
    ['Körper verschieben', 'Linke Maustaste ziehen'], ['Ansicht drehen', 'Rechte Maustaste'], ['Ansicht verschieben', 'Mittlere Maustaste'], ['Zoomen', 'Mausrad'],
    ['Mehrere auswählen', 'Umschalt+Klick'], ['Rahmenauswahl', 'Auf freier Fläche ziehen'], ['Kopie beim Ziehen', 'Alt gedrückt halten'], ['Höhe beim Ziehen halten', 'Strg gedrückt halten'],
    ['Größe proportional', 'Umschalt am Eckgriff'], ['Drehen in 1°-Schritten', 'Umschalt am Drehbogen'], ['Maß direkt eingeben', 'Auf die Maßzahl klicken'], ['Kante/Ecke runden oder fasen', 'Kante oder Ecke anklicken'], ['Weitere Kanten dazu', 'Umschalt+Klick'],
    ['Auf Ebene legen', 'D'], ['Volumen/Bohrung', 'H'], ['Bohren', 'B'], ['Alles einpassen', 'F'],
    ['Gruppieren / auflösen', 'Strg+G / Strg+Umschalt+G'], ['Duplizieren', 'Strg+D'], ['Kopieren / Einfügen', 'Strg+C / Strg+V'], ['Alles auswählen', 'Strg+A'],
    ['Verschieben im Raster', 'Pfeiltasten, Bild↑/↓'], ['Rückgängig / Wiederholen', 'Strg+Z / Strg+Y'], ['Löschen', 'Entf'], ['Auswahl aufheben', 'Esc'],
    ['Körper setzen', 'K, Körper wählen, dann klicken'], ['Werkzeuge', 'W'], ['Befehlszeile', '/ und tippen, Enter'], ['Alle Befehle suchen', 'Strg+K'], ['Messen', 'M'], ['Variable in Feldern', 'z. B. breite-2*wand'], ['Maß in Zeichnung setzen', 'Maß setzen, zwei Punkte'], ['Schichtvorschau', 'Ergebnis an, Regler „Schicht“'],
  ];
  openModal(`<h2>Bedienung</h2><p class="sub">In Zahlenfeldern kannst du rechnen, zum Beispiel 40/2+3. <span id="verLine"></span></p>
    <div class="help-grid">${rows.map(([a, b]) => `<div><span>${a}</span><kbd>${b}</kbd></div>`).join('')}</div>
    <div class="close-row">${platform.native ? '<button id="btnCheckUpd">Nach Updates suchen</button>' : ''}<button data-close class="primary">Alles klar</button></div>`);
  platform.version().then((v) => { const el = $('#verLine'); if (el) el.textContent = `Version ${v}`; });
  $('#btnCheckUpd')?.addEventListener('click', () => platform.checkUpdate());
}

// ================================================================ Dateien
const PROJECT_FILTER = [{ name: 'Forma-Projekt', extensions: ['forma', 'formwerk'] }];
const baseName = () => (doc.sheet.title || 'Bauteil').replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Bauteil';

function loadDoc(obj, path) {
  if (!obj || !Array.isArray(obj.objects)) throw new Error('Keine Forma-Datei');
  closeModal();
  doc = { ...newDoc(), ...obj, sheet: { ...defaultSheet(), ...(obj.sheet || {}) }, print: { ...defaultPrint(), ...(obj.print || {}) }, groups: obj.groups || {} };
  doc.nextId = Math.max(doc.nextId || 1, ...doc.objects.map((o) => o.id + 1));
  selIds = new Set(); currentPath = path || null;
  history = []; hIndex = -1; commit();
  savedState = JSON.stringify(doc);
  setSnap(doc.snap || 1);
  rebuildBed();
  afterDocChange(true);
  setTimeout(() => setView('iso'), 50);
}
// Web/iPad: Projekte im Browser statt einzelner Dateien
const WEB_PROJECTS = !platform.native && 'indexedDB' in window;
let curProject = null;
try { curProject = localStorage.getItem('forma.curProject') || null; } catch (e) { /* privat */ }
function setCurProject(id) { curProject = id; try { if (id) localStorage.setItem('forma.curProject', id); else localStorage.removeItem('forma.curProject'); } catch (e) { /* privat */ } }
function projName() { return doc.sheet.title && doc.sheet.title !== 'Bauteil' ? doc.sheet.title : 'Unbenannt'; }
async function saveProject(asNew = false) {
  let name = projName();
  if (asNew || !curProject) {
    const n = prompt('Name des Projekts', name === 'Unbenannt' ? '' : name);
    if (n === null) return false;
    name = n.trim() || 'Unbenannt';
    doc.sheet.title = name;
    setCurProject(projects.newId());
  }
  const thumb = await captureView('3d', 320, 0.7).then((b64) => 'data:image/jpeg;base64,' + b64).catch(() => '');
  await projects.put({ id: curProject, name, doc: JSON.stringify(doc), thumb, parts: doc.objects.length });
  savedState = JSON.stringify(doc); updateTitle(); renderSheetForm();
  toast(`„${name}“ gespeichert`);
  return true;
}
// geöffnete Projekte nebenbei sichern
let projAutoT = 0;
function projectAutosave() {
  if (!WEB_PROJECTS || !curProject) return;
  clearTimeout(projAutoT);
  projAutoT = setTimeout(async () => {
    try { const old = await projects.get(curProject); if (!old) return; await projects.put({ ...old, name: projName(), doc: JSON.stringify(doc), parts: doc.objects.length }); savedState = JSON.stringify(doc); updateTitle(); } catch (e) { /* voll */ }
  }, 2500);
}
async function showProjects() {
  const list = await projects.list().catch(() => []);
  const fmtD = (t) => new Date(t).toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  openModal(`<h2>Projekte</h2><p class="sub">Gespeichert auf diesem Gerät im Browser. Zum Weitergeben „Als Datei“ nutzen.</p>
    <div class="proj-bar"><button id="pjNew" class="primary">Neues Projekt</button><button id="pjFile">Datei öffnen …</button></div>
    <div class="proj-grid">${list.length ? list.map((p) => `<div class="proj${p.id === curProject ? ' cur' : ''}" data-id="${p.id}">
      <button class="proj-open" data-open="${p.id}"><img src="${p.thumb || ''}" alt=""></button>
      <div class="proj-meta"><b title="${escHtml(p.name)}">${escHtml(p.name)}</b><small class="muted">${fmtD(p.updated)} · ${p.parts || 0} Teile</small></div>
      <div class="proj-acts"><button data-ren="${p.id}" title="Umbenennen">${icon('sketch')}</button><button data-dup="${p.id}" title="Duplizieren">${icon('duplicate')}</button><button data-file="${p.id}" title="Als Datei teilen">${icon('share')}</button><button data-del="${p.id}" class="danger" title="Löschen">${icon('delete')}</button></div>
    </div>`).join('') : '<p class="hint">Noch keine Projekte. Mit Speichern legst du das aktuelle an.</p>'}</div>
    <div class="close-row"><button id="pjClose">Schließen</button></div>`);
  $('#pjClose').onclick = closeModal;
  $('#pjNew').onclick = () => { if (isDirty() && !confirm('Ungespeicherte Änderungen verwerfen?')) return; closeModal(); setCurProject(null); showTemplates(false); };
  $('#pjFile').onclick = () => { closeModal(); openFromFile(); };
  $('#modalCard').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.open) {
      if (isDirty() && b.dataset.open !== curProject && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
      const p = await projects.get(b.dataset.open); if (!p) return;
      loadDoc(JSON.parse(p.doc), null); setCurProject(p.id); savedState = JSON.stringify(doc); updateTitle(); closeModal(); toast(`„${p.name}“ geöffnet`);
    } else if (b.dataset.ren) {
      const p = await projects.get(b.dataset.ren); const n = prompt('Neuer Name', p.name); if (!n) return;
      const d = JSON.parse(p.doc); d.sheet.title = n.trim(); p.name = n.trim(); p.doc = JSON.stringify(d); await projects.put(p);
      if (p.id === curProject) { doc.sheet.title = p.name; savedState = JSON.stringify(doc); updateTitle(); renderSheetForm(); }
      showProjects();
    } else if (b.dataset.dup) {
      const p = await projects.get(b.dataset.dup); await projects.put({ ...p, id: projects.newId(), name: p.name + ' (Kopie)' }); showProjects();
    } else if (b.dataset.file) {
      const p = await projects.get(b.dataset.file); await platform.saveAs({ defaultName: `${p.name}.forma`, filters: PROJECT_FILTER, data: p.doc, mime: 'application/json' });
    } else if (b.dataset.del) {
      const p = await projects.get(b.dataset.del); if (!confirm(`„${p.name}“ löschen?`)) return;
      await projects.remove(p.id); if (p.id === curProject) setCurProject(null); showProjects();
    }
  });
}
function escHtml(t) { return String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
async function openFromFile() {
  const f = await platform.openText(PROJECT_FILTER.concat([{ name: 'Alle Dateien', extensions: ['*'] }]));
  if (!f) return;
  try { loadDoc(JSON.parse(f.data), f.path); if (WEB_PROJECTS) setCurProject(null); toast('Projekt geöffnet'); }
  catch (e) { toast('Datei konnte nicht gelesen werden'); }
}
async function cmdNew() {
  if (isDirty() && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
  if (WEB_PROJECTS) setCurProject(null);
  showTemplates(false);
}
async function cmdOpen() {
  if (WEB_PROJECTS) return showProjects();
  if (isDirty() && !confirm('Ungespeicherte Änderungen verwerfen?')) return;
  const f = await platform.openText(PROJECT_FILTER.concat([{ name: 'Alle Dateien', extensions: ['*'] }]));
  if (!f) return;
  try { loadDoc(JSON.parse(f.data), f.path); toast('Projekt geöffnet'); }
  catch (e) { toast('Datei konnte nicht gelesen werden'); }
}
async function cmdSave(as = false) {
  if (WEB_PROJECTS) return saveProject(as);
  const data = JSON.stringify(doc, null, 1);
  let ok = false;
  if (!as && currentPath && platform.native) ok = await platform.write(currentPath, data);
  else {
    const p = await platform.saveAs({ defaultName: `${baseName()}.forma`, filters: PROJECT_FILTER, data, mime: 'application/json' });
    if (p) { ok = true; if (platform.native) currentPath = p; }
  }
  if (ok) { savedState = JSON.stringify(doc); updateTitle(); toast('Gespeichert'); }
  return ok;
}
function stlBinary(res) {
  const nT = res.indices.length / 3;
  const buf = new ArrayBuffer(84 + nT * 50); const dv = new DataView(buf);
  const head = 'Forma STL';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, nT, true);
  const p = res.positions, ix = res.indices; let o = 84;
  const a = new V3(), b = new V3(), c = new V3(), n = new V3(), e = new V3();
  for (let t = 0; t < nT; t++) {
    a.fromArray(p, ix[t * 3] * 3); b.fromArray(p, ix[t * 3 + 1] * 3); c.fromArray(p, ix[t * 3 + 2] * 3);
    n.subVectors(b, a).cross(e.subVectors(c, a)).normalize();
    for (const v of [n, a, b, c]) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
    o += 2;
  }
  return new Uint8Array(buf);
}
async function cmdExport(kind) {
  if (kind === 'stl' || kind === 'slicer') {
    clearTimeout(recomputeTimer); recompute();
    if (!result) { toast('Kein Körper zum Exportieren'); return; }
    const data = stlBinary(result);
    if (kind === 'slicer') {
      const r = await platform.openInSlicer(`${baseName()}.stl`, data);
      if (r?.app) toast(`Geöffnet in ${r.app}`);
      else if (r?.file) toast(`Gespeichert unter ${r.file}`);
      return;
    }
    const p = await platform.saveAs({ defaultName: `${baseName()}.stl`, filters: [{ name: 'STL', extensions: ['stl'] }], data, mime: 'model/stl' });
    if (p) toast('STL exportiert');
    return;
  }
  const d = ensureDrawing(); if (!d) return;
  if (kind === 'svg') {
    const p = await platform.saveAs({ defaultName: `${baseName()}.svg`, filters: [{ name: 'SVG', extensions: ['svg'] }], data: toSVG(d.prims, { forPrint: true }), mime: 'image/svg+xml' });
    if (p) toast('SVG exportiert');
  } else if (kind === 'dxf') {
    const p = await platform.saveAs({ defaultName: `${baseName()}.dxf`, filters: [{ name: 'DXF', extensions: ['dxf'] }], data: toDXF(d.prims), mime: 'application/dxf' });
    if (p) toast('DXF exportiert');
  } else if (kind === 'pdf') {
    const p = await platform.exportPdf(toSVG(d.prims, { forPrint: true }), `${baseName()}.pdf`);
    if (p && platform.native) toast('PDF exportiert');
  }
}
function setSnap(v) { doc.snap = v; $('#snapSel').value = String(v); }

const COMMANDS = {
  new: cmdNew, open: cmdOpen, save: () => cmdSave(false), 'save-as': () => cmdSave(true), undo, redo,
  projects: () => showProjects(), 'export-step': () => exportStep(), 'face-edit': () => { const o = single(); if (o?.cad) enterFaceMode(o); else toast('Erst ein importiertes STEP-Teil auswählen.'); }, 'get-windows': () => window.open('https://github.com/nils1989sch-byte/forma/releases/latest', '_blank'), 'export-forma': async () => { await platform.saveAs({ defaultName: `${baseName()}.forma`, filters: PROJECT_FILTER, data: JSON.stringify(doc, null, 1), mime: 'application/json' }); }, 'open-file': () => openFromFile(),
  'export-stl': () => cmdExport('stl'), slicer: () => cmdExport('slicer'), 'export-pdf': () => cmdExport('pdf'),
  'export-svg': () => cmdExport('svg'), 'export-dxf': () => cmdExport('dxf'), 'sheet-fit': fitSheet,
  drop: dropSelection, duplicate: () => duplicateSelection(10), delete: deleteSelection, group: groupSelection, ungroup: ungroupSelection, help: showHelp,
  generators: () => F.showGenerators(), 'import-outline': () => F.showOutlineImport('outline'), 'import-part': () => F.showOutlineImport('part'),
  'import-relief': () => F.showReliefImport(), versions: () => F.showVersions(), share: () => F.shareHtml(), handoff: () => F.handoff(),
  palette: () => F.showPalette(), library: () => F.showLibrary(),
  'import-3d': () => pickImport(), sketch: () => F.openSketch(), pull: () => setTool('pull'), lid: () => F.showLid(), mirror: () => F.showMirror(), pattern: () => F.showPattern(), split: () => F.showSplit(), settings: () => F.showSettings(), assistant: () => F.toggleAssistant(),
  'lib-save': () => F.saveSelection(), measure: () => setTool('measure'),
  'dim-mode': () => setSheetPick(sheetPick === 'dim' ? null : 'dim'), 'detail-mode': () => setSheetPick(sheetPick === 'detail' ? null : 'detail'),
};
let F = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-cmd]'); if (b && COMMANDS[b.dataset.cmd]) COMMANDS[b.dataset.cmd]();
  const l = e.target.closest('[data-layout]'); if (l) setLayout(l.dataset.layout);
  const t = e.target.closest('[data-tool]'); if (t) setTool(t.dataset.tool);
  const v = e.target.closest('[data-view]'); if (v) setView(v.dataset.view === 'fit' ? null : v.dataset.view);
});
$('#snapSel').addEventListener('change', (e) => { setSnap(Number(e.target.value)); commit(); });
$('#resultChk').addEventListener('change', (e) => { showResult = e.target.checked; if (!showResult && showOverhang) { showOverhang = false; $('#overhangChk').checked = false; buildResultMesh(); } syncScene(); });
$('#overhangChk').addEventListener('change', (e) => {
  showOverhang = e.target.checked;
  if (showOverhang) { showResult = true; $('#resultChk').checked = true; }
  buildResultMesh(); syncScene();
  if (showOverhang) toast(overhangArea > 1 ? `Rot markiert: ca. ${fmt(overhangArea / 100)} cm² brauchen Stützen. Von unten siehst du sie über den Würfel.` : 'Keine Überhänge steiler als 45°.');
});
$('#drillPreset').addEventListener('change', () => {
  const P = DRILL_PRESETS.find((x) => x.key === $('#drillPreset').value);
  $('#drillDia').disabled = !!P?.d;
  if (P?.d) $('#drillDia').value = fmt(P.d);
  $('#drillDepth').value = P?.depthDefault ? fmt(P.depthDefault) : '';
});
platform.onMenu((c) => COMMANDS[c] && COMMANDS[c]());
// Update-Hinweis oben in der Leiste
platform.onUpdate((u) => {
  const el = $('#updatePill');
  el.className = 'update-pill';
  if (u.state === 'downloading') { el.hidden = false; el.disabled = true; el.textContent = `Update ${u.version || ''} wird geladen … ${u.percent || 0} %`; el.title = 'Eine neue Version von Forma wird im Hintergrund geladen.'; }
  else if (u.state === 'ready') {
    if (el.dataset.told !== u.version) { el.dataset.told = u.version; toast(`Forma ${u.version} ist da. Oben auf „Neu starten“ tippen, dann wird aktualisiert. Dein Stand bleibt erhalten.`); }
    el.hidden = false; el.disabled = false; el.classList.add('ready');
    el.textContent = `Update ${u.version} bereit · Neu starten`;
    el.title = 'Forma startet neu und installiert die neue Version. Dein aktueller Stand wird danach wiederhergestellt.';
  } else el.hidden = true;
});
$('#updatePill').addEventListener('click', () => {
  if (!platform.native) return;
  try { localStorage.setItem('formwerk.autosave', JSON.stringify(doc)); } catch (e) { /* voll */ }
  platform.installUpdate();
});
// Doppelklick auf eine .forma-Datei im Explorer
platform.onOpenFile((f) => {
  if (isDirty() && !confirm(`„${f.name}“ öffnen? Ungespeicherte Änderungen gehen verloren.`)) return;
  try { loadDoc(JSON.parse(f.data), f.path); toast(`${f.name} geöffnet`); } catch (e) { toast('Datei konnte nicht gelesen werden'); }
});
platform.onCloseRequest(async () => {
  if (!isDirty()) return platform.confirmClose(true);
  const save = confirm('Es gibt ungespeicherte Änderungen. Vor dem Schließen speichern?\n\nOK = speichern, Abbrechen = ohne Speichern schließen');
  if (save) { const ok = await cmdSave(false); platform.confirmClose(ok); } else platform.confirmClose(true);
});

window.addEventListener('keydown', (e) => {
  const inField = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '');
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (!$('#modal').hidden) { if (e.key === 'Escape') closeModal(); return; }
  if (mod && k === 'k') { e.preventDefault(); F?.showPalette(); return; }
  if (mod && !platform.native) {
    if (k === 's') { e.preventDefault(); cmdSave(e.shiftKey); return; }
    if (k === 'o') { e.preventDefault(); cmdOpen(); return; }
  }
  if (inField) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && k === 'y') { e.preventDefault(); redo(); return; }
  if (mod && k === 'd') { e.preventDefault(); duplicateSelection(10); return; }
  if (mod && k === 'c') { copySelection(); return; }
  if (mod && k === 'v') { pasteClipboard(); return; }
  if (mod && k === 'a') { e.preventDefault(); setSelection(doc.objects.filter((o) => !o.hidden).map((o) => o.id)); return; }
  if (mod && k === 'g') { e.preventDefault(); e.shiftKey ? ungroupSelection() : groupSelection(); return; }
  if (mod && k === 'k') { e.preventDefault(); F?.showPalette(); return; }
  if (mod) return;
  const step = doc.snap * (e.shiftKey ? 10 : 1);
  switch (e.key) {
    case 'Delete': case 'Backspace': deleteSelection(); break;
    case 'Escape': if (!$('#palette').hidden) closeFly(); else if (tool !== 'select') setTool('select'); else if (edgeSel) clearEdgeSel(); else setSelection([]); break;
    case 'd': case 'D': dropSelection(); break;
    case 'b': case 'B': setTool(tool === 'drill' ? 'select' : 'drill'); break;
    case 'm': case 'M': setTool(tool === 'measure' ? 'select' : 'measure'); break;
    case 'p': case 'P': setTool(tool === 'pull' ? 'select' : 'pull'); break;
    case 'h': case 'H': $(`#holeSeg button[data-hole="${selected().every((o) => o.hole) ? 0 : 1}"]`)?.click(); break;
    case 'f': case 'F': setView(null); break;
    case 'k': case 'K': openFly('shapes'); break;
    case 'w': case 'W': openFly('tools'); break;
    case '/': $('#cmdInput').focus(); break;
    case '?': showHelp(); break;
    case 'ArrowLeft': nudge(-step, 0, 0); break;
    case 'ArrowRight': nudge(step, 0, 0); break;
    case 'ArrowUp': nudge(0, step, 0); break;
    case 'ArrowDown': nudge(0, -step, 0); break;
    case 'PageUp': nudge(0, 0, step); break;
    case 'PageDown': nudge(0, 0, -step); break;
    default: return;
  }
  e.preventDefault();
});

// ================================================================ CAD-Kern: Flächen bearbeiten (STEP/IGES)
const cad = createCad();
const face = { oid: null, wid: null, gen: -1, ver: -1, sel: new Set(), hover: -1, busy: false, holeMode: false, pick: null, hi: null, lastPt: null };
const faceObj = () => doc.objects.find((o) => o.id === face.oid);
function cadToWorld(o) {
  const k = o.size.map((v, i) => v / o.mesh.size0[i]);
  const org = o.cad.origin || [0, 0, 0];
  return objectMatrix(o).multiply(new M4().makeScale(k[0], k[1], k[2])).multiply(new M4().makeTranslation(-org[0], -org[1], -org[2]));
}
async function cadEnsure(o) {
  if (face.wid && face.gen === cad.generation && face.oid === o.id && face.ver === (o.cad.ver || 0)) return face.wid;
  await cad.boot();
  let res;
  if (o.cad.brep) res = await cad.call('load', { name: 'teil.bbrep', bytes: unpack(o.cad.brep) });
  else {
    const f = doc.files?.[o.cad.file]; if (!f) throw new Error('Die Original-Datei fehlt im Projekt. Bitte die STEP-Datei neu importieren.');
    res = await cad.call('load', { name: 'teil.' + (o.cad.ext || 'stp'), bytes: unpack(f), match: o.cad.match });
  }
  cadApply(o, res, false);
  return face.wid;
}
function cadApply(o, res, edit) {
  const bb = res.bbox; const nc = [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];
  const old = o.cad.origin || nc;
  const k = o.mesh?.size0 ? o.size.map((v, i) => v / o.mesh.size0[i]) : [1, 1, 1];
  // Mitte wandert mit, damit das Teil an seinem Platz bleibt
  const d = new V3((nc[0] - old[0]) * k[0], (nc[1] - old[1]) * k[1], (nc[2] - old[2]) * k[2]).applyMatrix3(new THREE.Matrix3().setFromMatrix4(objectMatrix(o)));
  o.pos = [r3(o.pos[0] + d.x), r3(o.pos[1] + d.y), r3(o.pos[2] + d.z)];
  const P = res.mesh.pos; const pos = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { pos[i] = P[i] - nc[0]; pos[i + 1] = P[i + 1] - nc[1]; pos[i + 2] = P[i + 2] - nc[2]; }
  const size0 = [bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]].map((v) => Math.max(0.001, v));
  const cyl = res.mesh.faces.filter((f) => f.type === 'cyl').map((f) => {
    const t = (f.c[0] - f.o[0]) * f.d[0] + (f.c[1] - f.o[1]) * f.d[1] + (f.c[2] - f.o[2]) * f.d[2];
    return { type: 'cyl', c: [f.o[0] + f.d[0] * t - nc[0], f.o[1] + f.d[1] * t - nc[1], f.o[2] + f.d[2] * t - nc[2]], a: f.d, r: f.r, h: r3(f.area / (2 * Math.PI * f.r)), hole: f.hole };
  });
  o.mesh = { pos: B64.enc(new Uint8Array(pos.buffer)), idx: B64.enc(new Uint8Array(res.mesh.idx.buffer)), size0, src: o.mesh?.src || 'step', faces: cyl, hash: `c${Date.now().toString(36)}${res.mesh.idx.length}` };
  o.size = size0.map((v, i) => r3(v * k[i]));
  o.cad = { brep: pack(res.brep), origin: nc, ext: 'bbrep', fid: B64.enc(new Uint8Array(res.mesh.fid.buffer)), faces: res.mesh.faces, ver: (o.cad.ver || 0) + 1, vol: res.volume };
  face.wid = res.id; face.gen = cad.generation; face.ver = o.cad.ver; face.oid = o.id;
  if (edit) afterDocChange(); else { syncScene(); scheduleRecompute(); }
  facePickBuild(o);
}
function facePickBuild(o) {
  if (face.pick) { overlay.remove(face.pick); face.pick.geometry.dispose(); }
  if (face.hi) { overlay.remove(face.hi); face.hi.geometry.dispose(); face.hi = null; }
  const pb = B64.dec(o.mesh.pos), ib = B64.dec(o.mesh.idx);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pb.buffer, pb.byteOffset, pb.byteLength / 4), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength / 4), 1));
  const k = o.size.map((v, i) => v / o.mesh.size0[i]);
  face.pick = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide }));
  face.pick.matrixAutoUpdate = false; face.pick.matrix.copy(objectMatrix(o).multiply(new M4().makeScale(k[0], k[1], k[2])));
  overlay.add(face.pick);
  const fb = B64.dec(o.cad.fid); face.fid = new Uint16Array(fb.buffer, fb.byteOffset, fb.byteLength / 2);
  faceHighlight();
}
function faceHighlight() {
  const o = faceObj(); if (!o || !face.pick) return;
  if (face.hi) { overlay.remove(face.hi); face.hi.geometry.dispose(); face.hi = null; }
  const want = new Set(face.sel); if (face.hover >= 0) want.add(face.hover);
  if (!want.size) { requestRender(); return; }
  const src = face.pick.geometry; const idx = src.index.array, P = src.attributes.position.array;
  const pos = [], col = [];
  for (let t = 0; t < face.fid.length; t++) {
    const f = face.fid[t]; if (!want.has(f)) continue;
    const c = face.sel.has(f) ? [0.18, 0.44, 0.88] : [0.95, 0.6, 0.15];
    for (let j = 0; j < 3; j++) { const v = idx[t * 3 + j] * 3; pos.push(P[v], P[v + 1], P[v + 2]); col.push(...c); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  face.hi = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthTest: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
  face.hi.matrixAutoUpdate = false; face.hi.matrix.copy(face.pick.matrix); face.hi.renderOrder = 7;
  overlay.add(face.hi); requestRender();
}
function faceAtPointer(e) {
  if (!face.pick) return null;
  const hit = rayFrom(e).intersectObject(face.pick, false)[0];
  if (!hit) return null;
  return { f: face.fid[hit.faceIndex], point: hit.point };
}
function faceLabel(f) {
  if (!f) return '';
  const n = (v) => fmt(r2(v));
  switch (f.type) {
    case 'plane': return `Ebene Fläche, ${n(f.area)} mm²`;
    case 'cyl': return f.hole ? `Bohrung Ø ${n(f.r * 2)} mm` : `Zylinder Ø ${n(f.r * 2)} mm`;
    case 'cone': return f.hole ? `Senkung (Kegel ${n(f.angle * 2)}°)` : `Kegel ${n(f.angle * 2)}°`;
    case 'torus': return `Rundung R ${n(f.r)} mm`;
    case 'sphere': return `Kugelfläche R ${n(f.r)} mm`;
    default: return 'Freiformfläche';
  }
}
// Bohrung als Ganzes: alle Zylinder, Kegel und Rundungen auf derselben Achse
function holeGroup(i) {
  const F = faceObj().cad.faces; const a = F[i];
  if (!a || !['cyl', 'cone'].includes(a.type) || !a.hole) return [i];
  const on = (b) => {
    if (!b.d || !b.o || !['cyl', 'cone', 'torus'].includes(b.type)) return false;
    const dot = Math.abs(b.d[0] * a.d[0] + b.d[1] * a.d[1] + b.d[2] * a.d[2]); if (dot < 0.9999) return false;
    const v = [b.o[0] - a.o[0], b.o[1] - a.o[1], b.o[2] - a.o[2]];
    const t = v[0] * a.d[0] + v[1] * a.d[1] + v[2] * a.d[2];
    return Math.hypot(v[0] - a.d[0] * t, v[1] - a.d[1] * t, v[2] - a.d[2] * t) < 1e-3 && (b.type === 'torus' || b.hole);
  };
  return F.filter(on).map((b) => b.i);
}
async function enterFaceMode(o) {
  if (!o?.cad) return;
  setTool('faces');
  face.oid = o.id; face.sel.clear(); face.hover = -1; face.holeMode = false;
  renderFacePanel(cad.ready ? 'Teil wird geöffnet …' : 'CAD-Kern wird geladen (einmalig gut 50 MB, danach sofort) …');
  try { await cadEnsure(o); renderFacePanel(); }
  catch (e) { renderFacePanel(); toast(e.message); }
}
function leaveFaceMode() {
  if (face.pick) { overlay.remove(face.pick); face.pick = null; }
  if (face.hi) { overlay.remove(face.hi); face.hi = null; }
  face.sel.clear(); face.hover = -1; requestRender();
}
async function faceOp(kind, args, label, ms) {
  const o = faceObj(); if (!o || face.busy) return;
  face.busy = true; renderFacePanel(label + (ms > 60000 ? ' … das kann eine Minute dauern' : ' …'));
  try {
    const id = await cadEnsure(o);
    const res = await cad.call('op', { id, kind, args }, ms);
    face.sel.clear(); face.hover = -1;
    cadApply(o, res, true);
    toast(`${label}: fertig`);
  } catch (e) { toast(e.message); }
  face.busy = false; renderFacePanel();
}
function renderFacePanel(busyText) {
  const el = $('#facePanel'); const o = faceObj();
  if (!o) { el.innerHTML = ''; return; }
  const F = o.cad.faces || [];
  const sel = [...face.sel].map((i) => F[i]).filter(Boolean);
  const one = sel.length === 1 ? sel[0] : null;
  const cyls = sel.filter((f) => f.type === 'cyl');
  const hole = cyls.find((f) => f.hole) || cyls[0];
  const summary = !sel.length ? 'Noch nichts gewählt.' : sel.length === 1 ? faceLabel(one) : (() => { const h = sel.find((f) => f.hole && f.type === 'cyl'); return h && sel.every((f) => ['cyl', 'cone', 'torus'].includes(f.type)) ? `Bohrung Ø ${fmt(r2(h.r * 2))} mm, ${sel.length} Flächen` : `${sel.length} Flächen`; })();
  const dis = (c) => (c && !busyText ? '' : 'disabled');
  el.innerHTML = `<h3>Flächen bearbeiten</h3>
    <p class="hint">${busyText ? `<span class="spin"></span>${busyText}` : 'Fläche anklicken, mit Umschalt mehrere. Eine Bohrung wählt sich als Ganzes, mit Alt nur die eine Fläche.'}</p>
    <div class="fsel">${summary}</div>
    <div class="fgroup"><button id="fRemove" ${dis(sel.length)} title="Gewählte Flächen entfernen, die Nachbarflächen schließen die Lücke">Entfernen</button><small>Bohrung, Senkung oder Rundung weg</small></div>
    <div class="fgroup"><label class="lf">Verschieben<span class="unit"><input id="fDist" inputmode="decimal" value="1"><i>mm</i></span></label><button id="fMove" ${dis(one && one.type === 'plane')}>Ziehen</button><small>Ebene Fläche, minus drückt hinein</small></div>
    <div class="fgroup"><button id="fStraight" ${dis(one && one.type === 'plane')} title="Eine schräg zulaufende Seite so drehen, dass sie mit der geraden Fläche darüber fluchtet">Schräge gerade ziehen</button><small>Schräge Seitenfläche wählen. Beide Seiten werden bis unten in eine Flucht gebracht, die Spitze bleibt.</small></div>
    <div class="fgroup"><label class="lf">Durchmesser<span class="unit"><input id="fDia" inputmode="decimal" value="${hole ? fmt(r2(hole.r * 2)) : ''}"><i>mm</i></span></label><button id="fDiaGo" ${dis(hole)}>Ändern</button></div>
    <div class="fgroup"><label class="lf">Kanten<span class="unit"><input id="fR" inputmode="decimal" value="0,5"><i>mm</i></span></label><div class="row2"><button id="fFillet" ${dis(sel.length)}>Runden</button><button id="fChamfer" ${dis(sel.length)}>Fasen</button></div><small>${sel.length === 2 ? 'Die Kante zwischen den beiden Flächen' : 'Alle Kanten der gewählten Fläche'}</small></div>
    <div class="fgroup"><label class="lf">Neue Bohrung<span class="unit"><input id="fHd" inputmode="decimal" value="3"><i>Ø</i></span></label><label class="lf">Tiefe<span class="unit"><input id="fHt" inputmode="decimal" value="0"><i>mm</i></span></label><button id="fHole" class="${face.holeMode ? 'on' : ''}" ${busyText ? 'disabled' : ''}>${face.holeMode ? 'Klick auf eine ebene Fläche …' : 'Bohrung setzen'}</button><small>Tiefe 0 heißt durchgehend</small></div>
    <div class="sheet-tools"><button id="fStep">STEP exportieren</button><button id="fDone" class="primary">Fertig</button></div>`;
  const num = (id) => parseNum($(id).value);
  el.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
  $('#fRemove').onclick = () => faceOp('remove', { faces: [...face.sel] }, 'Entfernen');
  $('#fMove').onclick = () => { const d = num('#fDist'); if (d) faceOp('move', { face: one.i, dist: d }, 'Verschieben'); };
  $('#fStraight').onclick = () => faceOp('straighten', { face: one.i }, 'Gerade ziehen', 240000);
  $('#fDiaGo').onclick = () => { const d = num('#fDia'); if (d > 0) faceOp('diameter', { faces: [...face.sel], d }, `Ø ${fmt(d)} mm`); };
  $('#fFillet').onclick = () => { const r = num('#fR'); if (r > 0) faceOp('fillet', { faces: [...face.sel], r }, 'Runden'); };
  $('#fChamfer').onclick = () => { const r = num('#fR'); if (r > 0) faceOp('fillet', { faces: [...face.sel], r, chamfer: true }, 'Fasen'); };
  $('#fHole').onclick = () => { face.holeMode = !face.holeMode; renderFacePanel(); };
  $('#fStep').onclick = () => exportStep([o]);
  $('#fDone').onclick = () => setTool('select');
}
function faceHover(e) {
  if (face.busy) return;
  const h = faceAtPointer(e); const f = h ? h.f : -1;
  if (f !== face.hover) { face.hover = f; faceHighlight(); }
  const o = faceObj();
  if (h && o) cursorTip(e, face.holeMode ? (o.cad.faces[f]?.type === 'plane' ? 'Hier bohren' : 'Nur auf ebenen Flächen') : faceLabel(o.cad.faces[f])); else cursorTip(null);
}
function faceClick(e) {
  if (face.busy) return;
  const h = faceAtPointer(e);
  const o = faceObj();
  if (face.holeMode) {
    if (!h || o.cad.faces[h.f]?.type !== 'plane') { toast('Bitte auf eine ebene Fläche klicken.'); return; }
    const inv = cadToWorld(o).invert(); const p = h.point.clone().applyMatrix4(inv);
    face.holeMode = false;
    faceOp('hole', { face: h.f, at: [p.x, p.y, p.z], d: parseNum($('#fHd').value) || 3, depth: parseNum($('#fHt').value) || 0 }, 'Bohrung');
    return;
  }
  if (!h) { if (!e.shiftKey) { face.sel.clear(); faceHighlight(); renderFacePanel(); } return; }
  const grp = e.altKey ? [h.f] : holeGroup(h.f);
  if (e.shiftKey || multiMode) { const all = grp.every((i) => face.sel.has(i)); for (const i of grp) all ? face.sel.delete(i) : face.sel.add(i); }
  else { face.sel.clear(); grp.forEach((i) => face.sel.add(i)); }
  faceHighlight(); renderFacePanel();
}
async function exportStep(list) {
  const objs = (list || selected()).filter((o) => o.cad);
  const use = objs.length ? objs : doc.objects.filter((o) => o.cad && !o.hidden);
  if (!use.length) { toast('STEP geht für importierte STEP- oder IGES-Teile. Für eigene Körper gibt es STL und 3MF.'); return; }
  const o = use[0];
  toast(cad.ready ? 'STEP wird geschrieben …' : 'CAD-Kern wird geladen …');
  try {
    const id = await cadEnsure(o);
    const res = await cad.call('step', { id, name: o.name, matrix: cadToWorld(o).elements });
    await platform.saveAs({ defaultName: `${o.name}.stp`, filters: [{ name: 'STEP', extensions: ['stp', 'step'] }], data: res.bytes, mime: 'application/step' });
    if (use.length > 1) toast('Exportiert wurde das erste ausgewählte Teil. Für weitere Teile bitte einzeln exportieren.');
  } catch (e) { toast(e.message); }
}
$('#btnFaceEdit').addEventListener('click', () => enterFaceMode(single()));

// ================================================================ Werte am Mauszeiger
function cursorTip(e, text) {
  const el = $('#cursorTip');
  if (!e || !text) { el.hidden = true; return; }
  const r = $('#pane3d').getBoundingClientRect();
  el.textContent = text; el.hidden = false;
  el.style.left = (e.clientX - r.left + 16) + 'px'; el.style.top = (e.clientY - r.top + 18) + 'px';
}

// ================================================================ Ausklapp-Fenster links
function openFly(sec) {
  const pal = $('#palette');
  const same = !pal.hidden && pal.dataset.sec === sec;
  closeFly();
  if (same) return;
  pal.dataset.sec = sec; pal.hidden = false;
  $$('#rail [data-fly]').forEach((b) => b.classList.toggle('on', b.dataset.fly === sec));
  $$('#palette .fly-sec').forEach((x) => { x.hidden = x.dataset.sec !== sec; });
  const btn = $(`#rail [data-fly="${sec}"]`).getBoundingClientRect(), pr = $('#pane3d').getBoundingClientRect();
  pal.style.top = Math.max(8, Math.min(btn.top - pr.top - 8, pr.height - pal.offsetHeight - 8)) + 'px';
}
function closeFly() { $('#palette').hidden = true; $$('#rail [data-fly]').forEach((b) => b.classList.remove('on')); }
$('#pane3d').appendChild($('#palette'));
$('#rail').addEventListener('click', (e) => { const b = e.target.closest('[data-fly]'); if (b) openFly(b.dataset.fly); });
document.addEventListener('pointerdown', (e) => { if (!$('#palette').hidden && !e.target.closest('#palette, #rail')) closeFly(); }, true);
$('#palette').addEventListener('click', (e) => { if (e.target.closest('.tools [data-cmd], .lib-list button')) setTimeout(closeFly, 0); });

// ================================================================ Körper setzen: erst Werkzeug, dann klicken
const place = { key: null, size: null };
const placeGhost = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineDashedMaterial({ color: 0x2f6fdf, dashSize: 1.5, gapSize: 1, depthTest: false, transparent: true, opacity: 0.9 }));
placeGhost.renderOrder = 8; placeGhost.visible = false; overlay.add(placeGhost);
function placeDef(key) { const h = HOLES.find((x) => x.key === key); return { def: h || SHAPES[key], hole: !!h }; }
function startPlace(key) {
  const { def, hole } = placeDef(key); if (!def) return;
  const saved = readLS('forma.placeSize', {})[key];
  place.key = key; place.size = saved && saved.length === 3 ? [...saved] : [...def.size];
  setTool('place');
  const type = def.type || key;
  const round = ROUND_TYPES.has(type);
  const L = round ? [['Ø', 0], ['Höhe', 2]] : [['Breite', 0], ['Tiefe', 1], ['Höhe', 2]];
  $('#placePanel').innerHTML = `<h3>${hole ? 'Neue Bohrung' : 'Neuer Körper'}: ${def.label}</h3>
    ${L.map(([l, i]) => `<label class="lf">${l}<span class="unit"><input data-pi="${i}" inputmode="decimal" value="${fmt(place.size[i])}"><i>mm</i></span></label>`).join('')}
    <p class="hint">Klick auf die Arbeitsebene oder auf eine Fläche setzt ${hole ? 'die Bohrung' : 'den Körper'} dorthin. Esc bricht ab.</p>
    <div class="sheet-tools"><button id="placeCenter">In die Mitte setzen</button><button id="placeCancel">Abbrechen</button></div>`;
  $$('#placePanel input[data-pi]').forEach((inp) => inp.addEventListener('input', () => {
    const v = parseNum(inp.value); if (!(v > 0)) return;
    const i = Number(inp.dataset.pi); place.size[i] = r3(v); if (round && i === 0) place.size[1] = r3(v);
    const all = readLS('forma.placeSize', {}); all[key] = place.size; writeLS('forma.placeSize', all);
    placeGhost.scale.set(...place.size); requestRender();
  }));
  $$('#placePanel input').forEach((inp) => inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); placeAt(null); } if (e.key === 'Escape') setTool('select'); }));
  $('#placeCenter').onclick = () => placeAt(null);
  $('#placeCancel').onclick = () => setTool('select');
  placeGhost.scale.set(...place.size);
  if (matchMedia('(max-width: 700px)').matches) document.body.classList.add('insp-open');
}
function placePoint(e) {
  const rc = rayFrom(e);
  const hit = rc.intersectObjects(pickTargets({ solidsOnly: true }), false)[0];
  if (hit && worldNormal(hit).z > 0.6) return [hit.point.x, hit.point.y, hit.point.z];
  const p = new V3();
  return rc.ray.intersectPlane(groundPlane, p) ? [p.x, p.y, 0] : null;
}
function placeHover(e) {
  const at = placePoint(e);
  placeGhost.visible = !!at;
  if (at) { placeGhost.position.set(snapV(at[0]), snapV(at[1]), at[2] + place.size[2] / 2); placeGhost.scale.set(...place.size); placeGhost.computeLineDistances(); cursorTip(e, `${fmt(snapV(at[0]))}, ${fmt(snapV(at[1]))}${at[2] > 0.01 ? ` auf ${fmt(r2(at[2]))}` : ''}`); }
  else cursorTip(null);
  requestRender();
}
function placeClick(e) { const at = placePoint(e); if (at) placeAt(at, e.shiftKey); }
function placeAt(at, keep = false) {
  if (!place.key) return;
  const key = place.key;
  addShape(key, at ? { at, size: place.size } : { size: place.size });
  cursorTip(null);
  if (!keep) setTool('select');
}

// ================================================================ Anzeige-Schalter
{
  const dimsOn = readLS('forma.dims', true);
  document.body.classList.toggle('no-dims', !dimsOn);
  $('#dimsChip').classList.toggle('on', dimsOn);
  $('#dimsChip').addEventListener('click', () => {
    const on = document.body.classList.toggle('no-dims') === false;
    $('#dimsChip').classList.toggle('on', on); writeLS('forma.dims', on);
  });
}

// ================================================================ Befehlszeile
{
  const inp = $('#cmdInput'), sug = $('#cmdSug');
  let list = [], idx = 0;
  const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const score = (label, q) => {
    const L = norm(label), words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return 0;
    let sc = 0;
    for (const w of words) { const i = L.indexOf(w); if (i < 0) return 0; sc += i === 0 || L[i - 1] === ' ' || L[i - 1] === ':' ? 3 : 1; }
    return sc + (L.replace(/^.*?: /, '') === norm(q) ? 10 : 0);
  };
  const render = () => {
    const q = inp.value.trim();
    list = q ? commandEntries().map((c) => ({ c, s: score(c.label, q) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 6).map((x) => x.c) : [];
    const ai = q.length > 2;
    idx = 0;
    sug.innerHTML = list.map((c, i) => `<button data-i="${i}" class="${i === idx ? 'on' : ''}">${c.label}${c.hint ? `<kbd>${c.hint}</kbd>` : ''}</button>`).join('')
      + (ai ? `<button data-i="ai" class="ai ${list.length ? '' : 'on'}">Den Assistenten fragen: „${q.replace(/</g, '&lt;')}“</button>` : '');
    if (!list.length && ai) idx = 'ai';
    sug.hidden = !sug.innerHTML;
  };
  const runAt = (i) => {
    const q = inp.value.trim();
    inp.value = ''; sug.hidden = true; inp.blur();
    if (i === 'ai') { F.toggleAssistant(true); $('#asText').value = q; $('#asSend').click(); return; }
    list[i]?.run();
  };
  inp.addEventListener('input', render);
  inp.addEventListener('focus', render);
  inp.addEventListener('blur', () => setTimeout(() => { sug.hidden = true; }, 150));
  inp.addEventListener('keydown', (e) => {
    e.stopPropagation();
    const n = list.length + (inp.value.trim().length > 2 ? 1 : 0);
    const keys = [...list.keys(), ...(inp.value.trim().length > 2 ? ['ai'] : [])];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); if (!n) return;
      let k = keys.indexOf(idx); k = (k + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; idx = keys[k];
      $$('#cmdSug button').forEach((b) => b.classList.toggle('on', String(b.dataset.i) === String(idx)));
    } else if (e.key === 'Enter') { e.preventDefault(); if (n) runAt(idx); }
    else if (e.key === 'Escape') { inp.value = ''; sug.hidden = true; inp.blur(); }
  });
  sug.addEventListener('mousedown', (e) => { const b = e.target.closest('button'); if (b) { e.preventDefault(); runAt(b.dataset.i === 'ai' ? 'ai' : Number(b.dataset.i)); } });
}

// ================================================================ Prüfen: Kennzahlen, Checkliste, Teile
const MATERIALS = { PLA: 1.24, PETG: 1.27, ABS: 1.04, Aluminium: 2.70, Stahl: 7.85, Messing: 8.5, Holz: 0.6 };
function meshVolume(pos, idx) {
  let v = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    v += pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c]);
  }
  return Math.abs(v / 6);
}
function meshArea(pos, idx) {
  let A = 0;
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    A += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
  }
  return A;
}
function meshBodies(pos, idx) {
  // Teile über gemeinsame Punkte zusammenfassen (Punkte auf 1/1000 mm gerundet)
  const key = new Map(); const id = new Int32Array(pos.length / 3);
  for (let i = 0; i < id.length; i++) { const k = `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`; if (!key.has(k)) key.set(k, key.size); id[i] = key.get(k); }
  const par = new Int32Array(key.size).map((_, i) => i);
  const f = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
  for (let i = 0; i < idx.length; i += 3) { const a = f(id[idx[i]]), b = f(id[idx[i + 1]]), c = f(id[idx[i + 2]]); par[b] = a; par[f(c)] = a; }
  const roots = new Set(); for (let i = 0; i < par.length; i++) roots.add(f(i));
  return roots.size;
}
function renderCheck() {
  const host = $('#paneCheck'); if (!host) return;
  const vis = doc.objects.filter((o) => !o.hidden);
  const solids = vis.filter((o) => !o.hole);
  const mat = doc.check?.material || 'PLA';
  let size = null, vol = 0, area = 0, bodies = 0;
  if (result && result.indices.length) {
    const b = new THREE.Box3().setFromArray(result.positions); size = b.getSize(new V3());
    vol = result.volume; area = meshArea(result.positions, result.indices); bodies = meshBodies(result.positions, result.indices);
  }
  const g = vol / 1000 * MATERIALS[mat];
  const tile = (label, value, sub = '') => `<div class="kpi"><small>${label}</small><b>${value}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
  // Checkliste
  const items = [];
  const add = (ok, title, text, act, label) => items.push({ ok, title, text, act, label });
  add(bodies <= 1, 'Ein zusammenhängender Körper', bodies > 1 ? `Das Ergebnis besteht aus ${bodies} getrennten Teilen.` : 'Alle Teile hängen zusammen.');
  const loose = vis.filter((o) => o.hole && !o.groupId && !solids.some((s2) => boxOf(s2).intersectsBox(boxOf(o))));
  add(!loose.length, 'Bohrungen treffen etwas', loose.length ? `${loose.length} Bohrung${loose.length > 1 ? 'en' : ''} schneidet keinen Körper.` : 'Jede Bohrung liegt in einem Körper.', loose.length ? () => { setLayout('3d'); setSelection(loose.map((o) => o.id)); } : null, 'Zeigen');
  const below = vis.filter((o) => boxOf(o).min.z < -0.01 && !o.hole);
  add(!below.length, 'Nichts unter der Arbeitsebene', below.length ? `${below.length} Teil${below.length > 1 ? 'e liegen' : ' liegt'} unter der Ebene.` : 'Alles steht auf oder über der Ebene.', below.length ? () => { setSelection(below.map((o) => o.id)); dropSelection(); renderCheck(); } : null, 'Auf Ebene legen');
  const thin = solids.filter((o) => (o.shell && o.shell.wall < 0.8) || Math.min(...o.size) < 0.8);
  add(!thin.length, 'Wände nicht zu dünn', thin.length ? `${thin.length} Teil${thin.length > 1 ? 'e sind' : ' ist'} an einer Stelle dünner als 0,8 mm.` : 'Keine Wand unter 0,8 mm.', thin.length ? () => { setLayout('3d'); setSelection(thin.map((o) => o.id)); } : null, 'Zeigen');
  add(doc.sheet.title && doc.sheet.title !== 'Bauteil', 'Zeichnung hat einen Titel', doc.sheet.title && doc.sheet.title !== 'Bauteil' ? `„${doc.sheet.title}“` : 'Im Schriftfeld steht noch „Bauteil“.', () => { setLayout('sheet'); setTimeout(() => $('#sheetForm input')?.focus(), 100); }, 'Eintragen');
  add(!isDirty(), 'Gespeichert', isDirty() ? 'Es gibt ungespeicherte Änderungen.' : 'Alles gespeichert.', isDirty() ? () => cmdSave(false) : null, 'Speichern');
  const open = items.filter((x) => !x.ok).length;
  const rows = vis.map((o) => {
    let v = 0; try { const a = shapeArrays(o); v = meshVolume(a.positions, a.indices); } catch (e) { /* ohne Volumen */ }
    const sz = o.size.map((x) => fmt(r2(x))).join(' × ');
    return `<tr data-id="${o.id}"><td><span class="dot" style="background:${o.hole ? 'transparent' : o.color}"></span>${escHtml(o.name)}</td><td>${o.hole ? 'Bohrung' : 'Körper'}</td><td>${sz}</td><td class="num">${o.hole ? '–' : fmt(r2(v / 1000))}</td><td>${o.groupId ? escHtml(doc.groups[o.groupId]?.name || '') : ''}</td></tr>`;
  }).join('');
  host.innerHTML = `<div class="check-wrap">
    <div class="check-col">
      <section class="card"><h2>Kennzahlen</h2>
        <div class="kpis">
          ${tile('Teile', String(vis.length), `${solids.length} Körper, ${vis.length - solids.length} Bohrungen`)}
          ${tile('Abmessungen', size ? `${fmt(r2(size.x))} × ${fmt(r2(size.y))} × ${fmt(r2(size.z))}` : '–', 'mm')}
          ${tile('Volumen', size ? fmt(r2(vol / 1000)) : '–', 'cm³')}
          ${tile('Oberfläche', size ? fmt(r2(area / 100)) : '–', 'cm²')}
          ${tile('Gewicht', size ? fmt(r2(g)) : '–', `g · <select id="matSel">${Object.keys(MATERIALS).map((m) => `<option${m === mat ? ' selected' : ''}>${m}</option>`).join('')}</select>`)}
          ${tile('Einzelteile', size ? String(bodies) : '–', bodies > 1 ? 'getrennt' : 'zusammenhängend')}
        </div>
      </section>
      <section class="card"><h2>Teile</h2>
        <table class="parts"><thead><tr><th>Name</th><th>Art</th><th>Maße (mm)</th><th class="num">Volumen (cm³)</th><th>Gruppe</th></tr></thead><tbody>${rows || '<tr><td colspan="5" class="muted">Noch keine Teile.</td></tr>'}</tbody></table>
      </section>
    </div>
    <div class="check-col">
      <section class="card"><h2>Prüfliste <small class="muted">${open ? `${open} offen` : 'alles erledigt'}</small></h2>
        <ul class="checklist">${items.map((x, i) => `<li><span class="st ${x.ok ? 'ok' : 'todo'}">${x.ok ? 'passt' : 'offen'}</span><div><b>${x.title}</b><small>${x.text}</small></div>${x.act ? `<button data-act="${i}">${x.label}</button>` : ''}</li>`).join('')}</ul>
      </section>
    </div>
  </div>`;
  $('#matSel')?.addEventListener('change', (e) => { doc.check = { ...(doc.check || {}), material: e.target.value }; commit(); renderCheck(); });
  host.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => items[Number(b.dataset.act)].act()));
  host.querySelectorAll('tr[data-id]').forEach((tr) => tr.addEventListener('click', () => { setLayout('3d'); setSelection([Number(tr.dataset.id)]); }));
}

// ================================================================ Start
async function start() {
  buildPalette(); wireInspector(); wireSheetForm();
  await initGeometry();
  F = initFeatures({
    get doc() { return doc; }, toast, openModal, closeModal, platform, fmt, parseNum, textAspect, shape2dAspect,
    insertObjects, restoreSnapshot, captureView, selectionPart, setVars,
    applySketch, makeLid, mirrorSelection, patternSelection, splitSelection, lidBody, LID_KINDS, defaultLidParams, selected, selItems, modelSummary, commandEntries, applyTheme, commit,
    apiCall: (name, args) => apiCall(name, args, true), getResult: () => result, ensureDrawing, toSVG, stlBinary, bytesToB64, baseName,
  });
  applyTheme();
  initTips({ readLS });
  // Web/iPad: offline-fähig machen
  if (!platform.native && 'serviceWorker' in navigator && location.protocol === 'https:') {
    // Neue Web-Version: Hinweis oben, ein Tipp lädt sie (der aktuelle Stand bleibt erhalten)
    const hadCtl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      setInterval(() => reg.update().catch(() => {}), 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadCtl) return;
      const el = $('#updatePill');
      el.hidden = false; el.disabled = false; el.className = 'update-pill ready';
      el.textContent = 'Neue Version · Neu laden';
      el.onclick = () => { try { localStorage.setItem('formwerk.autosave', JSON.stringify(doc)); } catch (e) { /* voll */ } location.reload(); };
    });
  }
  showWhatsNew();
  cube = createViewCube($('#cubeHost'), camera, controls.target, (d) => setView(d.toArray()));
  let restored = false;
  try {
    const s = localStorage.getItem('formwerk.autosave');
    if (s) { const d = JSON.parse(s); if (d.objects?.length) { loadDoc(d, null); savedState = ''; updateTitle(); restored = true; } }
  } catch (e) { /* ignorieren */ }
  if (!restored) loadDoc(newDoc(), null);
  // auf schmalen Bildschirmen mit der 3D-Ansicht starten, geteilt wird es dort zu eng
  setLayout(matchMedia('(max-width: 1000px)').matches ? '3d' : 'split');
  $('#loading').remove();
  resize3d();
  setView('iso');
  if (restored) toast('Letzter Stand wiederhergestellt');
  else if (!readLS('formwerk.seenWelcome', false)) { writeLS('formwerk.seenWelcome', true); showTemplates(true); }
}
start().catch((e) => { console.error(e); $('#loading').textContent = 'Fehler beim Start: ' + e.message; });


// ================================================================ Schnittstelle für Claude (MCP)
// Positionen: x/y = Mitte, z = Unterkante (wie im Inspektor). Alle Maße in mm, Winkel in Grad.
const SHAPE_TYPES = ['box', 'cylinder', 'sphere', 'cone', 'wedge', 'pyramid', 'tube', 'text', 'thread'];
const PATCH_KEYS = ['name', 'hole', 'color', 'text', 'font', 'round', 'edge_type', 'edge_mode', 'segments', 'wall', 'hidden', 'teardrop', 'noFit', 'pitch'];
function applyPatch(o, a) {
  for (const k of PATCH_KEYS) if (a[k] !== undefined) {
    const key = { edge_type: 'edgeType', edge_mode: 'edgeMode' }[k] || k;
    o[key] = a[k];
  }
  const numField = (f, v) => {
    if (v === undefined || v === null) return;
    o.expr = o.expr || {};
    let n = v;
    if (typeof v === 'string') {
      n = parseNum(v);
      if (!Number.isFinite(n)) throw new Error(`„${v}“ lässt sich nicht berechnen (Variable vorhanden?)`);
      if (hasVar(v)) o.expr[f] = v; else delete o.expr[f];
    } else delete o.expr[f];
    applyNumeric(o, f, Number(n), true);
    if (!Object.keys(o.expr).length) delete o.expr;
  };
  if (a.size) a.size.forEach((v, i) => numField('size.' + i, v));
  const conv = (v) => (!v || v.type === 'sharp' || !(v.r > 0) ? { t: 'sharp', r: 0 } : { t: v.type === 'chamfer' ? 'chamfer' : 'round', r: r3(v.r) });
  if (a.edges) for (const [k, v] of Object.entries(a.edges)) { if (!EDGE_KEYS.includes(k)) throw new Error(`Unbekannte Kante: ${k}`); setEdgeSpec(o, 'edge', [k], conv(v)); }
  if (a.corners) for (const [k, v] of Object.entries(a.corners)) { if (!CORNER_KEYS.includes(k)) throw new Error(`Unbekannte Ecke: ${k}`); setEdgeSpec(o, 'corner', [k], v > 0 ? { t: 'round', r: r3(v) } : { t: 'sharp', r: 0 }); }
  if (a.edge_top !== undefined) setEdgeSpec(o, 'cyl', ['top'], conv(a.edge_top));
  if (a.edge_bottom !== undefined) setEdgeSpec(o, 'cyl', ['bottom'], conv(a.edge_bottom));
  if (a.no_fit !== undefined) o.noFit = !!a.no_fit || undefined;
  if (a.left_hand !== undefined) o.leftHand = !!a.left_hand || undefined;
  for (const [ak, ok] of [['ribs', 'ribs'], ['waves', 'waves'], ['side_ribs', 'sideRibs']]) if (a[ak] !== undefined) { if (!a[ak]) delete o[ok]; else o[ok] = { ...a[ak] }; }
  if (a.shell !== undefined) { if (!a.shell || !(a.shell.wall > 0)) delete o.shell; else o.shell = { wall: r3(a.shell.wall), open: ['top', 'bottom', 'none'].includes(a.shell.open) ? a.shell.open : 'top' }; }
  if (o.type === 'thread') { o.size[1] = o.size[0]; if (!o.pitch) o.pitch = coarsePitch(o.size[0]); }
  if (a.lip !== undefined) { const l = a.lip; if (!l || l.type === 'sharp' || !(l.r > 0)) delete o.lip; else o.lip = { t: l.type === 'chamfer' ? 'chamfer' : 'round', r: r3(l.r) }; }
  if (a.rotation) o.rot = a.rotation.map((v, i) => r2(Number(v ?? o.rot[i])));
  if (o.type === 'text' && (a.text !== undefined || a.font !== undefined) && !a.size) o.size[0] = r3(o.size[1] * textAspect(o.text, o.font));
  numField('pos.0', a.x); numField('pos.1', a.y); numField('pos.2', a.z);
}
function objInfo(o) {
  const b = boxOf(o);
  const info = { id: o.id, name: o.name, type: o.type, hole: !!o.hole, size: o.size, x: o.pos[0], y: o.pos[1], z: r3(b.min.z), rotation: o.rot };
  if (o.groupId) info.group = o.groupId;
  if (!o.hole) info.color = o.color;
  for (const [k, key] of [['text', 'text'], ['font', 'font'], ['round', 'round'], ['edge_type', 'edgeType'], ['edge_mode', 'edgeMode'], ['segments', 'segments'], ['wall', 'wall'], ['hidden', 'hidden'], ['teardrop', 'teardrop'], ['no_fit', 'noFit'], ['lip', 'lip'], ['expressions', 'expr'], ['pitch', 'pitch'], ['left_hand', 'leftHand'], ['shell', 'shell'], ['mirror', 'mirror'], ['ribs', 'ribs'], ['waves', 'waves'], ['side_ribs', 'sideRibs']]) if (o[key] !== undefined) info[k] = o[key];
  if (o.type === 'thread') info.thread = threadLabel(o);
  if (o.type === 'mesh') {
    info.source = o.mesh?.src; info.closed = meshState.get(o.mesh?.hash) !== 'hull';
    const k = o.mesh?.size0 ? o.size.map((v, i) => v / o.mesh.size0[i]) : [1, 1, 1];
    const cyl = (o.mesh?.faces || []).filter((f) => f.type === 'cyl');
    if (cyl.length) info.cylinders = cyl.slice(0, 40).map((f) => ({ d: r3(2 * f.r * Math.min(k[0], k[1])), hole: f.hole, length: r3(f.h) }));
  }
  if (o.type === 'box') { const es = edgeSpecs(o), cs = cornerSpecs(o); if (Object.keys(es).length) info.edges = es; if (Object.keys(cs).length) info.corners = cs; }
  if (o.type === 'cylinder') { const ce = cylEdgeSpecs(o); if (ce.top) info.edge_top = ce.top; if (ce.bottom) info.edge_bottom = ce.bottom; }
  if (o.lip) info.lip = { type: o.lip.t, r: o.lip.r };
  info.world_box = { min: b.min.toArray().map(r3), max: b.max.toArray().map(r3) };
  return info;
}
function modelInfo() {
  clearTimeout(recomputeTimer); recompute();
  const out = { units: 'mm', title: doc.sheet.title, objects: doc.objects.map(objInfo), groups: Object.values(doc.groups), print: { printer: doc.print.bed, printer_name: BEDS[doc.print.bed]?.label, fit: doc.print.fit } };
  if (result) {
    const b = new THREE.Box3().setFromArray(result.positions);
    out.result = { size: b.getSize(new V3()).toArray().map(r3), min: b.min.toArray().map(r3), max: b.max.toArray().map(r3), volume_cm3: r2(result.volume / 1000), triangles: result.indices.length / 3 };
  } else out.result = null;
  const w = $('#printWarn'); out.warnings = w.hidden ? [] : [w.textContent];
  if (drawing?.info?.scale) out.drawing_scale = scaleLabel(drawing.info.scale);
  return out;
}
function done(extra = {}) { clearTimeout(recomputeTimer); recompute(); return { ...extra, model: modelInfo() }; }
const API = {
  get_model: () => modelInfo(),
  list_options: () => ({
    shape_types: SHAPE_TYPES, templates: TEMPLATES.map((t) => ({ key: t.key, title: t.title, text: t.text })),
    drill_presets: DRILL_PRESETS.map((p) => ({ key: p.key, label: p.label })), printers: Object.entries(BEDS).map(([k, b]) => ({ key: k, ...b })),
    generators: F ? F.generators.map((g) => ({ key: g.key, title: g.title, text: g.text, params: g.params.map((p) => ({ key: p.k, label: p.label, default: p.def, min: p.min, max: p.max, unit: p.unit, options: p.options?.map((x) => x[0]) })) })) : [],
    variables: doc.vars || {},
    fonts: Object.keys(FONTS), colors: COLORS, edge_modes: { box: ['all', 'vertical'], cylinder: ['all', 'top', 'bottom'] }, edge_types: ['round', 'chamfer'],
  }),
  new_project: ({ template = 'empty', title } = {}) => {
    if (!TEMPLATES.some((t) => t.key === template)) throw new Error(`Unbekannte Vorlage: ${template}`);
    loadTemplate(template); if (title) { doc.sheet.title = title; commit(); renderSheetForm(); }
    return done();
  },
  add_shape: (a) => {
    const type = a.type;
    if (!SHAPE_TYPES.includes(type)) throw new Error(`Unbekannter Typ: ${type}`);
    const base = SHAPES[type];
    const o = {
      id: doc.nextId++, type, name: a.name || `${a.hole ? 'Bohrung' : base.label} ${doc.objects.length + 1}`, hole: !!a.hole,
      size: [...(base.size)], pos: [0, 0, 0], rot: [0, 0, 0], color: COLORS[(doc.nextId - 2) % COLORS.length], ...(base.extra || {}),
    };
    if (ROUND_TYPES.has(type)) o.segments = base.segments || 64;
    if (type === 'thread' && a.pitch === undefined) delete o.pitch;
    applyPatch(o, { x: 0, y: 0, z: 0, ...a });
    doc.objects.push(o); selIds = new Set(); afterDocChange();
    return done({ id: o.id });
  },
  update_object: (a) => {
    const o = objById(Number(a.id)); if (!o) throw new Error(`Objekt ${a.id} gibt es nicht`);
    applyPatch(o, a); afterDocChange();
    return done({ id: o.id });
  },
  delete_objects: ({ ids }) => {
    const set = new Set(ids.map(Number));
    doc.objects = doc.objects.filter((o) => !set.has(o.id)); cleanGroups(); selIds = new Set(); afterDocChange();
    return done();
  },
  duplicate_objects: ({ ids, dx = 10, dy = 10 }) => {
    const objs = doc.objects.filter((o) => ids.map(Number).includes(o.id));
    const newIds = cloneObjects(objs, 0);
    for (const id of newIds) { const o = objById(id); o.pos[0] = r3(o.pos[0] + dx); o.pos[1] = r3(o.pos[1] + dy); }
    afterDocChange(); return done({ ids: newIds });
  },
  group_objects: ({ ids, name, hole }) => {
    selIds = expandIds(ids.map(Number)); groupSelection();
    const gid = selected()[0]?.groupId;
    if (gid && name) doc.groups[gid].name = name;
    if (gid && hole !== undefined) doc.groups[gid].hole = !!hole;
    afterDocChange(); return done({ group: gid });
  },
  ungroup: ({ group }) => {
    const m = doc.objects.find((o) => o.groupId === group); if (!m) throw new Error(`Gruppe ${group} gibt es nicht`);
    selIds = expandIds([m.id]); ungroupSelection(); return done();
  },
  align: ({ ids, axis, mode }) => {
    const ax = { x: 0, y: 1, z: 2 }[axis] ?? Number(axis);
    selIds = expandIds(ids.map(Number)); alignSelection(ax, mode); return done();
  },
  drill: (a) => {
    const n = new V3(a.nx ?? 0, a.ny ?? 0, a.nz ?? 1).normalize();
    const name = drillAt(new V3(a.x, a.y, a.z), n, { preset: a.preset || 'free', dia: a.diameter || 5, depth: a.depth ?? null });
    return done({ created: name });
  },
  set_print: ({ printer, fit }) => {
    if (printer !== undefined) { if (!BEDS[printer]) throw new Error(`Unbekannter Drucker: ${printer}`); doc.print.bed = printer; rebuildBed(); }
    if (fit !== undefined) doc.print.fit = Number(fit);
    renderPrintForm(); commit(); return done();
  },
  set_sheet: (a) => {
    for (const k of ['title', 'number', 'material', 'author', 'company', 'tolerance', 'scale', 'showDims', 'showHidden', 'showCenter', 'showIso', 'section', 'sectionPos', 'showBom']) if (a[k] !== undefined) doc.sheet[k] = a[k];
    renderSheetForm(); commit(); drawingStale = true; ensureDrawing(); updateTitle(); return done();
  },
  set_view: ({ view = 'iso', layout: l }) => {
    if (l) setLayout(l);
    setView(view === 'fit' ? null : view); return { ok: true };
  },
  select: ({ ids = [] }) => { setSelection(ids.map(Number)); return { selected: [...selIds] }; },
  undo: () => { undo(); return done(); },
  redo: () => { redo(); return done(); },
  run_generator: ({ key, params, x, y }) => {
    const res = F.runGenerator(key, params || {}, x !== undefined || y !== undefined ? [x ?? 0, y ?? 0] : undefined);
    return done({ note: res.note || null, ids: [...selIds] });
  },
  list_library: () => ({ parts: F.libraryList() }),
  import_data: async ({ name, base64 }) => {
    const u8 = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const n = await importFile(name, u8.buffer);
    if (!n) throw new Error('Import fehlgeschlagen');
    return done({ imported: n, ids: [...selIds] });
  },
  pull_face: (a) => { pullFace(a); return done({ ids: [...selIds] }); },
  add_sketch: ({ points, closed, mode = 'extrude', height, thick, hollow, plane, segments, id }) => {
    if (!Array.isArray(points)) throw new Error('points fehlt');
    const sk = { pts: points.map((p) => (Array.isArray(p) ? { x: Number(p[0]), y: Number(p[1]), r: Number(p[2] || 0) } : { x: Number(p.x), y: Number(p.y), r: Number(p.r || 0) })),
      closed: mode === 'extrude' ? true : !!closed, mode, height: height ?? 10, thick: thick ?? 4, hollow: hollow ?? 0, plane: plane || 'xy', segs: segments || 96 };
    const nid = applySketch(sk, id != null ? objById(Number(id)) : null);
    return done({ id: nid });
  },
  make_lid: (a) => { const r = makeLid(a || {}); return done(r); },
  mirror_objects: ({ ids, axis, copy, plane }) => { if (ids) setSelectionIds(ids); const n = mirrorSelection({ axis, copy: copy !== false, plane }); return done({ mirrored: n, ids: [...selIds] }); },
  pattern_objects: ({ ids, ...a }) => { if (ids) setSelectionIds(ids); const n = patternSelection(a); return done({ count: n, ids: [...selIds] }); },
  split_object: ({ id, ...a }) => { if (id != null) setSelectionIds([id]); return done(splitSelection(a)); },
  insert_library_part: ({ name, vars, x, y }) => {
    const r = F.insertPart(name, vars || {}, x !== undefined || y !== undefined ? [x ?? 0, y ?? 0] : undefined);
    return done({ inserted: r.name, renamed_variables: r.renamed, ids: [...selIds] });
  },
  set_variables: ({ vars }) => {
    doc.vars = { ...(doc.vars || {}) };
    for (const [k, v] of Object.entries(vars || {})) {
      if (!/^[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*$/.test(k)) throw new Error(`Ungültiger Name: ${k}`);
      if (v === null || v === '') delete doc.vars[k]; else doc.vars[k] = String(v);
    }
    reevaluateVars(); renderVars(); afterDocChange();
    return done({ variables: doc.vars });
  },
  export_data: ({ kind }) => {
    clearTimeout(recomputeTimer); recompute();
    const name = baseName();
    if (kind === 'stl') { if (!result) throw new Error('Kein Körper vorhanden'); return { name: `${name}.stl`, base64: bytesToB64(stlBinary(result)) }; }
    if (kind === 'forma' || kind === 'formwerk') return { name: `${name}.forma`, text: JSON.stringify(doc, null, 1) };
    const d = ensureDrawing();
    if (kind === 'svg') return { name: `${name}.svg`, text: toSVG(d.prims, { forPrint: true }) };
    if (kind === 'dxf') return { name: `${name}.dxf`, text: toDXF(d.prims) };
    if (kind === 'pdf') return { name: `${name}.pdf`, html: pdfHtml(toSVG(d.prims, { forPrint: true })) };
    throw new Error(`Unbekanntes Format: ${kind}`);
  },
};
function bytesToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
let lastClaudeCall = 0;
function showClaudeBadge() {
  const el = $('#claudeBadge'); if (!el || !platform.native) return;
  el.hidden = false; lastClaudeCall = Date.now();
  clearTimeout(showClaudeBadge.t); showClaudeBadge.t = setTimeout(() => { el.hidden = true; }, 60000);
}
async function apiCall(tool, args, quiet = false) {
  const fn = API[tool];
  if (!fn) throw new Error(`Unbekanntes Werkzeug: ${tool}`);
  if (!quiet) showClaudeBadge();
  return JSON.parse(JSON.stringify(await fn(args || {})));
}




// ================================================================ Neu in dieser Version
const WHATS_NEW = [
  ['Schräge gerade ziehen', 'Läuft eine Seite eines STEP-Teils schräg zu, wählst du sie unter „Flächen bearbeiten“ an und drückst „Schräge gerade ziehen“. Forma bringt beide Seiten bis unten in eine Flucht mit dem geraden Stück darüber, die Spitze bleibt.'],
  ['Netze werden repariert', 'Fast geschlossene STL- und STEP-Netze flickt Forma jetzt selbst. Vorher hat es dort nur mit der Hülle gerechnet.'],
  ['STEP-Teile bearbeiten', 'Flächen entfernen, ziehen, Bohrungen ändern, Kanten runden und als STEP speichern, wie in 1.15.0.'],
];
function showWhatsNew() {
  const v = window.formwerkNative?.version ? null : null;
  const cur = '1.15.1';
  if (readLS('forma.seenVersion', '') === cur) return;
  writeLS('forma.seenVersion', cur);
  if (!doc.objects.length && !readLS('forma.everUsed', false)) { writeLS('forma.everUsed', true); return; }
  writeLS('forma.everUsed', true);
  setTimeout(() => openModal(`<h2>Neu in Forma ${cur}</h2><p class="sub">Beim ersten Öffnen eines STEP-Teils lädt Forma den CAD-Kern nach (gut 50 MB), danach geht es sofort.</p>
    <div class="wn">${WHATS_NEW.map(([t, d]) => `<div><b>${t}</b><p>${d}</p></div>`).join('')}</div>
    <div class="close-row"><button data-close class="primary">Los geht's</button></div>`), 600);
}

// ================================================================ 3D-Dateien importieren
function pickImport() {
  const inp = document.createElement('input');
  inp.type = 'file'; if (!isIOS) inp.accept = '.stl,.obj,.3mf,.step,.stp,.iges,.igs'; inp.multiple = true;
  inp.onchange = async () => { for (const f of inp.files) await importFile(f.name, await f.arrayBuffer()); };
  inp.click();
}
async function importFile(name, buf) {
  const kind = fileKind(name);
  if (!kind) { toast(`${name}: Format unbekannt`); return null; }
  const busy = kind === 'step' || kind === 'iges' ? toast(`${name} wird gelesen …`) : null;
  let parts;
  try { parts = await parseAny(name, buf); } catch (e) { toast(`${name}: ${e.message}`); return null; }
  // Gesamtmitte, damit Baugruppen ihre Lage zueinander behalten
  const gb = new THREE.Box3();
  for (const p of parts) for (let i = 0; i < p.pos.length; i += 3) gb.expandByPoint(new V3(p.pos[i], p.pos[i + 1], p.pos[i + 2]));
  const objects = [];
  let tris = 0;
  const base = name.replace(/\.[^.]+$/, '');
  let fileRef = null;
  if (kind === 'step' || kind === 'iges') {
    doc.files = doc.files || {};
    fileRef = 'f' + Date.now().toString(36);
    doc.files[fileRef] = pack(new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : buf));
  }
  parts.forEach((p, k) => {
    const b = new THREE.Box3();
    for (let i = 0; i < p.pos.length; i += 3) b.expandByPoint(new V3(p.pos[i], p.pos[i + 1], p.pos[i + 2]));
    const c = b.getCenter(new V3()), sz = b.getSize(new V3());
    const pos = new Float32Array(p.pos.length);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = p.pos[i] - c.x; pos[i + 1] = p.pos[i + 1] - c.y; pos[i + 2] = p.pos[i + 2] - c.z; }
    const faces = (p.faces || []).map((f) => (f.c ? { ...f, c: [f.c[0] - c.x, f.c[1] - c.y, f.c[2] - c.z] } : f));
    tris += p.idx.length / 3;
    const size0 = [sz.x, sz.y, sz.z].map((v) => Math.max(0.001, v));
    objects.push({
      type: 'mesh', name: parts.length > 1 ? (p.name && !/^Teil \d+$/.test(p.name) ? p.name : `${base} ${k + 1}`) : base,
      size: size0.map(r3), pos: [c.x - gb.getCenter(new V3()).x, c.y - gb.getCenter(new V3()).y, c.z], rot: [0, 0, 0],
      color: COLORS[(doc.nextId + k) % COLORS.length], groupId: parts.length > 1 ? 'G1' : undefined,
      mesh: { pos: b64FromBytes(new Uint8Array(pos.buffer)), idx: b64FromBytes(new Uint8Array(p.idx.buffer, p.idx.byteOffset, p.idx.byteLength)), size0, src: kind, faces, hash: `m${Date.now().toString(36)}${k}${p.idx.length}` },
      cad: fileRef ? { file: fileRef, ext: kind === 'iges' ? 'igs' : 'stp', origin: [c.x, c.y, c.z], match: { c: [c.x, c.y, c.z], size: [sz.x, sz.y, sz.z] } } : undefined,
    });
  });
  insertObjects({ objects, groups: parts.length > 1 ? { G1: { name: base, hole: false } } : {} });
  const holes = objects.reduce((n, o) => n + o.mesh.faces.filter((f) => f.type === 'cyl' && f.hole).length, 0);
  const broken = objects.filter((o) => meshState.get(o.mesh.hash) === 'hull').length;
  let msg = `${base} importiert: ${parts.length} Teil${parts.length > 1 ? 'e' : ''}, ${tris.toLocaleString('de-DE')} Dreiecke`;
  if (kind === 'step' || kind === 'iges') msg += (holes ? `, ${holes} Bohrungen erkannt` : '') + '. Mit „Flächen bearbeiten“ änderst du es wie in einem CAD-Programm';
  if (broken) msg += `. ${broken} Netz${broken > 1 ? 'e sind' : ' ist'} nicht geschlossen, Forma rechnet dort mit der Hülle.`;
  if (tris > 400000) msg += ' Sehr feines Netz, Rechnen kann dauern.';
  toast(msg);
  return objects.length;
}
// Dateien ins Fenster ziehen
window.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.items || [])].some((i) => i.kind === 'file')) e.preventDefault(); });
window.addEventListener('drop', async (e) => {
  const files = [...(e.dataTransfer?.files || [])].filter((f) => fileKind(f.name));
  if (!files.length) return;
  e.preventDefault();
  for (const f of files) await importFile(f.name, await f.arrayBuffer());
});

// ================================================================ Drücken / Ziehen
// Ganze Fläche: Körper wächst auf dieser Seite. Bereich: Rechteck auf der Fläche markieren,
// daraus wird ein Quader (nach außen) oder eine Tasche (nach innen) in der Gruppe des Körpers.
const pull = { phase: 'idle', face: null, rect: null, dist: 0, start: null, hover: null };
const pullGroup = new THREE.Group(); pullGroup.renderOrder = 11; overlay.add(pullGroup);
const pullLineMat = new THREE.LineBasicMaterial({ color: 0x1f6feb, depthTest: false });
const pullRectMat = new THREE.LineBasicMaterial({ color: 0xc2410c, depthTest: false });
const pullFillMat = new THREE.MeshBasicMaterial({ color: 0xc2410c, transparent: true, opacity: 0.18, depthTest: false, side: THREE.DoubleSide });
const pullPrevMat = new THREE.MeshBasicMaterial({ color: 0x1f6feb, transparent: true, opacity: 0.28, depthTest: false });
const pullArrowMat = new THREE.MeshBasicMaterial({ color: 0xc2410c, depthTest: false });
const AX = ['x', 'y', 'z'];
function faceAt(e) {
  const meshes = doc.objects.filter((o) => !o.hidden && !o.hole).map((o) => views.get(o.id)?.mesh).filter(Boolean);
  const hit = rayFrom(e).intersectObjects(meshes, false)[0];
  if (!hit) return null;
  const o = objById(hit.object.userData.id); if (!o) return null;
  const M4 = objectMatrix(o), inv = M4.clone().invert();
  const nl = hit.face.normal.clone(); // Geometrie liegt im lokalen System des Objekts
  const i = [0, 1, 2].reduce((b, k) => (Math.abs(nl.getComponent(k)) > Math.abs(nl.getComponent(b)) ? k : b), 0);
  if (Math.abs(nl.getComponent(i)) < 0.995) return { o, flat: false };
  const sign = Math.sign(nl.getComponent(i));
  const lp = hit.point.clone().applyMatrix4(inv);
  // nur echte Außenflächen (bündig mit der Körperhülle)
  if (Math.abs(lp.getComponent(i) - (sign * o.size[i]) / 2) > 0.05) return { o, flat: false, inner: true };
  const iu = (i + 1) % 3, iv = (i + 2) % 3;
  return { o, flat: true, i, sign, iu, iv, M4, inv, u: lp.getComponent(iu), v: lp.getComponent(iv) };
}
function faceLocalToWorld(f, u, v, w) { const p = new V3(); p.setComponent(f.iu, u); p.setComponent(f.iv, v); p.setComponent(f.i, w); return p.applyMatrix4(f.M4); }
function faceNormalWorld(f) { const n = new V3(); n.setComponent(f.i, f.sign); return n.transformDirection(f.M4).normalize(); }
function faceRect(f) { const hu = f.o.size[f.iu] / 2, hv = f.o.size[f.iv] / 2; return { u0: -hu, u1: hu, v0: -hv, v1: hv }; }
function rectLoop(f, rc, mat) {
  const w = (f.sign * f.o.size[f.i]) / 2;
  const pts = [[rc.u0, rc.v0], [rc.u1, rc.v0], [rc.u1, rc.v1], [rc.u0, rc.v1]].map(([u, v]) => faceLocalToWorld(f, u, v, w));
  const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), mat); l.renderOrder = 11; return l;
}
function rectFill(f, rc) {
  const w = (f.sign * f.o.size[f.i]) / 2;
  const p = [[rc.u0, rc.v0], [rc.u1, rc.v0], [rc.u1, rc.v1], [rc.u0, rc.v1]].map(([u, v]) => faceLocalToWorld(f, u, v, w));
  const g = new THREE.BufferGeometry().setFromPoints([p[0], p[1], p[2], p[0], p[2], p[3]]);
  const m = new THREE.Mesh(g, pullFillMat); m.renderOrder = 11; return m;
}
function pullCenter(f, rc) {
  const r = rc || faceRect(f);
  return faceLocalToWorld(f, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, (f.sign * f.o.size[f.i]) / 2);
}
function arrowLen(f) { return wppAt(pullCenter(f, pull.rect)) * 60; }
function drawPull() {
  pullGroup.clear();
  const f = pull.face || (pull.hover?.flat ? pull.hover : null);
  if (f) {
    pullGroup.add(rectLoop(f, faceRect(f), pullLineMat));
    if (pull.rect) { pullGroup.add(rectLoop(f, pull.rect, pullRectMat)); pullGroup.add(rectFill(f, pull.rect)); }
  }
  if (pull.face && (pull.phase === 'ready' || pull.phase === 'dragging')) {
    const f2 = pull.face, n = faceNormalWorld(f2), c = pullCenter(f2, pull.rect);
    const base = c.clone().addScaledVector(n, pull.dist);
    const L = arrowLen(f2), w = wppAt(base);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(w * 1.6, w * 1.6, L, 10), pullArrowMat);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(w * 5, w * 14, 16), pullArrowMat);
    const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n);
    shaft.quaternion.copy(q); tip.quaternion.copy(q);
    shaft.position.copy(base).addScaledVector(n, L / 2); tip.position.copy(base).addScaledVector(n, L + w * 7);
    shaft.renderOrder = tip.renderOrder = 12;
    pullGroup.add(shaft, tip);
    if (pull.rect && Math.abs(pull.dist) > 0.001 && !pull.live) {
      // Vorschau des neuen Quaders
      const rc = pull.rect, wv = (f2.sign * f2.o.size[f2.i]) / 2;
      const a = faceLocalToWorld(f2, rc.u0, rc.v0, wv), b = faceLocalToWorld(f2, rc.u1, rc.v1, wv + f2.sign * pull.dist);
      const size = new V3(); size.setComponent(f2.iu, rc.u1 - rc.u0); size.setComponent(f2.iv, rc.v1 - rc.v0); size.setComponent(f2.i, Math.abs(pull.dist));
      const g = new THREE.BoxGeometry(size.x, size.y, size.z);
      const m = new THREE.Mesh(g, pullPrevMat);
      m.position.copy(a.clone().add(b).multiplyScalar(0.5));
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().extractRotation(f2.M4));
      m.renderOrder = 11; pullGroup.add(m);
    }
  }
  updateLabels(); requestRender();
}
function pullReset() { if (pull.live) liveCancel(); Object.assign(pull, { phase: 'idle', face: null, rect: null, dist: 0, start: null, hover: null, snap0: null }); pullGroup.clear(); requestRender(); }
function onArrow(e) {
  if (!pull.face) return false;
  const f = pull.face, n = faceNormalWorld(f), base = pullCenter(f, pull.rect).addScaledVector(n, pull.dist);
  const a = toScreenPx(base), b = toScreenPx(base.clone().addScaledVector(n, arrowLen(f) + wppAt(base) * 14));
  const r = canvas.getBoundingClientRect(); const m = [e.clientX - r.left, e.clientY - r.top];
  const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((m[0] - a[0]) * vx + (m[1] - a[1]) * vy) / L2));
  return Math.hypot(a[0] + vx * t - m[0], a[1] + vy * t - m[1]) < 12;
}
function distAlong(e) {
  const f = pull.face, n = faceNormalWorld(f), P = pullCenter(f, pull.rect);
  const ray = rayFrom(e).ray, d = ray.direction, w0 = P.clone().sub(ray.origin);
  const b = n.dot(d), dd = n.dot(w0), ee = d.dot(w0), den = 1 - b * b;
  if (den < 1e-6) return pull.dist;
  return (b * ee - dd) / den;
}
function snapFace(f, u, v) {
  const hu = f.o.size[f.iu] / 2, hv = f.o.size[f.iv] / 2, s = doc.snap || 1;
  const su = Math.max(-hu, Math.min(hu, -hu + Math.round((u + hu) / s) * s));
  const sv = Math.max(-hv, Math.min(hv, -hv + Math.round((v + hv) / s) * s));
  return [su, sv];
}
function faceUV(e, f) {
  // Mausstrahl mit der Flächenebene schneiden
  const n = faceNormalWorld(f), P = pullCenter(f, null);
  const ray = rayFrom(e).ray, den = n.dot(ray.direction);
  if (Math.abs(den) < 1e-6) return null;
  const t = P.clone().sub(ray.origin).dot(n) / den;
  const lp = ray.origin.clone().addScaledVector(ray.direction, t).applyMatrix4(f.inv);
  return [lp.getComponent(f.iu), lp.getComponent(f.iv)];
}
function pullDown(e) {
  if ((pull.phase === 'ready') && onArrow(e)) { pull.phase = 'dragging'; pull.d0 = distAlong(e) - pull.dist; return; }
  const f = faceAt(e);
  if (!f || !f.flat) {
    if (f && !f.flat) toast(f.inner ? 'Das ist eine innere Fläche. Ziehen geht an der Außenseite des Körpers.' : 'Diese Fläche ist gewölbt oder schräg. Ziehen geht nur auf ebenen, geraden Flächen.');
    pullReset(); pullPanel(); return;
  }
  const [u, v] = snapFace(f, f.u, f.v);
  Object.assign(pull, { phase: 'down', face: f, rect: null, dist: 0, start: [u, v], sx: e.clientX, sy: e.clientY });
  setSelection([f.o.id]);
  drawPull();
}
function pullMove(e) {
  if (pull.phase === 'dragging') {
    let d = distAlong(e) - pull.d0;
    if (!e.altKey) d = snapV(d);
    if (!pull.rect) d = Math.max(-(pull.live?.size0?.[pull.face.i] ?? pull.face.o.size[pull.face.i]) + 0.2, d);
    liveSet(d); drawPull(); pullPanel(true); return;
  }
  if (pull.phase === 'down' || pull.phase === 'drawing') {
    if (pull.phase === 'down' && Math.hypot(e.clientX - pull.sx, e.clientY - pull.sy) < 5) return;
    pull.phase = 'drawing';
    const uv = faceUV(e, pull.face); if (!uv) return;
    const [u, v] = snapFace(pull.face, uv[0], uv[1]);
    const [u0, v0] = pull.start;
    pull.rect = { u0: Math.min(u0, u), u1: Math.max(u0, u), v0: Math.min(v0, v), v1: Math.max(v0, v) };
    drawPull(); pullPanel(true); return;
  }
  // Hover: Fläche hervorheben, Pfeil zeigt Zeiger
  if (pull.phase === 'ready' && onArrow(e)) { canvas.style.cursor = 'grab'; return; }
  canvas.style.cursor = 'crosshair';
  if (pull.phase === 'idle') { const f = faceAt(e); pull.hover = f?.flat ? f : null; drawPull(); }
}
function pullUp() {
  if (pull.phase === 'dragging') { pull.phase = 'ready'; liveCommit(); return; }
  if (pull.phase === 'down') { pull.phase = 'ready'; pull.rect = null; }
  else if (pull.phase === 'drawing') {
    const rc = pull.rect;
    pull.phase = 'ready';
    if (!rc || rc.u1 - rc.u0 < 0.05 || rc.v1 - rc.v0 < 0.05) pull.rect = null;
  }
  drawPull(); pullPanel();
}
// Live-Ziehen: Änderungen gehen sofort ins Modell, erst beim Loslassen wird ein Rückgängig-Schritt daraus
function liveStart() {
  const f = pull.face, o = objById(f.o.id); if (!o) return null;
  if (pull.live) return pull.live;
  pull.live = pull.rect
    ? { kind: 'region', o, nb: null, newGroup: false }
    : { kind: 'face', o, size0: [...o.size], pos0: [...o.pos], n: faceNormalWorld(f) };
  return pull.live;
}
let liveRecalc = 0;
function liveSet(d) {
  const L = liveStart(); if (!L) return;
  const f = pull.face, o = L.o;
  if (L.kind === 'face') {
    const ns = Math.max(0.1, L.size0[f.i] + d), dd = ns - L.size0[f.i];
    o.size[f.i] = r3(ns);
    o.pos = L.pos0.map((p, k) => r3(p + L.n.getComponent(k) * dd / 2));
  } else {
    const rc = pull.rect, wv = (f.sign * o.size[f.i]) / 2, out = d >= 0;
    const depth = Math.max(0.05, Math.abs(d)) + (out ? 0.02 : 0.5);
    const local = new V3();
    local.setComponent(f.iu, (rc.u0 + rc.u1) / 2); local.setComponent(f.iv, (rc.v0 + rc.v1) / 2);
    local.setComponent(f.i, out ? wv + f.sign * (Math.max(0.05, d) / 2 - 0.01) : wv - f.sign * (Math.abs(d) / 2 - 0.25));
    const size = [0, 0, 0]; size[f.iu] = rc.u1 - rc.u0; size[f.iv] = rc.v1 - rc.v0; size[f.i] = depth;
    if (!L.nb) {
      let gid = o.groupId && doc.groups[o.groupId] ? o.groupId : null;
      if (!gid) { gid = 'g' + doc.nextId++; doc.groups[gid] = { id: gid, name: o.name, hole: false, color: o.color }; o.groupId = gid; L.newGroup = gid; }
      L.nb = { id: doc.nextId++, type: 'box', noFit: true, rot: [...o.rot], groupId: gid, size: [1, 1, 1], pos: [0, 0, 0] };
      if (o.mirror) L.nb.mirror = [...o.mirror];
      doc.objects.push(L.nb);
    }
    Object.assign(L.nb, { name: out ? 'Gezogen' : 'Tasche', hole: !out, color: out ? o.color : '#8a94a3', size: size.map(r3), pos: local.applyMatrix4(objectMatrix(o)).toArray().map(r3) });
  }
  pull.dist = r3(d);
  syncScene();
  // Ergebnis mitrechnen, aber nicht bei jedem Mauszucken
  const now = performance.now();
  if (now - liveRecalc > Math.max(60, lastComputeMs * 1.5)) { liveRecalc = now; clearTimeout(recomputeTimer); recompute(); }
  else scheduleRecompute(Math.max(60, lastComputeMs));
}
function liveCancel() {
  const L = pull.live; if (!L) return;
  if (L.kind === 'face') { L.o.size = [...L.size0]; L.o.pos = [...L.pos0]; }
  else if (L.nb) {
    doc.objects = doc.objects.filter((x) => x !== L.nb);
    if (L.newGroup) { delete doc.groups[L.newGroup]; delete L.o.groupId; }
  }
  pull.live = null; syncScene(); scheduleRecompute();
}
function liveCommit() {
  const L = pull.live; if (!L) return;
  const d = pull.dist;
  if (Math.abs(d) < 0.001) { liveCancel(); return; }
  if (L.kind === 'face' && L.o.expr) { delete L.o.expr['size.' + pull.face.i]; for (let k = 0; k < 3; k++) delete L.o.expr['pos.' + k]; }
  toast(L.kind === 'face' ? `Fläche um ${fmt(d)} mm ${d > 0 ? 'herausgezogen' : 'hineingedrückt'}` : d > 0 ? `Bereich um ${fmt(d)} mm herausgezogen` : `Tasche ${fmt(-d)} mm tief`);
  pull.live = null;
  pullReset(); afterDocChange(); pullPanel();
}
function applyPull() {
  const f = pull.face; if (!f || !objById(f.o.id)) return pullReset();
  if (Math.abs(pull.dist) < 0.001) return;
  if (!pull.rect && f.o.size[f.i] + pull.dist < 0.1) { toast('So weit lässt sich die Fläche nicht hineindrücken'); return; }
  liveSet(pull.dist); liveCommit();
}
function pullPanel(live = false) {
  const out = $('#pullOut'); if (!out) return;
  const f = pull.face;
  if (!f || pull.phase === 'idle') { out.innerHTML = '<p class="hint">Fläche anklicken, um sie ganz zu ziehen. Auf der Fläche ein Rechteck aufziehen, um nur einen Bereich zu ziehen. Ziehen am Pfeil oder Abstand eintippen.</p>'; return; }
  const rc = pull.rect, full = faceRect(f);
  if (live && document.activeElement?.closest?.('#pullOut')) return;
  const ax = (k) => AX[k].toUpperCase();
  out.innerHTML = `<p class="hint">${rc ? `Bereich auf der Fläche ${f.sign > 0 ? '+' : '−'}${ax(f.i)} von „${f.o.name}“` : `Ganze Fläche ${f.sign > 0 ? '+' : '−'}${ax(f.i)} von „${f.o.name}“`}</p>
    ${rc ? `<div class="pgrid">
      <label>Breite (${ax(f.iu)})<input data-pp="w" value="${fmt(rc.u1 - rc.u0)}"></label><label>Höhe (${ax(f.iv)})<input data-pp="h" value="${fmt(rc.v1 - rc.v0)}"></label>
      <label>Abstand Kante ${ax(f.iu)}<input data-pp="u" value="${fmt(rc.u0 - full.u0)}"></label><label>Abstand Kante ${ax(f.iv)}<input data-pp="v" value="${fmt(rc.v0 - full.v0)}"></label></div>` : ''}
    <div class="pgrid big"><label>Abstand (mm, minus = hinein)<input data-pp="d" value="${fmt(pull.dist)}"></label><label>&nbsp;<button id="pullApply" class="primary">Anwenden</button></label></div>`;
  out.querySelectorAll('[data-pp]').forEach((i) => {
    i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { i.dispatchEvent(new Event('change')); if (i.dataset.pp === 'd') applyPull(); } if (e.key === 'Escape') { pullReset(); pullPanel(); } });
    i.addEventListener('change', () => {
      const v = parseNum(i.value); if (!Number.isFinite(v)) return;
      const k = i.dataset.pp;
      if (k === 'd') pull.dist = r3(v);
      else if (pull.rect) {
        const r = pull.rect;
        if (k === 'w') r.u1 = Math.min(full.u1, r.u0 + Math.max(0.1, v));
        if (k === 'h') r.v1 = Math.min(full.v1, r.v0 + Math.max(0.1, v));
        if (k === 'u') { const w = r.u1 - r.u0; r.u0 = Math.max(full.u0, Math.min(full.u1 - w, full.u0 + v)); r.u1 = r.u0 + w; }
        if (k === 'v') { const h = r.v1 - r.v0; r.v0 = Math.max(full.v0, Math.min(full.v1 - h, full.v0 + v)); r.v1 = r.v0 + h; }
      }
      drawPull();
    });
  });
  $('#pullApply').addEventListener('click', () => { const i = out.querySelector('[data-pp="d"]'); const v = parseNum(i.value); if (Number.isFinite(v)) pull.dist = r3(v); applyPull(); });
  if (!live) setTimeout(() => out.querySelector('[data-pp="d"]')?.focus(), 0);
}
// Für Claude/Gemini: Fläche oder Bereich ohne Maus ziehen
function pullFace({ id, face, dist, rect }) {
  const o = objById(Number(id)); if (!o) throw new Error(`Objekt ${id} gibt es nicht`);
  const m = /^([+-])([xyz])$/.exec(String(face || '').toLowerCase()); if (!m) throw new Error('face wie "+z", "-x"');
  dist = Number(dist); if (!Number.isFinite(dist) || !dist) throw new Error('dist fehlt (mm, minus = hinein)');
  if (rect && !['u', 'v', 'w', 'h'].every((k) => Number.isFinite(Number(rect[k])))) throw new Error('rect braucht {u, v, w, h} in mm');
  const i = AX.indexOf(m[2]), sign = m[1] === '+' ? 1 : -1, iu = (i + 1) % 3, iv = (i + 2) % 3;
  const M4 = objectMatrix(o);
  pull.face = { o, flat: true, i, sign, iu, iv, M4, inv: M4.clone().invert() };
  pull.rect = null;
  if (rect) {
    const full = faceRect(pull.face);
    const u0 = full.u0 + (rect.u ?? 0), v0 = full.v0 + (rect.v ?? 0);
    pull.rect = { u0, v0, u1: Math.min(full.u1, u0 + rect.w), v1: Math.min(full.v1, v0 + rect.h) };
  }
  pull.dist = Number(dist); pull.phase = 'ready';
  applyPull();
  return { ok: true };
}

// ================================================================ Skizze in einen Körper umsetzen
function sketchGeometry(sk) {
  const g = { };
  if (sk.mode === 'revolve') {
    if (sk.pts.length < 2) throw new Error('Für einen Drehkörper mindestens zwei Punkte setzen');
    const hollow = sk.hollow > 0 && !sk.closed;
    if (hollow) {
      const pts = sketchPath({ ...sk, closed: false }).map(([x, y]) => [Math.max(0, x), y]);
      const b = skBounds(pts), rr = sk.hollow / 2;
      g.type = 'revolve'; g.profilePath = { pts, thick: sk.hollow }; g.profile = undefined;
      g.size = [2 * (b.x1 + rr), 2 * (b.x1 + rr), b.h + 2 * rr];
    } else {
      const pr = sketchProfile(sk);
      if (pr.length < 3) throw new Error('Das Profil braucht eine Fläche');
      const b = skBounds(pr);
      if (b.x1 < 0.1 || b.h < 0.1) throw new Error('Das Profil muss rechts der Drehachse liegen');
      g.type = 'revolve'; g.profile = [pr]; g.profilePath = undefined;
      g.size = [2 * b.x1, 2 * b.x1, b.h];
    }
    g.segments = Math.max(24, Math.min(360, Math.round(sk.segs || 96)));
    g.rot = [0, 0, 0];
  } else if (sk.mode === 'path') {
    if (sk.pts.length < 2) throw new Error('Mindestens zwei Punkte setzen');
    const pts = sketchPath(sk), b = skBounds(pts), th = Math.max(0.2, sk.thick || 4);
    g.type = 'shape2d'; g.shape = { path: { pts, thick: th, closed: !!sk.closed } };
    g.size = [b.w + th, b.h + th, Math.max(0.2, sk.height || 10)];
    g.rot = sk.plane === 'xz' ? [90, 0, 0] : [0, 0, 0];
  } else {
    if (sk.pts.length < 3) throw new Error('Für eine Fläche mindestens drei Punkte setzen');
    const ol = sketchOutline(sk);
    if (selfIntersects(ol)) throw new Error('Die Linien der Skizze kreuzen sich');
    const b = skBounds(ol);
    g.type = 'shape2d'; g.shape = { polys: [ol] };
    g.size = [b.w, b.h, Math.max(0.2, sk.height || 10)];
    g.rot = sk.plane === 'xz' ? [90, 0, 0] : [0, 0, 0];
  }
  g.size = g.size.map(r3);
  return g;
}
function applySketch(sk, obj) {
  const g = sketchGeometry(sk);
  if (obj && objById(obj.id)) {
    const o = objById(obj.id);
    const bottom = boxOf(o).min.z;
    for (const k of ['profile', 'profilePath', 'shape']) delete o[k];
    Object.assign(o, g, { sketch: sk });
    for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
    if (o.type !== 'shape2d') delete o.sideRibs;
    o.pos[2] = r3(o.pos[2] + bottom - boxOf(o).min.z);
    selIds = new Set([o.id]); afterDocChange();
    return o.id;
  }
  const count = doc.objects.filter((o) => o.sketch).length + 1;
  const o = { ...g, name: `${sk.mode === 'revolve' ? 'Drehkörper' : sk.mode === 'path' ? 'Linie' : 'Skizze'} ${count}`, pos: [0, 0, 0], sketch: sk };
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  insertObjects({ objects: [o], groups: {} });
  return [...selIds][0];
}

// ================================================================ Spiegeln, Muster, Teilen, Deckel
function cloneSet(objs) {
  const gmap = new Map(), out = [];
  for (const o of objs) {
    const c = JSON.parse(JSON.stringify(o)); c.id = doc.nextId++;
    if (c.expr) { for (const k of Object.keys(c.expr)) if (k.startsWith('pos.')) delete c.expr[k]; }
    if (o.groupId && doc.groups[o.groupId]) {
      if (!gmap.has(o.groupId)) { const gid = 'g' + doc.nextId++; doc.groups[gid] = { ...doc.groups[o.groupId], id: gid }; gmap.set(o.groupId, gid); }
      c.groupId = gmap.get(o.groupId);
    }
    doc.objects.push(c); out.push(c);
  }
  return { objects: out, groups: [...gmap.values()] };
}
const rotMat = (o) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...o.rot.map(THREE.MathUtils.degToRad), 'XYZ'));
function setRotFromMat(o, m) {
  const e = new THREE.Euler().setFromRotationMatrix(m, 'XYZ');
  o.rot = [e.x, e.y, e.z].map((v) => { const d = r2(THREE.MathUtils.radToDeg(v)); return Math.abs(d) < 0.005 ? 0 : d; });
}
function stripPosExpr(o) { if (o.expr) { for (const k of Object.keys(o.expr)) if (k.startsWith('pos.')) delete o.expr[k]; if (!Object.keys(o.expr).length) delete o.expr; } }

function mirrorSelection({ axis = 'x', copy = true, plane = 'center' } = {}) {
  const objs = selected(); if (!objs.length) throw new Error('Nichts ausgewählt');
  const i = { x: 0, y: 1, z: 2 }[axis]; if (i === undefined) throw new Error('Achse x, y oder z');
  const c = boxOfMany(objs).getCenter(new V3()).toArray();
  const bb = boxOfMany(objs);
  // 'edge': Ebene an der Außenkante (positive Seite), Kopie liegt dann direkt daneben
  const pc = plane === 'zero' ? 0 : plane === 'edge' ? bb.max.getComponent(i) : c[i];
  const set = copy ? cloneSet(objs) : { objects: objs, groups: [] };
  const S = new THREE.Matrix4().makeScale(i === 0 ? -1 : 1, i === 1 ? -1 : 1, i === 2 ? -1 : 1);
  for (const o of set.objects) {
    o.pos[i] = r3(2 * pc - o.pos[i]);
    setRotFromMat(o, S.clone().multiply(rotMat(o)).multiply(S));
    const m = [...(o.mirror || [false, false, false])]; m[i] = !m[i];
    if (m.some(Boolean)) o.mirror = m; else delete o.mirror;
    stripPosExpr(o);
  }
  for (const gid of set.groups) doc.groups[gid].name += ' gespiegelt';
  if (copy) for (const o of set.objects) if (!o.groupId) o.name += ' gespiegelt';
  selIds = new Set(set.objects.map((o) => o.id));
  afterDocChange();
  return set.objects.length;
}
function patternSelection({ type = 'linear', axis = 'x', count = 3, dist = 20, angle = 360, center = 'selection' } = {}) {
  const objs = selected(); if (!objs.length) throw new Error('Nichts ausgewählt');
  const n = Math.max(2, Math.min(200, Math.round(count)));
  const i = { x: 0, y: 1, z: 2 }[axis] ?? 0;
  const all = [...objs];
  const c = center === 'zero' ? new V3() : boxOfMany(objs).getCenter(new V3());
  const step = type === 'circle' ? (Math.abs(angle) >= 359.99 ? angle / n : angle / (n - 1)) : 0;
  const axisV = new V3(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0);
  for (let k = 1; k < n; k++) {
    const set = cloneSet(objs);
    for (const o of set.objects) {
      if (type === 'circle') {
        const R = new THREE.Matrix4().makeRotationAxis(axisV, THREE.MathUtils.degToRad(step * k));
        const p = new V3(...o.pos).sub(c).applyMatrix4(R).add(c);
        o.pos = p.toArray().map(r3);
        setRotFromMat(o, R.clone().multiply(rotMat(o)));
      } else o.pos[i] = r3(o.pos[i] + dist * k);
    }
    all.push(...set.objects);
  }
  selIds = new Set(all.map((o) => o.id));
  afterDocChange();
  return n;
}
function splitSelection({ axis = 'z', at = null, gap = 10 } = {}) {
  const items = selItems();
  if (items.length !== 1) throw new Error('Bitte genau einen Körper oder eine Gruppe auswählen');
  let objs = items[0];
  let gid = objs[0].groupId && doc.groups[objs[0].groupId] ? objs[0].groupId : null;
  if (gid && doc.groups[gid].hole) throw new Error('Eine Bohrungsgruppe lässt sich nicht teilen');
  if (!gid) {
    if (objs[0].hole) throw new Error('Eine Bohrung lässt sich nicht teilen');
    gid = 'g' + doc.nextId++;
    doc.groups[gid] = { id: gid, name: objs[0].name, hole: false, color: objs[0].color };
    objs[0].groupId = gid;
  }
  objs = doc.objects.filter((o) => o.groupId === gid);
  const i = { x: 0, y: 1, z: 2 }[axis] ?? 2;
  const b = boxOfMany(objs.filter((o) => !o.hole));
  const sz = b.getSize(new V3()).toArray(), ce = b.getCenter(new V3()).toArray();
  const cut = at == null || at === '' ? ce[i] : Number(at);
  if (!(cut > b.min.getComponent(i) + 0.01 && cut < b.max.getComponent(i) - 0.01)) throw new Error('Die Schnittebene liegt nicht im Körper');
  const big = Math.max(...sz) * 2 + 20;
  const cutter = (sign, group) => {
    const size = sz.map((v) => v + 20); size[i] = big;
    const pos = [...ce]; pos[i] = cut + sign * big / 2;
    const o = { id: doc.nextId++, type: 'box', name: 'Schnitt', hole: true, noFit: true, size: size.map(r3), pos: pos.map(r3), rot: [0, 0, 0], color: '#8a94a3', groupId: group };
    doc.objects.push(o); return o;
  };
  const base = doc.groups[gid].name.replace(/ Teil [12]$/, '');
  const set = cloneSet(objs);
  const gB = set.groups[0];
  cutter(+1, gid); cutter(-1, gB);
  doc.groups[gid].name = base + ' Teil 1'; doc.groups[gB].name = base + ' Teil 2';
  for (const o of doc.objects) if (o.groupId === gB) o.pos[i] = r3(o.pos[i] + (i === 2 ? 0 : gap));
  if (i === 2) {
    // Oberteil neben das Unterteil legen statt darüber schweben zu lassen
    for (const o of doc.objects) if (o.groupId === gB) o.pos[0] = r3(o.pos[0] + sz[0] + gap);
  }
  selIds = new Set(doc.objects.filter((o) => o.groupId === gB || o.groupId === gid).map((o) => o.id));
  afterDocChange();
  return { parts: [doc.groups[gid].name, doc.groups[gB].name], at: cut };
}
// Behälter für den Deckel: ein Quader/Zylinder, einzeln oder als einziger Körper in seiner Gruppe
function lidBody(id) {
  if (id != null) { const o = objById(Number(id)); if (!o) throw new Error(`Objekt ${id} gibt es nicht`); return o; }
  const s = single(); if (s) return s;
  const cand = selected().filter((o) => !o.hole && (o.type === 'box' || o.type === 'cylinder'));
  const shelled = cand.filter((o) => o.shell);
  return shelled.length === 1 ? shelled[0] : cand.length === 1 ? cand[0] : null;
}
function makeLid({ id = null, kind = 'push', t, L, gap, pitch, wall } = {}) {
  const o = lidBody(id);
  if (!o || o.hole || !(o.type === 'box' || o.type === 'cylinder')) throw new Error('Bitte einen Quader oder Zylinder als Behälter auswählen');
  if (Math.abs(o.rot[0]) > 0.01 || Math.abs(o.rot[1]) > 0.01 || o.mirror?.[2]) throw new Error('Der Behälter muss aufrecht stehen (nur Drehung um Z)');
  if (o.type === 'cylinder' && Math.abs(o.size[0] - o.size[1]) > 0.01 && kind !== 'push' && kind !== 'over' && kind !== 'flat') throw new Error('Gewinde und Bajonett gehen nur bei runden Zylindern');
  const before = JSON.parse(JSON.stringify(o.shell || null));
  if (!o.shell || o.shell.open !== 'top') o.shell = { wall: wall || o.shell?.wall || 2, open: 'top' };
  if (wall) o.shell.wall = wall;
  const p = { ...defaultLidParams(o), ...Object.fromEntries(Object.entries({ t, L, gap, pitch }).filter(([, v]) => v != null && v !== '')) };
  let res;
  let autoWall = null;
  try { res = buildLid(o, kind, p); } catch (e) {
    // Für Gewinde ist die Wand oft zu dünn: ohne ausdrückliche Wandstärke automatisch verstärken
    if (e.needWall && !wall && e.needWall < Math.min(o.size[0], o.size[1]) / 4) {
      o.shell.wall = e.needWall; autoWall = e.needWall;
      try { res = buildLid(o, kind, p); } catch (e2) { e = e2; res = null; }
    }
    if (!res) { if (before) o.shell = before; else delete o.shell; throw e; }
  }
  if (res.shorten) {
    // Hals: Behälter wird kürzer, Unterkante bleibt, der Gewindering sitzt bis zur alten Oberkante
    o.size[2] = r3(o.size[2] - res.shorten); o.pos[2] = r3(o.pos[2] - res.shorten / 2);
    if (o.expr) delete o.expr['size.2'];
    for (const b of res.body) b.pos[2] = r3(b.pos[2] + res.shorten / 2);
  }
  // Behälter-Teile in die Welt übertragen
  const bm = new THREE.Matrix4().compose(new V3(...o.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(o.rot[2]))), new V3(1, 1, 1));
  let gid = o.groupId && doc.groups[o.groupId] ? o.groupId : null;
  if (res.body.length && !gid) {
    gid = 'g' + doc.nextId++;
    doc.groups[gid] = { id: gid, name: 'Behälter', hole: false, color: o.color };
    o.groupId = gid;
  }
  for (const b of res.body) {
    const m = bm.clone().multiply(new THREE.Matrix4().compose(new V3(...b.pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...b.rot.map(THREE.MathUtils.degToRad), 'XYZ')), new V3(1, 1, 1)));
    const pp = new V3(), q = new THREE.Quaternion(); m.decompose(pp, q, new V3());
    const nb = { ...b, id: doc.nextId++, size: b.size.map(r3), pos: pp.toArray().map(r3), color: b.hole ? '#8a94a3' : o.color, groupId: gid };
    setRotFromMat(nb, new THREE.Matrix4().makeRotationFromQuaternion(q));
    if (ROUND_TYPES.has(nb.type) && !nb.segments) nb.segments = 64;
    doc.objects.push(nb);
  }
  // Deckel als eigene Gruppe neben den Behälter legen
  const lidObjs = res.lid.map((l) => ({ ...l, size: l.size.map(r3), pos: l.pos.map(r3), groupId: 'L', rot: [l.rot[0], l.rot[1], r2(l.rot[2] + o.rot[2])], color: l.hole ? '#8a94a3' : '#f2a541' }));
  for (const l of lidObjs) { const v = new V3(l.pos[0], l.pos[1], 0).applyAxisAngle(new V3(0, 0, 1), THREE.MathUtils.degToRad(o.rot[2])); l.pos = [v.x, v.y, l.pos[2]]; }
  const bb = boxOf(o);
  const off = (bb.max.x - bb.min.x) / 2 + Math.max(o.size[0], o.size[1]) / 2 + 12;
  insertObjects({ objects: lidObjs, groups: { L: { name: res.title, hole: false, color: '#f2a541' } } }, { at: [r3(o.pos[0] + off), r3(o.pos[1])] });
  return { note: (autoWall ? `Die Wand wurde für das Gewinde auf ${fmt(autoWall)} mm verstärkt. ` : '') + (res.note || ''), lid: res.title, body_id: o.id };
}

// ================================================================ Erweiterungen 1.5
// Teile aus Generatoren oder Importen einfügen: IDs neu vergeben, Gruppen umbenennen, freien Platz suchen
function insertObjects(res, opts = {}) {
  const gmap = new Map();
  for (const [k, g] of Object.entries(res.groups || {})) {
    const gid = 'g' + doc.nextId++;
    doc.groups[gid] = { id: gid, name: g.name, hole: !!g.hole, color: g.color || res.objects.find((o) => o.groupId === k && !o.hole)?.color || '#2e86ab' };
    gmap.set(k, gid);
  }
  const created = [];
  for (const src of res.objects) {
    const o = JSON.parse(JSON.stringify(src));
    o.id = doc.nextId++;
    if (o.groupId) o.groupId = gmap.get(o.groupId);
    if (!o.groupId) delete o.groupId;
    o.rot = o.rot || [0, 0, 0];
    if (!o.color) o.color = COLORS[(o.id - 1) % COLORS.length];
    if (ROUND_TYPES.has(o.type) && !o.segments) o.segments = 64;
    if (o.type === 'text') o.size[0] = r3(o.size[1] * textAspect(o.text, o.font));
    doc.objects.push(o); created.push(o);
  }
  if (opts.reevaluate) reevaluateVars();
  const solids = created.filter((o) => !o.hole && !(o.groupId && doc.groups[o.groupId]?.hole));
  const b = boxOfMany(solids.length ? solids : created);
  const c = b.getCenter(new V3()), sz = b.getSize(new V3());
  let tx, ty;
  if (opts.at) [tx, ty] = opts.at;
  else {
    doc.objects = doc.objects.filter((o) => !created.includes(o));
    [tx, ty] = placeFree(snapV(controls.target.x), snapV(controls.target.y), [sz.x, sz.y]);
    doc.objects.push(...created);
  }
  const dz = -b.min.z;
  for (const o of created) { o.pos[0] = r3(o.pos[0] + tx - c.x); o.pos[1] = r3(o.pos[1] + ty - c.y); o.pos[2] = r3(o.pos[2] + dz); }
  selIds = new Set(created.map((o) => o.id));
  afterDocChange();
  setTimeout(() => setView(null), 30);
}
// Auswahl als Bauteil: Kopie der Körper und Gruppen, Vorschaubild, Vorschlag für den Namen
function selectionPart() {
  const objs = selected(); if (!objs.length) return null;
  const objects = JSON.parse(JSON.stringify(objs));
  const groups = {};
  for (const o of objects) if (o.groupId && doc.groups[o.groupId]) groups[o.groupId] = { name: doc.groups[o.groupId].name, hole: !!doc.groups[o.groupId].hole, color: doc.groups[o.groupId].color };
  for (const o of objects) { if (o.groupId && !groups[o.groupId]) delete o.groupId; delete o.id; }
  const items = selItems();
  const name = items.length === 1 ? (items[0][0].groupId && doc.groups[items[0][0].groupId] ? doc.groups[items[0][0].groupId].name : items[0][0].name) : `Bauteil aus ${items.length} Teilen`;
  return { objects, groups, name, thumb: thumbFor(objs) };
}
// kleines Vorschaubild nur der übergebenen Körper
function thumbFor(objs, px = 160) {
  try {
    const gids = {}; for (const o of objs) if (o.groupId && doc.groups[o.groupId]) gids[o.groupId] = doc.groups[o.groupId];
    const arr = computeResult(objs, gids, {});
    if (!arr) return '';
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(arr.indices, 1));
    const g2 = toCreasedNormals(geo, THREE.MathUtils.degToRad(30));
    const col = objs.find((o) => !o.hole)?.color || '#2e86ab';
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.5));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(1, -2, 3); sc.add(dl);
    sc.add(new THREE.Mesh(g2, new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 })));
    sc.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, edgeAngle(objs)), new THREE.LineBasicMaterial({ color: 0x1b2129, transparent: true, opacity: 0.45 })));
    geo.computeBoundingSphere();
    const bs = geo.boundingSphere;
    const w = canvas.width, h = canvas.height;
    const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 10000); cam.up.set(0, 0, 1);
    const dist = bs.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.05 * Math.max(1, h / w);
    cam.position.copy(bs.center).add(new V3(1, -1.3, 0.9).normalize().multiplyScalar(dist)); cam.lookAt(bs.center);
    const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    renderer.setClearColor(0xf3f5f8, 1); renderer.clear(); renderer.render(sc, cam);
    const out = document.createElement('canvas'); out.width = out.height = px;
    const side = Math.min(w, h);
    out.getContext('2d').drawImage(canvas, (w - side) / 2, (h - side) / 2, side, side, 0, 0, px, px);
    renderer.setClearColor(cc, ca); requestRender();
    geo.dispose(); g2.dispose();
    return out.toDataURL('image/jpeg', 0.82);
  } catch (e) { console.error(e); return ''; }
}
function setVars(vars) {
  doc.vars = { ...(doc.vars || {}) };
  for (const [k, v] of Object.entries(vars)) doc.vars[k] = String(v);
  renderVars();
}
function restoreSnapshot(snap) {
  doc.objects = snap.objects; doc.groups = snap.groups || {}; doc.vars = snap.vars || {};
  doc.nextId = Math.max(doc.nextId, ...doc.objects.map((o) => o.id + 1));
  selIds = new Set(); renderVars(); afterDocChange();
}
// Bild der 3D-Ansicht oder der Zeichnung als JPEG (Base64)
function captureView(area = '3d', maxW = 768, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const out = document.createElement('canvas');
    const finish = (srcCanvasOrImg, w, h) => {
      const k = Math.min(1, maxW / w);
      out.width = Math.round(w * k); out.height = Math.round(h * k);
      const g = out.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, out.width, out.height);
      g.drawImage(srcCanvasOrImg, 0, 0, out.width, out.height);
      resolve(out.toDataURL('image/jpeg', quality).split(',')[1]);
    };
    if (area === 'drawing') {
      const d = ensureDrawing();
      const img = new Image();
      img.onload = () => finish(img, 1188, 840);
      img.onerror = () => reject(new Error('Zeichnung konnte nicht gerendert werden'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(toSVG(d.prims, { forPrint: true }).replace('width="297mm" height="210mm"', 'width="1188" height="840"'));
      return;
    }
    const hiddenHandles = handleGroup.visible; handleGroup.visible = false;
    renderer.clear(); renderer.render(scene, camera);
    finish(canvas, canvas.width, canvas.height);
    handleGroup.visible = hiddenHandles; requestRender();
  });
}
function modelSummary() {
  const n = doc.objects.length;
  let t = `${n} Objekte`;
  if (result) { const b = new THREE.Box3().setFromArray(result.positions); const z = b.getSize(new V3()); t += `, Ergebnis ${fmt(z.x)} × ${fmt(z.y)} × ${fmt(z.z)} mm, ${fmt(result.volume / 1000)} cm³`; }
  return t;
}
function commandEntries() {
  const c = [];
  for (const [k, sh] of Object.entries(SHAPES)) c.push({ label: `Einfügen: ${sh.label}`, run: () => addShape(k) });
  for (const h of HOLES) c.push({ label: `Bohrung: ${h.label}`, run: () => addShape(h.key) });
  const L = [
    ['Neues Projekt', 'new', 'Strg+N'], ['Öffnen', 'open', 'Strg+O'], ['Speichern', 'save', 'Strg+S'], ['Rückgängig', 'undo', 'Strg+Z'],
    ['STL exportieren', 'export-stl'], ['Im Slicer öffnen', 'slicer'], ['Zeichnung als PDF', 'export-pdf'], ['Zeichnung als SVG', 'export-svg'], ['Zeichnung als DXF', 'export-dxf'],
    ['Generatoren', 'generators'], ['Bild oder SVG als Umriss', 'import-outline'], ['Ersatzteil aus Foto', 'import-part'], ['Relief / Lithophane', 'import-relief'],
    ['Skizze zeichnen', 'sketch'], ['Drücken/Ziehen', 'pull', 'P'], ['Deckel erstellen', 'lid'], ['Spiegeln', 'mirror'], ['Muster (linear oder im Kreis)', 'pattern'], ['Teilen', 'split'],
    ['Meine Bauteile verwalten', 'library'], ['Auswahl als Bauteil speichern', 'lib-save'], ['Werkzeug: Messen', 'measure', 'M'],
    ['Versionen', 'versions'], ['Als Webseite teilen', 'share'], ['An Claude übergeben', 'handoff'], ['Assistent (Gemini)', 'assistant'], ['Einstellungen', 'settings'],
    ['Gruppieren', 'group', 'Strg+G'], ['Gruppe auflösen', 'ungroup'], ['Auf Ebene legen', 'drop', 'D'], ['Duplizieren', 'duplicate', 'Strg+D'], ['Löschen', 'delete', 'Entf'],
    ['Maß in der Zeichnung setzen', 'dim-mode'], ['Detailansicht setzen', 'detail-mode'], ['Hilfe', 'help', '?'],
  ];
  for (const [label, cmd, hint] of L) c.push({ label, hint, run: () => COMMANDS[cmd]() });
  c.push({ label: 'Werkzeug: Bohren', hint: 'B', run: () => setTool('drill') });
  c.push({ label: 'Dunkelmodus umschalten', run: () => { writeLS('forma.theme', document.documentElement.classList.contains('dark') ? 'light' : 'dark'); applyTheme(); } });
  c.push({ label: 'Überhänge anzeigen', run: () => $('#overhangChk').click() });
  c.push({ label: 'Waagerechte Bohrungen als Tropfen', run: () => $('#btnTeardrop').click() });
  for (const [label, l] of [['Ansicht: nur 3D', '3d'], ['Ansicht: geteilt', 'split'], ['Ansicht: nur Zeichnung', 'sheet']]) c.push({ label, run: () => setLayout(l) });
  for (const [label, v] of [['Kamera: Iso', 'iso'], ['Kamera: Vorne', 'front'], ['Kamera: Oben', 'top'], ['Kamera: Links', 'left']]) c.push({ label, run: () => setView(v) });
  return c;
}
// Dunkelmodus
function applyTheme() {
  const t = readLS('forma.theme', 'light');
  const dark = t === 'dark' || (t === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', !!dark);
  const plane = bedGroup.children[0];
  if (plane?.material) { plane.material.color.set(dark ? 0x232a34 : 0xffffff); plane.material.opacity = dark ? 0.9 : 0.75; }
  edgeMat.color.set(dark ? 0xc8d0da : 0x1b2129);
  requestRender();
}
// Schichtvorschau
function updateLayerUi() {
  const pill = $('#layerPill');
  pill.hidden = !(showResult && result);
  if (pill.hidden) { if (layerZ != null) { layerZ = null; buildResultMesh(); } return; }
  const b = new THREE.Box3().setFromArray(result.positions);
  const lh = readLS('forma.layerHeight', 0.2);
  const n = Math.max(1, Math.ceil((b.max.z - Math.max(0, b.min.z)) / lh));
  const rng = $('#layerRange'); rng.max = String(n);
  if (layerZ == null) rng.value = String(n);
  const z0 = Math.max(0, b.min.z);
  $('#layerVal').textContent = `${rng.value} / ${n} · ${fmt(Math.min(b.max.z, z0 + Number(rng.value) * lh))} mm`;
}
$('#layerRange').addEventListener('input', (e) => {
  const b = new THREE.Box3().setFromArray(result.positions);
  const lh = readLS('forma.layerHeight', 0.2);
  const n = Number(e.target.max), i = Number(e.target.value);
  layerZ = i >= n ? null : Math.max(0, b.min.z) + i * lh;
  $('#layerVal').textContent = `${i} / ${n} · ${fmt(Math.min(b.max.z, Math.max(0, b.min.z) + i * lh))} mm`;
  buildResultMesh(); syncScene();
});
// Variablen
function renderVars() {
  const box = $('#varList'); if (!box) return;
  const vars = doc.vars || {};
  box.innerHTML = Object.entries(vars).map(([k, v]) => {
    const val = parseNum(v);
    return `<div class="var-row"><span title="${k}">${k}</span><input data-var="${k}" value="${String(v).replace(/"/g, '&quot;')}" title="= ${Number.isFinite(val) ? fmt(val) : 'Fehler'}"><button data-vdel="${k}" title="Löschen">×</button></div>`;
  }).join('');
}
function setVar(name, val) {
  doc.vars = { ...(doc.vars || {}) };
  if (val === null) delete doc.vars[name]; else doc.vars[name] = String(val).trim();
  const bad = reevaluateVars();
  renderVars(); afterDocChange();
  if (bad) toast(`${bad} Feld(er) konnten nicht berechnet werden`);
}
$('#varAdd').addEventListener('click', () => {
  const n = $('#varName').value.trim(), v = $('#varVal').value.trim();
  if (!/^[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*$/.test(n)) { toast('Name nur aus Buchstaben, Ziffern und _ (nicht mit Ziffer beginnen)'); return; }
  if (!Number.isFinite(parseNum(v || 'x'.repeat(0) || '0'))) { toast('Wert ist keine Zahl'); return; }
  setVar(n, v || '0'); $('#varName').value = ''; $('#varVal').value = '';
});
$('#varList').addEventListener('change', (e) => { const k = e.target.dataset.var; if (k) setVar(k, e.target.value); });
$('#varList').addEventListener('click', (e) => { const k = e.target.dataset.vdel; if (k) setVar(k, null); });
// Bohrungsoptionen im Inspektor
$('#noFitChk').addEventListener('change', (e) => { const s = single(); if (s) { s.noFit = e.target.checked || undefined; afterDocChange(); } });
$('#tearChk').addEventListener('change', (e) => { const s = single(); if (s) { s.teardrop = e.target.checked || undefined; afterDocChange(); } });
// ---------- Oberfläche: Rillen, Wellen, Seitenrillen ----------
const SURF = {
  ribs: { label: 'Rillen rundum', types: ['cylinder', 'box', 'shape2d'], key: 'ribs', def: { n: 40, depth: 1, style: 'rib', twist: 0 },
    fields: [['n', 'Anzahl'], ['depth', 'Tiefe (mm)'], ['style', 'Form', [['rib', 'Runde Rippen'], ['flute', 'Runde Rinnen'], ['wave', 'Weiche Wellen']]], ['twist', 'Verdrehung (°)']] },
  waves: { label: 'Rillen oben', types: ['box'], key: 'waves', def: { n: 8, amp: 1, dir: 'y', style: 'flute' },
    fields: [['n', 'Anzahl Wellen'], ['amp', 'Höhe (mm)'], ['dir', 'Richtung', [['y', 'quer (entlang X)'], ['x', 'längs (entlang Y)']]]] },
  side: { label: 'Rillen an den Seiten', types: ['box', 'cylinder', 'shape2d'], key: 'sideRibs', def: { n: 5, depth: 0.6 },
    fields: [['n', 'Anzahl Rillen'], ['depth', 'Tiefe (mm)']] },
};
function surfOf(o) { for (const [k, d] of Object.entries(SURF)) if (o[d.key]) return k; return ''; }
// Regler je Oberflächenart: [Feld, Beschriftung, min, max, Schritt] oder Auswahl-Knöpfe
const SURF_UI = {
  ribs: (o) => [['n', 'Anzahl', 4, o.type === 'cylinder' ? 160 : 240, 1], ['depth', 'Tiefe', 0.2, Math.max(0.5, Math.min(6, (o.shell ? o.shell.wall - 0.4 : Math.min(o.size[0], o.size[1]) / 6))), 0.1], ['twist', 'Drehung', -360, 360, 5], ['style', 'Form', [['rib', 'Rippen'], ['flute', 'Rinnen'], ['wave', 'Wellen']]]],
  waves: (o) => [['n', 'Anzahl', 1, 80, 1], ['amp', 'Tiefe', 0.2, Math.max(0.5, Math.min(8, o.size[2] - 0.4)), 0.1], ['style', 'Form', [['flute', 'Rinnen'], ['rib', 'Rippen'], ['wave', 'Wellen']]], ['dir', 'Richtung', [['y', 'Quer'], ['x', 'Längs']]]],
  side: (o) => [['n', 'Anzahl', 1, 40, 1], ['depth', 'Tiefe', 0.2, Math.max(0.5, Math.min(4, Math.min(o.size[0], o.size[1]) / 6)), 0.1]],
};
let surfFor = null;
function renderSurface(s) {
  const kinds = s && !s.hole ? Object.entries(SURF).filter(([, d]) => d.types.includes(s.type)) : [];
  $('#surfGroup').hidden = !kinds.length;
  if (!kinds.length) { surfFor = null; return; }
  const cur = surfOf(s);
  const short = { ribs: 'Rillen', waves: 'Oben', side: 'Ringe' };
  $('#surfChips').innerHTML = `<button data-sk="" class="${cur ? '' : 'on'}">Glatt</button>` + kinds.map(([k]) => `<button data-sk="${k}" class="${k === cur ? 'on' : ''}">${short[k]}</button>`).join('');
  // Regler nicht neu bauen, solange man gerade daran zieht
  const sig = `${s.id}|${cur}`;
  if (surfFor === sig && document.activeElement?.closest?.('#surfOpts')) return;
  surfFor = sig;
  if (!cur) { $('#surfOpts').innerHTML = ''; return; }
  const d = SURF[cur], v = s[d.key];
  $('#surfOpts').innerHTML = SURF_UI[cur](s).map(([f, label, a, b, step]) => Array.isArray(a)
    ? `<div class="slrow"><span>${label}</span><div class="segbtn">${a.map(([ov, ol]) => `<button data-sf="${f}" data-v="${ov}" class="${(v[f] ?? (cur === 'waves' && f === 'style' ? 'wave' : d.def[f])) === ov ? 'on' : ''}">${ol}</button>`).join('')}</div></div>`
    : `<div class="slrow"><span>${label}</span><input type="range" data-sf="${f}" min="${a}" max="${b}" step="${step}" value="${v[f] ?? d.def[f]}"><input class="slval" data-sv="${f}" value="${fmt(v[f] ?? d.def[f])}"></div>`).join('');
}
$('#surfChips').addEventListener('click', (e) => {
  const b = e.target.closest('button'); const s = single(); if (!b || !s) return;
  for (const d of Object.values(SURF)) delete s[d.key];
  const k = b.dataset.sk;
  if (k) s[SURF[k].key] = { ...SURF[k].def };
  if (k === 'ribs' && s.shell && s.ribs.depth >= s.shell.wall) s.ribs.depth = r3(s.shell.wall / 2);
  surfFor = null; afterDocChange();
});
// live: beim Ziehen am Regler sofort neu zeichnen, beim Loslassen als Schritt speichern
let surfLiveT = 0;
function surfLive(s) {
  syncScene();
  if (showResult) { const now = performance.now(); if (now - surfLiveT > Math.max(80, lastComputeMs * 1.5)) { surfLiveT = now; clearTimeout(recomputeTimer); recompute(); } else scheduleRecompute(Math.max(80, lastComputeMs)); }
}
$('#surfOpts').addEventListener('input', (e) => {
  const s = single(); const f = e.target.dataset.sf; if (!s || !f || e.target.type !== 'range') return;
  const k = surfOf(s); if (!k) return;
  const v = Number(e.target.value);
  s[SURF[k].key] = { ...s[SURF[k].key], [f]: f === 'n' ? Math.round(v) : r3(v) };
  const out = $(`#surfOpts [data-sv="${f}"]`); if (out) out.value = fmt(s[SURF[k].key][f]);
  surfLive(s);
});
$('#surfOpts').addEventListener('change', (e) => {
  const s = single(); if (!s) return; const k = surfOf(s); if (!k) return;
  const f = e.target.dataset.sv;
  if (f) { const v = parseNum(e.target.value); if (!Number.isFinite(v)) return; s[SURF[k].key] = { ...s[SURF[k].key], [f]: f === 'n' ? Math.max(1, Math.round(v)) : r3(v) }; const rg = $(`#surfOpts [data-sf="${f}"]`); if (rg) rg.value = String(v); }
  afterDocChange();
});
$('#surfOpts').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-sf]'); const s = single(); if (!b || !s) return;
  const k = surfOf(s); s[SURF[k].key] = { ...s[SURF[k].key], [b.dataset.sf]: b.dataset.v }; surfFor = null; afterDocChange();
});
$('#surfOpts').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); });
$('#btnEditSketch').addEventListener('click', () => { const s = single(); if (s?.sketch) F.editSketch(s); });
function setShell(patch) {
  const s = single(); if (!s) return;
  if (patch === null) delete s.shell;
  else s.shell = { wall: 2, open: s.type === 'cone' ? 'bottom' : s.type === 'sphere' ? 'none' : 'top', ...(s.shell || {}), ...patch };
  afterDocChange();
}
$('#shellChk').addEventListener('change', (e) => setShell(e.target.checked ? {} : null));
document.querySelectorAll('#shellOpen button').forEach((b) => b.addEventListener('click', () => setShell({ open: b.dataset.open })));
$('#shellWall').addEventListener('change', () => { const v = parseNum($('#shellWall').value); if (v > 0) setShell({ wall: r3(v) }); });
$('#shellRange').addEventListener('input', () => { const s = single(); if (!s?.shell) return; s.shell = { ...s.shell, wall: r3(Number($('#shellRange').value)) }; $('#shellWall').value = fmt(s.shell.wall); surfLive(s); });
$('#shellRange').addEventListener('change', () => afterDocChange());
$('#shellWall').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.dispatchEvent(new Event('change')); });
$('#btnLid').addEventListener('click', () => F.showLid());
$('#threadSize').addEventListener('change', (e) => {
  const s = single(); const d = Number(e.target.value); if (!s || !d) return;
  s.size[0] = s.size[1] = d; s.pitch = coarsePitch(d);
  afterDocChange();
});
$('#lhChk').addEventListener('change', (e) => { const s = single(); if (s) { s.leftHand = e.target.checked || undefined; afterDocChange(); } });
function setLip(t, r) {
  const s = single(); if (!s || !s.hole) return;
  if (t === 'sharp' || !(r > 0)) delete s.lip; else s.lip = { t, r: r3(r) };
  afterDocChange();
}
document.querySelectorAll('#lipType button').forEach((b) => b.addEventListener('click', () => {
  setLip(b.dataset.lip, parseNum($('#lipR').value) || 1);
  if (b.dataset.lip !== 'sharp' && !showResult) toast('Die Öffnungskante siehst du mit „Ergebnis“ an.');
}));
$('#lipR').addEventListener('change', () => { const s = single(); if (s?.lip) setLip(s.lip.t, parseNum($('#lipR').value)); });
$('#lipR').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.dispatchEvent(new Event('change')); });
$('#btnTeardrop').addEventListener('click', () => {
  let n = 0;
  for (const o of doc.objects) {
    if (!o.hole || o.type !== 'cylinder') continue;
    const ax = new V3(0, 0, 1).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...o.rot.map(THREE.MathUtils.degToRad), 'XYZ')));
    if (Math.abs(ax.z) < 0.3 && !o.teardrop) { o.teardrop = true; n++; }
  }
  if (n) { afterDocChange(); toast(`${n} Bohrung(en) als Tropfen geformt. Die Spitze zeigt nach oben und druckt ohne Stützen.`); }
  else toast('Keine waagerechten runden Bohrungen gefunden');
});
// Mehr-Menü
$('#btnMore').addEventListener('click', (e) => { e.stopPropagation(); $('#moreMenu').hidden = !$('#moreMenu').hidden; });
document.addEventListener('click', () => { $('#moreMenu').hidden = true; });

// Maße und Detail in der Zeichnung setzen
let sheetPick = null, pickA = null;
function setSheetPick(mode) {
  sheetPick = mode; pickA = null;
  if (mode && layout === '3d') setLayout('split');
  $('#btnDimMode').classList.toggle('on', mode === 'dim');
  $('#btnDetailMode').classList.toggle('on', mode === 'detail');
  $('#sheetHost').classList.toggle('picking', !!mode);
  document.querySelectorAll('.snapdot').forEach((d) => d.remove());
  if (mode === 'dim') toast('Zwei Punkte in einer Ansicht anklicken. Umschalt = schräges Maß. Esc beendet.');
  if (mode === 'detail') toast('Mittelpunkt des Details in einer Ansicht anklicken.');
}
function paperFromEvent(e) {
  const r = $('#sheetHost').getBoundingClientRect();
  return [(e.clientX - r.left - sheetView.x) / sheetView.k, (e.clientY - r.top - sheetView.y) / sheetView.k];
}
function viewAt(p) {
  const vr = drawing?.info?.viewRects; if (!vr) return null;
  for (const [n, q] of Object.entries(vr)) if (p[0] >= q[0] - 3 && p[0] <= q[2] + 3 && p[1] >= q[1] - 3 && p[1] <= q[3] + 3) return n;
  return null;
}
function snapAt(p) {
  const tol = 8 / sheetView.k;
  let best = null;
  for (const sp of drawing?.info?.snaps || []) {
    const d = Math.hypot(sp.p[0] - p[0], sp.p[1] - p[1]);
    if (d < tol && (!best || d < best.d)) best = { ...sp, d };
  }
  return best;
}
function snapDot(p) {
  const el = document.createElement('div'); el.className = 'snapdot';
  el.style.left = (sheetView.x + p[0] * sheetView.k) + 'px'; el.style.top = (sheetView.y + p[1] * sheetView.k) + 'px';
  $('#sheetHost').appendChild(el);
}
$('#sheetHost').addEventListener('pointerdown', (e) => {
  if (!sheetPick) return;
  e.stopImmediatePropagation();
  const p = paperFromEvent(e);
  if (sheetPick === 'detail') {
    const v = viewAt(p); if (!v) { toast('Bitte in eine der drei Ansichten klicken'); return; }
    const m = drawing.info.inverse[v](p[0], p[1]);
    const vs = drawing.info.viewSize[v];
    doc.sheet.detail = { view: v, c: m.map((x) => Math.round(x * 100) / 100), r: Math.round(Math.max(vs[0], vs[1]) * 0.14 * 10) / 10 };
    setSheetPick(null); commit(); renderDrawing(); renderDimList(); return;
  }
  const sp = snapAt(p); if (!sp) { toast('Kein Eckpunkt in der Nähe'); return; }
  if (!pickA) { pickA = sp; snapDot(sp.p); return; }
  if (sp.view !== pickA.view) { toast('Beide Punkte müssen in derselben Ansicht liegen'); return; }
  const dx = Math.abs(sp.m[0] - pickA.m[0]), dy = Math.abs(sp.m[1] - pickA.m[1]);
  const kind = e.shiftKey ? 'a' : dx >= dy * 2 ? 'h' : dy >= dx * 2 ? 'v' : 'a';
  doc.sheet.dims = [...(doc.sheet.dims || []), { view: sp.view, a: pickA.m, b: sp.m, kind, off: 8 }];
  pickA = null; document.querySelectorAll('.snapdot').forEach((d) => d.remove());
  commit(); renderDrawing(); renderDimList();
}, { capture: true });
function renderDimList() {
  const ul = $('#dimList'); if (!ul) return;
  const names = { front: 'Vorne', top: 'Oben', left: 'Links' };
  const rows = (doc.sheet.dims || []).map((d, i) => {
    const v = d.kind === 'h' ? Math.abs(d.b[0] - d.a[0]) : d.kind === 'v' ? Math.abs(d.b[1] - d.a[1]) : Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    return `<li><span>Maß ${fmt(v)} (${names[d.view]})</span><button data-ddel="${i}" title="Entfernen">×</button></li>`;
  });
  if (doc.sheet.detail) rows.push(`<li><span>Detail X (${names[doc.sheet.detail.view]})</span><button data-ddel="detail" title="Entfernen">×</button></li>`);
  ul.innerHTML = rows.join('');
}
$('#dimList').addEventListener('click', (e) => {
  const k = e.target.dataset.ddel; if (k === undefined) return;
  if (k === 'detail') delete doc.sheet.detail; else doc.sheet.dims.splice(Number(k), 1);
  commit(); renderDrawing(); renderDimList();
});

// Für Tests und Konsole
window.formwerk = {
  _face: { face, faceOp, exportStep },
  THREE,   get alignVisible() { return alignLines.visible; }, get doc() { return doc; }, get dragType() { return drag?.type || null; }, get sel() { return [...selIds]; }, get edgeState() { return { hoverEdge, edgeSel }; }, pickEdge, hitHandle, addShape, setSelection, setView, setLayout, recompute, applyField,
  undo, redo, ensureDrawing, loadDoc, loadTemplate, groupSelection, ungroupSelection, alignSelection, setTool, transformSelection,
  handles, selectionFrame, camera, canvas, api: { call: apiCall }, get F() { return F; }, insertObjects, captureView, setVar, setSheetPick, get drawing() { return drawing; }, get result() { return result; }, controls, requestRender,
};
