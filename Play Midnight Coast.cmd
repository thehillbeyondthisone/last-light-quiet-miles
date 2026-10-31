@echo off
cd /d "%~dp0"
node launch.mjs --journey
if errorlevel 1 pause
