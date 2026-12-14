// Bohrungen per Klick und Schrauben-Vorlagen (Richtwerte für den 3D-Druck)
import * as THREE from 'three';

// Durchgangsbohrung nach ISO 273 (mittel), Senkkopf ISO 10642, Mutter ISO 4032
export const DRILL_PRESETS = [
  { key: 'free', label: 'Frei (Durchmesser eingeben)' },
  { key: 'm3', label: 'Schraube M3 (Ø3,4)', d: 3.4 },
  { key: 'm4', label: 'Schraube M4 (Ø4,5)', d: 4.5 },
  { key: 'm5', label: 'Schraube M5 (Ø5,5)', d: 5.5 },
  { key: 'm6', label: 'Schraube M6 (Ø6,6)', d: 6.6 },
  { key: 'm3s', label: 'M3 Senkkopf', d: 3.4, sink: 6.7 },
  { key: 'm4s', label: 'M4 Senkkopf', d: 4.5, sink: 9 },
  { key: 'm5s', label: 'M5 Senkkopf', d: 5.5, sink: 11.2 },
  { key: 'm3n', label: 'M3 mit Mutterfalle', d: 3.4, nut: [5.5, 2.4] },
  { key: 'm4n', label: 'M4 mit Mutterfalle', d: 4.5, nut: [7, 3.2] },
  { key: 'm5n', label: 'M5 mit Mutterfalle', d: 5.5, nut: [8, 4] },
  { key: 'magnet', label: 'Magnet Ø6 × 3', d: 6.2, depthDefault: 3.2 },
  { key: 'wood', label: 'Holzschraube 4 mm', d: 4.5, sink: 8 },
];

function rotFor(normal) {
  // lokale +Z-Achse zeigt ins Material (gegen die Flächennormale)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal.clone().negate().normalize());
  const e = new THREE.Euler().setFromQuaternion(q, 'XYZ');
  return [e.x, e.y, e.z].map((a) => Math.round(THREE.MathUtils.radToDeg(a) * 100) / 100);
}
const r3 = (v) => Math.round(v * 1000) / 1000;
const at = (p, n, dist) => p.clone().addScaledVector(n, dist).toArray().map(r3);

// point/normal: THREE.Vector3; thickness: Wandstärke bis zum Austritt (für "durch"); depth: null = durch
export function drillObjects({ point, normal, dia, depth, preset, thickness }) {
  const n = normal.clone().normalize();
  const rot = rotFor(n);
  const P = DRILL_PRESETS.find((p) => p.key === preset) || DRILL_PRESETS[0];
  const d = P.d || dia;
  let len, center;
  const dep = depth ?? P.depthDefault ?? null;
  if (dep == null) { len = (thickness || 10) + 2; center = at(point, n, -(len / 2 - 1)); }
  else { len = dep + 1; center = at(point, n, -(dep / 2) + 0.5); }
  const out = [{ type: 'cylinder', name: P.key === 'free' ? `Bohrung Ø${String(d).replace('.', ',')}` : P.label, hole: true, size: [d, d, r3(len)], pos: center, rot, segments: 48 }];
  if (P.sink) {
    const h = P.sink / 2 + 0.3, base = P.sink + 0.6;
    out.push({ type: 'cone', name: 'Senkung', hole: true, size: [base, base, r3(h)], pos: at(point, n, 0.3 - h / 2), rot, segments: 48,
      dimLabel: `Senk. Ø${String(P.sink).replace('.', ',')}×90°`, dimD: P.sink });
  }
  if (P.nut) {
    const [af, nh] = P.nut;
    const corners = r3((af + 0.3) / Math.cos(Math.PI / 6));
    const hh = nh + 0.2 + 0.5;
    out.push({ type: 'cylinder', name: 'Mutterfalle', hole: true, size: [corners, corners, r3(hh)], pos: at(point, n, 0.5 - hh / 2), rot, segments: 6 });
  }
  return out;
}
