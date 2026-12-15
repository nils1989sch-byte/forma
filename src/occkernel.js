// Echter CAD-Kern (OpenCascade) für STEP-Teile: Flächen lesen, löschen, verschieben, Bohrungen ändern,
// Kanten runden, STEP schreiben. Läuft im Worker (occ-worker.js); hier nur die reinen Funktionen.

const TYPES = ['plane', 'cyl', 'cone', 'sphere', 'torus', 'bezier', 'bspline', 'revolution', 'extrusion', 'offset', 'other'];
const PR = (oc) => new oc.Message_ProgressRange_1();
const ev = (x) => (typeof x === 'object' && x !== null && 'value' in x ? x.value : x);

export function createKernel(oc) {
  const shapes = new Map();
  let next = 1;

  const faceList = (sh) => {
    const out = [];
    const ex = new oc.TopExp_Explorer_2(sh, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    while (ex.More()) { out.push(oc.TopoDS.Face_1(ex.Current())); ex.Next(); }
    ex.delete();
    return out;
  };
  const solidList = (sh) => {
    const out = [];
    const ex = new oc.TopExp_Explorer_2(sh, oc.TopAbs_ShapeEnum.TopAbs_SOLID, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    while (ex.More()) { out.push(oc.TopoDS.Solid_1(ex.Current())); ex.Next(); }
    ex.delete();
    return out;
  };
  const edgeList = (sh) => {
    const out = [];
    const map = new oc.TopTools_IndexedMapOfShape_1();
    oc.TopExp.MapShapes_1(sh, oc.TopAbs_ShapeEnum.TopAbs_EDGE, map);
    for (let i = 1; i <= map.Extent(); i++) out.push(oc.TopoDS.Edge_1(map.FindKey(i)));
    return out;
  };
  const reversed = (f) => ev(f.Orientation_1()) === ev(oc.TopAbs_Orientation.TopAbs_REVERSED);
  const xyz = (p) => [p.X(), p.Y(), p.Z()];

  function readFile(name, bytes) {
    const ext = name.toLowerCase().split('.').pop();
    const path = '/in.' + ext;
    oc.FS.writeFile(path, bytes);
    let shape;
    if (ext === 'bbrep') {
      shape = new oc.TopoDS_Shape();
      oc.BinTools.Read_2(shape, path, PR(oc));
    } else if (ext === 'brep') {
      shape = new oc.TopoDS_Shape();
      oc.BRepTools.Read_2(shape, path, new oc.BRep_Builder(), PR(oc));
    } else if (ext === 'igs' || ext === 'iges') {
      const r = new oc.IGESControl_Reader_1(); r.ReadFile(path); r.TransferRoots(PR(oc)); shape = r.OneShape();
    } else {
      const r = new oc.STEPControl_Reader_1(); r.ReadFile(path); r.TransferRoots(PR(oc)); shape = r.OneShape();
    }
    oc.FS.unlink(path);
    return shape;
  }

  function heal(shape) {
    try {
      const fix = new oc.ShapeFix_Shape_2(shape); fix.Perform(PR(oc)); return fix.Shape();
    } catch (e) { return shape; }
  }
  function unify(shape) {
    try {
      const u = new oc.ShapeUpgrade_UnifySameDomain_2(shape, true, true, false); u.Build(); return u.Shape();
    } catch (e) { return shape; }
  }

  function faceInfo(f, i) {
    const a = new oc.BRepAdaptor_Surface_2(f, true);
    const t = TYPES[ev(a.GetType())] || 'other';
    const p = new oc.GProp_GProps_1(); oc.BRepGProp.SurfaceProperties_1(f, p, false, false);
    const info = { i, type: t, area: p.Mass(), c: xyz(p.CentreOfMass()) };
    const rev = reversed(f);
    if (t === 'plane') {
      const pl = a.Plane(); const n = pl.Axis().Direction();
      info.n = xyz(n).map((v) => (rev ? -v : v));
    } else if (t === 'cyl') {
      const cy = a.Cylinder(); const ax = cy.Axis();
      info.r = cy.Radius(); info.o = xyz(ax.Location()); info.d = xyz(ax.Direction());
      info.hole = rev; // Normale zeigt zur Achse: Bohrung
    } else if (t === 'cone') {
      const co = a.Cone(); const ax = co.Axis();
      info.r = co.RefRadius(); info.angle = co.SemiAngle() * 180 / Math.PI; info.o = xyz(ax.Location()); info.d = xyz(ax.Direction());
      info.hole = rev;
    } else if (t === 'torus') {
      const to = a.Torus(); const ax = to.Axis();
      info.r = to.MinorRadius(); info.R = to.MajorRadius(); info.o = xyz(ax.Location()); info.d = xyz(ax.Direction());
    } else if (t === 'sphere') {
      info.r = a.Sphere().Radius();
    }
    a.delete();
    return info;
  }

  function triangulate(shape, quality = 1) {
    const box = bbox(shape);
    const diag = Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) || 1;
    let faces = faceList(shape);
    // vernetzen; wenn Flächen leer bleiben, mit anderen Werten noch einmal
    const tries = [[1, 0.25], [0.5, 0.2], [2, 0.35], [0.25, 0.15]];
    for (let k = 0; k < tries.length; k++) {
      if (k) oc.BRepTools.Clean(shape, true);
      new oc.BRepMesh_IncrementalMesh_2(shape, Math.max(0.003, diag * 0.0008 * tries[k][0] / quality), false, tries[k][1] / quality, false);
      const missing = faces.filter((f) => oc.BRep_Tool.Triangulation(f, new oc.TopLoc_Location_1(), 0).IsNull()).length;
      if (!missing) break;
    }
    const pos = [], idx = [], fid = [];
    faces.forEach((f, fi) => {
      const loc = new oc.TopLoc_Location_1();
      const h = oc.BRep_Tool.Triangulation(f, loc, 0);
      if (h.IsNull()) return;
      const tri = h.get();
      const tr = loc.Transformation();
      const base = pos.length / 3;
      for (let k = 1; k <= tri.NbNodes(); k++) { const p = tri.Node(k).Transformed(tr); pos.push(p.X(), p.Y(), p.Z()); }
      const rev = reversed(f);
      for (let k = 1; k <= tri.NbTriangles(); k++) {
        const t = tri.Triangle(k);
        const a = t.Value(1) - 1, b = t.Value(2) - 1, c = t.Value(3) - 1;
        if (rev) idx.push(base + a, base + c, base + b); else idx.push(base + a, base + b, base + c);
        fid.push(fi);
      }
    });
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx), fid: new Uint16Array(fid), faces: faces.map(faceInfo) };
  }

  function bbox(shape) {
    const b = new oc.Bnd_Box_1(); oc.BRepBndLib.Add(shape, b, false);
    if (b.IsVoid()) return [0, 0, 0, 0, 0, 0];
    const mn = b.CornerMin(), mx = b.CornerMax();
    return [mn.X(), mn.Y(), mn.Z(), mx.X(), mx.Y(), mx.Z()];
  }
  function volume(shape) { const p = new oc.GProp_GProps_1(); oc.BRepGProp.VolumeProperties_1(shape, p, false, false, false); return p.Mass(); }

  // kompakt speichern: binär, ohne Dreiecke (die rechnet Forma bei Bedarf neu)
  function writeBrep(shape) {
    oc.BinTools.Write_4(shape, '/out.bbrep', false, false, oc.BinTools_FormatVersion.BinTools_FormatVersion_CURRENT, PR(oc));
    const b = oc.FS.readFile('/out.bbrep'); oc.FS.unlink('/out.bbrep'); return b;
  }
  function writeStep(shape, name = 'Forma') {
    const w = new oc.STEPControl_Writer_1();
    w.Transfer(shape, oc.STEPControl_StepModelType.STEPControl_AsIs, true, PR(oc));
    w.Write('/out.stp');
    let txt = new TextDecoder().decode(oc.FS.readFile('/out.stp')); oc.FS.unlink('/out.stp');
    txt = txt.replace(/FILE_NAME\('[^']*'/, `FILE_NAME('${name.replace(/'/g, '')}.stp'`);
    return new TextEncoder().encode(txt);
  }

  function result(shape) {
    const id = next++;
    shapes.set(id, shape);
    const m = triangulate(shape);
    // Box aus dem Netz: die BRep-Box enthält Kontrollpunkte und Toleranzen und ist zu groß
    const P = m.pos; const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { if (P[i + k] < b[k]) b[k] = P[i + k]; if (P[i + k] > b[k + 3]) b[k + 3] = P[i + k]; }
    return { id, mesh: m, bbox: P.length ? b : bbox(shape), volume: volume(shape), brep: writeBrep(shape) };
  }
  const get = (id) => { const s = shapes.get(id); if (!s) throw new Error('Form nicht geladen'); return s; };

  const gp = {
    pnt: (p) => new oc.gp_Pnt_3(p[0], p[1], p[2]),
    dir: (d) => new oc.gp_Dir_4(d[0], d[1], d[2]),
    vec: (d) => new oc.gp_Vec_4(d[0], d[1], d[2]),
  };

  // Achsabschnitt einer Fläche entlang einer Achse
  function axisExtent(f, o, d) {
    const loc = new oc.TopLoc_Location_1();
    const h = oc.BRep_Tool.Triangulation(f, loc, 0);
    let lo = Infinity, hi = -Infinity;
    if (!h.IsNull()) {
      const tri = h.get(), tr = loc.Transformation();
      for (let k = 1; k <= tri.NbNodes(); k++) { const p = tri.Node(k).Transformed(tr); const s = (p.X() - o[0]) * d[0] + (p.Y() - o[1]) * d[1] + (p.Z() - o[2]) * d[2]; lo = Math.min(lo, s); hi = Math.max(hi, s); }
    }
    return [lo, hi];
  }
  function cylinderAlong(o, d, r, lo, hi, extra = 0.02) {
    const a = lo - extra, len = hi - lo + 2 * extra;
    const base = [o[0] + d[0] * a, o[1] + d[1] * a, o[2] + d[2] * a];
    const ax = new oc.gp_Ax2_3(gp.pnt(base), gp.dir(d));
    return new oc.BRepPrimAPI_MakeCylinder_3(ax, r, len).Shape();
  }
  const cut = (a, b) => { const op = new oc.BRepAlgoAPI_Cut_3(a, b, PR(oc)); op.Build(PR(oc)); if (!op.IsDone()) throw new Error('Abziehen ging nicht'); return op.Shape(); };
  const fuse = (a, b) => { const op = new oc.BRepAlgoAPI_Fuse_3(a, b, PR(oc)); op.Build(PR(oc)); if (!op.IsDone()) throw new Error('Verbinden ging nicht'); return op.Shape(); };

  function defeature(shape, faces) {
    const df = new oc.BRepAlgoAPI_Defeaturing();
    df.SetShape(shape); df.SetRunParallel(false); df.SetToFillHistory(false);
    for (const f of faces) df.AddFaceToRemove(f);
    df.Build(PR(oc));
    if (!df.IsDone() || df.HasErrors()) throw new Error('Die Flächen lassen sich nicht entfernen, die Nachbarflächen schließen die Lücke nicht.');
    return df.Shape();
  }

  // ---------- Schräge Seite gerade ziehen ----------
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const vnorm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const mkBox = (x0, y0, z0, x1, y1, z1) => new oc.BRepPrimAPI_MakeBox_4(new oc.gp_Pnt_3(x0, y0, z0), new oc.gp_Pnt_3(x1, y1, z1)).Shape();
  const common = (a, b) => { const o = new oc.BRepAlgoAPI_Common_3(a, b, PR(oc)); o.Build(PR(oc)); if (!o.IsDone()) throw new Error('Schnitt ging nicht'); return o.Shape(); };
  const gtrans = (sh, m) => { const g = new oc.gp_GTrsf_1(); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) g.SetValue(i + 1, j + 1, m[i][j]); g.SetValue(i + 1, 4, m[i][3]); } return new oc.BRepBuilderAPI_GTransform_2(sh, g, true).Shape(); };
  // Ausdehnung einer Form im Netz (genauer als die BRep-Box)
  function meshBox(sh) {
    new oc.BRepMesh_IncrementalMesh_2(sh, 0.02, false, 0.2, false);
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const f of faceList(sh)) {
      const loc = new oc.TopLoc_Location_1(); const hh = oc.BRep_Tool.Triangulation(f, loc, 0); if (hh.IsNull()) continue;
      const tri = hh.get(), trf = loc.Transformation();
      for (let k = 1; k <= tri.NbNodes(); k++) { const p = tri.Node(k).Transformed(trf); const q = [p.X(), p.Y(), p.Z()]; for (let j = 0; j < 3; j++) { if (q[j] < b[j]) b[j] = q[j]; if (q[j] > b[j + 3]) b[j + 3] = q[j]; } }
    }
    return isFinite(b[0]) ? b : null;
  }
  const sharesEdge = (f1, f2) => { const e2 = edgeList(f2); return edgeList(f1).some((e) => e2.some((x) => x.IsSame(e))); };
  function outerSolid(sh) {
    const shells = []; const ex = new oc.TopExp_Explorer_2(sh, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; ex.More(); ex.Next()) shells.push(oc.TopoDS.Shell_1(ex.Current()));
    if (shells.length < 2) return sh;
    let best = null, bv = -1;
    for (const s of shells) { const so = new oc.BRepBuilderAPI_MakeSolid_3(s).Solid(); const v = Math.abs(volume(so)); if (v > bv) { bv = v; best = so; } }
    return best;
  }
  function straighten(shape, faceIdx, depth = 0) {
    const all = faceList(shape); const inf = all.map((f, i) => faceInfo(f, i));
    const T = inf[faceIdx];
    if (!T || T.type !== 'plane') throw new Error('Bitte die schräge, ebene Seitenfläche wählen.');
    // Bezugsfläche: fast parallel (0,3° bis 25°), am liebsten direkt angrenzend
    const ang = (a, b) => Math.acos(Math.min(1, Math.abs(vdot(a, b)))) * 180 / Math.PI;
    const cands = inf.filter((x) => x.type === 'plane' && x.i !== T.i && vdot(x.n, T.n) > 0 && ang(x.n, T.n) > 0.3 && ang(x.n, T.n) < 25);
    if (!cands.length) throw new Error('Ich finde keine gerade Fläche, an der ich die Schräge ausrichten kann.');
    cands.sort((a, b) => (sharesEdge(all[b.i], all[T.i]) - sharesEdge(all[a.i], all[T.i])) || ang(a.n, T.n) - ang(b.n, T.n));
    const S = cands[0];
    const r = vnorm(vcross(S.n, T.n));
    let d = vnorm(vcross(S.n, r));
    if (vdot([T.c[0] - S.c[0], T.c[1] - S.c[1], T.c[2] - S.c[2]], d) > 0) d = d.map((v) => -v);
    // seitliche Richtung: Normale der geraden Fläche quer zu d, an eine Hauptachse gerastet
    let e = vnorm(S.n.map((v, i) => v - vdot(S.n, d) * d[i]));
    const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => (vdot(a, e) < 0 ? a.map((v) => -v) : a)).sort((a, b) => vdot(b, e) - vdot(a, e))[0];
    const snap = (v) => { const q = [0, 1, 2].find((i) => Math.abs(v[i]) > 0.99); return q === undefined ? v : v.map((x, i) => (i === q ? Math.sign(x) : 0)); };
    d = snap(d);
    if (vdot(ax, e) > 0.85 && Math.abs(vdot(ax, d)) < 1e-3) e = ax;
    else e = vnorm(e.map((v, i) => v - vdot(e, d) * d[i]));
    let b = vnorm(vcross(d, e)); e = vnorm(vcross(b, d));
    // in ein Rechenkoordinatensystem drehen: e = x, b = y, d = z
    const a3 = new oc.gp_Ax3_3(new oc.gp_Pnt_3(0, 0, 0), gp.dir(d), gp.dir(e));
    const toL = new oc.gp_Trsf_1(); toL.SetTransformation_2(a3);
    const ident = Math.abs(e[0] - 1) < 1e-12 && Math.abs(b[1] - 1) < 1e-12 && Math.abs(d[2] - 1) < 1e-12;
    const O = ident ? shape : new oc.BRepBuilderAPI_Transform_2(shape, toL, true).Shape();
    const L = (p) => [vdot(p, e), vdot(p, b), vdot(p, d)];
    const nT = L(T.n);
    const k = -nT[2] / nT[0];
    if (!isFinite(k) || Math.abs(k) < 1e-4) throw new Error('Die Fläche ist schon gerade.');
    const fL = faceList(O);
    const tb = meshBox(fL[T.i]), ob = meshBox(O), sb = meshBox(fL[S.i]);
    const zTop = tb[5], zBot = tb[2];
    const zTip = zBot + 0.04 * (zTop - zBot);
    const h = Math.min(1, 0.5 * (sb[5] - sb[2]));
    if (h < 0.05) throw new Error('Die gerade Fläche ist zu kurz.');
    // die größte ebene Fläche derselben Schräge rechnet am saubersten; liegt die Wahl auf der Gegenseite, gespiegelt suchen
    if (depth < 2) {
      const axI = [0, 1, 2].find((q) => Math.abs(e[q]) > 0.999);
      if (axI !== undefined && e[axI] < 0) {
        const mir = (v) => v.map((x, q) => (q === axI ? -x : x));
        const mn = mir(T.n), mc = mir(T.c);
        const g = inf.filter((x) => x.type === 'plane' && vdot(x.n, mn) > 0.999).sort((a, c) => Math.hypot(...a.c.map((v, q) => v - mc[q])) - Math.hypot(...c.c.map((v, q) => v - mc[q])))[0];
        if (g) return straighten(shape, g.i, depth + 1);
        throw new Error('Bitte die Schräge auf der anderen Seite wählen.');
      }
      if (depth === 0) {
        const kOf = (x) => { const m = L(x.n); return Math.abs(m[0]) > 1e-6 ? -m[2] / m[0] : NaN; };
        let best = null;
        for (const x of inf) if (x.type === 'plane' && Math.abs(kOf(x) - k) < 0.01 && L(x.c)[0] > 0 && Math.abs(L(x.n)[0]) > 0.5 && (!best || x.area > best.area)) best = x;
        if (best && best.i !== T.i) return straighten(shape, best.i, 2);
      }
    }
    if (tb[0] <= 0) throw new Error('Die Schräge muss außen liegen, links und rechts der Mitte.');
    // innerste Fläche, die mit der Schräge mitläuft, bestimmt die freie Mitte
    let xMin = tb[0];
    for (const f of fL) { const bb = meshBox(f); if (!bb) continue; if (Math.abs(bb[2] - zBot) < 1 && Math.abs(bb[5] - zTop) < 1 && bb[0] > 0 && bb[0] < xMin) xMin = bb[0]; }
    const xb = 0.92 * xMin;
    if (xb < 0.3) throw new Error('Die Schräge liegt zu nah an der Mitte.');
    const xEdge = Math.min(ob[3], -ob[0]) - 0.3;
    const t = k * (zTop + 0.02 - zTip); // Profil des Prismas stammt von zTop + 0.02
    // Gegenstück auf der anderen Seite?
    const mirror = inf.find((x) => x.type === 'plane' && x.i !== T.i && (() => { const m = L(x.n); return Math.abs(m[0] + nT[0]) < 0.02 && Math.abs(m[1] - nT[1]) < 0.02 && Math.abs(m[2] - nT[2]) < 0.02; })());
    const both = !!mirror;
    const tL = t;
    // Grundplatte: ebene Fläche quer zu y knapp unter der Schräge
    let yBase = NaN, bestD = Infinity;
    for (const x of inf) {
      if (x.type !== 'plane') continue; const m = L(x.n); if (Math.abs(Math.abs(m[1]) - 1) > 1e-3) continue;
      const lvl = L(x.c)[1];
      const dist = lvl < tb[1] - 1e-3 ? tb[1] - lvl : lvl > tb[4] + 1e-3 ? lvl - tb[4] : Infinity;
      if (dist < bestD) { bestD = dist; yBase = lvl; }
    }
    const up = isFinite(yBase) ? (yBase < tb[1] ? 1 : -1) : 1; // Körper liegt auf dieser Seite der Platte
    const B = 1e3;
    // 1) Mitte: gerade Zone als Prisma nach unten verlängern
    const sides = both ? [1, -1] : [1];
    let M = O;
    for (const sd of sides) {
      const z0 = zTop + 0.02;
      const P0 = common(O, sd > 0 ? mkBox(xb, -B, z0, xEdge, B, z0 + h) : mkBox(-xEdge, -B, z0, -xb, B, z0 + h));
      for (const f of faceList(P0)) {
        const fi = faceInfo(f, 0);
        if (fi.type !== 'plane' || Math.abs(fi.n[2]) < 0.999 || Math.abs(fi.c[2] - z0) > 1e-3) continue;
        const pr = new oc.BRepPrimAPI_MakePrism_1(f, new oc.gp_Vec_4(0, 0, zTip - 0.5 - z0), false, true).Shape();
        M = fuse(M, pr);
      }
    }
    // Bohrungen quer zur Laufrichtung wieder freischneiden
    let voids = null;
    for (const x of faceList(O).map((f, i) => [f, faceInfo(f, i)])) {
      const [f, fi] = x; if (!fi.hole || !['cyl', 'cone'].includes(fi.type) || Math.abs(fi.d[2]) > 0.5) continue;
      const [lo, hi] = axisExtent(f, fi.o, fi.d);
      const rr = fi.type === 'cyl' ? fi.r : (() => { const bb = meshBox(f); return 0.5 * Math.max(bb[3] - bb[0], bb[4] - bb[1], bb[5] - bb[2]); })();
      const env = cut(cylinderAlong(fi.o, fi.d, rr + 0.1, lo, hi, 0.05), O);
      voids = voids ? fuse(voids, env) : env;
    }
    if (voids) M = cut(M, voids);
    // 2) Spitze: seitlich verschieben, Mitte strecken, an der Plattenkontur kappen
    const tipBody = common(O, !isFinite(yBase) ? mkBox(-B, -B, -B, B, B, zTip) : up > 0 ? mkBox(-B, yBase, -B, B, B, zTip) : mkBox(-B, -B, -B, B, yBase, zTip));
    const pieces = [];
    const tr = (sh, m) => gtrans(sh, m);
    if (both) {
      pieces.push(tr(common(tipBody, mkBox(xb, -B, -B, B, B, B)), [[1, 0, 0, t], [0, 1, 0, 0], [0, 0, 1, 0]]));
      pieces.push(tr(common(tipBody, mkBox(-B, -B, -B, -xb, B, B)), [[1, 0, 0, -tL], [0, 1, 0, 0], [0, 0, 1, 0]]));
      pieces.push(tr(common(tipBody, mkBox(-xb, -B, -B, xb, B, B)), [[(2 * xb + t + tL) / (2 * xb), 0, 0, (t - tL) / 2], [0, 1, 0, 0], [0, 0, 1, 0]]));
    } else {
      pieces.push(tr(common(tipBody, mkBox(xb, -B, -B, B, B, B)), [[1, 0, 0, t], [0, 1, 0, 0], [0, 0, 1, 0]]));
      pieces.push(tr(common(tipBody, mkBox(0, -B, -B, xb, B, B)), [[(xb + t) / xb, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]]));
      pieces.push(common(tipBody, mkBox(-B, -B, -B, 0, B, B)));
    }
    if (isFinite(yBase)) {
      const ym = yBase - up * 0.65;
      const slab = common(O, mkBox(-B, ym - 0.1, -B, B, ym + 0.1, B));
      const env = gtrans(slab, [[1, 0, 0, 0], [0, 100, 0, -99 * ym], [0, 0, 1, 0]]);
      for (let i = 0; i < pieces.length; i++) pieces[i] = common(pieces[i], env);
    }
    M = cut(M, tipBody);
    const safeFuse = (a, c) => {
      const va = volume(a), vc = volume(c);
      let out = fuse(a, c); let v = volume(out);
      if (v < Math.max(va, vc) * 0.999) { out = fuse(c, a); v = volume(out); }
      if (v < Math.max(va, vc) * 0.999) throw new Error('Verbinden ging nicht');
      return out;
    };
    for (const p of pieces) M = safeFuse(M, p);
    M = outerSolid(unify(M));
    return ident ? M : new oc.BRepBuilderAPI_Transform_2(M, toL.Inverted(), true).Shape();
  }

  const ops = {
    // Flächen entfernen und die Lücke aus den Nachbarflächen schließen (wie „Fläche löschen“ in Fusion)
    remove(shape, { faces }) {
      const all = faceList(shape);
      return defeature(shape, faces.map((i) => all[i]));
    },
    // ebene Fläche herausziehen (dist > 0) oder hineindrücken
    move(shape, { face, dist }) {
      const all = faceList(shape); const f = all[face];
      const info = faceInfo(f, face);
      if (info.type !== 'plane') throw new Error('Verschieben geht bei ebenen Flächen.');
      const v = gp.vec(info.n.map((x) => x * dist));
      const prism = new oc.BRepPrimAPI_MakePrism_1(f, v, false, true).Shape();
      return unify(dist > 0 ? fuse(shape, prism) : cut(shape, prism));
    },
    // Bohrung auf neuen Durchmesser bringen
    diameter(shape, { faces, d: dia }) {
      const all = faceList(shape);
      const cyl = faces.map((i) => faceInfo(all[i], i)).filter((x) => x.type === 'cyl');
      if (!cyl.length) throw new Error('Bitte eine zylindrische Fläche wählen.');
      let s = shape;
      const main = cyl.sort((a, b) => b.area - a.area)[0];
      const f = all[main.i];
      const [lo, hi] = axisExtent(f, main.o, main.d);
      const r = dia / 2;
      if (main.hole) {
        if (r < main.r - 1e-4) s = defeature(s, [f]);
        return unify(cut(s, cylinderAlong(main.o, main.d, r, lo, hi, r < main.r ? 0 : 0.02)));
      }
      // Zapfen: größer anbauen, kleiner abdrehen
      if (r > main.r) return unify(fuse(s, cylinderAlong(main.o, main.d, r, lo, hi, 0)));
      const ring = cut(cylinderAlong(main.o, main.d, main.r + 50, lo, hi, 0), cylinderAlong(main.o, main.d, r, lo, hi, 0.1));
      return unify(cut(s, ring));
    },
    // Kanten der gewählten Flächen runden oder fasen; bei zwei Flächen nur deren gemeinsame Kanten
    fillet(shape, { faces, r, chamfer }) {
      const all = faceList(shape);
      const sel = faces.map((i) => all[i]);
      let edges = [];
      const fe = sel.map((f) => edgeList(f));
      if (sel.length === 2) {
        for (const e of fe[0]) if (fe[1].some((e2) => e2.IsSame(e))) edges.push(e);
      } else edges = fe.flat();
      if (!edges.length) throw new Error('Keine passenden Kanten gefunden.');
      let mk;
      if (chamfer) {
        mk = new oc.BRepFilletAPI_MakeChamfer(shape);
        for (const e of edges) mk.Add_2(r, e);
      } else {
        mk = new oc.BRepFilletAPI_MakeFillet(shape, oc.ChFi3d_FilletShape.ChFi3d_Rational);
        for (const e of edges) mk.Add_2(r, e);
      }
      mk.Build(PR(oc));
      if (!mk.IsDone()) throw new Error(chamfer ? 'Fase ging nicht, eventuell zu groß.' : 'Rundung ging nicht, eventuell zu groß.');
      return mk.Shape();
    },
    // schräge Seite so drehen, dass sie mit der geraden Fläche darüber fluchtet
    straighten(shape, { face }) { return straighten(shape, face); },
    // neue Bohrung senkrecht in eine ebene Fläche
    hole(shape, { face, at, d: dia, depth }) {
      const all = faceList(shape); const info = faceInfo(all[face], face);
      if (info.type !== 'plane') throw new Error('Bohrungen setze ich auf ebene Flächen.');
      const n = info.n; const into = n.map((x) => -x);
      const box = bbox(shape); const L = depth > 0 ? depth : Math.hypot(box[3] - box[0], box[4] - box[1], box[5] - box[2]) + 2;
      const start = [at[0] + n[0] * 0.05, at[1] + n[1] * 0.05, at[2] + n[2] * 0.05];
      const ax = new oc.gp_Ax2_3(gp.pnt(start), gp.dir(into));
      return cut(shape, new oc.BRepPrimAPI_MakeCylinder_3(ax, dia / 2, L + 0.05).Shape());
    },
  };

  return {
    // Datei lesen; bei mehreren Körpern den nehmen, der zur Box des Teils passt
    load({ name, bytes, match }) {
      let shape = heal(readFile(name, bytes));
      const solids = solidList(shape);
      if (solids.length > 1 && match) {
        let best = null, bestD = Infinity;
        for (const s of solids) {
          const b = bbox(s); const c = [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2]; const sz = [b[3] - b[0], b[4] - b[1], b[5] - b[2]];
          const dd = Math.hypot(c[0] - match.c[0], c[1] - match.c[1], c[2] - match.c[2]) + Math.hypot(sz[0] - match.size[0], sz[1] - match.size[1], sz[2] - match.size[2]);
          if (dd < bestD) { bestD = dd; best = s; }
        }
        shape = best;
      } else if (solids.length === 1) shape = solids[0];
      return result(shape);
    },
    op({ id, kind, args }) {
      const fn = ops[kind]; if (!fn) throw new Error('Unbekannte Aktion');
      const out = fn(get(id), args);
      if (!out || out.IsNull()) throw new Error('Ergebnis leer');
      if (volume(out) < 1e-6) throw new Error('Ergebnis hat kein Volumen');
      return result(out);
    },
    step({ id, name, matrix }) {
      let s = get(id);
      if (matrix) {
        // Lage, Drehung und Maßstab aus Forma übernehmen
        const g = new oc.gp_GTrsf_1();
        const m = matrix; // 4x4 spaltenweise (three.js)
        for (let r = 1; r <= 3; r++) for (let c = 1; c <= 3; c++) g.SetValue(r, c, m[(c - 1) * 4 + (r - 1)]);
        g.SetTranslationPart(new oc.gp_XYZ_2(m[12], m[13], m[14]));
        s = new oc.BRepBuilderAPI_GTransform_2(s, g, true).Shape();
      }
      return { bytes: writeStep(s, name) };
    },
    drop({ id }) { shapes.delete(id); return {}; },
    _dbg: { get, faceList, faceInfo, result, gp, unify, heal },
  };
}
