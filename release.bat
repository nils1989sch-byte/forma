@echo off
rem Neue Version veroeffentlichen: Versionsnummer erhoehen und Tag pushen.
rem GitHub baut dann Windows-Installer und Web-Fassung und stellt beides gleichzeitig online.
cd /d "%~dp0"
call npm version minor -m "Forma %%s"
git push --follow-tags
echo.
echo Fertig. Fortschritt: https://github.com/nils1989sch-byte/forma/actions
pause
