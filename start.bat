@echo off
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte die LTS-Version von https://nodejs.org installieren.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Erster Start: Abhaengigkeiten werden installiert ...
  call npm install
)
call npm start
