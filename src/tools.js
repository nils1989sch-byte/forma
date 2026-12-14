// Werkzeugbeschreibungen für den Gemini-Assistenten (gleiche Werkzeuge wie über MCP)
const num = (d) => ({ type: 'number', description: d });
const str = (d) => ({ type: 'string', description: d });
const vec3 = (d) => ({ type: 'array', items: { type: 'number' }, description: d });
const edgeSpec = { type: 'object', properties: { type: { type: 'string', enum: ['sharp', 'round', 'chamfer'] }, r: { type: 'number' } }, required: ['type'] };

const shapeProps = {
  name: str('Anzeigename'),
  hole: { type: 'boolean', description: 'true = Bohrung, wird abgezogen' },
  size: vec3('Größe [x, y, z] in mm. Bei Zylinder, Kegel und Kugel sind x und y die Durchmesser'),
  x: num('Mitte X in mm'), y: num('Mitte Y in mm'), z: num('Unterkante Z in mm, 0 = auf der Platte'),
  rotation: vec3('Drehung [rx, ry, rz] in Grad'),
  color: str('Farbe als Hex, z. B. #2e86ab'),
  text: str('Nur Typ text'),
  round: num('Rundung bzw. Fase aller Kanten in mm (Quader, Zylinder)'),
  edge_type: { type: 'string', enum: ['round', 'chamfer'] },
  edge_mode: { type: 'string', enum: ['all', 'vertical', 'top', 'bottom'], description: 'Quader: all/vertical, Zylinder: all/top/bottom' },
  edge_list: {
    type: 'array', description: 'Nur Quader: einzelne Kanten. key = Achse der Kante + Vorzeichen der anderen Achsen (z->x,y  x->y,z  y->z,x), z. B. "z+-", "x++"',
    items: { type: 'object', properties: { key: { type: 'string' }, type: { type: 'string', enum: ['sharp', 'round', 'chamfer'] }, r: { type: 'number' } }, required: ['key', 'type'] },
  },
  corner_list: { type: 'array', description: 'Nur Quader: Ecken abrunden, key = Vorzeichen x,y,z wie "+++"', items: { type: 'object', properties: { key: { type: 'string' }, r: { type: 'number' } }, required: ['key', 'r'] } },
  edge_top: { ...edgeSpec, description: 'Nur Zylinder: Oberkante' },
  edge_bottom: { ...edgeSpec, description: 'Nur Zylinder: Unterkante' },
  segments: { type: 'integer', description: 'Rundheit, Standard 64' },
  wall: num('Nur Rohr: Wandstärke'),
  teardrop: { type: 'boolean', description: 'Nur runde Bohrung: Tropfenform, damit waagerechte Bohrungen ohne Stützen drucken' },
  pitch: num('Nur Gewinde: Steigung in mm, ohne Angabe ISO-Regelgewinde'),
  left_hand: { type: 'boolean', description: 'Nur Gewinde: Linksgewinde' },
  no_fit: { type: 'boolean', description: 'Bohrung ohne automatische Passungstoleranz' },
  ribs: { type: 'object', description: 'Zylinder, Quader, Umriss: senkrechte Rillen rundum', properties: { n: num('Anzahl'), depth: num('Tiefe'), style: { type: 'string', enum: ['rib', 'flute', 'wave'] }, twist: num('Verdrehung Grad') } },
  waves: { type: 'object', description: 'Quader: Rillen oder Wellen oben', properties: { n: num('Anzahl'), amp: num('Tiefe'), dir: { type: 'string', enum: ['x', 'y'] }, style: { type: 'string', enum: ['flute', 'rib', 'wave'] } } },
  side_ribs: { type: 'object', description: 'Rillen an den Seiten', properties: { n: num('Anzahl'), depth: num('Tiefe') } },
  shell: { type: 'object', description: 'Aushöhlen: Wandstärke und offene Seite', properties: { wall: num('Wandstärke'), open: { type: 'string', enum: ['top', 'bottom', 'none'] } } },
  lip: { ...edgeSpec, description: 'Nur Bohrung (Quader/Zylinder): Rundung oder Fase am Rand der Öffnung, wo die Bohrung aus dem Körper austritt' },
};

export const GEMINI_TOOLS = [
  { name: 'get_model', description: 'Liest alle Objekte, Gruppen, Ergebnisgröße, Volumen und Warnungen.' },
  { name: 'list_options', description: 'Listet Körpertypen, Vorlagen, Generatoren mit Parametern, Bohrungsvorlagen und Drucker.' },
  { name: 'new_project', description: 'Neues leeres Projekt oder aus Vorlage (empty, box, hook, sign, bracket). Nur auf ausdrücklichen Wunsch.', parameters: { type: 'object', properties: { template: str('Vorlage'), title: str('Benennung') } } },
  { name: 'add_shape', description: 'Fügt einen Grundkörper hinzu: box, cylinder, sphere, cone, wedge, pyramid, tube, text, thread (metrisches Gewinde, size[0] = Nenn-Ø, size[2] = Länge; als hole = Innengewinde).', parameters: { type: 'object', properties: { type: { type: 'string', enum: ['box', 'cylinder', 'sphere', 'cone', 'wedge', 'pyramid', 'tube', 'text', 'thread'] }, ...shapeProps }, required: ['type'] } },
  { name: 'update_object', description: 'Ändert ein Objekt, nur angegebene Felder.', parameters: { type: 'object', properties: { id: { type: 'integer' }, ...shapeProps }, required: ['id'] } },
  { name: 'delete_objects', description: 'Löscht Objekte.', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } } }, required: ['ids'] } },
  { name: 'duplicate_objects', description: 'Kopiert Objekte, verschoben um dx/dy.', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } }, dx: { type: 'number' }, dy: { type: 'number' } }, required: ['ids'] } },
  { name: 'group_objects', description: 'Gruppiert Objekte; Bohrungen in der Gruppe schneiden nur die Gruppe.', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } }, name: str('Name'), hole: { type: 'boolean' } }, required: ['ids'] } },
  { name: 'align', description: 'Richtet Teile aus.', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'integer' } }, axis: { type: 'string', enum: ['x', 'y', 'z'] }, mode: { type: 'string', enum: ['min', 'mid', 'max'] } }, required: ['ids', 'axis', 'mode'] } },
  { name: 'drill', description: 'Bohrung an einem Punkt einer Fläche; Normale zeigt aus dem Material (Oberseite nz=1). Ohne depth durchgehend. Vorlagen z. B. m3, m4s, m3n, magnet.', parameters: { type: 'object', properties: { x: num('X'), y: num('Y'), z: num('Z'), nx: num('Normale x'), ny: num('Normale y'), nz: num('Normale z'), preset: str('Vorlage'), diameter: num('Ø'), depth: num('Tiefe') }, required: ['x', 'y', 'z'] } },
  { name: 'add_sketch', description: 'Körper aus 2D-Punkten [x, y, rundung] in mm. mode extrude (Fläche hochziehen), revolve (x = Radius, y = Höhe; hollow = Wandstärke für ein Gefäß), path (Linie mit Dicke). plane xz = aufrecht.', parameters: { type: 'object', properties: { points_json: str('Punkte als JSON, z. B. [[0,0],[40,0,3],[40,20,3],[0,20]]'), mode: { type: 'string', enum: ['extrude', 'revolve', 'path'] }, closed: { type: 'boolean' }, height: num('Höhe'), thick: num('Liniendicke'), hollow: num('Wandstärke Drehkörper'), plane: { type: 'string', enum: ['xy', 'xz'] }, id: num('vorhandene Skizze ändern') }, required: ['points_json'] } },
  { name: 'pull_face', description: 'Fläche herausziehen (dist > 0) oder hineindrücken (dist < 0). face "+z" usw. im lokalen System. rect_json {"u":..,"v":..,"w":..,"h":..} für nur einen Bereich.', parameters: { type: 'object', properties: { id: num('Objekt'), face: str('+x, -x, +y, -y, +z oder -z'), dist: num('Abstand mm'), rect_json: str('optional Bereich als JSON') }, required: ['id', 'face', 'dist'] } },
  { name: 'make_lid', description: 'Macht aus einem Quader/Zylinder einen oben offenen Behälter und erzeugt den Deckel daneben. kind: push, over, flat, screwon, screwin, bayonet (diese drei nur Zylinder), slide (nur Quader).', parameters: { type: 'object', properties: { id: num('Behälter-Objekt'), kind: { type: 'string', enum: ['push', 'over', 'flat', 'screwon', 'screwin', 'bayonet', 'slide'] }, t: num('Deckeldicke'), L: num('Randhöhe/Gewindelänge'), gap: num('Spiel pro Seite'), pitch: num('Gewindesteigung'), wall: num('Wandstärke Behälter') }, required: ['kind'] } },
  { name: 'mirror_objects', description: 'Spiegelt Objekte quer zu axis. plane: center, edge (Kopie liegt daneben) oder zero.', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'number' } }, axis: { type: 'string', enum: ['x', 'y', 'z'] }, copy: { type: 'boolean' }, plane: { type: 'string', enum: ['center', 'edge', 'zero'] } }, required: ['axis'] } },
  { name: 'pattern_objects', description: 'Vervielfältigt Objekte in einer Reihe (linear) oder im Kreis (circle).', parameters: { type: 'object', properties: { ids: { type: 'array', items: { type: 'number' } }, type: { type: 'string', enum: ['linear', 'circle'] }, axis: { type: 'string', enum: ['x', 'y', 'z'] }, count: num('Anzahl mit Original'), dist: num('Abstand mm (Reihe)'), angle: num('Gesamtwinkel (Kreis)'), center: { type: 'string', enum: ['selection', 'zero'] } }, required: ['type', 'count'] } },
  { name: 'split_object', description: 'Teilt einen Körper oder eine Gruppe an einer Ebene in zwei Teile.', parameters: { type: 'object', properties: { id: num('Objekt'), axis: { type: 'string', enum: ['x', 'y', 'z'] }, at: num('Lage der Ebene (Weltkoordinate)'), gap: num('Abstand der Teile') }, required: ['axis'] } },
  { name: 'list_library', description: 'Listet die gespeicherten eigenen Bauteile des Nutzers mit ihren Variablen.' },
  { name: 'insert_library_part', description: 'Fügt ein eigenes gespeichertes Bauteil ein.', parameters: { type: 'object', properties: { name: str('Name oder id aus list_library'), vars_json: str('Variablenwerte als JSON, z. B. {"breite":"50"}'), x: num('Mitte X'), y: num('Mitte Y') }, required: ['name'] } },
  { name: 'run_generator', description: 'Fügt ein Bauteil aus einem Generator ein (box, cable, hook, gridfinity, washer, sign, tolerance, screw, nut, snap, clip, hinge). Parameter siehe list_options.', parameters: { type: 'object', properties: { key: str('Generator'), params_json: str('Parameter als JSON, z. B. {"L":60,"W":40}'), x: num('Mitte X'), y: num('Mitte Y') }, required: ['key'] } },
  { name: 'set_variables', description: 'Setzt Variablen, die in Zahlenfeldern nutzbar sind.', parameters: { type: 'object', properties: { vars_json: str('Variablen als JSON, z. B. {"Wand":"2"}') }, required: ['vars_json'] } },
  { name: 'set_print', description: 'Drucker (a1mini, a1, p1s, mk4, ender3, free) und Passung in mm.', parameters: { type: 'object', properties: { printer: str('Drucker'), fit: num('Passung') } } },
  { name: 'set_sheet', description: 'Schriftfeld und Zeichnungsoptionen.', parameters: { type: 'object', properties: { title: str('Benennung'), material: str('Werkstoff'), number: str('Nummer'), section: { type: 'boolean', description: 'Schnitt A-A an' }, showBom: { type: 'boolean', description: 'Stückliste an' } } } },
  { name: 'undo', description: 'Letzten Schritt rückgängig.' },
  { name: 'screenshot', description: 'Bild der 3D-Ansicht oder der Zeichnung. Sparsam einsetzen, am besten am Ende zur Kontrolle.', parameters: { type: 'object', properties: { area: { type: 'string', enum: ['3d', 'drawing'] } } } },
];

export const SYSTEM_PROMPT = `Du bist der Assistent im CAD-Programm Forma für den 3D-Druck. Antworte auf Deutsch, kurz und freundlich.
Regeln: Alle Maße in mm, Winkel in Grad. Z zeigt nach oben, die Druckplatte liegt bei z=0. Bei Positionen sind x und y die Mitte, z die Unterkante.
Das Ergebnis ist die Vereinigung aller Volumenkörper minus aller Bohrungen. Gruppen verrechnen ihre Bohrungen intern.
Vorgehen: Erst kurz planen, dann Schritt für Schritt bauen. Lies vor Änderungen an bestehenden Teilen get_model. Für fertige Bauteile wie Boxen, Kabelhalter, Haken, Gridfinity, Scheiben, Schilder, Toleranztests, Schrauben, Muttern, Schnapphaken, Rohrclips und Scharniere zuerst run_generator nutzen. Gewinde gibt es als Körpertyp thread.
Bilder (screenshot) kosten viel, nutze sie höchstens einmal am Ende zur Kontrolle oder wenn du unsicher bist. Beende mit einer Zusammenfassung von höchstens zwei Sätzen und den wichtigsten Maßen.`;

// Gemini-Argumente in das Format der Forma-Schnittstelle umwandeln
export function toApiArgs(name, a) {
  const out = { ...a };
  if (Array.isArray(a.edge_list)) { out.edges = {}; for (const e of a.edge_list) out.edges[e.key] = { type: e.type, r: e.r }; delete out.edge_list; }
  if (typeof a.params_json === 'string') { try { out.params = JSON.parse(a.params_json); } catch (e) { out.params = {}; } delete out.params_json; }
  if (typeof a.vars_json === 'string') { try { out.vars = JSON.parse(a.vars_json); } catch (e) { out.vars = {}; } delete out.vars_json; }
  if (typeof a.points_json === 'string') { out.points = JSON.parse(a.points_json); delete out.points_json; }
  if (typeof a.rect_json === 'string') { try { out.rect = JSON.parse(a.rect_json); } catch (e) { /* ohne Bereich */ } delete out.rect_json; }
  if (Array.isArray(a.corner_list)) { out.corners = {}; for (const c of a.corner_list) out.corners[c.key] = c.r; delete out.corner_list; }
  return out;
}
