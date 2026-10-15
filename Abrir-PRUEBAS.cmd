@echo off
setlocal
cd /d "%~dp0"
title FuturaSignals - pruebas locales
set "FUTURASIGNALS_ENVIRONMENT=DEMO"
set "FUTURASIGNALS_UI_MODE=BUILT"
set "FUTURASIGNALS_DEMO_API_KEY="
set "FUTURASIGNALS_DEMO_API_SECRET="
set "FUTURASIGNALS_REAL_API_KEY="
set "FUTURASIGNALS_REAL_API_SECRET="
set "ELECTRON_RUN_AS_NODE="
if not exist "node_modules\.bin\electron.cmd" goto dependencies
if not exist "src\node_modules\react-scripts\bin\react-scripts.js" goto dependencies
echo Preparando FuturaSignals para pruebas locales sin credenciales...
call npm.cmd run build
if errorlevel 1 goto failed
call "node_modules\.bin\electron.cmd" .
if errorlevel 1 goto failed
exit /b 0
:dependencies
echo Faltan dependencias. Instalar con npm ci y npm --prefix src ci.
:failed
echo No se pudo iniciar FuturaSignals. Revisar el mensaje anterior.
pause
exit /b 1
