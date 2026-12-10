@echo off
setlocal

title Grok Bot Task Observatory
cd /d "%~dp0"

where corepack >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Corepack was not found. Install Node.js 24 or newer, then try again.
  pause
  exit /b 1
)

if not exist "apps\api\.env" (
  echo Creating apps\api\.env from the local template...
  copy /y "apps\api\.env.example" "apps\api\.env" >nul
  if errorlevel 1 (
    echo [ERROR] Could not create apps\api\.env.
    pause
    exit /b 1
  )
  echo Review apps\api\.env and replace the development webhook secret before wider use.
)

if not exist "node_modules" (
  echo Installing project dependencies...
  call corepack pnpm install
  if errorlevel 1 (
    echo [ERROR] Dependency installation failed.
    pause
    exit /b 1
  )
)

echo Starting Grok Bot Task Observatory...
echo Dashboard: http://localhost:5173
echo API:       http://localhost:4100
echo.
echo Press Ctrl+C to stop both servers.
echo.

start "" /b powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\open-dashboard.ps1"
call corepack pnpm dev
set "dashboard_exit=%errorlevel%"

if not "%dashboard_exit%"=="0" (
  echo.
  echo [ERROR] The local server stopped with exit code %dashboard_exit%.
  pause
)

exit /b %dashboard_exit%
