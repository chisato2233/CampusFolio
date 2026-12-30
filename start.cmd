@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  where py >nul 2>&1
  if errorlevel 1 (
    python -m venv .venv
  ) else (
    py -3.12 -m venv .venv
  )
  if errorlevel 1 goto fail
)
if not exist ".venv\.campus-installed" (
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt
  if errorlevel 1 goto fail
  echo installed >.venv\.campus-installed
)
if not exist "ui\dist\index.html" (
  pushd ui
  call npm.cmd ci
  if errorlevel 1 goto fail
  call npm.cmd run build
  if errorlevel 1 goto fail
  popd
)
".venv\Scripts\python.exe" run.py
if errorlevel 1 goto fail
exit /b 0
:fail
echo Failed to start. Check Python 3.12, Node.js 24, and messages above.
pause
exit /b 1
