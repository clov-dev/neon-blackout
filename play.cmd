@echo off
rem Neon Blackout demo launcher (Windows).
rem Serves demo\ on http://localhost:8201 and opens Chrome with software WebGL (SwiftShader),
rem because the engine's composite shader crashes the GPU process on D3D11/Vulkan (see the design doc in docs\).
setlocal
set PORT=8201
set ROOT=%~dp0demo
set CHROME=C:\Program Files\Google\Chrome\Application\chrome.exe
if not exist "%CHROME%" set CHROME=%LOCALAPPDATA%\Google\Chrome\Application\chrome.exe

start "neon-blackout server" /min python -m http.server %PORT% --directory "%ROOT%"
timeout /t 2 /nobreak >nul
start "" "%CHROME%" --user-data-dir="%TEMP%\neon-blackout-chrome" --use-angle=swiftshader --enable-unsafe-swiftshader --new-window "http://localhost:%PORT%/%1"
echo Playing at http://localhost:%PORT%/  (arrow keys / WASD to move, Space to jump)
echo Autopilot: play.cmd "index.html?demo=1"
endlocal
