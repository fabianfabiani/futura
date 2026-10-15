@echo off
powershell.exe -NoProfile -File "%~dp0Iniciar-FuturaSignals.ps1" -Entorno DEMO
if errorlevel 1 pause
