// Builds Micro-Project-Report.docx for the NotebookLM clone, in simple English.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun,
  Footer, AlignmentType, LevelFormat, TableOfContents, HeadingLevel,
  BorderStyle, WidthType, ShadingType, PageNumber, PageBreak, NumberFormat,
} = require("docx");

const FIGDIR = path.join(process.env.TEMP || "/tmp", "nlm-report");
const OUT = "C:/Users/srira/manus/notebooklm-clone/Micro-Project-Report.docx";

const CONTENT_W = 8306; // A4 with 1.5" left + 1" right margins

// ---------------- helpers ----------------
const t = (text, opts = {}) => new TextRun({ text, ...opts });

const body = (text, opts = {}) =>
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 360, after: 120 },
    children: Array.isArray(text) ? text : [t(text)],
    ...opts,
  });

const center = (text, opts = {}) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { line: 360, after: 120 },
    children: Array.isArray(text) ? text : [t(text, opts.run || {})],
    ...opts,
  });

const h1 = (text) =>
  new Paragraph({
    heading: HeadingLevel.HEADING_1,
    pageBreakBefore: true,
    alignment: AlignmentType.CENTER,
    children: [t(text)],
  });

const h2 = (text) =>
  new Paragraph({ heading: HeadingLevel.HEADING_2, children: [t(text)] });

const bullet = (text) =>
  new Paragraph({
    numbering: { reference: "bullets", level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 360, after: 60 },
    children: Array.isArray(text) ? text : [t(text)],
  });

const codeBlock = (lines) =>
  lines.map(
    (ln) =>
      new Paragraph({
        spacing: { line: 240, after: 0 },
        shading: { fill: "F2F2F2", type: ShadingType.CLEAR },
        children: [t(ln === "" ? " " : ln, { font: "Courier New", size: 18 })],
      })
  );

const caption = (text) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 80, after: 240 },
    children: [t(text, { italics: true, size: 20 })],
  });

const figure = (file, w, h, title, desc) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 40 },
    children: [
      new ImageRun({
        type: "png",
        data: fs.readFileSync(path.join(FIGDIR, file)),
        transformation: { width: w, height: h },
        altText: { title, description: desc, name: title },
      }),
    ],
  });

const border = { style: BorderStyle.SINGLE, size: 1, color: "999999" };
const borders = { top: border, bottom: border, left: border, right: border };

function table(widths, headerCells, rows) {
  const mkCell = (content, width, isHeader) =>
    new TableCell({
      borders,
      width: { size: width, type: WidthType.DXA },
      shading: isHeader ? { fill: "E8E6F8", type: ShadingType.CLEAR } : undefined,
      margins: { top: 80, bottom: 80, left: 120, right: 120 },
      children: [
        new Paragraph({
          spacing: { line: 276, after: 0 },
          children: [t(content, isHeader ? { bold: true } : {})],
        }),
      ],
    });
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ children: headerCells.map((c, i) => mkCell(c, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => mkCell(c, widths[i], false)) })),
    ],
  });
}

const spacer = () => new Paragraph({ spacing: { after: 120 }, children: [] });
const PH = (text) => t(text, { bold: true, color: "C00000" });

// ---------------- front matter ----------------
const titlePage = [
  center("[College logo here]", { run: { size: 22, italics: true } }),
  spacer(),
  center("A MICRO-PROJECT REPORT ON", { run: { size: 26 } }),
  spacer(),
  center("NOTEBOOKLM CLONE", { run: { size: 44, bold: true } }),
  center("A Local AI Research Notebook with Grounded Question Answering and Podcast Generation", {
    run: { size: 28, bold: true },
  }),
  spacer(),
  center("Submitted in partial fulfilment of the requirements of", { run: { size: 24 } }),
  center([PH("[Course / Subject name and code]")]),
  spacer(),
  center("Submitted by", { run: { size: 24 } }),
  center([PH("[Student name]"), t("   Roll No. "), PH("[Roll number]")]),
  spacer(),
  center("Under the guidance of", { run: { size: 24 } }),
  center([PH("[Guide name]")]),
  spacer(),
  center([PH("[Department name]")]),
  center([PH("[College name, City]")]),
  center("Academic Year 2025–26", { run: { size: 24 } }),
];

const certificate = [
  h1("CERTIFICATE"),
  spacer(),
  body([
    t("This is to certify that "),
    PH("[Student name]"),
    t(", Roll No. "),
    PH("[Roll number]"),
    t(", of "),
    PH("[Class / Semester]"),
    t(
      ", has satisfactorily completed the micro-project titled “NotebookLM Clone — A Local AI Research Notebook” in partial fulfilment of the requirements of "
    ),
    PH("[Course / Subject name]"),
    t(" during the academic year 2025–26."),
  ]),
  spacer(),
  spacer(),
  new Paragraph({
    tabStops: [{ type: "right", position: CONTENT_W }],
    spacing: { before: 600 },
    children: [t("____________________"), t("\t____________________")],
  }),
  new Paragraph({
    tabStops: [{ type: "right", position: CONTENT_W }],
    children: [t("Project Guide"), t("\tHead of Department")],
  }),
];

const acknowledgement = [
  h1("ACKNOWLEDGEMENT"),
  body([
    t("I sincerely thank my project guide, "),
    PH("[Guide name]"),
    t(
      ", for the valuable guidance and support given to me during this micro-project. I also thank the Head of the Department and all staff members for providing the facilities I needed."
    ),
  ]),
  body(
    "I am grateful to my family and friends for their constant encouragement. Working on this project taught me how modern AI systems work from the inside, and that learning would not have been possible without everyone's support."
  ),
  spacer(),
  new Paragraph({
    alignment: AlignmentType.RIGHT,
    spacing: { before: 400 },
    children: [PH("[Student name]")],
  }),
];

const abstractPage = [
  h1("ABSTRACT"),
  body(
    "AI chat tools like ChatGPT are powerful, but they have two big problems for students and researchers. First, they sometimes “hallucinate” — they invent facts that sound real but are wrong. Second, they run on company servers, so private documents must be uploaded to the internet."
  ),
  body(
    "This micro-project builds a working clone of Google's NotebookLM that solves both problems. The user uploads their own documents (PDF files, text, or web pages) into a notebook. They can then ask questions in plain language. The system finds the most relevant passages from the documents using the BM25 ranking algorithm, and a local AI model (Llama 3.1, running on the user's own computer through Ollama) writes the answer using only those passages. Every claim in the answer carries a numbered citation like [1]. Clicking the citation shows the exact passage it came from, so the user can always verify the answer."
  ),
  body(
    "The system also generates study material at one click — summaries, study guides, FAQs, timelines, simple explanations, and key-concept lists — and can even produce a podcast: a two-host audio conversation about the documents, created with text-to-speech voices. The application was installed as a desktop app on Windows with its own icon and window."
  ),
  body(
    "Testing on a real 189,000-character book showed 6 out of 6 factual questions answered correctly, and 3 out of 3 “trap” questions (questions whose answers are not in the book) correctly refused instead of invented. The whole system runs free of cost, works offline, and keeps the user's documents fully private."
  ),
  spacer(),
  body([
    t("Keywords: ", { bold: true }),
    t("Retrieval-Augmented Generation (RAG), BM25, Local LLM, Ollama, FastAPI, Citations, Text-to-Speech"),
  ]),
];

const tocPage = [
  h1("TABLE OF CONTENTS"),
  new TableOfContents("Table of Contents", { hyperlink: true, headingStyleRange: "1-2" }),
  body(
    "(In Microsoft Word: right-click the table above and choose “Update Field” to fill in the page numbers.)",
    { alignment: AlignmentType.LEFT }
  ),
];

// ---------------- chapter 1 ----------------
const ch1 = [
  h1("CHAPTER 1: INTRODUCTION"),
  h2("1.1 Background"),
  body(
    "Large Language Models (LLMs) are computer programs trained on huge amounts of text. They can read and write language almost like a person. Tools built on them, such as ChatGPT and Gemini, are now used by millions of students every day."
  ),
  body(
    "However, these tools have a well-known weakness called hallucination. When an LLM does not know an answer, it often writes a confident guess instead of saying “I don't know.” The guess looks correct but may be completely wrong. For a student preparing for an exam, or anyone making a decision from a document, this is dangerous."
  ),
  body(
    "There is a second problem: privacy. Most AI tools run on company servers far away. To ask questions about a private document — medical records, business papers, unpublished notes — the user must upload it to the internet and trust a company with it."
  ),
  body(
    "Google's NotebookLM is a product that attacks the first problem in a clever way. Instead of letting the AI answer from its general memory, NotebookLM forces it to answer only from documents the user uploads, and it attaches citations to every claim. But NotebookLM still runs in the cloud, requires a Google account, and its best features are paid. This project builds the same idea as a free application that runs completely on the user's own computer."
  ),
  h2("1.2 Problem statement"),
  body(
    "To design and build a desktop application where a user can upload their own documents and ask questions about them, such that: (a) every answer is produced only from the uploaded documents, (b) every claim is backed by a clickable citation showing the exact source passage, (c) no data ever leaves the user's computer, and (d) the system costs nothing to run."
  ),
  h2("1.3 Objectives"),
  bullet("Build a notebook system where users add sources: PDF files, text files, pasted text, or web links."),
  bullet("Answer questions using only the uploaded sources, with numbered citations such as [1] that open the exact supporting passage."),
  bullet("Refuse honestly when the answer is not present in the sources, instead of inventing one."),
  bullet("Generate study material in one click: summary, study guide, FAQ, briefing, timeline, outline, simple explanation, and key concepts."),
  bullet("Generate a podcast — a two-host audio conversation about the sources — using text-to-speech."),
  bullet("Run fully on a normal Windows laptop using a free local AI model (no API keys, no subscription)."),
  bullet("Install the application like a real desktop app, with its own icon and window."),
  h2("1.4 Scope"),
  body(
    "The project covers a single-user desktop application. It handles text-based sources (PDF, TXT, MD, HTML, CSV, pasted text, and web pages). It does not cover scanned-image PDFs (no OCR), multi-user accounts, or mobile apps. These are listed as future work in Chapter 6."
  ),
  h2("1.5 Report organisation"),
  body(
    "Chapter 2 surveys existing systems and the ideas this project is built on. Chapter 3 explains the analysis and design — requirements, architecture, data design, and process flow. Chapter 4 explains how each part was implemented, with key code. Chapter 5 describes testing and the measured results. Chapter 6 concludes and lists future improvements."
  ),
];

// ---------------- chapter 2 ----------------
const ch2 = [
  h1("CHAPTER 2: LITERATURE SURVEY"),
  h2("2.1 Existing systems"),
  body([
    t("Google NotebookLM. ", { bold: true }),
    t(
      "A research notebook by Google. Users upload sources and chat with them; answers carry citations. It introduced the popular “Audio Overview” feature, where two AI hosts discuss the documents like a podcast. Limitations: it is a cloud service, needs a Google account, has upload limits, and advanced use is paid."
    ),
  ]),
  body([
    t("ChatGPT / Gemini (general chatbots). ", { bold: true }),
    t(
      "Very capable, but they answer from general training memory by default. They can hallucinate, they do not give verifiable citations to the user's own documents, and they run in the cloud."
    ),
  ]),
  body([
    t("ChatPDF and similar “chat with your PDF” sites. ", { bold: true }),
    t(
      "These let users upload one PDF and ask questions. Most are cloud services with file-size limits and subscription plans, and the user's documents are stored on their servers."
    ),
  ]),
  h2("2.2 Key ideas from the literature"),
  body([
    t("Retrieval-Augmented Generation (RAG). ", { bold: true }),
    t(
      "Proposed by Lewis et al. (2020). Instead of asking an LLM to answer from memory, the system first retrieves relevant text from a document store, and then asks the LLM to answer using that text. This reduces hallucination because the model is grounded in real passages."
    ),
  ]),
  body([
    t("BM25 ranking. ", { bold: true }),
    t(
      "BM25 (Robertson and Spärck Jones) is a classic search formula used by search engines for decades. It scores how well a piece of text matches a query by counting matching words, giving rare words more weight than common ones. It is fast, needs no AI model, and works fully offline."
    ),
  ]),
  body([
    t("Local LLM runtimes. ", { bold: true }),
    t(
      "Ollama is a free program that runs open-source LLMs such as Meta's Llama 3.1 directly on a personal computer and exposes them through a simple local API. This makes private, no-cost AI possible."
    ),
  ]),
  body([
    t("Neural text-to-speech. ", { bold: true }),
    t(
      "Modern text-to-speech (TTS) systems produce natural human-like voices. The edge-tts library gives free access to Microsoft's neural voices; Windows also ships offline voices (SAPI) that work without internet."
    ),
  ]),
  h2("2.3 Comparison: existing systems vs. this project"),
  table(
    [2200, 1500, 1550, 1500, 1556],
    ["Feature", "ChatGPT", "NotebookLM", "ChatPDF", "This project"],
    [
      ["Answers only from your documents", "No", "Yes", "Yes", "Yes"],
      ["Clickable citations to exact passage", "No", "Yes", "Partial", "Yes"],
      ["Runs on your own computer", "No", "No", "No", "Yes"],
      ["Documents stay private (offline)", "No", "No", "No", "Yes"],
      ["Cost", "Free/Paid", "Free/Paid", "Paid plans", "Free"],
      ["Podcast / audio overview", "No", "Yes", "No", "Yes"],
      ["Study guides, FAQs, timelines", "Manual", "Yes", "No", "Yes"],
      ["Works without internet", "No", "No", "No", "Yes (except web links)"],
    ]
  ),
  caption("Table 2.1: Feature comparison between existing systems and this project"),
  h2("2.4 Gap identified"),
  body(
    "No free, open system combines all three of: grounded answers with verifiable citations, full privacy through local execution, and NotebookLM-style study tools including podcast generation. This project fills that gap."
  ),
];

// ---------------- chapter 3 ----------------
const ch3 = [
  h1("CHAPTER 3: SYSTEM ANALYSIS AND DESIGN"),
  h2("3.1 Functional requirements"),
  table(
    [1200, 7106],
    ["ID", "Requirement (what the system must do)"],
    [
      ["FR1", "Create, rename, and delete notebooks. Each notebook keeps its own sources, chat, and notes."],
      ["FR2", "Add sources by uploading PDF/TXT/MD/HTML/CSV files, pasting text, or giving a web link."],
      ["FR3", "Extract clean text from each source and split it into small overlapping pieces (chunks)."],
      ["FR4", "Answer a user's question using only the selected sources, with citations like [1]."],
      ["FR5", "Show the exact source passage when a citation is clicked."],
      ["FR6", "Say clearly when the answer is not present in the sources."],
      ["FR7", "Generate one-click notes: summary, study guide, FAQ, briefing, timeline, outline, simple explanation, key concepts."],
      ["FR8", "Explain any selected text (simple or deep-dive) grounded in the sources."],
      ["FR9", "Generate a two-host podcast audio file about the sources, with a readable transcript."],
      ["FR10", "Save everything to disk so it survives restarts, and launch like a desktop app."],
    ]
  ),
  caption("Table 3.1: Functional requirements"),
  h2("3.2 Non-functional requirements"),
  bullet([t("Privacy: ", { bold: true }), t("documents and questions must never leave the computer (the only exceptions, by user choice, are adding a web link and the online podcast voices).")]),
  bullet([t("Cost: ", { bold: true }), t("zero — no API keys, no subscriptions.")]),
  bullet([t("Speed: ", { bold: true }), t("retrieval must feel instant; answer writing is limited by the local AI model (about 10–60 seconds).")]),
  bullet([t("Simplicity: ", { bold: true }), t("no database server and no build tools — plain files and plain code, easy for a student to read.")]),
  bullet([t("Reliability: ", { bold: true }), t("data is saved after every change; deleting a notebook cleans up its files.")]),
  h2("3.3 Hardware and software requirements"),
  table(
    [2800, 5506],
    ["Item", "Requirement"],
    [
      ["Computer", "Windows 10/11 laptop or desktop, 8 GB RAM or more"],
      ["Python", "Python 3.10 with FastAPI, uvicorn, pypdf, BeautifulSoup, httpx, edge-tts"],
      ["AI runtime", "Ollama with the llama3.1 (8B) model pulled"],
      ["Browser", "Chrome or Edge (for the app window)"],
      ["Editor (for development)", "Visual Studio Code with the Python extension"],
    ]
  ),
  caption("Table 3.2: Hardware and software requirements"),
  h2("3.4 System architecture"),
  body(
    "The system has three main parts. The frontend is a web page (HTML, CSS, and JavaScript) that the user sees and clicks. The backend is one Python program (server.py) built with FastAPI; it stores data, searches it, and talks to the AI. The third part is Ollama, a separate program that runs the Llama 3.1 model locally. The parts talk to each other over HTTP on the user's own machine — nothing goes to the internet."
  ),
  figure("fig1-architecture.png", 540, 375, "System architecture", "Browser frontend, FastAPI server with its modules, and the local services below it"),
  caption("Figure 3.1: System architecture"),
  h2("3.5 Data design"),
  body(
    "The system deliberately avoids a database server. All data lives in a folder named data/ as plain files that can be opened in Notepad:"
  ),
  bullet([t("notebooks.json", { bold: true }), t(" — one JSON file holding every notebook: its title, source list, chat messages, and notes.")]),
  bullet([t("data/sources/<notebook>/<source>.txt", { bold: true }), t(" — the clean extracted text of each uploaded source.")]),
  bullet([t("data/audio/<notebook>/<note>.mp3", { bold: true }), t(" — generated podcast audio files.")]),
  body(
    "When the server starts, it reads the source text files and builds an in-memory index: each source is chopped into chunks of about 1,100 characters with 180 characters of overlap (so a sentence is never lost at a boundary), and each chunk's word counts are pre-computed for fast scoring."
  ),
  h2("3.6 Process design: how a question is answered"),
  body(
    "Figure 3.2 shows the journey of one question. The key design idea is that the AI never answers from its own memory. The server selects the eight best-matching chunks with BM25, numbers them [1] to [8], and sends them to the model with a strict instruction: answer only from these excerpts, cite every claim, and say so if the answer is not here."
  ),
  figure("fig2-ragflow.png", 540, 229, "RAG question flow", "Six steps from user question to cited answer"),
  caption("Figure 3.2: The six steps from question to cited answer (RAG pipeline)"),
  h2("3.7 API design"),
  body("The backend exposes a small, clean set of HTTP endpoints. The frontend calls them with the browser's fetch function."),
  table(
    [1300, 3700, 3306],
    ["Method", "Endpoint", "Purpose"],
    [
      ["GET/POST", "/api/notebooks", "List notebooks / create a notebook"],
      ["PATCH/DELETE", "/api/notebooks/{id}", "Rename / delete a notebook"],
      ["POST", "…/sources/upload", "Upload files (PDF, TXT, …)"],
      ["POST", "…/sources/text, …/sources/url", "Add pasted text / fetch a web link"],
      ["GET/DELETE", "…/sources/{sid}[/text]", "Read a source's text / remove it"],
      ["POST", "…/chat", "Ask a question; returns answer + citations"],
      ["POST", "…/explain", "Explain a selected passage (simple/deep)"],
      ["POST", "…/studio", "Generate a note (summary, FAQ, …)"],
      ["POST", "…/podcast", "Generate the podcast audio + transcript"],
      ["GET", "…/notes/{nid}/audio", "Stream a podcast's audio file"],
      ["POST", "…/suggest", "Suggest starter questions"],
    ]
  ),
  caption("Table 3.3: Main API endpoints (… = /api/notebooks/{id})"),
];

// ---------------- chapter 4 ----------------
const ch4 = [
  h1("CHAPTER 4: IMPLEMENTATION DETAILS"),
  h2("4.1 Technology stack"),
  table(
    [2800, 5506],
    ["Layer", "Technology and reason for choice"],
    [
      ["Backend", "Python 3.10 + FastAPI — small, fast, and easy to read; automatic JSON handling"],
      ["Frontend", "Plain HTML, CSS, JavaScript — no build step, opens instantly, easy to study"],
      ["AI model", "Llama 3.1 (8B) via Ollama — free, runs locally, good quality for its size"],
      ["Retrieval", "Hand-written BM25 in pure Python — no extra libraries, fully offline"],
      ["PDF reading", "pypdf — extracts text from PDF pages"],
      ["Web reading", "httpx + BeautifulSoup — downloads a page and strips menus/ads"],
      ["Podcast voices", "edge-tts (neural, online) with Windows SAPI voices as offline fallback"],
      ["App packaging", "VBScript launcher + Chrome/Edge app mode + Desktop/Start Menu shortcuts"],
    ]
  ),
  caption("Table 4.1: Technology stack"),
  h2("4.2 Project structure"),
  ...codeBlock([
    "notebooklm-clone/",
    "├── server.py            # the whole backend (FastAPI)",
    "├── launcher.vbs         # starts server silently, opens app window",
    "├── run.bat              # manual start helper",
    "├── app.ico              # desktop icon",
    "├── static/",
    "│   ├── index.html       # page skeleton (3 panels)",
    "│   ├── styles.css       # looks and layout",
    "│   └── app.js           # browser logic (chat, citations, studio)",
    "└── data/                # created at runtime",
    "    ├── notebooks.json   # all notebooks, chats and notes",
    "    ├── sources/         # extracted text of each source",
    "    └── audio/           # generated podcast files",
  ]),
  spacer(),
  h2("4.3 Chunking: splitting documents into pieces"),
  body(
    "An AI model cannot read a 200-page book in one go, so each source is cut into chunks of about 1,100 characters. The cut point is chosen at a paragraph or sentence end where possible, and each chunk overlaps the previous one by 180 characters so no sentence is lost at a boundary."
  ),
  ...codeBlock([
    "def chunk_text(text):",
    "    chunks, start = [], 0",
    "    while start < len(text):",
    "        end = min(start + 1100, len(text))",
    "        # prefer to break at a paragraph / sentence boundary",
    "        for sep in ('\\n\\n', '\\n', '. ', ' '):",
    "            pos = text[start:end].rfind(sep)",
    "            if pos > 1100 * 0.5:",
    "                end = start + pos + len(sep)",
    "                break",
    "        chunks.append(text[start:end].strip())",
    "        start = end - 180   # 180-character overlap",
    "    return chunks",
  ]),
  caption("Code 4.1: The chunking algorithm (simplified from server.py)"),
  h2("4.4 BM25: finding the best passages"),
  body(
    "When the user asks a question, every chunk gets a score. The idea is simple: a chunk scores higher if it contains the question's words more often, and rare words are worth far more than common ones. For example, in a book about photosynthesis, matching the word “chlorophyll” means much more than matching the word “plant”. The score also corrects for chunk length so long chunks do not win unfairly."
  ),
  ...codeBlock([
    "for chunk in chunks:                      # score every chunk",
    "    score = 0.0",
    "    for term in question_words:",
    "        f = chunk.word_count(term)        # how often the word appears",
    "        if f == 0: continue",
    "        idf = log(1 + (N - df + 0.5) / (df + 0.5))   # rare word bonus",
    "        score += idf * f * (k1 + 1) / (f + k1 * (1 - b + b * dl / avgdl))",
    "    # k1=1.5 and b=0.75 are standard BM25 constants;",
    "    # dl/avgdl corrects for chunk length",
  ]),
  caption("Code 4.2: The heart of the BM25 scoring loop"),
  h2("4.5 Grounded answering with citations"),
  body(
    "The eight best chunks are numbered and sent to the model together with a strict system instruction. After the answer comes back, the server keeps only the citations the answer actually used (found with a small regular expression), and the frontend turns each [n] into a clickable chip that shows the source passage."
  ),
  ...codeBlock([
    "CHAT_SYSTEM = (",
    "  'You are a meticulous research assistant. Answer the question'",
    "  ' using ONLY the numbered source excerpts provided. Cite every'",
    "  ' claim with inline markers like [1], [2]. If the sources do not'",
    "  ' contain the answer, say so plainly and do not invent facts.')",
    "",
    "used = {int(n) for n in re.findall(r'\\[(\\d+)\\]', answer)}",
    "citations = [c for c in citations if c['n'] in used]",
  ]),
  caption("Code 4.3: The grounding instruction and citation filtering"),
  h2("4.6 Studio generators and the explain feature"),
  body(
    "All the one-click tools reuse the same pipeline with different instructions. A study guide, an FAQ, or a “explain like I am twelve” note is just the same numbered-excerpt context with a different task sentence. The explain feature goes one step further in the frontend: when the user selects any text in an answer or a source, a small floating menu appears (“Explain” / “Deep dive”); the selected text is sent to the server, which retrieves matching passages and explains the selection in plain language."
  ),
  h2("4.7 Podcast generation"),
  body(
    "The podcast feature works in three steps. First, the model is asked to write a dialogue between two hosts, ALEX and SAM, with every line starting with the speaker's name. Second, the server parses these lines with a regular expression (tolerating stray formatting). Third, each line is converted to speech — ALEX gets one neural voice and SAM another — and the audio pieces are joined into a single MP3 file. If there is no internet, the system falls back to the offline voices built into Windows."
  ),
  ...codeBlock([
    "async def synth_all():",
    "    blobs = []",
    "    for line in lines:                    # alternate two voices",
    "        voice = VOICES[line['speaker']]   # ALEX or SAM",
    "        comm = edge_tts.Communicate(line['text'], voice)",
    "        async for chunk in comm.stream():",
    "            if chunk['type'] == 'audio':",
    "                buf += chunk['data']",
    "    out_path.write_bytes(b''.join(blobs)) # one MP3 file",
  ]),
  caption("Code 4.4: Turning the script into audio (simplified)"),
  h2("4.8 Desktop app deployment"),
  body(
    "To make the project feel like a real application, a small VBScript launcher was written. Double-clicking the desktop icon runs it: it checks whether the server is already running; if not, it starts the server invisibly and waits until it answers; then it opens the page in Chrome's app mode, which removes all browser buttons so it looks like a native window."
  ),
  ...codeBlock([
    "If Not ServerUp(appUrl) Then",
    "  sh.Run \"python.exe -m uvicorn server:app --port 8200\", 0, False",
    "  For i = 1 To 60                  ' wait until the server answers",
    "    WScript.Sleep 500",
    "    If ServerUp(appUrl) Then Exit For",
    "  Next",
    "End If",
    "sh.Run \"chrome.exe --app=\" & appUrl   ' open as an app window",
  ]),
  caption("Code 4.5: The launcher logic (simplified from launcher.vbs)"),
];

// ---------------- chapter 5 ----------------
const ch5 = [
  h1("CHAPTER 5: TESTING AND RESULTS"),
  h2("5.1 Testing approach"),
  body(
    "Three kinds of testing were done. Functional testing checked every feature by hand and through the API. An automated code review used multiple independent AI review agents, each focusing on one risk area (correctness, user interface, security), and every reported bug was verified against the real code before being accepted. Finally, an accuracy evaluation measured the quality of answers on a real book."
  ),
  h2("5.2 Functional test cases"),
  table(
    [900, 3400, 2400, 1606],
    ["TC", "Test description", "Expected result", "Status"],
    [
      ["01", "Create, rename, and delete a notebook", "All three work; data saved", "Pass"],
      ["02", "Upload a real book PDF (189,481 chars)", "Text extracted; 228 chunks indexed", "Pass"],
      ["03", "Add a source from a web link", "Page text extracted and indexed", "Pass"],
      ["04", "Ask a factual question", "Answer with [n] citations appears", "Pass"],
      ["05", "Click a citation chip", "Exact source passage opens", "Pass"],
      ["06", "Ask about something not in sources", "System says it is not in the sources", "Pass"],
      ["07", "Generate all 8 studio note types", "Notes generated and saved", "Pass"],
      ["08", "Select text → Explain / Deep dive", "Grounded explanation in chat", "Pass"],
      ["09", "Generate a podcast", "MP3 created; plays in the app", "Pass"],
      ["10", "Restart the server", "All notebooks, chats, notes still there", "Pass"],
      ["11", "Launch from desktop icon (cold start)", "Server starts silently; app window opens", "Pass"],
      ["12", "Open a brand-new empty notebook", "Welcome screen appears (regression test)", "Pass"],
    ]
  ),
  caption("Table 5.1: Functional test cases"),
  h2("5.3 Accuracy evaluation method"),
  body(
    "To measure answer quality honestly, an automated evaluation was run against a real uploaded book (the 189,000-character memoir “The Happiest Man on Earth”). Nine test questions were prepared from the book itself: six factual questions whose answers appear in specific passages, and three “trap” questions that sound reasonable but have no answer in the book. Each question was sent to the live application, and every answer was graded by an independent judge against the real text: Was the fact correct? Did the cited passages actually support it? Did the system invent anything?"
  ),
  h2("5.4 Accuracy results"),
  table(
    [5200, 3106],
    ["Measure", "Result"],
    [
      ["Factual questions answered correctly", "6 / 6 (100%)"],
      ["Trap questions correctly refused (no invented facts)", "3 / 3 (100%)"],
      ["Answers fully supported by their cited passages", "3 / 6 (50%)"],
      ["Confident fabrications on trap questions", "0 / 3 (none)"],
    ]
  ),
  caption("Table 5.2: Measured accuracy on a real 189k-character book"),
  body(
    "The results show the two most important goals were fully met: every factual answer was correct, and the system never invented an answer when the book did not contain one. The weaker number is citation support: in half the answers, the quoted passages did not fully contain every detail the answer stated. One clear example: the system gave the correct doctor's name but pointed at passages that did not mention him. This is a known weakness of small local models (Llama 3.1 8B) — the facts were right, but the “receipts” were sometimes the wrong ones. The clickable citations exist exactly so the user can check."
  ),
  h2("5.5 Bugs found by the automated review and fixed"),
  table(
    [3600, 3300, 1406],
    ["Bug found", "Effect", "Severity"],
    [
      ["Welcome screen crashed for new empty notebooks", "Opening a fresh notebook showed a blank chat", "Medium"],
      ["Slow AI answers could land in the wrong notebook", "Answer for notebook A appeared in notebook B if the user switched while waiting", "Medium"],
      ["Explaining text in the source viewer used the wrong sources", "Explanations cited unrelated documents", "Medium"],
      ["A second text selection could explain stale text", "Old selection sent instead of the new one", "Low"],
      ["Unescaped AI output in note previews (stored XSS)", "A malicious document could inject a script into the page", "Medium"],
    ]
  ),
  caption("Table 5.3: Bugs found by adversarial review — all five were fixed and re-verified"),
  h2("5.6 Performance observations"),
  bullet("BM25 retrieval over 228 chunks feels instant (well under a second)."),
  bullet("Answer generation takes about 10–60 seconds on Llama 3.1 8B (CPU/GPU dependent) — the local model is the speed limit, not the system."),
  bullet("Podcast generation takes a few minutes: script writing plus about 1–2 seconds of speech synthesis per dialogue line."),
  bullet("The idle application uses very little memory and zero network."),
];

// ---------------- chapter 6 ----------------
const ch6 = [
  h1("CHAPTER 6: CONCLUSION AND FUTURE SCOPE"),
  h2("6.1 Conclusion"),
  body(
    "This micro-project set out to build a private, free alternative to Google's NotebookLM, and the finished system meets that goal. A user can drop a real book into it, ask questions in plain language, and get correct answers with clickable proof — measured at 6 out of 6 correct on factual questions, with zero invented answers on trap questions. The same engine produces study guides, FAQs, timelines, plain-language explanations, and even a two-voice podcast. Everything runs on an ordinary Windows laptop with no accounts, no API keys, and no data leaving the machine."
  ),
  body(
    "Beyond the working product, the project demonstrates the full engineering cycle: requirement analysis, a clean three-part architecture, a from-scratch implementation of a classic algorithm (BM25), prompt design for grounding an LLM, systematic testing including an honest accuracy measurement, an adversarial code review that found and fixed five real bugs, and packaging the result as an installable desktop application."
  ),
  h2("6.2 Limitations"),
  bullet("Citation faithfulness is imperfect: answers were always correct in testing, but in half the cases the cited passages did not fully cover every stated detail."),
  bullet("Scanned PDFs (images of text) are not supported, because there is no OCR step."),
  bullet("BM25 matches words, not meaning — a question phrased with completely different words than the book may retrieve weaker passages."),
  bullet("Only one user and one computer; there is no sync between devices."),
  h2("6.3 Future scope"),
  bullet([t("Semantic search: ", { bold: true }), t("add a local embedding model (for example nomic-embed-text in Ollama) so questions match by meaning, not just by shared words.")]),
  bullet([t("Model selector: ", { bold: true }), t("a one-click switch between the fast 8B model and the stronger 70B model for harder questions and better citation discipline.")]),
  bullet([t("OCR support: ", { bold: true }), t("read scanned PDFs with an OCR engine such as Tesseract.")]),
  bullet([t("Page-level citations: ", { bold: true }), t("show the PDF page number with every citation.")]),
  bullet([t("Fully offline podcast voices: ", { bold: true }), t("integrate a local neural TTS engine so podcasts need no internet at all.")]),
  bullet([t("Mobile access: ", { bold: true }), t("serve the app on the home Wi-Fi so a phone can use it, or package it as a Progressive Web App.")]),
  bullet([t("Multi-user support: ", { bold: true }), t("logins and per-user notebooks, turning it into a small classroom tool.")]),
];

// ---------------- references ----------------
const refs = [
  h1("REFERENCES"),
  ...[
    "Google, “NotebookLM — Note-taking and research assistant,” https://notebooklm.google.com",
    "P. Lewis et al., “Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks,” Advances in Neural Information Processing Systems (NeurIPS), 2020. arXiv:2005.11401",
    "S. Robertson and H. Zaragoza, “The Probabilistic Relevance Framework: BM25 and Beyond,” Foundations and Trends in Information Retrieval, 2009",
    "FastAPI documentation, https://fastapi.tiangolo.com",
    "Ollama — Run large language models locally, https://ollama.com",
    "Meta AI, “Introducing Llama 3.1,” https://ai.meta.com/blog/meta-llama-3-1/",
    "edge-tts — Python library for Microsoft Edge's online text-to-speech, https://github.com/rany2/edge-tts",
    "pypdf documentation, https://pypdf.readthedocs.io",
    "Beautiful Soup documentation, https://www.crummy.com/software/BeautifulSoup/",
    "MDN Web Docs, “Using the Fetch API,” https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API",
  ].map((r) =>
    new Paragraph({
      numbering: { reference: "refs", level: 0 },
      alignment: AlignmentType.LEFT,
      spacing: { line: 360, after: 80 },
      children: [t(r)],
    })
  ),
];

// ---------------- document ----------------
const footerNumbered = (fmt) =>
  new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], size: 20 })],
      }),
    ],
  });

const pageProps = {
  size: { width: 11906, height: 16838 }, // A4
  margin: { top: 1440, right: 1440, bottom: 1440, left: 2160 }, // 1.5" binding margin
};

const doc = new Document({
  styles: {
    default: { document: { run: { font: "Arial", size: 24 } } },
    paragraphStyles: [
      {
        id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 32, bold: true, font: "Arial" },
        paragraph: { spacing: { before: 240, after: 280 }, outlineLevel: 0 },
      },
      {
        id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 28, bold: true, font: "Arial" },
        paragraph: { spacing: { before: 240, after: 160 }, outlineLevel: 1 },
      },
    ],
  },
  numbering: {
    config: [
      {
        reference: "bullets",
        levels: [{
          level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720, hanging: 360 } } },
        }],
      },
      {
        reference: "refs",
        levels: [{
          level: 0, format: LevelFormat.DECIMAL, text: "[%1]", alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 720, hanging: 720 } } },
        }],
      },
    ],
  },
  sections: [
    {
      properties: {
        page: { ...pageProps, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } },
      },
      footers: { default: footerNumbered() },
      children: [
        ...titlePage,
        ...certificate,
        ...acknowledgement,
        ...abstractPage,
        ...tocPage,
      ],
    },
    {
      properties: {
        page: { ...pageProps, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } },
      },
      footers: { default: footerNumbered() },
      children: [...ch1, ...ch2, ...ch3, ...ch4, ...ch5, ...ch6, ...refs],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(OUT, buffer);
  console.log("Report written:", OUT, `(${Math.round(buffer.length / 1024)} KB)`);
});
