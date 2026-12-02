@echo off
setlocal enabledelayedexpansion
title Pappu Only Etsy — 1-Click Windows EXE Builder

echo ============================================================================
echo   PAPPU ONLY ETSY — 1-CLICK WINDOWS DESKTOP (.EXE) BUILDER
echo   S S Soft Automation Technologies (admin@sairatex.com)
echo ============================================================================
echo.
echo Note: Koi bhi .env ya aapki private API keys EXE mein include NAHI hongi!
echo.

REM ----------------------------------------------------------------------------
REM Step 1: Check Node.js — if missing, auto-download Portable Node.js (ZERO install!)
REM ----------------------------------------------------------------------------
where node >nul 2>&1
if %errorlevel% neq 0 (
  echo [1/6] Node.js PC par nahi mila — Portable Node.js khud download ho raha hai...
  if not exist ".node-portable\node-v22.14.0-win-x64\node.exe" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command ^
      "$ProgressPreference='SilentlyContinue'; New-Item -ItemType Directory -Force -Path '.node-portable' | Out-Null; Invoke-WebRequest -Uri 'https://nodejs.org/dist/v22.14.0/node-v22.14.0-win-x64.zip' -OutFile '.node-portable\node.zip'; Expand-Archive -Path '.node-portable\node.zip' -DestinationPath '.node-portable' -Force; Remove-Item '.node-portable\node.zip' -Force"
  )
  if not exist ".node-portable\node-v22.14.0-win-x64\node.exe" (
    echo [ERROR] Portable Node.js download fail ho gaya. Internet check karein ya nodejs.org se install karein.
    pause
    exit /b 1
  )
  set "PATH=%CD%\.node-portable\node-v22.14.0-win-x64;%PATH%"
  echo [OK] Portable Node.js ready!
) else (
  echo [1/6] Node.js pehle se installed hai.
)

node -v
echo.

REM ----------------------------------------------------------------------------
REM Step 2: Prepare 256x256 PNG App Icon from Pappu Logo
REM ----------------------------------------------------------------------------
echo [2/6] Theme-matched Pappu Logo Windows App Icon ready kar rahe hain...
if exist "public\assets\pappu-logo.png" copy /Y "public\assets\pappu-logo.png" "electron\icon.png" >nul

REM ----------------------------------------------------------------------------
REM Step 3: Install App & Electron Build Dependencies
REM ----------------------------------------------------------------------------
echo [3/6] Project packages install ho rahe hain (pehli dafa 2-4 minute lag sakte hain)...
call npm install --legacy-peer-deps
if %errorlevel% neq 0 (
  echo [ERROR] npm install fail ho gaya.
  pause
  exit /b 1
)

call npm install --no-save --legacy-peer-deps electron electron-builder esbuild
if %errorlevel% neq 0 (
  echo [ERROR] Electron install fail ho gaya.
  pause
  exit /b 1
)

REM ----------------------------------------------------------------------------
REM Step 4: Build Frontend (dist/)
REM ----------------------------------------------------------------------------
echo [4/6] Frontend Dark/Day UI build ho raha hai...
call npm run build
if %errorlevel% neq 0 (
  echo [ERROR] Frontend build fail ho gaya.
  pause
  exit /b 1
)

REM ----------------------------------------------------------------------------
REM Step 5: Bundle & Minify Backend Engine into single file (dist-server/server.mjs)
REM ----------------------------------------------------------------------------
echo [5/6] Backend Engine ko protected single bundle mein compile kar rahe hain...
if not exist "dist-server" mkdir dist-server
call npm run build:server
if %errorlevel% neq 0 (
  echo [ERROR] Backend bundle fail ho gaya.
  pause
  exit /b 1
)

REM ----------------------------------------------------------------------------
REM Step 6: Package Windows Installer (.exe) + Portable (.exe)
REM ----------------------------------------------------------------------------
echo [6/6] Ready-to-Sell Windows .EXE files ban rahi hain (1-2 minute)...
call npx electron-builder --win --config electron/electron-builder.json
if %errorlevel% neq 0 (
  echo [ERROR] Electron EXE build fail ho gaya.
  pause
  exit /b 1
)

echo.
echo ============================================================================
echo   MUBARAK HO! AAPKI WINDOWS .EXE FILES READY HAIN!
echo   Folder: release-windows\
echo     1. Pappu-Only-Etsy-Setup.exe     (Full Windows Installer)
echo     2. Pappu-Only-Etsy-Portable.exe  (Single-File Direct Run EXE)
echo   (Zero personal API keys included — 100%% safe to sell to buyers!)
echo ============================================================================
echo.
start "" "release-windows"
pause
