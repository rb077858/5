// panel.js - החלונית של התוסף
// שתי אפשרויות: הורדת קובץ בשביל Gemini, או הסבר ותשובה לכל שאלה בעמוד.
// התוסף רק קורא את העמוד. הוא לא ממלא תשובות ולא לוחץ על כפתורים ביחידה.

const API = "https://generativelanguage.googleapis.com/v1beta";
const FALLBACK_MODEL = "gemini-3.8-flash";
const MAX_CHARS = 120000;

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

// ---------- הגדרות: מפתח ומודל ----------

async function loadSettings() {
  const { apiKey = "", model = "" } = await chrome.storage.local.get(["apiKey", "model"]);
  $("keyInput").value = apiKey;
  $("keySummary").textContent = apiKey ? "הגדרת מפתח (שמור ✓)" : "הגדרת מפתח";
  $("keyBox").open = !apiKey;
  await fillModels(apiKey, model);
}

async function fillModels(apiKey, selected) {
  const sel = $("modelSelect");
  let names = [];
  if (apiKey) {
    try {
      const r = await fetch(`${API}/models?pageSize=200`, { headers: { "x-goog-api-key": apiKey } });
      if (r.ok) {
        const data = await r.json();
        names = (data.models || [])
          .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
          .map((m) => m.name.replace(/^models\//, ""))
          .filter((n) => n.startsWith("gemini") && !/(image|tts|audio|live|embedding)/.test(n));
      }
    } catch (_) { /* בלי רשת: נשארים עם ברירת המחדל */ }
  }
  if (!names.length) names = [FALLBACK_MODEL];
  const best =
    (selected && names.includes(selected) && selected) ||
    names.find((n) => /flash-latest$/.test(n)) ||
    names.filter((n) => /flash$/.test(n)).sort().pop() ||
    names[0];
  sel.replaceChildren(...names.map((n) => new Option(n, n, false, n === best)));
}

$("saveKeyBtn").addEventListener("click", async () => {
  const apiKey = $("keyInput").value.trim();
  await chrome.storage.local.set({ apiKey, model: $("modelSelect").value });
  await loadSettings();
  await chrome.storage.local.set({ model: $("modelSelect").value });
  setStatus(apiKey ? "✅ המפתח נשמר." : "המפתח ריק.", apiKey ? "ok" : "err");
});

$("clearKeyBtn").addEventListener("click", async () => {
  await chrome.storage.local.remove(["apiKey", "model"]);
  await loadSettings();
  setStatus("המפתח נמחק.", "ok");
});

$("modelSelect").addEventListener("change", () => chrome.storage.local.set({ model: $("modelSelect").value }));

// ---------- אפשרות 2: הסבר ותשובה לכל שאלה ----------

const HELP_PROMPT = `אתה מורה פרטי סבלני. לפניך התוכן של עמוד מתוך יחידת לימוד דיגיטלית, כולל השדות שבו.
מצא את כל השאלות והתרגילים שבעמוד. לכל שאלה:
- explanation: הסבר קצר וברור של הדרך לפתרון, כך שהתלמיד יבין ויוכל לפתור לבד שאלה דומה.
- answer: התשובה הנכונה. בשאלה אמריקאית ציין את נוסח האפשרות הנכונה. בשאלה פתוחה תן תשובה לדוגמה.
אם התלמיד כבר מילא תשובה, ציין ב-feedback אם היא נכונה ולמה.
ב-summary כתוב בשניים-שלושה משפטים על מה העמוד.
כתוב בעברית. אל תמציא שאלות שלא מופיעות בעמוד.`;

const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          number: { type: "string" },
          question: { type: "string" },
          explanation: { type: "string" },
          answer: { type: "string" },
          feedback: { type: "string" },
        },
        required: ["question", "explanation", "answer"],
      },
    },
  },
  required: ["summary", "questions"],
};

async function askGemini(apiKey, model, pageText) {
  const r = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: HELP_PROMPT + "\n\n=== תוכן העמוד ===\n" + pageText.slice(0, MAX_CHARS) }] }],
      generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA },
    }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = data.error?.message || r.statusText;
    if (r.status === 400 && /API key/i.test(msg)) throw new Error("המפתח לא תקין. בדקו אותו בהגדרות.");
    if (r.status === 429) throw new Error("עברתם את מכסת הבקשות של המפתח. חכו דקה ונסו שוב.");
    throw new Error(`Gemini החזיר שגיאה (${r.status}): ${msg}`);
  }
  const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  if (!text) throw new Error("Gemini לא החזיר תשובה. נסו שוב.");
  try {
    return JSON.parse(text);
  } catch (_) {
    return { summary: text, questions: [] };
  }
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let lastResult = null;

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

document.querySelectorAll('input[name="view"]').forEach((r) =>
  r.addEventListener("change", () => {
    chrome.storage.local.set({ view: currentView() });
    if (lastResult) {
      render(lastResult); // מחליפים תצוגה בלי לשאול שוב את Gemini
      setStatus(doneMessage((lastResult.questions || []).length), "ok");
    }
  })
);

chrome.storage.local.get("view").then(({ view }) => {
  if (view === "answers") document.querySelector('input[name="view"][value="answers"]').checked = true;
});

$("helpBtn").addEventListener("click", async () => {
  const { apiKey, model } = await chrome.storage.local.get(["apiKey", "model"]);
  if (!apiKey) {
    $("keyBox").open = true;
    setStatus("קודם שמרו מפתח מ-Google AI Studio.", "err");
    return;
  }
  $("helpBtn").disabled = true;
  try {
    setStatus("אוסף את השאלות מהעמוד...");
    const pageText = buildText(await extractTab());
    setStatus("שואל את Gemini... (זה יכול לקחת כמה שניות)");
    const result = await askGemini(apiKey, model || $("modelSelect").value || FALLBACK_MODEL, pageText);
    render(result);
    const n = (result.questions || []).length;
    setStatus(doneMessage(n), "ok");
  } catch (e) {
    setStatus("❌ " + e.message, "err");
  } finally {
    $("helpBtn").disabled = false;
  }
});

loadSettings();
