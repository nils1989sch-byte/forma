// Importe: Bild oder SVG als Umriss, Höhenfeld für Relief und Lithophane
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

export function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => reject(new Error('Bild konnte nicht geladen werden'));
    img.src = url;
  });
}

// Graustufen in begrenzter Auflösung
export function grayscale(img, maxSide) {
  const k = Math.min(1, maxSide / Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height));
  const w = Math.max(2, Math.round((img.naturalWidth || img.width) * k)), h = Math.max(2, Math.round((img.naturalHeight || img.height) * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); // Transparenz als Weiß
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) gray[i] = Math.round(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
  return { gray, w, h };
}

export function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (const v of gray) hist[v]++;
  const total = gray.length;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = total - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; th = t; }
  }
  // Klasse „dunkel“ umfasst Werte <= th, die Maske prüft aber „< Schwelle“
  return Math.min(254, th + 1);
}

function area(poly) { let a = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]); return a / 2; }
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

// geschlossene Kontur: am weitesten entfernten Punkt teilen, beide Hälften vereinfachen
function simplifyClosed(l, tol) {
  let fi = 0, fd = -1;
  for (let i = 1; i < l.length; i++) { const d = (l[i][0] - l[0][0]) ** 2 + (l[i][1] - l[0][1]) ** 2; if (d > fd) { fd = d; fi = i; } }
  const a = simplify(l.slice(0, fi + 1), tol), b = simplify([...l.slice(fi), l[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// Umrisse der Pixelfläche (mask: 1 = Material). Gibt Polygone mit y nach oben zurück.
export function traceMask(mask, w, h, { largestOnly = false, minArea = 12, tol = 0.8 } = {}) {
  const inside2 = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  const next = new Map(); // "x,y" -> Liste von Zielpunkten
  const add = (x0, y0, x1, y1) => { const k = x0 + ',' + y0; if (!next.has(k)) next.set(k, []); next.get(k).push([x1, y1]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    if (!inside2(x, y - 1)) add(x, y, x + 1, y);
    if (!inside2(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!inside2(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!inside2(x - 1, y)) add(x, y + 1, x, y);
  }
  const loops = [];
  for (const [start] of next) {
    while (next.get(start)?.length) {
      const loop = [];
      let k = start;
      let guard = 0;
      while (guard++ < 4e6) {
        const list = next.get(k);
        if (!list || !list.length) break;
        const [nx, ny] = list.pop();
        if (!list.length) next.delete(k);
        const [cx, cy] = k.split(',').map(Number);
        loop.push([cx, cy]);
        k = nx + ',' + ny;
        if (k === start) break;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  let polys = loops.map((l) => simplifyClosed(l, tol)).filter((p) => p.length >= 3 && Math.abs(area(p)) >= minArea);
  if (largestOnly && polys.length) {
    polys.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    const outer = polys[0];
    polys = [outer, ...polys.slice(1).filter((p) => inside(p[0], outer))];
  }
  return polys.map((p) => p.map(([x, y]) => [x, h - y]));
}

export function maskFromGray(gray, threshold, darkIsMaterial = true) {
  const m = new Uint8Array(gray.length);
  for (let i = 0; i < gray.length; i++) m[i] = darkIsMaterial ? (gray[i] < threshold ? 1 : 0) : (gray[i] >= threshold ? 1 : 0);
  return m;
}

// SVG-Datei in Polygone (y nach oben)
export function svgToPolys(text) {
  const data = new SVGLoader().parse(text);
  const polys = [];
  for (const path of data.paths) {
    const style = path.userData?.style || {};
    const filled = style.fill && style.fill !== 'none';
    const shapes = filled || !style.stroke || style.stroke === 'none' ? SVGLoader.createShapes(path) : [];
    for (const sh of shapes) {
      const { shape, holes } = sh.extractPoints(12);
      polys.push(shape.map((v) => [v.x, -v.y]));
      for (const hl of holes) polys.push(hl.map((v) => [v.x, -v.y]));
    }
  }
  return polys.filter((p) => p.length >= 3);
}

// Höhenfeld: hell = hoch (Relief) oder dunkel = dick (Lithophane)
export function heightField(img, res, lithophane) {
  const { gray, w, h } = grayscale(img, res);
  const out = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) out[i] = lithophane ? 255 - gray[i] : gray[i];
  let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return { nx: w, ny: h, data: btoa(s) };
}
