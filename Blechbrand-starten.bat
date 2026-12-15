@echo off
chcp 65001 >nul
title Chaoten Cars - Entwicklungsserver
cd /d "%~dp0"
if not exist node_modules (
  echo Installiere Abhaengigkeiten, das passiert nur beim ersten Start...
  call npm install
)
echo.
echo Chaoten Cars startet. Der Browser oeffnet sich gleich von selbst.
echo Dieses Fenster offen lassen, solange du spielst. Schliessen beendet den Server.
echo.
call npm run dev
pause
