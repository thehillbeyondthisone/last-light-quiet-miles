@echo off
cd /d "%~dp0"
node launch.mjs --east-port
if errorlevel 1 pause
