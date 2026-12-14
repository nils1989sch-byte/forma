// Gibt den Eintrag für claude_desktop_config.json mit dem richtigen Pfad aus
const path = require('path');
const file = path.join(__dirname, 'forma-mcp.cjs');
const cfg = { mcpServers: { forma: { command: 'node', args: [file] } } };
console.log('\nDiesen Eintrag in die Datei claude_desktop_config.json übernehmen');
console.log('(Claude Desktop > Einstellungen > Entwickler > Konfiguration bearbeiten):\n');
console.log(JSON.stringify(cfg, null, 2));
console.log('\nGibt es dort schon einen Abschnitt "mcpServers", nur den Teil "forma" ergänzen. Danach Claude Desktop komplett beenden und neu starten.\n');
