@echo off
rem Neon Blackout demo launcher (Windows).
rem Serves demo\ on http://localhost:8201 and opens it in Chrome (hardware GPU).
rem   play.cmd                     play
rem   play.cmd demo                autopilot walks the level
rem   play.cmd soft [demo]         software WebGL (SwiftShader), for a PC whose GPU path fails
setlocal
set PORT=8201
set ROOT=%~dp0demo
set CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe
if not exist "%CHROME%" set CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe

set FLAGS=
set PAGE=index.html
if /i "%1"=="soft" (
  set FLAGS=--use-angle=swiftshader --enable-unsafe-swiftshader
  shift
)
if /i "%1"=="demo" set PAGE=index.html?demo=1

start "neon-blackout server" /min python -m http.server %PORT% --directory "%ROOT%"
timeout /t 2 /nobreak >nul
start "" "%CHROME%" --user-data-dir="%TEMP%\neon-blackout-chrome" %FLAGS% --new-window "http://localhost:%PORT%/%PAGE%"
echo Playing at http://localhost:%PORT%/%PAGE%  (WASD: A D walk, S guard, Space jump, Shift dash, J punch / Arrows: Left Right walk, Down guard, Z jump, C dash, X punch)
endlocal
