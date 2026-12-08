@echo off
REM Chay HUBT GPA: mo may chu noi bo roi mo trinh duyet
cd /d "%~dp0"
start "" http://127.0.0.1:5173/
node server.mjs
pause
