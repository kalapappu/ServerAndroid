@echo off
title Pappu Only Etsy - Starting...
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo Node.js is not installed. Please install Node.js 20 LTS from https://nodejs.org
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo First-time setup: installing required packages...
  call npm install
  if %errorlevel% neq 0 (
    echo Installation failed. Check your internet connection.
    pause
    exit /b 1
  )
)

if not exist "dist\index.html" (
  echo Building Pappu Only Etsy interface...
  call npm run build
)

echo Starting Pappu Only Etsy on http://localhost:3000 ...
start "" /B cmd /c "set NODE_ENV=production && npx tsx server.ts"

timeout /t 3 /nobreak >nul

:: Launch as clean standalone app window in Edge or Chrome
where msedge >nul 2>nul
if %errorlevel% equ 0 (
  start msedge --app=http://localhost:3000
  exit /b 0
)

start "" "http://localhost:3000"
exit /b 0
