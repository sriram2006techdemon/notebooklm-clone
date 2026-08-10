# NotebookLM (local clone)

A self-hosted clone of Google's **NotebookLM** — a grounded research notebook.
Upload your sources, then chat with them and get answers **grounded in your documents
with inline `[n]` citations**. A "Studio" panel generates summaries, study guides,
FAQs, briefing docs, timelines and outlines from your sources.

Everything runs **locally**: retrieval is pure-Python BM25 (no embedding model, fully
offline) and generation uses your local **Ollama** server.

![layout: Sources | Chat | Studio](#) <!-- 3-panel UI -->

## Features

- **Notebooks** — create multiple notebooks, each with its own sources, chat and notes.
- **Sources** — add via **PDF / TXT / MD / HTML / CSV / code** upload, **pasted text**,
  a **web URL** (page text or remote PDF is fetched and extracted), or a **YouTube link**
  (the video's transcript/captions are fetched and indexed — then chat with the video).
- **Grounded chat** — answers use *only* your selected sources and cite them with
  clickable `[1]`, `[2]` markers; click a citation to see the exact source passage.
- **Explain anything** — select any text in an answer or a source and a floating
  **💡 Explain / 🔬 Deep dive** menu pops up to break it down in plain language
  (grounded in your sources). Or hit **💡 Explain this source** while viewing a source.
- **Source selection** — toggle which sources a question or generator should use.
- **Studio generators** — one click to produce a Summary, Study guide, FAQ, Briefing
  doc, Timeline, Outline, **Simple explanation** (teaches it like you're 12, with
  analogies), or **Key concepts** (jargon broken down term by term), saved as a **Note**.
- **Save answers** — pin any chat answer to your notes.
- **Suggested questions** — starter questions auto-generated from your material.
- **Persistent** — notebooks, sources, chats and notes are saved to `data/` as JSON +
  extracted text, so they survive restarts.

## Run as an app (recommended)

Double-click the **NotebookLM** icon on the Desktop (or find it in the Start Menu).
`launcher.vbs` starts the server silently if it isn't already running, waits for it,
then opens the app in its own window (Chrome/Edge `--app` mode — no tabs, no address
bar). Closing the window leaves the server running quietly in the background, so the
next launch is instant; it uses almost no resources when idle.

## Run manually

The app reuses the existing project virtualenv at `..\.venv`.

```bat
run.bat
```

or

```bat
C:\Users\srira\manus\.venv\Scripts\python.exe -m uvicorn server:app --port 8200
```

Then open **http://127.0.0.1:8200**.

> Make sure **Ollama** is running (`ollama serve`) with a chat model pulled.
> Defaults: `OLLAMA_BASE_URL=http://localhost:11434/v1`, `OLLAMA_MODEL=llama3.1:latest`.
> Override via environment variables if needed.

## How retrieval works

1. Each source's text is split into ~1.1k-char overlapping chunks.
2. On every question, **Okapi BM25** ranks chunks from the selected sources.
3. The top-K chunks are passed to the LLM as numbered context, and the system prompt
   forces answers to stay grounded and cite `[n]`.

No embeddings, no vector DB, no internet (except when you add a URL source) — it just
works against whatever models you already have in Ollama.

## Project layout

```
notebooklm-clone/
├─ server.py            FastAPI backend (notebooks, sources, BM25 RAG, studio, Ollama)
├─ run.bat              Launch helper
├─ static/
│  ├─ index.html        3-panel UI shell
│  ├─ styles.css        NotebookLM-style theme
│  └─ app.js            Frontend logic (sources, chat, citations, studio)
└─ data/                Created at runtime (notebooks.json + extracted source text)
```

## Tech

Python 3.10 · FastAPI · Uvicorn · pypdf · BeautifulSoup · pure-Python BM25 ·
local Ollama (OpenAI-compatible API) · vanilla HTML/CSS/JS (no build step).
