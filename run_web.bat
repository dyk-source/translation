@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Transla 서버

where python >nul 2>&1
if errorlevel 1 (
    echo Python이 설치되어 있지 않습니다.
    echo https://www.python.org/downloads/ 에서 설치 후 다시 실행해 주세요.
    pause
    exit /b 1
)

for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":8765" ^| findstr "LISTENING"') do taskkill /F /PID %%p >nul 2>&1

echo ========================================
echo   Transla 번역기 서버 시작
echo   브라우저가 자동으로 열립니다.
echo   이 창을 닫으면 번역이 중단됩니다.
echo ========================================
echo.

python server.py
pause
