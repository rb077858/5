// Mishnah summaries: pick seder → tractate → chapter → mishna, or browse every mishna from the shortest to the longest.
// Data (built by build/build.py): data/index.json (structure and word counts), data/text/<id>.json, data/sum/<id>.json.
'use strict';
const $ = s => document.querySelector(s);
const V = 3;                                 // raise when the data changes, so browsers do not keep the old files
const S = { index: null, all: [], byKey: new Map(), cache: {}, cur: null, list: [], shown: 0, reverse: false,
  by: localStorage.getItem('mishna-by') === 'sum' ? 'sum' : 'text' };   // rank by the length of the mishna or of its summary

// ---------- Hebrew numerals ----------
const ONES = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'], TENS = ['', 'י', 'כ', 'ל', 'מ', 'נ', 'ס', 'ע', 'פ', 'צ'];
function heNum(n) {
  if (n === 15) return 'טו'; if (n === 16) return 'טז';
  return TENS[Math.floor(n / 10)] + ONES[n % 10];
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

async function getJSON(url) {
  const r = await fetch(url + '?v=' + V);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return r.json();
}
async function load(tid) {
  if (!S.cache[tid]) S.cache[tid] = Promise.all([getJSON('data/text/' + tid + '.json'), getJSON('data/sum/' + tid + '.json')])
    .then(([text, sum]) => ({ text, sum }));
  return S.cache[tid];
}

// ---------- setup ----------
async function start() {
  S.index = await getJSON('data/index.json');
  for (const seder of S.index) for (const t of seder.tractates) {
    t.seder = seder;
    t.words.forEach((ch, c) => ch.forEach((w, i) => {
      const m = { t, c: c + 1, i: i + 1, w, l: t.letters[c][i], sw: t.sumWords[c][i], sl: t.sumLetters[c][i], n: S.all.length };
      S.all.push(m); S.byKey.set(key(m), m);
    }));
  }
  rankAll();
  $('#count').textContent = $('#countB').textContent = S.all.length.toLocaleString('he');
  for (const s of S.index) {
    $('#sSeder').add(new Option('סדר ' + s.he, s.id));
    $('#fSeder').add(new Option('סדר ' + s.he, s.id));
  }
  $('#sSeder').onchange = () => go(tractateOf($('#sSeder').value), 1, 1);
  $('#sTractate').onchange = () => go(findT($('#sTractate').value), 1, 1);
  $('#sChapter').onchange = () => go(S.cur.t, +$('#sChapter').value, 1);
  $('#sMishna').onchange = () => go(S.cur.t, S.cur.c, +$('#sMishna').value);
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  $('#random').onclick = () => { const m = S.all[Math.floor(Math.random() * S.all.length)]; go(m.t, m.c, m.i); };
  $('#fSeder').onchange = $('#fText').oninput = () => buildList();
  $('#flip').onclick = () => { S.reverse = !S.reverse; buildList(); };
  $('#fBy').onchange = () => { setBy($('#fBy').value); buildList(); };
  setBy(S.by);
  for (const s of S.index) $('#rSeder').add(new Option('סדר ' + s.he, s.id));
  $('#rBy').value = localStorage.getItem('mishna-run-by') || 'sum';
  $('#rBy').onchange = $('#rSeder').onchange = $('#rText').oninput = () => { localStorage.setItem('mishna-run-by', $('#rBy').value); S.skip = new Set(); runShow(); };
  $('#rSkip').onclick = () => { if (S.run) { S.skip.add(key(S.run)); runShow(); } };
  $('#rDone').onclick = () => { if (S.run) { setDone(S.run, true); runShow(); scrollTo({ top: 0, behavior: 'smooth' }); } };
  $('#doneBtn').onclick = () => setDone(S.cur, !isDone(S.cur));
  $('#fHide').onchange = () => buildList();
  $('#rows').addEventListener('click', e => {
    const b = e.target.closest('.tick'); if (!b) return;
    e.preventDefault(); const m = S.all[+b.dataset.n]; setDone(m, !isDone(m));
  });
  $('#impBtn').onclick = doImport;
  $('#expBtn').onclick = doExport;
  initCloud();
  new IntersectionObserver(e => { if (e[0].isIntersecting) more(); }, { rootMargin: '600px' }).observe($('#more'));
  addEventListener('hashchange', route);
  route();
}
const key = m => m.t.id + '/' + m.c + '/' + m.i;
const findT = id => S.index.flatMap(s => s.tractates).find(t => t.id === id);
const tractateOf = sid => S.index.find(s => s.id === sid).tractates[0];
const nameOf = m => m.t.he + ' ' + heNum(m.c) + ', ' + heNum(m.i);

// two length ranks, of the mishna and of its summary: words, then letters, then the order of the book
function rankAll() {
  S.sortedText = [...S.all].sort((a, b) => a.w - b.w || a.l - b.l || a.n - b.n);
  S.sortedText.forEach((m, r) => m.rank = r + 1);
  S.sortedSum = [...S.all].sort((a, b) => a.sw - b.sw || a.sl - b.sl || a.n - b.n);
  S.sortedSum.forEach((m, r) => m.srank = r + 1);
}
const sorted = () => S.by === 'sum' ? S.sortedSum : S.sortedText;
const lenOf = m => S.by === 'sum' ? m.sw : m.w;
const rankOf = m => S.by === 'sum' ? m.srank : m.rank;
function setBy(by) {
  S.by = by; localStorage.setItem('mishna-by', by); $('#fBy').value = by;
  $('#byWhat').textContent = by === 'sum' ? 'שההסבר שלה הקצר ביותר' : 'הקצרה ביותר';
  $('#byWhatB').textContent = by === 'sum' ? 'שההסבר שלה הארוך ביותר' : 'הארוכה ביותר';
  $('#byNote').textContent = by === 'sum' ? 'אורך ההסבר' : 'אורך המשנה';
}

// ---------- routing ----------
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const view = ['list', 'run', 'me'].includes(h) ? h : 'pick';
  for (const v of ['pick', 'list', 'run', 'me']) {
    $('#' + v).hidden = v !== view;
    $('#tab' + v[0].toUpperCase() + v.slice(1)).classList.toggle('on', v === view);
  }
  if (view === 'list') { if (!S.list.length || S.jumpTo) buildList(); return; }
  if (view === 'run') return runShow();
  if (view === 'me') return renderMe();
  let [tid, c, i] = h.split('/');
  let m = S.byKey.get(tid + '/' + c + '/' + i);
  if (!m) {
    const last = S.byKey.get(localStorage.getItem('mishna-last') || '');
    m = last || S.all[0];
    history.replaceState(null, '', '#/' + key(m));
  }
  show(m);
}
function go(t, c, i) { location.hash = '#/' + t.id + '/' + c + '/' + i; }
function step(d) { const m = S.all[S.cur.n + d]; if (m) go(m.t, m.c, m.i); }

// ---------- one mishna ----------
async function show(m) {
  S.cur = m;
  localStorage.setItem('mishna-last', key(m));
  fillSelects(m);
  $('#crumbs').textContent = 'סדר ' + m.t.seder.he + ' · מסכת ' + m.t.he;
  $('#title').textContent = 'פרק ' + heNum(m.c) + ', משנה ' + heNum(m.i);
  document.title = m.t.he + ' ' + heNum(m.c) + ', ' + heNum(m.i) + ' · סיכומי משנה';
  $('#prev').disabled = m.n === 0; $('#next').disabled = m.n === S.all.length - 1;
  $('#summary').textContent = '…'; $('#mtext').textContent = '';
  paintDone();
  const d = await load(m.t.id);
  if (S.cur !== m) return;
  const sum = d.sum[m.c - 1][m.i - 1], text = d.text[m.c - 1][m.i - 1];
  $('#summary').textContent = sum || 'להסבר של המשנה הזאת עוד לא הגיע התור. בינתיים אפשר לקרוא את לשון המשנה למטה.';
  $('#summary').classList.toggle('empty', !sum);
  $('#textBox').open = !sum || $('#textBox').open;
  $('#mtext').textContent = text;
  $('#meta').innerHTML = `<span class="pill">${m.w} מילים</span>`
    + `<a class="pill" href="#/list" data-by="text">מקום ${m.rank.toLocaleString('he')} מתוך ${S.all.length.toLocaleString('he')} באורך המשנה</a>`
    + `<a class="pill" href="#/list" data-by="sum">מקום ${m.srank.toLocaleString('he')} באורך ההסבר</a>`
    + `<span class="pill">${d.text[m.c - 1].length} משניות בפרק</span>`;
  $('#meta').querySelectorAll('[data-by]').forEach(a => a.onclick = () => {
    S.jumpTo = m;
    if (S.by !== a.dataset.by) { setBy(a.dataset.by); S.list = []; }
  });
}
function fillSelects(m) {
  const opts = (el, list, val) => { el.innerHTML = ''; list.forEach(([v, l]) => el.add(new Option(l, v))); el.value = val; };
  opts($('#sSeder'), S.index.map(s => [s.id, 'סדר ' + s.he]), m.t.seder.id);
  opts($('#sTractate'), m.t.seder.tractates.map(t => [t.id, t.he]), m.t.id);
  opts($('#sChapter'), m.t.words.map((_, c) => [c + 1, 'פרק ' + heNum(c + 1)]), m.c);
  opts($('#sMishna'), m.t.words[m.c - 1].map((_, i) => [i + 1, 'משנה ' + heNum(i + 1)]), m.i);
}

// ---------- the list, shortest to longest ----------
function buildList() {
  const sid = $('#fSeder').value, q = $('#fText').value.trim().replace(/^מסכת\s*/, '');
  const hide = $('#fHide').checked;
  S.list = sorted().filter(m => (!sid || m.t.seder.id === sid) && (!q || m.t.he.includes(q)) && !(hide && isDone(m)));
  if (S.reverse) S.list.reverse();
  $('#flipLbl').textContent = S.reverse ? 'מהארוכה לקצרה' : 'מהקצרה לארוכה';
  $('#rows').innerHTML = ''; S.shown = 0;
  if (!S.list.length) $('#rows').innerHTML = '<li class="card">אין משניות שמתאימות לסינון.</li>';
  const j = S.jumpTo; S.jumpTo = null;
  const until = j ? S.list.indexOf(j) + 20 : 0;
  more(Math.max(until, 150));
  if (j) requestAnimationFrame(() => { const r = document.getElementById('r' + j.n); if (r) { r.classList.add('hit'); r.scrollIntoView({ block: 'center' }); } });
}
const MAXW = () => lenOf(sorted()[sorted().length - 1]);
function more(n = 150) {
  if ($('#list').hidden || S.shown >= S.list.length) return;
  const part = S.list.slice(S.shown, S.shown + n);
  S.shown += part.length;
  const max = MAXW();
  $('#rows').insertAdjacentHTML('beforeend', part.map(m => `<li><a class="row${isDone(m) ? ' isdone' : ''}" id="r${m.n}" href="#/${key(m)}">
    <span class="rank">${rankOf(m)}</span>
    <span class="name">${esc(nameOf(m))}<small>סדר ${esc(m.t.seder.he)}</small></span>
    <span class="len">${lenOf(m)} מילים</span>
    <button class="tick${isDone(m) ? ' on' : ''}" data-n="${m.n}" title="סיכמתי לדף">✓</button>
    <span class="bar"><i style="width:${(100 * lenOf(m) / max).toFixed(1)}%"></i></span>
  </a></li>`).join(''));
}

// ---------- what I have summarized (kept on this device, and on the server once signed in to the site's account) ----------
// The page's account (index.html, account/account.js: name + phone) is shared with every site of the repo.
// The list is mishna_progress/{account}: { done: { "<tractate>:<chapter>:<mishna>": ms } }.
const P = { done: JSON.parse(localStorage.getItem('mishna-done') || '{}'), tags: JSON.parse(localStorage.getItem('mishna-tags') || '{}'), fb: null, acct: null, name: '', ready: false, ref: null };
S.skip = new Set();
const dk = m => m.t.id + ':' + m.c + ':' + m.i;
const isDone = m => !!P.done[dk(m)];
function saveLocal() { localStorage.setItem('mishna-done', JSON.stringify(P.done)); localStorage.setItem('mishna-tags', JSON.stringify(P.tags)); }

// ---------- tags: tags: { "<tractate>:<chapter>:<mishna>": ["tag", ...] } in the same document ----------
const tagsOf = m => P.tags[dk(m)] || [];
const cleanTag = t => t.replace(/\s+/g, ' ').trim().slice(0, 30);
function allTags() {          // every tag in use, most used first
  const n = new Map();
  for (const l of Object.values(P.tags)) for (const t of l) n.set(t, (n.get(t) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'he'));
}
function setTags(m, list) {
  const k = dk(m), next = [...new Set(list.map(cleanTag).filter(Boolean))].slice(0, 12);
  if (next.length) P.tags[k] = next; else delete P.tags[k];
  saveLocal(); repaint();
  if (P.ref) {
    const { F } = P.fb;
    F.setDoc(P.ref, { tags: { [k]: next.length ? next : F.deleteField() }, at: F.serverTimestamp() }, { merge: true })
      .catch(e => toast('השמירה בחשבון נכשלה: ' + (e.code || e.message)));
  }
}
const toggleTag = (m, t) => setTags(m, tagsOf(m).includes(t) ? tagsOf(m).filter(x => x !== t) : [...tagsOf(m), t]);
// the editor: this mishna's tags (✕ removes), the tags used on other mishnayot (one tap adds), and a box for a new one
function tagEditor(box, m) {
  if (!box) return;
  if (!m) { box.innerHTML = ''; return; }
  const mine = tagsOf(m), sug = allTags().map(x => x[0]).filter(t => !mine.includes(t));
  box.innerHTML = `<div class="tags-line"><span class="tlabel">🏷️ תגים</span>
    ${mine.map(t => `<button class="tag on" data-t="${esc(t)}" title="הסרה">${esc(t)} ✕</button>`).join('') || '<span class="acc-note">אין עדיין</span>'}</div>
    ${sug.length ? `<div class="tags-line">${sug.map(t => `<button class="tag" data-t="${esc(t)}">+ ${esc(t)}</button>`).join('')}</div>` : ''}
    <form class="tag-new"><input name="t" maxlength="30" placeholder="תג חדש…" autocomplete="off"><button class="btn">הוספה</button></form>`;
  box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { toggleTag(m, b.dataset.t); tagEditor(box, m); });
  box.querySelector('form').onsubmit = e => {
    e.preventDefault(); const t = cleanTag(e.target.t.value); if (!t) return;
    if (!tagsOf(m).includes(t)) setTags(m, [...tagsOf(m), t]);
    tagEditor(box, m); box.querySelector('input').focus();
  };
}
function setDone(m, on) { setMany([m], on); }
function setMany(list, on) {
  const now = Date.now(), ch = {};
  for (const m of list) { const k = dk(m); if (on) { if (!P.done[k]) { P.done[k] = now; ch[k] = now; } } else if (P.done[k]) { delete P.done[k]; ch[k] = null; } }
  saveLocal(); repaint();
  if (P.ref && Object.keys(ch).length) {
    const { F } = P.fb;
    const done = {}; for (const [k, v] of Object.entries(ch)) done[k] = v === null ? F.deleteField() : v;
    F.setDoc(P.ref, { done, at: F.serverTimestamp() }, { merge: true }).catch(e => toast('השמירה בחשבון נכשלה: ' + (e.code || e.message)));
  }
}
function repaint() {
  paintDone();
  document.querySelectorAll('.row').forEach(r => {
    const m = S.all[+r.id.slice(1)], on = isDone(m);
    r.classList.toggle('isdone', on); r.querySelector('.tick').classList.toggle('on', on);
  });
  if (!$('#me').hidden) renderMe();
  runHead();
  if (S.cur && !document.activeElement?.closest?.('#tagBox')) tagEditor($('#tagBox'), S.cur);
  if (S.run && !$('#run').hidden && !document.activeElement?.closest?.('#rTagBox')) tagEditor($('#rTagBox'), S.run);
}
function paintDone() {
  if (!S.cur) return;
  tagEditor($('#tagBox'), S.cur);
  const on = isDone(S.cur);
  $('#doneBtn').classList.toggle('on', on);
  $('#doneBtn').textContent = on ? '✓ סיכמתי את המשנה הזאת לדף (לחיצה מבטלת)' : '✍️ סימון: סיכמתי את המשנה הזאת לדף';
}
function toast(t) {
  let el = $('#toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.append(el);
    Object.assign(el.style, { position: 'fixed', bottom: '20px', left: '50%', transform: 'translateX(-50%)', background: 'var(--deep)', color: '#fff', padding: '10px 16px', borderRadius: '12px', zIndex: 99, maxWidth: '90vw' }); }
  el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(() => el.hidden = true, 3500);
}

async function initCloud() {
  for (let i = 0; !self.mishnaAcc && i < 100; i++) await new Promise(r => setTimeout(r, 100));
  const acc = self.mishnaAcc;
  if (!acc) { P.ready = true; renderMe(); return; }
  P.fb = await acc.fb().catch(() => null);
  let unsub = null;
  acc.on(st => {
    if (st.loading) return;
    P.ready = true;
    const acct = st.user && !st.blocked ? st.acct : null;
    P.name = st.user?.firstName || '';
    if (acct === P.acct) { renderMe(); runHead(); return; }
    if (unsub) { unsub(); unsub = null; }
    if (P.acct && !acct) { P.done = {}; P.tags = {}; saveLocal(); repaint(); }   // signed out: the list stays in the account, not on this device
    P.acct = acct;
    P.ref = acct && P.fb ? P.fb.F.doc(P.fb.db, 'mishna_progress', acct) : null;
    renderMe(); runHead();
    if (!P.ref) return;
    const { F } = P.fb;
    let first = true;
    unsub = F.onSnapshot(P.ref, snap => {
      const cloud = snap.data()?.done || {}, ctags = snap.data()?.tags || {};
      if (first) {          // what was marked on this device before signing in goes up to the account
        first = false;
        const up = {}; for (const [k, v] of Object.entries(P.done)) if (!cloud[k]) up[k] = v;
        const upT = {}; for (const [k, v] of Object.entries(P.tags)) if (!ctags[k]) upT[k] = v;
        if (Object.keys(up).length || Object.keys(upT).length) F.setDoc(P.ref, { done: up, tags: upT, at: F.serverTimestamp() }, { merge: true }).catch(e => toast('השמירה בחשבון נכשלה: ' + (e.code || e.message)));
        P.done = { ...cloud, ...up }; P.tags = { ...ctags, ...upT };
      } else { P.done = { ...cloud }; P.tags = { ...ctags }; }
      saveLocal(); repaint();
    }, e => toast('לא הצלחתי לקרוא מהחשבון: ' + (e.code || e.message)));
  });
}

function renderMe() {
  if ($('#me').hidden) return;
  const n = Object.keys(P.done).length, all = S.all.length;
  $('#gBox').innerHTML = !P.ready ? '…' : !P.fb ? '<p class="acc-note">אין חיבור לשרת. הסימונים נשמרים רק במכשיר הזה.</p>'
    : P.acct ? `<p>מחובר בתור <b>${esc(P.name)}</b>. כל מה שתסמן נשמר בחשבון, ומופיע בכל מכשיר שתיכנס ממנו עם מספר הטלפון שלך.</p>`
    : `<p class="acc-note">בלי כניסה, הסימונים נשמרים רק בדפדפן הזה. אחרי כניסה עם מספר הטלפון (החשבון של כל אתרי המחזור) הם נשמרים בחשבון, ומה שכבר סימנת כאן יעלה אליו.</p><button class="gbtn" id="gIn">כניסה / הרשמה עם מספר טלפון</button>`;
  $('#gIn')?.addEventListener('click', () => self.mishnaAcc?.openLogin());
  const per = S.index.map(s => { const ms = S.all.filter(m => m.t.seder === s); return [s, ms.filter(isDone).length, ms.length]; });
  const tr = S.index.flatMap(s => s.tractates).map(t => [t, S.all.filter(m => m.t === t && isDone(m)).length]).filter(x => x[1]);
  $('#stats').innerHTML = `<p>סיכמת <b>${n.toLocaleString('he')}</b> משניות מתוך ${all.toLocaleString('he')} (${(100 * n / all).toFixed(1)}%).</p>
    <div class="progress"><i style="width:${(100 * n / all).toFixed(2)}%"></i></div>
    <div class="stats">${per.map(([s, d, t]) => `<div>סדר ${esc(s.he)}<b>${d} / ${t}</b></div>`).join('')}</div>
    ${tr.length ? `<p class="acc-note">לפי מסכת: ${tr.map(([t, d]) => esc(t.he) + ' ' + d + '/' + t.words.flat().length).join(' · ')}</p>` : ''}`;
  renderDoneList();
}

// ---------- the list of what I summarized, with tags ----------
// filter by a tag; "quick tag": pick one tag, then one tap on a row adds or removes it there
S.dl = { filter: '', quick: '', order: 'new', open: null, shown: 60 };
function renderDoneList() {
  const box = $('#doneList'); if (!box || $('#me').hidden) return;
  if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // don't wipe what is being typed
  const D = S.dl, tags = allTags();
  if (D.filter && D.filter !== '∅' && !tags.some(x => x[0] === D.filter)) D.filter = '';
  let l = S.all.filter(isDone);
  const untagged = l.filter(m => !tagsOf(m).length).length;
  if (D.filter === '∅') l = l.filter(m => !tagsOf(m).length);
  else if (D.filter) l = l.filter(m => tagsOf(m).includes(D.filter));
  if (D.order === 'new') l.sort((a, b) => P.done[dk(b)] - P.done[dk(a)]);
  const chip = (v, label, on, attr) => `<button class="tag${on ? ' on' : ''}" ${attr}="${esc(v)}">${label}</button>`;
  box.innerHTML = !S.all.some(isDone) ? '<p class="acc-note">עוד לא סימנת אף משנה. מסמנים "סיכמתי לדף" בדף המשנה, ברשימה לפי אורך, או בלשונית "ברצף".</p>' : `
    <div class="tags-line"><span class="tlabel">הצגה</span>${chip('', 'הכל', !D.filter, 'data-f')}${chip('∅', `בלי תג (${untagged})`, D.filter === '∅', 'data-f')}
      ${tags.map(([t, n]) => chip(t, esc(t) + ' (' + n + ')', D.filter === t, 'data-f')).join('')}</div>
    <div class="tags-line"><span class="tlabel">סימון מהיר</span>${chip('', 'כבוי', !D.quick, 'data-q')}
      ${[...tags.map(x => x[0]), ...(D.quick && !tags.some(x => x[0] === D.quick) ? [D.quick] : [])].map(t => chip(t, esc(t), D.quick === t, 'data-q')).join('')}
      <form class="tag-new inline" id="qNew"><input name="t" maxlength="30" placeholder="תג חדש לסימון מהיר" autocomplete="off"><button class="btn">בחירה</button></form></div>
    ${D.quick ? `<p class="acc-note">לחיצה על משנה מוסיפה לה את התג <b>${esc(D.quick)}</b> (לחיצה נוספת מסירה).</p>` : ''}
    <div class="tags-line"><span class="tlabel">סדר</span>${chip('new', 'אחרון שסימנתי', D.order === 'new', 'data-o')}${chip('book', 'לפי סדר המשנה', D.order === 'book', 'data-o')}</div>
    <p class="acc-note">${l.length.toLocaleString('he')} משניות</p>
    <ul class="dlist">${l.slice(0, D.shown).map(m => {
      const k = dk(m), tg = tagsOf(m), q = D.quick && tg.includes(D.quick);
      return `<li data-k="${k}" class="${q ? 'qon' : ''}">
        <div class="dl-top">${D.quick ? `<button class="tick${q ? ' on' : ''}" data-qt>${q ? '✓' : '+'}</button>` : ''}
          <a href="#/${key(m)}">${esc(nameOf(m))}</a>
          <span class="dl-tags">${tg.map(t => `<span class="tag small">${esc(t)}</span>`).join('')}</span>
          <button class="btn small" data-ed>${D.open === k ? 'סגירה' : '🏷️'}</button></div>
        ${D.open === k ? '<div class="tagbox"></div>' : ''}</li>`;
    }).join('')}</ul>
    ${l.length > D.shown ? '<button class="btn" id="dlMore">עוד…</button>' : ''}`;
  const re = () => renderDoneList();
  box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { D.filter = b.dataset.f; D.shown = 60; re(); });
  box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { D.quick = b.dataset.q; re(); });
  box.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { D.order = b.dataset.o; re(); });
  box.querySelector('#qNew')?.addEventListener('submit', e => { e.preventDefault(); const t = cleanTag(e.target.t.value); if (!t) return; D.quick = t; e.target.t.value = ''; e.target.t.blur(); re(); });
  box.querySelector('#dlMore')?.addEventListener('click', () => { D.shown += 100; re(); });
  box.querySelectorAll('li').forEach(li => {
    const m = S.byKey.get(li.dataset.k.replace(/:/g, '/'));
    li.querySelector('[data-ed]').onclick = () => { D.open = D.open === li.dataset.k ? null : li.dataset.k; re(); };
    if (D.quick) {
      li.querySelector('[data-qt]').onclick = () => toggleTag(m, D.quick);
      li.querySelector('.dl-top').onclick = e => { if (!e.target.closest('a,button')) toggleTag(m, D.quick); };
    }
    const tb = li.querySelector('.tagbox'); if (tb) tagEditor(tb, m);
  });
}

// ---------- one after another ----------
function runList() {
  const by = $('#rBy').value, sid = $('#rSeder').value, q = $('#rText').value.trim().replace(/^מסכת\s*/, '');
  const base = by === 'sum' ? S.sortedSum : by === 'text' ? S.sortedText : S.all;
  return base.filter(m => (!sid || m.t.seder.id === sid) && (!q || m.t.he.includes(q)));
}
function runHead() {
  if ($('#run').hidden) return;
  const l = runList(), d = l.filter(isDone).length;
  $('#rBar').style.width = (l.length ? 100 * d / l.length : 0).toFixed(2) + '%';
  $('#rNote').textContent = `סיכמת ${d.toLocaleString('he')} מתוך ${l.length.toLocaleString('he')} משניות ברשימה הזאת`
    + (P.acct ? '' : ' · בלי כניסה הסימונים נשמרים רק בדפדפן הזה (כניסה: כפתור "כניסה" למעלה)');
}
async function runShow() {
  runHead();
  let l = runList().filter(m => !isDone(m));
  let m = l.find(m => !S.skip.has(key(m)));
  if (!m && l.length) { S.skip = new Set(); m = l[0]; }
  S.run = m || null;
  $('#rCard').hidden = !m;
  if (!m) { $('#rNote').textContent += ' · סיימת את כל המשניות ברשימה הזאת! 🎉'; return; }
  $('#rCrumbs').textContent = 'סדר ' + m.t.seder.he + ' · מסכת ' + m.t.he;
  $('#rTitle').textContent = 'פרק ' + heNum(m.c) + ', משנה ' + heNum(m.i);
  $('#rOpen').href = '#/' + key(m);
  tagEditor($('#rTagBox'), m);
  $('#rSummary').textContent = '…'; $('#rMtext').textContent = '';
  const d = await load(m.t.id);
  if (S.run !== m) return;
  $('#rSummary').textContent = d.sum[m.c - 1][m.i - 1];
  $('#rMtext').textContent = d.text[m.c - 1][m.i - 1];
}

// ---------- import / export: "מסכת ערלה פרק א' משנה א'" ----------
const VAL = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ך: 20, ל: 30, מ: 40, ם: 40, נ: 50, ן: 50, ס: 60, ע: 70, פ: 80, ף: 80, צ: 90, ץ: 90, ק: 100 };
function parseNum(s) {
  s = s.replace(/["'׳״`]/g, '');
  if (/^\d+$/.test(s)) return +s;
  let n = 0; for (const ch of s) { if (!VAL[ch]) return NaN; n += VAL[ch]; } return n || NaN;
}
const strip = s => s.replace(/["'׳״\s-]/g, '');
function findTractate(name) {
  const ts = S.index.flatMap(s => s.tractates);
  const n = strip(name.replace(/^מסכת\s*/, ''));
  let hit = ts.filter(t => strip(t.he) === n);
  if (hit.length !== 1) { const loose = x => strip(x).replace(/[יו]/g, ''); hit = ts.filter(t => loose(t.he) === loose(n)); }
  return hit.length === 1 ? hit[0] : null;
}
function parseLine(line) {
  const L = line.trim().replace(/[,.:;]+$/, '');
  if (!L) return null;
  const r = /^(?:מסכת\s+)?(.+?)\s+פרק\s+(\S+)(?:\s+(?:משנה|משניות|משנ')\s+(\S+?)(?:\s*[-–]\s*(\S+))?)?$/.exec(L);
  if (!r) return { bad: line };
  const t = findTractate(r[1]); if (!t) return { bad: line, why: 'לא מצאתי מסכת בשם "' + r[1] + '"' };
  const c = parseNum(r[2]); if (!(c >= 1 && c <= t.words.length)) return { bad: line, why: 'אין פרק כזה במסכת ' + t.he };
  const cnt = t.words[c - 1].length;
  const a = r[3] ? parseNum(r[3]) : 1, b = r[4] ? parseNum(r[4]) : r[3] ? a : cnt;
  if (!(a >= 1 && b <= cnt && a <= b)) return { bad: line, why: 'אין משנה כזאת בפרק (יש בו ' + cnt + ')' };
  const ms = []; for (let i = a; i <= b; i++) ms.push(S.byKey.get(t.id + '/' + c + '/' + i));
  return { ms };
}
function doImport() {
  const lines = $('#impText').value.split(/\n/), ok = [], bad = [];
  for (const line of lines) { const p = parseLine(line); if (!p) continue; if (p.ms) ok.push(...p.ms); else bad.push(p); }
  const fresh = ok.filter(m => !isDone(m));
  setMany(ok, true);
  $('#impOut').innerHTML = `סומנו ${ok.length} משניות (${fresh.length} חדשות).`
    + (bad.length ? `<br>לא הבנתי ${bad.length} שורות:<br>${bad.map(b => '• ' + esc(b.bad) + (b.why ? ' — ' + esc(b.why) : '')).join('<br>')}` : '');
  if (!bad.length) $('#impText').value = '';
}
function doExport() {
  const txt = S.all.filter(isDone).map(m => `מסכת ${m.t.he} פרק ${heNum(m.c)}' משנה ${heNum(m.i)}'`).join('\n');
  if (!txt) return toast('עוד לא סימנת אף משנה');
  navigator.clipboard.writeText(txt).then(() => toast('הרשימה הועתקה ✓'), () => { $('#impText').value = txt; toast('הרשימה בתיבה למעלה'); });
}

start().catch(e => { document.querySelector('main').innerHTML = '<div class="card">שגיאה בטעינה: ' + esc(e.message) + '</div>'; });
