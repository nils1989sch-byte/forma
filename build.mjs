// Baut den Renderer nach dist/
import * as esbuild from 'esbuild';
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
await esbuild.build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['chrome120', 'safari16'],
  outfile: 'dist/app.js',
  external: ['node:*'],
  minify: process.argv.includes('--minify'),
  logLevel: 'info',
});
await esbuild.build({
  entryPoints: ['src/viewer.js'], bundle: true, format: 'iife', platform: 'browser', target: 'chrome110',
  outfile: 'dist/viewer.js', minify: true, logLevel: 'warning',
});
// CAD-Kern (OpenCascade) im Worker
await esbuild.build({
  entryPoints: ['src/occ-worker.js'], bundle: true, format: 'esm', platform: 'browser', target: ['chrome120', 'safari16'],
  outfile: 'dist/occ-worker.js', external: ['fs', 'path', 'crypto', 'ws', 'worker_threads', 'url', 'module'], minify: process.argv.includes('--minify'), logLevel: 'warning',
});
mkdirSync('dist/occ', { recursive: true });
cpSync('node_modules/opencascade.js/dist/opencascade.full.wasm', 'dist/occ/opencascade.full.wasm');
cpSync('app/index.html', 'dist/index.html');
cpSync('app/style.css', 'dist/style.css');
cpSync('node_modules/manifold-3d/manifold.wasm', 'dist/manifold.wasm');
cpSync('app/logo.svg', 'dist/logo.svg');
cpSync('app/tips', 'dist/tips', { recursive: true });
cpSync('node_modules/occt-import-js/dist/occt-import-js.js', 'dist/occt/occt-import-js.js');
cpSync('node_modules/occt-import-js/dist/occt-import-js.wasm', 'dist/occt/occt-import-js.wasm');
cpSync('build/icon.png', 'dist/icon.png');
cpSync('src/preload.js', 'dist/preload.js');
// Hauptprozess bündeln (inkl. electron-updater), damit der Installer keine node_modules braucht
await esbuild.build({
  entryPoints: ['src/main.js'], bundle: true, platform: 'node', format: 'cjs', target: 'node20',
  outfile: 'dist/main.cjs', external: ['electron'], logLevel: 'warning',
});

// MCP-Server als einzelne Datei bündeln (braucht dann nur Node.js, keine node_modules)
await esbuild.build({
  entryPoints: ['mcp/forma-mcp.mjs'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: 'mcp/forma-mcp.cjs',
  logLevel: 'warning',
});
