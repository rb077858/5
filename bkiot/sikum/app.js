/* סיכומי בקיאות: בחירת מסכת וטווח דפים, והרכבת הסיכום */
(function () {
  "use strict";

  const SEVEN = 7; // "שבעה דפים": דף ההתחלה ועוד שישה אחריו
  const $ = (id) => document.getElementById(id);
  const books = window.SIKUM.books;
  let book = null;

  /* ---------- מספרים עבריים ---------- */
  function heNum(n) {
    const ones = ["", "א", "ב", "ג", "ד", "ה", "ו", "ז", "ח", "ט"];
    const tens = ["", "י", "כ", "ל", "מ", "נ", "ס", "ע", "פ", "צ"];
    const hund = ["", "ק", "ר", "ש", "ת"];
    let s = "";
    if (n >= 100) { s += hund[Math.floor(n / 100)] || ""; n %= 100; }
    if (n === 15) s += "טו";
    else if (n === 16) s += "טז";
    else s += tens[Math.floor(n / 10)] + ones[n % 10];
    return s;
  }
  // עם גרש/גרשיים: ב' , כ"ב
  function heDaf(n) {
    const s = heNum(n);
    return s.length === 1 ? s + "'" : s.slice(0, -1) + '"' + s.slice(-1);
  }
  const amudA = (n) => heNum(n) + ".";
  const amudB = (n) => heNum(n) + ":";

  function amudCount(b, from, to) {
    let c = (to - from + 1) * 2;
    if (b.lastOnlyA && to === b.last) c -= 1;
    return c;
  }
  function dafRangeLabel(b, d) {
    return b.lastOnlyA && d === b.last ? amudA(d) : amudA(d) + " – " + amudB(d);
  }
  function perakimIn(b, from, to) {
    return b.perakim.filter((p) => p.to >= from && p.from <= to);
  }
  function perekOf(b, d) {
    // הפרק שבו הדף מתחיל
    let res = b.perakim[0];
    b.perakim.forEach((p) => { if (p.from <= d) res = p; });
    // אם פרק חדש מתחיל באמצע הדף, הדף מתחיל עדיין בפרק הקודם
    const starts = b.perakim.find((p) => p.from === d && p.n > 1);
    if (starts && d !== b.first) res = b.perakim[starts.n - 2];
    return res;
  }

  /* ---------- בחירת מסכת ---------- */
  function renderMasechtot() {
    const list = $("masList");
    list.innerHTML = "";
    Object.values(books).forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "mas";
      btn.dataset.id = b.id;
      btn.innerHTML = `<span class="mas-name">${b.name}</span><span class="mas-meta">${b.seder} · ${heDaf(b.first)}–${heDaf(b.last)} · ${b.perakim.length} פרקים</span>`;
      btn.addEventListener("click", () => selectBook(b.id));
      list.appendChild(btn);
    });
  }

  function selectBook(id, from, to) {
    book = books[id];
    document.querySelectorAll(".mas").forEach((el) => el.classList.toggle("on", el.dataset.id === id));
    $("openerWord").textContent = book.name;
    $("runMasechet").textContent = "מסכת " + book.name;
    $("runR").textContent = book.seder;
    $("runL").textContent = amudA(book.first) + " – " + (book.lastOnlyA ? amudA(book.last) : amudB(book.last));
    $("rangeStep").hidden = false;
    fillSelect($("selFrom"), book.first, book.last, from || book.first);
    fillTo(to || Math.min((from || book.first) + SEVEN - 1, book.last));
    renderQuick();
    renderStats();
    updateInfo();
  }

  function fillSelect(sel, a, b, val) {
    sel.innerHTML = "";
    for (let d = a; d <= b; d++) {
      const o = document.createElement("option");
      o.value = d;
      o.textContent = "דף " + heDaf(d);
      sel.appendChild(o);
    }
    sel.value = val;
  }
  function fillTo(val) {
    const from = +$("selFrom").value;
    fillSelect($("selTo"), from, book.last, Math.max(val, from));
  }

  function renderQuick() {
    const q = $("quick");
    q.innerHTML = "";
    const all = document.createElement("button");
    all.type = "button";
    all.className = "chip";
    all.textContent = "כל המסכת";
    all.addEventListener("click", () => setRange(book.first, book.last));
    q.appendChild(all);
    book.perakim.forEach((p) => {
      const c = document.createElement("button");
      c.type = "button";
      c.className = "chip";
      c.innerHTML = `פרק ${p.he} <small>${p.name}</small>`;
      c.title = `דף ${heDaf(p.from)} – ${heDaf(p.to)}`;
      c.addEventListener("click", () => setRange(p.from, p.to));
      q.appendChild(c);
    });
  }

  function setRange(from, to) {
    $("selFrom").value = from;
    fillTo(to);
    updateInfo();
    flash($("rangeInfo"));
  }

  function renderStats() {
    const n = book.last - book.first + 1;
    $("stats").innerHTML = `<div><b>${n}</b> דפים</div><div><b>${amudCount(book, book.first, book.last)}</b> עמודים</div><div><b>${book.perakim.length}</b> פרקים</div>`;
  }

  function updateInfo(note) {
    const from = +$("selFrom").value, to = +$("selTo").value;
    const n = to - from + 1;
    const per = perakimIn(book, from, to).map((p) => "פרק " + p.he).join(" · ");
    $("rangeInfo").innerHTML =
      `<b>${amudA(from)}</b> עד <b>${book.lastOnlyA && to === book.last ? amudA(to) : amudB(to)}</b>` +
      ` · ${n === 1 ? "דף אחד" : n + " דפים"} · ${amudCount(book, from, to)} עמודים` +
      `<br><small>${per}</small>` + (note ? `<div class="warn">${note}</div>` : "");
    $("tbRange").textContent = `מסכת ${book.name} · ${heDaf(from)}–${heDaf(to)}`;
  }

  function flash(el) {
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }

  /* ---------- הרכבת הסיכום ---------- */
  function perekBanner(p, cont) {
    return `<div class="perek-banner${cont ? " cont" : ""}">` +
      `<span class="pb-n">פרק ${p.he}</span><span class="pb-name">${p.name}</span>` +
      `${cont ? '<span class="pb-cont">(המשך)</span>' : ""}</div>`;
  }

  function build(id, from, to) {
    const b = books[id];
    const doc = $("doc");
    const pers = perakimIn(b, from, to);
    const toLabel = b.lastOnlyA && to === b.last ? amudA(to) : amudB(to);
    let html = `<header class="doc-head">
      <div class="dh-word">${b.name}</div>
      <div class="dh-mid">
        <div class="dh-title">סיכום מהלך הגמרא · מסכת ${b.name}</div>
        <div class="dh-range">דף ${heDaf(from)} – דף ${heDaf(to)} <span>(${amudA(from)} – ${toLabel})</span></div>
        <div class="dh-per">${pers.map((p) => `פרק ${p.he}: ${p.name}`).join(" · ")}</div>
      </div>
      <div class="dh-legend"><span class="r">כב.</span> = עמוד א<br><span class="r">כב:</span> = עמוד ב</div>
    </header><div class="doc-body">`;

    for (let d = from; d <= to; d++) {
      let body = b.dafim[d] || `<p class="missing">הסיכום לדף זה עדיין לא נכתב.</p>`;
      // באנר פרק: בתחילת המסכת, או בהמשך פרק כשהבחירה מתחילה באמצעו
      let pre = "";
      if (d === b.first) pre = perekBanner(b.perakim[0], false);
      else if (d === from) pre = perekBanner(perekOf(b, d), true);
      body = body.replace(/<div class="perek-mark" data-perek="(\d+)"><\/div>/g,
        (m, n) => perekBanner(b.perakim[+n - 1], false));
      html += `<section class="daf" id="daf-${d}">
        <div class="daf-h"><span class="daf-n">דף ${heDaf(d)}</span><span class="daf-r">${dafRangeLabel(b, d)}</span></div>
        ${pre}<div class="amud first">ע"א</div>${body}
      </section>`;
    }
    html += `</div><footer class="doc-foot">נוצר בסיכומי בקיאות · מסכת ${b.name} ${heDaf(from)}–${heDaf(to)}</footer>`;
    doc.innerHTML = html;

    $("outTitle").textContent = `מסכת ${b.name} · ${heDaf(from)}–${heDaf(to)}`;
    document.title = `סיכום ${b.name} ${heDaf(from)}–${heDaf(to)}`;
    $("home").hidden = true;
    $("nb").hidden = true;
    document.body.classList.remove("mode-nb");
    $("out").hidden = false;
    history.replaceState(null, "", `#${id}/${from}-${to}`);
    window.scrollTo(0, 0);
  }

  /* ---------- אירועים ---------- */
  $("selFrom").addEventListener("change", () => {
    const from = +$("selFrom").value;
    fillTo(Math.max(+$("selTo").value || from, from));
    updateInfo();
  });
  $("selTo").addEventListener("change", () => updateInfo());

  $("btnSeven").addEventListener("click", () => {
    const from = +$("selFrom").value;
    const want = from + SEVEN - 1;
    const to = Math.min(want, book.last);
    fillTo(to);
    updateInfo(want > book.last ? `נשארו רק ${book.last - from + 1} דפים עד סוף המסכת.` : "");
    flash($("selTo").parentElement);
  });

  $("btnGo").addEventListener("click", () => build(book.id, +$("selFrom").value, +$("selTo").value));
  $("btnBack").addEventListener("click", () => {
    $("out").hidden = true;
    $("home").hidden = false;
    history.replaceState(null, "", location.pathname);
    document.title = "סיכומי בקיאות · מסכת תענית";
    window.scrollTo(0, 0);
  });
  $("btnPrint").addEventListener("click", () => window.print());
  $("chkCompact").addEventListener("change", (e) => document.body.classList.toggle("print-roomy", !e.target.checked));
  // שחור-לבן: חל גם על התצוגה, כדי לראות מראש איך זה ייצא בהדפסה
  function setBw(on) {
    document.body.classList.toggle("bw", on);
    $("chkBw").checked = on;
    try { localStorage.setItem("sikum-bw", on ? "1" : "0"); } catch (_) {}
  }
  $("chkBw").addEventListener("change", (e) => setBw(e.target.checked));
  try { if (localStorage.getItem("sikum-bw") === "1") setBw(true); } catch (_) {}
  $("btnLink").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(location.href);
      btn.textContent = "הקישור הועתק ✓";
    } catch (_) {
      btn.textContent = "העתיקו מהשורה למעלה";
    }
    setTimeout(() => (btn.textContent = "העתק קישור"), 1800);
  });

  /* ---------- סיכום למחברת ---------- */
  const LEVELS = ["", "ראשי פרקים", "תמצית", "רגיל", "מורחב", "מלא"];
  let nbState = null; // { id, from, to }

  const esc = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");

  // הופך את טקסט המחברת של דף לרשימת בלוקים לפי הרמה
  function nbBlocks(b, d, level, num, isFirst) {
    const src = b.notebook[d];
    const out = [];
    out.push({ keep: true, html: `<div class="nb-daf">דף ${heDaf(d)} <small>${dafRangeLabel(b, d)}</small></div>` });
    if (!src) { out.push({ html: `<p class="nb-line">(אין עדיין סיכום לדף זה)</p>` }); return out; }
    if (isFirst && !/^\s*%/.test(src)) {
      const p = perekOf(b, d);
      out.splice(1, 0, { keep: true, html: `<div class="nb-perek">פרק ${p.he}: ${p.name} <small>(המשך)</small></div>` });
    }
    const lines = src.split("\n");
    // קטע שאין בו אף שורה ברמה שנבחרה מקבל את השורה העיקרית שלו (מרמה 2 ומעלה)
    const promote = new Set();
    if (level >= 2) {
      let best = null, any = false;
      const close = () => { if (best && !any) promote.add(best.i); best = null; any = false; };
      lines.forEach((raw, i) => {
        const t = raw.trim();
        if (/^#/.test(t)) { close(); return; }
        const mm = t.match(/^(\d)>?\s+/) || t.match(/^t(\d)/);
        if (!mm) return;
        const lv = +mm[1];
        if (lv <= level) any = true;
        if (/^\d/.test(t) && (!best || lv < best.lv)) best = { i, lv };
      });
      close();
    }
    let table = null, sec = null;
    const flushTable = () => {
      if (table && !table.dead && table.rows.length) {
        const [head, ...rows] = table.rows;
        out.push({ html: (table.cap ? `<div class="nb-cap">${inline(table.cap)}</div>` : "") +
          `<table class="nb-t"><tr>${head.map((c) => `<th>${inline(c)}</th>`).join("")}</tr>` +
          rows.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join("")}</tr>`).join("") + `</table>` });
      }
      table = null;
    };
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim();
      if (line.startsWith("|")) {
        if (table) table.rows.push(line.slice(1).split("|").map((c) => c.trim()));
        continue;
      }
      flushTable();
      if (!line) continue;
      let m;
      if ((m = line.match(/^%(\d)$/))) {
        const p = b.perakim[+m[1] - 1];
        out.push({ keep: true, html: `<div class="nb-perek">פרק ${p.he}: ${p.name}</div>` });
      } else if (line === "~") {
        out.push({ keep: true, html: `<div class="nb-amud">ע"ב</div>` });
      } else if ((m = line.match(/^=\s*(.+)$/))) {
        out.push({ html: `<div class="nb-hadran">${inline(m[1])}</div>` });
      } else if ((m = line.match(/^#\s*(.+?)(?:\s*@(.+))?$/))) {
        num.n++;
        sec = { keep: true, html: `<div class="nb-h"><span class="nb-num">${num.n}.</span> ${inline(m[1])}${m[2] ? ` <span class="nb-ref">(${esc(m[2])})</span>` : ""}</div>` };
        out.push(sec);
      } else if ((m = line.match(/^t(\d)\s*(.*)$/))) {
        table = { cap: m[2], rows: [], dead: +m[1] > level };
      } else if ((m = line.match(/^(\d)(>?)\s+(.+)$/))) {
        if (+m[1] <= level || promote.has(li)) out.push({ html: `<p class="nb-line${m[2] ? " sub" : ""}">${inline(m[3])}</p>` });
      }
    }
    flushTable();
    return out;
  }

  function nbRender() {
    const { id, from, to } = nbState;
    const b = books[id];
    const level = +$("nbLevel").value;
    const num = { n: 0 };
    let blocks = [];
    for (let d = from; d <= to; d++) blocks = blocks.concat(nbBlocks(b, d, level, num, d === from));

    const host = $("nbPages");
    host.innerHTML = "";
    const title = `מסכת ${b.name} · דף ${heDaf(from)}${to > from ? "–" + heDaf(to) : ""}`;
    let page, body, pages = [];
    const newPage = () => {
      page = document.createElement("div");
      page.className = "nb-page";
      page.innerHTML = `<div class="nb-head"><span>${title}</span><span>סיכום למחברת · ${LEVELS[level]}</span></div><div class="nb-body"></div><div class="nb-foot"></div>`;
      host.appendChild(page);
      body = page.querySelector(".nb-body");
      pages.push(page);
    };
    newPage();
    const fits = () => body.scrollHeight <= body.clientHeight + 1;
    for (let i = 0; i < blocks.length; i++) {
      // כותרת / דף / פרק נשארים צמודים לבלוק שאחריהם
      let html = blocks[i].html, j = i;
      while (blocks[j].keep && j + 1 < blocks.length) { j++; html += blocks[j].html; }
      const wrap = document.createElement("div");
      wrap.className = "nb-blk";
      wrap.innerHTML = html;
      body.appendChild(wrap);
      if (!fits() && body.children.length > 1) {
        body.removeChild(wrap);
        newPage();
        body.appendChild(wrap);
      }
      i = j;
    }
    pages.forEach((p, k) => (p.querySelector(".nb-foot").textContent = `עמוד ${k + 1} מתוך ${pages.length}`));
    const lines = host.querySelectorAll(".nb-line").length;
    const words = [...host.querySelectorAll(".nb-body")].map((x) => x.innerText).join(" ").split(/\s+/).length;
    $("nbInfo").innerHTML = `<b>${LEVELS[level]}</b> · ${pages.length} ${pages.length === 1 ? "עמוד" : "עמודים"} · ${num.n} קטעים · ${lines} שורות · כ-${Math.round(words / 10) * 10} מילים`;
    $("nbLevel").style.setProperty("--p", ((level - 1) / 4) * 100 + "%");
    document.querySelectorAll(".m-ticks span").forEach((el, k) => el.classList.toggle("on", k + 1 === level));
    history.replaceState(null, "", `#${id}/${from}-${to}/m${level}`);
    try { localStorage.setItem("sikum-level", level); } catch (_) {}
  }

  function buildNotebook(id, from, to, level) {
    nbState = { id, from, to };
    const b = books[id];
    if (level) $("nbLevel").value = level;
    else { try { const v = localStorage.getItem("sikum-level"); if (v) $("nbLevel").value = v; } catch (_) {} }
    $("nbTitle").textContent = `סיכום למחברת · מסכת ${b.name} ${heDaf(from)}–${heDaf(to)}`;
    document.title = `מחברת ${b.name} ${heDaf(from)}–${heDaf(to)}`;
    $("home").hidden = true;
    $("out").hidden = true;
    $("nb").hidden = false;
    document.body.classList.add("mode-nb");
    window.scrollTo(0, 0);
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(nbRender);
    nbRender();
  }

  let nbTimer = 0;
  $("nbLevel").addEventListener("input", () => { clearTimeout(nbTimer); nbTimer = setTimeout(nbRender, 60); });
  document.querySelectorAll(".m-ticks span").forEach((el, k) => el.addEventListener("click", () => { $("nbLevel").value = k + 1; nbRender(); }));
  $("btnNb").addEventListener("click", () => buildNotebook(book.id, +$("selFrom").value, +$("selTo").value));
  $("nbBack").addEventListener("click", () => {
    $("nb").hidden = true;
    $("home").hidden = false;
    document.body.classList.remove("mode-nb");
    history.replaceState(null, "", location.pathname);
    document.title = "סיכומי בקיאות · מסכת תענית";
    window.scrollTo(0, 0);
  });
  $("nbPrint").addEventListener("click", () => window.print());

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[data-lib="${src}"]`)) return res();
      const s = document.createElement("script");
      s.src = src; s.dataset.lib = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }

  $("nbPdf").addEventListener("click", async () => {
    const btn = $("nbPdf");
    const label = btn.textContent;
    btn.disabled = true;
    try {
      btn.textContent = "טוען…";
      await loadScript("lib/html2canvas.min.js");
      await loadScript("lib/jspdf.umd.min.js");
      if (document.fonts) await document.fonts.ready;
      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ orientation: "p", unit: "mm", format: "a4", compress: true });
      const pages = [...document.querySelectorAll("#nbPages .nb-page")];
      for (let i = 0; i < pages.length; i++) {
        btn.textContent = `מכין עמוד ${i + 1} מתוך ${pages.length}…`;
        const canvas = await window.html2canvas(pages[i], { scale: 2.2, backgroundColor: "#ffffff", useCORS: true, logging: false });
        if (i > 0) pdf.addPage();
        pdf.addImage(canvas.toDataURL("image/jpeg", 0.9), "JPEG", 0, 0, 210, 297);
      }
      const { id, from, to } = nbState;
      pdf.save(`${id}-${from}-${to}-machberet-${$("nbLevel").value}.pdf`);
    } catch (err) {
      alert("לא הצלחנו ליצור את הקובץ. אפשר ללחוץ על \"הדפסה\" ולבחור \"שמירה כ-PDF\".");
    } finally {
      btn.disabled = false;
      btn.textContent = label;
    }
  });

  /* ---------- טעינה ---------- */
  function fromHash() {
    const m = location.hash.match(/^#(\w+)\/(\d+)-(\d+)(?:\/m([1-5]))?$/);
    if (!m || !books[m[1]]) return;
    const b = books[m[1]];
    const from = Math.max(b.first, Math.min(+m[2], b.last));
    const to = Math.max(from, Math.min(+m[3], b.last));
    selectBook(b.id, from, to);
    if (m[4]) buildNotebook(b.id, from, to, +m[4]);
    else build(b.id, from, to);
  }
  renderMasechtot();
  fromHash();
  window.addEventListener("hashchange", fromHash);
})();
