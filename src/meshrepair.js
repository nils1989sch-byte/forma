// Netz-Reparatur: Punkte verschweißen, T-Stöße an offenen Kanten auftrennen, entartete Dreiecke weg.
// Hilft bei STL/STEP-Netzen, die fast geschlossen sind (z. B. nach CAD-Booleschen Operationen).
export function repairMesh(pos, idx, tolRel = 1e-6) {
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const diag = Math.hypot(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
  const tol = Math.max(1e-6, diag * tolRel);
  // 1) verschweißen
  const map = new Map(); const P = []; const rm = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = Math.round(pos[i * 3] / tol) + ',' + Math.round(pos[i * 3 + 1] / tol) + ',' + Math.round(pos[i * 3 + 2] / tol);
    let j = map.get(k); if (j === undefined) { j = P.length / 3; map.set(k, j); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
    rm[i] = j;
  }
  let T = [];
  for (let t = 0; t < idx.length; t += 3) { const a = rm[idx[t]], b = rm[idx[t + 1]], c = rm[idx[t + 2]]; if (a !== b && b !== c && a !== c) T.push([a, b, c]); }
  const V = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  const segTol = diag * 2e-5;
  // 2) T-Stöße: offene Kanten an Punkten teilen, die auf ihnen liegen
  for (let pass = 0; pass < 4; pass++) {
    const cnt = new Map(); const key = (a, b) => (a < b ? a + '_' + b : b + '_' + a);
    for (const t of T) for (let i = 0; i < 3; i++) { const k = key(t[i], t[(i + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const open = []; const bverts = new Set();
    for (const [k, n] of cnt) if (n === 1) { const [a, b] = k.split('_').map(Number); open.push([a, b]); bverts.add(a); bverts.add(b); }
    if (!open.length) break;
    const bv = [...bverts];
    // Raster für schnelle Suche
    const cell = segTol * 2000; const grid = new Map(); const gk = (x, y, z) => Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
    for (const v of bv) { const p = V(v); const k = gk(...p); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(v); }
    const splits = new Map();
    for (const [a, b] of open) {
      const A = V(a), B = V(b); const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]; const L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2; if (!L2) continue;
      const lo = A.map((v, i) => Math.min(v, B[i]) - segTol), hi = A.map((v, i) => Math.max(v, B[i]) + segTol);
      const on = [];
      for (let x = Math.floor(lo[0] / cell); x <= Math.floor(hi[0] / cell); x++) for (let y = Math.floor(lo[1] / cell); y <= Math.floor(hi[1] / cell); y++) for (let z = Math.floor(lo[2] / cell); z <= Math.floor(hi[2] / cell); z++) {
        for (const v of grid.get(x + ',' + y + ',' + z) || []) {
          if (v === a || v === b) continue; const p = V(v);
          const s = ((p[0] - A[0]) * d[0] + (p[1] - A[1]) * d[1] + (p[2] - A[2]) * d[2]) / L2; if (s <= 1e-6 || s >= 1 - 1e-6) continue;
          const q = [A[0] + d[0] * s - p[0], A[1] + d[1] * s - p[1], A[2] + d[2] * s - p[2]];
          if (Math.hypot(...q) < segTol) on.push([s, v]);
        }
      }
      if (on.length) { on.sort((x, y) => x[0] - y[0]); splits.set(a < b ? a + '_' + b : b + '_' + a, { a, b, mids: on.map((x) => x[1]) }); }
    }
    if (!splits.size) break;
    const NT = [];
    for (const t of T) {
      let done = false;
      for (let i = 0; i < 3 && !done; i++) {
        const u = t[i], w = t[(i + 1) % 3], o = t[(i + 2) % 3];
        const s = splits.get(u < w ? u + '_' + w : w + '_' + u); if (!s) continue;
        const chain = s.a === u ? [u, ...s.mids, w] : [u, ...[...s.mids].reverse(), w];
        for (let j = 0; j + 1 < chain.length; j++) NT.push([chain[j], chain[j + 1], o]);
        done = true;
      }
      if (!done) NT.push(t);
    }
    T = NT;
  }
  // 3) kleine Löcher füllen (z. B. Flächen, die der CAD-Kern nicht vernetzt hat)
  {
    const dir = new Set(); for (const t of T) for (let i = 0; i < 3; i++) dir.add(t[i] + '>' + t[(i + 1) % 3]);
    const out = new Map(); let n = 0;
    for (const t of T) for (let i = 0; i < 3; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      if (!dir.has(b + '>' + a)) { if (!out.has(b)) out.set(b, []); out.get(b).push(a); n++; }
    }
    if (n && n < 4000) {
      const take = (v) => { const l = out.get(v); if (!l || !l.length) return undefined; return l.pop(); };
      for (const s0 of [...out.keys()]) {
        while (out.get(s0)?.length) {
          const path = [s0]; const pos = new Map([[s0, 0]]); let v = take(s0); let guard = 0;
          while (v !== undefined && guard++ < 5000) {
            if (pos.has(v)) {
              const k = pos.get(v); const cyc = path.slice(k);
              for (let i = 1; i + 1 < cyc.length; i++) T.push([cyc[0], cyc[i], cyc[i + 1]]);
              for (const w of cyc) pos.delete(w); path.length = k; path.push(v); pos.set(v, k);
              if (v === s0 && path.length === 1) break;
            } else { pos.set(v, path.length); path.push(v); }
            v = take(v);
          }
        }
      }
    }
  }
  const out = new Uint32Array(T.length * 3); T.forEach((t, i) => out.set(t, i * 3));
  return { pos: new Float32Array(P), idx: out };
}
