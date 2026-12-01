@echo off
title Trivamvir App Launcher
echo ========================================================
echo Launching Trivamvir Backend and Frontend
echo Backend:  http://127.0.0.1:8000/
echo Frontend: http://localhost:5173/
echo ========================================================

start "Trivamvir Backend" /D "%~dp0." cmd /k call run-backend.bat
timeout /t 2 /nobreak >nul
start "Trivamvir Frontend" /D "%~dp0." cmd /k call run-frontend.bat

echo Both servers have been launched in separate windows!