// Symbole für Werkzeuge, Befehle und Ansichten. Strichzeichnungen im 24er-Raster wie die Grundkörper.
export const UI_ICONS = {
  new: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>',
  open: '<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"/>',
  save: '<path d="M5 3h11l3 3v13a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2z"/><path d="M8 3v5h7V3M7 21v-7h10v7"/>',
  'export-stl': '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  slicer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  assistant: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.7 1.8 1.8.7-1.8.7L19 20l-.7-1.8-1.8-.7 1.8-.7z"/>',
  more: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  'import-3d': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 8v7M9 12l3 3 3-3"/>',
  generators: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  library: '<path d="M4 4h5v16H4zM10 4h5v16h-5z"/><path d="M16 5l4 1-3 14-4-1"/>',
  'import-outline': '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5L5 20"/>',
  'import-part': '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 011 1v9a1 1 0 01-1 1H4a1 1 0 01-1-1V9a1 1 0 011-1z"/><circle cx="12" cy="13" r="3.5"/>',
  'import-relief': '<path d="M3 19l6-9 4 6 3-4 5 7z"/><circle cx="17" cy="6" r="2"/>',
  sketch: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  lid: '<path d="M5 11h14v8a1 1 0 01-1 1H6a1 1 0 01-1-1z"/><path d="M3 7h18v3H3zM10 4h4"/>',
  mirror: '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 17h5zM15 7l5 10h-5z"/>',
  pattern: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  split: '<path d="M4 6h6v12H4zM14 6h6v12h-6z"/><path d="M12 3v18" stroke-dasharray="2 2"/>',
  projects: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>',
  'export-forma': '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"/>',
  'open-file': '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M12 18v-6M9 15l3-3 3 3"/>',
  'get-windows': '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
  versions: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.2 11l7.6-4M8.2 13l7.6 4"/>',
  handoff: '<path d="M4 12h12M12 7l5 5-5 5"/><path d="M20 4v16"/>',
  palette: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  drop: '<path d="M4 20h16"/><path d="M8 8h8v8H8z"/><path d="M12 2v4"/>',
  duplicate: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V6a2 2 0 012-2h10"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  group: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/><path d="M14 4h6v6M4 14v6h6"/>',
  ungroup: '<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>',
  'export-pdf': '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 14h6M9 17h4"/>',
  // Werkzeuge in der Ansicht
  'tool-select': '<path d="M5 3l14 7-6 2-2 6z"/>',
  'tool-drill': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  'tool-measure': '<path d="M3 17L17 3l4 4L7 21z"/><path d="M7 13l2 2M10 10l2 2M13 7l2 2"/>',
  'tool-pull': '<path d="M4 20h16M7 20v-6h10v6"/><path d="M12 11V3M9 6l3-3 3 3"/>',
  // Ansichten
  'layout-3d': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5 M12 12v9"/>',
  'layout-split': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  'layout-sheet': '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 8h8M8 12h5M8 16h8"/>',
  solid: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" fill="currentColor" fill-opacity=".22"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  hole: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" stroke-dasharray="2.6 2.2"/>',
  result: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" fill="currentColor" fill-opacity=".22"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>',
  overhang: '<path d="M3 20h7V9h11"/><path d="M15 12v6M12.5 15.5L15 18l2.5-2.5"/>',
  grid: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.6h16M9.3 4v16M14.6 4v16"/>',
  iso: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  props: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  hide: '<path d="M3 3l18 18M10.6 6.1A9.8 9.8 0 0112 6c6.4 0 10 6 10 6a17 17 0 01-3.1 3.6M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 005.4-1.6"/><path d="M9.9 9.9a3 3 0 004.2 4.2"/>',
  'lib-save': '<path d="M6 3h12v18l-6-4-6 4z"/><path d="M12 7v6M9 10h6"/>',
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  'al-x-min': '<path d="M4 3v18"/><rect x="7" y="6" width="11" height="4" rx="1"/><rect x="7" y="14" width="6" height="4" rx="1"/>',
  'al-x-mid': '<path d="M12 3v18"/><rect x="5" y="6" width="14" height="4" rx="1"/><rect x="8" y="14" width="8" height="4" rx="1"/>',
  'al-x-max': '<path d="M20 3v18"/><rect x="6" y="6" width="11" height="4" rx="1"/><rect x="11" y="14" width="6" height="4" rx="1"/>',
  'al-y-min': '<path d="M3 20h18"/><rect x="6" y="6" width="4" height="11" rx="1"/><rect x="14" y="11" width="4" height="6" rx="1"/>',
  'al-y-mid': '<path d="M3 12h18"/><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="8" width="4" height="8" rx="1"/>',
  'al-y-max': '<path d="M3 4h18"/><rect x="6" y="7" width="4" height="11" rx="1"/><rect x="14" y="7" width="4" height="6" rx="1"/>',
  round: '<path d="M5 20V12a7 7 0 017-7h7"/>',
  chamfer: '<path d="M5 20v-9l6-6h8"/>',
  'em-all': '<rect x="5" y="5" width="14" height="14" rx="4"/>',
  'em-vertical': '<path d="M7 4v16M17 4v16"/><path d="M4 7h3M17 7h3" opacity=".5"/>',
  'add-shape': '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9" opacity=".55"/><circle cx="18.5" cy="18.5" r="4" fill="var(--panel, #fff)"/><path d="M18.5 16.5v4M16.5 18.5h4"/>',
  tools: '<path d="M14.7 6.3a4 4 0 00-5.4 5.2L4 16.8V20h3.2l5.3-5.3a4 4 0 005.2-5.4l-2.5 2.5-2.6-.6-.6-2.6z"/>',
  multi: '<rect x="3" y="3" width="12" height="12" rx="2"/><path d="M9 21h10a2 2 0 002-2V9"/>',
};
const svg = (p) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
export const icon = (k) => (UI_ICONS[k] ? svg(UI_ICONS[k]) : '');
export function applyIcons(root = document) {
  const put = (el, key) => {
    const p = UI_ICONS[key]; if (!p || el.querySelector(':scope > svg.ic')) return;
    // freien Text in ein <span class="lbl"> packen, damit schmale Ansichten nur das Symbol zeigen können
    for (const n of [...el.childNodes]) if (n.nodeType === 3 && n.textContent.trim()) { const s = document.createElement('span'); s.className = 'lbl'; s.textContent = n.textContent.trim(); n.replaceWith(s); }
    if (!el.title) el.title = el.textContent.trim();
    if (el.dataset.key && !el.title.includes('(' + el.dataset.key + ')')) el.title += ` (${el.dataset.key})`;
    el.insertAdjacentHTML('afterbegin', svg(p)); el.classList.add('has-ic');
  };
  root.querySelectorAll('[data-cmd]:not([data-ic])').forEach((el) => put(el, el.dataset.cmd));
  root.querySelectorAll('[data-tool]').forEach((el) => put(el, 'tool-' + el.dataset.tool));
  root.querySelectorAll('[data-ic]').forEach((el) => put(el, el.dataset.ic));
  const mb = root.querySelector('#multiBtn'); if (mb) put(mb, 'multi');
  const more = root.querySelector('#btnMore'); if (more) put(more, 'more');
}
