@echo off
cd /d "%~dp0"
node local.cjs --open
if errorlevel 1 pause
