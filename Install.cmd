@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Install.ps1" -Interactive
set "result=%errorlevel%"
pause
exit /b %result%
