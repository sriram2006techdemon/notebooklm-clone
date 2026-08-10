#!/usr/bin/env bash
# One-time setup for macOS / Linux. Creates a local .venv and installs deps.
set -e
cd "$(dirname "$0")"

echo "=== NotebookLM setup ==="

# 1. Find Python 3
PY=""
command -v python3 >/dev/null 2>&1 && PY=python3
[ -z "$PY" ] && command -v python >/dev/null 2>&1 && PY=python
if [ -z "$PY" ]; then
  echo "[X] Python 3 not found. Install it from https://www.python.org/downloads/ and retry."
  exit 1
fi
echo "[1/4] Using $($PY --version)"

# 2. Virtual environment
if [ ! -x ".venv/bin/python" ]; then
  echo "[2/4] Creating virtual environment in .venv ..."
  "$PY" -m venv .venv
else
  echo "[2/4] Virtual environment already exists."
fi

# 3. Dependencies
echo "[3/4] Installing dependencies ..."
.venv/bin/python -m pip install --upgrade pip >/dev/null
.venv/bin/python -m pip install -r requirements.txt

# 4. Ollama
echo "[4/4] Checking Ollama ..."
if command -v ollama >/dev/null 2>&1; then
  echo "      Ollama found. Pulling llama3.1 (~4.7 GB, one time) ..."
  ollama pull llama3.1
else
  echo "      [!] Ollama not installed. Get it from https://ollama.com/download then: ollama pull llama3.1"
fi

echo
echo "=== Setup complete! Start with:  ./run.sh  ==="
