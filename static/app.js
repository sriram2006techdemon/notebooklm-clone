// ===================== NotebookLM (local) frontend =====================
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

const api = {
  async req(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) {
      opt.headers["Content-Type"] = "application/json";
      opt.body = JSON.stringify(body);
    }
    const r = await fetch(path, opt);
    if (!r.ok) {
      let msg = r.statusText;
      try { msg = (await r.json()).detail || msg; } catch {}
      throw new Error(msg);
    }
    return r.status === 204 ? null : r.json();
  },
  get: (p) => api.req("GET", p),
  post: (p, b) => api.req("POST", p, b),
  patch: (p, b) => api.req("PATCH", p, b),
  del: (p) => api.req("DELETE", p),
};

let CURRENT = null;            // current notebook object
let SELECTED = new Set();      // selected source ids
let VIEWED_SOURCE_ID = null;   // source shown in the viewer (grounds viewer selections)

// ---------- helpers ----------
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add("hidden"), 2600);
}

function timeAgo(ts) {
  const s = Date.now() / 1000 - ts;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

const ICONS = { file: "📄", text: "📝", url: "🔗", youtube: "▶️" };

// Escape untrusted values before interpolating into innerHTML.
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Minimal, safe-ish markdown -> HTML with [n] citation chips.
function renderMarkdown(md, citations = []) {
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // pull fenced code out first
  const codeBlocks = [];
  md = md.replace(/```(\w*)\n([\s\S]*?)```/g, (_, lang, code) => {
    codeBlocks.push(`<pre><code>${esc(code)}</code></pre>`);
    return ` CODE${codeBlocks.length - 1} `;
  });
  let html = esc(md);
  // headings
  html = html.replace(/^### (.*)$/gm, "<h3>$1</h3>")
             .replace(/^## (.*)$/gm, "<h2>$1</h2>")
             .replace(/^# (.*)$/gm, "<h2>$1</h2>");
  // bold / italic / inline code
  html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
             .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
             .replace(/`([^`]+)`/g, "<code>$1</code>");
  // lists
  html = html.replace(/^(\s*)[-*] (.*)$/gm, "$1<li>$2</li>")
             .replace(/^(\s*)\d+\. (.*)$/gm, "$1<li>$2</li>");
  html = html.replace(/(<li>[\s\S]*?<\/li>)(?!\s*<li>)/g, (m) => `<ul>${m}</ul>`);
  html = html.replace(/<\/ul>\s*<ul>/g, "");
  // citations [n]
  html = html.replace(/\[(\d+)\]/g, (m, n) => {
    const c = citations.find((x) => x.n == n);
    if (!c) return m;
    return `<span class="cite" data-n="${n}" title="${(c.source_title || "").replace(/"/g, "")}">${n}</span>`;
  });
  // paragraphs
  html = html.split(/\n{2,}/).map((blk) => {
    if (/^\s*<(h[123]|ul|pre|li)/.test(blk.trim())) return blk;
    return `<p>${blk.replace(/\n/g, "<br>")}</p>`;
  }).join("\n");
  html = html.replace(/ CODE(\d+) /g, (_, i) => codeBlocks[+i]);
  return html;
}

// ===================== HOME =====================
async function loadHome() {
  const list = await api.get("/api/notebooks");
  const grid = $("#notebookGrid");
  $$(".nb-card:not(.new)", grid).forEach((e) => e.remove());
  const newBtn = $("#newNotebook");
  for (const nb of list) {
    const card = document.createElement("button");
    card.className = "nb-card";
    card.innerHTML = `
      <div class="nb-emoji">${escapeHtml(nb.emoji)}</div>
      <div class="nb-name">${escapeHtml(nb.title)}</div>
      <div class="nb-meta">${nb.n_sources} source${nb.n_sources === 1 ? "" : "s"} · ${timeAgo(nb.updated)}</div>`;
    card.onclick = () => openNotebook(nb.id);
    grid.insertBefore(card, newBtn);
  }
}

$("#newNotebook").onclick = async () => {
  const nb = await api.post("/api/notebooks", { title: "Untitled notebook", emoji: "📓" });
  openNotebook(nb.id);
};

// ===================== OPEN NOTEBOOK =====================
async function openNotebook(id) {
  CURRENT = await api.get(`/api/notebooks/${id}`);
  SELECTED = new Set(CURRENT.sources.map((s) => s.id));
  $("#home").classList.add("hidden");
  $("#workspace").classList.remove("hidden");
  $("#wsEmoji").textContent = CURRENT.emoji;
  $("#wsTitle").value = CURRENT.title;
  renderSources();
  renderChat();
  renderNotes();
}

$("#backHome").onclick = () => {
  $("#workspace").classList.add("hidden");
  $("#home").classList.remove("hidden");
  CURRENT = null;
  loadHome();
};

$("#wsTitle").onchange = async (e) => {
  await api.patch(`/api/notebooks/${CURRENT.id}`, { title: e.target.value });
  CURRENT.title = e.target.value;
};

$("#deleteNotebook").onclick = async () => {
  if (!confirm("Delete this notebook and all its sources?")) return;
  await api.del(`/api/notebooks/${CURRENT.id}`);
  $("#backHome").click();
};

// ===================== SOURCES =====================
function renderSources() {
  const list = $("#sourceList");
  list.innerHTML = "";
  $("#sourcesEmpty").classList.toggle("hidden", CURRENT.sources.length > 0);
  for (const s of CURRENT.sources) {
    const row = document.createElement("div");
    row.className = "source-item";
    row.innerHTML = `
      <input type="checkbox" ${SELECTED.has(s.id) ? "checked" : ""} />
      <span class="s-icon">${ICONS[s.type] || "📄"}</span>
      <div class="s-main">
        <div class="s-title" title="${escapeHtml(s.title)}">${escapeHtml(s.title)}</div>
        <div class="s-sub">${s.n_chunks} chunk${s.n_chunks === 1 ? "" : "s"} · ${(s.char_count / 1000).toFixed(1)}k chars</div>
      </div>
      <button class="s-del" title="Remove">✕</button>`;
    const cb = $("input", row);
    cb.onchange = () => {
      cb.checked ? SELECTED.add(s.id) : SELECTED.delete(s.id);
      syncSelectAll();
    };
    $(".s-title", row).onclick = () => viewSource(s);
    $(".s-del", row).onclick = async () => {
      if (!confirm(`Remove "${s.title}"?`)) return;
      await api.del(`/api/notebooks/${CURRENT.id}/sources/${s.id}`);
      CURRENT.sources = CURRENT.sources.filter((x) => x.id !== s.id);
      SELECTED.delete(s.id);
      renderSources();
      renderChat();
    };
    list.appendChild(row);
  }
  syncSelectAll();
  updateChatState();
}

function syncSelectAll() {
  const all = $("#selectAll");
  const n = CURRENT.sources.length;
  all.checked = n > 0 && SELECTED.size === n;
  all.indeterminate = SELECTED.size > 0 && SELECTED.size < n;
}

$("#selectAll").onchange = (e) => {
  SELECTED = e.target.checked ? new Set(CURRENT.sources.map((s) => s.id)) : new Set();
  renderSources();
};

async function viewSource(s) {
  const { text } = await api.get(`/api/notebooks/${CURRENT.id}/sources/${s.id}/text`);
  VIEWED_SOURCE_ID = s.id;
  $("#viewerTitle").textContent = s.title;
  const actions = $("#viewerActions");
  actions.innerHTML = "";
  const btn = document.createElement("button");
  btn.className = "viewer-explain";
  btn.textContent = "💡 Explain this source";
  btn.onclick = async () => {
    const nb = CURRENT;
    btn.disabled = true;
    btn.textContent = "Generating…";
    try {
      const note = await api.post(`/api/notebooks/${nb.id}/studio`, {
        kind: "explainer",
        source_ids: [s.id],
      });
      if (CURRENT !== nb) { toast("Explanation saved to that notebook's notes"); return; }
      CURRENT.notes.unshift(note);
      renderNotes();
      openNote(note);
      toast("Explanation saved to notes");
    } catch (e) {
      toast(e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = "💡 Explain this source";
    }
  };
  actions.appendChild(btn);

  const pdfBtn = document.createElement("button");
  pdfBtn.className = "viewer-explain";
  pdfBtn.textContent = "⬇ PDF";
  pdfBtn.title = "Download this source as a PDF";
  pdfBtn.onclick = () => {
    const a = document.createElement("a");
    a.href = `/api/notebooks/${CURRENT.id}/sources/${s.id}/pdf`;
    a.download = (s.title || "source") + ".pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast("Downloading PDF…");
  };
  actions.appendChild(pdfBtn);

  const taBtn = document.createElement("button");
  taBtn.className = "viewer-explain";
  taBtn.textContent = "⬇ தமிழ் PDF";
  taBtn.title = "Translate this source to Tamil and download as PDF (slower)";
  taBtn.onclick = async () => {
    const orig = taBtn.textContent;
    taBtn.disabled = true;
    taBtn.textContent = "Translating…";
    toast("Translating to Tamil — this can take a while on the local model");
    try {
      const r = await fetch(`/api/notebooks/${CURRENT.id}/sources/${s.id}/pdf?lang=ta`);
      if (!r.ok) {
        let m = "Translation failed";
        try { m = (await r.json()).detail || m; } catch {}
        throw new Error(m);
      }
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = (s.title || "source") + " (Tamil).pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(a.href);
      toast("Tamil PDF downloaded");
    } catch (e) {
      toast(e.message);
    } finally {
      taBtn.disabled = false;
      taBtn.textContent = orig;
    }
  };
  actions.appendChild(taBtn);

  $("#viewerBody").innerHTML = `<div class="src-snippet">${escapeHtml(text)}</div>`;
  $("#viewer").classList.remove("hidden");
}

// ===================== CHAT =====================
// Snapshot the welcome card at load: renderChat wipes #chatScroll (which contains
// the original #chatWelcome), so cloning must come from this detached template.
const WELCOME_TEMPLATE = $("#chatWelcome").cloneNode(true);

function renderChat() {
  const scroll = $("#chatScroll");
  scroll.innerHTML = "";
  if (!CURRENT.messages.length) {
    scroll.appendChild(WELCOME_TEMPLATE.cloneNode(true));
    updateChatState();
    return;
  }
  for (const m of CURRENT.messages) appendMessage(m, false);
  scroll.scrollTop = scroll.scrollHeight;
}

function updateChatState() {
  const has = CURRENT && CURRENT.sources.length > 0;
  const welcome = $("#chatWelcome", $("#chatScroll")) || $("#chatWelcome");
  if (welcome) {
    $("#welcomeTitle", welcome).textContent = has
      ? "Ask anything about your sources"
      : "Add a source to get started";
  }
  $("#sendBtn").disabled = !has;
  $("#chatInput").disabled = !has;
  $$(".studio-btn").forEach((b) => (b.disabled = !has));
  if (has && (!CURRENT.messages || !CURRENT.messages.length)) loadSuggestions();
}

async function loadSuggestions() {
  const box = $("#suggestions", $("#chatScroll")) || $("#suggestions");
  if (!box) return;
  box.innerHTML = `<div class="muted" style="font-size:13px">Thinking of good questions…</div>`;
  try {
    const { questions } = await api.post(`/api/notebooks/${CURRENT.id}/suggest`);
    box.innerHTML = "";
    for (const q of questions) {
      const b = document.createElement("button");
      b.className = "suggestion";
      b.textContent = q;
      b.onclick = () => { $("#chatInput").value = q; sendMessage(); };
      box.appendChild(b);
    }
  } catch {
    box.innerHTML = "";
  }
}

function appendMessage(m, scroll = true) {
  const wrap = document.createElement("div");
  wrap.className = `msg ${m.role}`;
  if (m.role === "user") {
    wrap.innerHTML = `<div class="bubble"></div>`;
    $(".bubble", wrap).textContent = m.content;
  } else {
    wrap.innerHTML = `
      <div class="who">✨ NotebookLM</div>
      <div class="bubble">${renderMarkdown(m.content, m.citations || [])}</div>`;
    const cites = m.citations || [];
    if (cites.length) {
      const foot = document.createElement("div");
      foot.className = "cite-foot";
      cites.forEach((c) => {
        const chip = document.createElement("span");
        chip.className = "cite-chip";
        chip.textContent = `${c.n}· ${c.source_title}`;
        chip.onclick = () => showCitation(c);
        foot.appendChild(chip);
      });
      $(".bubble", wrap).appendChild(foot);
    }
    // save-as-note
    const act = document.createElement("div");
    act.className = "msg-actions";
    const sv = document.createElement("button");
    sv.className = "save-note";
    sv.textContent = "📌 Save to notes";
    sv.onclick = async () => {
      const nb = CURRENT;
      if (!nb) return;
      await api.post(`/api/notebooks/${nb.id}/notes`, {
        title: "Saved answer",
        content: m.content,
      });
      toast("Saved to notes");
      const fresh = await api.get(`/api/notebooks/${nb.id}`);
      if (CURRENT !== nb) return;
      CURRENT.notes = fresh.notes;
      renderNotes();
    };
    act.appendChild(sv);
    wrap.appendChild(act);
    // wire citation chips in body
    $$(".cite", wrap).forEach((el) => {
      const c = cites.find((x) => x.n == el.dataset.n);
      if (c) el.onclick = () => showCitation(c);
    });
  }
  $("#chatScroll").appendChild(wrap);
  if (scroll) $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
  return wrap;
}

function showCitation(c) {
  VIEWED_SOURCE_ID = c.source_id || null;
  $("#viewerTitle").textContent = `[${c.n}] ${c.source_title}`;
  $("#viewerActions").innerHTML = "";
  $("#viewerBody").innerHTML = `<div class="src-snippet">${escapeHtml(c.snippet)}…</div>`;
  $("#viewer").classList.remove("hidden");
}

function appendThinking() {
  const el = document.createElement("div");
  el.className = "msg assistant";
  el.innerHTML = `<div class="who">✨ NotebookLM</div><div class="bubble"><span class="typing"><span></span><span></span><span></span></span></div>`;
  $("#chatScroll").appendChild(el);
  $("#chatScroll").scrollTop = $("#chatScroll").scrollHeight;
  return el;
}

async function sendMessage() {
  const inp = $("#chatInput");
  const q = inp.value.trim();
  if (!q || !CURRENT.sources.length) return;
  if (!SELECTED.size) { toast("Select at least one source"); return; }

  // clear welcome if present
  const w = $("#chatWelcome", $("#chatScroll"));
  if (w) w.remove();

  inp.value = "";
  inp.style.height = "auto";
  appendMessage({ role: "user", content: q });

  const nb = CURRENT;
  const thinking = appendThinking();

  try {
    const res = await api.post(`/api/notebooks/${nb.id}/chat`, {
      question: q,
      source_ids: [...SELECTED],
    });
    if (CURRENT !== nb) return; // user switched notebooks; server already saved it
    thinking.remove();
    appendMessage({ role: "assistant", content: res.answer, citations: res.citations });
    CURRENT.messages.push({ role: "user", content: q });
    CURRENT.messages.push({ role: "assistant", content: res.answer, citations: res.citations });
  } catch (e) {
    if (CURRENT !== nb) return;
    thinking.remove();
    appendMessage({ role: "assistant", content: `⚠️ ${e.message}` });
  }
}

$("#sendBtn").onclick = sendMessage;
$("#chatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
});
$("#chatInput").addEventListener("input", (e) => {
  e.target.style.height = "auto";
  e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px";
});

// ===================== STUDIO =====================
$$(".studio-btn").forEach((btn) => {
  btn.onclick = async () => {
    if (!SELECTED.size) { toast("Select at least one source"); return; }
    const kind = btn.dataset.kind;
    const label = btn.textContent;
    btn.disabled = true;
    btn.dataset.label = label;
    btn.textContent = "Generating…";
    if (kind === "podcast") toast("Recording your podcast — this can take a few minutes");
    const nb = CURRENT;
    try {
      const url = kind === "podcast"
        ? `/api/notebooks/${nb.id}/podcast`
        : `/api/notebooks/${nb.id}/studio`;
      const payload = kind === "podcast"
        ? { source_ids: [...SELECTED], language: ($("#podcastLang") || {}).value || "en" }
        : { kind, source_ids: [...SELECTED] };
      const note = await api.post(url, payload);
      if (CURRENT !== nb) { toast("Note saved to that notebook"); return; }
      CURRENT.notes.unshift(note);
      renderNotes();
      openNote(note);
    } catch (e) {
      toast(e.message);
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  };
});

function renderNotes() {
  const list = $("#notesList");
  list.innerHTML = "";
  $("#notesEmpty").classList.toggle("hidden", CURRENT.notes.length > 0);
  for (const n of CURRENT.notes) {
    const card = document.createElement("div");
    card.className = "note-card";
    const preview = n.content.replace(/[#*`>\-]/g, "").slice(0, 160);
    card.innerHTML = `
      <div class="n-head">
        <div class="n-title">${escapeHtml(n.title)}</div>
        <button class="n-del" title="Delete">🗑</button>
      </div>
      <div class="n-preview">${escapeHtml(preview)}…</div>`;
    $(".n-title", card).onclick = () => openNote(n);
    $(".n-preview", card).onclick = () => openNote(n);
    $(".n-del", card).onclick = async () => {
      await api.del(`/api/notebooks/${CURRENT.id}/notes/${n.id}`);
      CURRENT.notes = CURRENT.notes.filter((x) => x.id !== n.id);
      renderNotes();
    };
    list.appendChild(card);
  }
}

function openNote(n) {
  VIEWED_SOURCE_ID = null;
  $("#viewerTitle").textContent = n.title;
  $("#viewerActions").innerHTML = "";
  const audioHtml = n.kind === "podcast" && n.audio
    ? `<audio class="note-audio" controls src="/api/notebooks/${CURRENT.id}/notes/${n.id}/audio"></audio>`
    : "";
  $("#viewerBody").innerHTML = `${audioHtml}<div class="bubble">${renderMarkdown(n.content, n.citations || [])}</div>`;
  $$(".cite", $("#viewerBody")).forEach((el) => {
    const c = (n.citations || []).find((x) => x.n == el.dataset.n);
    if (c) el.onclick = () => showCitation(c);
  });
  $("#viewer").classList.remove("hidden");
}

// ===================== EXPLAIN SELECTION =====================
const explainMenu = document.createElement("div");
explainMenu.id = "explainMenu";
explainMenu.className = "explain-menu hidden";
explainMenu.innerHTML = `
  <button data-mode="simple">💡 Explain</button>
  <button data-mode="deep">🔬 Deep dive</button>`;
document.body.appendChild(explainMenu);

let pendingSelection = "";
let pendingFromViewer = false;

function hideExplainMenu() { explainMenu.classList.add("hidden"); }

// Hide as soon as a new press starts anywhere outside the menu, so a second
// selection drag released over the (old) menu can't fire with stale text.
document.addEventListener("mousedown", (e) => {
  if (!explainMenu.contains(e.target)) hideExplainMenu();
});

document.addEventListener("mouseup", (e) => {
  if (explainMenu.contains(e.target)) return;
  setTimeout(() => {
    const sel = window.getSelection();
    const text = sel ? sel.toString().trim() : "";
    if (!CURRENT || !text || text.length < 8) { hideExplainMenu(); return; }
    const node = sel.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!el) { hideExplainMenu(); return; }
    const inViewer = !!el.closest("#viewerBody");
    if (!inViewer && !el.closest("#chatScroll")) { hideExplainMenu(); return; }
    pendingSelection = text.slice(0, 1500);
    pendingFromViewer = inViewer;
    let rect;
    try { rect = sel.getRangeAt(0).getBoundingClientRect(); } catch { hideExplainMenu(); return; }
    explainMenu.style.top = Math.max(8, rect.top - 46) + "px";
    explainMenu.style.left = Math.max(8, Math.min(window.innerWidth - 200, rect.left + rect.width / 2 - 90)) + "px";
    explainMenu.classList.remove("hidden");
  }, 10);
});
document.addEventListener("scroll", hideExplainMenu, true);

$$("button", explainMenu).forEach((b) => {
  b.onclick = () => {
    const t = pendingSelection;
    const ids = pendingFromViewer && VIEWED_SOURCE_ID ? [VIEWED_SOURCE_ID] : null;
    hideExplainMenu();
    explainText(t, b.dataset.mode, ids);
  };
});

async function explainText(text, mode = "simple", sourceIds = null) {
  if (!CURRENT || !text) return;
  if (!CURRENT.sources.length) { toast("Add a source first"); return; }
  // Selections made inside the source viewer pass that source's id explicitly,
  // so they stay grounded in the source on screen even if it's unchecked.
  const ids = sourceIds && sourceIds.length ? sourceIds : [...SELECTED];
  if (!ids.length) { toast("Select at least one source"); return; }
  const sel = window.getSelection();
  if (sel) sel.removeAllRanges();
  $("#viewer").classList.add("hidden"); // selection may have come from the source viewer

  const w = $("#chatWelcome", $("#chatScroll"));
  if (w) w.remove();

  const snippet = text.length > 160 ? text.slice(0, 160) + "…" : text;
  const label = (mode === "deep" ? "🔬 Deep dive: " : "💡 Explain: ") + `"${snippet}"`;
  appendMessage({ role: "user", content: label });

  const nb = CURRENT;
  const thinking = appendThinking();
  try {
    const res = await api.post(`/api/notebooks/${nb.id}/explain`, {
      text,
      mode,
      source_ids: ids,
    });
    if (CURRENT !== nb) return; // user switched notebooks; server already saved it
    thinking.remove();
    appendMessage({ role: "assistant", content: res.answer, citations: res.citations });
    CURRENT.messages.push({ role: "user", content: res.label || label });
    CURRENT.messages.push({ role: "assistant", content: res.answer, citations: res.citations });
  } catch (e) {
    if (CURRENT !== nb) return;
    thinking.remove();
    appendMessage({ role: "assistant", content: `⚠️ ${e.message}` });
  }
}

// ===================== ADD SOURCE MODAL =====================
function openModal() {
  $("#sourceModal").classList.remove("hidden");
  $("#modalStatus").textContent = "";
}
function closeModal() { $("#sourceModal").classList.add("hidden"); }
$("#addSourceBtn").onclick = openModal;
$("#closeModal").onclick = closeModal;
$("#sourceModal").onclick = (e) => { if (e.target.id === "sourceModal") closeModal(); };

$$(".tab").forEach((t) => {
  t.onclick = () => {
    $$(".tab").forEach((x) => x.classList.remove("active"));
    $$(".tab-pane").forEach((x) => x.classList.remove("active"));
    t.classList.add("active");
    $(`.tab-pane[data-pane="${t.dataset.tab}"]`).classList.add("active");
  };
});

async function afterSourceAdded() {
  const fresh = await api.get(`/api/notebooks/${CURRENT.id}`);
  CURRENT = fresh;
  // newly added sources -> auto select them
  SELECTED = new Set(CURRENT.sources.map((s) => s.id));
  renderSources();
  renderChat();
}

// file upload
const dropZone = $("#dropZone");
const fileInput = $("#fileInput");
$(".link", dropZone).onclick = () => fileInput.click();
dropZone.onclick = (e) => { if (e.target === dropZone || e.target.tagName === "P") fileInput.click(); };
fileInput.onchange = () => uploadFiles(fileInput.files);
["dragover", "dragenter"].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.add("drag"); }));
["dragleave", "drop"].forEach((ev) =>
  dropZone.addEventListener(ev, (e) => { e.preventDefault(); dropZone.classList.remove("drag"); }));
dropZone.addEventListener("drop", (e) => uploadFiles(e.dataTransfer.files));

async function uploadFiles(files) {
  if (!files || !files.length) return;
  $("#modalStatus").textContent = `Uploading & indexing ${files.length} file(s)…`;
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  try {
    const r = await fetch(`/api/notebooks/${CURRENT.id}/sources/upload`, { method: "POST", body: fd });
    if (!r.ok) throw new Error((await r.json()).detail || "Upload failed");
    await afterSourceAdded();
    closeModal();
    toast("Source added");
  } catch (e) {
    $("#modalStatus").textContent = "⚠️ " + e.message;
  }
  fileInput.value = "";
}

$("#addTextBtn").onclick = async () => {
  const text = $("#textBody").value.trim();
  if (!text) { $("#modalStatus").textContent = "Paste some text first."; return; }
  $("#modalStatus").textContent = "Indexing…";
  try {
    await api.post(`/api/notebooks/${CURRENT.id}/sources/text`, {
      title: $("#textTitle").value.trim() || "Pasted text",
      text,
    });
    $("#textBody").value = ""; $("#textTitle").value = "";
    await afterSourceAdded();
    closeModal();
    toast("Source added");
  } catch (e) { $("#modalStatus").textContent = "⚠️ " + e.message; }
};

$("#addUrlBtn").onclick = async () => {
  const url = $("#urlInput").value.trim();
  if (!url) { $("#modalStatus").textContent = "Enter a URL."; return; }
  $("#modalStatus").textContent = "Fetching & indexing…";
  try {
    await api.post(`/api/notebooks/${CURRENT.id}/sources/url`, { url });
    $("#urlInput").value = "";
    await afterSourceAdded();
    closeModal();
    toast("Source added");
  } catch (e) { $("#modalStatus").textContent = "⚠️ " + e.message; }
};

$("#addYtBtn").onclick = async () => {
  const url = $("#ytInput").value.trim();
  if (!url) { $("#modalStatus").textContent = "Paste a YouTube link."; return; }
  $("#modalStatus").textContent = "Fetching the video transcript…";
  try {
    await api.post(`/api/notebooks/${CURRENT.id}/sources/youtube`, { url });
    $("#ytInput").value = "";
    await afterSourceAdded();
    closeModal();
    toast("Video transcript added");
  } catch (e) { $("#modalStatus").textContent = "⚠️ " + e.message; }
};

$("#ytSlidesBtn").onclick = async () => {
  const url = $("#ytInput").value.trim();
  if (!url) { $("#modalStatus").textContent = "Paste a YouTube link."; return; }
  const btn = $("#ytSlidesBtn");
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Working… (downloading video)";
  $("#modalStatus").textContent = "Downloading the video and detecting slides — this can take a minute or two…";
  try {
    const r = await fetch(`/api/youtube-slides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!r.ok) {
      let m = "Could not extract slides";
      try { m = (await r.json()).detail || m; } catch {}
      throw new Error(m);
    }
    const n = r.headers.get("X-Slide-Count");
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "slides.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(a.href);
    $("#modalStatus").textContent = `Done — ${n || ""} slides exported to PDF.`;
    toast("Slides PDF downloaded");
  } catch (e) {
    $("#modalStatus").textContent = "⚠️ " + e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = orig;
  }
};

// viewer
$("#closeViewer").onclick = () => $("#viewer").classList.add("hidden");
$("#viewer").onclick = (e) => { if (e.target.id === "viewer") $("#viewer").classList.add("hidden"); };

// ===================== INIT =====================
loadHome();
