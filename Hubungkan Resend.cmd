@echo off
cd /d "%~dp0"
node scripts/resend-setup.mjs --windows
if errorlevel 1 pause
