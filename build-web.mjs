// Baut die Web-/iPad-Fassung nach web/ (für GitHub Pages)
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync('web', { recursive: true, force: true }); mkdirSync('web');
for (const f of readdirSync('dist')) {
  if (['main.cjs', 'preload.js'].includes(f) || f.endsWith('.map')) continue;
  cpSync(`dist/${f}`, `web/${f}`, { recursive: true });
}
for (const f of readdirSync('web-assets')) cpSync(`web-assets/${f}`, `web/${f}`);
writeFileSync('web/sw.js', readFileSync('web/sw.js', 'utf8').replace('__VERSION__', pkg.version + '-' + Date.now().toString(36)));
writeFileSync('web/.nojekyll', '');
writeFileSync('web/version.json', JSON.stringify({ version: pkg.version }));
// Windows-Updates (electron-updater, generic) liegen unter update/
if (existsSync('release/latest.yml')) {
  mkdirSync('web/update', { recursive: true });
  for (const f of readdirSync('release')) if (f === 'latest.yml' || /^Forma-Setup-.*\.(exe|blockmap)$/.test(f)) cpSync(`release/${f}`, `web/update/${f}`);
}
console.log('web/ gebaut', pkg.version);
