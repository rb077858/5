// panel.js - החלונית של התוסף
// שתי אפשרויות: הורדת קובץ בשביל Gemini, או הסבר ותשובה לכל שאלה בעמוד (Gemini, Groq, OpenAI או Claude).
// התוסף רק קורא את העמוד. הוא לא ממלא תשובות ולא לוחץ על כפתורים ביחידה.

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

// הפונקציה הזו רצה בתוך כל מסגרת (גם בתוך ה-iframe של היחידה)
function extractFrame() {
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
    text: document.body ? document.body.innerText : "",
    fields,
  };
}

async function extractTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || "")) {
    throw new Error("פתחו את היחידה בלשונית רגילה של אתר ונסו שוב.");
  }
  const results = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: extractFrame,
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

$("downloadBtn").addEventListener("click", async () => {
  try {
    setStatus("אוסף את התוכן...");
    const text = buildText(await extractTab());
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "unit-summary-for-gemini.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setStatus("✅ הקובץ ירד. העלו אותו ל-Gemini עם הפרומפט.", "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  }
});

$("copyPromptBtn").addEventListener("click", async () => {
  await navigator.clipboard.writeText(GEMINI_PROMPT);
  setStatus("✅ הפרומפט הועתק.", "ok");
});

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

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let lastResult = null;
let lastTitle = "";

function doneMessage(n) {
  return currentView() === "answers"
    ? `✅ נמצאו ${n} שאלות.`
    : `✅ נמצאו ${n} שאלות. לחצו על תשובה מטושטשת כדי לראות אותה.`;
}

function currentView() {
  return document.querySelector('input[name="view"]:checked').value;
}

function render(result) {
  lastResult = result;
  const box = $("results");
  box.replaceChildren();
  $("copyAnswersBtn").hidden = !(result.questions || []).length;
  if (currentView() === "answers") return renderAnswers(result, box);
  box.className = "";
  if (result.summary) box.append(el("div", "summary-box", result.summary));
  (result.questions || []).forEach((q, i) => {
    const card = el("div", "q");
    card.append(el("h3", "", `${q.number ? "שאלה " + q.number : "שאלה " + (i + 1)}: ${q.question}`));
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
    box.append(card);
  });
  if (!(result.questions || []).length && !result.summary) {
    box.append(el("div", "summary-box", "לא נמצאו שאלות בעמוד הזה."));
  }
}

// תצוגת "רק תשובות": שאלה ותשובה גלויה, בלי הסברים, בשביל מורה שמציג את הפתרונות לכיתה
function renderAnswers(result, box) {
  box.className = "answers-only";
  const qs = result.questions || [];
  if (!qs.length) {
    box.append(el("div", "summary-box", "לא נמצאו שאלות בעמוד הזה."));
    return;
  }
  qs.forEach((q, i) => {
    const card = el("div", "q");
    card.append(el("h3", "", `${q.number || i + 1}. ${q.question}`));
    card.append(el("div", "answer", q.answer));
    box.append(card);
  });
}

// כל התשובות כטקסט מסודר, להדבקה בוואטסאפ, במסמך או במצגת
function answersText(result) {
  const lines = [`תשובות${lastTitle ? " – " + lastTitle : ""}`, ""];
  (result.questions || []).forEach((q, i) => {
    lines.push(`${q.number || i + 1}. ${q.question}`, `תשובה: ${q.answer}`, "");
  });
  return lines.join("\n").trim();
}

$("copyAnswersBtn").addEventListener("click", async () => {
  if (!lastResult) return;
  await navigator.clipboard.writeText(answersText(lastResult));
  setStatus(`✅ הועתקו ${(lastResult.questions || []).length} תשובות.`, "ok");
});

document.querySelectorAll('input[name="view"]').forEach((r) =>
  r.addEventListener("change", () => {
    chrome.storage.local.set({ view: currentView() });
    if (lastResult) {
      render(lastResult); // מחליפים תצוגה בלי לשאול שוב את הבינה המלאכותית
      setStatus(doneMessage((lastResult.questions || []).length), "ok");
    }
  })
);

chrome.storage.local.get("view").then(({ view }) => {
  if (view === "answers") document.querySelector('input[name="view"][value="answers"]').checked = true;
});

$("helpBtn").addEventListener("click", async () => {
  const { provider, keys, models } = await getSettings();
  const p = PROVIDERS[provider];
  if (!keys[provider]) {
    $("keyBox").open = true;
    setStatus(`קודם שמרו ${p.keyName}.`, "err");
    return;
  }
  $("helpBtn").disabled = true;
  try {
    setStatus("אוסף את השאלות מהעמוד...");
    const page = await extractTab();
    setStatus(`שואל את ${p.name}... (זה יכול לקחת כמה שניות)`);
    const result = await p.ask(keys[provider], models[provider] || $("modelSelect").value || p.fallbackModel, buildText(page));
    lastTitle = page.tab.title || "";
    render(result);
    setStatus(doneMessage((result.questions || []).length), "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  } finally {
    $("helpBtn").disabled = false;
  }
});

loadSettings();
