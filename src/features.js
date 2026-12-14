// Zusatzfunktionen: Generatoren, Importe, Versionen, Befehlspalette, Einstellungen,
// Teilen als Webseite, Übergabe an Claude und der Gemini-Assistent.
import { GENERATORS } from './generators.js';
import { loadImageFile, grayscale, otsu, maskFromGray, traceMask, svgToPolys, heightField } from './importers.js';
import { GEMINI_TOOLS, SYSTEM_PROMPT, toApiArgs } from './tools.js';
import { filletPoints, sketchOutline, sketchProfile, sketchPath, bounds, selfIntersects } from './sketch.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function readLS(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }
function writeLS(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* voll */ } }

export function initFeatures(ctx) {
  const { toast, openModal, closeModal, platform, fmt, parseNum } = ctx;

  // ================================================================ Generatoren
  function showGenerators(preselect) {
    const last = readLS('forma.genParams', {});
    let cur = GENERATORS.find((g) => g.key === preselect) || GENERATORS[0];
    const render = () => {
      const vals = { ...Object.fromEntries(cur.params.map((p) => [p.k, p.def])), ...(last[cur.key] || {}) };
      openModal(`<h2>Generatoren</h2><p class="sub">Maße eingeben, Forma baut das Teil und setzt es auf einen freien Platz.</p>
        <div class="gen-grid">
          <div class="gen-list">${GENERATORS.map((g) => `<button data-g="${g.key}" class="${g === cur ? 'on' : ''}">${esc(g.title)}</button>`).join('')}</div>
          <div class="gen-form">
            <p class="hint" style="margin-top:0">${esc(cur.text)}</p>
            ${cur.params.map((p) => p.type === 'select'
    ? `<label class="lf">${esc(p.label)}<select data-p="${p.k}">${p.options.map(([v, l]) => `<option value="${esc(v)}" ${String(vals[p.k]) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`
    : `<label class="lf">${esc(p.label)}${p.unit ? ` (${p.unit})` : ''}<input data-p="${p.k}" value="${esc(p.type === 'text' ? vals[p.k] : fmt(vals[p.k]))}" ${p.type === 'text' ? '' : 'inputmode="decimal"'}></label>`).join('')}
          </div>
        </div>
        <div class="close-row"><button data-close>Abbrechen</button><button id="genGo" class="primary">Einfügen</button></div>`);
      document.querySelectorAll('#modalCard [data-g]').forEach((b) => b.addEventListener('click', () => { cur = GENERATORS.find((g) => g.key === b.dataset.g); render(); }));
      $('#genGo').addEventListener('click', () => {
        const p = {};
        for (const def of cur.params) {
          const raw = document.querySelector(`#modalCard [data-p="${def.k}"]`).value;
          if (def.type === 'text' || def.type === 'select') { p[def.k] = raw; continue; }
          let v = parseNum(raw);
          if (!Number.isFinite(v)) v = def.def;
          v = Math.min(def.max ?? Infinity, Math.max(def.min ?? -Infinity, v));
          if (def.step === 1) v = Math.round(v);
          p[def.k] = v;
        }
        let res;
        try { res = runGenerator(cur.key, p); } catch (err) { toast(err.message); return; }
        last[cur.key] = p; writeLS('forma.genParams', last);
        closeModal();
        toast(res.note || `${cur.title} eingefügt`);
      });
    };
    render();
  }
  function runGenerator(key, params = {}, at) {
    const g = GENERATORS.find((x) => x.key === key);
    if (!g) throw new Error(`Unbekannter Generator: ${key}`);
    const valid = new Set(g.params.map((d) => d.k));
    const bad = Object.keys(params).filter((k) => !valid.has(k));
    if (bad.length) throw new Error(`Unbekannte Parameter ${bad.join(', ')}. Erlaubt: ${g.params.map((d) => `${d.k} (${d.label})`).join(', ')}`);
    const p = Object.fromEntries(g.params.map((d) => [d.k, d.def]));
    for (const d of g.params) if (params[d.k] !== undefined) {
      if (d.type === 'text') { p[d.k] = String(params[d.k]); continue; }
      if (d.type === 'select') {
        const v = String(params[d.k]);
        const opt = d.options.find(([ov, ol]) => ov.toLowerCase() === v.toLowerCase() || ol.toLowerCase() === v.toLowerCase());
        if (!opt) throw new Error(`${d.k} muss eins davon sein: ${d.options.map((x) => x[0]).join(', ')}`);
        p[d.k] = opt[0]; continue;
      }
      const v = Number(params[d.k]);
      if (!Number.isFinite(v)) throw new Error(`${d.k} muss eine Zahl sein`);
      p[d.k] = Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v));
    }
    if (g.check) { const msg = g.check(p); if (msg) throw new Error(msg); }
    const res = g.build(p, { textAspect: ctx.textAspect });
    ctx.insertObjects(res, { at });
    return res;
  }

  // ================================================================ Umriss aus Bild / SVG, Ersatzteil aus Foto
  function showOutlineImport(mode = 'outline') {
    const part = mode === 'part';
    openModal(`<h2>${part ? 'Ersatzteil aus Foto' : 'Bild oder SVG als Umriss'}</h2>
      <p class="sub">${part ? 'Das Teil flach auf weißes Papier legen und senkrecht von oben fotografieren, ohne Schatten. Die Breite misst du mit dem Messschieber.' : 'Logos, Zeichnungen oder SVG-Dateien werden zu einem Körper, den du hochziehen oder als Gravur nutzen kannst.'}</p>
      <div class="imp-grid">
        <canvas id="impCanvas" width="640" height="480"></canvas>
        <div class="imp-form">
          <label class="lf">Datei<input type="file" id="impFile" accept="image/*,.svg"></label>
          <label class="lf" id="thRow">Schwelle<input type="range" id="impTh" min="1" max="254" value="128"></label>
          <label class="chk"><input type="checkbox" id="impDark" checked> Dunkel = Material</label>
          <label class="chk"><input type="checkbox" id="impLargest" ${part ? 'checked' : ''}> Nur die größte Form</label>
          <label class="lf">Breite (mm)<input id="impW" value="${part ? 50 : 40}" inputmode="decimal"></label>
          <label class="lf">Höhe Z (mm)<input id="impH" value="${part ? 5 : 2}" inputmode="decimal"></label>
          <label class="chk"><input type="checkbox" id="impHole"> Als Gravur (Bohrung)</label>
          <p class="hint" id="impInfo">Noch keine Datei gewählt.</p>
        </div>
      </div>
      <div class="close-row"><button data-close>Abbrechen</button><button id="impGo" class="primary" disabled>Einfügen</button></div>`);
    let src = null; let polys = [];
    const cv = $('#impCanvas'), g = cv.getContext('2d');
    const redraw = () => {
      g.clearRect(0, 0, cv.width, cv.height);
      if (!src) return;
      let bw = src.w, bh = src.h;
      const k = Math.min(cv.width / bw, cv.height / bh) * 0.95;
      const ox = (cv.width - bw * k) / 2, oy = (cv.height - bh * k) / 2;
      if (src.img) { g.globalAlpha = 0.35; g.drawImage(src.img, ox, oy, bw * k, bh * k); g.globalAlpha = 1; }
      g.beginPath();
      for (const p of polys) p.forEach(([x, y], i) => { const px = ox + (x - src.minx) * k, py = oy + (src.h - (y - src.miny)) * k; i ? g.lineTo(px, py) : g.moveTo(px, py); });
      g.closePath();
      g.fillStyle = 'rgba(31,111,235,.25)'; g.fill('evenodd');
      g.strokeStyle = '#1f6feb'; g.lineWidth = 1.5; g.stroke();
    };
    const retrace = () => {
      if (!src) return;
      if (src.svg) polys = src.polys;
      else {
        const mask = maskFromGray(src.gray, Number($('#impTh').value), $('#impDark').checked);
        polys = traceMask(mask, src.w, src.h, { largestOnly: $("#impLargest").checked, tol: 1.4, minArea: Math.max(10, src.w * src.h * 0.0002) });
      }
      const pts = polys.reduce((n, p) => n + p.length, 0);
      $('#impInfo').textContent = polys.length ? `${polys.length} Kontur(en), ${pts} Punkte` : 'Keine Form gefunden. Schwelle oder „Dunkel = Material“ ändern.';
      $('#impGo').disabled = !polys.length;
      redraw();
    };
    $('#impFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        if (/\.svg$/i.test(f.name) || f.type === 'image/svg+xml') {
          const ps = svgToPolys(await f.text());
          let minx = Infinity, miny = Infinity, maxx = -Infinity, maxy = -Infinity;
          for (const p of ps) for (const [x, y] of p) { minx = Math.min(minx, x); miny = Math.min(miny, y); maxx = Math.max(maxx, x); maxy = Math.max(maxy, y); }
          src = { svg: true, polys: ps, w: maxx - minx, h: maxy - miny, minx, miny };
          $('#thRow').style.display = 'none';
        } else {
          const img = await loadImageFile(f);
          const gs = grayscale(img, 700);
          src = { img, gray: gs.gray, w: gs.w, h: gs.h, minx: 0, miny: 0 };
          $('#impTh').value = String(otsu(gs.gray));
          $('#thRow').style.display = '';
        }
        retrace();
      } catch (err) { toast(err.message); }
    });
    for (const id of ['#impTh', '#impDark', '#impLargest']) $(id).addEventListener('input', retrace);
    $('#impGo').addEventListener('click', () => {
      const W = parseNum($('#impW').value) || 40, H = parseNum($('#impH').value) || 2;
      const asp = ctx.shape2dAspect(polys);
      const clean = polys.map((p) => p.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]));
      ctx.insertObjects({
        objects: [{ type: 'shape2d', name: part ? 'Ersatzteil' : 'Umriss', hole: $('#impHole').checked, shape: { polys: clean }, size: [W, W / asp, H], pos: [0, 0, H / 2], rot: [0, 0, 0], color: '#7768ae' }],
        groups: {},
      });
      closeModal();
      toast(part ? 'Ersatzteil eingefügt. Bohrungen und Fasen kannst du jetzt ergänzen.' : 'Umriss eingefügt');
    });
  }

  // ================================================================ Relief / Lithophane
  function showReliefImport() {
    openModal(`<h2>Relief / Lithophane</h2>
      <p class="sub">Ein Lithophane zeigt das Foto, wenn man es gegen das Licht hält. Am besten senkrecht und mit weißem Filament drucken, 100 % Füllung.</p>
      <div class="imp-grid">
        <canvas id="relCanvas" width="640" height="480"></canvas>
        <div class="imp-form">
          <label class="lf">Datei<input type="file" id="relFile" accept="image/*"></label>
          <label class="lf">Art<select id="relMode"><option value="litho">Lithophane (dunkel = dick)</option><option value="relief">Relief (hell = hoch)</option></select></label>
          <label class="lf">Breite (mm)<input id="relW" value="100" inputmode="decimal"></label>
          <label class="lf">Grunddicke<input id="relMin" value="0.8" inputmode="decimal"></label>
          <label class="lf">Maximaldicke<input id="relMax" value="3" inputmode="decimal"></label>
          <label class="lf">Auflösung<input type="range" id="relRes" min="60" max="220" value="140"></label>
          <p class="hint" id="relInfo">Noch kein Bild gewählt.</p>
        </div>
      </div>
      <div class="close-row"><button data-close>Abbrechen</button><button id="relGo" class="primary" disabled>Einfügen</button></div>`);
    let img = null;
    const preview = () => {
      if (!img) return;
      const cv = $('#relCanvas'), g = cv.getContext('2d');
      const { gray, w, h } = grayscale(img, Number($('#relRes').value));
      const lit = $('#relMode').value === 'litho';
      const id = g.createImageData(w, h);
      for (let i = 0; i < w * h; i++) { const v = lit ? gray[i] : gray[i]; id.data.set([v, v, v, 255], i * 4); }
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; tmp.getContext('2d').putImageData(id, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      const k = Math.min(cv.width / w, cv.height / h);
      g.imageSmoothingEnabled = false;
      g.drawImage(tmp, (cv.width - w * k) / 2, (cv.height - h * k) / 2, w * k, h * k);
      $('#relInfo').textContent = `${w} × ${h} Punkte`;
    };
    $('#relFile').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { img = await loadImageFile(f); $('#relGo').disabled = false; preview(); } catch (err) { toast(err.message); }
    });
    for (const id of ['#relRes', '#relMode']) $(id).addEventListener('input', preview);
    $('#relGo').addEventListener('click', () => {
      const lit = $('#relMode').value === 'litho';
      const hf = heightField(img, Number($('#relRes').value), lit);
      const W = parseNum($('#relW').value) || 100;
      const minT = parseNum($('#relMin').value) || 0.8, maxT = Math.max(minT + 0.2, parseNum($('#relMax').value) || 3);
      const D = W * (hf.ny - 1) / (hf.nx - 1);
      ctx.insertObjects({ objects: [{ type: 'relief', name: lit ? 'Lithophane' : 'Relief', relief: hf, minT, size: [W, D, maxT], pos: [0, 0, maxT / 2], rot: [0, 0, 0], color: '#d8dde5' }], groups: {} });
      closeModal();
      toast(lit ? 'Lithophane eingefügt. Zum Drucken aufstellen: Drehung X = 90°.' : 'Relief eingefügt');
    });
  }

  // ================================================================ Versionen
  function showVersions() {
    const doc = ctx.doc;
    const list = doc.versions || [];
    openModal(`<h2>Versionen</h2><p class="sub">Zwischenstände mit Namen. Sie werden in der Projektdatei gespeichert.</p>
      <div class="var-add" style="grid-template-columns:1fr auto;margin-bottom:14px"><input id="verName" placeholder="Name, z. B. vor dem Kürzen"><button id="verSave" class="primary" style="padding:5px 12px">Aktuellen Stand speichern</button></div>
      <div class="ver-list">${list.length ? list.slice().reverse().map((v, i) => `<div class="ver"><img src="${v.thumb || ''}" alt=""><b>${esc(v.name)}</b><small class="muted">${esc(v.date)} · ${v.snapshot.objects.length} Objekte</small><div class="row2"><button data-vr="${list.length - 1 - i}">Wiederherstellen</button><button data-vd="${list.length - 1 - i}" class="danger">Löschen</button></div></div>`).join('') : '<p class="hint">Noch keine Version gespeichert.</p>'}</div>
      <div class="close-row"><button data-close>Schließen</button></div>`);
    $('#verSave').addEventListener('click', async () => {
      const d = ctx.doc;
      const name = $('#verName').value.trim() || `Version ${(d.versions?.length || 0) + 1}`;
      const thumb = await ctx.captureView('3d', 240, 0.7).then((b64) => 'data:image/jpeg;base64,' + b64).catch(() => '');
      d.versions = [...(d.versions || []), { name, date: new Date().toLocaleString('de-DE'), thumb, snapshot: JSON.parse(JSON.stringify({ objects: d.objects, groups: d.groups, vars: d.vars || {} })) }];
      ctx.commit(); showVersions(); toast('Version gespeichert');
    });
    document.querySelectorAll('[data-vr]').forEach((b) => b.addEventListener('click', () => {
      const v = ctx.doc.versions[Number(b.dataset.vr)];
      ctx.restoreSnapshot(JSON.parse(JSON.stringify(v.snapshot)));
      closeModal(); toast(`„${v.name}“ wiederhergestellt. Mit Strg+Z zurück.`);
    }));
    document.querySelectorAll('[data-vd]').forEach((b) => b.addEventListener('click', () => {
      ctx.doc.versions.splice(Number(b.dataset.vd), 1); ctx.commit(); showVersions();
    }));
  }

  // ================================================================ Befehlspalette
  function commandList() {
    const c = ctx.commandEntries();
    for (const g of GENERATORS) c.push({ label: `Generator: ${g.title}`, run: () => showGenerators(g.key) });
    return c;
  }
  function showPalette() {
    const box = $('#palette-cmd'); box.hidden = false;
    const inp = $('#pcInput'); inp.value = ''; inp.focus();
    let items = [], idx = 0;
    const all = commandList();
    const render = () => {
      const q = inp.value.toLowerCase().split(/\s+/).filter(Boolean);
      items = all.filter((c) => q.every((t) => c.label.toLowerCase().includes(t))).slice(0, 40);
      idx = Math.min(idx, Math.max(0, items.length - 1));
      $('#pcList').innerHTML = items.map((c, i) => `<li class="${i === idx ? 'on' : ''}" data-i="${i}"><span>${esc(c.label)}</span>${c.hint ? `<kbd>${esc(c.hint)}</kbd>` : ''}</li>`).join('');
    };
    const run = (i) => { const c = items[i]; box.hidden = true; if (c) c.run(); };
    inp.oninput = () => { idx = 0; render(); };
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'ArrowDown') { idx = Math.min(items.length - 1, idx + 1); render(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); render(); e.preventDefault(); }
      if (e.key === 'Enter') run(idx);
      if (e.key === 'Escape') box.hidden = true;
    };
    $('#pcList').onclick = (e) => { const li = e.target.closest('li'); if (li) run(Number(li.dataset.i)); };
    box.onclick = (e) => { if (e.target === box) box.hidden = true; };
    render();
  }

  // ================================================================ Einstellungen
  async function showSettings() {
    const st = await platform.gemini.status();
    const theme = readLS('forma.theme', 'light');
    const model = readLS('forma.geminiModel', '');
    openModal(`<h2>Einstellungen</h2>
      <div class="imp-form" style="max-width:560px">
        <label class="lf">Darstellung<select id="setTheme"><option value="light">Hell</option><option value="dark">Dunkel</option><option value="system">Wie Windows</option></select></label>
        <label class="lf">Schichthöhe<input id="setLayer" value="${fmt(readLS('forma.layerHeight', 0.2))}" inputmode="decimal"></label>
        <label class="chk"><input type="checkbox" id="setTips" ${readLS('forma.tips', true) ? 'checked' : ''}> Hilfe beim Überfahren der Werkzeuge zeigen</label>
        <label class="chk"><input type="checkbox" id="setTipVid" ${readLS('forma.tipVideos', true) ? 'checked' : ''}> mit kurzem Video</label>
        <h3 style="margin:18px 0 6px">Gemini-Assistent</h3>
        <p class="hint">Den Schlüssel bekommst du in Google AI Studio. Forma speichert ihn verschlüsselt auf diesem Rechner, nicht in Projektdateien. ${st.hasKey ? '<b>Ein Schlüssel ist gespeichert.</b>' : 'Noch kein Schlüssel gespeichert.'}</p>
        <label class="lf">API-Schlüssel<input id="setKey" type="password" placeholder="${st.hasKey ? '•••••••• (zum Ändern neu eingeben)' : 'AIza…'}" autocomplete="off"></label>
        <label class="lf">Modell<select id="setModel"><option value="${esc(model)}">${esc(model || 'automatisch wählen')}</option></select></label>
        <div class="sheet-tools"><button id="setLoadModels">Modelle laden</button>${st.hasKey ? '<button id="setDelKey" class="danger">Schlüssel löschen</button>' : ''}</div>
      </div>
      <div class="close-row"><button data-close>Abbrechen</button><button id="setSave" class="primary">Speichern</button></div>`);
    $('#setTheme').value = theme;
    $('#setLoadModels').addEventListener('click', async () => {
      const k = $('#setKey').value.trim();
      if (k) await platform.gemini.setKey(k);
      try {
        const models = await platform.gemini.models();
        $('#setModel').innerHTML = `<option value="">automatisch wählen</option>` + models.map((m) => `<option value="${esc(m)}" ${m === model ? 'selected' : ''}>${esc(m)}</option>`).join('');
        toast(`${models.length} Modelle gefunden`);
      } catch (e) { toast('Modelle konnten nicht geladen werden: ' + e.message); }
    });
    $('#setDelKey')?.addEventListener('click', async () => { await platform.gemini.setKey(null); toast('Schlüssel gelöscht'); closeModal(); });
    $('#setSave').addEventListener('click', async () => {
      const k = $('#setKey').value.trim();
      if (k) await platform.gemini.setKey(k);
      writeLS('forma.theme', $('#setTheme').value); ctx.applyTheme();
      writeLS('forma.tips', $('#setTips').checked); writeLS('forma.tipVideos', $('#setTipVid').checked);
      writeLS('forma.geminiModel', $('#setModel').value);
      const lh = parseNum($('#setLayer').value); if (lh > 0.02 && lh < 2) writeLS('forma.layerHeight', lh);
      closeModal(); toast('Gespeichert');
    });
  }

  // ================================================================ Teilen als Webseite
  async function shareHtml() {
    const res = ctx.getResult();
    if (!res) { toast('Kein Körper vorhanden'); return; }
    let viewer = '';
    try { viewer = await (await fetch('viewer.js')).text(); } catch (e) { toast('Vorschau-Modul fehlt'); return; }
    const d = ctx.ensureDrawing();
    const data = {
      title: ctx.doc.sheet.title || 'Bauteil', date: new Date().toLocaleDateString('de-DE'),
      stl: ctx.bytesToB64(ctx.stlBinary(res)), svg: ctx.toSVG(d.prims, { forPrint: true }),
      info: ctx.modelSummary(),
    };
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(data.title)} – Forma</title></head><body><script>window.FORMA_DATA=${JSON.stringify(data).replace(/</g, '\\u003c')};</script><script>${viewer.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;
    const p = await platform.saveAs({ defaultName: `${ctx.baseName()}.html`, filters: [{ name: 'Webseite', extensions: ['html'] }], data: html, mime: 'text/html' });
    if (p) toast('Webseite gespeichert. Sie läuft ohne Forma in jedem Browser.');
  }

  // ================================================================ An Claude übergeben
  async function handoff() {
    const info = ctx.modelSummary();
    const text = `Ich arbeite in Forma am Projekt „${ctx.doc.sheet.title || 'Bauteil'}“ und möchte dort weitermachen. Bitte nutze die Forma-Werkzeuge (MCP) und lies zuerst get_model.\n` +
      `Aktueller Stand: ${info}.\nMein Wunsch: `;
    try { await navigator.clipboard.writeText(text); toast('Text kopiert. In Claude Desktop einfügen und deinen Wunsch ergänzen.'); }
    catch (e) { openModal(`<h2>An Claude übergeben</h2><p class="sub">Diesen Text in Claude Desktop einfügen:</p><textarea style="width:100%;height:140px">${esc(text)}</textarea><div class="close-row"><button data-close class="primary">OK</button></div>`); }
  }

  // ================================================================ Gemini-Assistent
  const as = { history: [], busy: false, stop: false };
  function asAdd(cls, text) {
    const el = document.createElement('div'); el.className = 'as-msg ' + cls; el.textContent = text;
    $('#asLog').appendChild(el); $('#asLog').scrollTop = 1e9; return el;
  }
  async function pickModel() {
    let m = readLS('forma.geminiModel', '');
    if (m) return m;
    const models = await platform.gemini.models();
    const ok = models.filter((x) => /flash/.test(x) && !/lite|image|tts|live|audio|embedding|thinking-exp/.test(x));
    m = (ok.sort().reverse()[0]) || models[0];
    if (!m) throw new Error('Kein passendes Gemini-Modell gefunden');
    writeLS('forma.geminiModel', m);
    return m;
  }
  function stepLabel(name, a) {
    const n = { add_shape: `${a.type || ''} ${a.name || ''}`, update_object: `Objekt ${a.id}`, drill: a.preset || 'Bohrung', run_generator: a.key, group_objects: a.name || '', screenshot: a.area || '3d' }[name];
    return `→ ${name}${n ? ': ' + n.trim() : ''}`;
  }
  async function asSend() {
    const text = $('#asText').value.trim();
    if (!text || as.busy) return;
    const st = await platform.gemini.status();
    if (!st.hasKey) { asAdd('err', 'Noch kein Gemini-Schlüssel gespeichert. Mehr ▾ > Einstellungen.'); return; }
    $('#asText').value = '';
    asAdd('user', text);
    as.history.push({ role: 'user', parts: [{ text: `${text}\n\n(Aktueller Stand: ${ctx.modelSummary()})` }] });
    as.busy = true; as.stop = false;
    $('#asSend').textContent = 'Stopp';
    let tokens = 0;
    try {
      const model = await pickModel();
      $('#asModel').textContent = model;
      for (let step = 0; step < 30 && !as.stop; step++) {
        const body = { systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] }, contents: as.history, tools: [{ functionDeclarations: GEMINI_TOOLS }], generationConfig: { temperature: 0.3 } };
        const res = await platform.gemini.generate(model, body);
        tokens += res.usageMetadata?.totalTokenCount || 0;
        const content = res.candidates?.[0]?.content;
        if (!content || !content.parts) { asAdd('err', 'Keine Antwort erhalten' + (res.candidates?.[0]?.finishReason ? ` (${res.candidates[0].finishReason})` : '')); break; }
        as.history.push(content);
        const texts = content.parts.filter((p) => p.text && !p.thought).map((p) => p.text).join('\n').trim();
        if (texts) asAdd('bot', texts);
        const calls = content.parts.filter((p) => p.functionCall);
        if (!calls.length) break;
        const parts = [], extra = [];
        for (const c of calls) {
          const { name, args = {} } = c.functionCall;
          asAdd('step', stepLabel(name, args));
          try {
            if (name === 'screenshot') {
              const b64 = await ctx.captureView(args.area || '3d', 768, 0.8);
              parts.push({ functionResponse: { name, response: { result: 'Bild folgt' } } });
              extra.push({ inlineData: { mimeType: 'image/jpeg', data: b64 } });
            } else {
              const r = await ctx.apiCall(name, toApiArgs(name, args));
              const slim = r && r.model ? { ...r, model: { objects: r.model.objects.length, result: r.model.result, warnings: r.model.warnings } } : r;
              parts.push({ functionResponse: { name, response: { result: name === 'get_model' ? r : slim } } });
            }
          } catch (e) {
            asAdd('err', `${name}: ${e.message}`);
            parts.push({ functionResponse: { name, response: { error: e.message } } });
          }
        }
        as.history.push({ role: 'user', parts: [...parts, ...extra] });
      }
      if (as.stop) asAdd('step', 'Angehalten.');
      if (tokens) asAdd('step', `${tokens.toLocaleString('de-DE')} Tokens`);
    } catch (e) {
      asAdd('err', e.message);
    } finally {
      as.busy = false; $('#asSend').textContent = 'Senden';
    }
  }
  function toggleAssistant(force) {
    const el = $('#assistant');
    el.hidden = force === undefined ? !el.hidden : !force;
    $('#btnAssistant').classList.toggle('primary', !el.hidden);
    if (!el.hidden) {
      $('#asText').focus();
      if (!$('#asLog').children.length) asAdd('bot', 'Beschreib, was du bauen möchtest. Ich lege die Teile in Forma an, du kannst jeden Schritt mit Strg+Z zurücknehmen.');
    }
  }
  $('#asSend').addEventListener('click', () => { if (as.busy) as.stop = true; else asSend(); });
  $('#asText').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); asSend(); } });
  $('#asClose').addEventListener('click', () => toggleAssistant(false));
  $('#asClear').addEventListener('click', () => { as.history = []; $('#asLog').innerHTML = ''; toggleAssistant(true); });


  // ================================================================ Eigene Bauteile (Bibliothek)
  const LIB_KEY = 'forma.library';
  const libLoad = () => readLS(LIB_KEY, []);
  const libStore = (l) => { try { localStorage.setItem(LIB_KEY, JSON.stringify(l)); return true; } catch (e) { toast('Bibliothek ist voll. Lösche ein paar Bauteile oder exportiere sie.'); return false; } };
  const NAME_RE = /[A-Za-zÄÖÜäöüß_][A-Za-z0-9ÄÖÜäöüß_]*/g;
  // Variablen, die die Teile benutzen, samt Variablen, auf die diese verweisen
  function usedVars(objects, vars) {
    const out = {}, todo = [];
    for (const o of objects) for (const ex of Object.values(o.expr || {})) todo.push(String(ex));
    while (todo.length) {
      const ex = todo.pop();
      for (const n of ex.match(NAME_RE) || []) if (vars[n] !== undefined && out[n] === undefined) { out[n] = String(vars[n]); todo.push(out[n]); }
    }
    return out;
  }
  function renderLibrary() {
    const list = libLoad();
    $('#libList').innerHTML = list.map((it) => `<button class="lib-item" data-lib="${esc(it.id)}" title="${esc(it.name)}${Object.keys(it.vars || {}).length ? ' · mit Variablen' : ''}"><img src="${it.thumb || ''}" alt=""><span>${esc(it.name)}</span></button>`).join('');
  }
  async function saveSelection() {
    const part = ctx.selectionPart();
    if (!part) { toast('Zuerst einen Körper oder eine Gruppe auswählen'); return; }
    const vars = usedVars(part.objects, ctx.doc.vars || {});
    const nVars = Object.keys(vars).length;
    openModal(`<h2>Als Bauteil speichern</h2>
      <p class="sub">${part.objects.length} Körper${nVars ? `, ${nVars} Variable(n): ${esc(Object.keys(vars).join(', '))}. Beim Einfügen fragt Forma nach den Werten.` : '. Tipp: Mit Variablen in den Maßfeldern fragt Forma beim Einfügen nach den Maßen.'}</p>
      <label class="lf">Name<input id="libName" value="${esc(part.name)}"></label>
      <div class="close-row"><button data-close>Abbrechen</button><button id="libGo" class="primary">Speichern</button></div>`);
    const nm = $('#libName'); nm.focus(); nm.select();
    nm.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('#libGo').click(); });
    $('#libGo').addEventListener('click', () => {
      const name = nm.value.trim() || part.name;
      // Positions-Formeln weglassen, sonst würde das Teil beim Einfügen an den alten Ort springen
      for (const o of part.objects) if (o.expr) { for (const k of Object.keys(o.expr)) if (k.startsWith('pos.')) delete o.expr[k]; if (!Object.keys(o.expr).length) delete o.expr; }
      const list = libLoad();
      const old = list.findIndex((x) => x.name === name);
      const item = { id: 'p' + Date.now().toString(36), name, date: new Date().toLocaleDateString('de-DE'), thumb: part.thumb, objects: part.objects, groups: part.groups, vars };
      if (old >= 0) list[old] = { ...item, id: list[old].id }; else list.push(item);
      if (!libStore(list)) return;
      closeModal(); renderLibrary(); toast(old >= 0 ? `„${name}“ ersetzt` : `„${name}“ gespeichert`);
    });
  }
  // Einfügen; bei Variablen erst nach Werten fragen
  function insertPart(id, values, at) {
    const it = libLoad().find((x) => x.id === id || x.name === id);
    if (!it) throw new Error(`Bauteil „${id}“ gibt es nicht in der Bibliothek`);
    const vars = { ...(it.vars || {}), ...(values || {}) };
    const objs = JSON.parse(JSON.stringify(it.objects));
    const docVars = ctx.doc.vars || {};
    const rename = {};
    for (const [n, v] of Object.entries(vars)) {
      if (docVars[n] === undefined || String(docVars[n]) === String(v)) continue;
      let k = 2; while (docVars[`${n}${k}`] !== undefined && String(docVars[`${n}${k}`]) !== String(v)) k++;
      rename[n] = `${n}${k}`;
    }
    const sub = (ex) => String(ex).replace(NAME_RE, (m) => rename[m] || m);
    for (const o of objs) if (o.expr) for (const k of Object.keys(o.expr)) o.expr[k] = sub(o.expr[k]);
    const finalVars = {};
    for (const [n, v] of Object.entries(vars)) finalVars[rename[n] || n] = sub(v);
    if (Object.keys(finalVars).length) ctx.setVars(finalVars);
    ctx.insertObjects({ objects: objs, groups: it.groups || {} }, { at, reevaluate: true });
    return { name: it.name, renamed: rename };
  }
  function askAndInsert(id) {
    const it = libLoad().find((x) => x.id === id); if (!it) return;
    const vars = it.vars || {};
    if (!Object.keys(vars).length) { const r = insertPart(id); toast(`${r.name} eingefügt`); return; }
    openModal(`<h2>${esc(it.name)}</h2><p class="sub">Maße für dieses Bauteil. Ausdrücke wie „breite-2*wand“ gehen auch.</p>
      <div class="imp-form">${Object.entries(vars).map(([n, v]) => `<label class="lf">${esc(n)}<input data-v="${esc(n)}" value="${esc(v)}"></label>`).join('')}</div>
      <div class="close-row"><button data-close>Abbrechen</button><button id="libIns" class="primary">Einfügen</button></div>`);
    document.querySelector('#modalCard [data-v]')?.focus();
    document.querySelectorAll('#modalCard [data-v]').forEach((i) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') $('#libIns').click(); }));
    $('#libIns').addEventListener('click', () => {
      const vals = {};
      document.querySelectorAll('#modalCard [data-v]').forEach((i) => { vals[i.dataset.v] = i.value.trim() || vars[i.dataset.v]; });
      closeModal();
      try {
        const r = insertPart(id, vals);
        const ren = Object.entries(r.renamed);
        toast(ren.length ? `${r.name} eingefügt. Variable umbenannt: ${ren.map(([a, b]) => `${a} → ${b}`).join(', ')}` : `${r.name} eingefügt`);
      } catch (e) { toast(e.message); }
    });
  }
  function showLibrary() {
    const list = libLoad();
    openModal(`<h2>Meine Bauteile</h2><p class="sub">Die Bibliothek liegt auf diesem Rechner. Mit Export und Import nimmst du sie auf einen anderen PC mit oder sicherst sie.</p>
      ${list.length ? `<table class="lib-table">${list.map((it) => `<tr><td style="width:56px"><img src="${it.thumb || ''}" alt=""></td>
        <td><input data-ren="${esc(it.id)}" value="${esc(it.name)}"><small class="muted">${esc(it.date || '')} · ${it.objects.length} Körper${Object.keys(it.vars || {}).length ? ' · Variablen: ' + esc(Object.keys(it.vars).join(', ')) : ''}</small></td>
        <td style="width:150px;text-align:right"><button data-ins="${esc(it.id)}">Einfügen</button> <button data-del="${esc(it.id)}" class="danger">Löschen</button></td></tr>`).join('')}</table>` : '<p class="hint">Noch keine Bauteile gespeichert.</p>'}
      <div class="sheet-tools" style="margin-top:12px"><button id="libExport">Exportieren</button><label class="btnlike">Importieren<input type="file" id="libImport" accept=".formalib,.json" hidden></label></div>
      <div class="close-row"><button data-close class="primary">Fertig</button></div>`);
    document.querySelectorAll('[data-ren]').forEach((i) => i.addEventListener('change', () => {
      const l = libLoad(); const it = l.find((x) => x.id === i.dataset.ren); if (it) { it.name = i.value.trim() || it.name; libStore(l); renderLibrary(); }
    }));
    document.querySelectorAll('[data-ren]').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
    document.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const l = libLoad().filter((x) => x.id !== b.dataset.del); libStore(l); renderLibrary(); showLibrary();
    }));
    document.querySelectorAll('[data-ins]').forEach((b) => b.addEventListener('click', () => { closeModal(); askAndInsert(b.dataset.ins); }));
    $('#libExport').addEventListener('click', async () => {
      const data = JSON.stringify({ forma: 'library', version: 1, parts: libLoad() });
      await platform.saveAs({ defaultName: 'Forma-Bauteile.formalib', filters: [{ name: 'Forma-Bibliothek', extensions: ['formalib'] }], data, mime: 'application/json' });
    });
    $('#libImport').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const j = JSON.parse(await f.text());
        const parts = Array.isArray(j) ? j : j.parts;
        if (!Array.isArray(parts)) throw new Error('Keine Forma-Bibliothek');
        const l = libLoad(); let n = 0;
        for (const p of parts) { if (!p || !Array.isArray(p.objects)) continue; const i = l.findIndex((x) => x.name === p.name); const it = { ...p, id: i >= 0 ? l[i].id : 'p' + Date.now().toString(36) + n }; if (i >= 0) l[i] = it; else l.push(it); n++; }
        libStore(l); renderLibrary(); showLibrary(); toast(`${n} Bauteil(e) importiert`);
      } catch (err) { toast('Import fehlgeschlagen: ' + err.message); }
    });
  }
  $('#libSave').addEventListener('click', saveSelection);
  $('#libManage').addEventListener('click', showLibrary);
  $('#libList').addEventListener('click', (e) => { const b = e.target.closest('[data-lib]'); if (b) askAndInsert(b.dataset.lib); });
  renderLibrary();


  // ================================================================ Deckel, Spiegeln, Muster, Teilen
  // kleine Schnittskizzen: Behälter grau, Deckel orange
  const LID_SVG = {
    push: '<path d="M20 52V18h8v34zM92 52V18h8v34zM20 52h80" class="b"/><path d="M16 8h88v6H16zM30 14h6v12h-6zM84 14h6v12h-6z" class="l"/>',
    over: '<path d="M24 52V20h8v32zM88 52V20h8v32zM24 52h72" class="b"/><path d="M14 8h92v6H14zM14 14h6v16h-6zM100 14h6v16h-6z" class="l"/>',
    flat: '<path d="M20 52V14h8v34zM92 52V14h8v34zM20 52h80M24 14v4h4M96 14v4h-4" class="b"/><path d="M25 14h70v4H25z" class="l"/>',
    screwon: '<path d="M24 52V22h8v30zM88 52V22h8v30zM24 52h72M26 22l2-2 2 2 2-2M88 22l2-2 2 2 2-2" class="b"/><path d="M16 8h88v6H16zM16 14h6v18h-6zM98 14h6v18h-6zM22 18l3 2-3 2 3 2-3 2M98 18l-3 2 3 2-3 2 3 2" class="l"/>',
    screwin: '<path d="M20 52V14h8v38zM92 52V14h8v38zM20 52h80" class="b"/><path d="M16 6h88v6H16zM30 12h6v16h-6zM84 12h6v16h-6zM36 14l2 2-2 2 2 2-2 2M84 14l-2 2 2 2-2 2 2 2" class="l"/>',
    bayonet: '<path d="M24 52V20h8v32zM88 52V20h8v32zM24 52h72" class="b"/><circle cx="21" cy="26" r="3" class="b"/><circle cx="99" cy="26" r="3" class="b"/><path d="M14 8h92v6H14zM14 14h4v18h-4zM102 14h4v18h-4z" class="l"/>',
    slide: '<path d="M20 52V12h8v40zM92 52V12h8v40zM20 52h80" class="b"/><path d="M24 18h72v4H24z" class="l"/><path d="M56 34l10-4v8z" class="a"/>',
  };
  function lidSvg(k) { return `<svg viewBox="0 0 120 60"><style>.b{fill:#b8c2cc;stroke:#6b7684;stroke-width:1}.l{fill:#f2a541;stroke:#b26a10;stroke-width:1}.a{fill:#1f6feb}</style>${LID_SVG[k] || ''}</svg>`; }
  function showLid(pre) {
    const body = ctx.lidBody();
    if (!body || body.hole || !(body.type === 'box' || body.type === 'cylinder')) { toast('Zuerst einen Quader oder Zylinder auswählen, der zum Behälter werden soll'); return; }
    const def = ctx.defaultLidParams(body);
    const last = readLS('forma.lidParams', {});
    let kind = pre || last.kind || 'push';
    const ok = (k) => k.shapes.includes(body.type) && (body.type !== 'cylinder' || Math.abs(body.size[0] - body.size[1]) < 0.01 || ['push', 'over', 'flat'].includes(k.key));
    if (!ok(ctx.LID_KINDS.find((k) => k.key === kind))) kind = 'push';
    const v = { t: last.t ?? def.t, L: def.L, gap: last.gap ?? def.gap, pitch: def.pitch, wall: body.shell?.wall || 2 };
    const wall0 = v.wall;
    const render = () => {
      const screw = kind === 'screwon' || kind === 'screwin';
      openModal(`<h2>Deckel erstellen</h2>
        <p class="sub">${body.shell?.open === 'top' ? 'Der Behälter ist oben offen ausgehöhlt.' : 'Forma höhlt den Behälter dafür oben offen aus.'} Der Deckel kommt daneben, mit der Platte nach unten. Teile, die der Behälter braucht (Gewinde, Falz, Nut, Stifte), kommen in seine Gruppe.</p>
        <div class="lid-grid">${ctx.LID_KINDS.map((k) => `<button class="lid-card ${k.key === kind ? 'on' : ''}" data-k="${k.key}" ${ok(k) ? '' : 'disabled title="Passt nicht zu dieser Form"'}>${lidSvg(k.key)}<b>${esc(k.title)}</b><small>${esc(k.text)}</small></button>`).join('')}</div>
        <div class="form-grid">
          <label class="lf">Wandstärke Behälter (mm)<input data-v="wall" value="${fmt(v.wall)}" inputmode="decimal"></label>
          <label class="lf">Deckeldicke (mm)<input data-v="t" value="${fmt(v.t)}" inputmode="decimal"></label>
          <label class="lf">${kind === 'flat' ? 'Randhöhe (hier ohne Wirkung)' : kind === 'slide' ? 'Randhöhe (ohne Wirkung)' : 'Randhöhe / Gewindelänge (mm)'}<input data-v="L" value="${fmt(v.L)}" inputmode="decimal"></label>
          <label class="lf">Spiel pro Seite (mm)<input data-v="gap" value="${fmt(v.gap)}" inputmode="decimal"></label>
          ${screw ? `<label class="lf">Gewindesteigung (mm)<input data-v="pitch" value="${fmt(v.pitch)}" inputmode="decimal"></label>` : ''}
        </div>
        <div class="close-row"><button data-close>Abbrechen</button><button id="lidGo" class="primary">Deckel erzeugen</button></div>`);
      document.querySelectorAll('#modalCard .lid-card').forEach((b) => b.addEventListener('click', () => { read(); kind = b.dataset.k; render(); }));
      document.querySelectorAll('#modalCard [data-v]').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
      $('#lidGo').addEventListener('click', () => {
        read();
        try {
          const r = ctx.makeLid({ id: body.id, kind, t: v.t, L: v.L, gap: v.gap, pitch: v.pitch, wall: v.wall !== wall0 ? v.wall : undefined });
          writeLS('forma.lidParams', { kind, t: v.t, gap: v.gap });
          closeModal(); toast(r.note ? `${r.lid} erstellt. ${r.note}` : `${r.lid} erstellt`);
        } catch (e) { toast(e.message); }
      });
    };
    const read = () => document.querySelectorAll('#modalCard [data-v]').forEach((i) => { const n = parseNum(i.value); if (Number.isFinite(n) && n >= 0) v[i.dataset.v] = n; });
    render();
  }
  const axisBtns = (cur, id) => `<div class="segbtn axis-row" id="${id}">${['x', 'y', 'z'].map((a) => `<button data-a="${a}" class="${a === cur ? 'on' : ''}">${a.toUpperCase()}</button>`).join('')}</div>`;
  const wireAxis = (id, set) => document.querySelectorAll(`#${id} button`).forEach((b) => b.addEventListener('click', () => { document.querySelectorAll(`#${id} button`).forEach((x) => x.classList.toggle('on', x === b)); set(b.dataset.a); }));
  const needSel = () => { if (!ctx.selected().length) { toast('Zuerst etwas auswählen'); return false; } return true; };
  function showMirror() {
    if (!needSel()) return;
    let axis = readLS('forma.mirrorAxis', 'x');
    openModal(`<h2>Spiegeln</h2><p class="sub">Spiegelt die Auswahl an einer Ebene quer zur gewählten Achse.</p>
      <label class="lf">Achse</label>${axisBtns(axis, 'mAx')}
      <label class="lf">Spiegelebene<select id="mPlane"><option value="center">durch die Mitte der Auswahl</option><option value="zero">durch den Nullpunkt</option></select></label>
      <label class="chk"><input type="checkbox" id="mCopy" checked> Kopie erstellen (Original bleibt)</label>
      <div class="close-row"><button data-close>Abbrechen</button><button id="mGo" class="primary">Spiegeln</button></div>`);
    wireAxis('mAx', (a) => { axis = a; });
    $('#mGo').addEventListener('click', () => {
      try {
        const copy = $('#mCopy').checked, plane = $('#mPlane').value;
        // Bei „Kopie“ und Ebene durch die Mitte lägen Original und Kopie aufeinander: dann an der Kante spiegeln
        let n;
        if (copy && plane === 'center') n = mirrorAtEdge(axis);
        else n = ctx.mirrorSelection({ axis, copy, plane });
        writeLS('forma.mirrorAxis', axis); closeModal(); toast(`${n} Körper gespiegelt`);
      } catch (e) { toast(e.message); }
    });
  }
  // Kopie direkt an die Seite der Auswahl spiegeln (Ebene an der Außenkante), wie man es meist will
  function mirrorAtEdge(axis) {
    return ctx.mirrorSelection({ axis, copy: true, plane: 'edge' });
  }
  function showPattern() {
    if (!needSel()) return;
    const last = readLS('forma.pattern', { type: 'linear', axis: 'x', count: 4, dist: 20, angle: 360, center: 'selection' });
    let st = { ...last };
    const render = () => {
      openModal(`<h2>Muster</h2><p class="sub">Vervielfältigt die Auswahl in einer Reihe oder im Kreis. Die Kopien sind normale Körper und lassen sich danach einzeln ändern.</p>
        <div class="segbtn axis-row" id="pType"><button data-t="linear" class="${st.type === 'linear' ? 'on' : ''}">Reihe</button><button data-t="circle" class="${st.type === 'circle' ? 'on' : ''}">Kreis</button></div>
        <label class="lf">${st.type === 'circle' ? 'Drehachse' : 'Richtung'}</label>${axisBtns(st.axis, 'pAx')}
        <div class="form-grid">
          <label class="lf">Anzahl (mit Original)<input id="pN" value="${st.count}" inputmode="numeric"></label>
          ${st.type === 'circle'
    ? `<label class="lf">Gesamtwinkel (°)<input id="pAng" value="${fmt(st.angle)}" inputmode="decimal"></label>
             <label class="lf">Drehpunkt<select id="pC"><option value="zero" ${st.center === 'zero' ? 'selected' : ''}>Nullpunkt</option><option value="selection" ${st.center === 'selection' ? 'selected' : ''}>Mitte der Auswahl</option></select></label>`
    : `<label class="lf">Abstand (mm)<input id="pD" value="${fmt(st.dist)}" inputmode="decimal"></label>`}
        </div>
        ${st.type === 'circle' ? '<p class="hint">Für einen Kranz um einen Mittelpunkt die Auswahl neben den Nullpunkt legen und „Nullpunkt“ als Drehpunkt nehmen. 360° verteilt gleichmäßig.</p>' : ''}
        <div class="close-row"><button data-close>Abbrechen</button><button id="pGo" class="primary">Erzeugen</button></div>`);
      document.querySelectorAll('#pType button').forEach((b) => b.addEventListener('click', () => { read(); st.type = b.dataset.t; if (st.type === 'circle' && st.axis !== 'z') st.axis = 'z'; render(); }));
      wireAxis('pAx', (a) => { st.axis = a; });
      document.querySelectorAll('#modalCard input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
      $('#pGo').addEventListener('click', () => {
        read();
        try { const n = ctx.patternSelection(st); writeLS('forma.pattern', st); closeModal(); toast(`${n}× angeordnet`); } catch (e) { toast(e.message); }
      });
    };
    const read = () => {
      const n = parseNum($('#pN')?.value); if (n >= 2) st.count = Math.round(n);
      if ($('#pD')) { const d = parseNum($('#pD').value); if (Number.isFinite(d)) st.dist = d; }
      if ($('#pAng')) { const a = parseNum($('#pAng').value); if (Number.isFinite(a) && a !== 0) st.angle = a; }
      if ($('#pC')) st.center = $('#pC').value;
    };
    render();
  }
  function showSplit() {
    const items = ctx.selItems();
    if (items.length !== 1) { toast('Bitte genau einen Körper oder eine Gruppe auswählen'); return; }
    let axis = 'z';
    openModal(`<h2>Teilen</h2><p class="sub">Schneidet den Körper an einer Ebene in zwei Teile. Beide bleiben bearbeitbar: Forma legt dafür in jeder Hälfte einen Schnittkörper an.</p>
      <label class="lf">Schnitt quer zur Achse</label>${axisBtns(axis, 'sAx')}
      <div class="form-grid">
        <label class="lf">Lage der Ebene (mm, leer = Mitte)<input id="sAt" placeholder="Mitte" inputmode="decimal"></label>
        <label class="lf">Abstand der Teile (mm)<input id="sGap" value="10" inputmode="decimal"></label>
      </div>
      <p class="hint">Die Lage ist die Weltkoordinate der Ebene, also z. B. Z = 15 für einen Schnitt 15 mm über der Arbeitsebene.</p>
      <div class="close-row"><button data-close>Abbrechen</button><button id="sGo" class="primary">Teilen</button></div>`);
    wireAxis('sAx', (a) => { axis = a; });
    document.querySelectorAll('#modalCard input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
    $('#sGo').addEventListener('click', () => {
      const raw = $('#sAt').value.trim();
      const at = raw === '' ? null : parseNum(raw);
      try { const r = ctx.splitSelection({ axis, at, gap: parseNum($('#sGap').value) || 0 }); closeModal(); toast(`Geteilt bei ${axis.toUpperCase()} = ${fmt(r.at)} mm`); } catch (e) { toast(e.message); }
    });
  }


  // ================================================================ Skizze: zeichnen, hochziehen, drehen, Linie mit Dicke
  let skRef = null; // Vorlagenbild bleibt nur für diese Sitzung
  const SK_TEMPLATES = {
    rect: () => ({ pts: [{ x: -20, y: -15, r: 3 }, { x: 20, y: -15, r: 3 }, { x: 20, y: 15, r: 3 }, { x: -20, y: 15, r: 3 }], closed: true }),
    round: () => ({ pts: [{ x: -15, y: -15, r: 15 }, { x: 15, y: -15, r: 15 }, { x: 15, y: 15, r: 15 }, { x: -15, y: 15, r: 15 }], closed: true }),
    l: () => ({ pts: [{ x: 0, y: 0 }, { x: 40, y: 0, r: 2 }, { x: 40, y: 8, r: 2 }, { x: 8, y: 8, r: 4 }, { x: 8, y: 30, r: 2 }, { x: 0, y: 30, r: 2 }], closed: true }),
    vase: () => ({ pts: [{ x: 0, y: 0 }, { x: 30, y: 0, r: 4 }, { x: 38, y: 40, r: 20 }, { x: 22, y: 80, r: 10 }, { x: 26, y: 100 }], closed: false, mode: 'revolve', thick: 2 }),
    hook: () => ({ pts: [{ x: 0, y: 0 }, { x: 0, y: 25, r: 10 }, { x: 20, y: 25, r: 10 }, { x: 20, y: -30, r: 6 }, { x: 55, y: -30, r: 6 }, { x: 55, y: -18 }], closed: false, mode: 'path', thick: 5 }),
  };
  function editSketch(obj) { openSketch(obj); }
  function openSketch(obj = null) {
    const src = obj?.sketch ? JSON.parse(JSON.stringify(obj.sketch)) : null;
    const sk = src || { pts: [], closed: false, mode: 'extrude', height: 10, thick: 4, plane: 'xy', segs: 96 };
    sk.mode = sk.mode || 'extrude';
    let sel = -1, grid = readLS('forma.skGrid', 1);
    const hist = [], fut = [];
    const snap = () => { fut.length = 0; if (hist.push(JSON.stringify(sk)) > 60) hist.shift(); };
    openModal(`<h2>${obj ? 'Skizze bearbeiten' : 'Skizze'}</h2>
      <p class="sub">Klicken setzt Punkte, ein Klick auf den ersten Punkt schließt die Form. Punkte lassen sich ziehen. Umschalt + Klick auf eine Linie fügt einen Punkt ein. Mausrad zoomt, rechte Maustaste verschiebt die Ansicht.</p>
      <div class="sk-wrap">
        <canvas id="skCanvas" class="sk-canvas"></canvas>
        <div class="sk-side">
          <div><h4>Was soll daraus werden?</h4><div class="sk-modes" id="skModes">
            <button data-m="extrude">Fläche hochziehen</button><button data-m="revolve">Um Achse drehen (Vase, Schale)</button><button data-m="path">Linie mit Dicke (Haken, Bügel)</button>
          </div></div>
          <div class="row2" id="skParams"></div>
          <div><h4>Punkt</h4><div class="row3"><label>X<input id="skX"></label><label>Y<input id="skY"></label><label>Rundung<input id="skR"></label></div>
            <div class="row2" style="margin-top:6px"><button id="skDel">Punkt löschen</button><button id="skClose"></button></div></div>
          <div class="row2"><button id="skUndo" title="Rückgängig (Strg+Z)">Rückgängig</button><button id="skRedo" title="Wiederholen (Strg+Y)">Wiederholen</button></div>
          <div class="row2"><button id="skClear">Alles löschen</button></div>
          <div><h4>Vorlage</h4><div class="row3"><button data-t="rect">Rechteck</button><button data-t="round">Rund</button><button data-t="l">L-Form</button><button data-t="vase">Vase</button><button data-t="hook">Haken</button><label style="flex-direction:row;align-items:center;gap:4px">Raster<select id="skGrid"><option>0.5</option><option>1</option><option>2</option><option>5</option></select></label></div></div>
          <div><h4>Foto als Vorlage</h4><div class="row2"><label class="btnlike" style="text-align:center">Bild wählen<input type="file" id="skImg" accept="image/*" hidden></label><label>Breite im Bild (mm)<input id="skImgW" value="${skRef ? fmt(skRef.w) : 100}"></label></div>
            <label style="margin-top:4px">Deckkraft<input type="range" id="skImgO" min="0" max="100" value="${skRef ? skRef.o * 100 : 45}"></label></div>
          <p class="sk-warn" id="skWarn"></p>
          <p class="sk-hint" id="skInfo"></p>
        </div>
      </div>
      <div class="close-row"><button data-close>Abbrechen</button><button id="skGo" class="primary">${obj ? 'Übernehmen' : 'Einfügen'}</button></div>`);
    $('#modalCard').classList.add('wide');
    const cv = $('#skCanvas'), g = cv.getContext('2d');
    let view = { cx: 0, cy: 0, k: 6 };
    const fit = () => {
      const r = cv.getBoundingClientRect(); cv.width = r.width * devicePixelRatio; cv.height = r.height * devicePixelRatio;
      if (sk.pts.length >= 2) {
        const b = bounds(sk.pts.map((p) => [p.x, p.y]));
        view.cx = (b.x0 + b.x1) / 2; view.cy = (b.y0 + b.y1) / 2;
        view.k = Math.min(r.width / Math.max(20, b.w * 1.5), r.height / Math.max(20, b.h * 1.5));
      } else { view = { cx: 0, cy: 0, k: Math.min(r.width, r.height) / 120 }; }
    };
    const toS = (x, y) => { const r = cv.getBoundingClientRect(); return [r.width / 2 + (x - view.cx) * view.k, r.height / 2 - (y - view.cy) * view.k]; };
    const toW = (sx, sy) => { const r = cv.getBoundingClientRect(); return [view.cx + (sx - r.width / 2) / view.k, view.cy - (sy - r.height / 2) / view.k]; };
    const sn = (v) => Math.round(v / grid) * grid;
    const valid = () => {
      if (sk.mode === 'extrude') return sk.pts.length >= 3;
      if (sk.mode === 'revolve') return sk.pts.length >= 2;
      return sk.pts.length >= 2;
    };
    const draw = () => {
      const r = cv.getBoundingClientRect(), dpr = devicePixelRatio;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
      const dark = document.documentElement.classList.contains('dark');
      if (skRef?.img) {
        const w = skRef.w, h = w * skRef.img.height / skRef.img.width;
        const [x0, y0] = toS(-w / 2, h / 2);
        g.globalAlpha = skRef.o; g.drawImage(skRef.img, x0, y0, w * view.k, h * view.k); g.globalAlpha = 1;
      }
      // Raster
      let step = grid; while (step * view.k < 8) step *= 5;
      const [wx0, wy1] = toW(0, 0), [wx1, wy0] = toW(r.width, r.height);
      g.lineWidth = 1;
      for (let x = Math.floor(wx0 / step) * step; x <= wx1; x += step) { const [px] = toS(x, 0); g.strokeStyle = Math.abs(x / (step * 10) - Math.round(x / (step * 10))) < 1e-6 ? (dark ? '#2b3440' : '#d7dde4') : (dark ? '#1c232c' : '#eef1f4'); g.beginPath(); g.moveTo(px, 0); g.lineTo(px, r.height); g.stroke(); }
      for (let y = Math.floor(wy0 / step) * step; y <= wy1; y += step) { const [, py] = toS(0, y); g.strokeStyle = Math.abs(y / (step * 10) - Math.round(y / (step * 10))) < 1e-6 ? (dark ? '#2b3440' : '#d7dde4') : (dark ? '#1c232c' : '#eef1f4'); g.beginPath(); g.moveTo(0, py); g.lineTo(r.width, py); g.stroke(); }
      const [ox, oy] = toS(0, 0);
      g.strokeStyle = sk.mode === 'revolve' ? '#c2410c' : (dark ? '#56606c' : '#9aa5b1'); g.lineWidth = sk.mode === 'revolve' ? 2 : 1;
      g.setLineDash(sk.mode === 'revolve' ? [8, 5] : []);
      g.beginPath(); g.moveTo(ox, 0); g.lineTo(ox, r.height); g.stroke();
      g.setLineDash([]); g.lineWidth = 1; g.beginPath(); g.moveTo(0, oy); g.lineTo(r.width, oy); g.stroke();
      if (!sk.pts.length) return;
      // Ergebnis-Umriss
      const closedLike = sk.mode === 'extrude' || sk.closed;
      const fp = filletPoints(sk.pts, closedLike);
      const sp = fp.map(([x, y]) => toS(x, y));
      if (sk.mode === 'path') {
        g.strokeStyle = 'rgba(31,111,235,.22)'; g.lineWidth = Math.max(1, (sk.thick || 4) * view.k); g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath(); sp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (sk.closed) g.closePath(); g.stroke();
      } else if (sk.mode === 'revolve') {
        const pr = sketchProfile(sk);
        g.fillStyle = 'rgba(31,111,235,.16)'; g.beginPath(); pr.forEach(([x, y], i) => { const [a, b] = toS(x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.closePath(); g.fill();
        g.strokeStyle = 'rgba(31,111,235,.35)'; g.setLineDash([4, 4]); g.beginPath(); pr.forEach(([x, y], i) => { const [a, b] = toS(-x, y); i ? g.lineTo(a, b) : g.moveTo(a, b); }); g.stroke(); g.setLineDash([]);
      } else if (fp.length >= 3) {
        g.fillStyle = 'rgba(31,111,235,.16)'; g.beginPath(); sp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
      }
      g.strokeStyle = '#1f6feb'; g.lineWidth = 2; g.lineJoin = 'round';
      g.beginPath(); sp.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (closedLike) g.closePath(); g.stroke();
      // Kontrollpolygon und Längen
      g.strokeStyle = dark ? '#5b6573' : '#b7c0ca'; g.lineWidth = 1; g.setLineDash([3, 3]);
      g.beginPath(); sk.pts.forEach((p, i) => { const [x, y] = toS(p.x, p.y); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (closedLike && sk.pts.length > 2) g.closePath(); g.stroke(); g.setLineDash([]);
      g.font = '11px system-ui'; g.fillStyle = dark ? '#aab3bf' : '#56606c'; g.textAlign = 'center';
      const segs = closedLike ? sk.pts.length : sk.pts.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = sk.pts[i], b = sk.pts[(i + 1) % sk.pts.length];
        const L = Math.hypot(b.x - a.x, b.y - a.y); if (L * view.k < 30) continue;
        const [mx, my] = toS((a.x + b.x) / 2, (a.y + b.y) / 2);
        g.fillText(fmt(Math.round(L * 10) / 10), mx, my - 5);
      }
      sk.pts.forEach((p, i) => {
        const [x, y] = toS(p.x, p.y);
        g.fillStyle = i === sel ? '#c2410c' : i === 0 ? '#16a34a' : '#1f6feb';
        g.beginPath(); g.arc(x, y, i === sel ? 6 : 4.5, 0, 7); g.fill();
        if (p.r > 0) { g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(x, y, 9, 0, 7); g.stroke(); }
      });
    };
    const params = () => {
      const m = sk.mode;
      $('#skParams').innerHTML = m === 'extrude'
        ? `<label>Höhe (mm)<input data-p="height" value="${fmt(sk.height ?? 10)}"></label><label>Liegt auf<select data-p="plane"><option value="xy">Boden (liegend)</option><option value="xz">Vorderseite (stehend)</option></select></label>`
        : m === 'revolve' ? `<label>Segmente<input data-p="segs" value="${sk.segs || 96}"></label><label>Hohl (Wand mm, 0 = voll)<input data-p="thick" value="${fmt(sk.hollow ?? 0)}" data-alt="hollow"></label>`
          : `<label>Dicke der Linie (mm)<input data-p="thick" value="${fmt(sk.thick ?? 4)}"></label><label>Höhe (mm)<input data-p="height" value="${fmt(sk.height ?? 10)}"></label>`;
      const pl = $('#skParams select[data-p="plane"]'); if (pl) pl.value = sk.plane || 'xy';
      document.querySelectorAll('#skModes button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
      $('#skClose').textContent = sk.closed ? 'Form öffnen' : 'Form schließen';
      $('#skClose').disabled = m === 'extrude';
    };
    const ptForm = () => {
      const p = sk.pts[sel];
      for (const id of ['#skX', '#skY', '#skR']) $(id).disabled = !p;
      $('#skX').value = p ? fmt(p.x) : ''; $('#skY').value = p ? fmt(p.y) : ''; $('#skR').value = p ? fmt(p.r || 0) : '';
      $('#skDel').disabled = !p;
    };
    const info = () => {
      const n = sk.pts.length;
      let w = '';
      if (sk.mode === 'extrude' && n >= 3 && selfIntersects(sketchOutline(sk))) w = 'Die Linien kreuzen sich. So entsteht keine saubere Fläche.';
      if (sk.mode === 'revolve' && sk.pts.some((p) => p.x < -0.001)) w = 'Punkte links der Drehachse werden auf die Achse gezogen.';
      $('#skWarn').textContent = w;
      let t = `${n} Punkte`;
      if (n >= 2) { const b = bounds(sk.pts.map((p) => [p.x, p.y])); t += ` · ${fmt(Math.round(b.w * 10) / 10)} × ${fmt(Math.round(b.h * 10) / 10)} mm`; }
      $('#skInfo').textContent = t + (sk.mode === 'revolve' ? '. Die rote Linie ist die Drehachse, X ist der Radius.' : '');
      $('#skGo').disabled = !valid();
    };
    const all = () => { params(); ptForm(); info(); draw(); };
    // Maus
    let drag = null;
    const pick = (sx, sy) => { for (let i = sk.pts.length - 1; i >= 0; i--) { const [x, y] = toS(sk.pts[i].x, sk.pts[i].y); if (Math.hypot(x - sx, y - sy) < 9) return i; } return -1; };
    const segAt = (sx, sy) => {
      const n = sk.pts.length, closedLike = sk.mode === 'extrude' || sk.closed;
      for (let i = 0; i < (closedLike ? n : n - 1); i++) {
        const [ax, ay] = toS(sk.pts[i].x, sk.pts[i].y), [bx, by] = toS(sk.pts[(i + 1) % n].x, sk.pts[(i + 1) % n].y);
        const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((sx - ax) * vx + (sy - ay) * vy) / L2));
        if (Math.hypot(ax + vx * t - sx, ay + vy * t - sy) < 7) return i;
      }
      return -1;
    };
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('pointerdown', (e) => {
      const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
      cv.setPointerCapture(e.pointerId);
      if (e.button === 2 || e.button === 1) { drag = { pan: true, sx, sy, cx: view.cx, cy: view.cy }; return; }
      const i = pick(sx, sy);
      if (i >= 0) {
        if (i === 0 && sel === sk.pts.length - 1 && sk.pts.length >= 3 && !sk.closed && sk.mode !== 'extrude' ) { snap(); sk.closed = true; all(); return; }
        sel = i; snap(); drag = { pt: i, moved: false }; all(); return;
      }
      const [wx, wy] = toW(sx, sy);
      if (e.shiftKey) { const si = segAt(sx, sy); if (si >= 0) { snap(); sk.pts.splice(si + 1, 0, { x: sn(wx), y: sn(wy), r: 0 }); sel = si + 1; drag = { pt: sel }; all(); return; } }
      if (sk.mode === 'extrude' && sk.closed) return;
      snap(); sk.pts.push({ x: sn(wx), y: sn(wy), r: 0 }); sel = sk.pts.length - 1; drag = { pt: sel }; all();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
      if (drag.pan) { view.cx = drag.cx - (sx - drag.sx) / view.k; view.cy = drag.cy + (sy - drag.sy) / view.k; draw(); return; }
      const [wx, wy] = toW(sx, sy); const p = sk.pts[drag.pt];
      p.x = sn(wx); p.y = sn(wy); ptForm(); info(); draw();
    });
    cv.addEventListener('pointerup', () => { drag = null; });
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect(); const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const [wx, wy] = toW(sx, sy);
      view.k = Math.max(0.3, Math.min(200, view.k * Math.exp(-e.deltaY * 0.0015)));
      const [nx, ny] = toW(sx, sy); view.cx += wx - nx; view.cy += wy - ny; draw();
    }, { passive: false });
    // Tastatur nur solange der Editor offen ist
    const onKey = (e) => {
      if ($('#modal').hidden || !$('#skCanvas')) { document.removeEventListener('keydown', onKey, true); return; }
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) { e.preventDefault(); e.stopPropagation(); snap(); sk.pts.splice(sel, 1); sel = Math.min(sel, sk.pts.length - 1); if (sk.pts.length < 3) sk.closed = false; all(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) { e.preventDefault(); e.stopPropagation(); redo(); }
    };
    document.addEventListener('keydown', onKey, true);
    const undo = () => { const h = hist.pop(); if (h) { fut.push(JSON.stringify(sk)); Object.assign(sk, JSON.parse(h)); sel = Math.min(sel, sk.pts.length - 1); all(); } };
    const redo = () => { const h = fut.pop(); if (h) { hist.push(JSON.stringify(sk)); Object.assign(sk, JSON.parse(h)); sel = Math.min(sel, sk.pts.length - 1); all(); } };
    // Seitenleiste
    document.querySelectorAll('#skModes button').forEach((b) => b.addEventListener('click', () => {
      snap(); sk.mode = b.dataset.m;
      if (sk.mode === 'extrude') sk.closed = true;
      all();
    }));
    $('#skParams').addEventListener('change', (e) => {
      const k = e.target.dataset.alt || e.target.dataset.p; if (!k) return;
      if (k === 'plane') sk.plane = e.target.value;
      else { const v = parseNum(e.target.value); if (Number.isFinite(v) && v >= 0) sk[k] = v; }
      all();
    });
    for (const [id, k] of [['#skX', 'x'], ['#skY', 'y'], ['#skR', 'r']]) $(id).addEventListener('change', (e) => {
      const p = sk.pts[sel]; if (!p) return; const v = parseNum(e.target.value);
      if (Number.isFinite(v)) { snap(); p[k] = k === 'r' ? Math.max(0, v) : v; all(); }
    });
    document.querySelectorAll('.sk-side input, .sk-side select').forEach((i) => i.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') e.target.dispatchEvent(new Event('change', { bubbles: true })); }));
    $('#skDel').addEventListener('click', () => { if (sel < 0) return; snap(); sk.pts.splice(sel, 1); sel = Math.min(sel, sk.pts.length - 1); all(); });
    $('#skClose').addEventListener('click', () => { snap(); sk.closed = !sk.closed; all(); });
    $('#skUndo').addEventListener('click', undo);
    $('#skRedo').addEventListener('click', redo);
    $('#skClear').addEventListener('click', () => { snap(); sk.pts = []; sk.closed = false; sel = -1; all(); });
    $('#skGrid').value = String(grid);
    $('#skGrid').addEventListener('change', (e) => { grid = Number(e.target.value); writeLS('forma.skGrid', grid); draw(); });
    document.querySelectorAll('.sk-side [data-t]').forEach((b) => b.addEventListener('click', () => {
      snap(); const t = SK_TEMPLATES[b.dataset.t](); Object.assign(sk, { closed: false, ...t, mode: t.mode || (sk.mode === 'path' || sk.mode === 'revolve' ? 'extrude' : sk.mode) });
      if (sk.mode === 'extrude') sk.closed = true;
      sel = -1; fit(); all();
    }));
    $('#skImg').addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const img = await loadImageFile(f);
      skRef = { img, w: parseNum($('#skImgW').value) || 100, o: Number($('#skImgO').value) / 100 };
      draw();
    });
    $('#skImgW').addEventListener('change', () => { if (skRef) { skRef.w = parseNum($('#skImgW').value) || skRef.w; draw(); } });
    $('#skImgO').addEventListener('input', () => { if (skRef) { skRef.o = Number($('#skImgO').value) / 100; draw(); } });
    $('#skGo').addEventListener('click', () => {
      try {
        ctx.applySketch(JSON.parse(JSON.stringify(sk)), obj);
        closeModal(); toast(obj ? 'Skizze übernommen' : 'Skizze eingefügt. Mit „Skizze bearbeiten“ im Inspektor kommst du zurück.');
      } catch (err) { toast(err.message); }
    });
    if (sk.mode === 'extrude' && sk.pts.length >= 3) sk.closed = true;
    requestAnimationFrame(() => { fit(); all(); });
  }

  return {
    showGenerators, runGenerator, showOutlineImport, showReliefImport, showVersions, showPalette,
    showSettings, shareHtml, handoff, toggleAssistant, generators: GENERATORS,
    openSketch, editSketch, showLibrary, saveSelection, insertPart, showLid, showMirror, showPattern, showSplit, libraryList: () => libLoad().map((x) => ({ id: x.id, name: x.name, objects: x.objects.length, variables: x.vars || {} })),
  };
}
