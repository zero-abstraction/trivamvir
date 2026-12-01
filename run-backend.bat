@echo off
title Trivamvir Backend (Django)
cd /d "%~dp0backend"
echo ========================================================
echo Starting Django Backend at http://127.0.0.1:8000/ ...
echo ========================================================
call "%~dp0backend\.venv\Scripts\python.exe" manage.py migrate --noinput
if errorlevel 1 (
    echo Backend migrations failed. The server was not started.
    pause
    exit /b 1
)
call "%~dp0backend\.venv\Scripts\python.exe" manage.py runserver 127.0.0.1:8000
pause
