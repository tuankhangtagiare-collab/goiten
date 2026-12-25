@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================
echo   DAY CODE MOI LEN GITHUB (origin main)
echo ============================================
echo.

git status -s
echo.
git push -u origin main

if %errorlevel% neq 0 (
    echo.
    echo [LOI] Khong the push len GitHub. Vui long kiem tra mang hoac dang nhap Git!
) else (
    echo.
    echo [THANH CONG] Da day toan bo phien ban moi len GitHub!
)
echo.
pause
