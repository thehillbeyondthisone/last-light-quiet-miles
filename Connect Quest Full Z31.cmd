@echo off
cd /d "%~dp0"
call npm run build
if errorlevel 1 goto failed
node tools\quest\full.mjs connect
if errorlevel 1 goto failed
node tools\quest\full.mjs reload
if not errorlevel 1 exit /b 0
:failed
pause
exit /b 1
