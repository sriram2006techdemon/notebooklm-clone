@echo off
REM Launch the local NotebookLM clone on http://127.0.0.1:8200 (portable).
cd /d "%~dp0"
set "PY=.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=..\.venv\Scripts\python.exe"
if not exist "%PY%" set "PY=python"
"%PY%" -m uvicorn server:app --port 8200 --host 127.0.0.1
