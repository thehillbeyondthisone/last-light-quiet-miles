@echo off
cd /d "%~dp0"
node tools\quest\connect.mjs connect
if errorlevel 1 pause
