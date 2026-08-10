"""NotebookLM-style local app.

A grounded research notebook: upload sources (PDF / text / markdown / pasted text /
web URLs), then chat with them. Answers are grounded in your sources with inline
[n] citations. A "Studio" panel generates summaries, study guides, FAQs, briefing
docs and timelines from the sources.

Retrieval is pure-Python BM25 (no embedding model needed, fully offline).
Generation uses your local Ollama via its OpenAI-compatible API.

Run:
    C:/Users/srira/manus/.venv/Scripts/python.exe -m uvicorn server:app --port 8200
    (or just: python server.py)
then open http://127.0.0.1:8200
"""
from __future__ import annotations

import json
import math
import os
import re
import time
import uuid
from collections import Counter
from pathlib import Path
from typing import Any, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# --------------------------------------------------------------------------- #
# Config
# --------------------------------------------------------------------------- #
BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
SOURCES_DIR = DATA_DIR / "sources"
STATIC_DIR = BASE_DIR / "static"
DB_PATH = DATA_DIR / "notebooks.json"
AUDIO_DIR = DATA_DIR / "audio"
for d in (DATA_DIR, SOURCES_DIR, STATIC_DIR, AUDIO_DIR):
    d.mkdir(parents=True, exist_ok=True)

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434/v1")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1:latest")

CHUNK_SIZE = 1100          # target chars per chunk
CHUNK_OVERLAP = 180        # char overlap between chunks
TOP_K = 8                  # chunks fed to the model per question


# --------------------------------------------------------------------------- #
# LLM provider (local Ollama by default; switch to a fast cloud one via .env)
# --------------------------------------------------------------------------- #
def _load_dotenv() -> None:
    """Minimal .env loader (no extra dependency). Lines like KEY=value."""
    envp = BASE_DIR / ".env"
    if not envp.exists():
        return
    for line in envp.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

# Preset providers: name -> (base_url, api_key, default_model). All speak the
# OpenAI-compatible API, so the same code works for every one of them.
_LLM_PRESETS = {
    "ollama": ("http://localhost:11434/v1", "ollama", "llama3.1:latest"),
    "groq":   ("https://api.groq.com/openai/v1", os.getenv("GROQ_API_KEY", ""), "llama-3.3-70b-versatile"),
    "openai": ("https://api.openai.com/v1", os.getenv("OPENAI_API_KEY", ""), "gpt-4o-mini"),
    "github": ("https://models.inference.ai.azure.com",
               os.getenv("GITHUB_API_KEY", "") or os.getenv("GITHUB_TOKEN", ""), "gpt-4o-mini"),
}

LLM_PROVIDER = os.getenv("LLM_PROVIDER", "ollama").lower()
_p_base, _p_key, _p_model = _LLM_PRESETS.get(LLM_PROVIDER, _LLM_PRESETS["ollama"])
# Explicit overrides win over presets, so any OpenAI-compatible endpoint works too.
LLM_BASE_URL = os.getenv("LLM_BASE_URL", _p_base)
LLM_API_KEY = os.getenv("LLM_API_KEY", _p_key) or "none"
LLM_MODEL = os.getenv("LLM_MODEL", _p_model)
# Keep the local-Ollama variables consistent when that provider is selected.
if LLM_PROVIDER == "ollama":
    LLM_BASE_URL = os.getenv("LLM_BASE_URL", OLLAMA_BASE_URL)
    LLM_MODEL = os.getenv("LLM_MODEL", OLLAMA_MODEL)

# --------------------------------------------------------------------------- #
# Tiny JSON "database"
# --------------------------------------------------------------------------- #
def _load_db() -> dict:
    if DB_PATH.exists():
        try:
            return json.loads(DB_PATH.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {"notebooks": {}}


def _save_db(db: dict) -> None:
    DB_PATH.write_text(json.dumps(db, indent=2, ensure_ascii=False), encoding="utf-8")


DB: dict = _load_db()

# In-memory chunk index: chunks_by_nb[nb_id] = [ {source_id, idx, text, tf} ]
CHUNKS_BY_NB: dict[str, list[dict]] = {}

# --------------------------------------------------------------------------- #
# Tokenizing + BM25 retrieval
# --------------------------------------------------------------------------- #
_WORD_RE = re.compile(r"[a-z0-9]+")
_STOP = set(
    "the a an and or of to in is are was were be been being on for with as at by "
    "this that these those it its from into about over under it's i you he she we "
    "they them his her their our your my me do does did have has had not no but if "
    "then than so such can could would should will shall may might must one two".split()
)


def tokenize(text: str) -> list[str]:
    return [t for t in _WORD_RE.findall(text.lower()) if t not in _STOP and len(t) > 1]


def chunk_text(text: str) -> list[str]:
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not text:
        return []
    chunks: list[str] = []
    start = 0
    n = len(text)
    while start < n:
        end = min(start + CHUNK_SIZE, n)
        # try to break on a paragraph / sentence boundary
        if end < n:
            window = text[start:end]
            for sep in ("\n\n", "\n", ". ", " "):
                pos = window.rfind(sep)
                if pos > CHUNK_SIZE * 0.5:
                    end = start + pos + len(sep)
                    break
        chunk = text[start:end].strip()
        if chunk:
            chunks.append(chunk)
        if end <= start:
            break
        start = max(end - CHUNK_OVERLAP, end) if end >= n else end - CHUNK_OVERLAP
    return chunks


def build_nb_index(nb_id: str) -> None:
    """(Re)build the in-memory chunk index for a notebook from its source files."""
    nb = DB["notebooks"].get(nb_id)
    if not nb:
        CHUNKS_BY_NB.pop(nb_id, None)
        return
    chunks: list[dict] = []
    for src in nb["sources"]:
        text = _read_source_text(nb_id, src["id"])
        for i, ch in enumerate(chunk_text(text)):
            chunks.append(
                {
                    "source_id": src["id"],
                    "idx": i,
                    "text": ch,
                    "tf": Counter(tokenize(ch)),
                }
            )
    CHUNKS_BY_NB[nb_id] = chunks


def bm25_search(
    nb_id: str, query: str, allowed_source_ids: Optional[set[str]], k: int = TOP_K
) -> list[dict]:
    chunks = CHUNKS_BY_NB.get(nb_id) or []
    if allowed_source_ids is not None:
        chunks = [c for c in chunks if c["source_id"] in allowed_source_ids]
    if not chunks:
        return []
    q_terms = tokenize(query)
    if not q_terms:
        return []

    N = len(chunks)
    avgdl = sum(sum(c["tf"].values()) for c in chunks) / max(N, 1)
    # document frequency
    df: Counter = Counter()
    for c in chunks:
        for term in c["tf"]:
            df[term] += 1

    k1, b = 1.5, 0.75
    scored: list[tuple[float, dict]] = []
    for c in chunks:
        dl = sum(c["tf"].values()) or 1
        score = 0.0
        for term in q_terms:
            f = c["tf"].get(term, 0)
            if not f:
                continue
            idf = math.log(1 + (N - df[term] + 0.5) / (df[term] + 0.5))
            score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * dl / avgdl))
        if score > 0:
            scored.append((score, c))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [c for _, c in scored[:k]]


# --------------------------------------------------------------------------- #
# Source text storage + extraction
# --------------------------------------------------------------------------- #
def _source_path(nb_id: str, source_id: str) -> Path:
    d = SOURCES_DIR / nb_id
    d.mkdir(parents=True, exist_ok=True)
    return d / f"{source_id}.txt"


def _write_source_text(nb_id: str, source_id: str, text: str) -> None:
    _source_path(nb_id, source_id).write_text(text, encoding="utf-8")


def _read_source_text(nb_id: str, source_id: str) -> str:
    p = _source_path(nb_id, source_id)
    return p.read_text(encoding="utf-8") if p.exists() else ""


def extract_pdf(raw: bytes) -> str:
    from io import BytesIO

    from pypdf import PdfReader

    reader = PdfReader(BytesIO(raw))
    parts = []
    for page in reader.pages:
        try:
            parts.append(page.extract_text() or "")
        except Exception:
            continue
    return "\n\n".join(parts)


def extract_html(html: str) -> str:
    from bs4 import BeautifulSoup

    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "nav", "footer", "header", "noscript"]):
        tag.decompose()
    text = soup.get_text("\n")
    return re.sub(r"\n{3,}", "\n\n", text).strip()


_YT_HOSTS = {"youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}
_YT_PATH_RE = re.compile(r"^/(?:embed|shorts|live|v)/([A-Za-z0-9_-]{11})")
_YT_ID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")


def youtube_id(url: str) -> Optional[str]:
    """Extract the 11-char video id, anchored on the real host (no substring matching)."""
    from urllib.parse import parse_qs, urlparse

    if not url:
        return None
    try:
        u = urlparse(url if re.match(r"^[a-zA-Z][\w+.-]*://", url) else "https://" + url)
    except Exception:
        return None
    host = (u.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    if host not in _YT_HOSTS:
        return None
    if host == "youtu.be":
        cand = (u.path or "").lstrip("/").split("/")[0]
        return cand if _YT_ID_RE.match(cand) else None
    if (u.path or "") == "/watch":
        v = parse_qs(u.query or "").get("v", [""])[0]
        return v if _YT_ID_RE.match(v) else None
    m = _YT_PATH_RE.match(u.path or "")
    return m.group(1) if m else None


def is_youtube(url: str) -> bool:
    return youtube_id(url) is not None


def youtube_title(video_id: str) -> str:
    try:
        r = httpx.get(
            "https://www.youtube.com/oembed",
            params={"url": f"https://www.youtube.com/watch?v={video_id}", "format": "json"},
            timeout=12,
        )
        if r.status_code == 200:
            data = r.json()
            title = data.get("title") or ""
            author = data.get("author_name") or ""
            return (f"{title} — {author}" if author else title).strip() or f"YouTube {video_id}"
    except Exception:
        pass
    return f"YouTube video {video_id}"


def fetch_youtube(url: str) -> tuple[str, str]:
    """Return (title, transcript_text) for a YouTube video, or raise with a clear message."""
    from youtube_transcript_api import YouTubeTranscriptApi

    vid = youtube_id(url)
    if not vid:
        raise ValueError("That doesn't look like a valid YouTube link")

    api = YouTubeTranscriptApi()
    # Step 1: list the caption tracks the video actually has.
    try:
        tracks = api.list(vid)
    except Exception as e:
        name = type(e).__name__
        if "Disabled" in name:
            raise ValueError("This video has captions turned off") from e
        if "Unavailable" in name:
            raise ValueError("This video is unavailable or private") from e
        if "Blocked" in name:  # IpBlocked / RequestBlocked
            raise ValueError("YouTube is temporarily blocking transcript requests — try again shortly") from e
        raise ValueError(f"Could not get the transcript: {e}") from e

    # Step 2: prefer English; otherwise fall back to the first available track (any language).
    try:
        transcript = tracks.find_transcript(["en", "en-US", "en-GB"])
    except Exception:
        transcript = next(iter(tracks), None)
    if transcript is None:
        raise ValueError("This video has no captions/transcript available")

    # Step 3: download the chosen track.
    try:
        fetched = transcript.fetch()
    except Exception as e:
        raise ValueError(f"Could not download the transcript: {e}") from e

    raw = fetched.to_raw_data() if hasattr(fetched, "to_raw_data") else list(fetched)
    text = " ".join((seg.get("text") if isinstance(seg, dict) else seg.text).strip() for seg in raw)
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        raise ValueError("The transcript came back empty")
    return youtube_title(vid), text


def fetch_url(url: str) -> tuple[str, str]:
    """Returns (title, text). YouTube links use the video transcript."""
    if is_youtube(url):
        return fetch_youtube(url)
    with httpx.Client(timeout=20, follow_redirects=True, headers={"User-Agent": "NotebookLM-clone/1.0"}) as cli:
        r = cli.get(url)
        r.raise_for_status()
        ctype = r.headers.get("content-type", "")
        if "pdf" in ctype or url.lower().endswith(".pdf"):
            return url, extract_pdf(r.content)
        text = extract_html(r.text)
        title = url
        from bs4 import BeautifulSoup

        t = BeautifulSoup(r.text, "html.parser").title
        if t and t.string:
            title = t.string.strip()
        return title, text


# --------------------------------------------------------------------------- #
# LLM (local Ollama, OpenAI-compatible)
# --------------------------------------------------------------------------- #
def llm_chat(messages: list[dict], temperature: float = 0.3, max_tokens: int = 1500) -> str:
    from openai import OpenAI

    client = OpenAI(api_key=LLM_API_KEY, base_url=LLM_BASE_URL)
    resp = client.chat.completions.create(
        model=LLM_MODEL,
        messages=messages,
        temperature=temperature,
        max_tokens=max_tokens,
    )
    return resp.choices[0].message.content or ""


def _context_block(chunks: list[dict], nb: dict) -> tuple[str, list[dict]]:
    """Build a numbered context string + citation metadata list."""
    src_title = {s["id"]: s["title"] for s in nb["sources"]}
    lines = []
    citations = []
    for i, c in enumerate(chunks, 1):
        title = src_title.get(c["source_id"], "source")
        lines.append(f"[{i}] (from \"{title}\")\n{c['text']}")
        citations.append(
            {
                "n": i,
                "source_id": c["source_id"],
                "source_title": title,
                "chunk_idx": c["idx"],
                "snippet": c["text"][:600],
            }
        )
    return "\n\n".join(lines), citations


# --------------------------------------------------------------------------- #
# FastAPI app
# --------------------------------------------------------------------------- #
app = FastAPI(title="NotebookLM Clone")


@app.on_event("startup")
def _startup() -> None:
    for nb_id in DB["notebooks"]:
        build_nb_index(nb_id)
    where = "local Ollama" if LLM_PROVIDER == "ollama" else f"cloud ({LLM_PROVIDER})"
    print(f"[NotebookLM] LLM provider: {where}  model: {LLM_MODEL}")
    if LLM_PROVIDER != "ollama" and (not LLM_API_KEY or LLM_API_KEY == "none"):
        print(f"[NotebookLM] WARNING: provider '{LLM_PROVIDER}' selected but no API key set in .env")


@app.get("/api/config")
def get_config():
    """Lets the UI show which engine is active (and whether it's the fast cloud one)."""
    return {
        "provider": LLM_PROVIDER,
        "model": LLM_MODEL,
        "is_cloud": LLM_PROVIDER != "ollama",
    }


def _nb_or_404(nb_id: str) -> dict:
    nb = DB["notebooks"].get(nb_id)
    if not nb:
        raise HTTPException(404, "Notebook not found")
    return nb


def _public_nb(nb: dict) -> dict:
    return nb


# ----- Notebooks ----------------------------------------------------------- #
class NotebookIn(BaseModel):
    title: str = "Untitled notebook"
    emoji: str = "📓"


@app.get("/api/notebooks")
def list_notebooks():
    out = []
    for nb in DB["notebooks"].values():
        out.append(
            {
                "id": nb["id"],
                "title": nb["title"],
                "emoji": nb.get("emoji", "📓"),
                "updated": nb["updated"],
                "n_sources": len(nb["sources"]),
            }
        )
    out.sort(key=lambda x: x["updated"], reverse=True)
    return out


@app.post("/api/notebooks")
def create_notebook(body: NotebookIn):
    nb_id = uuid.uuid4().hex[:12]
    nb = {
        "id": nb_id,
        "title": body.title or "Untitled notebook",
        "emoji": body.emoji or "📓",
        "created": time.time(),
        "updated": time.time(),
        "sources": [],
        "messages": [],
        "notes": [],
    }
    DB["notebooks"][nb_id] = nb
    _save_db(DB)
    CHUNKS_BY_NB[nb_id] = []
    return nb


@app.get("/api/notebooks/{nb_id}")
def get_notebook(nb_id: str):
    return _public_nb(_nb_or_404(nb_id))


class NotebookPatch(BaseModel):
    title: Optional[str] = None
    emoji: Optional[str] = None


@app.patch("/api/notebooks/{nb_id}")
def update_notebook(nb_id: str, body: NotebookPatch):
    nb = _nb_or_404(nb_id)
    if body.title is not None:
        nb["title"] = body.title
    if body.emoji is not None:
        nb["emoji"] = body.emoji
    nb["updated"] = time.time()
    _save_db(DB)
    return nb


@app.delete("/api/notebooks/{nb_id}")
def delete_notebook(nb_id: str):
    _nb_or_404(nb_id)
    DB["notebooks"].pop(nb_id, None)
    CHUNKS_BY_NB.pop(nb_id, None)
    _save_db(DB)
    # best-effort cleanup of source files and audio
    import shutil

    d = SOURCES_DIR / nb_id
    if d.exists():
        for f in d.glob("*.txt"):
            try:
                f.unlink()
            except Exception:
                pass
    try:
        shutil.rmtree(AUDIO_DIR / nb_id, ignore_errors=True)
    except Exception:
        pass
    return {"ok": True}


# ----- Sources ------------------------------------------------------------- #
def _add_source(nb: dict, title: str, stype: str, text: str) -> dict:
    sid = uuid.uuid4().hex[:12]
    text = (text or "").strip()
    _write_source_text(nb["id"], sid, text)
    chunks = chunk_text(text)
    src = {
        "id": sid,
        "title": title[:200] or "Untitled source",
        "type": stype,
        "added": time.time(),
        "char_count": len(text),
        "n_chunks": len(chunks),
    }
    nb["sources"].append(src)
    nb["updated"] = time.time()
    _save_db(DB)
    build_nb_index(nb["id"])
    return src


@app.post("/api/notebooks/{nb_id}/sources/upload")
async def upload_sources(nb_id: str, files: list[UploadFile] = File(...)):
    nb = _nb_or_404(nb_id)
    added = []
    for f in files:
        raw = await f.read()
        name = f.filename or "upload"
        lower = name.lower()
        try:
            if lower.endswith(".pdf"):
                text = extract_pdf(raw)
            elif lower.endswith((".html", ".htm")):
                text = extract_html(raw.decode("utf-8", "ignore"))
            else:  # txt, md, csv, code, anything texty
                text = raw.decode("utf-8", "ignore")
        except Exception as e:
            raise HTTPException(400, f"Could not read {name}: {e}")
        if not text.strip():
            raise HTTPException(400, f"No extractable text in {name}")
        added.append(_add_source(nb, name, "file", text))
    return {"sources": added}


class TextSourceIn(BaseModel):
    title: str = "Pasted text"
    text: str


@app.post("/api/notebooks/{nb_id}/sources/text")
def add_text_source(nb_id: str, body: TextSourceIn):
    nb = _nb_or_404(nb_id)
    if not body.text.strip():
        raise HTTPException(400, "Empty text")
    return _add_source(nb, body.title, "text", body.text)


class UrlSourceIn(BaseModel):
    url: str


@app.post("/api/notebooks/{nb_id}/sources/url")
def add_url_source(nb_id: str, body: UrlSourceIn):
    nb = _nb_or_404(nb_id)
    yt = is_youtube(body.url)
    try:
        title, text = fetch_url(body.url)
    except Exception as e:
        raise HTTPException(400, str(e) if yt else f"Could not fetch URL: {e}")
    if not text.strip():
        raise HTTPException(400, "No extractable text at that URL")
    return _add_source(nb, title, "youtube" if yt else "url", text)


@app.post("/api/notebooks/{nb_id}/sources/youtube")
def add_youtube_source(nb_id: str, body: UrlSourceIn):
    nb = _nb_or_404(nb_id)
    if not is_youtube(body.url):
        raise HTTPException(400, "Please paste a valid YouTube link")
    try:
        title, text = fetch_youtube(body.url)
    except Exception as e:
        raise HTTPException(400, str(e))
    return _add_source(nb, title, "youtube", text)


@app.get("/api/notebooks/{nb_id}/sources/{source_id}/text")
def get_source_text(nb_id: str, source_id: str):
    _nb_or_404(nb_id)
    return {"text": _read_source_text(nb_id, source_id)}


# Fonts for PDF export: a Latin font + a Tamil fallback so mixed text renders.
_PDF_MAIN_FONT = next(
    (p for p in ["C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
     if Path(p).exists()), None)
_PDF_FALLBACK_FONTS = [p for p in ["C:/Windows/Fonts/latha.ttf"] if Path(p).exists()]


def _pdf_sanitize(text: str) -> str:
    # drop control chars (keep \n and \t) and split very long unbreakable tokens
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text)
    return re.sub(r"(\S{80})(?=\S)", r"\1​", text)


def build_source_pdf(title: str, stype: str, text: str) -> bytes:
    from fpdf import FPDF
    from fpdf.enums import XPos, YPos

    nl = {"new_x": XPos.LMARGIN, "new_y": YPos.NEXT}
    pdf = FPDF(format="A4")
    pdf.set_auto_page_break(True, margin=15)
    pdf.add_page()
    if _PDF_MAIN_FONT:
        pdf.add_font("Body", "", _PDF_MAIN_FONT)
        bold = _PDF_MAIN_FONT.replace("arial.ttf", "arialbd.ttf")
        pdf.add_font("Body", "B", bold if Path(bold).exists() else _PDF_MAIN_FONT)
        fam = "Body"
        for i, fb in enumerate(_PDF_FALLBACK_FONTS):
            pdf.add_font(f"FB{i}", "", fb)
        if _PDF_FALLBACK_FONTS:
            pdf.set_fallback_fonts([f"FB{i}" for i in range(len(_PDF_FALLBACK_FONTS))])
    else:
        fam = "helvetica"  # built-in (Latin only) — still produces a valid PDF
    pdf.set_font(fam, "B", 16)
    pdf.multi_cell(0, 9, _pdf_sanitize(title), **nl)
    pdf.set_font(fam, "", 9)
    pdf.set_text_color(120, 120, 120)
    pdf.multi_cell(0, 6, f"Source type: {stype}   -   Exported from NotebookLM (local)", **nl)
    pdf.ln(3)
    pdf.set_text_color(25, 25, 25)
    pdf.set_font(fam, "", 11)
    pdf.multi_cell(0, 6, _pdf_sanitize(text), **nl)
    return bytes(pdf.output())


def _split_for_translation(text: str, size: int = 1800) -> list[str]:
    """Non-overlapping chunks on sentence/paragraph boundaries (for translation)."""
    text = text.strip()
    out: list[str] = []
    i = 0
    while i < len(text):
        end = min(i + size, len(text))
        if end < len(text):
            window = text[i:end]
            for sep in ("\n\n", "\n", ". ", " "):
                p = window.rfind(sep)
                if p > size * 0.5:
                    end = i + p + len(sep)
                    break
        piece = text[i:end].strip()
        if piece:
            out.append(piece)
        i = end
    return out


# Local translation is slow, so cap how much we translate per request.
TRANSLATE_CHAR_BUDGET = 16000


def translate_to_tamil(text: str) -> tuple[str, bool]:
    """Translate text to Tamil with the local model. Returns (tamil_text, truncated)."""
    pieces = _split_for_translation(text)
    out: list[str] = []
    used = 0
    truncated = False
    for p in pieces:
        if used + len(p) > TRANSLATE_CHAR_BUDGET and out:
            truncated = True
            break
        try:
            r = llm_chat(
                [
                    {"role": "system", "content":
                        "You are a professional translator. Translate the user's text into "
                        "natural, fluent Tamil. Output ONLY the Tamil translation — no English, "
                        "no notes, no preamble, no explanations."},
                    {"role": "user", "content": p},
                ],
                temperature=0.2, max_tokens=2000,
            )
        except Exception as e:
            raise HTTPException(502, f"Translation failed (is the AI engine running?): {e}")
        out.append(r.strip())
        used += len(p)
    return "\n\n".join(out), truncated


# ----- YouTube slides -> PDF ----------------------------------------------- #
class SlidesIn(BaseModel):
    url: str


SLIDES_MAX_DURATION = 5400   # refuse videos longer than 90 minutes
SLIDES_SAMPLE_SEC = 2        # look at one frame every N seconds
SLIDES_DIFF_THRESHOLD = 12   # how different a frame must be to count as a new slide
SLIDES_MAX_FRAMES = 120      # cap slides per PDF


def build_slides_pdf(url: str) -> tuple[str, bytes, int]:
    """Download a YouTube video, detect slide changes, return (title, pdf_bytes, n_slides)."""
    import os
    import shutil
    import tempfile

    import cv2
    import numpy as np
    import yt_dlp

    if not youtube_id(url):
        raise ValueError("That doesn't look like a valid YouTube link")

    tmp = tempfile.mkdtemp(prefix="nlm_slides_")
    try:
        opts = {
            "format": "best[height<=480][ext=mp4]/best[height<=480]/best",
            "outtmpl": os.path.join(tmp, "v.%(ext)s"),
            "quiet": True, "noplaylist": True, "no_warnings": True,
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            dur = info.get("duration") or 0
            if dur and dur > SLIDES_MAX_DURATION:
                raise ValueError(
                    f"Video is {dur // 60} min long; the slide limit is {SLIDES_MAX_DURATION // 60} min."
                )
            info = ydl.extract_info(url, download=True)
            path = ydl.prepare_filename(info)
            title = info.get("title", "slides")

        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        total = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
        duration = total / fps if fps else 0
        kept: list[str] = []
        prev = None
        t = 0.0
        while t < duration and len(kept) < SLIDES_MAX_FRAMES:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
            ok, frame = cap.read()
            if not ok:
                break
            small = cv2.resize(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), (160, 90))
            if prev is None or float(np.mean(np.abs(small.astype("int16") - prev.astype("int16")))) > SLIDES_DIFF_THRESHOLD:
                fp = os.path.join(tmp, f"f{len(kept):04d}.jpg")
                cv2.imwrite(fp, frame)
                kept.append(fp)
                prev = small
            t += SLIDES_SAMPLE_SEC
        cap.release()
        if not kept:
            raise ValueError("No frames could be extracted from this video")

        from fpdf import FPDF

        pdf = FPDF(orientation="L", format="A4")
        pdf.set_auto_page_break(False)
        for fp in kept:
            pdf.add_page()
            pdf.image(fp, x=6, y=6, w=pdf.w - 12)
        return title, bytes(pdf.output()), len(kept)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


@app.post("/api/youtube-slides")
def youtube_slides(body: SlidesIn):
    try:
        title, data, n = build_slides_pdf(body.url)
    except ValueError as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, f"Could not extract slides (download may be blocked): {e}")
    safe = (re.sub(r"[^\w\-. ]", "_", title)[:55].strip() or "slides")
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{safe} (slides).pdf"',
            "X-Slide-Count": str(n),
        },
    )


@app.get("/api/notebooks/{nb_id}/sources/{source_id}/pdf")
def source_pdf(nb_id: str, source_id: str, lang: str = ""):
    nb = _nb_or_404(nb_id)
    src = next((s for s in nb["sources"] if s["id"] == source_id), None)
    if not src:
        raise HTTPException(404, "Source not found")
    text = _read_source_text(nb_id, source_id)
    if not text.strip():
        raise HTTPException(400, "This source has no text to export")

    title = src["title"]
    stype = src.get("type", "source")
    suffix = ""
    if lang == "ta":
        text, truncated = translate_to_tamil(text)
        if not text.strip():
            raise HTTPException(502, "Translation produced no text — try again")
        if truncated:
            text += "\n\n[குறிப்பு: மூலம் நீளமானது — முதல் பகுதி மட்டும் மொழிபெயர்க்கப்பட்டது.]"
        title = f"{src['title']} (Tamil translation)"
        stype = "tamil translation"
        suffix = "-tamil"

    try:
        data = build_source_pdf(title, stype, text)
    except Exception as e:
        raise HTTPException(500, f"Could not build PDF: {e}")
    safe = (re.sub(r"[^\w\-. ]", "_", src["title"])[:55].strip() or "source") + suffix
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe}.pdf"'},
    )


@app.delete("/api/notebooks/{nb_id}/sources/{source_id}")
def delete_source(nb_id: str, source_id: str):
    nb = _nb_or_404(nb_id)
    nb["sources"] = [s for s in nb["sources"] if s["id"] != source_id]
    nb["updated"] = time.time()
    _save_db(DB)
    p = _source_path(nb_id, source_id)
    if p.exists():
        try:
            p.unlink()
        except Exception:
            pass
    build_nb_index(nb_id)
    return {"ok": True}


# ----- Chat ---------------------------------------------------------------- #
class ChatIn(BaseModel):
    question: str
    source_ids: Optional[list[str]] = None  # None/empty => all sources
    save: bool = True


CHAT_SYSTEM = (
    "You are a meticulous research assistant. Answer the user's question using ONLY the "
    "numbered source excerpts provided. Cite every claim with inline markers like [1], [2] "
    "that refer to the excerpt numbers. If the sources do not contain the answer, say so "
    "plainly and do not invent facts. Be concise, well-structured, and use markdown."
)


@app.post("/api/notebooks/{nb_id}/chat")
def chat(nb_id: str, body: ChatIn):
    nb = _nb_or_404(nb_id)
    if not nb["sources"]:
        raise HTTPException(400, "Add at least one source first")
    q = body.question.strip()
    if not q:
        raise HTTPException(400, "Empty question")

    allowed = set(body.source_ids) if body.source_ids else None
    chunks = bm25_search(nb_id, q, allowed, k=TOP_K)
    if not chunks:
        # fall back to first chunks of allowed sources so the model still has context
        pool = CHUNKS_BY_NB.get(nb_id, [])
        if allowed is not None:
            pool = [c for c in pool if c["source_id"] in allowed]
        chunks = pool[:TOP_K]

    context, citations = _context_block(chunks, nb)
    user_msg = (
        f"Sources:\n\n{context}\n\n---\n\nQuestion: {q}\n\n"
        "Answer using only the sources above, with [n] citations."
    )
    try:
        answer = llm_chat(
            [{"role": "system", "content": CHAT_SYSTEM}, {"role": "user", "content": user_msg}]
        )
    except Exception as e:
        raise HTTPException(502, f"LLM error (is Ollama running?): {e}")

    # keep only citations actually referenced in the answer
    used_ns = {int(n) for n in re.findall(r"\[(\d+)\]", answer)}
    used_cites = [c for c in citations if c["n"] in used_ns] or citations

    if body.save:
        nb["messages"].append({"role": "user", "content": q, "ts": time.time()})
        nb["messages"].append(
            {"role": "assistant", "content": answer, "citations": used_cites, "ts": time.time()}
        )
        nb["updated"] = time.time()
        _save_db(DB)

    return {"answer": answer, "citations": used_cites}


# ----- Explain (selected text / passages) ---------------------------------- #
class ExplainIn(BaseModel):
    text: str
    mode: str = "simple"  # simple | deep
    source_ids: Optional[list[str]] = None
    save: bool = True


EXPLAIN_SYSTEM = (
    "You are a patient, clear teacher. Explain the passage the user gives you, using the "
    "numbered source excerpts for grounding and context. Define jargon in plain words, use "
    "a short analogy when it helps, and cite excerpts with [n] markers. Do not invent facts."
)


@app.post("/api/notebooks/{nb_id}/explain")
def explain(nb_id: str, body: ExplainIn):
    nb = _nb_or_404(nb_id)
    if not nb["sources"]:
        raise HTTPException(400, "Add at least one source first")
    text = body.text.strip()[:1500]
    if not text:
        raise HTTPException(400, "Nothing to explain")

    allowed = set(body.source_ids) if body.source_ids else None
    chunks = bm25_search(nb_id, text, allowed, k=6)
    if not chunks:
        pool = CHUNKS_BY_NB.get(nb_id, [])
        if allowed is not None:
            pool = [c for c in pool if c["source_id"] in allowed]
        chunks = pool[:6]
    context, citations = _context_block(chunks, nb)

    if body.mode == "deep":
        instr = (
            "Give a detailed deep-dive explanation: what it means, how it works step by step, "
            "why it matters, and how it connects to the rest of the sources. Use short headers."
        )
    else:
        instr = (
            "Explain it in plain, simple language a beginner would understand, in under 200 "
            "words. Define any jargon and use an everyday analogy if it helps."
        )

    user_msg = (
        f"Sources:\n\n{context}\n\n---\n\nPassage to explain:\n\"\"\"{text}\"\"\"\n\n{instr} "
        "Use [n] citations where you rely on the sources."
    )
    try:
        answer = llm_chat(
            [{"role": "system", "content": EXPLAIN_SYSTEM}, {"role": "user", "content": user_msg}],
            max_tokens=1800,
        )
    except Exception as e:
        raise HTTPException(502, f"LLM error (is Ollama running?): {e}")

    used_ns = {int(n) for n in re.findall(r"\[(\d+)\]", answer)}
    used_cites = [c for c in citations if c["n"] in used_ns] or citations

    snippet = text[:160] + ("…" if len(text) > 160 else "")
    label = ("🔬 Deep dive: " if body.mode == "deep" else "💡 Explain: ") + f'"{snippet}"'

    if body.save:
        nb["messages"].append({"role": "user", "content": label, "ts": time.time()})
        nb["messages"].append(
            {"role": "assistant", "content": answer, "citations": used_cites, "ts": time.time()}
        )
        nb["updated"] = time.time()
        _save_db(DB)

    return {"answer": answer, "citations": used_cites, "label": label}


@app.delete("/api/notebooks/{nb_id}/messages")
def clear_messages(nb_id: str):
    nb = _nb_or_404(nb_id)
    nb["messages"] = []
    _save_db(DB)
    return {"ok": True}


# ----- Studio (generated artifacts) --------------------------------------- #
STUDIO_PROMPTS = {
    "summary": (
        "Write a clear, structured summary of the sources. Start with a one-sentence "
        "overview, then the key points as a bulleted list, then a short 'Why it matters' "
        "note. Use [n] citations."
    ),
    "study_guide": (
        "Create a study guide from the sources. Include: (1) 8-12 short-answer review "
        "questions, (2) a glossary of key terms with definitions, (3) 3 essay-style "
        "discussion questions. Use [n] citations where relevant."
    ),
    "faq": (
        "Generate a FAQ of the 8-10 most important questions a reader would ask, each with "
        "a concise answer grounded in the sources. Use [n] citations."
    ),
    "briefing": (
        "Write a one-page briefing document: Purpose, Key Findings (bulleted), Important "
        "Details, and Open Questions. Professional tone. Use [n] citations."
    ),
    "timeline": (
        "Extract a chronological timeline of events, dates, or milestones mentioned in the "
        "sources, formatted as a markdown list 'Date/Period — event'. If no dates exist, list "
        "the logical sequence of steps instead. Use [n] citations."
    ),
    "toc": (
        "Produce a detailed table of contents / outline of the material in the sources, with "
        "nested bullet points covering each major theme and sub-theme."
    ),
    "explainer": (
        "Explain the material in the sources in plain, simple language, as if teaching a "
        "smart 12-year-old. Break it into short sections with headers. Use everyday analogies "
        "for hard ideas, define any jargon the first time it appears, and finish with a "
        "3-bullet 'In a nutshell' recap. Use [n] citations."
    ),
    "key_concepts": (
        "Identify the 6-10 most important concepts or terms in the sources. For each one "
        "write: **Term** — a one-line plain-language definition, then 1-2 sentences explaining "
        "it with an everyday analogy or example. Use [n] citations."
    ),
}

STUDIO_TITLES = {
    "summary": "Summary",
    "study_guide": "Study guide",
    "faq": "FAQ",
    "briefing": "Briefing doc",
    "timeline": "Timeline",
    "toc": "Table of contents",
    "explainer": "Simple explanation",
    "key_concepts": "Key concepts",
}


class StudioIn(BaseModel):
    kind: str
    source_ids: Optional[list[str]] = None


@app.post("/api/notebooks/{nb_id}/studio")
def studio(nb_id: str, body: StudioIn):
    nb = _nb_or_404(nb_id)
    if body.kind not in STUDIO_PROMPTS:
        raise HTTPException(400, "Unknown studio kind")
    if not nb["sources"]:
        raise HTTPException(400, "Add at least one source first")

    allowed = set(body.source_ids) if body.source_ids else None
    chunks = CHUNKS_BY_NB.get(nb_id, [])
    if allowed is not None:
        chunks = [c for c in chunks if c["source_id"] in allowed]
    # cap context to keep prompt within local-model limits
    chunks = chunks[:18]
    context, citations = _context_block(chunks, nb)

    instr = STUDIO_PROMPTS[body.kind]
    user_msg = f"Sources:\n\n{context}\n\n---\n\nTask: {instr}"
    try:
        content = llm_chat(
            [{"role": "system", "content": CHAT_SYSTEM}, {"role": "user", "content": user_msg}],
            max_tokens=2200,
        )
    except Exception as e:
        raise HTTPException(502, f"LLM error (is Ollama running?): {e}")

    note = {
        "id": uuid.uuid4().hex[:12],
        "title": STUDIO_TITLES[body.kind],
        "kind": body.kind,
        "content": content,
        "citations": citations,
        "created": time.time(),
    }
    nb["notes"].insert(0, note)
    nb["updated"] = time.time()
    _save_db(DB)
    return note


class NoteIn(BaseModel):
    title: str = "Note"
    content: str


@app.post("/api/notebooks/{nb_id}/notes")
def add_note(nb_id: str, body: NoteIn):
    nb = _nb_or_404(nb_id)
    note = {
        "id": uuid.uuid4().hex[:12],
        "title": body.title or "Note",
        "kind": "note",
        "content": body.content,
        "citations": [],
        "created": time.time(),
    }
    nb["notes"].insert(0, note)
    nb["updated"] = time.time()
    _save_db(DB)
    return note


@app.delete("/api/notebooks/{nb_id}/notes/{note_id}")
def delete_note(nb_id: str, note_id: str):
    nb = _nb_or_404(nb_id)
    gone = next((n for n in nb["notes"] if n["id"] == note_id), None)
    nb["notes"] = [n for n in nb["notes"] if n["id"] != note_id]
    _save_db(DB)
    if gone and gone.get("audio"):
        try:
            (AUDIO_DIR / nb_id / gone["audio"]).unlink()
        except Exception:
            pass
    return {"ok": True}


# ----- Podcast (audio overview) -------------------------------------------- #
class PodcastIn(BaseModel):
    source_ids: Optional[list[str]] = None
    language: str = "en"  # "en" or "ta" (Tamil)


PODCAST_SYSTEM = (
    "You write scripts for a short, warm, engaging two-host podcast that discusses the "
    "user's documents. Stick strictly to facts found in the provided excerpts — never "
    "invent details, names, or events."
)

# Neural voice pairs per language (ALEX = male, SAM = female).
PODCAST_VOICE_SETS = {
    "en": {"ALEX": "en-US-GuyNeural", "SAM": "en-US-AriaNeural"},
    "ta": {"ALEX": "ta-IN-ValluvarNeural", "SAM": "ta-IN-PallaviNeural"},
}

# Extra script instruction per non-English language.
PODCAST_LANG_INSTR = {
    "ta": (
        " Write everything the hosts SAY in Tamil (தமிழ் script). Keep ONLY the two speaker "
        "labels exactly as 'ALEX:' and 'SAM:' in English letters at the start of each line; "
        "every other word, including names spoken aloud, must be written in natural Tamil."
    ),
}


def _clean_turn(text: str) -> str:
    return re.sub(r"\([^)]*\)|\[[^\]]*\]|\*+", "", text).strip()


def parse_podcast_script(raw: str) -> list[dict]:
    """Turn an LLM script into [{speaker: ALEX|SAM, text}].

    Pass 1 looks for explicit ALEX:/SAM: labels. If the model wrote the labels in
    another script (e.g. Tamil) or used different names, pass 2 finds whatever two
    speaker labels it did use and maps them to ALEX/SAM by order of appearance, so
    the podcast still works.
    """
    # --- Pass 1: explicit ALEX / SAM labels (preferred) ---
    lines: list[dict] = []
    for ln in raw.splitlines():
        ln = ln.strip()
        m = re.match(r"^[*_#>\s]*(ALEX|SAM)[*_]*\s*[:：\-–]\s*(.+)$", ln, re.I)
        if m:
            text = _clean_turn(m.group(2))
            if text:
                lines.append({"speaker": m.group(1).upper(), "text": text})
        elif lines and ln and not ln.startswith("#"):
            lines[-1]["text"] += " " + re.sub(r"\*+", "", ln).strip()
    if len(lines) >= 4:
        return lines[:40]

    # --- Pass 2: generic "Label: text" dialogue, any label names/script ---
    rows: list[list[str]] = []  # [label, text]
    label_re = re.compile(r"^[*_#>\s]*([^:：\n]{1,30}?)[*_]*\s*[:：]\s*(\S.*)$")
    for ln in raw.splitlines():
        ln = ln.strip()
        if not ln:
            continue
        m = label_re.match(ln)
        if m and len(re.sub(r"[*_#]", "", m.group(1)).split()) <= 4:
            label = re.sub(r"[*_#]", "", m.group(1)).strip()
            text = _clean_turn(m.group(2))
            if label and text:
                rows.append([label, text])
        elif rows:
            rows[-1][1] += " " + re.sub(r"\*+", "", ln).strip()
    if len(rows) < 4:
        return []
    # Map the two most-used labels to ALEX/SAM by first appearance.
    top = [lbl for lbl, _ in Counter(r[0] for r in rows).most_common(2)]
    order: list[str] = []
    for lbl, _ in rows:
        if lbl in top and lbl not in order:
            order.append(lbl)
    mapping = {order[0]: "ALEX"} if order else {}
    if len(order) > 1:
        mapping[order[1]] = "SAM"
    out: list[dict] = []
    for lbl, text in rows:
        speaker = mapping.get(lbl) or ("ALEX" if len(out) % 2 == 0 else "SAM")
        out.append({"speaker": speaker, "text": text})
    return out[:40]


def tts_edge(lines: list[dict], out_path: Path, voices: dict) -> None:
    """Neural voices via Microsoft Edge's free TTS service (needs internet)."""
    import asyncio

    import edge_tts

    async def synth_all() -> list[bytes]:
        blobs = []
        for ln in lines:
            comm = edge_tts.Communicate(ln["text"], voices[ln["speaker"]])
            buf = b""
            async for chunk in comm.stream():
                if chunk["type"] == "audio":
                    buf += chunk["data"]
            blobs.append(buf)
        return blobs

    blobs = asyncio.run(synth_all())
    if not any(blobs):
        raise RuntimeError("edge-tts produced no audio")
    out_path.write_bytes(b"".join(blobs))


SAPI_PS = r"""
param($manifest, $dir)
Add-Type -AssemblyName System.Speech
$lines = Get-Content $manifest -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$i = 0
foreach ($l in $lines) {
  $want = if ($l.speaker -eq 'ALEX') { 'David' } else { 'Zira' }
  $v = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Name -like "*$want*" } | Select-Object -First 1
  if ($v) { $synth.SelectVoice($v.VoiceInfo.Name) }
  $synth.SetOutputToWaveFile("$dir\$i.wav")
  $synth.Speak($l.text)
  $i++
}
$synth.SetOutputToNull()
$synth.Dispose()
"""


def tts_sapi(lines: list[dict], out_path: Path) -> None:
    """Offline fallback: built-in Windows voices (David/Zira), stitched into one WAV."""
    import subprocess
    import tempfile
    import wave

    tmp = Path(tempfile.mkdtemp(prefix="nlm_tts_"))
    (tmp / "speak.ps1").write_text(SAPI_PS, encoding="utf-8")
    (tmp / "lines.json").write_text(json.dumps(lines), encoding="utf-8")
    subprocess.run(
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass",
         "-File", str(tmp / "speak.ps1"), str(tmp / "lines.json"), str(tmp)],
        check=True, capture_output=True, timeout=900,
    )
    params = None
    frames: list[bytes] = []
    for i in range(len(lines)):
        seg = tmp / f"{i}.wav"
        if not seg.exists():
            continue
        with wave.open(str(seg), "rb") as w:
            if params is None:
                params = w.getparams()
            frames.append(w.readframes(w.getnframes()))
    if not frames:
        raise RuntimeError("Windows TTS produced no audio")
    with wave.open(str(out_path), "wb") as out:
        out.setparams(params)
        for f in frames:
            out.writeframes(f)


@app.post("/api/notebooks/{nb_id}/podcast")
def make_podcast(nb_id: str, body: PodcastIn):
    nb = _nb_or_404(nb_id)
    if not nb["sources"]:
        raise HTTPException(400, "Add at least one source first")

    allowed = set(body.source_ids) if body.source_ids else None
    chunks = CHUNKS_BY_NB.get(nb_id, [])
    if allowed is not None:
        chunks = [c for c in chunks if c["source_id"] in allowed]
    chunks = chunks[:18]
    if not chunks:
        raise HTTPException(400, "No text found in the selected sources")
    context, _ = _context_block(chunks, nb)

    lang = body.language if body.language in PODCAST_VOICE_SETS else "en"
    voices = PODCAST_VOICE_SETS[lang]

    user_msg = (
        f"Source excerpts:\n\n{context}\n\n---\n\n"
        "Write a podcast conversation between two hosts discussing this material: "
        "ALEX (curious, asks great questions) and SAM (explains warmly, tells the stories). "
        "Rules: 14 to 22 turns total; EVERY line must start with 'ALEX:' or 'SAM:'; "
        "no other text, no stage directions, no markdown; keep each turn under 60 words; "
        "open with a one-line welcome saying what today's material is, and end with a "
        "short, warm sign-off. Be specific — use real names, places and events from the "
        "excerpts only."
        + PODCAST_LANG_INSTR.get(lang, "")
    )
    # Small models occasionally break the "ALEX:/SAM:" format; retry once before giving up.
    lines: list[dict] = []
    for attempt in range(2):
        try:
            raw = llm_chat(
                [{"role": "system", "content": PODCAST_SYSTEM}, {"role": "user", "content": user_msg}],
                temperature=0.7 if attempt == 0 else 0.4,
                max_tokens=2400,
            )
        except Exception as e:
            raise HTTPException(502, f"LLM error (is the AI engine reachable?): {e}")
        lines = parse_podcast_script(raw)
        if len(lines) >= 4:
            break
    if len(lines) < 4:
        raise HTTPException(
            502,
            "The model produced an unusable script — please try again, or switch to a "
            "stronger model (e.g. llama3.1:70b or a cloud provider in .env).",
        )

    note_id = uuid.uuid4().hex[:12]
    audio_dir = AUDIO_DIR / nb_id
    audio_dir.mkdir(parents=True, exist_ok=True)
    try:
        fname = f"{note_id}.mp3"
        tts_edge(lines, audio_dir / fname, voices)
    except Exception as edge_err:
        # Windows offline voices only speak English, so fall back only for English.
        if lang != "en":
            raise HTTPException(
                502,
                "Tamil podcast voices need an internet connection (Microsoft neural voices). "
                f"Could not reach them: {edge_err}",
            )
        try:
            fname = f"{note_id}.wav"
            tts_sapi(lines, audio_dir / fname)
        except Exception as e:
            raise HTTPException(
                502,
                f"Text-to-speech failed (neural voices need internet; Windows voices also failed: {e})",
            )

    title = "Podcast (Tamil)" if lang == "ta" else "Podcast"
    transcript = "\n\n".join(f"**{ln['speaker']}:** {ln['text']}" for ln in lines)
    note = {
        "id": note_id,
        "title": title,
        "kind": "podcast",
        "language": lang,
        "content": transcript,
        "citations": [],
        "audio": fname,
        "created": time.time(),
    }
    nb["notes"].insert(0, note)
    nb["updated"] = time.time()
    _save_db(DB)
    return note


@app.get("/api/notebooks/{nb_id}/notes/{note_id}/audio")
def note_audio(nb_id: str, note_id: str):
    nb = _nb_or_404(nb_id)
    note = next((n for n in nb["notes"] if n["id"] == note_id), None)
    if not note or not note.get("audio"):
        raise HTTPException(404, "No audio for this note")
    path = AUDIO_DIR / nb_id / note["audio"]
    if not path.exists():
        raise HTTPException(404, "Audio file missing")
    media = "audio/mpeg" if path.suffix == ".mp3" else "audio/wav"
    return FileResponse(str(path), media_type=media)


# ----- Suggested questions ------------------------------------------------- #
@app.post("/api/notebooks/{nb_id}/suggest")
def suggest(nb_id: str):
    nb = _nb_or_404(nb_id)
    if not nb["sources"]:
        return {"questions": []}
    chunks = (CHUNKS_BY_NB.get(nb_id) or [])[:10]
    context = "\n\n".join(c["text"] for c in chunks)[:6000]
    try:
        out = llm_chat(
            [
                {
                    "role": "system",
                    "content": "You generate insightful starter questions for exploring a document set.",
                },
                {
                    "role": "user",
                    "content": (
                        f"Based on this material, propose exactly 4 short, specific questions a "
                        f"reader might ask. Return ONLY a JSON array of strings.\n\n{context}"
                    ),
                },
            ],
            temperature=0.6,
            max_tokens=400,
        )
        m = re.search(r"\[.*\]", out, re.S)
        questions = json.loads(m.group(0)) if m else []
        questions = [str(x) for x in questions][:4]
    except Exception:
        questions = []
    return {"questions": questions}


# --------------------------------------------------------------------------- #
# Static frontend
# --------------------------------------------------------------------------- #
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
def index():
    return FileResponse(str(STATIC_DIR / "index.html"))


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=8200)
