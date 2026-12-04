@echo off
setlocal
chcp 65001 >nul
title Kastellplaner
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte Node.js LTS von https://nodejs.org installieren und erneut starten.
  pause
  exit /b 1
)

if not exist "dist\index.html" (
  if not exist "node_modules" (
    echo Erstmalige Einrichtung: Abhaengigkeiten werden installiert ^(einmalig Internet noetig^) ...
    call npm install
    if errorlevel 1 goto :fehler
  )
  echo Anwendung wird gebaut ...
  call npm run build
  if errorlevel 1 goto :fehler
)

echo Starte Kastellplaner ...
node scripts\serve.mjs
goto :eof

:fehler
echo Es ist ein Fehler aufgetreten. Details siehe oben.
pause
exit /b 1
