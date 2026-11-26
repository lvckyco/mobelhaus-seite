@echo off
chcp 65001 >nul
title FIRMA Verkaufsberater
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js ist nicht installiert.
  echo   Bitte von https://nodejs.org die LTS-Version installieren
  echo   oder in PowerShell ausfuehren:  winget install OpenJS.NodeJS.LTS
  echo   Danach diese Datei erneut starten.
  echo.
  pause
  exit /b 1
)
node server.js
pause
