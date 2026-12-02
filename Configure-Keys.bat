@echo off
title Pappu Only Etsy - 1-Click Keys Setup
echo ============================================================
echo   PAPPU ONLY ETSY - 1-CLICK KEYS CONFIGURATION (WINDOWS)
echo ============================================================
echo.

set "APPDATA_ENV=%APPDATA%\Pappu Only Etsy\.env"
set "LOCAL_ENV=%~dp0.env"

if exist "%APPDATA_ENV%" (
  echo Opening your installed EXE config file:
  echo   %APPDATA_ENV%
  echo.
  echo Paste your keys, press Ctrl+S to Save, then restart Pappu Only Etsy.
  notepad "%APPDATA_ENV%"
  exit /b 0
)

if not exist "%LOCAL_ENV%" (
  if exist "%~dp0.env.example" (
    copy "%~dp0.env.example" "%LOCAL_ENV%" >nul
    echo Created .env file from .env.example!
  ) else (
    type nul > "%LOCAL_ENV%"
  )
)

echo Opening your local .env file in Notepad:
echo   %LOCAL_ENV%
echo.
echo Paste your GEMINI_API_KEY, TELEGRAM_BOT_TOKEN, OPENROUTER_API_KEY etc.
echo Press Ctrl+S to Save, close Notepad, and run Start-PappuOnlyEtsy.bat!
notepad "%LOCAL_ENV%"
