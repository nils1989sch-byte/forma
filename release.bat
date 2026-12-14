@echo off
rem Neue Version veroeffentlichen: Versionsnummer erhoehen und pushen.
rem GitHub baut dann Windows-Installer und Web-Fassung und stellt beides gleichzeitig online.
cd /d "%~dp0"
call npm version minor --no-git-tag-version
for /f "delims=" %%v in ('node -p "require('./package.json').version"') do set V=%%v
git commit -am "Forma %V%"
git push
echo.
echo Fertig. Fortschritt: https://github.com/nils1989sch-byte/forma/actions
pause
