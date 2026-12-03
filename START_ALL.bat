@echo off
color 0A
echo ==========================================
echo   VOYAGO - COMPLETE STARTUP
echo ==========================================
echo.
echo This will start all 3 services:
echo   1. Backend (Node.js/Express)
echo   2. Frontend (React/Vite)
echo   3. Email Extractor (Python/FastAPI)
echo.
echo Start MySQL first: docker compose up -d db
echo.
echo Press any key to continue or CTRL+C to cancel...
pause >nul

echo.
echo [INFO] Starting all services in separate windows...
echo.

REM Start Backend
echo [1/3] Starting Backend Server...
start "VOYAGO - Backend" cmd /k "cd /d %~dp0backend && start_backend.bat"
timeout /t 2 >nul

REM Start Frontend
echo [2/3] Starting Frontend Server...
start "VOYAGO - Frontend" cmd /k "cd /d %~dp0frontend && start_frontend.bat"
timeout /t 2 >nul

REM Start Email Extractor
echo [3/3] Starting Email Extractor...
start "VOYAGO - Email Extractor" cmd /k "cd /d %~dp0email_extractor && start_server.bat"
timeout /t 2 >nul

echo.
echo ==========================================
echo   ALL SERVICES STARTED!
echo ==========================================
echo.
echo Open your browser and navigate to:
echo   - Frontend:        http://localhost:5173
echo   - Backend:         http://localhost:3000
echo   - Email Extractor: http://localhost:8000
echo.
echo To stop all services, close each terminal window.
echo.
echo Press any key to exit this window...
pause >nul
