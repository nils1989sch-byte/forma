// Forma MCP-Server für Claude Desktop.
// Wird von Claude Desktop über stdio gestartet und leitet die Werkzeuge an die laufende Forma-App weiter.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BRIDGE_FILE = path.join(os.homedir(), '.forma', 'mcp.json');

async function call(tool, args = {}) {
  let info;
  try { info = JSON.parse(fs.readFileSync(BRIDGE_FILE, 'utf8')); }
  catch { throw new Error('Forma läuft nicht. Bitte zuerst die Forma-App starten.'); }
  let res;
  try {
    res = await fetch(`http://127.0.0.1:${info.port}/call`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${info.token}` },
      body: JSON.stringify({ tool, args }),
    });
  } catch {
    throw new Error('Keine Verbindung zu Forma. Ist die App geöffnet?');
  }
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'Unbekannter Fehler in Forma');
  return data.result;
}

const asText = (r) => ({ content: [{ type: 'text', text: JSON.stringify(r, null, 1) }] });
const safe = (fn) => async (args) => {
  try { return await fn(args || {}); }
  catch (e) { return { content: [{ type: 'text', text: `Fehler: ${e.message}` }], isError: true }; }
};

const server = new McpServer({ name: 'forma', version: '1.12.0' }, {
  instructions:
    'Forma ist ein einfaches CAD-Programm für den 3D-Druck. Alle Maße in Millimeter, Winkel in Grad. ' +
    'Koordinaten: Z zeigt nach oben, die Druckplatte liegt bei z=0. Bei Positionen sind x und y die Mitte des Körpers, z ist seine Unterkante. ' +
    'Das Ergebnis ist die Vereinigung aller Volumenkörper minus aller Bohrungen. Gruppen verrechnen ihre Bohrungen nur intern. ' +
    'Nach Änderungen get_model oder screenshot nutzen, um das Ergebnis zu prüfen.',
});

const vec3 = z.array(z.number()).length(3);
const shapeFields = {
  name: z.string().optional().describe('Anzeigename'),
  hole: z.boolean().optional().describe('true = Bohrung (wird abgezogen)'),
  size: z.array(z.union([z.number(), z.string()])).length(3).optional().describe('Größe [x, y, z] in mm. Bei Zylinder/Kegel/Kugel sind x und y die Durchmesser, ungleiche Werte ergeben ein Oval. Statt Zahl auch Ausdruck mit Variablen, z. B. "breite-2*wand"'),
  x: z.union([z.number(), z.string()]).optional().describe('Mitte X in mm (Zahl oder Ausdruck)'),
  y: z.union([z.number(), z.string()]).optional().describe('Mitte Y in mm (Zahl oder Ausdruck)'),
  z: z.union([z.number(), z.string()]).optional().describe('Unterkante Z in mm, 0 = auf der Platte (Zahl oder Ausdruck)'),
  teardrop: z.boolean().optional().describe('Nur runde Bohrung: Tropfenform mit Spitze nach oben, damit waagerechte Bohrungen ohne Stützen drucken'),
  pitch: z.number().optional().describe('Nur Gewinde: Steigung in mm, ohne Angabe ISO-Regelgewinde (M8 = 1,25)'),
  left_hand: z.boolean().optional().describe('Nur Gewinde: Linksgewinde'),
  no_fit: z.boolean().optional().describe('Bohrung ohne automatische Passungstoleranz'),
  ribs: z.object({ n: z.number(), depth: z.number(), style: z.enum(['rib', 'flute', 'wave']).optional(), twist: z.number().optional() }).nullable().optional().describe('Zylinder, Quader, Umriss: senkrechte Rillen rundum (Anzahl, Tiefe mm, Form rib/flute/wave, Verdrehung in Grad)'),
  waves: z.object({ n: z.number(), amp: z.number(), dir: z.enum(['x', 'y']).optional(), style: z.enum(['flute', 'rib', 'wave']).optional() }).nullable().optional().describe('Nur Quader: Rillen oder Wellen auf der Oberseite (Anzahl, Tiefe, Richtung, Form)'),
  side_ribs: z.object({ n: z.number(), depth: z.number() }).nullable().optional().describe('Quader, Zylinder, Umriss: umlaufende Rillen an den Seitenflächen'),
  shell: z.object({ wall: z.number(), open: z.enum(['top', 'bottom', 'none']).optional() }).nullable().optional().describe('Aushöhlen (Quader, Zylinder, Kugel, Kegel): Wandstärke und offene Seite; null entfernt'),
  lip: z.object({ type: z.enum(['sharp', 'round', 'chamfer']), r: z.number().optional() }).optional().describe('Nur Bohrung (Quader/Zylinder): Rundung oder Fase am Rand, wo die Bohrung aus dem Körper austritt'),
  rotation: vec3.optional().describe('Drehung [rx, ry, rz] in Grad'),
  color: z.string().optional().describe('Farbe als Hex, z. B. #2e86ab'),
  text: z.string().optional().describe('Nur Typ text: der Text'),
  font: z.enum(['helvetiker', 'optimer']).optional(),
  round: z.number().optional().describe('Kantenrundung bzw. Fase in mm (Quader und Zylinder)'),
  edge_type: z.enum(['round', 'chamfer']).optional().describe('round = rund, chamfer = Fase'),
  edge_mode: z.enum(['all', 'vertical', 'top', 'bottom']).optional().describe('Quader: all/vertical, Zylinder: all/top/bottom'),
  segments: z.number().int().optional().describe('Rundheit runder Körper, Standard 64'),
  wall: z.number().optional().describe('Nur Rohr: Wandstärke in mm'),
  hidden: z.boolean().optional(),
  edges: z.record(z.string(), z.object({ type: z.enum(['sharp', 'round', 'chamfer']), r: z.number().optional() }).nullable()).optional()
    .describe('Nur Quader: einzelne Kanten. Schlüssel = Achse, zu der die Kante parallel liegt, plus Vorzeichen der beiden anderen Achsen in der Reihenfolge z->x,y  x->y,z  y->z,x. Beispiele: "z+-" = senkrechte Kante bei x+ und y-, "x++" = obere hintere Kante (y+, z+), "y+-" = obere linke Kante (z+, x-). Wert z. B. {"type":"round","r":2}'),
  corners: z.record(z.string(), z.number()).optional().describe('Nur Quader: Ecken abrunden. Schlüssel = Vorzeichen x,y,z, z. B. "+++" oben rechts hinten. Wert = Radius, 0 = scharf. Setzt die drei angrenzenden Kanten automatisch auf rund.'),
  edge_top: z.object({ type: z.enum(['sharp', 'round', 'chamfer']), r: z.number().optional() }).optional().describe('Nur Zylinder: Oberkante'),
  edge_bottom: z.object({ type: z.enum(['sharp', 'round', 'chamfer']), r: z.number().optional() }).optional().describe('Nur Zylinder: Unterkante'),
};

server.registerTool('get_model', {
  title: 'Modell lesen',
  description: 'Liefert alle Objekte, Gruppen, Druckeinstellungen, Ergebnisgröße, Volumen und Warnungen (z. B. Teil ragt über das Druckbett).',
  inputSchema: {},
}, safe(async () => asText(await call('get_model'))));

server.registerTool('list_options', {
  title: 'Optionen anzeigen',
  description: 'Listet Körpertypen, Vorlagen, Bohrungsvorlagen, Drucker, Schriften und Kantenoptionen.',
  inputSchema: {},
}, safe(async () => asText(await call('list_options'))));

server.registerTool('new_project', {
  title: 'Neues Projekt',
  description: 'Startet ein neues Projekt, leer oder aus einer Vorlage (empty, box, hook, sign, bracket). Ungespeicherte Änderungen gehen verloren.',
  inputSchema: { template: z.string().optional(), title: z.string().optional().describe('Benennung im Schriftfeld, auch Dateiname') },
}, safe(async (a) => asText(await call('new_project', a))));

server.registerTool('add_shape', {
  title: 'Körper hinzufügen',
  description: 'Fügt einen Grundkörper hinzu (thread = metrisches Gewinde, size[0] Nenn-Ø, size[2] Länge, als hole ein Innengewinde): box, cylinder, sphere, cone, wedge, pyramid, tube oder text.',
  inputSchema: { type: z.enum(['box', 'cylinder', 'sphere', 'cone', 'wedge', 'pyramid', 'tube', 'text', 'thread']), ...shapeFields },
}, safe(async (a) => asText(await call('add_shape', a))));

server.registerTool('update_object', {
  title: 'Objekt ändern',
  description: 'Ändert Größe, Position, Drehung, Kanten oder andere Eigenschaften eines Objekts. Nur angegebene Felder werden geändert.',
  inputSchema: { id: z.number().int(), ...shapeFields },
}, safe(async (a) => asText(await call('update_object', a))));

server.registerTool('delete_objects', {
  title: 'Objekte löschen', description: 'Löscht Objekte anhand ihrer IDs.',
  inputSchema: { ids: z.array(z.number().int()) },
}, safe(async (a) => asText(await call('delete_objects', a))));

server.registerTool('duplicate_objects', {
  title: 'Objekte duplizieren', description: 'Kopiert Objekte und verschiebt die Kopien um dx/dy.',
  inputSchema: { ids: z.array(z.number().int()), dx: z.number().optional(), dy: z.number().optional() },
}, safe(async (a) => asText(await call('duplicate_objects', a))));

server.registerTool('group_objects', {
  title: 'Gruppieren', description: 'Gruppiert Objekte. Bohrungen in der Gruppe schneiden nur die Körper der Gruppe.',
  inputSchema: { ids: z.array(z.number().int()), name: z.string().optional(), hole: z.boolean().optional() },
}, safe(async (a) => asText(await call('group_objects', a))));

server.registerTool('ungroup', {
  title: 'Gruppe auflösen', description: 'Löst eine Gruppe auf (Gruppen-ID z. B. "g12").',
  inputSchema: { group: z.string() },
}, safe(async (a) => asText(await call('ungroup', a))));

server.registerTool('align', {
  title: 'Ausrichten', description: 'Richtet mindestens zwei Teile an einer Achse aus: min (links/vorne/unten), mid oder max.',
  inputSchema: { ids: z.array(z.number().int()), axis: z.enum(['x', 'y', 'z']), mode: z.enum(['min', 'mid', 'max']) },
}, safe(async (a) => asText(await call('align', a))));

server.registerTool('drill', {
  title: 'Bohren', description: 'Setzt eine Bohrung an einem Punkt auf einer Fläche. Die Normale zeigt aus dem Material heraus (Oberseite: nz=1). Ohne depth geht die Bohrung durch. Vorlagen über list_options (z. B. m3, m4s, m3n, magnet).',
  inputSchema: {
    x: z.number(), y: z.number(), z: z.number(),
    nx: z.number().optional(), ny: z.number().optional(), nz: z.number().optional(),
    preset: z.string().optional(), diameter: z.number().optional(), depth: z.number().optional(),
  },
}, safe(async (a) => asText(await call('drill', a))));

server.registerTool('set_print', {
  title: 'Druckeinstellungen', description: 'Setzt Drucker (a1mini, a1, p1s, mk4, ender3, free) und Passung in mm für Bohrungen.',
  inputSchema: { printer: z.string().optional(), fit: z.number().optional() },
}, safe(async (a) => asText(await call('set_print', a))));

server.registerTool('set_sheet', {
  title: 'Schriftfeld', description: 'Setzt Felder der technischen Zeichnung.',
  inputSchema: {
    title: z.string().optional(), number: z.string().optional(), material: z.string().optional(), author: z.string().optional(),
    company: z.string().optional(), tolerance: z.string().optional(), scale: z.string().optional().describe('auto oder z. B. 2, 1, 0.5'),
    showDims: z.boolean().optional(), showHidden: z.boolean().optional(), showCenter: z.boolean().optional(), showIso: z.boolean().optional(),
    section: z.boolean().optional().describe('Schnitt A-A statt Vorderansicht'), sectionPos: z.number().optional().describe('Y-Position des Schnitts in mm (leer = Mitte)'),
    showBom: z.boolean().optional().describe('Stückliste mit Positionsnummern'),
  },
}, safe(async (a) => asText(await call('set_sheet', a))));

server.registerTool('set_view', {
  title: 'Ansicht', description: 'Stellt die 3D-Ansicht ein (iso, front, top, left, fit) und optional das Layout (3d, split, sheet).',
  inputSchema: { view: z.string().optional(), layout: z.enum(['3d', 'split', 'sheet']).optional() },
}, safe(async (a) => asText(await call('set_view', a))));

server.registerTool('undo', { title: 'Rückgängig', description: 'Macht den letzten Schritt rückgängig.', inputSchema: {} },
  safe(async () => asText(await call('undo'))));

server.registerTool('screenshot', {
  title: 'Bildschirmfoto', description: 'Zeigt die 3D-Ansicht, die Zeichnung oder das ganze Fenster als Bild.',
  inputSchema: {
    area: z.enum(['3d', 'drawing', 'window']).optional(),
    max_width: z.number().optional().describe('Bildbreite in Pixeln, Standard 900. Kleiner spart Kontext.'),
  },
}, safe(async (a) => {
  const r = await call('screenshot', a);
  return { content: [{ type: 'image', data: r.jpeg_base64, mimeType: 'image/jpeg' }] };
}));

server.registerTool('run_generator', {
  title: 'Generator', description: 'Baut ein fertiges Teil aus Parametern: box (Box mit Deckel), cable (Kabelhalter), hook (Wandhaken), gridfinity, washer (Unterlegscheibe/Distanz), sign (Schild), tolerance (Toleranz-Testteil), screw (Schraube), nut (Mutter), snap (Schnapphaken), clip (Rohrclip), hinge (Scharnier). Parameter und Standardwerte liefert list_options.generators.',
  inputSchema: {
    key: z.string(), params: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
    x: z.number().optional(), y: z.number().optional(),
  },
}, safe(async (a) => asText(await call('run_generator', a))));

server.registerTool('import_file', {
  title: 'Datei importieren', description: 'Importiert eine 3D-Datei vom Rechner des Nutzers (STL, OBJ, 3MF, STEP, IGES) als Körper. Bei STEP werden Bohrungen erkannt (get_model zeigt cylinders mit Durchmesser). Importierte Körper lassen sich verschieben, skalieren, mit Bohrungen schneiden und verbinden, aber ihre Kanten nicht runden.',
  inputSchema: { path: z.string().describe('Vollständiger Dateipfad') },
}, safe(async (a) => asText(await call('import_file', a))));

server.registerTool('add_sketch', {
  title: 'Skizze', description: 'Zeichnet ein 2D-Profil aus Punkten [x, y, rundung] in mm und macht daraus einen Körper. mode: extrude (geschlossene Fläche hochziehen, height), revolve (x = Radius, y = Höhe, um die Z-Achse drehen; hollow = Wandstärke ergibt ein hohles Gefäß aus der offenen Linie), path (Linie mit Dicke thick und Höhe height, z. B. Haken). plane xz stellt eine Fläche/Linie aufrecht (Skizze auf der Vorderseite). id ändert eine vorhandene Skizze.',
  inputSchema: {
    points: z.array(z.array(z.number()).min(2).max(3)).min(2), mode: z.enum(['extrude', 'revolve', 'path']).optional(), closed: z.boolean().optional(),
    height: z.number().optional(), thick: z.number().optional(), hollow: z.number().optional(), plane: z.enum(['xy', 'xz']).optional(), segments: z.number().optional(), id: z.number().optional(),
  },
}, safe(async (a) => asText(await call('add_sketch', a))));

server.registerTool('pull_face', {
  title: 'Fläche ziehen', description: 'Zieht eine ebene Fläche eines Objekts heraus (dist > 0) oder drückt sie hinein (dist < 0). face: "+x", "-x", "+y", "-y", "+z", "-z" im lokalen System des Objekts. Mit rect {u, v, w, h} nur einen rechteckigen Bereich (u/v = Abstand von der Flächenkante, w/h = Größe); der wird zu einem Quader bzw. einer Tasche in der Gruppe des Objekts. Achsen u/v: bei Fläche x sind es y/z, bei y z/x, bei z x/y.',
  inputSchema: { id: z.number(), face: z.string(), dist: z.number(), rect: z.object({ u: z.number(), v: z.number(), w: z.number(), h: z.number() }).optional() },
}, safe(async (a) => asText(await call('pull_face', a))));

server.registerTool('make_lid', {
  title: 'Deckel', description: 'Macht aus einem Quader oder Zylinder einen oben offenen Behälter (falls noch nicht ausgehöhlt) und erzeugt den passenden Deckel daneben. kind: push (Stöpsel), over (Stülpdeckel), flat (eingelegt im Falz), screwon (Schraubdeckel, nur Zylinder), screwin (Einschraubdeckel, nur Zylinder), bayonet (nur Zylinder), slide (Schiebedeckel, nur Quader).',
  inputSchema: {
    id: z.number().optional().describe('Behälter-Objekt; ohne Angabe die Auswahl'),
    kind: z.enum(['push', 'over', 'flat', 'screwon', 'screwin', 'bayonet', 'slide']),
    t: z.number().optional().describe('Deckeldicke mm'), L: z.number().optional().describe('Randhöhe bzw. Gewindelänge mm'),
    gap: z.number().optional().describe('Spiel pro Seite mm'), pitch: z.number().optional().describe('Gewindesteigung mm'),
    wall: z.number().optional().describe('Wandstärke des Behälters mm'),
  },
}, safe(async (a) => asText(await call('make_lid', a))));

server.registerTool('mirror_objects', {
  title: 'Spiegeln', description: 'Spiegelt Objekte (Gruppen ganz) an einer Ebene quer zu axis. plane: center (Mitte der Auswahl), edge (Außenkante, Kopie liegt daneben), zero (Nullpunkt).',
  inputSchema: { ids: z.array(z.number()).optional(), axis: z.enum(['x', 'y', 'z']), copy: z.boolean().optional(), plane: z.enum(['center', 'edge', 'zero']).optional() },
}, safe(async (a) => asText(await call('mirror_objects', a))));

server.registerTool('pattern_objects', {
  title: 'Muster', description: 'Vervielfältigt Objekte: type linear (count Stück im Abstand dist entlang axis) oder circle (count Stück um axis über angle Grad, Drehpunkt center: selection oder zero).',
  inputSchema: { ids: z.array(z.number()).optional(), type: z.enum(['linear', 'circle']), axis: z.enum(['x', 'y', 'z']).optional(), count: z.number(), dist: z.number().optional(), angle: z.number().optional(), center: z.enum(['selection', 'zero']).optional() },
}, safe(async (a) => asText(await call('pattern_objects', a))));

server.registerTool('split_object', {
  title: 'Teilen', description: 'Teilt einen Körper oder eine Gruppe an einer Ebene quer zu axis bei Weltkoordinate at (ohne at in der Mitte) in zwei Gruppen.',
  inputSchema: { id: z.number().optional(), axis: z.enum(['x', 'y', 'z']), at: z.number().optional(), gap: z.number().optional() },
}, safe(async (a) => asText(await call('split_object', a))));

server.registerTool('list_library', {
  title: 'Eigene Bauteile', description: 'Listet die Bauteile, die der Nutzer in Forma unter „Meine Bauteile“ gespeichert hat, mit ihren Variablen.',
  inputSchema: {},
}, safe(async () => asText(await call('list_library', {}))));

server.registerTool('insert_library_part', {
  title: 'Eigenes Bauteil einfügen', description: 'Fügt ein gespeichertes Bauteil ein. vars überschreibt die gespeicherten Variablenwerte (z. B. {"breite":"50"}).',
  inputSchema: { name: z.string().describe('Name oder id aus list_library'), vars: z.record(z.string(), z.union([z.string(), z.number()])).optional(), x: z.number().optional(), y: z.number().optional() },
}, safe(async (a) => asText(await call('insert_library_part', a))));

server.registerTool('set_variables', {
  title: 'Variablen', description: 'Setzt Projektvariablen (z. B. {"wand":"2","breite":"40+2*wand"}). Felder in update_object können dann Ausdrücke wie "breite" oder "wand*2" enthalten und rechnen bei Änderungen mit. Wert null löscht.',
  inputSchema: { vars: z.record(z.string(), z.union([z.string(), z.number(), z.null()])) },
}, safe(async (a) => asText(await call('set_variables', a))));

server.registerPrompt('ersatzteil_nachbauen', {
  title: 'Ersatzteil nachbauen', description: 'Führt Schritt für Schritt durch den Nachbau eines kaputten Teils nach Maßen.',
  argsSchema: { teil: z.string().describe('Was für ein Teil, z. B. Halteclip vom Rollo') },
}, ({ teil }) => ({ messages: [{ role: 'user', content: { type: 'text', text:
  `Ich möchte in Forma ein Ersatzteil nachbauen: ${teil}.\nFrag mich zuerst nach den wichtigsten Maßen (mit Messschieber gemessen) und danach, wie es belastet wird. Baue es dann mit den Forma-Werkzeugen, nutze Variablen für Maße, die ich eventuell anpassen muss, prüfe mit screenshot (max_width 600) und richte es druckgünstig aus. Zum Schluss: Zeichnung mit Maßen, und sag mir, welche Stellen ich nach dem ersten Druck nachmessen soll.` } }] }));

server.registerPrompt('druckfertig_machen', {
  title: 'Druckfertig machen', description: 'Prüft das aktuelle Modell auf Druckprobleme und behebt sie.',
}, () => ({ messages: [{ role: 'user', content: { type: 'text', text:
  'Prüfe mein aktuelles Forma-Modell auf Probleme beim 3D-Druck: get_model lesen (Warnungen, Überhänge, Wandstärken, Größe gegenüber Druckbett), waagerechte Bohrungen als Tropfen (teardrop), scharfe Unterkanten anfasen statt runden, Passungstoleranz prüfen. Erklär kurz, was du änderst, und ändere es dann.' } }] }));

server.registerPrompt('zeichnung_fertig', {
  title: 'Zeichnung fertigstellen', description: 'Schriftfeld, Schnitt und Stückliste sinnvoll setzen.',
}, () => ({ messages: [{ role: 'user', content: { type: 'text', text:
  'Mach die technische Zeichnung meines Forma-Modells fertig: Schriftfeld ausfüllen (frag mich nach Titel, Nummer und Material, falls unbekannt), Schnitt A-A einschalten, wenn innere Bohrungen oder Hohlräume da sind, Stückliste bei Gruppen. Danach screenshot von area drawing und prüfen, ob sich etwas überlappt.' } }] }));

server.registerTool('export', {
  title: 'Exportieren', description: 'Speichert stl, pdf, svg, dxf oder forma (Projektdatei). Ohne Pfad landet die Datei in Dokumente\\Forma Export.',
  inputSchema: { kind: z.enum(['stl', 'pdf', 'svg', 'dxf', 'forma']), path: z.string().optional() },
}, safe(async (a) => asText(await call('export', a))));

server.registerTool('open_in_slicer', {
  title: 'Im Slicer öffnen', description: 'Speichert das Ergebnis als STL und öffnet es in Bambu Studio, OrcaSlicer oder PrusaSlicer.',
  inputSchema: {},
}, safe(async () => asText(await call('open_in_slicer'))));

server.connect(new StdioServerTransport()).catch((e) => { console.error(e); process.exit(1); });
