@echo off
title Trivamvir Frontend (Vite)
set "PATH=%LOCALAPPDATA%\Programs\nodejs;%PATH%"
cd /d "%~dp0frontend"
echo ========================================================
echo Starting Vite Frontend at http://localhost:5173/ ...
echo ========================================================
call "%LOCALAPPDATA%\Programs\nodejs\npm.cmd" run dev
pause
