// providers.js - החיבור לכל אחד מספקי הבינה המלאכותית
// כל ספק יודע: להביא את רשימת המודלים, לבחור ברירת מחדל, ולשלוח את העמוד ולקבל JSON.
// המפתח של המשתמש נשלח רק לשרת של הספק שבחר.

const MAX_CHARS = 120000;

const HELP_PROMPT = `אתה מורה פרטי סבלני. לפניך התוכן של עמוד מתוך יחידת לימוד דיגיטלית, כולל השדות שבו.
מצא את כל השאלות והתרגילים שבעמוד. לכל שאלה:
- number: מספר השאלה כפי שהוא מופיע בעמוד (אם אין, מחרוזת ריקה).
- question: נוסח השאלה בקצרה.
- explanation: הסבר קצר וברור של הדרך לפתרון, כך שהתלמיד יבין ויוכל לפתור לבד שאלה דומה.
- answer: התשובה הנכונה. בשאלה אמריקאית ציין את נוסח האפשרות הנכונה. בשאלה פתוחה תן תשובה לדוגמה.
- feedback: אם התלמיד כבר מילא תשובה, האם היא נכונה ולמה. אם לא מילא, מחרוזת ריקה.
- page: באיזה עמוד או חלק של היחידה השאלה מופיעה (מספר או כותרת), אם אפשר לדעת; אחרת מחרוזת ריקה.
ב-summary כתוב בשניים-שלושה משפטים על מה העמוד.
כתוב בעברית. אל תמציא שאלות שלא מופיעות בעמוד.`;

// סכמה אחת לכל הספקים. כל השדות חובה (ריק כשאין), כדי שתתאים גם למצב strict של OpenAI.
const QUESTION_SCHEMA = {
  type: "object",
  properties: {
    number: { type: "string" },
    page: { type: "string" },
    question: { type: "string" },
    explanation: { type: "string" },
    answer: { type: "string" },
    feedback: { type: "string" },
  },
  required: ["number", "page", "question", "explanation", "answer", "feedback"],
  additionalProperties: false,
};
const SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    questions: { type: "array", items: QUESTION_SCHEMA },
  },
  required: ["summary", "questions"],
  additionalProperties: false,
};

// Gemini לא מקבל additionalProperties בסכמה שלו
function geminiSchema(s) {
  if (Array.isArray(s)) return s.map(geminiSchema);
  if (s && typeof s === "object") {
    const out = {};
    for (const [k, v] of Object.entries(s)) if (k !== "additionalProperties") out[k] = geminiSchema(v);
    return out;
  }
  return s;
}

const WHOLE_UNIT_NOTE = `שים לב: התוכן הזה הוא כל היחידה, כולל עמודים שלא מוצגים כרגע. הוא יכול לכלול כמה עמודים,
ובהם גם טקסט של תפריטים או הוראות. החזר את כל השאלות מכל העמודים, לפי הסדר, ומלא את page לכל שאלה.`;

function userText(pageText, whole) {
  return HELP_PROMPT + (whole ? "\n" + WHOLE_UNIT_NOTE : "") + "\n\n=== תוכן העמוד ===\n" + pageText.slice(0, MAX_CHARS);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (_) {
    // אם המודל עטף את ה-JSON בטקסט, לוקחים את מה שבין הסוגריים המסולסלים
    const m = text.match(/\{[\s\S]*\}/);
    if (m) {
      try { return JSON.parse(m[0]); } catch (_) { /* נופלים לטקסט */ }
    }
    return { summary: text, questions: [] };
  }
}

async function readError(r, name) {
  const data = await r.json().catch(() => ({}));
  const msg = data.error?.message || data.message || r.statusText;
  if (r.status === 401 || r.status === 403 || (r.status === 400 && /api.?key/i.test(msg))) {
    return new Error(`המפתח של ${name} לא תקין. בדקו אותו בהגדרות.`);
  }
  if (r.status === 429) return new Error(`עברתם את מכסת הבקשות של ${name}. חכו דקה ונסו שוב.`);
  if (r.status === 402 || /credit|billing|quota/i.test(msg)) {
    return new Error(`אין יתרה בחשבון ${name}: ${msg}`);
  }
  return new Error(`${name} החזיר שגיאה (${r.status}): ${msg}`);
}

const BAD_MODEL = /(image|tts|audio|realtime|transcribe|whisper|embedding|embed|moderation|guard|search|dall-e|davinci|babbage|instruct|computer-use|live|veo|imagen)/i;

// מחזיר את המודל הכי חדש ברשימה שמתאים לביטוי
function newest(models, re) {
  return models.filter((m) => re.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0))[0]?.id;
}

const PROVIDERS = {
  gemini: {
    name: "Gemini",
    keyName: "מפתח של Google AI Studio",
    keyUrl: "https://aistudio.google.com/apikey",
    keyHint: "בחינם, עם חשבון Google.",
    placeholder: "AIza...",
    fallbackModel: "gemini-3.8-flash",
    async listModels(key) {
      const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {
        headers: { "x-goog-api-key": key },
      });
      if (!r.ok) return [];
      const data = await r.json();
      return (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => ({ id: m.name.replace(/^models\//, "") }))
        .filter((m) => m.id.startsWith("gemini") && !BAD_MODEL.test(m.id));
    },
    pickDefault(models) {
      const ids = models.map((m) => m.id);
      return ids.find((n) => /flash-latest$/.test(n)) || ids.filter((n) => /flash$/.test(n)).sort().pop();
    },
    async ask(key, model, pageText, whole) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: userText(pageText, whole) }] }],
            generationConfig: { responseMimeType: "application/json", responseSchema: geminiSchema(SCHEMA) },
          }),
        }
      );
      if (!r.ok) throw await readError(r, "Gemini");
      const data = await r.json();
      const text = (data.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
      if (!text) throw new Error("Gemini לא החזיר תשובה. נסו שוב.");
      return parseJson(text);
    },
  },

  groq: {
    name: "Groq",
    keyName: "מפתח של Groq",
    keyUrl: "https://console.groq.com/keys",
    keyHint: "יש מכסה חינמית.",
    placeholder: "gsk_...",
    fallbackModel: "openai/gpt-oss-120b",
    async listModels(key) {
      const r = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) return [];
      const data = await r.json();
      return (data.data || []).filter((m) => m.active !== false && !BAD_MODEL.test(m.id));
    },
    pickDefault(models) {
      const ids = models.map((m) => m.id);
      return ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"].find((n) => ids.includes(n));
    },
    async ask(key, model, pageText, whole) {
      // json_object עובד בכל המודלים של Groq. הסכמה כתובה בהודעה עצמה.
      return openAiCompatible("https://api.groq.com/openai/v1/chat/completions", "Groq", key, model, pageText, whole, {
        type: "json_object",
      });
    },
  },

  openai: {
    name: "OpenAI",
    keyName: "מפתח של OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    keyHint: "בתשלום לפי שימוש.",
    placeholder: "sk-...",
    fallbackModel: "gpt-5-mini",
    async listModels(key) {
      const r = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${key}` } });
      if (!r.ok) return [];
      const data = await r.json();
      return (data.data || []).filter((m) => /^(gpt-|o\d)/.test(m.id) && !BAD_MODEL.test(m.id) && !/\d{4}-\d{2}-\d{2}$/.test(m.id));
    },
    pickDefault(models) {
      return newest(models, /^gpt-[\d.]+-mini$/) || newest(models, /^gpt-[\d.]+$/);
    },
    async ask(key, model, pageText, whole) {
      return openAiCompatible("https://api.openai.com/v1/chat/completions", "OpenAI", key, model, pageText, whole, {
        type: "json_schema",
        json_schema: { name: "unit_help", strict: true, schema: SCHEMA },
      });
    },
  },

  anthropic: {
    name: "Claude",
    keyName: "מפתח של Claude Console",
    keyUrl: "https://platform.claude.com/settings/keys",
    keyHint: "בתשלום לפי שימוש.",
    placeholder: "sk-ant-...",
    fallbackModel: "claude-opus-5-5",
    headers(key) {
      return {
        "x-api-key": key,
        "anthropic-version": "2026-10-21",
        // נדרש כשקוראים ל-API ישירות מהדפדפן עם מפתח של המשתמש עצמו
        "anthropic-dangerous-direct-browser-access": "true",
      };
    },
    async listModels(key) {
      const r = await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: this.headers(key) });
      if (!r.ok) return [];
      const data = await r.json();
      return (data.data || []).map((m) => ({ id: m.id }));
    },
    pickDefault(models) {
      return models.some((m) => m.id === "claude-opus-5-5") ? "claude-opus-5-5" : undefined;
    },
    async ask(key, model, pageText, whole) {
      // במודלים האלה, אם מסנן הבטיחות דוחה את הבקשה, השרת מריץ אותה שוב על מודל אחר
      const withFallback = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"].includes(model);
      const headers = { "Content-Type": "application/json", ...this.headers(key) };
      if (withFallback) headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
      const body = {
        model,
        max_tokens: 16000,
        messages: [{ role: "user", content: userText(pageText, whole) }],
        output_config: { format: { type: "json_schema", schema: SCHEMA } },
      };
      if (withFallback) body.fallbacks = "default";
      const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers, body: JSON.stringify(body) });
      if (!r.ok) throw await readError(r, "Claude");
      const data = await r.json();
      if (data.stop_reason === "refusal") throw new Error("Claude סירב לענות על העמוד הזה. נסו ספק אחר.");
      if (data.stop_reason === "max_tokens") throw new Error("התשובה ארוכה מדי ונחתכה. נסו עמוד קצר יותר.");
      const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      if (!text) throw new Error("Claude לא החזיר תשובה. נסו שוב.");
      return parseJson(text);
    },
  },
};

// OpenAI ו-Groq משתמשים באותו פורמט של chat completions
async function openAiCompatible(url, name, key, model, pageText, whole, responseFormat) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "Respond only with JSON in this exact shape: " +
            '{"summary": string, "questions": [{"number": string, "page": string, "question": string, "explanation": string, "answer": string, "feedback": string}]}',
        },
        { role: "user", content: userText(pageText, whole) },
      ],
      response_format: responseFormat,
    }),
  });
  if (!r.ok) throw await readError(r, name);
  const data = await r.json();
  const choice = data.choices?.[0];
  if (choice?.message?.refusal) throw new Error(`${name} סירב לענות: ${choice.message.refusal}`);
  const text = choice?.message?.content || "";
  if (!text) throw new Error(`${name} לא החזיר תשובה. נסו שוב.`);
  return parseJson(text);
}
