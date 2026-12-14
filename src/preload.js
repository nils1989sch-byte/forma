const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('formwerkNative', {
  onUpdate: (cb) => ipcRenderer.on('update', (_e, u) => cb(u)),
  installUpdate: () => ipcRenderer.invoke('update:install'),
  checkUpdate: () => ipcRenderer.invoke('update:check'),
  version: () => ipcRenderer.invoke('app:version'),
  onOpenFile: (cb) => ipcRenderer.on('open-file', (_e, f) => cb(f)),
  saveFile: (o) => ipcRenderer.invoke('file:save', o),
  writeFile: (o) => ipcRenderer.invoke('file:write', o),
  openFile: (o) => ipcRenderer.invoke('file:open', o),
  exportPdf: (o) => ipcRenderer.invoke('pdf:export', o),
  openInSlicer: (o) => ipcRenderer.invoke('slicer:open', o),
  setTitle: (t) => ipcRenderer.send('win:title', t),
  onMenu: (cb) => ipcRenderer.on('menu', (_e, cmd) => cb(cmd)),
  onCloseRequest: (cb) => ipcRenderer.on('close-request', () => cb()),
  confirmClose: (ok) => ipcRenderer.send('close-confirm', ok),
  gemini: {
    setKey: (k) => ipcRenderer.invoke('gemini:setKey', k),
    status: () => ipcRenderer.invoke('gemini:status'),
    models: () => ipcRenderer.invoke('gemini:models'),
    generate: (model, body) => ipcRenderer.invoke('gemini:generate', { model, body }),
  },
});
