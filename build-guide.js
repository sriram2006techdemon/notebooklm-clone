// Builds "Understanding-Your-Project.docx" — a plain-English guide to the
// NotebookLM clone and its code, written for the student who owns the project.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, ImageRun,
  Footer, AlignmentType, LevelFormat, TableOfContents, HeadingLevel,
  BorderStyle, WidthType, ShadingType, PageNumber, NumberFormat,
} = require("docx");

const FIGDIR = path.join(process.env.TEMP || "/tmp", "nlm-report");
const OUT = "C:/Users/srira/manus/notebooklm-clone/Understanding-Your-Project.docx";
const CONTENT_W = 9360; // US Letter, 1" margins

const t = (text, opts = {}) => new TextRun({ text, ...opts });

const body = (text, opts = {}) =>
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 340, after: 140 },
    children: Array.isArray(text) ? text : [t(text)],
    ...opts,
  });

const center = (text, opts = {}) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { line: 340, after: 120 },
    children: Array.isArray(text) ? text : [t(text, opts.run || {})],
    ...opts,
  });

const h1 = (text) =>
  new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [t(text)] });

const h2 = (text) =>
  new Paragraph({ heading: HeadingLevel.HEADING_2, children: [t(text)] });

const bullet = (text) =>
  new Paragraph({
    numbering: { reference: "g-bullets", level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 330, after: 80 },
    children: Array.isArray(text) ? text : [t(text)],
  });

const numbered = (text) =>
  new Paragraph({
    numbering: { reference: "g-steps", level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 330, after: 80 },
    children: Array.isArray(text) ? text : [t(text)],
  });

// shaded monospace code block
const code = (lines) =>
  lines.map(
    (ln, i) =>
      new Paragraph({
        spacing: { line: 250, after: i === lines.length - 1 ? 40 : 0, before: i === 0 ? 60 : 0 },
        shading: { fill: "F4F3FB", type: ShadingType.CLEAR },
        indent: { left: 120 },
        children: [t(ln === "" ? " " : ln, { font: "Consolas", size: 18, color: "2C2C2A" })],
      })
  );

// "what this does" explanation right after a code block
const explain = (text) =>
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 330, after: 160, before: 40 },
    indent: { left: 120 },
    border: { left: { style: BorderStyle.SINGLE, size: 18, color: "7F77DD", space: 12 } },
    children: [t("In plain English: ", { bold: true, color: "534AB7" })].concat(
      Array.isArray(text) ? text : [t(text)]
    ),
  });

const caption = (text) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 80, after: 220 },
    children: [t(text, { italics: true, size: 20 })],
  });

const figure = (file, w, h) =>
  new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 160, after: 40 },
    children: [
      new ImageRun({
        type: "png",
        data: fs.readFileSync(path.join(FIGDIR, file)),
        transformation: { width: w, height: h },
        altText: { title: file, description: file, name: file },
      }),
    ],
  });

const border = { style: BorderStyle.SINGLE, size: 1, color: "B4B2A9" };
const borders = { top: border, bottom: border, left: border, right: border };
function table(widths, header, rows) {
  const cell = (c, w, hdr) =>
    new TableCell({
      borders,
      width: { size: w, type: WidthType.DXA },
      shading: hdr ? { fill: "E8E6F8", type: ShadingType.CLEAR } : undefined,
      margins: { top: 70, bottom: 70, left: 110, right: 110 },
      children: [new Paragraph({ spacing: { line: 270, after: 0 }, children: [t(c, hdr ? { bold: true } : {})] })],
    });
  return new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    rows: [
      new TableRow({ tableHeader: true, children: header.map((c, i) => cell(c, widths[i], true)) }),
      ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, widths[i], false)) })),
    ],
  });
}
const gap = () => new Paragraph({ spacing: { after: 120 }, children: [] });
const mono = (s) => t(s, { font: "Consolas", size: 19, color: "26215C" });

// =================================================================== //
// COVER
// =================================================================== //
const cover = [
  gap(), gap(),
  center("UNDERSTANDING YOUR PROJECT", { run: { size: 46, bold: true, color: "534AB7" } }),
  center("The NotebookLM Clone, Explained in Plain English", { run: { size: 30, bold: true } }),
  gap(),
  center("What it does, how it works, and how every piece of the code fits together", {
    run: { size: 24, italics: true },
  }),
  gap(), gap(),
  figure("fig1-architecture.png", 470, 326),
  caption("Your project at a glance: the browser, the Python server, and the local AI"),
  gap(),
  center("A learning guide written for the person who built it", { run: { size: 22 } }),
  center("Project folder: C:\\Users\\srira\\manus\\notebooklm-clone", {
    run: { size: 20, font: "Consolas" },
  }),
];

const toc = [
  h1("Contents"),
  new TableOfContents("Contents", { hyperlink: true, headingStyleRange: "1-1" }),
  body("(In Word, right-click this list and choose “Update Field” to fill in the page numbers.)"),
];

// =================================================================== //
// 1. WELCOME
// =================================================================== //
const c1 = [
  h1("1. Start here: what this guide is"),
  body(
    "This guide explains the project you built — a private, offline version of Google's NotebookLM — in everyday language. No computer-science background is needed. By the end you will understand what the app does, the idea that makes it work, and what each important piece of code is doing and why."
  ),
  body("The guide is in three layers, and you can stop at whichever layer you want:"),
  bullet([t("The big picture ", { bold: true }), t("(Sections 2–4): what the app does and how its parts fit together.")]),
  bullet([t("The main idea ", { bold: true }), t("(Section 5): how a question turns into a trustworthy answer.")]),
  bullet([t("The code, explained ", { bold: true }), t("(Sections 6–7): the real code from your project, each piece followed by a plain-English explanation in a purple box.")]),
  body("Sections 8–10 then walk through a real click-by-click example, list the clever tricks that make the app special, and give you a dictionary of every technical word used."),
  body([
    t("One promise about the code boxes: ", { bold: true }),
    t("every line of code shown in this guide is taken from your actual project files. Some long parts are shortened for clarity, but nothing is made up."),
  ]),
];

// =================================================================== //
// 2. WHAT YOU BUILT
// =================================================================== //
const c2 = [
  h1("2. What you built, in one page"),
  body(
    "Imagine a very well-read study partner who has read only the documents you handed them — and nothing else. You can ask this partner any question about those documents. They answer in clear language, and after every fact they point to the exact sentence in your document where they found it. If your documents don't contain the answer, they honestly say “that's not in here” instead of guessing."
  ),
  body("That study partner is your app. Concretely, it lets you:"),
  bullet("Create notebooks, and into each one add sources — PDF files, text, or web links."),
  bullet("Ask questions and get answers that come only from those sources, with clickable numbered citations like [1] that open the exact passage."),
  bullet("Generate study material in one click: summaries, study guides, FAQs, timelines, simple explanations, and key-concept lists."),
  bullet("Select any sentence and ask the app to explain it simply or in depth."),
  bullet("Turn your sources into a podcast — a two-host audio conversation you can listen to."),
  body("And it does all of this in a special way:"),
  table(
    [2400, 6960],
    ["It is…", "…which means"],
    [
      ["Private", "Your documents and questions never leave your computer."],
      ["Free", "No subscriptions and no paid API keys. It uses a free AI model you run yourself."],
      ["Offline", "It works with no internet, except when you add a web link or use online podcast voices."],
      ["Honest", "It is built to refuse rather than invent — it won't make up facts that aren't in your sources."],
    ]
  ),
  caption("Table 2.1: The four qualities that make this project special"),
];

// =================================================================== //
// 3. THE THREE PARTS
// =================================================================== //
const c3 = [
  h1("3. The three parts of the app"),
  body(
    "Your app is made of three parts that talk to each other. Think of a restaurant: the dining room where you sit and order (the part you see), the kitchen that prepares the food (the part that does the work), and a specialist chef the kitchen calls on (the AI). All three live on your own computer."
  ),
  figure("fig1-architecture.png", 540, 375),
  caption("Figure 3.1: The browser (top), the Python server (middle), and the local helpers (bottom)"),
  h2("Part 1 — The browser: what you see and click"),
  body([
    t("This is the web page made of three files in the "), mono("static"), t(" folder. "),
    mono("index.html"), t(" is the skeleton (the three panels: Sources, Chat, Studio). "),
    mono("styles.css"), t(" is the paint and layout (colours, rounded corners, spacing). "),
    mono("app.js"), t(" is the behaviour — it reacts when you click or type, sends your request to the kitchen, and draws the reply on screen. It never thinks up answers itself; it just carries messages and shows results."),
  ]),
  h2("Part 2 — The server: the kitchen that does the work"),
  body([
    t("This is one Python file, "), mono("server.py"),
    t(". It stores your notebooks, reads your uploaded documents, searches them for the best passages, builds careful instructions for the AI, and sends back the finished answer. It is the brain of the project."),
  ]),
  h2("Part 3 — Ollama: the specialist chef (the AI)"),
  body([
    t("This is a separate free program you already run, called "), mono("Ollama"),
    t(", which runs the Llama 3.1 AI model on your computer. It is excellent at writing language but it has to be handed the right reference passages — which is exactly the kitchen's job. The server passes passages and a question to Ollama, and Ollama writes the answer."),
  ]),
];

// =================================================================== //
// 4. FILE TOUR
// =================================================================== //
const c4 = [
  h1("4. A tour of the project files"),
  body("Here is every important file and what it is for. You can open any of them in a text editor — there is nothing hidden."),
  ...code([
    "notebooklm-clone/",
    "|",
    "|-- server.py            The whole kitchen (backend) - all the Python logic",
    "|-- launcher.vbs         Starts the server quietly and opens the app window",
    "|-- run.bat              A simple way to start the server by hand",
    "|-- app.ico              The purple book icon for the desktop shortcut",
    "|",
    "|-- static/              The dining room (frontend) - what you see",
    "|   |-- index.html       The page skeleton: three panels",
    "|   |-- styles.css       The colours, fonts and layout",
    "|   |-- app.js           The browser behaviour: clicks, chat, citations",
    "|",
    "|-- data/                Created automatically while you use the app",
    "|   |-- notebooks.json   One file holding all notebooks, chats and notes",
    "|   |-- sources/         The extracted text of every document you add",
    "|   |-- audio/           The podcast audio files",
    "|",
    "|-- Micro-Project-Report.docx        Your formal college report",
    "|-- Understanding-Your-Project.docx  This guide",
  ]),
  body([
    t("The two big ones to understand are "), mono("server.py"),
    t(" (Section 6) and "), mono("static/app.js"),
    t(" (Section 7). Everything else is either supporting files or data the app writes for you."),
  ]),
];

// =================================================================== //
// 5. THE MAIN IDEA
// =================================================================== //
const c5 = [
  h1("5. The main idea: how a question becomes a trustworthy answer"),
  body(
    "Everything in this project is built around one idea, and it is worth understanding before we look at any code. The idea is called RAG, which stands for Retrieval-Augmented Generation. That sounds technical, but it is simple:"
  ),
  body([
    t("Instead of asking the AI to answer from its own memory (where it might make things up), the app first ", { }),
    t("retrieves", { bold: true }),
    t(" the most relevant passages from your documents, and only then asks the AI to "),
    t("generate", { bold: true }),
    t(" an answer using those passages. The AI is kept on a short leash — it can only talk about what you gave it."),
  ]),
  figure("fig2-ragflow.png", 540, 229),
  caption("Figure 5.1: The six steps every question goes through"),
  body("Here is each step in words:"),
  numbered([t("You ask a question ", { bold: true }), t("by typing it into the chat box.")]),
  numbered([t("The server breaks your question into important words ", { bold: true }), t("and throws away common filler words like “the” and “is”.")]),
  numbered([t("It scores every passage in your documents ", { bold: true }), t("to find which ones best match those words. This uses a classic search method called BM25 (explained in Section 6.5).")]),
  numbered([t("It takes the 8 best passages ", { bold: true }), t("and numbers them [1] to [8].")]),
  numbered([t("It sends those 8 passages plus your question to the AI ", { bold: true }), t("with a strict instruction: “answer only from these, and cite every claim.”")]),
  numbered([t("You get a cited answer. ", { bold: true }), t("Each [1] is clickable and opens the exact passage it came from.")]),
  body("That is the whole magic. The rest of the code is built to support these six steps and to add extra features (studio notes, explanations, podcasts) that reuse the same pipeline."),
];

// =================================================================== //
// 6. BACKEND CODE
// =================================================================== //
const c6 = [
  h1("6. The backend code explained (server.py)"),
  body([
    t("This section walks through "), mono("server.py"),
    t(" — the kitchen — from top to bottom. Each code box is followed by a purple “In plain English” box. Don't worry about understanding every symbol; focus on what each piece is for."),
  ]),

  h2("6.1 The setup: folders and settings"),
  ...code([
    "BASE_DIR = Path(__file__).resolve().parent",
    "DATA_DIR = BASE_DIR / \"data\"",
    "SOURCES_DIR = DATA_DIR / \"sources\"",
    "AUDIO_DIR = DATA_DIR / \"audio\"",
    "for d in (DATA_DIR, SOURCES_DIR, STATIC_DIR, AUDIO_DIR):",
    "    d.mkdir(parents=True, exist_ok=True)",
    "",
    "OLLAMA_MODEL = os.getenv(\"OLLAMA_MODEL\", \"llama3.1:latest\")",
    "CHUNK_SIZE = 1100      # target characters per passage",
    "CHUNK_OVERLAP = 180    # overlap between passages",
    "TOP_K = 8              # how many passages to send the AI",
  ]),
  explain(
    "This is the app deciding where to keep its files and remembering a few settings. It makes the data folders if they don't exist yet. It notes which AI model to use (Llama 3.1), how big each passage should be (about 1,100 characters), and how many passages to give the AI for each question (8). Changing these numbers changes how the app behaves."
  ),

  h2("6.2 The tiny “database”: just one file"),
  ...code([
    "def _load_db():",
    "    if DB_PATH.exists():",
    "        return json.loads(DB_PATH.read_text(encoding=\"utf-8\"))",
    "    return {\"notebooks\": {}}",
    "",
    "def _save_db(db):",
    "    DB_PATH.write_text(json.dumps(db, indent=2), encoding=\"utf-8\")",
  ]),
  explain([
    t("Your app doesn't use a heavy database program. It keeps everything in one text file, "),
    mono("notebooks.json"),
    t(". "), t("_load_db", { font: "Consolas", size: 19 }),
    t(" reads that file when the app starts; "),
    t("_save_db", { font: "Consolas", size: 19 }),
    t(" writes it back whenever something changes. JSON is just a tidy way of writing lists and labels as text, so you could open this file and read it yourself."),
  ]),

  h2("6.3 Tokenizing: turning text into search words"),
  ...code([
    "_STOP = set(\"the a an and or of to in is are ... must one two\".split())",
    "",
    "def tokenize(text):",
    "    return [w for w in _WORD_RE.findall(text.lower())",
    "            if w not in _STOP and len(w) > 1]",
  ]),
  explain(
    "Before the app can search, it turns text into a clean list of words: it makes everything lowercase, splits it into individual words, and throws away “stop words” — extremely common words like the, and, is that appear everywhere and so are useless for searching. What's left are the meaningful words it will match on."
  ),

  h2("6.4 Chunking: cutting documents into bite-size pieces"),
  ...code([
    "def chunk_text(text):",
    "    chunks, start = [], 0",
    "    while start < len(text):",
    "        end = min(start + CHUNK_SIZE, len(text))",
    "        # prefer to cut at a paragraph or sentence end",
    "        for sep in (\"\\n\\n\", \"\\n\", \". \", \" \"):",
    "            pos = text[start:end].rfind(sep)",
    "            if pos > CHUNK_SIZE * 0.5:",
    "                end = start + pos + len(sep)",
    "                break",
    "        chunks.append(text[start:end].strip())",
    "        start = end - CHUNK_OVERLAP   # step back to overlap",
    "    return chunks",
  ]),
  explain(
    "A 200-page book is far too big to hand the AI at once, so the app slices each document into pieces (“chunks”) of about 1,100 characters. It tries to cut at the end of a paragraph or sentence so ideas aren't chopped in half, and each piece overlaps the previous one by 180 characters so a sentence sitting on a boundary is never lost. Your uploaded book became 228 of these chunks."
  ),

  h2("6.5 BM25: finding the best passages"),
  body("This is the search engine at the heart of the app. When you ask a question, every chunk gets a score, and the highest-scoring ones win. The key code is this loop:"),
  ...code([
    "for c in chunks:                       # score every chunk",
    "    score = 0.0",
    "    for term in q_terms:               # for each question word",
    "        f = c[\"tf\"].get(term, 0)        # times it appears here",
    "        if not f: continue",
    "        idf = math.log(1 + (N - df[term] + 0.5) / (df[term] + 0.5))",
    "        score += idf * (f * (k1 + 1)) / (f + k1*(1 - b + b*dl/avgdl))",
    "    scored.append((score, c))",
    "scored.sort(reverse=True)              # best first",
  ]),
  explain(
    "This scores how well each passage matches your question, using two common-sense rules. First, a passage that contains your words more often scores higher. Second — and this is the clever part — rare words count for much more than common ones: in a book about photosynthesis, matching “chlorophyll” tells you a lot, while matching “plant” tells you almost nothing. (That rare-word bonus is the “idf” line.) The maths also gently corrects for length so long passages don't win unfairly. The passages are then sorted, best first, and the top 8 go to the AI."
  ),

  h2("6.6 Reading documents: PDFs, web pages, and links"),
  ...code([
    "def extract_pdf(raw):                 # pull text out of a PDF",
    "    reader = PdfReader(BytesIO(raw))",
    "    return \"\\n\\n\".join(p.extract_text() or \"\" for p in reader.pages)",
    "",
    "def extract_html(html):               # strip menus/ads from a web page",
    "    soup = BeautifulSoup(html, \"html.parser\")",
    "    for tag in soup([\"script\",\"style\",\"nav\",\"footer\",\"header\"]):",
    "        tag.decompose()",
    "    return soup.get_text(\"\\n\")",
  ]),
  explain(
    "Different documents need different handling. For a PDF, a helper called pypdf reads the words off each page. For a web page, a helper called BeautifulSoup downloads the page and removes the clutter — menus, ads, footers — keeping just the article text. Whatever the source, the result is plain text, which is then chunked and indexed like everything else."
  ),

  h2("6.7 Talking to the AI"),
  ...code([
    "def llm_chat(messages, temperature=0.3, max_tokens=1500):",
    "    client = OpenAI(api_key=\"ollama\", base_url=OLLAMA_BASE_URL)",
    "    resp = client.chat.completions.create(",
    "        model=OLLAMA_MODEL, messages=messages,",
    "        temperature=temperature, max_tokens=max_tokens)",
    "    return resp.choices[0].message.content",
  ]),
  explain([
    t("This is the one place the app speaks to the AI. It sends a list of messages to Ollama (running on your computer) and returns the AI's written reply. "),
    t("temperature", { font: "Consolas", size: 19 }),
    t(" controls creativity — it is kept low (0.3) for answers so the AI stays factual and calm, and a bit higher for podcasts so they sound lively."),
  ]),

  h2("6.8 The chat endpoint: where the grounding happens"),
  body("This is the most important function in the project. It ties together search, the strict instruction, and citations. First, the instruction given to the AI every time:"),
  ...code([
    "CHAT_SYSTEM = (",
    "  \"You are a meticulous research assistant. Answer the question\"",
    "  \" using ONLY the numbered source excerpts provided. Cite every\"",
    "  \" claim with inline markers like [1], [2]. If the sources do not\"",
    "  \" contain the answer, say so plainly and do not invent facts.\")",
  ]),
  explain(
    "This short paragraph is the rulebook the AI must follow on every question. It is the single most important reason your app doesn't lie: it orders the AI to use only the provided passages, to cite every claim, and to admit when the answer isn't there. In testing, this is exactly why the app refused all three “trap” questions instead of inventing answers."
  ),
  body("Then the endpoint runs the search, builds the message, calls the AI, and keeps only the citations that were actually used:"),
  ...code([
    "chunks = bm25_search(nb_id, q, allowed, k=TOP_K)   # best 8 passages",
    "context, citations = _context_block(chunks, nb)    # number them [1..8]",
    "answer = llm_chat([{\"role\":\"system\",\"content\": CHAT_SYSTEM},",
    "                   {\"role\":\"user\",  \"content\": context + question}])",
    "",
    "used = {int(n) for n in re.findall(r\"\\[(\\d+)\\]\", answer)}",
    "used_cites = [c for c in citations if c[\"n\"] in used] or citations",
  ]),
  explain(
    "Step by step: find the 8 best passages, number them, and send them with your question to the AI. When the answer comes back, the last two lines look at which citation numbers the AI actually wrote (like [1] or [3]) and keep only those, so the citation chips under the answer match what was really used. The answer and its citations are then sent back to the browser and saved."
  ),

  h2("6.9 The studio generators and the explain feature"),
  body([
    t("All the one-click tools — summary, study guide, FAQ, timeline, simple explanation, key concepts — reuse the very same pipeline. The only thing that changes is the instruction sentence. They are stored in a simple lookup table:"),
  ]),
  ...code([
    "STUDIO_PROMPTS = {",
    "  \"summary\":     \"Write a clear, structured summary...\",",
    "  \"study_guide\": \"Create a study guide with review questions...\",",
    "  \"faq\":         \"Generate the 8-10 most important Q&A...\",",
    "  \"explainer\":   \"Explain the material as if to a smart 12-year-old...\",",
    "  # ...and so on",
    "}",
  ]),
  explain(
    "Each button just picks a different instruction from this list and runs the same “gather passages, ask the AI” recipe. That's why adding a new study tool is so easy — you write one new instruction sentence. The “Explain” feature (when you select text and choose Explain or Deep dive) works the same way: your selected sentence becomes the question, and the AI explains it using matching passages from your sources."
  ),

  h2("6.10 The podcast feature"),
  body("The podcast works in three steps: write a script, then turn it into speech, then join the audio."),
  ...code([
    "# 1. Ask the AI for a two-host dialogue (every line starts ALEX: or SAM:)",
    "raw = llm_chat([...], temperature=0.7)",
    "lines = parse_podcast_script(raw)        # split into speaker + text",
    "",
    "# 2. Read each line aloud with a different voice, join into one MP3",
    "for line in lines:",
    "    voice = VOICES[line[\"speaker\"]]       # ALEX = Guy, SAM = Aria",
    "    audio = edge_tts.Communicate(line[\"text\"], voice)",
    "    blobs.append(audio_bytes)",
    "out_path.write_bytes(b\"\".join(blobs))",
  ]),
  explain(
    "First the AI writes a friendly conversation between two hosts, ALEX and SAM, about your documents. Then a text-to-speech tool reads each line aloud, giving ALEX one voice and SAM another, and all the little audio clips are glued together into one MP3 you can play. If there's no internet, the app falls back to the voices built into Windows so it still works offline."
  ),
];

// =================================================================== //
// 7. FRONTEND CODE
// =================================================================== //
const c7 = [
  h1("7. The frontend code explained (the browser)"),
  body("Now the dining room — the part you see. Three files work together."),

  h2("7.1 index.html — the skeleton"),
  body(
    "This file lays out the three panels you see: Sources on the left, Chat in the middle, Studio on the right. It doesn't contain any of your data — it's just empty rooms with labels. When the app runs, app.js fills those rooms with your notebooks, messages, and notes."
  ),

  h2("7.2 styles.css — the paint"),
  body(
    "This file decides how everything looks: the colours, the rounded corners, the spacing, what a button looks like when you hover over it, the purple citation chips. If you changed this file, the app would look different but behave exactly the same. Look and behaviour are kept separate on purpose — it keeps things tidy."
  ),

  h2("7.3 app.js — the behaviour"),
  body("This is the busy receptionist of the app. A few small but important pieces:"),

  body([t("The shortcut helpers and the messenger. ", { bold: true }), t("At the very top:")]),
  ...code([
    "const $  = (sel) => document.querySelector(sel);   // find one thing",
    "const api = {",
    "  async req(method, path, body) {",
    "    const r = await fetch(path, { method, body: JSON.stringify(body) });",
    "    if (!r.ok) throw new Error((await r.json()).detail);",
    "    return r.json();",
    "  },",
    "  get: (p)    => api.req(\"GET\", p),",
    "  post:(p, b) => api.req(\"POST\", p, b),",
    "};",
  ]),
  explain([
    t("The "), mono("$"), t(" helper is a tiny shortcut for finding things on the page. The "),
    mono("api"), t(" object is the messenger: every time the browser needs something from the server, it calls "),
    mono("api.get"), t(" or "), mono("api.post"),
    t(", which send a request and hand back the reply. If the server reports a problem, it raises a clear error. This is the bridge between the dining room and the kitchen."),
  ]),

  body([t("Remembering what you're looking at. ", { bold: true })]),
  ...code([
    "let CURRENT  = null;          // the notebook you have open",
    "let SELECTED = new Set();     // which sources are ticked",
  ]),
  explain(
    "The app keeps a couple of notes to itself: which notebook is open right now, and which sources you've ticked. When you ask a question, only the ticked sources are searched — that's how you control what the answer is based on."
  ),

  body([t("Sending a question. ", { bold: true }), t("When you press Enter, this runs:")]),
  ...code([
    "async function sendMessage() {",
    "  const q = input.value.trim();",
    "  appendMessage({ role: \"user\", content: q });   // show your question",
    "  const thinking = appendThinking();              // show the dots",
    "  const res = await api.post(`/api/notebooks/${nb.id}/chat`,",
    "                            { question: q, source_ids: [...SELECTED] });",
    "  thinking.remove();",
    "  appendMessage({ role: \"assistant\",             // show the answer",
    "                  content: res.answer, citations: res.citations });",
    "}",
  ]),
  explain(
    "This shows your question on screen, shows a little “thinking…” animation, sends the question and your ticked sources to the server, waits for the answer, removes the animation, and draws the answer with its citation chips. It's the everyday loop you use most."
  ),

  body([t("Turning [1] into a clickable chip. ", { bold: true }), t("When the answer is drawn, this finds every [n] and makes it a button:")]),
  ...code([
    "html = html.replace(/\\[(\\d+)\\]/g, (m, n) => {",
    "  const c = citations.find(x => x.n == n);",
    "  if (!c) return m;",
    "  return `<span class=\"cite\" data-n=\"${n}\">${n}</span>`;",
    "});",
  ]),
  explain(
    "As the answer is shown, the app spots every [1], [2], and so on, and turns each into a small purple chip. Clicking a chip opens the exact passage that citation points to — the “receipt” you can check. This is what makes the answers trustworthy rather than just believable."
  ),

  body([t("The floating Explain menu. ", { bold: true }), t("This watches for you selecting text:")]),
  ...code([
    "document.addEventListener(\"mouseup\", () => {",
    "  const text = window.getSelection().toString().trim();",
    "  if (text.length >= 8 && insideChatOrSource()) {",
    "     showExplainMenu();   // the 'Explain / Deep dive' bubble",
    "  }",
    "});",
  ]),
  explain(
    "Whenever you highlight a sentence in an answer or a source, the app notices and pops up a little “Explain / Deep dive” bubble next to your selection. Click it and the app explains that sentence in plain language, grounded in your sources. It's a small touch that makes the app feel alive."
  ),
];

// =================================================================== //
// 8. WORKED EXAMPLE
// =================================================================== //
const c8 = [
  h1("8. A real example, click by click"),
  body("Let's follow what happens when you ask your book a question, tracing it through all three parts of the app."),
  numbered([t("You type ", {}), t("“What was Eddie's prisoner number?”", { italics: true }), t(" and press Enter.")]),
  numbered([t("app.js (browser) ", { bold: true }), t("shows your question, shows the thinking dots, and sends the question plus your ticked sources to the server.")]),
  numbered([t("server.py (kitchen) ", { bold: true }), t("breaks the question into words (eddie, prisoner, number), and BM25 scores all 228 chunks of the book.")]),
  numbered([t("The server takes the 8 best chunks, ", { bold: true }), t("numbers them [1]–[8], and sends them to Ollama with the strict “answer only from these” instruction.")]),
  numbered([t("Ollama (the AI) ", { bold: true }), t("reads the passages and writes: “Eddie's number was 172338 [1].”")]),
  numbered([t("The server keeps citation [1], ", { bold: true }), t("saves the exchange to notebooks.json, and sends the answer back.")]),
  numbered([t("app.js shows the answer, ", { bold: true }), t("turns [1] into a purple chip, and removes the thinking dots. You click [1] and see the exact sentence from the book.")]),
  body("Total time: a fraction of a second for the search, and a few seconds for the AI to write — all on your own machine, with nothing sent to the internet."),
];

// =================================================================== //
// 9. CLEVER TRICKS
// =================================================================== //
const c9 = [
  h1("9. The clever tricks, and why they matter"),
  h2("Why it doesn't lie"),
  body(
    "Two things work together. The app only ever shows the AI passages from your documents (never the whole internet), and the strict instruction orders it to answer only from those passages and to admit when the answer isn't there. So when you ask something your documents don't cover, it says so instead of guessing. Your own testing proved this: it refused all three trick questions."
  ),
  h2("Why it's private"),
  body(
    "Every part runs on your computer: the web page, the Python server, and the Ollama AI. Your documents are saved as plain files in the data folder, and your questions go only as far as your own machine. The only time anything leaves is if you choose to add a web link, or use the online podcast voices."
  ),
  h2("Why it's free"),
  body(
    "Most AI apps charge because they run big models on expensive servers. Yours uses Ollama to run a capable model (Llama 3.1) on your own hardware, and the search (BM25) is plain maths that needs no AI at all. No servers, no keys, no bills."
  ),
  h2("Why it's fast to search"),
  body(
    "When the app starts, it pre-counts the words in every chunk. So at question time it only has to do a little arithmetic, which is why finding passages feels instant. The only slow part is the AI writing the answer — and that's the AI's speed, not your app's."
  ),
];

// =================================================================== //
// 10. GLOSSARY
// =================================================================== //
const c10 = [
  h1("10. Mini-dictionary of every technical word"),
  table(
    [2300, 7060],
    ["Word", "Plain meaning"],
    [
      ["RAG", "Retrieval-Augmented Generation. Find relevant passages first, then let the AI answer using only them. The core idea of the app."],
      ["LLM", "Large Language Model. The AI (Llama 3.1) that reads and writes language."],
      ["Ollama", "The free program that runs the AI model on your own computer."],
      ["BM25", "A classic search formula that scores how well a passage matches your words, rewarding rare words."],
      ["Chunk", "A small piece of a document (about 1,100 characters) that the app searches over."],
      ["Token / tokenize", "Breaking text into individual words for searching, and dropping common filler words."],
      ["Stop words", "Extremely common words (the, is, and) that are ignored during search."],
      ["Citation", "A numbered marker like [1] that links a claim to the exact source passage."],
      ["Grounding", "Forcing the AI to answer only from supplied passages, not its own memory."],
      ["Hallucination", "When an AI confidently invents a fact that isn't true. This app is built to avoid it."],
      ["FastAPI", "The Python toolkit used to build the server and its web addresses (endpoints)."],
      ["Endpoint", "A web address on the server that does one job, e.g. /chat answers a question."],
      ["JSON", "A tidy way of writing data (lists and labels) as plain text. Used for storage and messages."],
      ["Frontend / Backend", "Frontend = the part you see (browser). Backend = the part that does the work (server)."],
      ["fetch", "The browser command app.js uses to send a request to the server."],
      ["async / await", "A way for the app to wait for a slow job (like the AI) without freezing."],
      ["TTS", "Text-to-Speech: turning written text into a spoken voice, used for the podcast."],
    ]
  ),
  caption("Table 10.1: Every technical term used in this guide"),
];

// =================================================================== //
// 11. CHANGE IT YOURSELF
// =================================================================== //
const c11 = [
  h1("11. Try changing it yourself"),
  body("The safest and most rewarding way to learn this code is to make small changes and see what happens. Here are three good first edits, from easiest to boldest:"),
  h2("Easy: reword a study tool"),
  body([
    t("Open "), mono("server.py"), t(" and find "), mono("STUDIO_PROMPTS"),
    t(". Change the wording of, say, the "), mono("summary"),
    t(" instruction (for example, ask it to add an emoji to each point). Save, restart the app, and click Summary — it obeys your new words. This teaches the big lesson: the buttons are just instructions to the AI."),
  ]),
  h2("Medium: give the AI more passages"),
  body([
    t("Near the top of "), mono("server.py"), t(", change "), mono("TOP_K = 8"),
    t(" to "), mono("TOP_K = 12"), t(". Now the AI sees 12 passages per question instead of 8 — sometimes more thorough, sometimes noisier. Try a few questions and judge for yourself."),
  ]),
  h2("Bold: switch to the smarter model"),
  body([
    t("You already have a stronger model ("), mono("llama3.1:70b"),
    t(") on your computer. Start the app with the setting "),
    mono("OLLAMA_MODEL=llama3.1:70b"),
    t(" and answers become more careful (especially their citations), though slower. This is the single biggest quality upgrade available to you."),
  ]),
  gap(),
  body([
    t("Remember the golden rule of learning code: ", { bold: true }),
    t("change one small thing, run it, and see what happened. If it breaks, undo and try again. Nothing here can harm your computer, and every experiment teaches you something."),
  ]),
  gap(),
  center("— End of guide —", { run: { italics: true, color: "534AB7", size: 24 } }),
];

// =================================================================== //
// DOCUMENT
// =================================================================== //
const footer = new Footer({
  children: [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [
        t("Understanding Your Project — NotebookLM Clone     ·     ", { size: 18, color: "888780" }),
        new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "888780" }),
      ],
    }),
  ],
});

const pageProps = {
  size: { width: 12240, height: 15840 }, // US Letter
  margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
};

const doc = new Document({
  styles: {
    default: { document: { run: { font: "Arial", size: 23 } } },
    paragraphStyles: [
      {
        id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 34, bold: true, color: "534AB7", font: "Arial" },
        paragraph: { spacing: { before: 280, after: 240 }, outlineLevel: 0 },
      },
      {
        id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
        run: { size: 27, bold: true, color: "26215C", font: "Arial" },
        paragraph: { spacing: { before: 220, after: 120 }, outlineLevel: 1 },
      },
    ],
  },
  numbering: {
    config: [
      {
        reference: "g-bullets",
        levels: [{ level: 0, format: LevelFormat.BULLET, text: "•", alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 600, hanging: 300 } } } }],
      },
      {
        reference: "g-steps",
        levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: 600, hanging: 300 } } } }],
      },
    ],
  },
  sections: [
    {
      properties: { page: { ...pageProps, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      footers: { default: footer },
      children: [
        ...cover,
        ...toc,
        ...c1, ...c2, ...c3, ...c4, ...c5, ...c6, ...c7, ...c8, ...c9, ...c10, ...c11,
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(OUT, buf);
  console.log("Guide written:", OUT, `(${Math.round(buf.length / 1024)} KB)`);
});
