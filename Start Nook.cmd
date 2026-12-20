@echo off
rem Starts Nook's local server in the background and opens it in its own app window.
rem Works on any Windows PC: uses Node.js if installed, otherwise built-in PowerShell.
cd /d "%~dp0"
set URL=http://localhost:5170

where node >nul 2>nul
if %errorlevel%==0 (
  start "Nook server" /min node server.js
) else (
  start "Nook server" /min powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0nook-server.ps1"
)
timeout /t 2 /nobreak >nul

rem Open as an app window (no tabs or address bar). Chrome first, then Edge, then the default browser.
set CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe
if not exist "%CHROME%" set CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe
if exist "%CHROME%" (
  start "" "%CHROME%" --app=%URL%
) else if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app=%URL%
) else (
  start "" %URL%
)
