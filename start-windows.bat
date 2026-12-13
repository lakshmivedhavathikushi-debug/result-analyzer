@echo off
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Download the LTS version from https://nodejs.org & pause & exit /b 1)
echo Starting Result Analyzer... keep this window open.
node server\server.js
pause
