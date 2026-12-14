# Forma

CAD zum Modellieren mit automatischer technischer Zeichnung. Windows-App (Electron) und Web-/iPad-Fassung aus demselben Quellcode.

- Web/iPad: https://nils1989sch-byte.github.io/forma/
- Windows: https://github.com/nils1989sch-byte/forma/releases/latest

## Neue Version veröffentlichen

`release.bat` ausführen (erhöht die Versionsnummer und pusht). Eine neue Versionsnummer in `package.json` auf `main` startet den Workflow in `.github/workflows/release.yml`: Er baut den Windows-Installer als Release und stellt die Web-Fassung auf GitHub Pages, beides aus demselben Stand. Installierte Windows-Versionen zeigen das Update danach oben in der Leiste an.

## Lokal

```
npm install
npm start          # Desktop-App
node build.mjs && node build-web.mjs   # Web-Fassung nach web/
```
