// Dateizugriff: in Electron über den Preload, im Browser über Download/Datei-Dialog.
const N = window.formwerkNative;
export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// iPad/iPhone: Dateien über das Teilen-Menü weitergeben (In Dateien sichern, Bambu Handy …)
async function shareFile(name, data, mime) {
  if (!isIOS || !navigator.canShare) return false;
  const file = new File([data], name, { type: mime || 'application/octet-stream' });
  if (!navigator.canShare({ files: [file] })) return false;
  try { await navigator.share({ files: [file] }); return true; } catch (e) { return e.name === 'AbortError' ? null : false; }
}

function download(name, data, mime) {
  const blob = new Blob([data], { type: mime || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function pdfHtml(svgPrint) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:297mm 210mm;margin:0}html,body{margin:0;padding:0;background:#fff}svg{display:block;width:297mm;height:210mm}</style></head><body>${svgPrint}</body></html>`;
}

// Gemini im Browser (nur Vorschau): Schlüssel in localStorage, Aufruf direkt
const GB = 'https://generativelanguage.googleapis.com/v1beta';
async function gFetch(url, init) {
  const key = localStorage.getItem('forma.geminiKeyPreview');
  if (!key) throw new Error('Kein Gemini-Schlüssel gespeichert');
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key } });
  const j = await res.json().catch(() => null);
  if (!res.ok) throw new Error(j?.error?.message || `HTTP ${res.status}`);
  return j;
}
const geminiBrowser = {
  async setKey(k) { if (k) localStorage.setItem('forma.geminiKeyPreview', k); else localStorage.removeItem('forma.geminiKeyPreview'); return true; },
  async status() { return { hasKey: !!localStorage.getItem('forma.geminiKeyPreview'), encrypted: false }; },
  async models() { const j = await gFetch(`${GB}/models?pageSize=200`); return (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, '')); },
  async generate(model, body) { return gFetch(`${GB}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', body: JSON.stringify(body) }); },
};

export const platform = {
  native: !!N,
  gemini: N?.gemini || geminiBrowser,
  onMenu(cb) { if (N) N.onMenu(cb); },
  onUpdate(cb) { if (N?.onUpdate) N.onUpdate(cb); },
  installUpdate() { return N?.installUpdate?.(); },
  checkUpdate() { return N?.checkUpdate?.(); },
  async version() { return N?.version ? N.version() : 'Browser-Vorschau'; },
  onOpenFile(cb) { if (N?.onOpenFile) N.onOpenFile(cb); },
  onCloseRequest(cb) { if (N) N.onCloseRequest(cb); },
  confirmClose(ok) { if (N) N.confirmClose(ok); },
  setTitle(t) { document.title = t; if (N) N.setTitle(t); },

  // Gibt Pfad (Electron) bzw. Dateinamen (Browser) zurück, null bei Abbruch
  async saveAs({ defaultName, filters, data, mime }) {
    if (N) return N.saveFile({ defaultName, filters, data });
    const sh = await shareFile(defaultName, data, mime);
    if (sh === null) return null;
    if (!sh) download(defaultName, data, mime);
    return defaultName;
  },
  async write(path, data) {
    if (N) return N.writeFile({ path, data });
    return false;
  },
  async openText(filters) {
    if (N) return N.openFile({ filters });
    return new Promise((resolve) => {
      const inp = document.createElement('input');
      inp.type = 'file';
      if (!isIOS) inp.accept = filters.flatMap((f) => f.extensions.map((e) => '.' + e)).join(',');
      inp.onchange = async () => {
        const f = inp.files[0];
        if (!f) return resolve(null);
        resolve({ path: null, name: f.name, data: await f.text() });
      };
      inp.click();
    });
  },
  async openInSlicer(name, data) {
    if (N) return N.openInSlicer({ name, data });
    const sh = await shareFile(name, data, 'model/stl');
    if (sh === null) return null;
    if (sh) return { shared: true };
    download(name, data, 'model/stl');
    return { file: name + ' (Download-Ordner)' };
  },
  async exportPdf(svgPrint, defaultName) {
    const html = pdfHtml(svgPrint);
    if (N) return N.exportPdf({ html, defaultName });
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
    document.body.appendChild(frame);
    frame.contentDocument.open(); frame.contentDocument.write(html); frame.contentDocument.close();
    setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 2000); }, 200);
    return defaultName;
  },
};
