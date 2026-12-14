// Forma – Electron-Hauptprozess (wird nach dist/main.cjs gebündelt)
const { app, BrowserWindow, protocol, ipcMain, dialog, Menu, shell, safeStorage, net } = require('electron');
const { autoUpdater } = require('electron-updater');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');

const ROOT = __dirname;
const MIME = { '.webm': 'video/webm',
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
};

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

let win = null;
let allowClose = false;
let pendingOpen = null; // Datei, die per Doppelklick geöffnet wurde

// Nur eine Instanz: ein zweiter Start (z. B. Doppelklick auf eine .forma-Datei) geht ans offene Fenster
if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', (_e, argv) => {
  if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  const f = projectFromArgv(argv);
  if (f) openProjectFile(f);
});
function projectFromArgv(argv) {
  return argv.slice(1).find((a) => /\.(forma|formwerk)$/i.test(a) && fs.existsSync(a)) || null;
}
async function openProjectFile(file) {
  try {
    const data = await fs.promises.readFile(file, 'utf8');
    if (win && !win.webContents.isLoading()) win.webContents.send('open-file', { path: file, name: path.basename(file), data });
    else pendingOpen = file;
  } catch { /* Datei nicht lesbar */ }
}

// Gespeicherte Einstellungen aus der Zeit als FORMWERK übernehmen (einmalig)
function migrateOldData() {
  try {
    const target = app.getPath('userData');
    const marker = path.join(target, '.migriert');
    if (fs.existsSync(marker)) return;
    for (const old of ['FORMWERK', 'formwerk']) {
      const src = path.join(app.getPath('appData'), old, 'Local Storage');
      if (fs.existsSync(src) && !fs.existsSync(path.join(target, 'Local Storage'))) {
        fs.cpSync(src, path.join(target, 'Local Storage'), { recursive: true });
        break;
      }
    }
    fs.mkdirSync(target, { recursive: true });
    fs.writeFileSync(marker, new Date().toISOString());
  } catch { /* nicht schlimm */ }
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500, height: 920, minWidth: 1100, minHeight: 680,
    backgroundColor: '#eef0f3', title: 'Forma', show: false,
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.once('ready-to-show', () => win.show());
  // interner Ursprung bleibt "formwerk", damit gespeicherte Einstellungen erhalten bleiben
  win.loadURL('app://formwerk/index.html');
  win.webContents.on('did-finish-load', () => {
    const f = pendingOpen || projectFromArgv(process.argv);
    pendingOpen = null;
    if (f) openProjectFile(f);
    sendUpdate(lastUpdate);
  });
  win.on('close', (e) => {
    if (allowClose) return;
    e.preventDefault();
    win.webContents.send('close-request');
  });
}

function send(cmd) { if (win) win.webContents.send('menu', cmd); }

function buildMenu() {
  const tpl = [
    {
      label: 'Datei',
      submenu: [
        { label: 'Neu', accelerator: 'CmdOrCtrl+N', click: () => send('new') },
        { label: 'Öffnen …', accelerator: 'CmdOrCtrl+O', click: () => send('open') },
        { label: 'Speichern', accelerator: 'CmdOrCtrl+S', click: () => send('save') },
        { label: 'Speichern unter …', accelerator: 'CmdOrCtrl+Shift+S', click: () => send('save-as') },
        { type: 'separator' },
        { label: 'Zeichnung als PDF …', accelerator: 'CmdOrCtrl+P', click: () => send('export-pdf') },
        { label: 'Zeichnung als SVG …', click: () => send('export-svg') },
        { label: 'Zeichnung als DXF …', click: () => send('export-dxf') },
        { label: 'Modell als STL …', click: () => send('export-stl') },
        { type: 'separator' },
        { label: 'Beenden', role: 'quit' },
      ],
    },
    {
      label: 'Bearbeiten',
      submenu: [
        { label: 'Rückgängig', accelerator: 'CmdOrCtrl+Z', click: () => send('undo') },
        { label: 'Wiederholen', accelerator: 'CmdOrCtrl+Y', click: () => send('redo') },
        { type: 'separator' },
        { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' },
      ],
    },
    {
      label: 'Ansicht',
      submenu: [
        { role: 'reload', label: 'Neu laden' }, { role: 'toggleDevTools', label: 'Entwicklertools' },
        { type: 'separator' },
        { role: 'resetZoom', label: 'Originalgröße' }, { role: 'zoomIn', label: 'Vergrößern' }, { role: 'zoomOut', label: 'Verkleinern' },
        { type: 'separator' }, { role: 'togglefullscreen', label: 'Vollbild' },
      ],
    },
    {
      label: 'Hilfe',
      submenu: [
        { label: 'Bedienung', click: () => send('help') },
        { label: 'Nach Updates suchen', click: () => checkUpdates(true) },
        { label: 'Mit Claude Desktop verbinden …', click: () => connectClaude() },
        { type: 'separator' },
        { label: `Forma ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(tpl));
}

function toBuffer(data) {
  return typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
}

ipcMain.handle('file:save', async (_e, { defaultName, filters, data }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.writeFile(r.filePath, toBuffer(data));
  return r.filePath;
});
ipcMain.handle('file:write', async (_e, { path: p, data }) => {
  await fs.promises.writeFile(p, toBuffer(data));
  return true;
});
ipcMain.handle('file:open', async (_e, { filters }) => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { path: p, name: path.basename(p), data: await fs.promises.readFile(p, 'utf8') };
});
ipcMain.handle('pdf:export', async (_e, { html, defaultName }) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: defaultName, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (r.canceled || !r.filePath) return null;
  await writePdf(html, r.filePath);
  return r.filePath;
});
// STL speichern und im installierten Slicer öffnen
ipcMain.handle('slicer:open', async (_e, { name, data }) => openInSlicer(name, data));
async function openInSlicer(name, data) {
  const dir = path.join(app.getPath('documents'), 'Forma Export');
  await fs.promises.mkdir(dir, { recursive: true });
  const file = path.join(dir, name);
  await fs.promises.writeFile(file, toBuffer(data));
  const pf = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean);
  const candidates = [];
  for (const base of pf) {
    candidates.push(
      ['Bambu Studio', path.join(base, 'Bambu Studio', 'bambu-studio.exe')],
      ['OrcaSlicer', path.join(base, 'OrcaSlicer', 'orca-slicer.exe')],
      ['PrusaSlicer', path.join(base, 'Prusa3D', 'PrusaSlicer', 'prusa-slicer.exe')],
    );
  }
  for (const [label, exe] of candidates) {
    if (fs.existsSync(exe)) {
      spawn(exe, [file], { detached: true, stdio: 'ignore' }).unref();
      return { file, app: label };
    }
  }
  const err = await shell.openPath(file);
  return { file, app: err ? null : 'der Standard-App für STL' };
}
ipcMain.on('win:title', (_e, t) => { if (win) win.setTitle(t); });
ipcMain.on('close-confirm', (_e, ok) => { if (ok && win) { allowClose = true; win.close(); } });

// ---------------------------------------------------------------- Claude-Verbindung (MCP-Brücke)
// Lokaler HTTP-Server nur auf 127.0.0.1 mit zufälligem Token. Das MCP-Skript (mcp/forma-mcp.cjs)
// liest Port und Token aus ~/.forma/mcp.json und leitet die Werkzeugaufrufe von Claude hierher.
const BRIDGE_FILE = path.join(os.homedir(), '.forma', 'mcp.json');
let bridge = null;

async function writePdf(html, file) {
  const tmp = path.join(os.tmpdir(), `forma-${Date.now()}.html`);
  await fs.promises.writeFile(tmp, html, 'utf8');
  const pw = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  try {
    await pw.loadFile(tmp);
    const pdf = await pw.webContents.printToPDF({ landscape: true, pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
    await fs.promises.writeFile(file, pdf);
  } finally { pw.destroy(); fs.promises.unlink(tmp).catch(() => {}); }
}
const callRenderer = (tool, args) => win.webContents.executeJavaScript(`window.formwerk.api.call(${JSON.stringify(tool)}, ${JSON.stringify(args || {})})`);

async function bridgeCall(tool, args = {}) {
  if (!win || win.isDestroyed()) throw new Error('Forma-Fenster ist nicht offen');
  if (tool === 'screenshot') {
    const area = args.area || '3d';
    if (area !== 'window') {
      await callRenderer('set_view', { layout: 'split' });
      await new Promise((r) => setTimeout(r, 350));
    }
    const sel = area === 'drawing' ? '#paneSheet' : '#pane3d';
    let rect;
    if (area !== 'window') {
      const r = await win.webContents.executeJavaScript(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; })()`);
      rect = r;
    }
    let img = await win.webContents.capturePage(rect);
    // Sparsam: verkleinern und als JPEG, das spart Kontext in Claude
    const maxW = Math.max(320, Math.min(1600, Number(args.max_width) || 900));
    const sz = img.getSize();
    if (sz.width > maxW) img = img.resize({ width: maxW, quality: 'good' });
    return { jpeg_base64: img.toJPEG(82).toString('base64'), width: img.getSize().width, height: img.getSize().height };
  }
  if (tool === 'export') {
    const kind = args.kind || 'stl';
    const d = await callRenderer('export_data', { kind });
    const dir = args.folder || path.join(app.getPath('documents'), 'Forma Export');
    await fs.promises.mkdir(dir, { recursive: true });
    const file = args.path || path.join(dir, d.name);
    if (d.html) await writePdf(d.html, file);
    else await fs.promises.writeFile(file, d.base64 ? Buffer.from(d.base64, 'base64') : Buffer.from(d.text, 'utf8'));
    return { file };
  }
  if (tool === 'import_file') {
    const file = String(args.path || '');
    if (!file) throw new Error('path fehlt');
    const buf = await fs.promises.readFile(file);
    if (buf.length > 150 * 1024 * 1024) throw new Error('Datei ist größer als 150 MB');
    return callRenderer('import_data', { name: path.basename(file), base64: buf.toString('base64') });
  }
  if (tool === 'open_in_slicer') {
    const d = await callRenderer('export_data', { kind: 'stl' });
    return openInSlicer(d.name, Buffer.from(d.base64, 'base64'));
  }
  return callRenderer(tool, args);
}

function startBridge() {
  const token = crypto.randomBytes(24).toString('hex');
  bridge = http.createServer((req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.method !== 'POST' || req.url !== '/call') return send(404, { ok: false, error: 'nicht gefunden' });
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { ok: false, error: 'falsches Token' });
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 5e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const { tool, args } = JSON.parse(body || '{}');
        send(200, { ok: true, result: await bridgeCall(tool, args) });
      } catch (e) {
        send(200, { ok: false, error: String(e && e.message ? e.message : e).replace(/^Error invoking remote method.*?: /, '') });
      }
    });
  });
  bridge.listen(0, '127.0.0.1', () => {
    fs.mkdirSync(path.dirname(BRIDGE_FILE), { recursive: true });
    fs.writeFileSync(BRIDGE_FILE, JSON.stringify({ port: bridge.address().port, token, pid: process.pid }), { mode: 0o600 });
  });
}
app.on('will-quit', () => {
  try { const d = JSON.parse(fs.readFileSync(BRIDGE_FILE, 'utf8')); if (d.pid === process.pid) fs.unlinkSync(BRIDGE_FILE); } catch { /* egal */ }
});

// ---------------------------------------------------------------- Claude Desktop einrichten
// Trägt den MCP-Server in claude_desktop_config.json ein. Forma.exe läuft dafür als Node
// (ELECTRON_RUN_AS_NODE), es muss also kein Node.js installiert sein.
function mcpEntry() {
  if (app.isPackaged) {
    return { command: process.execPath, args: [path.join(process.resourcesPath, 'mcp', 'forma-mcp.cjs')], env: { ELECTRON_RUN_AS_NODE: '1' } };
  }
  return { command: 'node', args: [path.join(__dirname, '..', 'mcp', 'forma-mcp.cjs')] };
}
async function connectClaude() {
  const cfgFile = path.join(app.getPath('appData'), 'Claude', 'claude_desktop_config.json');
  const ok = await dialog.showMessageBox(win, {
    type: 'question', buttons: ['Verbinden', 'Abbrechen'], defaultId: 0, cancelId: 1,
    message: 'Forma mit Claude Desktop verbinden?',
    detail: `Forma trägt sich in die Konfiguration von Claude Desktop ein:\n${cfgFile}\n\nVorhandene Einträge bleiben erhalten, eine Sicherung wird angelegt. Danach Claude Desktop einmal komplett beenden und neu starten.`,
  });
  if (ok.response !== 0) return;
  try {
    let cfg = {};
    if (fs.existsSync(cfgFile)) {
      const raw = fs.readFileSync(cfgFile, 'utf8');
      fs.writeFileSync(cfgFile + '.bak', raw);
      cfg = raw.trim() ? JSON.parse(raw) : {};
    } else fs.mkdirSync(path.dirname(cfgFile), { recursive: true });
    cfg.mcpServers = cfg.mcpServers || {};
    delete cfg.mcpServers.formwerk;
    cfg.mcpServers.forma = mcpEntry();
    fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
    dialog.showMessageBox(win, { message: 'Eingetragen.', detail: 'Bitte Claude Desktop jetzt komplett beenden (auch im Infobereich der Taskleiste) und neu starten. Danach kann Claude Forma bedienen, solange Forma geöffnet ist.' });
  } catch (e) {
    dialog.showMessageBox(win, { type: 'error', message: 'Das hat nicht geklappt.', detail: `${e.message}\n\nDie Datei ${cfgFile} ist vielleicht kein gültiges JSON. Eine Sicherung liegt daneben (.bak).` });
  }
}

// ---------------------------------------------------------------- Updates über GitHub Releases
// Beim Start, stündlich und wenn das Fenster wieder in den Vordergrund kommt wird geprüft. Ein Update lädt im Hintergrund und wird beim
// Neustart (Knopf in der App) oder spätestens beim nächsten Beenden installiert.
let lastUpdate = { state: 'idle' };
function sendUpdate(u) { lastUpdate = u; if (win && !win.isDestroyed()) win.webContents.send('update', u); }
function setupUpdater() {
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdate({ state: 'checking' }));
  autoUpdater.on('update-available', (i) => sendUpdate({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('update-not-available', () => sendUpdate({ state: 'none', version: app.getVersion() }));
  autoUpdater.on('download-progress', (p) => sendUpdate({ state: 'downloading', version: lastUpdate.version, percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => sendUpdate({ state: 'ready', version: i.version }));
  autoUpdater.on('error', (e) => sendUpdate({ state: 'error', message: String(e && e.message || e).slice(0, 200) }));
}
let lastCheck = 0;
function checkUpdates(manual = false) {
  lastCheck = Date.now();
  if (!app.isPackaged) {
    if (manual) dialog.showMessageBox(win, { message: 'Updates gibt es nur in der installierten Version.', detail: 'Diese Version läuft direkt aus dem Quellcode (npm start).' });
    return;
  }
  autoUpdater.checkForUpdates().then((r) => {
    if (manual && (!r || !r.isUpdateAvailable)) dialog.showMessageBox(win, { message: `Forma ${app.getVersion()} ist aktuell.` });
  }).catch((e) => {
    if (manual) dialog.showMessageBox(win, { type: 'warning', message: 'Die Update-Suche hat nicht geklappt.', detail: String(e && e.message || e).slice(0, 300) });
  });
}
ipcMain.handle('update:install', () => { allowClose = true; autoUpdater.quitAndInstall(true, true); });
ipcMain.handle('update:check', () => checkUpdates(true));
ipcMain.handle('app:version', () => app.getVersion());
// ================================================================ Gemini (Schlüssel bleibt im Hauptprozess)
const GEMINI_BASE = process.env.FORMA_GEMINI_BASE || 'https://generativelanguage.googleapis.com/v1beta';
const keyFile = () => path.join(app.getPath('userData'), 'gemini.key');
function readKey() {
  try {
    const buf = fs.readFileSync(keyFile());
    if (buf[0] === 0x7b) return JSON.parse(buf.toString()).plain || null; // ohne Verschlüsselung (Linux ohne Schlüsselbund)
    return safeStorage.decryptString(buf);
  } catch (e) { return null; }
}
ipcMain.handle('gemini:setKey', (_e, key) => {
  if (!key) { try { fs.unlinkSync(keyFile()); } catch (e) { /* nichts */ } return true; }
  const k = String(key).trim();
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(keyFile(), safeStorage.encryptString(k));
  else fs.writeFileSync(keyFile(), JSON.stringify({ plain: k }));
  return true;
});
ipcMain.handle('gemini:status', () => ({ hasKey: !!readKey(), encrypted: safeStorage.isEncryptionAvailable() }));
async function geminiFetch(url, init) {
  const key = readKey();
  if (!key) throw new Error('Kein Gemini-Schlüssel gespeichert');
  const res = await (net?.fetch || fetch)(url, { ...init, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key, ...(init?.headers || {}) } });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch (e) { json = null; }
  if (!res.ok) throw new Error(json?.error?.message || `HTTP ${res.status}`);
  return json;
}
ipcMain.handle('gemini:models', async () => {
  const out = []; let page = '';
  for (let i = 0; i < 5; i++) {
    const j = await geminiFetch(`${GEMINI_BASE}/models?pageSize=200${page ? '&pageToken=' + page : ''}`);
    for (const m of j.models || []) if ((m.supportedGenerationMethods || []).includes('generateContent')) out.push(m.name.replace(/^models\//, ''));
    if (!j.nextPageToken) break; page = j.nextPageToken;
  }
  return out;
});
ipcMain.handle('gemini:generate', (_e, { model, body }) =>
  geminiFetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', body: JSON.stringify(body) }));


app.whenReady().then(() => {
  migrateOldData();
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (!p || p === '/') p = '/index.html';
    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) return new Response('Verboten', { status: 403 });
    try {
      const data = await fs.promises.readFile(file);
      return new Response(data, { headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' } });
    } catch {
      return new Response('Nicht gefunden', { status: 404 });
    }
  });
  buildMenu();
  createWindow();
  startBridge();
  setupUpdater();
  setTimeout(() => checkUpdates(false), 4000);
  setInterval(() => checkUpdates(false), 60 * 60 * 1000);
  win.on('focus', () => { if (Date.now() - lastCheck > 15 * 60 * 1000) checkUpdates(false); });
});
app.on('window-all-closed', () => app.quit());
