// 2D-Skizzen: Punkte mit optionaler Eckenrundung, offen oder geschlossen.
// sketch = { pts: [{ x, y, r }], closed, mode: 'extrude' | 'revolve' | 'path', thick, height, segs }

// Rundungen an den Ecken einsetzen und als Punktliste ausgeben
export function filletPoints(pts, closed, segPerArc = 10) {
  const n = pts.length;
  if (n < 2) return pts.map((p) => [p.x, p.y]);
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const hasPrev = closed || i > 0, hasNext = closed || i < n - 1;
    if (!(p.r > 0) || !hasPrev || !hasNext) { out.push([p.x, p.y]); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const v1x = a.x - p.x, v1y = a.y - p.y, v2x = b.x - p.x, v2y = b.y - p.y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 < 1e-6 || l2 < 1e-6) { out.push([p.x, p.y]); continue; }
    const u1x = v1x / l1, u1y = v1y / l1, u2x = v2x / l2, u2y = v2y / l2;
    const cos = Math.max(-1, Math.min(1, u1x * u2x + u1y * u2y));
    const ang = Math.acos(cos);                       // Innenwinkel an der Ecke
    if (ang < 1e-3 || Math.PI - ang < 1e-3) { out.push([p.x, p.y]); continue; }
    // Abstand der Tangentenpunkte von der Ecke, begrenzt auf die halben Nachbarstrecken
    let r = p.r;
    let d = r / Math.tan(ang / 2);
    const dmax = Math.min(l1, l2) * 0.5;
    if (d > dmax) { d = dmax; r = d * Math.tan(ang / 2); }
    const t1x = p.x + u1x * d, t1y = p.y + u1y * d, t2x = p.x + u2x * d, t2y = p.y + u2y * d;
    const bx = u1x + u2x, by = u1y + u2y, bl = Math.hypot(bx, by);
    const cd = r / Math.sin(ang / 2);
    const cx = p.x + (bx / bl) * cd, cy = p.y + (by / bl) * cd;
    let a0 = Math.atan2(t1y - cy, t1x - cx), a1 = Math.atan2(t2y - cy, t2x - cx);
    let da = a1 - a0;
    while (da > Math.PI) da -= 2 * Math.PI;
    while (da < -Math.PI) da += 2 * Math.PI;
    const k = Math.max(3, Math.round(segPerArc * Math.abs(da) / (Math.PI / 2)));
    for (let j = 0; j <= k; j++) { const t = a0 + (da * j) / k; out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); }
  }
  return out;
}

export function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; } return a / 2; }

// Umriss für „Fläche hochziehen“ (gegen den Uhrzeigersinn)
export function sketchOutline(sk) {
  const pts = filletPoints(sk.pts, true);
  if (polyArea(pts) < 0) pts.reverse();
  return pts;
}
// Profil für „um Achse drehen“: x = Radius (>= 0), y = Höhe; offene Linie wird über die Achse geschlossen
export function sketchProfile(sk) {
  let pts = filletPoints(sk.pts, !!sk.closed).map(([x, y]) => [Math.max(0, x), y]);
  if (!sk.closed && pts.length >= 2) {
    const a = pts[0], b = pts[pts.length - 1];
    if (b[0] > 0.001) pts.push([0, b[1]]);
    if (a[0] > 0.001) pts.unshift([0, a[1]]);
  }
  if (polyArea(pts) < 0) pts.reverse();
  return pts;
}
// Mittellinie für „Linie mit Dicke“
export function sketchPath(sk) { return filletPoints(sk.pts, !!sk.closed); }

export function bounds(pts) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, x1, y0, y1, w: x1 - x0, h: y1 - y0 };
}

// Prüfen, ob sich Strecken kreuzen (Fläche wäre dann ungültig)
export function selfIntersects(pts) {
  const n = pts.length;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const a = pts[i], b = pts[(i + 1) % n], c = pts[j], d = pts[(j + 1) % n];
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  }
  return false;
}
