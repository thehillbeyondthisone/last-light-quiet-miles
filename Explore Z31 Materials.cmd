@echo off
cd /d "%~dp0"
node launch.mjs --materials
if errorlevel 1 pause
