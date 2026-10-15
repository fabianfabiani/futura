@echo off
powershell.exe -NoProfile -File "%~dp0Iniciar-FuturaSignals.ps1" -Entorno REAL
if errorlevel 1 pause
