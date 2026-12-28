import { newestSchedule, SPLITS, KINDS, KIND_KEYS, WEEKDAYS, ADMIN_EMAIL, toMin, toHHMM, showTime, israelNow, weekdayOf, addDays, groupFor, normPrefs, validateDay, uid, normPhone, nameKey, showPhone } from '../luz/core.js?v=13';
import { configured, firebase, askPermission } from '../luz/firebase.js?v=13';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3000); }
function openSheet(id) { $(id).classList.add('open'); }
function closeSheet(id) { $(id).classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.matches('[data-close]')) e.target.closest('.sheet-bg').classList.remove('open');
  else if (e.target.classList.contains('sheet-bg')) e.target.classList.remove('open');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.sheet-bg.open').forEach(x => x.classList.remove('open')); });
const ICON = {
  grip: '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
  edit: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  trash: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
};

const S = {
  demo: false,
  fb: null,
  published: null,     // last saved schedule
  draft: null,         // working copy
  history: [],
  key: 'd' + Math.min(israelNow().weekday, 5),   // 'd0'..'d5' | 't:<id>' | 'date:YYYY-MM-DD'
  dragMode: 'slots',
  users: [],
  messages: [],
  selected: new Set(),
  status: null,
  site: {},            // config/site: who may enter each site
  scores: [],
  game: {},            // config/game: daily energy and gifts
};

// The sites of the repo that have an access setting.
const SITES = [
  { id: 'quotes', name: 'ציטוטי השכבה', icon: '💬', url: '../quotes/' },
  { id: 'luz', name: 'מערכת שעות', icon: '🗓️', url: '../luz/', note: 'המערכת עצמה גלויה תמיד. הנעילה חלה על ההתראות וההודעות האישיות, ועל הדף.' },
  { id: 'milim', name: 'מחזור המלכים במילים', icon: '✍️', url: '../milim/', note: 'הנתונים כתובים בתוך הדף עצמו, ולכן הנעילה רק מסתירה אותו (מי שמבין בקוד יכול לראות).' },
  { id: 'mishna', name: 'סיכומי משנה', icon: '📜', url: '../mishna/' },
  { id: 'toranut', name: 'תורני ארוחת ערב', icon: '🍽️', url: '../toranut/', note: 'הרשימה כתובה בקובץ toranut/weeks.json במאגר, ולכן הנעילה רק מסתירה את הדף (מי שמבין בקוד יכול לראות).' },
  { id: 'teachers', name: 'אנשי הצוות', icon: '📇', url: '../teachers/', fixed: 'verified', note: 'תמיד רק למאומתים (קבוע בקוד ובכללי השרת), כי יש בו מספרי טלפון.' },
];
// three kinds of visitors: guest, user (signed up), verified user (verified by the admin)
const LEVELS = [['guest', 'כולם (גם אורחים)'], ['registered', 'משתמשים'], ['verified', 'מאומתים בלבד']];
const accessOf = id => SITES.find(x => x.id === id)?.fixed || S.site?.pages?.[id]?.access || 'guest';
const siteName = id => SITES.find(x => x.id === id)?.name || id;
const waitsForVerify = u => !u.blocked && !u.verified && !!u.verifyRequest;

// ================= auth =================
async function start() {
  if (!configured) {
    $('#loginMsg').innerHTML = 'Firebase עוד לא הוגדר (הקובץ <code>firebase-config.js</code> ריק). אפשר להיכנס למצב תצוגה בלי שמירה.';
    $('#googleBtn').textContent = 'מצב תצוגה';
    $('#googleBtn').onclick = () => enter(null);
    return;
  }
  if (new URLSearchParams(location.search).has('demo')) { enter(null); return; }   // try the page without saving anything
  S.fb = await firebase('admin');
  const { auth, A } = S.fb;
  A.getRedirectResult(auth).catch(e => showLoginError(e));
  A.onAuthStateChanged(auth, user => {
    if (!user || user.isAnonymous) { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#logout').classList.add('hidden'); return; }
    if (user.email !== ADMIN_EMAIL) {
      $('#loginMsg').innerHTML = `החשבון <b>${esc(user.email)}</b> אינו מנהל. הכניסה מותרת רק ל־${ADMIN_EMAIL}.`;
      A.signOut(auth); return;
    }
    enter(user);
  });
  $('#googleBtn').onclick = async () => {
    const p = new A.GoogleAuthProvider(); p.setCustomParameters({ login_hint: ADMIN_EMAIL, prompt: 'select_account' });
    try { await A.signInWithPopup(auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') A.signInWithRedirect(auth, p);
      else showLoginError(e);
    }
  };
  $('#logout').onclick = () => A.signOut(auth).then(() => location.reload());
}
function showLoginError(e) {
  if (!e) return;
  $('#loginMsg').textContent = e.code === 'auth/unauthorized-domain' ? 'הדומיין הזה לא מאושר ב-Firebase. צריך להוסיף אותו ב-Authentication → Settings → Authorized domains.' : 'ההתחברות נכשלה: ' + (e.code || e.message);
}

async function enter(user) {
  S.demo = !user;
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  if (user) { $('#logout').classList.remove('hidden'); $('#who').textContent = user.email; }
  else $('#who').textContent = 'מצב תצוגה · שום דבר לא נשמר';
  const def = await (await fetch('../luz/schedule-default.json', { cache: 'no-cache' })).json();
  S.defaultSchedule = def;
  if (S.demo) {
    setPublished(def);
    S.users = demoUsers();
    S.site = { pages: { quotes: { access: 'verified' }, luz: { access: 'guest' }, milim: { access: 'guest' } } };
    S.quotes = { people: { 'איתי כהן': ['כהנוביץ'] }, quotes: [{ id: 'q0001', date: '2026-10-26', by: 'איתי כהן', text: 'ציטוט לדוגמה' }, { id: 'q0002', date: '2026-11-02', lines: [{ by: 'איתי כהן', text: 'מה?' }, { by: 'יוסי לוי', text: 'כלום' }] }] };
    { const T = gameToday(); S.scores = [{ id: 'demo1', name: 'איתי כ.', total: 5830, day: T, dayPts: 1240, used: 8, earned: 2, gift: 3, correct: 31, answered: 40, best: 7, days: 3 }, { id: 'demo2', name: 'נועם א.', total: 2210, day: T - 1, dayPts: 900, used: 10, earned: 0, correct: 14, answered: 20, best: 4, days: 1 }]; }
    S.game = { daily: 10 };
    S.anotif = { verify: true }; renderANotif();
    S.staff = { staff: [{ id: 't1', name: 'הרב ישראל ישראלי', phone: '0501234567', wa: true }, { id: 't2', name: 'משה כהן', phone: '0527654321', wa: false }] };
    S.pre = [{ phone: '0501112233' }];
    S.codes = [{ id: '123456', label: 'הורים', sites: ['teachers'], max: 30, uses: 12, active: true }, { id: 'ALL-STAFF', sites: ['*'], verify: true, uses: 3, active: true }];
    S.passes = [{ id: 'p1', code: '123456', at: { toMillis: () => Date.now() } }];
    renderCodes();
    renderQuotes(); renderBoard(); renderGameCfg(); renderStaff(); renderPre();
    renderUsers();
  } else {
    const { db, F } = S.fb;
    const snap = await F.getDoc(F.doc(db, 'config', 'schedule'));
    if (!snap.exists()) { await F.setDoc(F.doc(db, 'config', 'schedule'), def); toast('המערכת המקורית נטענה לשרת'); }
    else if ((def.rev || 0) > (snap.data().rev || 0)) {
      // a newer schedule came from GitHub: publish it, keeping the date changes
      await F.setDoc(F.doc(db, 'config', 'schedule'), { ...newestSchedule(snap.data(), def), updatedAt: F.serverTimestamp() });
      toast('המערכת עודכנה לגרסה החדשה (שינויים לתאריכים נשמרו)');
    }
    F.onSnapshot(F.doc(db, 'config', 'schedule'), s => { if (s.exists() && !isDirty()) setPublished(s.data()); else if (s.exists()) S.published = s.data(); });
    F.onSnapshot(F.collection(db, 'users'), s => { S.users = s.docs.map(d => ({ id: d.id, ...d.data() })); renderUsers(); renderAudHint(); renderSites(); renderPre(); });
    F.onSnapshot(F.doc(db, 'config', 'site'), s => { S.site = s.exists() ? s.data() : {}; renderUsers(); renderSites(); });
    F.onSnapshot(F.collection(db, 'scores'), s => { S.scores = s.docs.map(d => ({ id: d.id, ...d.data() })); renderSites(); renderBoard(); }, () => {});
    F.onSnapshot(F.doc(db, 'private', 'admin'), s => { S.anotif = s.data() || {}; renderANotif(); }, () => {});
    F.onSnapshot(F.doc(db, 'config', 'game'), s => { S.game = s.data() || {}; renderGameCfg(); renderBoard(); }, () => {});
    F.onSnapshot(F.doc(db, 'content', 'quotes'), s => { S.quotes = s.exists() ? s.data() : { quotes: [], people: {} }; renderQuotes(); }, () => {});
    F.onSnapshot(F.collection(db, 'codes'), s => { S.codes = s.docs.map(d => ({ id: d.id, ...d.data() })); renderCodes(); }, () => {});
    F.onSnapshot(F.collection(db, 'passes'), s => { S.passes = s.docs.map(d => ({ id: d.id, ...d.data() })); renderCodes(); }, () => {});
    F.onSnapshot(F.collection(db, 'preverified'), s => { S.pre = s.docs.map(d => ({ phone: d.id, ...d.data() })); renderPre(); }, () => {});
    F.onSnapshot(F.doc(db, 'content', 'teachers'), s => { S.staff = s.exists() ? s.data() : { staff: [] }; renderStaff(); renderSites(); }, () => {});
    F.onSnapshot(F.query(F.collection(db, 'messages'), F.orderBy('createdAt', 'desc'), F.limit(100)), s => { S.messages = s.docs.map(d => ({ id: d.id, ...d.data() })); renderMessages(); });
    F.onSnapshot(F.doc(db, 'sent', 'status'), s => { S.status = s.exists() ? s.data() : null; renderStatus(); }, () => renderStatus());
    setInterval(renderStatus, 30000);
  }
  renderStatus(); renderSites();
}

function demoUsers() {
  const names = [['נועם', 'אברהם', 5], ['איתי', 'כהן', 4], ['יונתן', 'לוי', 5], ['אורי', 'מזרחי', 4], ['דביר', 'שפירא', 5], ['הראל', 'רוזן', 4]];
  return names.map(([f, l, u], i) => ({ id: 'demo' + i, firstName: f, lastName: l, units: u, group: groupFor(l), tokens: i % 3 ? ['x'] : [], notif: i % 3 ? 'granted' : 'denied', prefs: normPrefs(), blocked: i === 5, createdAt: null, lastSeen: null,
    phone: '05' + String(20000000 + i * 1234567).slice(0, 8), verified: i < 3, verifyRequest: i === 3 || i === 4 ? { toDate: () => new Date() } : null }));
}

// ================= tabs =================
$('#tabs').onclick = e => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== b.dataset.tab));
  if (b.dataset.tab === 'settings') fillSettings();
};

// ================= schedule draft =================
function setPublished(s) {
  S.published = clone(s);
  S.draft = clone(s);
  S.draft.days ||= {}; S.draft.templates ||= {}; S.draft.dates ||= {}; S.draft.subjects ||= [];
  S.history = [];
  renderSchedule();
}
const isDirty = () => S.draft && S.published && JSON.stringify(S.draft) !== JSON.stringify(S.published);
function change(fn) {
  S.history.push(JSON.stringify(S.draft));
  if (S.history.length > 80) S.history.shift();
  fn(S.draft);
  renderSchedule();
}
$('#undoBtn').onclick = () => { if (S.history.length) { S.draft = JSON.parse(S.history.pop()); renderSchedule(); } };
addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.target.matches('input,textarea')) { e.preventDefault(); $('#undoBtn').click(); } });
addEventListener('beforeunload', e => { if (isDirty()) { e.preventDefault(); e.returnValue = ''; } });

$('#saveBtn').onclick = async () => {
  // refuse to publish a day with broken times
  const bad = Object.entries(allDayLists(S.draft)).find(([, items]) => Object.keys(validateDay(items)).length);
  if (bad && !confirm(`יש בעיות בשעות ב"${keyLabel(bad[0])}". לשמור בכל זאת?`)) { selectKey(bad[0]); return; }
  // drop overrides older than a week
  const cutoff = addDays(israelNow().date, -7);
  for (const d of Object.keys(S.draft.dates)) if (d < cutoff) delete S.draft.dates[d];
  if (S.demo) { S.published = clone(S.draft); renderSchedule(); toast('מצב תצוגה: לא נשמר בשרת'); return; }
  const btn = $('#saveBtn'); btn.disabled = true;
  try {
    const { db, F } = S.fb;
    await F.setDoc(F.doc(db, 'config', 'schedule'), { ...S.draft, updatedAt: F.serverTimestamp() });
    S.published = clone(S.draft); delete S.published.updatedAt;
    S.draft = clone(S.published);
    renderSchedule(); toast('המערכת נשמרה ופורסמה ✓');
  } catch (e) { toast('שגיאה בשמירה: ' + (e.code || e.message)); btn.disabled = false; }
};

function allDayLists(s) {
  const out = {};
  for (const [k, v] of Object.entries(s.days || {})) out['d' + k] = v;
  for (const [k, v] of Object.entries(s.templates || {})) out['t:' + k] = v.items;
  for (const [k, v] of Object.entries(s.dates || {})) if (v.items) out['date:' + k] = v.items;
  return out;
}
function keyLabel(key) {
  if (key[0] === 'd' && key[1] !== 'a') return 'יום ' + WEEKDAYS[+key.slice(1)];
  if (key.startsWith('t:')) return S.draft.templates[key.slice(2)]?.name || 'תבנית';
  const d = key.slice(5); return `${WEEKDAYS[weekdayOf(d)]} ${+d.slice(8)}/${+d.slice(5, 7)}`;
}
// the item list being edited, or null when the date has no list of its own
function curList(s = S.draft) {
  const k = S.key;
  if (k.startsWith('date:')) { const o = s.dates[k.slice(5)]; return o?.items || null; }
  if (k.startsWith('t:')) return s.templates[k.slice(2)]?.items || null;
  return (s.days[k.slice(1)] ||= []);
}
function selectKey(k) {
  const prev = S.key; S.key = k;
  if (prev !== k && prev.startsWith('date:')) pruneDate(prev.slice(5));
  renderSchedule();
}
// a date change that ended up the same as the regular day (or empty and never filled) is noise: drop it
const strip = items => JSON.stringify((items || []).map(({ id, ...x }) => x));
function pruneDate(d) {
  const o = S.draft.dates[d]; if (!o || o.note || o.off || o.template) return;
  const same = strip(o.items) === strip(S.draft.days[weekdayOf(d)]);
  if (!same && (o.items || []).length) return;
  S.history.push(JSON.stringify(S.draft));
  delete S.draft.dates[d];
  toast(`לא שיניתם כלום ב${keyLabel('date:' + d)}, אז הוא חזר להיות יום רגיל`);
}

function renderSchedule() {
  if (!S.draft) return;
  const dirty = isDirty();
  $('#savebar').classList.toggle('dirty', dirty);
  $('#dirtyMsg').textContent = dirty ? 'יש שינויים שהתלמידים עוד לא רואים. לחצו "שמירה ופרסום".' : 'כל השינויים שמורים ומפורסמים';
  $('#saveBtn').disabled = !dirty; $('#undoBtn').disabled = !S.history.length;

  $('#dayTabs').innerHTML = [0, 1, 2, 3, 4, 5].map(i => `<button data-k="d${i}" class="${S.key === 'd' + i ? 'on' : ''}">${WEEKDAYS[i]}</button>`).join('');
  const tpls = Object.entries(S.draft.templates);
  $('#tplTabs').innerHTML = tpls.map(([id, t]) => `<button data-k="t:${id}" class="${S.key === 't:' + id ? 'on' : ''}">📋 ${esc(t.name)}</button>`).join('');
  $('#tplRow').classList.toggle('hidden', !tpls.length);
  const today = israelNow().date;
  const dates = Object.keys(S.draft.dates).sort().filter(d => d >= addDays(today, -7));
  $('#dateChips').innerHTML = dates.map(d => `<button class="datechip ${S.key === 'date:' + d ? 'on' : ''}" data-k="date:${d}">${keyLabel('date:' + d)}${S.draft.dates[d].off ? ' · חופש' : S.draft.dates[d].template ? ' · תבנית' : ''}</button>`).join('');
  $('#chipsRow').classList.toggle('hidden', !dates.length);
  $('#dateKey').value = S.key.startsWith('date:') ? S.key.slice(5) : '';
  $('#dToday').classList.toggle('primary', S.key === 'date:' + today);
  $('#dTomorrow').classList.toggle('primary', S.key === 'date:' + addDays(today, 1));

  renderDayHead();
  renderLib();
  renderItems();
}
$('#dayTabs').onclick = e => { const b = e.target.closest('[data-k]'); if (b) selectKey(b.dataset.k); };
$('#tplTabs').onclick = e => { const b = e.target.closest('[data-k]'); if (b) selectKey(b.dataset.k); };
$('#dToday').onclick = () => selectKey('date:' + israelNow().date);
$('#dTomorrow').onclick = () => selectKey('date:' + addDays(israelNow().date, 1));
// the help opens by itself until it has been closed once
(() => { const h = $('#helpBox'); let seen = null; try { seen = localStorage.getItem('luz-admin-help'); } catch {}
  h.open = !seen; h.addEventListener('toggle', () => { if (!h.open) try { localStorage.setItem('luz-admin-help', '1'); } catch {} }); })();
$('#dateChips').onclick = e => { const b = e.target.closest('[data-k]'); if (b) selectKey(b.dataset.k); };
$('#dateKey').onchange = e => { if (e.target.value) selectKey('date:' + e.target.value); };

function renderDayHead() {
  const el = $('#dayHead'), k = S.key;
  if (k.startsWith('date:')) {
    const d = k.slice(5), o = S.draft.dates[d], wd = weekdayOf(d);
    const regular = wd === 6 ? 'שבת (אין מערכת)' : 'המערכת הרגילה של יום ' + WEEKDAYS[wd];
    const tplOpts = Object.entries(S.draft.templates).map(([id, t]) => `<button class="opt" data-act="tpl" data-id="${id}"><b>📋 ${esc(t.name)}</b><span>להחיל את התבנית על התאריך</span></button>`).join('');
    if (!o) {
      el.innerHTML = `<b>${keyLabel(k)}</b><span class="dayhead-kind date">תאריך</span>
        <p class="hint" style="margin:10px 0 0">כרגע אין שינוי בתאריך הזה, אז התלמידים רואים את ${regular}. מה רוצים לעשות בו?</p>
        <div class="opts">
          ${wd < 6 ? `<button class="opt main" data-act="copyDay"><b>לשנות משהו ביום הזה</b><span>מתחילים מהמערכת של יום ${WEEKDAYS[wd]} ומשנים</span></button>` : ''}
          <button class="opt" data-act="off"><b>🏖️ אין לימודים</b><span>חופש, יציאה הביתה וכו׳</span></button>
          ${tplOpts}
          <button class="opt" data-act="empty"><b>מערכת ריקה</b><span>בונים את היום מאפס</span></button>
        </div>`;
    } else {
      const what = o.off ? 'אין לימודים' : o.template ? 'לפי ' + esc(S.draft.templates[o.template]?.name || 'תבנית') : 'מערכת מיוחדת';
      el.innerHTML = `<b>${keyLabel(k)}</b><span class="dayhead-kind date">${what}</span>
        <p class="hint" style="margin:10px 0 0">${o.off ? 'בתאריך הזה התלמידים יראו שאין לימודים.' : o.template ? 'התאריך משתמש בתבנית. כדי לשנות בו שיעורים, לחצו "עריכה חופשית".' : 'השינויים כאן חלים רק על התאריך הזה. שאר השבועות נשארים רגילים.'}</p>
        <div class="field"><label for="dNote">הודעה לתלמידים ביום הזה (לא חובה)</label><input class="input" id="dNote" value="${esc(o.note || '')}" placeholder="${o.off ? 'למשל: חופשת חנוכה' : 'למשל: יום סיור'}"></div>
        <div class="row wrapline back-normal">
          ${o.template ? '<button class="btn small" data-act="detach">עריכה חופשית</button>' : ''}
          <span class="grow"></span>
          <button class="btn small danger" data-act="removeDate">↩ חזרה למערכת הרגילה${wd < 6 ? ' של יום ' + WEEKDAYS[wd] : ''}</button>
        </div>`;
      el.querySelector('#dNote').onchange = e => change(s => { s.dates[d].note = e.target.value.trim(); });
    }
  } else if (k.startsWith('t:')) {
    const id = k.slice(2), t = S.draft.templates[id];
    el.innerHTML = `<div class="row wrapline"><div class="field grow" style="margin:0"><label for="tName">שם התבנית</label><input class="input" id="tName" value="${esc(t.name)}"></div>
      <button class="btn small danger" data-act="delTpl">מחיקת התבנית</button></div>
      <p class="hint">תבנית היא מערכת מוכנה שאפשר להחיל על תאריך מסוים (למשל יום ראשון של שבת בבית).</p>`;
    el.querySelector('#tName').onchange = e => change(s => { s.templates[id].name = e.target.value.trim() || 'תבנית'; });
  } else {
    const wd = +k.slice(1);
    el.innerHTML = `<div class="row wrapline"><div class="grow"><b>יום ${WEEKDAYS[wd]}</b><span class="dayhead-kind">מערכת קבועה</span>
      <p class="hint" style="margin:8px 0 0">שינוי כאן יופיע בכל יום ${WEEKDAYS[wd]}. לשינוי של פעם אחת, בחרו "שינוי לתאריך" למעלה.</p></div>
      <select class="input" id="copyTo" style="width:auto"><option value="">העתקת היום הזה אל…</option>${[0, 1, 2, 3, 4, 5].filter(i => i !== wd).map(i => `<option value="d${i}">יום ${WEEKDAYS[i]}</option>`).join('')}<option value="newtpl">תבנית חדשה</option></select></div>`;
    el.querySelector('#copyTo').onchange = e => {
      const to = e.target.value; e.target.value = ''; if (!to) return;
      if (to === 'newtpl') { const name = prompt('שם התבנית:', `יום ${WEEKDAYS[wd]} מיוחד`); if (!name) return; const id = uid(); change(s => { s.templates[id] = { name, items: fresh(s.days[wd]) }; }); selectKey('t:' + id); return; }
      if (!confirm(`להחליף את כל המערכת של יום ${WEEKDAYS[+to.slice(1)]}?`)) return;
      change(s => { s.days[to.slice(1)] = fresh(s.days[wd]); }); toast('הועתק');
    };
  }
}
const fresh = items => clone(items || []).map(x => ({ ...x, id: uid() }));
$('#dayHead').onclick = e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const d = S.key.slice(5);
  switch (b.dataset.act) {
    case 'copyDay': change(s => { s.dates[d] = { items: fresh(s.days[weekdayOf(d)]), note: '' }; }); break;
    case 'tpl': change(s => { s.dates[d] = { template: b.dataset.id, note: '' }; }); break;
    case 'empty': change(s => { s.dates[d] = { items: [], note: '' }; }); break;
    case 'off': change(s => { s.dates[d] = { off: true, note: '' }; }); break;
    case 'detach': change(s => { const o = s.dates[d]; s.dates[d] = { items: fresh(s.templates[o.template]?.items), note: o.note || '' }; }); break;
    case 'removeDate': change(s => { delete s.dates[d]; }); toast('התאריך חזר למערכת הרגילה · אפשר לבטל'); break;
    case 'delTpl': if (confirm('למחוק את התבנית?')) { const id = S.key.slice(2); change(s => { delete s.templates[id]; for (const x of Object.values(s.dates)) if (x.template === id) { delete x.template; x.items = []; } }); selectKey('d0'); } break;
  }
};

// ---------- item list ----------
function describe(it) {
  if (it.split && it.variants) {
    const lab = it.split === 'group' ? k => `ק׳ ${k}` : it.split === 'math' ? k => `${k} יח״ל מתמ׳` : k => `${k} יח״ל`;
    return Object.entries(it.variants).map(([k, v]) => `${lab(k)}: ${v.title && !v.title.startsWith(it.title) ? v.title + ' – ' : ''}${v.teacher || '—'}`).join(' · ');
  }
  return [it.teacher, it.note].filter(Boolean).join(' · ');
}
function renderItems() {
  const list = curList();
  const box = $('#items');
  const editable = !!list;
  $('#addBtn').disabled = $('#flowBtn').disabled = !editable;
  if (!list) {
    const o = S.key.startsWith('date:') && S.draft.dates[S.key.slice(5)];
    box.innerHTML = `<div class="empty"><p>${o?.off ? 'יום ללא לימודים' : o?.template ? 'התאריך משתמש בתבנית. כדי לשנות פריטים לחצו "עריכה חופשית".' : 'בחרו למעלה איך ליצור את המערכת לתאריך הזה'}</p></div>`;
    return;
  }
  const issues = validateDay(list);
  box.innerHTML = list.length ? list.map((it, i) => `
    <div class="it k-${it.kind} ${issues[i] ? 'bad' : ''}" data-i="${i}">
      <div class="handle" aria-label="גרירה">${ICON.grip}</div>
      <div class="tm">${showTime(it.start)}–${showTime(it.end)}<small>${toMin(it.end) - toMin(it.start)} דק׳</small></div>
      <div class="nm"><b>${esc(it.title)} <span class="chip" style="display:inline-flex">${KINDS[it.kind]?.label || ''}</span></b><span>${esc(describe(it)) || '&nbsp;'}</span>${issues[i] ? `<div class="issue">⚠ ${issues[i]}</div>` : ''}</div>
      <div class="ops"><button data-op="edit" aria-label="עריכה">${ICON.edit}</button><button data-op="dup" aria-label="שכפול">${ICON.copy}</button><button data-op="del" aria-label="מחיקה">${ICON.trash}</button></div>
    </div>`).join('') : `<div class="empty"><p>אין עדיין פריטים. הוסיפו מהמאגר או בכפתור "+ הוספה".</p></div>`;
}
$('#items').addEventListener('click', e => {
  const b = e.target.closest('[data-op]'); if (!b) { const row = e.target.closest('.it'); if (row && !e.target.closest('.handle')) editItem(+row.dataset.i); return; }
  const i = +b.closest('.it').dataset.i;
  if (b.dataset.op === 'edit') editItem(i);
  if (b.dataset.op === 'dup') change(() => { const l = curList(); const x = clone(l[i]); x.id = uid(); const dur = toMin(x.end) - toMin(x.start); x.start = x.end; x.end = toHHMM(Math.min(toMin(x.start) + dur, 1439)); l.splice(i + 1, 0, x); });
  if (b.dataset.op === 'del') { const it = curList()[i]; change(() => curList().splice(i, 1)); toast(`"${it.title}" נמחק · אפשר לבטל`); }
});

const DRAG_HINT = {
  slots: 'גרירה עם ⋮⋮: השעות נשארות במקום והשיעורים מתחלפים ביניהם. למשל, גוררים "אנגלית" למקום של "מתמטיקה" והם מחליפים שעות.',
  flow: 'גרירה עם ⋮⋮: כל שיעור שומר על האורך שלו, וכל מה שאחריו זז בהתאם. מתאים להכנסת שיעור באמצע היום.',
};
const renderDragHint = () => { $('#dragHint').textContent = DRAG_HINT[S.dragMode]; };
renderDragHint();
$('#dragMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.dragMode = b.dataset.v; [...e.currentTarget.children].forEach(x => x.classList.toggle('on', x === b)); renderDragHint(); };
$('#flowBtn').onclick = () => change(() => {
  const l = curList(); l.sort((a, b) => toMin(a.start) - toMin(b.start));
  for (let i = 1; i < l.length; i++) { const dur = toMin(l[i].end) - toMin(l[i].start); l[i].start = l[i - 1].end; l[i].end = toHHMM(Math.min(toMin(l[i].start) + Math.max(dur, 5), 1439)); }
});
$('#addBtn').onclick = () => {
  const l = curList(); const last = l[l.length - 1];
  const start = last ? last.end : '08:00';
  editItem(-1, { id: uid(), start, end: toHHMM(Math.min(toMin(start) + 45, 1439)), kind: 'lesson', title: '' });
};

// reorder rows: either the time windows stay and the content moves between them ("slots"),
// or each item carries its duration and the day is re-flowed from the first start ("flow").
function reorder(from, to) {
  if (from === to) return;
  change(() => {
    const l = curList();
    if (S.dragMode === 'slots') {
      // the time windows stay put; the content moves between them
      const slots = l.map(x => [x.start, x.end]);
      const [m] = l.splice(from, 1); l.splice(to, 0, m);
      l.forEach((x, i) => { [x.start, x.end] = slots[i]; });
    } else {
      const start = l.length ? toMin(l[0].start) : 480;
      const [m] = l.splice(from, 1); l.splice(to, 0, m);
      let t = start;
      for (const x of l) { const dur = toMin(x.end) - toMin(x.start); x.start = toHHMM(t); t += Math.max(dur, 5); x.end = toHHMM(Math.min(t, 1439)); }
    }
  });
  requestAnimationFrame(() => $('#items').children[to]?.classList.add('drop-flash'));
}

// pointer-based drag (works with touch and mouse)
$('#items').addEventListener('pointerdown', e => {
  const h = e.target.closest('.handle'); if (!h) return;
  e.preventDefault();
  const row = h.closest('.it'), box = $('#items');
  const from = +row.dataset.i;
  const rows = [...box.children];
  const startY = e.clientY;
  row.classList.add('dragging');
  let to = from;
  const rects = rows.map(r => r.getBoundingClientRect());
  const move = ev => {
    const dy = ev.clientY - startY;
    row.style.transform = `translateY(${dy}px)`;
    const y = rects[from].top + rects[from].height / 2 + dy;
    to = rects.filter((r, i) => i !== from && r.top + r.height / 2 < y).length;
    rows.forEach((r, i) => {
      if (r === row) return;
      const shift = from < to && i > from && i <= to ? -rects[from].height - 6 : from > to && i >= to && i < from ? rects[from].height + 6 : 0;
      r.style.transition = 'transform .15s'; r.style.transform = shift ? `translateY(${shift}px)` : '';
    });
    autoscroll(ev.clientY);
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    rows.forEach(r => { r.style.transform = ''; r.style.transition = ''; });
    row.classList.remove('dragging');
    reorder(from, to);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});
function autoscroll(y) { if (y < 70) scrollBy(0, -12); else if (y > innerHeight - 70) scrollBy(0, 12); }

// ---------- subject library ----------
function renderLib() {
  const lib = S.draft.subjects;
  $('#lib').innerHTML = lib.length ? lib.map((s, i) => `<span class="chip k-${s.kind}" data-s="${i}" title="${esc(describe(s))}">${esc(s.title)}${s.split ? ' ⑂' : ''}</span>`).join('') : '<span class="hint">המאגר ריק</span>';
  $('#titles').innerHTML = lib.map(s => `<option value="${esc(s.title)}">`).join('');
}
function itemFromSubject(s, start) {
  const it = { id: uid(), start, end: toHHMM(Math.min(toMin(start) + 45, 1439)), kind: s.kind, title: s.title };
  if (s.teacher) it.teacher = s.teacher;
  if (s.split) { it.split = s.split; it.variants = clone(s.variants); }
  return it;
}
$('#lib').addEventListener('pointerdown', e => {
  const chip = e.target.closest('[data-s]'); if (!chip || !curList()) return;
  e.preventDefault();
  const s = S.draft.subjects[+chip.dataset.s];
  const x0 = e.clientX, y0 = e.clientY;
  let ghost = null, mark = null, at = -1;
  const box = $('#items');
  const move = ev => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
    if (!ghost) { ghost = chip.cloneNode(true); ghost.classList.add('ghost'); document.body.appendChild(ghost); mark = document.createElement('div'); mark.className = 'insert-mark'; }
    ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px';
    const r = box.getBoundingClientRect();
    if (ev.clientY > r.top - 20 && ev.clientY < r.bottom + 20) {
      const rows = [...box.querySelectorAll('.it')];
      at = rows.findIndex(row => { const b = row.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
      if (at < 0) at = rows.length;
      if (rows[at]) box.insertBefore(mark, rows[at]); else box.appendChild(mark);
    } else { at = -1; mark.remove(); }
    autoscroll(ev.clientY);
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    ghost?.remove(); mark?.remove();
    const l = curList();
    if (!ghost) { const last = l[l.length - 1]; change(() => curList().push(itemFromSubject(s, last ? last.end : '08:00'))); toast(`נוסף "${s.title}" בסוף היום`); return; }
    if (at < 0) return;
    const prev = l[at - 1];
    const start = prev ? prev.end : (l[0] ? toHHMM(Math.max(0, toMin(l[0].start) - 45)) : '08:00');
    change(() => {
      const list = curList(); const it = itemFromSubject(s, start);
      // make room: in flow mode push the rest later, otherwise squeeze into the gap
      if (S.dragMode === 'flow') { const dur = toMin(it.end) - toMin(it.start); for (let i = at; i < list.length; i++) { list[i].start = toHHMM(Math.min(toMin(list[i].start) + dur, 1435)); list[i].end = toHHMM(Math.min(toMin(list[i].end) + dur, 1439)); } }
      else if (list[at] && toMin(it.end) > toMin(list[at].start)) it.end = toMin(list[at].start) > toMin(it.start) ? list[at].start : it.end;
      list.splice(at, 0, it);
    });
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

// ---------- item editor (also used for subjects) ----------
let editing = null; // { i, item, mode: 'item'|'subject' }
function kindButtons(cur) {
  $('#iKind').innerHTML = KIND_KEYS.map(k => `<button type="button" class="k-${k} ${k === cur ? 'on' : ''}" data-v="${k}">${KINDS[k].label}</button>`).join('');
}
$('#iKind').onclick = e => { const b = e.target.closest('button'); if (!b) return; editing.item.kind = b.dataset.v; kindButtons(b.dataset.v); };
function splitButtons() {
  const it = editing.item;
  document.querySelectorAll('#iSplit button').forEach(b => b.classList.toggle('on', b.dataset.v === (it.split || '')));
  const keys = SPLITS[it.split]?.keys || [];
  const lab = it.split === 'group' ? k => `קבוצה ${k} ${k === '1' ? '(א–ל)' : '(מ–ת)'}` : SPLITS[it.split]?.label || (k => k);
  $('#iVariants').innerHTML = keys.map(k => `<div class="variant"><h4>${lab(k)}</h4>
    <div class="row"><div class="field grow"><label>שם</label><input class="input" data-vk="${k}" data-f="title" value="${esc(it.variants?.[k]?.title || '')}" placeholder="${esc($('#iTitle').value)}"></div>
    <div class="field grow"><label>מורה</label><input class="input" data-vk="${k}" data-f="teacher" value="${esc(it.variants?.[k]?.teacher || '')}"></div>
    <div class="field grow"><label>חדר</label><input class="input" data-vk="${k}" data-f="note" value="${esc(it.variants?.[k]?.note || '')}"></div></div></div>`).join('');
  $('#iTeacher').closest('.field').classList.toggle('hidden', !!it.split);
}
$('#iSplit').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  collectVariants();
  const it = editing.item; it.split = b.dataset.v || undefined;
  if (it.split) { const keys = SPLITS[it.split].keys; const old = it.variants || {}; it.variants = Object.fromEntries(keys.map(k => [k, old[k] || { title: '', teacher: '' }])); }
  else delete it.variants;
  splitButtons();
};
function collectVariants() {
  const it = editing.item; if (!it.split) return;
  it.variants ||= {};
  document.querySelectorAll('#iVariants [data-vk]').forEach(inp => { (it.variants[inp.dataset.vk] ||= {})[inp.dataset.f] = inp.value.trim(); });
}
$('#iTitle').addEventListener('change', e => {
  // picking a known subject fills in the rest
  if (editing.mode !== 'item') return;
  const s = S.draft.subjects.find(x => x.title === e.target.value.trim()); if (!s) return;
  const it = editing.item;
  it.kind = s.kind; kindButtons(s.kind);
  if (s.split) { it.split = s.split; it.variants = clone(s.variants); delete it.teacher; } else { delete it.split; delete it.variants; it.teacher = s.teacher || ''; $('#iTeacher').value = it.teacher; }
  splitButtons();
});

function editItem(i, item) {
  const list = curList();
  editing = { i, mode: 'item', item: clone(item || list[i]) };
  openEditor(i < 0 ? 'פריט חדש' : 'עריכת פריט');
}
function editSubject(i, item) {
  editing = { i, mode: 'subject', item: clone(item || S.draft.subjects[i]) };
  openEditor(i < 0 ? 'מקצוע חדש' : 'עריכת מקצוע');
}
function openEditor(title) {
  const it = editing.item, isItem = editing.mode === 'item';
  $('#itemH').textContent = title;
  $('.times').classList.toggle('hidden', !isItem);
  $('#iStart').required = $('#iEnd').required = isItem;
  $('#iStart').value = it.start || ''; $('#iEnd').value = it.end || '';
  $('#iTitle').value = it.title || ''; $('#iTeacher').value = it.teacher || ''; $('#iNote').value = it.note || '';
  $('#iNote').closest('.field').classList.toggle('hidden', !isItem);
  $('#iDelete').classList.toggle('hidden', editing.i < 0);
  $('#iToLib').classList.toggle('hidden', !isItem);
  $('#iErr').textContent = '';
  kindButtons(it.kind || 'lesson'); splitButtons();
  openSheet('#itemSheet');
}
function readEditor() {
  collectVariants();
  const it = editing.item;
  it.title = $('#iTitle').value.trim();
  if (editing.mode === 'item') { it.start = $('#iStart').value; it.end = $('#iEnd').value; const n = $('#iNote').value.trim(); if (n) it.note = n; else delete it.note; }
  const t = $('#iTeacher').value.trim();
  if (!it.split && t) it.teacher = t; else delete it.teacher;
  if (it.split) for (const v of Object.values(it.variants)) { v.title ||= it.title; }
  return it;
}
$('#itemForm').onsubmit = e => {
  e.preventDefault();
  const it = readEditor();
  if (!it.title) { $('#iErr').textContent = 'חסר שם'; return; }
  if (editing.mode === 'item' && toMin(it.end) <= toMin(it.start)) { $('#iErr').textContent = 'שעת הסיום צריכה להיות אחרי ההתחלה'; return; }
  const { i, mode } = editing;
  change(s => {
    if (mode === 'subject') { if (i < 0) s.subjects.push({ ...it, id: uid() }); else s.subjects[i] = it; return; }
    const l = curList(s);
    if (i < 0) l.push(it); else l[i] = it;
    l.sort((a, b) => toMin(a.start) - toMin(b.start));
  });
  closeSheet('#itemSheet');
  if (mode === 'subject') renderSubjects();
};
$('#iDelete').onclick = () => {
  const { i, mode } = editing;
  change(s => { if (mode === 'subject') s.subjects.splice(i, 1); else curList(s).splice(i, 1); });
  closeSheet('#itemSheet'); if (mode === 'subject') renderSubjects();
};
$('#iToLib').onclick = () => {
  const it = readEditor(); if (!it.title) { $('#iErr').textContent = 'חסר שם'; return; }
  const sub = { id: uid(), title: it.title, kind: it.kind };
  if (it.teacher) sub.teacher = it.teacher;
  if (it.split) { sub.split = it.split; sub.variants = clone(it.variants); }
  change(s => { const j = s.subjects.findIndex(x => x.title === it.title); if (j >= 0) s.subjects[j] = { ...sub, id: s.subjects[j].id }; else s.subjects.push(sub); });
  toast('נשמר במאגר המקצועות');
};

// ---------- subjects tab ----------
function renderSubjects() {
  $('#subjectList').innerHTML = S.draft.subjects.map((s, i) => `<div class="card subj k-${s.kind}" data-i="${i}">
    <span class="chip">${KINDS[s.kind]?.label}</span><div class="grow"><b>${esc(s.title)}</b><div class="hint">${esc(describe(s))}</div></div>
    <button class="btn small" data-op="edit">עריכה</button><button class="btn small danger" data-op="del">מחיקה</button></div>`).join('') || '<div class="empty">אין מקצועות</div>';
  if (isDirty()) $('#subjectList').insertAdjacentHTML('afterbegin', '<div class="banner">יש שינויים שלא פורסמו · עברו ללשונית "מערכת" ולחצו "שמירה ופרסום"</div>');
}
$('#subjectList').onclick = e => {
  const b = e.target.closest('[data-op]'); if (!b) return; const i = +b.closest('[data-i]').dataset.i;
  if (b.dataset.op === 'edit') editSubject(i);
  if (b.dataset.op === 'del' && confirm('למחוק מהמאגר?')) { change(s => s.subjects.splice(i, 1)); renderSubjects(); }
};
$('#addSubject').onclick = () => editSubject(-1, { title: '', kind: 'lesson' });
document.querySelector('[data-tab="subjects"]').addEventListener('click', renderSubjects);

// ================= users =================
const dtFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
const fmtTs = t => t?.toDate ? dtFmt.format(t.toDate()) : '—';
const groupOf = u => u.groupOverride || groupFor(u.lastName, S.draft?.groupRule?.letters);
const pushOn = u => !u.blocked && (u.tokens || []).length && normPrefs(u.prefs).enabled;
function filteredUsers() {
  const q = $('#userSearch').value.trim(), f = $('#userFilter').value;
  return S.users.filter(u => {
    if (q && !`${u.firstName} ${u.lastName}`.includes(q) && !(/\d/.test(q) && (u.phone || '').includes(q.replace(/\D/g, '')))) return false;
    return f === 'all' || (f === 'pending' && waitsForVerify(u)) || (f === 'verified' && u.verified) || (f === 'unverified' && !u.verified) || (f === 'active' && pushOn(u)) || (f === 'nopush' && !pushOn(u) && !u.blocked) || (f === 'blocked' && u.blocked)
      || (f === 'g1' && groupOf(u) === 1) || (f === 'g2' && groupOf(u) === 2) || (f === 'u4' && u.units === 4) || (f === 'u5' && u.units === 5) || (f === 'm4' && u.math === 4) || (f === 'm5' && u.math === 5) || (f === 'm0' && !u.math);
  }).sort((a, b) => (a.lastName || '').localeCompare(b.lastName || '', 'he') || (a.firstName || '').localeCompare(b.firstName || '', 'he'));
}
// verified / waiting (click to verify) / plain user
function siteTags(u) {
  return u.verified ? '<button class="tag ok btnish" data-op="unverify" title="לחיצה מבטלת את האימות">✓ מאומת</button>'
    : u.verifyRequest ? '<button class="tag wait btnish" data-op="verify" title="לחיצה מאמתת">⏳ ביקש אימות · לאמת?</button>'
    : '<button class="tag btnish" data-op="verify" title="לחיצה מאמתת">משתמש (לא מאומת)</button>';
}
async function setVerified(u, on) {
  if (S.demo) { u.verified = on; if (on) u.verifyRequest = null; renderUsers(); renderSites(); return; }
  const { F } = S.fb;
  await updateUser(u, on ? { verified: true, verifyRequest: F.deleteField() } : { verified: F.deleteField() });
}
// ---------- pre-verified phones (preverified/{phone}) ----------
S.pre = [];
function renderPre() {
  const el = $('#preList'); if (!el) return;
  $('#preCount').textContent = S.pre.length ? `(${S.pre.length})` : '';
  const byPhone = new Map(S.users.map(u => [u.phone, u]));
  el.innerHTML = [...S.pre].sort((a, b) => a.phone.localeCompare(b.phone)).map(p => {
    const u = byPhone.get(p.phone);
    const st = !u ? '<span class="tag">עוד לא נרשם</span>' : u.verified ? `<span class="tag ok">✓ ${esc(u.firstName)} ${esc(u.lastName)}</span>` : `<span class="tag wait">${esc(u.firstName)} ${esc(u.lastName)} · לא מאומת</span>`;
    return `<div class="prerow" data-pre="${p.phone}"><span class="ph">${showPhone(p.phone)}</span><span class="grow">${st}</span><button class="btn icon" data-preop="del" aria-label="הסרה">${ICON.trash}</button></div>`;
  }).join('');
}
$('#preGo').onclick = async () => {
  const raw = $('#preAdd').value.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean);
  const good = [...new Set(raw.map(normPhone).filter(Boolean))], bad = raw.filter(x => !normPhone(x));
  $('#preErr').textContent = bad.length ? `לא מספר נייד: ${bad.slice(0, 5).join(', ')}` : '';
  if (!good.length) return;
  const reg = S.users.filter(u => good.includes(u.phone) && !u.verified && !u.blocked);
  if (S.demo) { good.forEach(p => S.pre.some(x => x.phone === p) || S.pre.push({ phone: p })); reg.forEach(u => { u.verified = true; u.verifyRequest = null; }); renderPre(); renderUsers(); }
  else {
    try {
      const { db, F } = S.fb, b = F.writeBatch(db);
      good.forEach(p => b.set(F.doc(db, 'preverified', p), { at: F.serverTimestamp() }));
      reg.forEach(u => b.update(F.doc(db, 'users', u.id), { verified: true, verifyRequest: F.deleteField() }));
      await b.commit();
    } catch (e) { toast('שגיאה: ' + (e.code || e.message)); return; }
  }
  toast(`נוספו ${good.length} מספרים${reg.length ? `, ${reg.length} משתמשים אומתו עכשיו` : ''} ✓`);
  if (!bad.length) $('#preAdd').value = '';
};
$('#preList').addEventListener('click', async e => {
  const b = e.target.closest('[data-preop]'); if (!b) return;
  const phone = b.closest('[data-pre]').dataset.pre;
  if (!confirm(`להסיר את ${showPhone(phone)} מהרשימה? (מי שכבר אומת נשאר מאומת)`)) return;
  if (S.demo) { S.pre = S.pre.filter(x => x.phone !== phone); renderPre(); return; }
  try { const { db, F } = S.fb; await F.deleteDoc(F.doc(db, 'preverified', phone)); } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
});
async function denyRequest(u) {
  if (S.demo) { u.verifyRequest = null; renderUsers(); renderSites(); return; }
  await updateUser(u, { verifyRequest: S.fb.F.deleteField() });
}
function renderPending() {
  const list = S.users.filter(waitsForVerify);
  const n = list.length;
  $('#pendCount').textContent = n; $('#pendCount').classList.toggle('hidden', !n);
  $('#pendingBox').classList.toggle('hidden', !n);
  $('#pendingBox').innerHTML = n ? `<h3>⏳ מבקשים להיות משתמשים מאומתים (${n})</h3>` + list.map(u => `
    <div class="preq" data-id="${u.id}"><span class="grow"><b>${esc(u.firstName)} ${esc(u.lastName)}</b> <span class="hint" dir="ltr">${esc(showPhone(u.phone))}</span><br><span class="hint">ביקש ${fmtTs(u.verifyRequest)}</span></span>
      <button class="btn small" data-op="deny">דחייה</button><button class="btn small primary" data-op="verify">אימות</button></div>`).join('')
    + (n > 1 ? `<div class="actions"><button class="btn small" id="approveAll">אימות כולם</button></div>` : '') : '';
  const all = $('#approveAll');
  if (all) all.onclick = async () => { if (!confirm(`לאמת את כל ${n} המבקשים?`)) return; for (const u of list) await setVerified(u, true); };
}
$('#pendingBox').addEventListener('click', async e => {
  const b = e.target.closest('[data-op]'); if (!b) return;
  const u = S.users.find(x => x.id === b.closest('[data-id]').dataset.id);
  if (b.dataset.op === 'verify') await setVerified(u, true);
  if (b.dataset.op === 'deny' && confirm(`לדחות את הבקשה של ${u.firstName}? הוא יוכל לבקש שוב.`)) await denyRequest(u);
});
function renderUsers() {
  renderPending();
  $('#usersCount').textContent = S.users.length ? `(${S.users.length})` : '';
  const list = filteredUsers();
  $('#userList').innerHTML = list.length ? list.map(u => `
    <div class="card user ${u.blocked ? 'blocked' : ''}" data-id="${u.id}">
      <input type="checkbox" data-sel ${S.selected.has(u.id) ? 'checked' : ''} aria-label="בחירה">
      <div class="nm"><b>${esc(u.firstName)} ${esc(u.lastName)}</b>
        <div class="tags">
          <span class="tag${u.phone ? '' : ' bad'}" dir="ltr">${u.phone ? showPhone(u.phone) : 'אין טלפון'}</span>${u.google ? `<span class="tag ok" title="${esc(u.google.email)}">🔐 מוגן עם Google</span>` : ''}
          ${siteTags(u)}
          ${u.units ? `<span class="tag">לוז: קבוצה ${groupOf(u)}${u.groupOverride ? ' (ידני)' : ''} · אנגלית ${u.units} · ${u.math ? `מתמטיקה ${u.math}` : 'מתמטיקה: לא בחר'}</span>` : ''}
          ${u.blocked ? '<span class="tag bad">חסום</span>' : pushOn(u) ? `<span class="tag ok">התראות פעילות${u.tokens.length > 1 ? ` · ${u.tokens.length} מכשירים` : ''}</span>` : `<span class="tag bad">${u.notif === 'denied' ? 'התראות חסומות בדפדפן' : u.notif === 'blocked' ? 'גוגל חסום ברשת/בחוסם' : !normPrefs(u.prefs).enabled ? 'כיבה התראות' : 'אין התראות'}</span>`}
          <span class="tag">נרשם ${fmtTs(u.createdAt)}</span><span class="tag">נראה ${fmtTs(u.lastSeen)}</span>
        </div></div>
      <div class="ops">
        <button class="btn small" data-op="msg">הודעה</button>
        <button class="btn small" data-op="edit">פרטים</button>
        <button class="btn small ${u.blocked ? '' : 'danger'}" data-op="block">${u.blocked ? 'ביטול חסימה' : 'חסימה'}</button>
      </div>
    </div>`).join('') : `<div class="empty"><div class="big">👥</div><p>${S.users.length ? 'אין תוצאות' : 'עוד אף אחד לא נרשם'}</p></div>`;
  $('#msgSelected').disabled = !S.selected.size;
  $('#msgSelected').textContent = S.selected.size ? `הודעה ל־${S.selected.size} נבחרים` : 'הודעה לנבחרים';
}
$('#userSearch').oninput = renderUsers; $('#userFilter').onchange = renderUsers;
$('#selAll').onchange = e => { filteredUsers().forEach(u => e.target.checked ? S.selected.add(u.id) : S.selected.delete(u.id)); renderUsers(); };
$('#userList').addEventListener('change', e => { if (e.target.matches('[data-sel]')) { const id = e.target.closest('[data-id]').dataset.id; e.target.checked ? S.selected.add(id) : S.selected.delete(id); renderUsers(); } });
$('#userList').addEventListener('click', async e => {
  const b = e.target.closest('[data-op]'); if (!b) return;
  const u = S.users.find(x => x.id === b.closest('[data-id]').dataset.id);
  if (b.dataset.op === 'msg') composeTo([u.id]);
  if (b.dataset.op === 'verify') await setVerified(u, true);
  if (b.dataset.op === 'unverify' && confirm(`לבטל את האימות של ${u.firstName}? הוא לא ייכנס לאתרים שפתוחים רק למאומתים.`)) await setVerified(u, false);
  if (b.dataset.op === 'block') {
    if (!u.blocked && !confirm(`לחסום את ${u.firstName} ${u.lastName}? הוא לא יקבל התראות ולא יוכל לשנות פרטים.`)) return;
    await updateUser(u, { blocked: !u.blocked });
  }
  if (b.dataset.op === 'edit') userDetails(u);
});
async function updateUser(u, data) {
  if (S.demo) { Object.assign(u, data); renderUsers(); toast('מצב תצוגה: לא נשמר'); return; }
  try { const { db, F } = S.fb; await F.updateDoc(F.doc(db, 'users', u.id), data); toast('עודכן ✓'); } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
}
function userDetails(u) {
  const p = normPrefs(u.prefs);
  const body = $('#userSheetBody');
  body.innerHTML = `<h2>${esc(u.firstName)} ${esc(u.lastName)}</h2>
    <div class="row"><div class="field grow"><label>שם פרטי</label><input class="input" id="uFn" value="${esc(u.firstName)}"></div><div class="field grow"><label>שם משפחה</label><input class="input" id="uLn" value="${esc(u.lastName)}"></div></div>
    <div class="row"><div class="field grow"><label>יחידות אנגלית</label><select class="input" id="uUnits"><option value="" ${!u.units ? 'selected' : ''}>לא נבחר</option><option ${u.units === 4 ? 'selected' : ''}>4</option><option ${u.units === 5 ? 'selected' : ''}>5</option></select></div>
    <div class="field grow"><label>יחידות מתמטיקה</label><select class="input" id="uMath"><option value="" ${!u.math ? 'selected' : ''}>לא נבחר</option><option ${u.math === 4 ? 'selected' : ''}>4</option><option ${u.math === 5 ? 'selected' : ''}>5</option></select></div>
    <div class="field grow"><label>קבוצה</label><select class="input" id="uGroup"><option value="">אוטומטי (${groupFor(u.lastName, S.draft?.groupRule?.letters)})</option><option value="1" ${u.groupOverride === 1 ? 'selected' : ''}>1</option><option value="2" ${u.groupOverride === 2 ? 'selected' : ''}>2</option></select></div></div>
    <div class="field"><label>מספר טלפון</label><input class="input" id="uPh" dir="ltr" type="tel" value="${esc(showPhone(u.phone))}" placeholder="אין"></div>
    ${u.google ? `<div class="row" style="align-items:center;gap:8px;margin:6px 0"><span class="grow">🔐 מוגן עם Google: <span dir="ltr">${esc(u.google.email)}</span></span><button class="btn small danger" id="uGoff">ביטול ההגנה</button></div>` : ''}
    <p class="hint">התראות: ${p.enabled ? 'מופעלות' : 'כבויות'} · ${p.lead ? p.lead + ' דק׳ לפני' : 'בזמן'} · ${p.rules.length} סוגי מעברים</p>
    <div class="field"><label>מכשירים (${Object.keys(u.devices || {}).length})</label>
      ${Object.entries(u.devices || {}).map(([id, d]) => `<div class="row" style="gap:8px;margin:4px 0"><span class="grow">${esc(d.name || 'מכשיר')} · ${d.token ? '🔔' : '🔕'} · ${fmtTs(d.at)}</span><button class="btn small danger" data-rmdev="${esc(id)}">הסרה</button></div>`).join('') || '<div class="hint">אין</div>'}</div>
    <p class="hint" style="direction:ltr;text-align:left;word-break:break-all">${esc(u.ua || '')}</p>
    <div class="actions"><button class="btn danger" id="uDel">מחיקת תלמיד</button><button class="btn primary" id="uSave">שמירה</button></div>`;
  if (body.querySelector('#uGoff')) body.querySelector('#uGoff').onclick = async () => {
    if (!confirm('לבטל את הגנת Google של התלמיד? (למשל אם איבד גישה לחשבון Google)')) return;
    if (S.demo) { delete u.google; renderUsers(); closeSheet('#userSheet'); return; }
    try {
      const { db, F } = S.fb, b = F.writeBatch(db);
      b.update(F.doc(db, 'users', u.id), { google: F.deleteField() });
      if (u.phone) b.set(F.doc(db, 'phones', u.phone), { g: F.deleteField() }, { merge: true });
      await b.commit(); toast('ההגנה בוטלה'); closeSheet('#userSheet');
    } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
  };
  body.querySelector('#uSave').onclick = async () => {
    const g = body.querySelector('#uGroup').value;
    const data = { firstName: body.querySelector('#uFn').value.trim(), lastName: body.querySelector('#uLn').value.trim(), units: +body.querySelector('#uUnits').value || null, math: +body.querySelector('#uMath').value || null, groupOverride: g ? +g : null };
    data.group = data.groupOverride || groupFor(data.lastName, S.draft?.groupRule?.letters);
    const phRaw = body.querySelector('#uPh').value.trim(), phone = phRaw ? normPhone(phRaw) : '';
    if (phone === null) { toast('מספר טלפון לא תקין'); return; }
    const key = nameKey(data.firstName, data.lastName);
    if (S.demo) { await updateUser(u, { ...data, phone }); closeSheet('#userSheet'); return; }
    try {
      const { db, F } = S.fb;
      const taken = async (col, id) => { const d = await F.getDoc(F.doc(db, col, id)); return d.exists() && d.data().account !== u.id; };
      if (phone && phone !== u.phone && await taken('phones', phone)) { toast('המספר כבר רשום לתלמיד אחר'); return; }
      if (key !== u.nameKey && await taken('names', key)) { toast('כבר יש תלמיד בשם הזה'); return; }
      const batch = F.writeBatch(db);
      if (phone !== (u.phone || '')) { if (u.phone) batch.delete(F.doc(db, 'phones', u.phone)); if (phone) batch.set(F.doc(db, 'phones', phone), { account: u.id, ...(u.google ? { g: true } : {}) }); }
      if (key !== u.nameKey) { if (u.nameKey) batch.delete(F.doc(db, 'names', u.nameKey)); batch.set(F.doc(db, 'names', key), { account: u.id }); }
      batch.update(F.doc(db, 'users', u.id), { ...data, phone: phone || F.deleteField(), nameKey: key });
      await batch.commit(); toast('עודכן ✓'); closeSheet('#userSheet');
    } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
  };
  body.querySelector('#uDel').onclick = async () => {
    if (!confirm('למחוק את התלמיד לגמרי?')) return;
    if (S.demo) { S.users = S.users.filter(x => x !== u); renderUsers(); } else {
      const { db, F } = S.fb; const batch = F.writeBatch(db);
      for (const id of Object.keys(u.devices || {})) batch.delete(F.doc(db, 'devices', id));
      if (u.phone) batch.delete(F.doc(db, 'phones', u.phone));
      if (u.nameKey) batch.delete(F.doc(db, 'names', u.nameKey));
      batch.delete(F.doc(db, 'scores', u.id));
      batch.delete(F.doc(db, 'users', u.id));
      await batch.commit().catch(e => toast(e.code));
    }
    closeSheet('#userSheet');
  };
  body.querySelectorAll('[data-rmdev]').forEach(b => b.onclick = async () => {
    if (!confirm('להסיר את המכשיר? הוא יצא מהחשבון ויפסיק לקבל התראות.')) return;
    const id = b.dataset.rmdev, d = u.devices[id];
    if (S.demo) { delete u.devices[id]; b.parentElement.remove(); return; }
    const { db, F } = S.fb; const batch = F.writeBatch(db);
    batch.delete(F.doc(db, 'devices', id));
    batch.update(F.doc(db, 'users', u.id), { [`devices.${id}`]: F.deleteField(), ...(d.token ? { tokens: F.arrayRemove(d.token) } : {}) });
    try { await batch.commit(); b.parentElement.remove(); toast('המכשיר הוסר'); } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
  });
  openSheet('#userSheet');
}

// ================= sites =================
function renderSites() {
  const el = $('#siteList'); if (!el) return;
  el.innerHTML = SITES.map(x => {
    const a = accessOf(x.id);
    const verified = S.users.filter(u => u.verified && !u.blocked).length, waiting = S.users.filter(waitsForVerify).length;
    return `<div class="card pad site" data-site="${x.id}">
      <h3><span>${x.icon}</span>${esc(x.name)}<span class="grow"></span><a class="btn small" href="${x.url}" target="_blank">פתיחה ↗</a></h3>
      <div class="seg lvl">${LEVELS.map(([v, l]) => `<button type="button" data-v="${v}" class="${a === v ? 'on' : ''}"${x.fixed ? ' disabled' : ''}>${l}</button>`).join('')}</div>
      <div class="meta">${a === 'verified' ? `<span class="tag ok">${verified} מאומתים נכנסים</span>${waiting ? `<span class="tag wait">${waiting} מחכים לאימות</span>` : ''}` : `<span class="tag">${a === 'guest' ? 'פתוח לכולם, גם לאורחים' : 'כל מי שנרשם נכנס'}</span>`}
        ${x.id === 'teachers' ? `<span class="tag">📇 ${(S.staff?.staff || []).length} ברשימה</span><button class="btn small" data-gostaff>עריכת הרשימה</button>` : ''}
        ${x.id === 'quotes' ? `<span class="tag">🏆 ${S.scores.length} בטבלת השיאים</span><button class="btn small" data-goquotes>ניהול ציטוטים וטבלה</button>` : ''}</div>
      ${x.note ? `<p class="hint" style="margin:0">${x.note}</p>` : ''}
    </div>`;
  }).join('');
}
$('#siteList').addEventListener('click', async e => {
  const card = e.target.closest('[data-site]'); if (!card) return;
  const id = card.dataset.site;
  const lv = e.target.closest('.lvl button');
  if (lv) {
    const v = lv.dataset.v;
    if (v === accessOf(id) || SITES.find(x => x.id === id)?.fixed) return;
    if (v === 'verified' && !confirm(`מעכשיו רק משתמשים מאומתים ייכנסו ל${siteName(id)}. משתמש לא מאומת יוכל לבקש אימות, והבקשה תופיע בלשונית המשתמשים. להמשיך?`)) return;
    if (S.demo) { ((S.site.pages ||= {})[id] ||= {}).access = v; renderSites(); return; }
    try { const { db, F } = S.fb; await F.setDoc(F.doc(db, 'config', 'site'), { pages: { [id]: { access: v } } }, { merge: true }); toast('נשמר ✓'); }
    catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
  }
  if (e.target.closest('[data-goquotes]')) document.querySelector('[data-tab="quotes"]').click();
  if (e.target.closest('[data-gostaff]')) document.querySelector('[data-tab="staff"]').click();
});

// ================= staff list (content/teachers): phone numbers, so it lives only on the server =================
S.staff = null;
const tId = () => 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
async function saveStaff(list, msg = 'נשמר ✓') {
  const next = { staff: list, updated: israelNow().date };
  if (S.demo) { S.staff = next; renderStaff(); renderSites(); toast('מצב תצוגה: לא נשמר'); return true; }
  try { const { db, F } = S.fb; await F.setDoc(F.doc(db, 'content', 'teachers'), next); toast(msg); return true; }
  catch (e) { toast('שגיאה: ' + (e.code || e.message)); return false; }
}
function renderStaff() {
  const list = S.staff?.staff; if (!list) return;
  $('#tCount').textContent = `(${list.length})`;
  $('#tList').innerHTML = list.length ? list.map((x, i) => `<div class="card pad tcard" data-t="${esc(x.id)}">
      <div class="grow"><div class="tn">${esc(x.name)}</div><div class="tp">${esc(showPhone(x.phone))}</div></div>
      <button class="wa ${x.wa !== false ? 'on' : ''}" data-top="wa" title="יש לו וואטסאפ?">${x.wa !== false ? '🟢 וואטסאפ' : '⚪ בלי וואטסאפ'}</button>
      <div class="ops">
        <button class="btn icon" data-top="up" aria-label="למעלה" ${i ? '' : 'disabled'}>▲</button>
        <button class="btn icon" data-top="edit" aria-label="עריכה">${ICON.edit}</button>
        <button class="btn icon" data-top="del" aria-label="מחיקה">${ICON.trash}</button></div></div>`).join('')
    : '<div class="empty"><div class="big">📇</div><p>הרשימה ריקה. אפשר להדביק רשימה למטה.</p></div>';
}
$('#tAdd').onclick = () => editStaff(null);
$('#tList').addEventListener('click', async e => {
  const b = e.target.closest('[data-top]'); if (!b) return;
  const list = [...S.staff.staff], i = list.findIndex(x => x.id === b.closest('[data-t]').dataset.t), x = list[i];
  const op = b.dataset.top;
  if (op === 'edit') return editStaff(x);
  if (op === 'wa') { list[i] = { ...x, wa: x.wa === false }; return saveStaff(list); }
  if (op === 'up' && i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; return saveStaff(list); }
  if (op === 'del' && confirm(`למחוק את ${x.name} מהרשימה?`)) { list.splice(i, 1); return saveStaff(list, 'נמחק'); }
});
function editStaff(x) {
  const body = $('#userSheetBody');
  body.innerHTML = `<h2>${x ? 'עריכת איש צוות' : 'איש צוות חדש'}</h2>
    <div class="field"><label>שם</label><input class="input" id="teName" maxlength="60" value="${esc(x?.name || '')}" placeholder="למשל: הרב ישראל ישראלי"></div>
    <div class="field"><label>טלפון נייד</label><input class="input" id="tePhone" inputmode="tel" dir="ltr" value="${esc(x ? showPhone(x.phone) : '')}" placeholder="050-123-4567"></div>
    <label class="row" style="align-items:center;gap:8px"><input type="checkbox" id="teWa" ${x?.wa === false ? '' : 'checked'}> יש לו וואטסאפ (מציג כפתור וואטסאפ)</label>
    <p class="err" id="teErr"></p>
    <div class="actions"><button class="btn" data-close>ביטול</button><button class="btn primary" id="teSave">שמירה</button></div>`;
  body.querySelector('#teSave').onclick = async () => {
    const name = body.querySelector('#teName').value.trim(), phone = normPhone(body.querySelector('#tePhone').value);
    const err = body.querySelector('#teErr');
    if (!name) { err.textContent = 'צריך שם'; return; }
    if (!phone) { err.textContent = 'מספר נייד ישראלי, למשל 050-123-4567'; return; }
    const list = S.staff.staff || [];
    if (list.some(y => y.phone === phone && y.id !== x?.id)) { err.textContent = 'המספר הזה כבר ברשימה'; return; }
    const t = { id: x?.id || tId(), name, phone, wa: body.querySelector('#teWa').checked };
    if (await saveStaff(x ? list.map(y => y.id === x.id ? t : y) : [...list, t], x ? 'עודכן ✓' : 'נוסף ✓')) closeSheet('#userSheet');
  };
  openSheet('#userSheet');
  setTimeout(() => body.querySelector('#teName').focus(), 200);
}
// "name: 050-123-4567" per line (also "050… name", with or without a colon)
function parseStaff(text) {
  const out = [], bad = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const m = line.match(/(\+?972[\s-]*|0)5[\d\s-]{8,12}/);
    const phone = m && normPhone(m[0]);
    const name = m ? (line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/^[\s:：\-–|,]+|[\s:：\-–|,]+$/g, '') : '';
    if (phone && name) out.push({ name, phone }); else bad.push(line);
  }
  return { out, bad };
}
$('#tPasteGo').onclick = async () => {
  const { out, bad } = parseStaff($('#tPaste').value);
  $('#tPasteErr').textContent = bad.length ? `לא הבנתי ${bad.length} שורות: ${bad.slice(0, 3).join(' · ')}` : '';
  if (!out.length) return;
  const list = [...(S.staff?.staff || [])];
  let added = 0, updated = 0;
  for (const p of out) {
    const i = list.findIndex(y => y.phone === p.phone);
    if (i >= 0) { list[i] = { ...list[i], name: p.name }; updated++; } else { list.push({ id: tId(), name: p.name, phone: p.phone, wa: true }); added++; }
  }
  if (await saveStaff(list, `נוספו ${added}, עודכנו ${updated} ✓`) && !bad.length) $('#tPaste').value = '';
};

// ================= access codes (codes/{code}) and the devices that used them (passes/{uid}) =================
S.codes = []; S.passes = [];
const CODE_SITES = () => SITES.map(x => [x.id, x.icon + ' ' + x.name]);
const ms = t => t?.toMillis ? t.toMillis() : 0;
function liveDevices(c) { return S.passes.filter(p => p.code === c.id && ms(p.at) > ms(c.resetAt)).length; }
function codeLinks(c) {
  const base = location.origin + location.pathname.replace(/admin\/.*$/, '');
  return (c.sites || []).includes('*') ? [['כל האתרים (דף הבית)', base]] : (c.sites || []).map(id => [siteName(id), base + id + '/']);
}
function renderCodes() {
  const el = $('#cList'); if (!el) return;
  $('#cCount').textContent = S.codes.length ? `(${S.codes.length})` : '';
  el.innerHTML = S.codes.length ? [...S.codes].sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).map(c => {
    const sites = (c.sites || []).includes('*') ? 'כל האתרים' : (c.sites || []).map(siteName).join(', ') || 'שום אתר';
    const full = c.max && (c.uses || 0) >= c.max;
    return `<div class="card pad ccard" data-c="${esc(c.id)}">
      <div class="top"><span class="code ${c.active ? '' : 'off'}">${esc(c.id)}</span>${c.label ? `<b>${esc(c.label)}</b>` : ''}<span class="grow"></span>
        <button class="btn small ${c.active ? '' : 'primary'}" data-cop="toggle">${c.active ? 'השבתה' : 'הפעלה'}</button></div>
      <div class="tags">
        <span class="tag">🌐 ${esc(sites)}</span>
        <span class="tag${full ? ' bad' : ''}">שימושים ${c.uses || 0}${c.max ? ` / ${c.max}` : ' (בלי הגבלה)'}</span>
        <span class="tag">📱 ${liveDevices(c)} מכשירים מחוברים</span>
        ${c.verify ? '<span class="tag ok">מאמת את מי שנרשם</span>' : ''}
        ${c.active ? '' : '<span class="tag bad">מושבת</span>'}
      </div>
      <div class="ops">
        ${codeLinks(c).map(([n, u], i) => `<button class="btn small" data-cop="copy" data-i="${i}" title="${esc(u)}?code=${esc(c.id)}">📋 קישור: ${esc(n)}</button>`).join('')}
        <button class="btn small" data-cop="edit">עריכה</button>
        <button class="btn small danger" data-cop="reset">ניתוק כל המכשירים</button>
        <button class="btn icon" data-cop="del" aria-label="מחיקה">${ICON.trash}</button>
      </div></div>`;
  }).join('') : '<div class="empty"><div class="big">🔑</div><p>עוד אין קודים</p></div>';
}
async function saveCode(id, data, msg = 'נשמר ✓', create = false) {
  if (S.demo) { const i = S.codes.findIndex(c => c.id === id); if (i >= 0) S.codes[i] = { ...S.codes[i], ...data }; else S.codes.push({ id, ...data }); renderCodes(); toast('מצב תצוגה: לא נשמר'); return true; }
  try { const { db, F } = S.fb; await F.setDoc(F.doc(db, 'codes', id), create ? { ...data, uses: 0, createdAt: F.serverTimestamp() } : data, { merge: !create }); toast(msg); return true; }
  catch (e) { toast('שגיאה: ' + (e.code || e.message)); return false; }
}
$('#cAdd').onclick = () => editCode(null);
$('#cList').addEventListener('click', async e => {
  const b = e.target.closest('[data-cop]'); if (!b) return;
  const c = S.codes.find(x => x.id === b.closest('[data-c]').dataset.c), op = b.dataset.cop;
  if (op === 'edit') return editCode(c);
  if (op === 'toggle') return saveCode(c.id, { active: !c.active }, c.active ? 'הקוד הושבת' : 'הקוד הופעל ✓');
  if (op === 'copy') {
    const url = `${codeLinks(c)[+b.dataset.i][1]}?code=${encodeURIComponent(c.id)}`;
    try { await navigator.clipboard.writeText(url); toast('הקישור הועתק ✓'); } catch { prompt('הקישור:', url); }
    return;
  }
  if (op === 'reset') {
    if (!confirm(`לנתק את כל המכשירים שנכנסו עם ${c.id}?\nהם לא ייכנסו יותר בלי להשתמש בקוד שוב. הקוד עצמו נשאר פעיל (אפשר להשבית אותו בנפרד).`)) return;
    if (S.demo) return saveCode(c.id, { resetAt: { toMillis: () => Date.now() } }, 'נותקו');
    return saveCode(c.id, { resetAt: S.fb.F.serverTimestamp() }, 'כל המכשירים נותקו ✓');
  }
  if (op === 'del' && confirm(`למחוק את הקוד ${c.id}? כל מי שנכנס איתו ינותק.`)) {
    if (S.demo) { S.codes = S.codes.filter(x => x !== c); renderCodes(); return; }
    try { const { db, F } = S.fb; await F.deleteDoc(F.doc(db, 'codes', c.id)); toast('נמחק'); } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
  }
});
const randomCode = () => { for (;;) { const n = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0'); if (!S.codes.some(c => c.id === n)) return n; } };
function editCode(c) {
  const body = $('#userSheetBody'), all = !c || (c.sites || []).includes('*');
  body.innerHTML = `<h2>${c ? 'עריכת קוד' : 'קוד חדש'}</h2>
    <div class="field"><label>הקוד</label>
      <div class="row"><input class="input grow" id="ceId" dir="ltr" maxlength="32" value="${esc(c?.id || randomCode())}" ${c ? 'disabled' : ''}>${c ? '' : '<button class="btn" type="button" id="ceRand">🎲 אקראי</button>'}</div>
      <div class="hint">6 ספרות אקראיות, או קוד משלך: אותיות באנגלית, ספרות, - ו-_, בין 4 ל-32 תווים.</div></div>
    <div class="field"><label>שם לקוד (רק בשבילך)</label><input class="input" id="ceLabel" maxlength="60" value="${esc(c?.label || '')}" placeholder="למשל: הורים"></div>
    <div class="field"><label>לאילו אתרים</label>
      <label class="row" style="gap:8px"><input type="checkbox" id="ceAll" ${all ? 'checked' : ''}> כל האתרים</label>
      <div class="sitepick" id="ceSites" ${all ? 'hidden' : ''}>${CODE_SITES().map(([id, n]) => `<label><input type="checkbox" value="${id}" ${(c?.sites || []).includes(id) ? 'checked' : ''}> ${esc(n)}</label>`).join('')}</div></div>
    <div class="row"><div class="field grow"><label>מספר שימושים (0 = בלי הגבלה)</label><input class="input" id="ceMax" type="number" min="0" step="1" value="${c?.max || 0}"></div>
      ${c ? `<div class="field"><label>נוצלו</label><div class="row" style="align-items:center;gap:8px"><b>${c.uses || 0}</b><button class="btn small" type="button" id="ceZero">איפוס</button></div></div>` : ''}</div>
    <label class="row" style="gap:8px"><input type="checkbox" id="ceVerify" ${c?.verify ? 'checked' : ''}> מי שנכנס בקוד הופך למשתמש מאומת (מיד אם הוא מחובר, או כשיירשם)</label>
    <label class="row" style="gap:8px"><input type="checkbox" id="ceActive" ${c ? (c.active ? 'checked' : '') : 'checked'}> פעיל</label>
    <p class="err" id="ceErr"></p>
    <div class="actions"><button class="btn" data-close>ביטול</button><button class="btn primary" id="ceSave">שמירה</button></div>`;
  const $b = q => body.querySelector(q);
  $b('#ceAll').onchange = () => { $b('#ceSites').hidden = $b('#ceAll').checked; };
  if ($b('#ceRand')) $b('#ceRand').onclick = () => { $b('#ceId').value = randomCode(); };
  let zero = false; if ($b('#ceZero')) $b('#ceZero').onclick = e => { zero = true; e.target.previousElementSibling.textContent = '0'; };
  $b('#ceSave').onclick = async () => {
    const id = $b('#ceId').value.trim(), err = $b('#ceErr');
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(id)) { err.textContent = 'קוד: 4 עד 32 תווים, אותיות באנגלית, ספרות, - או _'; return; }
    if (!c && S.codes.some(x => x.id === id)) { err.textContent = 'הקוד הזה כבר קיים'; return; }
    const sites = $b('#ceAll').checked ? ['*'] : [...body.querySelectorAll('#ceSites input:checked')].map(i => i.value);
    if (!sites.length) { err.textContent = 'צריך לבחור לפחות אתר אחד'; return; }
    const max = Math.max(0, Math.floor(+$b('#ceMax').value || 0));
    const data = { label: $b('#ceLabel').value.trim(), sites, max, verify: $b('#ceVerify').checked, active: $b('#ceActive').checked, ...(zero ? { uses: 0 } : {}) };
    if (await saveCode(id, data, c ? 'הקוד עודכן ✓' : 'הקוד נוצר ✓', !c)) closeSheet('#userSheet');
  };
  openSheet('#userSheet');
}

// ================= quotes (content/quotes) + game leaderboard (scores) =================
S.quotes = null;
const qSpeakers = q => q.lines ? [...new Set(q.lines.map(l => l.by))] : [q.by];
const qText = q => q.lines ? q.lines.map(l => `${l.by}: ${l.text}`).join('\n') : q.text;
async function saveQuotes(next, msg = 'נשמר ✓') {
  next.updated = israelNow().date;
  if (S.demo) { S.quotes = next; renderQuotes(); toast('מצב תצוגה: לא נשמר'); return true; }
  try { const { db, F } = S.fb; await F.setDoc(F.doc(db, 'content', 'quotes'), next); toast(msg); return true; }
  catch (e) { toast('שגיאה: ' + (e.code || e.message)); return false; }
}
function renderQuotes() {
  const d = S.quotes; if (!d) return;
  const all = d.quotes || [];
  $('#qCount').textContent = `(${all.length})`;
  const speakers = [...new Set(all.flatMap(qSpeakers))].sort((a, b) => a.localeCompare(b, 'he'));
  const who = $('#qWho'), cur = who.value;
  who.innerHTML = '<option value="">כל האומרים</option>' + speakers.map(x => `<option ${x === cur ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const q = $('#qSearch').value.trim();
  const list = all.filter(x => (!who.value || qSpeakers(x).includes(who.value)) && (!q || (qText(x) + ' ' + (x.context || '') + ' ' + qSpeakers(x).join(' ')).includes(q)))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id));
  $('#qList').innerHTML = list.length ? list.map(x => `<div class="card pad qcard" data-q="${esc(x.id)}">
      <div class="grow"><p class="qt">${esc(qText(x))}</p><div class="qm">${esc(qSpeakers(x).join(', '))} · ${esc(x.date || 'בלי תאריך')}${x.context ? ` · ${esc(x.context)}` : ''}</div></div>
      <div class="ops"><button class="btn icon" data-qop="edit" aria-label="עריכה">${ICON.edit}</button><button class="btn icon" data-qop="del" aria-label="מחיקה">${ICON.trash}</button></div></div>`).join('')
    : `<div class="empty"><div class="big">💬</div><p>${all.length ? 'אין תוצאות' : 'עוד אין ציטוטים'}</p></div>`;
  // people / aliases
  const people = d.people || {};
  $('#qPeople').innerHTML = [...new Set([...speakers, ...Object.keys(people)])].map(x => `<div class="prow"><b>${esc(x)}</b><input class="input" data-person="${esc(x)}" value="${esc((people[x] || []).join(', '))}" placeholder="כינויים, כתיבים נוספים…"></div>`).join('');
}
$('#qSearch').oninput = renderQuotes; $('#qWho').onchange = renderQuotes;
$('#qAdd').onclick = () => editQuote(null);
$('#qList').addEventListener('click', async e => {
  const b = e.target.closest('[data-qop]'); if (!b) return;
  const id = b.closest('[data-q]').dataset.q, x = S.quotes.quotes.find(q => q.id === id);
  if (b.dataset.qop === 'edit') editQuote(x);
  if (b.dataset.qop === 'del' && confirm(`למחוק את הציטוט?\n\n"${qText(x).slice(0, 120)}"`)) await saveQuotes({ ...S.quotes, quotes: S.quotes.quotes.filter(q => q.id !== id) }, 'נמחק');
});
$('#qPeopleSave').onclick = () => {
  const people = {};
  document.querySelectorAll('[data-person]').forEach(i => { const v = i.value.split(/[,،]/).map(x => x.trim()).filter(Boolean); if (v.length) people[i.dataset.person] = v; });
  saveQuotes({ ...S.quotes, people }, 'השמות נשמרו ✓');
};
function editQuote(x) {
  const body = $('#userSheetBody');
  const dialog = !!x?.lines;
  const speakers = [...new Set((S.quotes?.quotes || []).flatMap(qSpeakers))];
  body.innerHTML = `<h2>${x ? 'עריכת ציטוט' : 'ציטוט חדש'}</h2>
    <div class="seg" id="qeMode" style="margin-bottom:12px"><button type="button" data-v="one" class="${dialog ? '' : 'on'}">משפט של אחד</button><button type="button" data-v="dlg" class="${dialog ? 'on' : ''}">שיחה</button></div>
    <div id="qeOne" class="${dialog ? 'hidden' : ''}">
      <div class="field"><label>הציטוט</label><textarea class="input" id="qeText" rows="3" maxlength="600">${esc(x?.text || '')}</textarea></div>
      <div class="field"><label>מי אמר</label><input class="input" id="qeBy" list="qeNames" value="${esc(x?.by || '')}" placeholder="שם פרטי ומשפחה, למשל: אליה מימון"></div>
    </div>
    <div id="qeDlg" class="${dialog ? '' : 'hidden'}">
      <div class="field"><label>השיחה</label><textarea class="input" id="qeLines" rows="5" placeholder="שורה לכל משפט, בצורה &quot;שם: מה אמר&quot;">${esc(dialog ? x.lines.map(l => `${l.by}: ${l.text}`).join('\n') : '')}</textarea>
      <div class="hint">למשל: <br>רועי פסו: מה השעה?<br>אליה מימון: זמן ללמוד</div></div>
    </div>
    <datalist id="qeNames">${speakers.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="row"><div class="field grow"><label>תאריך</label><input class="input" type="date" id="qeDate" value="${esc(x?.date || israelNow().date)}"></div></div>
    <div class="field"><label>הקשר (לא חובה)</label><input class="input" id="qeCtx" maxlength="200" value="${esc(x?.context || '')}" placeholder="למשל: בשיעור גמרא"></div>
    <p class="err" id="qeErr"></p>
    <div class="actions"><button class="btn" data-close>ביטול</button><button class="btn primary" id="qeSave">שמירה</button></div>`;
  let mode = dialog ? 'dlg' : 'one';
  body.querySelector('#qeMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; body.querySelectorAll('#qeMode button').forEach(y => y.classList.toggle('on', y === b)); body.querySelector('#qeOne').classList.toggle('hidden', mode !== 'one'); body.querySelector('#qeDlg').classList.toggle('hidden', mode !== 'dlg'); };
  body.querySelector('#qeSave').onclick = async () => {
    const err = body.querySelector('#qeErr');
    const q = { id: x?.id || nextQuoteId(), date: body.querySelector('#qeDate').value || undefined };
    const ctx = body.querySelector('#qeCtx').value.trim(); if (ctx) q.context = ctx;
    if (x?.tags) q.tags = x.tags;
    if (mode === 'one') {
      q.text = body.querySelector('#qeText').value.trim(); q.by = body.querySelector('#qeBy').value.trim();
      if (!q.text || !q.by) { err.textContent = 'צריך ציטוט ומי אמר'; return; }
    } else {
      q.lines = body.querySelector('#qeLines').value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return i > 0 ? { by: l.slice(0, i).trim(), text: l.slice(i + 1).trim() } : null; });
      if (!q.lines.length || q.lines.some(l => !l || !l.by || !l.text)) { err.textContent = 'כל שורה צריכה להיות "שם: מה אמר"'; return; }
    }
    if (!q.date) delete q.date;
    const list = S.quotes.quotes || [];
    const next = { ...S.quotes, quotes: x ? list.map(y => y.id === x.id ? q : y) : [...list, q] };
    if (await saveQuotes(next, x ? 'הציטוט עודכן ✓' : 'הציטוט נוסף ✓')) closeSheet('#userSheet');
  };
  openSheet('#userSheet');
  setTimeout(() => body.querySelector(dialog ? '#qeLines' : '#qeText').focus(), 200);
}
function nextQuoteId() {
  const n = Math.max(0, ...(S.quotes?.quotes || []).map(q => +String(q.id).replace(/\D/g, '') || 0)) + 1;
  return 'q' + String(n).padStart(4, '0');
}

// the game's day number (Israel calendar), as in quotes/game.js and the rules
const gameToday = () => { const [y, m, d] = israelNow().date.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const dayBonusFor = days => days >= 5 ? 3 : days >= 3 ? 2 : days >= 2 ? 1 : 0;
function energyLeft(x) {
  const T = gameToday(), g = S.game || {};
  const max = (g.daily ?? 10) + (g.giftDay === T ? g.gift || 0 : 0);
  return x.day === T ? Math.max(0, max + (x.earned || 0) + (x.gift || 0) - (x.used || 0)) : max + dayBonusFor(x.day === T - 1 ? (x.days || 0) + 1 : 1);
}
function renderGameCfg() {
  const g = S.game || {}, T = gameToday();
  if (document.activeElement !== $('#gDaily')) $('#gDaily').value = g.daily ?? 10;
  const has = g.giftDay === T && g.gift > 0;
  $('#gGiftNow').innerHTML = has ? `🎁 היום חולקו לכולם <b>${g.gift}⚡</b>.` : 'היום עוד לא חולקה מתנה לכולם.';
  $('#gGiftTake').classList.toggle('hidden', !has); $('#gGiftCancel').classList.toggle('hidden', !has);
}
async function saveGame(patch, msg) {
  if (S.demo) { S.game = { ...S.game, ...patch }; renderGameCfg(); renderBoard(); toast('מצב תצוגה: לא נשמר'); return; }
  const { db, F } = S.fb;
  try { await F.setDoc(F.doc(db, 'config', 'game'), patch, { merge: true }); toast(msg); }
  catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
}
$('#gDailySave').onclick = () => {
  const v = Math.round(+$('#gDaily').value);
  if (!(v >= 1 && v <= 100)) return toast('בין 1 ל־100');
  saveGame({ daily: v }, `מעכשיו ${v}⚡ כל יום ✓`);
};
$('#gGiftTake').onclick = () => {
  const n = Math.round(+$('#gGiftN').value), g = S.game || {};
  if (!(n >= 1)) return toast('כמה להוריד?');
  const left = Math.max(0, (g.gift || 0) - n);
  if (!confirm(`להוריד ${Math.min(n, g.gift || 0)}⚡ מהמתנה של היום? (נשאר ${left}⚡) מי שכבר השתמש בהן פשוט יישאר עם פחות אנרגיה להיום.`)) return;
  saveGame({ gift: left }, left ? `המתנה ירדה ל־${left}⚡` : 'המתנה בוטלה');
};
$('#gGiftCancel').onclick = () => {
  if (!confirm(`לבטל את כל המתנה של היום (${S.game?.gift || 0}⚡)?`)) return;
  saveGame({ gift: 0 }, 'המתנה של היום בוטלה');
};
$('#gGift').onclick = () => {
  const n = Math.round(+$('#gGiftN').value), T = gameToday(), g = S.game || {};
  if (!(n >= 1 && n <= 50)) return toast('בין 1 ל־50');
  if (!confirm(`לתת לכל השחקנים עוד ${n}⚡ להיום?`)) return;
  saveGame({ giftDay: T, gift: (g.giftDay === T ? g.gift || 0 : 0) + n }, `כולם קיבלו ${n}⚡ 🎁`);
};
function renderBoard() {
  const el = $('#lbList'); if (!el) return;
  const T = gameToday();
  const rows = [...S.scores].sort((a, b) => (b.total || 0) - (a.total || 0));
  el.innerHTML = rows.length ? rows.map((x, i) => `<div class="lbrow" data-sc="${esc(x.id)}">
      <b>${['🥇', '🥈', '🥉'][i] || i + 1}</b>
      <div><b>${esc(x.name)}</b><div class="hint">היום ${x.day === T ? (x.dayPts || 0).toLocaleString('he') : 0} · ⚡${energyLeft(x)} נשארו · ${x.answered || 0} שאלות · ${x.answered ? Math.round((x.correct || 0) / x.answered * 100) : 0}% נכונות · רצף שיא ${x.best || 0}${x.days > 1 ? ` · ${x.days} ימים ברצף` : ''}</div></div>
      <input class="input" type="number" min="0" max="10000000" step="1" value="${x.total || 0}" aria-label="סך הנקודות">
      <div class="ops"><button class="btn small" data-lb="save">שמירה</button><button class="btn small" data-lb="zap" title="עוד 3 אנרגיות להיום">+3⚡</button>${x.day === T && x.gift > 0 ? `<button class="btn small" data-lb="unzap" title="להוריד את המתנה שנתת לו היום">🎁${x.gift} ✕</button>` : ''}<button class="btn small danger" data-lb="del">מחיקה</button></div></div>`).join('')
    : '<p class="hint">עוד אף אחד לא שיחק.</p>';
  $('#lbReset').disabled = !rows.length;
}
$('#lbList').addEventListener('click', async e => {
  const b = e.target.closest('[data-lb]'); if (!b) return;
  const row = b.closest('[data-sc]'), id = row.dataset.sc, x = S.scores.find(y => y.id === id), op = b.dataset.lb;
  const T = gameToday();
  // +3⚡ today: on a row from an earlier day, first open today for them (their day bonus included)
  const zap = x.day === T ? { gift: (x.gift || 0) + 3 }
    : (() => { const days = x.day === T - 1 ? (x.days || 0) + 1 : 1; return { day: T, used: 0, dayPts: 0, days, earned: dayBonusFor(days), gift: 3 }; })();
  if (S.demo) {
    if (op === 'del') S.scores = S.scores.filter(y => y !== x); else if (op === 'zap') Object.assign(x, zap); else if (op === 'unzap') x.gift = 0; else x.total = +row.querySelector('input').value;
    renderBoard(); toast('מצב תצוגה: לא נשמר'); return;
  }
  const { db, F } = S.fb;
  try {
    if (op === 'save') {
      const v = Math.max(0, Math.min(10000000, Math.round(+row.querySelector('input').value || 0)));
      await F.updateDoc(F.doc(db, 'scores', id), { total: v }); toast(`הניקוד של ${x.name} עודכן ל־${v.toLocaleString('he')}`);
    }
    if (op === 'zap') { await F.updateDoc(F.doc(db, 'scores', id), zap); toast(`${x.name} קיבל עוד 3⚡ להיום`); }
    if (op === 'unzap' && confirm(`להוריד ל${x.name} את ${x.gift}⚡ שנתת לו היום?`)) { await F.updateDoc(F.doc(db, 'scores', id), { gift: 0 }); toast(`המתנה של ${x.name} הוסרה`); }
    if (op === 'del' && confirm(`למחוק את ${x.name} מטבלת השיאים? (גם הנקודות וגם האנרגיה של היום מתאפסות)`)) { await F.deleteDoc(F.doc(db, 'scores', id)); toast('נמחק מהטבלה'); }
  } catch (x2) { toast('שגיאה: ' + (x2.code || x2.message)); }
});
$('#lbReset').onclick = async () => {
  if (!confirm('לאפס את הנקודות של כל השחקנים? (האנרגיה של היום נשארת)')) return;
  if (S.demo) { S.scores.forEach(x => { x.total = 0; x.dayPts = 0; }); renderBoard(); return; }
  const { db, F } = S.fb;
  await Promise.all(S.scores.map(x => F.updateDoc(F.doc(db, 'scores', x.id), { total: 0, dayPts: 0 }))).then(() => toast('הנקודות אופסו'), x => toast('שגיאה: ' + (x.code || x.message)));
};

// ================= alerts to the admin (private/admin) =================
// The notification server (luz/sender) pushes to these devices when someone asks to be verified
// (and, if chosen, on every sign-up). Each device keeps its own token; private/admin is admin-only.
const myToken = () => { try { return localStorage.getItem('admin-push-token') || ''; } catch { return ''; } };
function renderANotif() {
  const n = S.anotif || {}, toks = n.tokens || [], mine = myToken(), on = !!mine && toks.includes(mine);
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  $('#aNotifState').textContent = on ? '· פעילות במכשיר הזה ✓' : toks.length ? `· פעילות ב־${toks.length} מכשירים אחרים` : '· כבויות';
  $('#aNotifOn').classList.toggle('hidden', on); $('#aNotifOff').classList.toggle('hidden', !on);
  $('#aNotifTest').disabled = !toks.length;
  $('#aNVerify').checked = n.verify !== false; $('#aNSignup').checked = !!n.signup;
  const names = Object.values(n.devices || {});
  $('#aNotifDevs').textContent = names.length ? 'מכשירים: ' + names.join(' · ') : '';
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) && !matchMedia('(display-mode: standalone)').matches;
  $('#aNotifIos').textContent = ios ? '📱 באייפון: קודם מוסיפים את הדף הזה למסך הבית (שיתוף ← הוספה למסך הבית), נכנסים משם ואז מפעילים.' : perm === 'denied' ? 'ההתראות חסומות בדפדפן הזה. צריך לאשר אותן בהגדרות האתר.' : '';
}
const devName = () => { const u = navigator.userAgent; return /iPhone/.test(u) ? 'אייפון' : /iPad/.test(u) ? 'אייפד' : /Android/.test(u) ? 'אנדרואיד' : /Mac/.test(u) ? 'מק' : /Windows/.test(u) ? 'מחשב Windows' : 'מכשיר'; };
async function adminToken(perm) {
  const granted = await perm;
  if (granted === 'unsupported') throw new Error('הדפדפן הזה לא תומך בהתראות');
  if (granted !== 'granted') throw new Error('ההתראות לא אושרו בדפדפן');
  const m = await import('https://www.gstatic.com/firebasejs/12.3.0/firebase-messaging.js');
  if (!(await m.isSupported())) throw new Error('הדפדפן הזה לא תומך בהתראות');
  const reg = await navigator.serviceWorker.register('sw.js?v=1', { scope: './' });
  await navigator.serviceWorker.ready;
  return m.getToken(m.getMessaging(S.fb.app), { ...(self.LUZ_VAPID_KEY ? { vapidKey: self.LUZ_VAPID_KEY } : {}), serviceWorkerRegistration: reg });
}
$('#aNotifOn').onclick = async () => {
  if (S.demo) return toast('מצב תצוגה: לא נשמר');
  const perm = askPermission();   // before any await, so the browser shows the prompt
  const b = $('#aNotifOn'); b.disabled = true;
  try {
    const token = await adminToken(perm);
    const { db, F } = S.fb, old = myToken();
    await F.setDoc(F.doc(db, 'private', 'admin'), { tokens: F.arrayUnion(token), devices: { [token.slice(-12)]: devName() } }, { merge: true });
    if (old && old !== token) await F.updateDoc(F.doc(db, 'private', 'admin'), { tokens: F.arrayRemove(old), [`devices.${old.slice(-12)}`]: F.deleteField() }).catch(() => {});
    try { localStorage.setItem('admin-push-token', token); } catch {}
    renderANotif(); toast('ההתראות פעילות במכשיר הזה ✓');
  } catch (x) { console.warn(x); toast(x.message || 'לא הצלחנו להפעיל התראות'); }
  finally { b.disabled = false; }
};
$('#aNotifOff').onclick = async () => {
  const t = myToken(); if (!t) return;
  const { db, F } = S.fb;
  try {
    await F.updateDoc(F.doc(db, 'private', 'admin'), { tokens: F.arrayRemove(t), [`devices.${t.slice(-12)}`]: F.deleteField() });
    try { localStorage.removeItem('admin-push-token'); } catch {}
    toast('ההתראות כובו במכשיר הזה');
  } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
};
$('#aNotifTest').onclick = async () => {
  if (S.demo) return toast('מצב תצוגה: לא נשלח');
  const { db, F } = S.fb;
  await F.setDoc(F.doc(db, 'private', 'admin'), { testAt: F.serverTimestamp() }, { merge: true })
    .then(() => toast('נשלח. ההתראה אמורה להגיע תוך כמה שניות'), x => toast('שגיאה: ' + (x.code || x.message)));
};
for (const [id, key] of [['#aNVerify', 'verify'], ['#aNSignup', 'signup']]) $(id).onchange = async e => {
  if (S.demo) return;
  const { db, F } = S.fb;
  await F.setDoc(F.doc(db, 'private', 'admin'), { [key]: e.target.checked }, { merge: true }).then(() => toast('נשמר ✓'), x => toast('שגיאה: ' + (x.code || x.message)));
};

// ================= messages =================
let aud = 'all', audUids = [];
function composeTo(uids) {
  aud = 'some'; audUids = uids;
  document.querySelector('[data-tab="messages"]').click();
  markAud(); $('#mTitle').focus();
}
// fills the form with a ready test notification; the admin still picks who gets it and taps "send"
$('#mTest').onclick = () => {
  $('#mTitle').value = 'בדיקת התראה 🔔';
  $('#mBody').value = 'אם ההודעה הזאת קפצה לכם בטלפון, ההתראות עובדות. אין צורך לעשות כלום.';
  $('#mPush').checked = true;
  $('#mTitle').focus();
  toast('מולא. בחרו למי ולחצו "שליחה"');
};
$('#msgSelected').onclick = () => composeTo([...S.selected]);
$('#mAud').onclick = e => { const b = e.target.closest('button'); if (!b) return; aud = b.dataset.v; if (aud === 'some') audUids = [...S.selected]; markAud(); };
function markAud() { document.querySelectorAll('#mAud button').forEach(b => b.classList.toggle('on', b.dataset.v === aud)); renderAudHint(); }
function targets() {
  const ok = S.users.filter(u => !u.blocked);
  if (aud === 'some') return ok.filter(u => audUids.includes(u.id));
  if (aud === 'g1' || aud === 'g2') return ok.filter(u => groupOf(u) === +aud[1]);
  if (aud === 'u4' || aud === 'u5') return ok.filter(u => u.units === +aud[1]);
  if (aud === 'm4' || aud === 'm5') return ok.filter(u => u.math === +aud[1]);
  return ok;
}
function renderAudHint() {
  const t = targets();
  const live = t.filter(u => (u.tokens || []).length).length;
  $('#mAudHint').textContent = (aud === 'all' ? `${t.length} תלמידים (לא כולל חסומים)` : `${t.length} תלמידים: ${t.slice(0, 8).map(u => u.firstName + ' ' + u.lastName).join(', ')}${t.length > 8 ? '…' : ''}`)
    + ` · ${live ? `ל־${live} מהם יש מכשיר עם התראות` : 'לאף אחד מהם אין עדיין מכשיר עם התראות, אז ההודעה תופיע רק באתר'}`;
}
$('#mSend').onclick = async () => {
  const title = $('#mTitle').value.trim(), body = $('#mBody').value.trim(), push = $('#mPush').checked;
  if (!title) { toast('חסרה כותרת'); return; }
  const t = targets();
  if (aud !== 'all' && !t.length) { toast('אין נמענים'); return; }
  if (!confirm(`לשלוח ל־${aud === 'all' ? 'כל התלמידים' : t.length + ' תלמידים'}${push ? ' (כולל התראה)' : ''}?`)) return;
  const msg = { title, body, audience: aud === 'all' ? 'all' : 'some', uids: aud === 'all' ? [] : t.map(u => u.id), push, status: push ? 'pending' : 'sent', label: aud };
  if (S.demo) { S.messages.unshift({ ...msg, id: uid(), createdAt: null }); renderMessages(); toast('מצב תצוגה: לא נשלח'); return; }
  try {
    const { db, F } = S.fb;
    await F.addDoc(F.collection(db, 'messages'), { ...msg, createdAt: F.serverTimestamp() });
    $('#mTitle').value = ''; $('#mBody').value = ''; aud = 'all'; markAud();
    toast(push ? 'נשלח · ההתראה תצא תוך כמה שניות' : 'ההודעה פורסמה ✓');
  } catch (e) { toast('שגיאה: ' + (e.code || e.message)); }
};
function renderMessages() {
  const st = { pending: '⏳ ממתין לשרת', sending: '📤 נשלח…', sent: '✓ נשלח', failed: '⚠ נכשל' };
  const labels = { all: 'כולם', g1: 'קבוצה 1', g2: 'קבוצה 2', u4: '4 יח״ל', u5: '5 יח״ל' };
  $('#msgHistory').innerHTML = S.messages.length ? S.messages.map(m => `<div class="card mh" data-id="${m.id}">
    <div class="grow"><b>${esc(m.title)}</b>${m.body ? `<div>${esc(m.body)}</div>` : ''}
      <div class="hint">${fmtTs(m.createdAt)} · ${m.audience === 'all' ? 'כולם' : labels[m.label] || `${(m.uids || []).length} נבחרים`} · ${m.push ? (st[m.status] || m.status) + (m.delivered != null ? (m.delivered ? ` (${m.delivered} מכשירים)` : ' ל־0 מכשירים: לנמענים אין התראות פעילות') : '') : 'באתר בלבד'}</div></div>
    <button class="btn small danger" data-op="del">מחיקה</button></div>`).join('') : '<div class="empty"><p>עוד לא נשלחו הודעות</p></div>';
}
$('#msgHistory').onclick = async e => {
  const b = e.target.closest('[data-op="del"]'); if (!b || !confirm('למחוק את ההודעה? (היא תיעלם גם מהאתר של התלמידים)')) return;
  const id = b.closest('[data-id]').dataset.id;
  if (S.demo) { S.messages = S.messages.filter(m => m.id !== id); renderMessages(); return; }
  const { db, F } = S.fb; await F.deleteDoc(F.doc(db, 'messages', id)).catch(err => toast(err.code));
};

// ================= settings =================
function renderStatus() {
  const el = $('#senderStatus'); if (!el) return;
  if (S.demo) { el.textContent = 'מצב תצוגה'; return; }
  const t = S.status?.beat?.toDate?.();
  if (!t) { el.innerHTML = 'שרת ההתראות עוד לא רץ אף פעם. בדקו את השלב של GitHub Actions ב-luz/README.md.'; return; }
  const ago = Math.round((Date.now() - t) / 60000);
  const err = S.status.lastError ? `<div class="hint" style="color:var(--danger);direction:ltr;text-align:left">שגיאת שליחה אחרונה (${fmtTs(S.status.lastErrorAt)}): ${esc(S.status.lastError)}</div>` : '';
  el.innerHTML = (ago <= 3 ? `<span style="color:var(--ok)">● פעיל</span> · עדכון אחרון לפני ${ago || 'פחות מ־1'} דק׳${S.status.lastSent ? ` · התראה אחרונה: ${esc(S.status.lastSent)}` : ''}`
    : `<span style="color:var(--danger)">● לא פעיל</span> כבר ${ago} דק׳. בדקו בלשונית Actions במאגר ב-GitHub שהריצה "luz notifications" עובדת.`) + err;
}
function fillSettings() {
  $('#sClass').value = S.draft.className || '';
  $('#sLetters').value = S.draft.groupRule?.letters || 'אבגדהוזחטיכל';
  renderStatus();
}
$('#sSave').onclick = () => {
  change(s => { s.className = $('#sClass').value.trim(); s.groupRule = { ...(s.groupRule || {}), letters: $('#sLetters').value.replace(/[^א-ת]/g, '') }; });
  $('#saveBtn').click();
};
$('#exportBtn').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(S.draft, null, 1)], { type: 'application/json' }));
  a.download = `schedule-${israelNow().date}.json`; a.click();
};
$('#importFile').onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  try { const data = JSON.parse(await f.text()); if (!data.days) throw new Error('bad'); change(s => { Object.keys(s).forEach(k => delete s[k]); Object.assign(s, data); }); toast('נטען · לחצו "שמירה ופרסום"'); document.querySelector('[data-tab="schedule"]').click(); }
  catch { toast('הקובץ לא תקין'); }
  e.target.value = '';
};
$('#resetBtn').onclick = () => {
  if (!confirm('לחזור למערכת המקורית מהתמונה? כל השינויים במערכת יימחקו (אחרי שמירה).')) return;
  change(s => { Object.keys(s).forEach(k => delete s[k]); Object.assign(s, clone(S.defaultSchedule)); });
  document.querySelector('[data-tab="schedule"]').click();
  toast('נטען · לחצו "שמירה ופרסום" כדי לאשר');
};

if (matchMedia('(min-width: 700px)').matches) $('#libBox').open = true;
start().catch(e => { console.error(e); $('#loginMsg').textContent = 'שגיאה בטעינה: ' + e.message; });
