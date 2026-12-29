@echo off
setlocal
cd /d "%~dp0"
set "RUNTIME=node"
where node >nul 2>&1
if errorlevel 1 set "RUNTIME=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
"%RUNTIME%" scripts\fetch-rules.js
if errorlevel 1 (
  echo Could not update rules. Check the network and Node.js version.
  pause
  exit /b 1
)
start "" "index.html"
