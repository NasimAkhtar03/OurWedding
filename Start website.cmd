@echo off
cd /d "%~dp0"
set "PATH=%ProgramFiles%\nodejs;%PATH%"
if not exist node_modules call npm.cmd ci
echo Keep this window open while you use the site. Close it to stop.
node server/index.js
pause
