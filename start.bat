@echo off
rem Embedded IA on Windows: double-click to install (first time) and start.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
if errorlevel 1 pause
