"""Generate the two report figures (architecture + RAG flow) as PNGs."""
import os
import tempfile

from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(tempfile.gettempdir(), "nlm-report")
os.makedirs(OUT, exist_ok=True)

BOLD = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 34)
BOLD_BIG = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 42)
REG = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 28)

PURPLE = ("#EEEDFE", "#534AB7", "#26215C")
TEAL = ("#E1F5EE", "#0F6E56", "#04342C")
CORAL = ("#FAECE7", "#993C1D", "#4A1B0C")
GRAY = ("#F1EFE8", "#5F5E5A", "#2C2C2A")


def ctext(d, cx, y, text, font, color):
    w = d.textlength(text, font=font)
    d.text((cx - w / 2, y), text, font=font, fill=color)


def box(d, x1, y1, x2, y2, ramp, title, sub=None, r=18):
    fill, line, ink = ramp
    d.rounded_rectangle([x1, y1, x2, y2], radius=r, fill=fill, outline=line, width=3)
    cx = (x1 + x2) / 2
    if sub:
        ctext(d, cx, (y1 + y2) / 2 - 38, title, BOLD, ink)
        ctext(d, cx, (y1 + y2) / 2 + 6, sub, REG, line)
    else:
        ctext(d, cx, (y1 + y2) / 2 - 17, title, BOLD, ink)


def arrow(d, x1, y1, x2, y2, color="#5F5E5A", w=4, both=False):
    d.line([x1, y1, x2, y2], fill=color, width=w)
    import math
    ang = math.atan2(y2 - y1, x2 - x1)
    for a, tip in ([(ang, (x2, y2))] + ([(ang + math.pi, (x1, y1))] if both else [])):
        d.polygon([
            (tip[0], tip[1]),
            (tip[0] - 18 * math.cos(a - 0.45), tip[1] - 18 * math.sin(a - 0.45)),
            (tip[0] - 18 * math.cos(a + 0.45), tip[1] - 18 * math.sin(a + 0.45)),
        ], fill=color)


# ---------------- Figure 1: architecture ----------------
img = Image.new("RGB", (1700, 1180), "white")
d = ImageDraw.Draw(img)

d.rounded_rectangle([150, 40, 1550, 300], radius=18, outline=CORAL[1], width=3)
ctext(d, 850, 62, "Web browser — the user interface", BOLD_BIG, CORAL[2])
box(d, 200, 130, 600, 250, CORAL, "index.html", "page skeleton")
box(d, 650, 130, 1050, 250, CORAL, "styles.css", "looks and layout")
box(d, 1100, 130, 1500, 250, CORAL, "app.js", "events and rendering")

arrow(d, 850, 300, 850, 368, both=True)
d.text((885, 315), "HTTP + JSON (fetch)", font=REG, fill="#5F5E5A")

d.rounded_rectangle([150, 370, 1550, 760], radius=18, outline=PURPLE[1], width=3)
ctext(d, 850, 392, "FastAPI server — server.py (Python)", BOLD_BIG, PURPLE[2])
box(d, 200, 460, 600, 570, PURPLE, "Source ingestion", "pypdf · BeautifulSoup")
box(d, 650, 460, 1050, 570, PURPLE, "Chunker", "~1,100-char pieces")
box(d, 1100, 460, 1500, 570, PURPLE, "BM25 retriever", "keyword ranking")
box(d, 200, 610, 600, 720, PURPLE, "Prompt builder", "numbered excerpts + rules")
box(d, 650, 610, 1050, 720, PURPLE, "Studio · Explain · Podcast", "task instructions")
box(d, 1100, 610, 1500, 720, PURPLE, "JSON store", "notebooks.json")

arrow(d, 380, 760, 380, 872)
arrow(d, 850, 760, 850, 872)
arrow(d, 1320, 760, 1320, 872)

box(d, 170, 880, 590, 1020, TEAL, "Ollama — llama3.1", "local LLM, writes answers")
box(d, 640, 880, 1060, 1020, CORAL, "edge-tts", "neural podcast voices")
box(d, 1110, 880, 1530, 1020, GRAY, "data/ folder", "sources · chats · notes · audio")

img.save(os.path.join(OUT, "fig1-architecture.png"))

# ---------------- Figure 2: RAG question flow ----------------
img2 = Image.new("RGB", (1700, 720), "white")
d = ImageDraw.Draw(img2)

r1 = [(70, 60, 550, 240), (610, 60, 1090, 240), (1150, 60, 1630, 240)]
r2 = [(1150, 420, 1630, 600), (610, 420, 1090, 600), (70, 420, 550, 600)]
steps1 = [
    (CORAL, "1. User question", "typed into the chat"),
    (GRAY, "2. Tokenize", "lowercase, drop stopwords"),
    (PURPLE, "3. BM25 scores chunks", "rare words weigh more"),
]
steps2 = [
    (PURPLE, "4. Top 8 excerpts", "numbered [1]...[8]"),
    (TEAL, "5. Ollama writes answer", "only from those excerpts"),
    (CORAL, "6. Cited answer", "clickable [n] receipts"),
]
for (x1, y1, x2, y2), (ramp, t, s) in zip(r1, steps1):
    box(d, x1, y1, x2, y2, ramp, t, s)
for (x1, y1, x2, y2), (ramp, t, s) in zip(r2, steps2):
    box(d, x1, y1, x2, y2, ramp, t, s)

arrow(d, 550, 150, 602, 150)
arrow(d, 1090, 150, 1142, 150)
d.line([1390, 240, 1390, 330], fill="#5F5E5A", width=4)
arrow(d, 1390, 330, 1390, 412)
arrow(d, 1150, 510, 1098, 510)
arrow(d, 610, 510, 558, 510)

img2.save(os.path.join(OUT, "fig2-ragflow.png"))
print("figures written to", OUT)
