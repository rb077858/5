// panel.js - החלונית של התוסף
// שתי אפשרויות: הורדת קובץ בשביל Gemini, או הסבר ותשובה לכל שאלה בעמוד (Gemini, Groq, OpenAI או Claude).
// התוסף רק קורא את העמוד. הוא לא ממלא תשובות ולא לוחץ על כפתורים ביחידה.

// פרומפט שמבקש מ-Gemini תשובה בפורמט קבוע, כדי שאפשר יהיה להדביק אותה חזרה בתוסף
const ANSWERS_PROMPT = `צירפתי קובץ שחולץ מיחידת לימוד דיגיטלית, עם העמודים שלה. מצא את כל השאלות והתרגילים בכל העמודים ופתור אותם.
כתוב את התשובה רק בפורמט הזה, בלי שום טקסט לפני או אחרי, כי אני מדביק אותה בתוכנה שקוראת אותה:

עמוד: <מספר או כותרת העמוד>
שאלה: <מספר השאלה>. <נוסח השאלה בקצרה>
הסבר: <הסבר קצר של הדרך לפתרון>
תשובה: <התשובה הנכונה. בשאלה אמריקאית: נוסח האפשרות הנכונה>

כללים:
- שורת "עמוד:" רק כשמתחיל עמוד חדש, ואחריה כל השאלות של העמוד.
- כל שדה בשורה אחת, ושורה ריקה בין שאלה לשאלה.
- בלי כוכביות, בלי טבלאות, בלי כותרות ובלי בלוק קוד.
- אל תדלג על אף שאלה, ואל תמציא שאלות שלא מופיעות בקובץ.`;

const GEMINI_PROMPT =
  "היי Gemini! צירפתי קובץ שחולץ מתוך יחידת לימוד דיגיטלית. אנא סכם עבורי את כל הנושאים המרכזיים, " +
  "הצג את החומר בצורה מסודרת וברורה, ובדוק האם הפתרונות או התשובות שמופיעים בקובץ נכונים. " +
  "אם יש טעויות, שאלות פתוחות שצריך לפתור או הסברים שכדאי להרחיב לקראת מבחן – פרט אותם בצורה ידידותית.";

const $ = (id) => document.getElementById(id);

function setStatus(text, kind = "") {
  $("status").textContent = text;
  $("status").className = kind;
}

// ---------- חילוץ התוכן מכל המסגרות בלשונית ----------

// הפונקציה הזו רצה בתוך כל מסגרת (גם בתוך ה-iframe של היחידה).
// withHidden: לקרוא גם טקסט מוסתר, כמו עמודים אחרים של היחידה שכבר נטענו אבל לא מוצגים.
function extractFrame(withHidden) {
  const hiddenText = () => {
    const c = document.body.cloneNode(true);
    c.querySelectorAll("script, style, noscript, template, svg").forEach((e) => e.remove());
    c.querySelectorAll("p, div, li, h1, h2, h3, h4, h5, h6, tr, td, th, br, section, article, label")
      .forEach((e) => e.append("\n"));
    return c.textContent.replace(/[ \t\u00a0]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
  };
  const labelOf = (el) => {
    const parts = [];
    if (el.labels) for (const l of el.labels) parts.push(l.innerText);
    const wrap = el.closest("label");
    if (wrap && !parts.length) parts.push(wrap.innerText);
    if (el.getAttribute("aria-label")) parts.push(el.getAttribute("aria-label"));
    if (el.placeholder) parts.push(el.placeholder);
    return parts.join(" ").replace(/\s+/g, " ").trim();
  };
  const fields = Array.from(document.querySelectorAll("input, select, textarea"))
    .filter((el) => !["hidden", "submit", "button", "image", "reset"].includes(el.type))
    .map((el, i) => {
      const f = { index: i + 1, type: el.type || el.tagName.toLowerCase(), label: labelOf(el), value: el.value };
      if (el.type === "radio" || el.type === "checkbox") f.checked = el.checked;
      if (el.tagName === "SELECT") f.options = Array.from(el.options).map((o) => o.text.trim());
      return f;
    });
  return {
    top: window === window.top,
    url: location.href,
    title: document.title,
    text: !document.body ? "" : withHidden ? hiddenText() : document.body.innerText,
    fields,
  };
}

async function extractTab(withHidden = false) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || "")) {
    throw new Error("פתחו את היחידה בלשונית רגילה של אתר ונסו שוב.");
  }
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: extractFrame,
    args: [withHidden],
  });
  const seen = new Set();
  const frames = results
    .map((r) => r.result)
    .filter((f) => f && (f.text.trim().length > 20 || f.fields.length))
    .filter((f) => {
      const key = f.text.trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.top - a.top);
  if (!frames.length) throw new Error("לא נמצא תוכן בעמוד. חכו שהיחידה תיטען ונסו שוב.");
  return { tab, frames };
}

function buildText({ tab, frames }) {
  const out = [
    "=========================================",
    "כותרת היחידה: " + (tab.title || ""),
    "תאריך חילוץ: " + new Date().toLocaleString("he-IL"),
    "=========================================",
  ];
  frames.forEach((f, i) => {
    out.push(
      "",
      `--- חלק ${i + 1}${f.top ? " (העמוד הראשי)" : " (מסגרת בתוך העמוד)"}: ${f.title || f.url} ---`,
      f.text.trim()
    );
    if (f.fields.length) {
      out.push("", "--- שדות ותשובות בחלק הזה ---", JSON.stringify(f.fields, null, 2));
    }
  });
  return out.join("\n");
}

// ---------- אפשרות 1: הורדת קובץ ----------

function downloadText(text, filename) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

$("downloadBtn").addEventListener("click", async () => {
  try {
    setStatus("אוסף את התוכן...");
    const page = await extractTab();
    startUnitFor(page.tab);
    collectText(page);
    await save();
    downloadText(buildText(page), "unit-summary-for-gemini.txt");
    setStatus("✅ הקובץ ירד. העלו אותו ל-Gemini עם הפרומפט.", "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  }
});

// כל היחידה: כל מה שהיחידה טענה (גם עמודים מוסתרים), ועוד כל עמוד שנאסף בזמן המעבר בין העמודים
$("downloadAllBtn").addEventListener("click", async () => {
  try {
    setStatus("קורא את כל העמודים שהיחידה טענה...");
    const all = await extractTab(true);
    startUnitFor(all.tab);
    const scanned = new Set(linesOf(all));
    const extra = (unit.texts || []).filter((t) => t.lines.filter((l) => !scanned.has(l)).length / (t.lines.length || 1) > 0.3);
    const parts = [buildText(all)];
    extra.forEach((t, i) => parts.push("", `########## עמוד שנאסף ${i + 1} ##########`, t.text));
    downloadText(parts.join("\n"), "unit-all-pages-for-gemini.txt");
    const more = extra.length ? ` ועוד ${extra.length} עמודים שנאספו` : "";
    setStatus(`✅ הקובץ ירד: כל מה שהיחידה טענה${more}. העלו אותו ל-Gemini עם "פרומפט לתשובות".`, "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  }
});

$("copyAnswersPromptBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(ANSWERS_PROMPT);
  setStatus('✅ הפרומפט הועתק. אחרי ש-Gemini עונה, העתיקו את כל התשובה שלו והדביקו אותה למטה ב"הדבקת תשובה מ-Gemini".', "ok");
});

$("copyPromptBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(GEMINI_PROMPT);
  setStatus("✅ פרומפט הסיכום הועתק.", "ok");
});

$("collectBox").addEventListener("change", async () => {
  if ($("collectBox").checked) {
    try {
      const page = await extractTab();
      startUnitFor(page.tab);
      collectText(page);
      lastSeen = linesOf(page).join("\n");
      await save();
    } catch (e) {
      $("collectBox").checked = false;
      setStatus("❌ " + e.message, "err");
      return;
    }
  }
  ensureTimer();
  updateCollected();
  setStatus($("collectBox").checked ? "עברו בין העמודים ביחידה. כל עמוד חדש נשמר לקובץ של כל היחידה." : "האיסוף לקובץ הופסק.", "ok");
});

function updateCollected() {
  const n = (unit.texts || []).length;
  $("downloadAllBtn").textContent = n ? `⬇️ כל היחידה (${n} עמודים נאספו)` : "⬇️ כל היחידה";
}

// שומר את הטקסט של עמוד בשביל הקובץ של כל היחידה, אם הוא עמוד חדש
function collectText(page) {
  const lines = linesOf(page);
  const known = new Set((unit.texts || []).flatMap((t) => t.lines));
  if (!lines.length || lines.filter((l) => !known.has(l)).length / lines.length <= 0.5) return false;
  unit.texts = [...(unit.texts || []), { lines, text: page.frames.map((f) => f.text.trim()).join("\n\n") }];
  updateCollected();
  return true;
}

// ---------- הגדרות: ספק, מפתח ומודל ----------
// נשמר כך: provider = הספק שנבחר, keys/models = מפתח ומודל לכל ספק בנפרד

async function getSettings() {
  const st = await chrome.storage.local.get(["provider", "keys", "models", "apiKey", "model"]);
  const keys = st.keys || {};
  const models = st.models || {};
  // מעבר מגרסה 1.x, שבה היה רק Gemini
  if (st.apiKey && !keys.gemini) {
    keys.gemini = st.apiKey;
    if (st.model) models.gemini = st.model;
    await chrome.storage.local.set({ keys, models });
    await chrome.storage.local.remove(["apiKey", "model"]);
  }
  return { provider: PROVIDERS[st.provider] ? st.provider : "gemini", keys, models };
}

async function loadSettings() {
  const { provider, keys, models } = await getSettings();
  const p = PROVIDERS[provider];
  const key = keys[provider] || "";
  $("providerSelect").value = provider;
  $("keyLabel").textContent = p.keyName;
  $("keyInput").placeholder = p.placeholder;
  $("keyInput").value = key;
  $("keyLink").href = p.keyUrl;
  $("keyLink").textContent = new URL(p.keyUrl).host;
  $("keyHint2").textContent = p.keyHint;
  $("keySummary").textContent = key ? "מפתח ומודל (מפתח שמור ✓)" : "מפתח ומודל";
  $("keyBox").open = !key;
  await fillModels(provider, key, models[provider]);
}

async function fillModels(provider, key, selected) {
  const p = PROVIDERS[provider];
  let list = [];
  if (key) {
    try { list = await p.listModels(key); } catch (_) { /* בלי רשת: נשארים עם ברירת המחדל */ }
  }
  let ids = list.map((m) => m.id).sort();
  if (!ids.length) ids = [p.fallbackModel];
  const best = (selected && ids.includes(selected) && selected) || p.pickDefault(list) || (ids.includes(p.fallbackModel) ? p.fallbackModel : ids[0]);
  $("modelSelect").replaceChildren(...ids.map((n) => new Option(n, n, false, n === best)));
}

async function saveModelChoice() {
  const { provider, models } = await getSettings();
  models[provider] = $("modelSelect").value;
  await chrome.storage.local.set({ models });
}

$("providerSelect").addEventListener("change", async () => {
  await chrome.storage.local.set({ provider: $("providerSelect").value });
  await loadSettings();
  setStatus("");
});

$("saveKeyBtn").addEventListener("click", async () => {
  const { provider, keys } = await getSettings();
  const key = $("keyInput").value.trim();
  if (key) keys[provider] = key; else delete keys[provider];
  await chrome.storage.local.set({ keys });
  await loadSettings();
  await saveModelChoice();
  setStatus(key ? "✅ המפתח נשמר." : "המפתח ריק.", key ? "ok" : "err");
});

$("clearKeyBtn").addEventListener("click", async () => {
  const { provider, keys, models } = await getSettings();
  delete keys[provider];
  delete models[provider];
  await chrome.storage.local.set({ keys, models });
  await loadSettings();
  setStatus("המפתח נמחק.", "ok");
});

$("modelSelect").addEventListener("change", saveModelChoice);

// ---------- אפשרות 2: הסבר ותשובה לכל שאלה ----------
// התשובות נאספות ל"יחידה": רשימת עמודים, ולכל עמוד השאלות שלו.
// "עזרה בעמוד הזה" מוסיף או מעדכן את העמוד הנוכחי.
// "כל היחידה" קורא את כל העמודים שהיחידה כבר טענה, וממשיך לאסוף לבד כשעוברים עמוד.
// התוסף לא עובר עמודים בעצמו: את המעבר עושים אתם.

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let unit = { tabId: null, title: "", pages: [], seen: [], texts: [] }; // pages: [{ label, summary, questions, lines }]; seen: שורות שכבר נקראו
let busy = false;
let aiWatch = false; // לשאול את הבינה המלאכותית על כל עמוד חדש
let timer = null;
let lastSeen = "";

const norm = (t) => (t || "").replace(/\s+/g, " ").trim().toLowerCase();
const linesOf = (page) =>
  [...new Set(page.frames.flatMap((f) => f.text.split("\n")).map(norm).filter((l) => l.length > 3))];

function currentView() {
  return document.querySelector('input[name="view"]:checked').value;
}

function totals() {
  return { pages: unit.pages.length, questions: unit.pages.reduce((n, p) => n + p.questions.length, 0) };
}

function doneMessage() {
  const t = totals();
  const where = t.pages > 1 ? ` ב-${t.pages} עמודים` : "";
  const watching = aiWatch ? " עברו לעמוד הבא ביחידה, והוא יתווסף לבד." : "";
  const blur = currentView() === "full" && t.questions ? " לחצו על תשובה מטושטשת כדי לראות אותה." : "";
  return `✅ ${t.questions} שאלות${where}.${blur}${watching}`;
}

// מוסיף עמוד, או מחליף עמוד קיים אם זה אותו עמוד (רוב השורות שלו כבר מוכרות)
function upsertPage(result, lines, label = "") {
  const known = new Set();
  const same = unit.pages.findIndex((p) => {
    const set = new Set(p.lines);
    const overlap = lines.filter((l) => set.has(l)).length;
    return lines.length && overlap / lines.length > 0.5;
  });
  unit.pages.forEach((p, i) => { if (i !== same) p.questions.forEach((q) => known.add(norm(q.question))); });
  const questions = (result.questions || []).filter((q) => q.question && !known.has(norm(q.question)));
  const page = { label, summary: result.summary || "", questions, lines };
  if (same >= 0) unit.pages[same] = { ...page, label: label || unit.pages[same].label };
  else if (questions.length || !unit.pages.length) unit.pages.push(page);
  // השורות של העמוד נחשבות נקראו גם אם לא נוספו ממנו שאלות חדשות, כדי שלא יישלח שוב
  markSeen(lines);
}

function markSeen(lines) {
  unit.seen = [...new Set([...(unit.seen || []), ...lines])];
}

// תוצאה של סריקת כל היחידה: מפצלים לעמודים לפי השדה page
function addScan(result) {
  const groups = new Map();
  for (const q of result.questions || []) {
    const key = (q.page || "").trim();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(q);
  }
  for (const [label, questions] of groups) {
    upsertPage({ summary: "", questions }, [], label);
  }
  if (unit.pages[0] && !unit.pages[0].summary) unit.pages[0].summary = result.summary || "";
}

function pageLabel(p, i) {
  if (!p.label) return `עמוד ${i + 1}`;
  return /^\d/.test(p.label) ? `עמוד ${p.label}` : `עמוד ${i + 1}: ${p.label}`;
}

function render() {
  const box = $("results");
  box.replaceChildren();
  const t = totals();
  $("unitBar").hidden = !unit.pages.length;
  $("copyAnswersBtn").disabled = !t.questions;
  const answersOnly = currentView() === "answers";
  box.className = answersOnly ? "answers-only" : "";
  const many = unit.pages.length > 1;
  unit.pages.forEach((p, pi) => {
    if (many) box.append(el("h2", "page-title", pageLabel(p, pi)));
    if (!answersOnly && p.summary) box.append(el("div", "summary-box", p.summary));
    if (!p.questions.length) box.append(el("div", "summary-box", "לא נמצאו שאלות בעמוד הזה."));
    p.questions.forEach((q, i) => {
      const card = el("div", "q");
      if (answersOnly) {
        // תצוגת "רק תשובות": שאלה ותשובה גלויה, בשביל מורה שמציג את הפתרונות לכיתה
        card.append(el("h3", "", `${q.number || i + 1}. ${q.question}`));
        card.append(el("div", "answer", q.answer));
      } else {
        card.append(el("h3", "", `שאלה ${q.number || i + 1}: ${q.question}`));
        const ex = el("div");
        ex.append(el("span", "label", "הסבר: "), q.explanation);
        card.append(ex);
        // התשובה מוסתרת עד לחיצה, כדי שיהיה אפשר לנסות קודם לבד
        const ans = el("div", "answer hidden");
        ans.title = "לחצו כדי לראות את התשובה";
        ans.append(el("span", "label", "תשובה: "), q.answer);
        ans.addEventListener("click", () => ans.classList.remove("hidden"));
        card.append(ans);
        if (q.feedback) {
          const fb = el("div");
          fb.append(el("span", "label", "על מה שמילאתם: "), q.feedback);
          card.append(fb);
        }
      }
      box.append(card);
    });
  });
  $("unitCount").textContent = many ? `${t.pages} עמודים · ${t.questions} שאלות` : `${t.questions} שאלות`;
}

async function save() {
  render();
  await chrome.storage.session.set({ unit });
}

// כל התשובות כטקסט מסודר, להדבקה בוואטסאפ, במסמך או במצגת
function answersText() {
  const lines = [`תשובות${unit.title ? " – " + unit.title : ""}`, ""];
  const many = unit.pages.length > 1;
  unit.pages.forEach((p, pi) => {
    if (!p.questions.length) return;
    if (many) lines.push(pageLabel(p, pi));
    p.questions.forEach((q, i) => lines.push(`${q.number || i + 1}. ${q.question}`, `תשובה: ${q.answer}`, ""));
  });
  return lines.join("\n").trim();
}

$("copyAnswersBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(answersText());
  setStatus(`✅ הועתקו ${totals().questions} תשובות.`, "ok");
});

$("clearBtn").addEventListener("click", async () => {
  stopWatch();
  unit = { tabId: null, title: "", pages: [], seen: [], texts: [] };
  $("collectBox").checked = false;
  ensureTimer();
  updateCollected();
  await save();
  setStatus("הרשימה נוקתה.", "ok");
});

document.querySelectorAll('input[name="view"]').forEach((r) =>
  r.addEventListener("change", () => {
    chrome.storage.local.set({ view: currentView() });
    render(); // מחליפים תצוגה בלי לשאול שוב את הבינה המלאכותית
    if (unit.pages.length) setStatus(doneMessage(), "ok");
  })
);

async function readyProvider() {
  const { provider, keys, models } = await getSettings();
  const p = PROVIDERS[provider];
  if (!keys[provider]) {
    $("keyBox").open = true;
    setStatus(`קודם שמרו ${p.keyName}.`, "err");
    return null;
  }
  return (text, whole) => p.ask(keys[provider], models[provider] || $("modelSelect").value || p.fallbackModel, text, whole);
}

// אם עברו ללשונית אחרת או ליחידה אחרת, מתחילים רשימה חדשה
function startUnitFor(tab) {
  if (unit.tabId !== tab.id) unit = { tabId: tab.id, title: tab.title || "", pages: [], seen: [], texts: [] };
}

function setBusy(on) {
  busy = on;
  $("helpBtn").disabled = on;
  $("allBtn").disabled = on && !aiWatch;
}

$("helpBtn").addEventListener("click", async () => {
  const ask = await readyProvider();
  if (!ask) return;
  setBusy(true);
  try {
    setStatus("אוסף את השאלות מהעמוד...");
    const page = await extractTab();
    startUnitFor(page.tab);
    collectText(page);
    setStatus("שואל את הבינה המלאכותית... (זה יכול לקחת כמה שניות)");
    const result = await ask(buildText(page), false);
    upsertPage(result, linesOf(page));
    await save();
    setStatus(doneMessage(), "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  } finally {
    setBusy(false);
  }
});

// ---------- כל היחידה ----------

// בודקים כל 2.5 שניות אם עברו עמוד, כל עוד אחד מהאיסופים פועל
function ensureTimer() {
  const want = aiWatch || $("collectBox").checked;
  if (want && !timer) timer = setInterval(watchTick, 2500);
  if (!want && timer) { clearInterval(timer); timer = null; }
}

function stopWatch() {
  aiWatch = false;
  ensureTimer();
  $("allBtn").textContent = "📚 תשובות לכל היחידה";
  $("allBtn").disabled = false;
}

$("allBtn").addEventListener("click", async () => {
  if (aiWatch) {
    stopWatch();
    setStatus(`האיסוף הופסק. ${doneMessage().replace("✅ ", "")}`, "ok");
    return;
  }
  const ask = await readyProvider();
  if (!ask) return;
  setBusy(true);
  try {
    // 1. קוראים את כל מה שהיחידה כבר טענה, גם עמודים שלא מוצגים כרגע
    setStatus("קורא את כל העמודים שהיחידה טענה...");
    const all = await extractTab(true);
    startUnitFor(all.tab);
    setStatus("שואל את הבינה המלאכותית על כל היחידה... (זה יכול לקחת קצת זמן)");
    addScan(await ask(buildText(all), true));
    // כל מה שנסרק, כולל העמוד שמוצג עכשיו, לא יישלח שוב כשעוברים אליו
    const visible = await extractTab();
    markSeen([...linesOf(all), ...linesOf(visible)]);
    lastSeen = linesOf(visible).join("\n");
    await save();
  } catch (e) {
    setStatus("❌ " + e.message, "err");
    setBusy(false);
    return;
  }
  setBusy(false);
  // 2. ממשיכים לאסוף: כל עמוד חדש שעוברים אליו נשלח לבד
  aiWatch = true;
  ensureTimer();
  $("allBtn").textContent = "⏹ הפסקת האיסוף";
  setStatus(doneMessage(), "ok");
});

async function watchTick() {
  if (busy) return;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || tab.id !== unit.tabId) return; // בלשונית אחרת: מחכים
    const page = await extractTab();
    const lines = linesOf(page);
    const sig = lines.join("\n");
    // מחכים שהעמוד יסיים להיטען: אותו תוכן בשתי בדיקות ברצף
    if (sig !== lastSeen) { lastSeen = sig; return; }
    if ($("collectBox").checked && collectText(page)) {
      await save();
      if (!aiWatch) setStatus(`נשמר עמוד חדש לקובץ (${unit.texts.length} עמודים).`, "ok");
    }
    if (!aiWatch) return;
    const known = new Set([...unit.pages.flatMap((p) => p.lines), ...(unit.seen || [])]);
    const fresh = lines.filter((l) => !known.has(l)).length;
    if (!lines.length || fresh / lines.length <= 0.5) return; // לא עמוד חדש (למשל רק הודעת "נכון!")
    const ask = await readyProvider();
    if (!ask) return stopWatch();
    collectText(page);
    setBusy(true);
    setStatus("עמוד חדש. שואל את הבינה המלאכותית...");
    upsertPage(await ask(buildText(page), false), lines);
    await save();
    setStatus(doneMessage(), "ok");
  } catch (e) {
    setStatus("❌ " + e.message + " (האיסוף ממשיך)", "err");
  } finally {
    setBusy(false);
  }
}

// ---------- הדבקת תשובה מ-Gemini ----------
// קורא את הפורמט שהפרומפט מבקש (עמוד:/שאלה:/הסבר:/תשובה:), ומסתדר גם עם כוכביות, כותרות ותבליטים
// ש-Gemini מוסיף לפעמים. אם הודבק JSON, קורא גם אותו.

function parsePasted(text) {
  const t = text.trim();
  const jsonStart = t.indexOf("{");
  if (jsonStart >= 0 && /"questions"\s*:/.test(t)) {
    try {
      const r = JSON.parse(t.slice(jsonStart, t.lastIndexOf("}") + 1));
      return groupByPage(r.questions || []);
    } catch (_) { /* לא JSON תקין: ממשיכים לפורמט הטקסט */ }
  }
  const pages = [];
  let page = null, q = null, field = null;
  const newPage = (label) => { page = { label, summary: "", questions: [], lines: [] }; pages.push(page); q = null; };
  for (const raw of t.split(/\r?\n/)) {
    const line = raw.replace(/\*\*|__|`/g, "").replace(/^\s*(#{1,6}|[-*•>])\s*/, "").trim();
    if (!line) { field = null; continue; }
    const m = line.match(/^(עמוד|שאלה|הסבר|תשובה|פתרון)\s*(\d*[א-ת]?)\s*[:：]\s*(.*)$/);
    if (m) {
      const [, key, num, rest] = m;
      if (key === "עמוד") { newPage((num ? num + " " : "") + rest); field = null; continue; }
      if (key === "שאלה") {
        if (!page) newPage("");
        const parts = rest.match(/^(\d+[א-ת]?|[א-ת])[.)]\s+(.*)$/);
        q = { number: num || (parts ? parts[1] : ""), question: parts ? parts[2] : rest, explanation: "", answer: "", feedback: "" };
        page.questions.push(q);
        field = "question";
        continue;
      }
      if (!q) continue;
      field = key === "הסבר" ? "explanation" : "answer";
      q[field] = (q[field] ? q[field] + "\n" : "") + rest;
      continue;
    }
    // שורת המשך של השדה האחרון (למשל תשובה בכמה שורות)
    if (q && field) q[field] += (q[field] ? "\n" : "") + line;
  }
  pages.forEach((p) => (p.label = p.label.trim()));
  return pages.filter((p) => p.questions.length);
}

function groupByPage(questions) {
  const map = new Map();
  for (const q of questions) {
    const key = (q.page || "").trim();
    if (!map.has(key)) map.set(key, { label: key, summary: "", questions: [], lines: [] });
    map.get(key).questions.push({ feedback: "", explanation: "", ...q });
  }
  return [...map.values()];
}

$("pasteBtn").addEventListener("click", async () => {
  const pages = parsePasted($("pasteBox").value);
  if (!pages.length) {
    setStatus('❌ לא מצאתי שאלות בטקסט. ודאו שהעתקתם את כל התשובה של Gemini, ושהשתמשתם ב"פרומפט לתשובות".', "err");
    return;
  }
  stopWatch();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  unit = { tabId: tab ? tab.id : null, title: tab ? tab.title || "" : "", pages, seen: [], texts: unit.texts || [] };
  await save();
  $("pasteBox").value = "";
  setStatus(doneMessage(), "ok");
  $("results").scrollIntoView({ behavior: "smooth" });
});

// ---------- טעינה ----------

chrome.storage.local.get("view").then(({ view }) => {
  if (view === "answers") document.querySelector('input[name="view"][value="answers"]').checked = true;
});

chrome.storage.session.get("unit").then(({ unit: saved }) => {
  if (saved && saved.pages) {
    unit = saved;
    render();
    updateCollected();
  }
});

loadSettings();
