@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required to start BAIZE.
  pause
  exit /b 1
)
if not exist "node_modules\three\build\three.module.js" (
  call npm ci
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node server.js --open
if errorlevel 1 pause
