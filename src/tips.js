// Kurze Hilfe-Videos: Maus kurz über einem Werkzeug halten, dann erscheint ein Clip mit einem Satz Erklärung.
// Die Clips liegen in dist/tips/<key>.webm und werden mit tests/record-tips.py aus Forma selbst aufgenommen.

export const TIPS = {
  box: { title: 'Quader', text: 'Klicken setzt einen Quader auf die Arbeitsfläche. An den weißen Griffen ziehst du ihn auf die gewünschte Größe, der schwarze Pfeil hebt ihn an.' },
  rbox: { title: 'Abgerundeter Quader', text: 'Ein Quader, dessen Kanten schon gerundet sind. Den Radius stellst du rechts unter „Kanten“ ein.' },
  cylinder: { title: 'Zylinder', text: 'Runder Körper. Mit ungleicher Breite und Tiefe wird er oval. Rechts lassen sich Ober- und Unterkante runden oder fasen.' },
  sphere: { title: 'Kugel', text: 'Kugel oder, mit ungleichen Maßen, ein Ei bzw. Linse.' },
  cone: { title: 'Kegel', text: 'Läuft nach oben spitz zu. Gut für Spitzen, Trichter oder als Bohrung für Senkungen.' },
  wedge: { title: 'Keil', text: 'Schräge Rampe. Nützlich für Stützen, Fasen an großen Flächen oder Dächer.' },
  pyramid: { title: 'Pyramide', text: 'Viereckige Grundfläche mit Spitze oben.' },
  tube: { title: 'Rohr', text: 'Zylinder mit Loch in der Mitte. Die Wandstärke stellst du rechts ein.' },
  text: { title: 'Text', text: 'Schrift als Körper. Text und Schriftart änderst du rechts, die Höhe über die Griffe.' },
  thread: { title: 'Gewinde', text: 'Metrisches Außengewinde. Rechts M-Größe wählen, die Steigung setzt Forma nach Norm.' },
  'hole-hcyl': { title: 'Runde Bohrung', text: 'Ein Körper, der aus allem herausgeschnitten wird, was er berührt. Auf einen Körper ziehen und mit „Ergebnis“ ansehen.' },
  'hole-hbox': { title: 'Eckige Bohrung', text: 'Schneidet eine eckige Tasche oder einen Durchbruch in Körper.' },
  'hole-htext': { title: 'Gravur', text: 'Schrift, die in eine Fläche eingraviert wird. Auf die Fläche legen und die Tiefe über die Höhe einstellen.' },
  'hole-hthread': { title: 'Innengewinde', text: 'Gewindeloch, zum Beispiel für eine Schraube. Die Passung macht es automatisch etwas weiter.' },
  'tool-select': { title: 'Auswählen', text: 'Körper anklicken und verschieben. Mit gedrückter Maus über leere Fläche ziehen wählt mehrere aus, Umschalt ergänzt die Auswahl.' },
  'tool-drill': { title: 'Bohren', text: 'Typ wählen, dann auf eine Fläche klicken: Forma setzt die Bohrung genau dort, senkrecht zur Fläche und so tief wie das Teil.' },
  'tool-measure': { title: 'Messen', text: 'Zwei Punkte anklicken. Ecken, Kanten und Bohrungsmitten rasten ein. Angezeigt werden Abstand, ΔX, ΔY und ΔZ.' },
  'tool-pull': { title: 'Ziehen', text: 'Fläche anklicken und am Pfeil ziehen, dann wächst der Körper auf dieser Seite. Ein Rechteck auf der Fläche zieht nur diesen Bereich heraus oder drückt ihn hinein.' },
  result: { title: 'Ergebnis', text: 'Zeigt das fertige Teil: Bohrungen sind herausgeschnitten, alles ist verbunden. Ausgeschaltet siehst du die einzelnen Körper.' },
  overhang: { title: 'Überhänge', text: 'Färbt Flächen rot, die beim Drucken frei in der Luft hängen würden. Am besten von unten ansehen.' },
  'import-3d': { title: '3D-Datei importieren', text: 'STL, OBJ, 3MF, STEP oder IGES öffnen, auch per Ziehen ins Fenster. Bei STEP erkennt Forma Bohrungen samt Durchmesser.' },
  generators: { title: 'Generatoren', text: 'Fertige Teile aus Maßen: Box mit Deckel, Haken, Gridfinity, Schraube, Mutter, Scharnier und mehr.' },
  'import-outline': { title: 'Bild / SVG', text: 'Ein Logo oder eine Zeichnung wird zum Umriss und lässt sich hochziehen oder eingravieren.' },
  'import-part': { title: 'Ersatzteil aus Foto', text: 'Flaches Teil auf weißem Papier von oben fotografieren, Breite eintragen. Forma macht daraus einen Körper.' },
  'import-relief': { title: 'Relief / Lithophane', text: 'Aus einem Foto wird eine Platte, deren Dicke der Helligkeit folgt.' },
  sketch: { title: 'Skizze', text: 'Punkte setzen, Ecken runden, dann hochziehen, um eine Achse drehen oder als Linie mit Dicke nutzen.' },
  lid: { title: 'Deckel', text: 'Macht aus einem Quader oder Zylinder einen offenen Behälter und baut den passenden Deckel: gesteckt, gestülpt, geschraubt, Bajonett oder geschoben.' },
  mirror: { title: 'Spiegeln', text: 'Legt eine gespiegelte Kopie direkt neben die Auswahl.' },
  pattern: { title: 'Muster', text: 'Vervielfältigt die Auswahl in einer Reihe oder gleichmäßig im Kreis.' },
  split: { title: 'Teilen', text: 'Schneidet einen Körper an einer Ebene in zwei Teile, die beide bearbeitbar bleiben.' },
  shell: { title: 'Aushöhlen', text: 'Macht den Körper hohl mit fester Wandstärke, oben offen, unten offen oder geschlossen.' },
  surface: { title: 'Oberfläche', text: 'Rillen rundum am Zylinder, Wellen auf einem Quader oder Rillen an den Seiten.' },
  edges: { title: 'Kanten', text: 'Rundet oder fast alle Kanten. Einzelne Kanten wählst du mit einem Klick direkt im 3D-Fenster.' },
  library: { title: 'Meine Bauteile', text: 'Auswahl als eigenes Bauteil speichern und später mit einem Klick wieder einfügen.' },
};

const MAP = [
  ['[data-tool="select"]', 'tool-select'], ['[data-tool="drill"]', 'tool-drill'], ['[data-tool="measure"]', 'tool-measure'], ['[data-tool="pull"]', 'tool-pull'],
  ['label:has(#resultChk)', 'result'], ['label:has(#overhangChk)', 'overhang'],
  ['.tools [data-cmd="import-3d"]', 'import-3d'], ['.tools [data-cmd="generators"]', 'generators'], ['.tools [data-cmd="import-outline"]', 'import-outline'], ['.tools [data-cmd="import-part"]', 'import-part'],
  ['.tools [data-cmd="import-relief"]', 'import-relief'], ['.tools [data-cmd="sketch"]', 'sketch'], ['.tools [data-cmd="lid"]', 'lid'],
  ['.tools [data-cmd="mirror"]', 'mirror'], ['.tools [data-cmd="pattern"]', 'pattern'], ['.tools [data-cmd="split"]', 'split'],
  ['label:has(#shellChk)', 'shell'], ['#surfGroup > label', 'surface'], ['#libSave', 'library'], ['.lib-head', 'library'],
];

export function initTips({ readLS }) {
  for (const [sel, key] of MAP) document.querySelectorAll(sel).forEach((el) => { el.dataset.tip = key; });
  const edgeLabel = [...document.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith('Kanten') && l.querySelector('#edgeVal'));
  if (edgeLabel) edgeLabel.dataset.tip = 'edges';
  const pop = document.createElement('div');
  pop.id = 'tipPop'; pop.hidden = true;
  pop.innerHTML = '<video muted loop playsinline preload="none"></video><b></b><p></p>';
  document.body.appendChild(pop);
  const vid = pop.querySelector('video');
  const webm = !!vid.canPlayType('video/webm; codecs="vp9"');
  vid.addEventListener('error', () => { vid.hidden = true; });
  let timer = null, cur = null;
  const hide = () => { clearTimeout(timer); timer = null; cur = null; pop.hidden = true; vid.pause(); };
  const show = (el, key) => {
    const t = TIPS[key]; if (!t) return;
    cur = el;
    pop.querySelector('b').innerHTML = t.title.replace(/[&<]/g, (c) => (c === '&' ? '&amp;' : '&lt;')) + (el.dataset.key ? ` <kbd>${el.dataset.key}</kbd>` : '');
    pop.querySelector('p').textContent = t.text;
    const wantVideo = readLS('forma.tipVideos', true);
    vid.hidden = !wantVideo;
    if (wantVideo) { const src = `tips/${key}.${webm ? 'webm' : 'mp4'}`; if (!vid.src.endsWith(src)) vid.src = src; vid.currentTime = 0; vid.play().catch(() => {}); }
    pop.hidden = false;
    // neben das Element setzen, innerhalb des Fensters
    const r = el.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight, W = innerWidth, H = innerHeight;
    let x, y;
    if (r.left < 260 || el.closest('#rail, #palette')) { x = r.right + 10; y = r.top - 10; }           // linke Leiste
    else if (r.left > W - 320) { x = r.left - pw - 10; y = r.top - 10; } // rechte Leiste
    else { x = r.left; y = r.bottom + 8; }                             // Werkzeugleiste oben
    pop.style.left = Math.max(8, Math.min(W - pw - 8, x)) + 'px';
    pop.style.top = Math.max(8, Math.min(H - ph - 8, y)) + 'px';
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const el = e.target.closest?.('[data-tip]');
    if (el === cur) return;
    if (!el) { if (cur || timer) hide(); return; }
    if (!readLS('forma.tips', true)) return;
    hide();
    cur = el;
    timer = setTimeout(() => show(el, el.dataset.tip), readLS('forma.tipDelay', 700));
  });
  // Touch: lange drücken zeigt den Tipp, der Knopf wird dann nicht ausgelöst
  let lp = null, swallow = false;
  document.addEventListener('pointerdown', (e) => {
    hide();
    if (e.pointerType !== 'touch') return;
    const el = e.target.closest?.('[data-tip]'); if (!el || !readLS('forma.tips', true)) return;
    lp = { x: e.clientX, y: e.clientY, t: setTimeout(() => { swallow = true; show(el, el.dataset.tip); }, 550) };
  }, true);
  const cancelLp = () => { if (lp) clearTimeout(lp.t); lp = null; };
  document.addEventListener('pointermove', (e) => { if (lp && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) cancelLp(); }, true);
  document.addEventListener('pointerup', cancelLp, true);
  document.addEventListener('pointercancel', cancelLp, true);
  document.addEventListener('click', (e) => { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('[data-tip]')) e.preventDefault(); }, true);
  document.addEventListener('keydown', hide, true);
  window.addEventListener('blur', hide);
}
