// Mishnah summaries: pick seder → tractate → chapter → mishna, or browse every mishna from the shortest to the longest.
// Data (built by build/build.py): data/index.json (structure and word counts), data/text/<id>.json, data/sum/<id>.json.
'use strict';
const $ = s => document.querySelector(s);
const V = 1;                                 // raise when the data changes, so browsers do not keep the old files
const S = { index: null, all: [], byKey: new Map(), cache: {}, cur: null, list: [], shown: 0, reverse: false };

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
      const m = { t, c: c + 1, i: i + 1, w, l: t.letters[c][i], n: S.all.length };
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
  new IntersectionObserver(e => { if (e[0].isIntersecting) more(); }, { rootMargin: '600px' }).observe($('#more'));
  addEventListener('hashchange', route);
  route();
}
const key = m => m.t.id + '/' + m.c + '/' + m.i;
const findT = id => S.index.flatMap(s => s.tractates).find(t => t.id === id);
const tractateOf = sid => S.index.find(s => s.id === sid).tractates[0];
const nameOf = m => m.t.he + ' ' + heNum(m.c) + ', ' + heNum(m.i);

// the length rank: words, then letters, then the order of the book
function rankAll() {
  const sorted = [...S.all].sort((a, b) => a.w - b.w || a.l - b.l || a.n - b.n);
  sorted.forEach((m, r) => m.rank = r + 1);
  S.sorted = sorted;
}

// ---------- routing ----------
function route() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const isList = h === 'list';
  $('#pick').hidden = isList; $('#list').hidden = !isList;
  $('#tabPick').classList.toggle('on', !isList); $('#tabList').classList.toggle('on', isList);
  if (isList) { if (!S.list.length) buildList(); return; }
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
  const d = await load(m.t.id);
  if (S.cur !== m) return;
  const sum = d.sum[m.c - 1][m.i - 1], text = d.text[m.c - 1][m.i - 1];
  $('#summary').textContent = sum || 'לסיכום של המשנה הזאת עוד לא הגיע התור. בינתיים אפשר לקרוא את לשון המשנה למטה.';
  $('#summary').classList.toggle('empty', !sum);
  $('#textBox').open = !sum || $('#textBox').open;
  $('#mtext').textContent = text;
  $('#meta').innerHTML = `<span class="pill">${m.w} מילים</span>`
    + `<a class="pill" href="#/list" data-rank="${m.rank}">מקום ${m.rank.toLocaleString('he')} מתוך ${S.all.length.toLocaleString('he')} באורך</a>`
    + `<span class="pill">${d.text[m.c - 1].length} משניות בפרק</span>`;
  $('#meta [data-rank]').onclick = () => { S.jumpTo = m; };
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
  S.list = S.sorted.filter(m => (!sid || m.t.seder.id === sid) && (!q || m.t.he.includes(q)));
  if (S.reverse) S.list.reverse();
  $('#flipLbl').textContent = S.reverse ? 'מהארוכה לקצרה' : 'מהקצרה לארוכה';
  $('#rows').innerHTML = ''; S.shown = 0;
  if (!S.list.length) $('#rows').innerHTML = '<li class="card">אין משניות שמתאימות לסינון.</li>';
  const j = S.jumpTo; S.jumpTo = null;
  const until = j ? S.list.indexOf(j) + 20 : 0;
  more(Math.max(until, 150));
  if (j) requestAnimationFrame(() => { const r = document.getElementById('r' + j.n); if (r) { r.classList.add('hit'); r.scrollIntoView({ block: 'center' }); } });
}
const MAXW = () => S.sorted[S.sorted.length - 1].w;
function more(n = 150) {
  if ($('#list').hidden || S.shown >= S.list.length) return;
  const part = S.list.slice(S.shown, S.shown + n);
  S.shown += part.length;
  const max = MAXW();
  $('#rows').insertAdjacentHTML('beforeend', part.map(m => `<li><a class="row" id="r${m.n}" href="#/${key(m)}">
    <span class="rank">${m.rank}</span>
    <span class="name">${esc(nameOf(m))}<small>סדר ${esc(m.t.seder.he)}</small></span>
    <span class="len">${m.w} מילים</span>
    <span class="bar"><i style="width:${(100 * m.w / max).toFixed(1)}%"></i></span>
  </a></li>`).join(''));
}

start().catch(e => { document.querySelector('main').innerHTML = '<div class="card">שגיאה בטעינה: ' + esc(e.message) + '</div>'; });
