@echo off
REM ============================================================
REM  NotebookLM (local) - one-time setup for THIS computer.
REM  Creates a self-contained .venv, installs dependencies,
REM  checks Ollama, and puts a shortcut on the Desktop.
REM ============================================================
setlocal
cd /d "%~dp0"
echo.
echo === NotebookLM setup ===
echo.

REM --- 1. Find Python ---------------------------------------------------------
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY ( where python >nul 2>nul && set "PY=python" )
if not defined PY (
  echo [X] Python was not found.
  echo     Install Python 3.10+ from https://www.python.org/downloads/
  echo     ^(tick "Add python.exe to PATH" during install^), then run setup.bat again.
  pause
  exit /b 1
)
echo [1/4] Using Python: %PY%

REM --- 2. Create the local virtual environment -------------------------------
if not exist ".venv\Scripts\python.exe" (
  echo [2/4] Creating virtual environment in .venv ...
  %PY% -m venv .venv
) else (
  echo [2/4] Virtual environment already exists.
)
if not exist ".venv\Scripts\python.exe" (
  echo [X] Could not create the virtual environment. Is Python working?
  pause
  exit /b 1
)

REM --- 3. Install dependencies -----------------------------------------------
echo [3/4] Installing dependencies ^(this can take a few minutes^) ...
".venv\Scripts\python.exe" -m pip install --upgrade pip >nul
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 (
  echo [X] Dependency installation failed. Check your internet connection and try again.
  pause
  exit /b 1
)

REM --- 4. Check Ollama + model -----------------------------------------------
echo [4/4] Checking Ollama ...
where ollama >nul 2>nul
if errorlevel 1 (
  echo     [!] Ollama is not installed. The app needs it to generate answers.
  echo         Install it from https://ollama.com/download
  echo         then run:   ollama pull llama3.1
) else (
  echo     Ollama found. Pulling the llama3.1 model ^(~4.7 GB, one time^) ...
  ollama pull llama3.1
)

REM --- Desktop shortcut ------------------------------------------------------
echo Creating Desktop shortcut ...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$w=New-Object -ComObject WScript.Shell; $s=$w.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'NotebookLM.lnk')); $s.TargetPath=Join-Path $env:WINDIR 'System32\wscript.exe'; $s.Arguments='\"%~dp0launcher.vbs\"'; $s.WorkingDirectory='%~dp0'; $s.IconLocation='%~dp0app.ico,0'; $s.Description='NotebookLM (local)'; $s.Save()"

echo.
echo === Setup complete! ===
echo Double-click the "NotebookLM" icon on your Desktop to start the app.
echo.
pause
