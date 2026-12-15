@echo off
chcp 65001 >nul
title Chaoten Cars - Mehrspieler-Server
cd /d "%~dp0"
if not exist node_modules (
  echo Installiere Abhaengigkeiten, das passiert nur beim ersten Start...
  call npm install
)
echo Baue das Spiel und starte den Mehrspieler-Server auf Port 8787 ...
echo Im Heimnetz: andere oeffnen http://DEINE-IP:8787
echo.
call npm run online
pause
