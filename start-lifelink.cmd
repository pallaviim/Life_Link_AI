@echo off
title LifeLink
cd /d "%~dp0"

echo Starting LifeLink...

rem 1) Make sure MongoDB is running (it normally starts at Windows logon).
powershell -NoProfile -Command "if(-not (Get-NetTCPConnection -LocalPort 27017 -State Listen -ErrorAction SilentlyContinue)){ Write-Host 'Starting MongoDB...'; Start-ScheduledTask -TaskName 'MongoDB (LifeLink)' -ErrorAction SilentlyContinue; Start-Sleep 4 }"

rem 2) If LifeLink is already running, just open it in the browser.
powershell -NoProfile -Command "if(Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue){exit 0}else{exit 1}"
if %errorlevel%==0 (
  echo LifeLink is already running. Opening the browser...
  start "" http://localhost:5173
  timeout /t 2 >nul
  exit /b
)

rem 3) Open the browser as soon as the website is ready, then run the app in this window.
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "$t=0; while($t -lt 90 -and -not (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue)){Start-Sleep 1; $t++}; Start-Sleep 2; Start-Process 'http://localhost:5173'"
echo.
echo LifeLink is starting. The browser opens automatically.
echo Keep this window open while using LifeLink. Close it (or press Ctrl+C) to stop.
echo.
call npm run dev
