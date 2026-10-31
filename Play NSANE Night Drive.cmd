@echo off
cd /d "%~dp0"
node launch.mjs --nsane
if errorlevel 1 pause
