import { KINDS, KIND_KEYS, WEEKDAYS, WEEKDAY_LETTERS, DEFAULT_PREFS, normPrefs, israelNow, addDays, weekdayOf, toMin, showTime,
  groupFor, newestSchedule, profileOf, personalDay, showPhone } from './core.js?v=13';
import { configured, firebase, pushToken, askPermission, registerWorker, onForegroundPush } from './firebase.js?v=13';
import { account } from '../account/account.js?v=4';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem('luz.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('luz.' + k, JSON.stringify(v)); } catch {} },
};

const state = {
  schedule: null,
  date: null,
  user: null,        // Firestore users/{acct} data
  uid: null,         // this device's (anonymous) sign-in
  acct: null,        // the student account this device belongs to (devices/{uid}.account)
  messages: [],
  viewProfile: store.get('viewProfile', null),   // for people who haven't registered
  loading: configured,  // true until we know whether this browser is registered
};

// ---------- utils ----------
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }
function openSheet(id) { $(id).classList.add('open'); }
function closeSheet(el) { el.closest('.sheet-bg').classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.matches('[data-close]')) closeSheet(e.target);
  else if (e.target.classList.contains('sheet-bg')) e.target.classList.remove('open');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.sheet-bg.open').forEach(x => x.classList.remove('open')); });

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
const heDate = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const hebDate = new Intl.DateTimeFormat('he-IL-u-ca-hebrew', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dateObj = d => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd, 12)); };
function profile() { return state.user?.units ? profileOf(state.user, state.schedule) : state.viewProfile; }
// The account (name + phone, devices, login) is shared by the whole site: see ../account/account.js.
const acc = configured ? account('luz') : null;
if (acc) { acc.gate(); acc.mountChip(document.querySelector('#accSlot')); }

// ---------- render: date + timeline ----------
function render() {
  const s = state.schedule; if (!s) return;
  $('#className').textContent = s.className || '';
  const now = israelNow();
  const date = state.date;
  const wd = weekdayOf(date);
  const isToday = date === now.date;
  $('#dayTitle').textContent = `יום ${WEEKDAYS[wd]}${isToday ? ' · היום' : date === addDays(now.date, 1) ? ' · מחר' : date === addDays(now.date, -1) ? ' · אתמול' : ''}`;
  let heb = ''; try { heb = hebDate.format(dateObj(date)); } catch {}
  $('#daySub').textContent = `${heDate.format(dateObj(date))}${heb ? ' · ' + heb : ''}`;
  $('#todayBtn').classList.toggle('hidden', isToday);
  $('#datePick').value = date;

  // week strip (Sunday → Saturday) around the selected date
  const sun = addDays(date, -wd);
  $('#week').innerHTML = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(sun, i);
    return `<button data-d="${d}" class="${d === date ? 'sel' : ''} ${d === now.date ? 'today' : ''}"><span>${WEEKDAY_LETTERS[i]}</span><b>${+d.slice(8)}</b></button>`;
  }).join('');

  const day = personalDay(s, date, profile());
  const tl = $('#timeline');
  if (!day.items.length) {
    tl.innerHTML = `<div class="empty"><div class="big">${wd === 6 ? '🕯️' : '🌿'}</div><p>${esc(day.note || 'אין מערכת ליום הזה')}</p></div>`;
  } else {
    const nowMin = now.minutes;
    tl.innerHTML = (day.note ? `<div class="banner" style="margin:6px 12px">${esc(day.note)}</div>` : '') + day.items.map((it, i) => {
      const a = toMin(it.start), b = toMin(it.end);
      const cls = !isToday ? '' : b <= nowMin ? 'past' : a <= nowMin ? 'cur' : '';
      return `<div class="item k-${it.kind} ${cls} ${it.implicit ? 'implicit' : ''}" data-i="${i}">
        <div class="t">${showTime(it.start)}</div>
        <div class="box">
          <h4>${esc(it.title)}</h4>
          ${it.lines ? it.lines.map(l => `<p>${esc(l)}</p>`).join('') : it.teacher ? `<p>${esc(it.teacher)}</p>` : ''}
          ${it.implicit ? '' : `<div class="meta"><span class="chip">${KINDS[it.kind]?.label || ''}</span><span class="tr">${showTime(it.start)}–${showTime(it.end)}</span>${it.note ? `<span>· ${esc(it.note)}</span>` : ''}</div>`}
        </div></div>`;
    }).join('');
  }
  renderNow(day, isToday, now);
  const p = profile();
  $('#viewAs').textContent = p ? `מוצג עבור קבוצה ${p.group || '?'}${p.units ? `, ${p.units} יח״ל אנגלית` : ''}${p.math ? `, ${p.math} יח״ל מתמטיקה` : ''}` : 'מוצגים כל הקבוצות';
}

function renderNow(day, isToday, now) {
  const card = $('#nowCard'), tl = $('#timeline');
  tl.querySelector('.nowline')?.remove();
  if (!isToday || !day.items.length) { card.classList.add('hidden'); return; }
  const m = now.minutes + now.seconds / 60;
  const items = day.items;
  const i = items.findIndex(it => toMin(it.start) <= m && m < toMin(it.end));
  const next = items.find(it => toMin(it.start) > m && !it.implicit);
  // the red line
  let y = null;
  const els = tl.querySelectorAll('.item');
  if (i >= 0) {
    const el = els[i], it = items[i];
    const f = (m - toMin(it.start)) / (toMin(it.end) - toMin(it.start));
    const box = el.querySelector('.box');
    y = el.offsetTop + box.offsetTop + f * box.offsetHeight;
  } else if (m < toMin(items[0].start)) y = els[0].offsetTop;
  else if (m >= toMin(items[items.length - 1].end)) y = els[els.length - 1].offsetTop + els[els.length - 1].offsetHeight;
  if (y != null) {
    const line = document.createElement('div');
    line.className = 'nowline'; line.style.top = y + 'px';
    line.innerHTML = `<span>${Math.floor(now.minutes / 60)}:${String(now.minutes % 60).padStart(2, '0')}</span>`;
    tl.appendChild(line);
  }
  const fmtLeft = n => n >= 60 ? `${Math.floor(n / 60)} שע׳ ו־${n % 60} דק׳` : `${n} דק׳`;
  let html = '';
  if (i >= 0) {
    const it = items[i], a = toMin(it.start), b = toMin(it.end);
    html += `<div class="lbl">● עכשיו</div><div class="what">${esc(it.title)}</div>
      <div class="sub">${it.teacher ? esc(it.teacher) + ' · ' : ''}עד ${showTime(it.end)} · נשארו ${fmtLeft(Math.ceil(b - m))}</div>
      <div class="prog"><i style="width:${Math.round((m - a) / (b - a) * 100)}%"></i></div>`;
  } else if (next) {
    html += `<div class="lbl">● עוד לא התחיל</div><div class="what">היום מתחיל ב־${showTime(items[0].start)}</div>`;
  } else {
    html += `<div class="lbl">● היום הסתיים</div><div class="what">לילה טוב</div>`;
  }
  if (next) html += `<div class="next">הבא: <b>${esc(next.title)}</b> ב־${showTime(next.start)} (בעוד ${fmtLeft(Math.ceil(toMin(next.start) - m))})</div>`;
  card.innerHTML = html;
  card.classList.remove('hidden');
}

function legend() {
  $('#legend').innerHTML = KIND_KEYS.map(k => `<span class="chip k-${k}">${KINDS[k].label}</span>`).join('');
}

function setDate(d, push = true) {
  state.date = d;
  if (push) history.replaceState(null, '', d === israelNow().date ? location.pathname : '#' + d);
  render();
}
$('#prevDay').onclick = () => setDate(addDays(state.date, -1));
$('#nextDay').onclick = () => setDate(addDays(state.date, 1));
$('#todayBtn').onclick = () => setDate(israelNow().date);
$('#datePick').onchange = e => e.target.value && setDate(e.target.value);
$('#week').onclick = e => { const b = e.target.closest('button[data-d]'); if (b) setDate(b.dataset.d); };
// swipe between days
let sx = null, sy = null;
$('#timeline').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
$('#timeline').addEventListener('touchend', e => {
  if (sx == null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) setDate(addDays(state.date, dx > 0 ? 1 : -1));
});
addEventListener('keydown', e => {
  if (document.querySelector('.sheet-bg.open') || e.target.matches('input,textarea,select')) return;
  if (e.key === 'ArrowRight') setDate(addDays(state.date, -1));
  if (e.key === 'ArrowLeft') setDate(addDays(state.date, 1));
});

// ---------- registration status ----------
function renderCta() {
  const cta = $('#cta'), u = state.user;
  const banners = [];
  if (!configured) banners.push(`<div class="banner">שירות ההתראות עוד לא הוגדר (חסרות הגדרות Firebase). המערכת מוצגת כרגיל.</div>`);
  if (u?.blocked) banners.push(`<div class="banner bad">החשבון שלך נחסם על ידי המנהל ולא יקבל התראות.</div>`);
  if (state.problem) banners.push(`<div class="banner bad"><button class="btn small" style="float:left" data-dismiss>סגירה</button><b>${esc(state.problem.title)}</b><div>${esc(state.problem.text)}</div></div>`);
  $('#banners').innerHTML = banners.join('');
  cta.classList.toggle('on', !!u?.units);
  $('#ctaLogin').classList.toggle('hidden', !!u || state.loading || !configured);
  $('#ctaLogin').onclick = () => acc.openLogin(null, { done: () => setTimeout(afterLogin, 1500) });
  cta.classList.toggle('loading', state.loading);
  if (state.loading) {
    $('#ctaTitle').textContent = 'טוען…';
    $('#ctaText').textContent = 'בודקים אם המכשיר הזה כבר רשום';
    $('#ctaBtn').textContent = '';
    $('#ctaBtn').onclick = null;
    return;
  }
  if (!u) {
    $('#ctaTitle').textContent = 'התראות על כל שיעור';
    $('#ctaText').textContent = 'קבלו התראה כשמתחיל שיעור, אחרי הפסקה או ארוחה.';
    $('#ctaBtn').textContent = 'הרשמה';
    $('#ctaBtn').onclick = () => acc.openRegister({ done: () => setTimeout(afterLogin, 1500) });
  } else if ((!u.units || !u.math) && !u.blocked) {
    $('#ctaTitle').textContent = `${u.firstName}, עוד צעד אחד`;
    $('#ctaText').textContent = 'בוחרים יחידות באנגלית ובמתמטיקה, ומקבלים התראות על השיעורים שלך.';
    $('#ctaBtn').textContent = 'השלמה';
    $('#ctaBtn').onclick = openRegister;
  } else {
    const p = normPrefs(u.prefs);
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const ok = p.enabled && perm === 'granted' && (u.tokens || []).length;
    $('#ctaTitle').textContent = `שלום ${u.firstName}`;
    $('#ctaText').textContent = ok ? `ההתראות פעילות · ${p.lead ? p.lead + ' דק׳ לפני' : 'בזמן ההתחלה'} · קבוצה ${profileOf(u, state.schedule).group}, אנגלית ${u.units}${u.math ? `, מתמטיקה ${u.math}` : ''}`
      : perm === 'denied' ? 'ההתראות חסומות בדפדפן. צריך לאשר אותן בהגדרות האתר.'
      : u.notif === 'blocked' ? 'החיבור לשרת ההתראות חסום ברשת או בדפדפן. לחצו "הפעלה" לבדיקה חוזרת.'
      : !p.enabled ? 'ההתראות כבויות כרגע.' : 'עוד לא אושרו התראות במכשיר הזה.';
    $('#ctaBtn').textContent = ok ? 'התאמה' : 'הפעלה';
    $('#ctaBtn').onclick = ok ? openSettings : enablePush;
  }
}

function openRegister() {
  if (!configured) { toast('שירות ההתראות עוד לא הוגדר'); return; }
  const u = state.user;
  if (!u) { acc.openRegister({ done: () => setTimeout(afterLogin, 1500) }); return; }
  const fresh = !u.units;
  $('#regH').textContent = fresh ? `${u.firstName}, אילו שיעורים שלך?` : 'פרטים למערכת';
  setUnits(u?.units || null);
  setMath(u?.math || null);
  updateGroupHint();
  $('#iosHint').textContent = isIOS && !standalone ? '📱 באייפון: כדי לקבל התראות צריך קודם להוסיף את האתר למסך הבית (שיתוף ← הוספה למסך הבית) ולהיכנס משם.' : '';
  $('#regErr').textContent = '';
  openSheet('#regSheet');
  $('#regSubmit').textContent = fresh ? 'שמירה והפעלת התראות' : 'שמירה';
}
let units = null;
function setUnits(v) { units = v; document.querySelectorAll('#unitsSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === v)); }
$('#unitsSeg').onclick = e => { const b = e.target.closest('button'); if (b) setUnits(+b.dataset.v); };
let math = null;
function setMath(v) { math = v; document.querySelectorAll('#mathSeg button').forEach(b => b.classList.toggle('on', +b.dataset.v === v)); }
$('#mathSeg').onclick = e => { const b = e.target.closest('button'); if (b) setMath(+b.dataset.v); };
function updateGroupHint() {
  const ln = (state.user?.lastName || '').trim();
  $('#groupHint').textContent = ln ? `לפי שם המשפחה: קבוצה ${groupFor(ln, state.schedule?.groupRule?.letters)} (בהיסטוריה, לשון, תנ״ך, תורה והבעה)` : '';
}

$('#regForm').onsubmit = async e => {
  e.preventDefault();
  const err = $('#regErr'), u = state.user;
  if (!u) return;
  if (!units) { err.textContent = 'צריך לבחור 4 או 5 יחידות באנגלית'; return; }
  if (!math) { err.textContent = 'צריך לבחור 4 או 5 יחידות במתמטיקה'; return; }
  const fresh = !u.units;
  const perm = fresh ? askPermission() : null;   // right now, while this is still the tap
  const btn = $('#regSubmit'); btn.disabled = true; err.textContent = '';
  try {
    const { db, F } = await firebase();
    const upd = { units, math, group: groupFor(u.lastName, state.schedule?.groupRule?.letters) };
    let pushErr = null;
    if (fresh) {
      try { const token = await pushToken(perm); Object.assign(upd, { tokens: F.arrayUnion(token), [`devices.${state.uid}.token`]: token, notif: 'granted' }); }
      catch (x) { pushErr = x; upd.notif = notifState(x); console.warn(x, x.cause); }
    }
    await F.updateDoc(F.doc(db, 'users', state.acct), upd);
    closeSheet(btn);
    if (!fresh) toast('נשמר ✓');
    else if (!pushErr) { state.problem = null; toast('ההתראות פעילות ✓'); }
    else showProblem('נשמר, אבל ההתראות עוד לא פועלות', pushError(pushErr));
  } catch (x) {
    console.error(x);
    err.textContent = x.code === 'permission-denied' ? 'אין הרשאה (ייתכן שהחשבון נחסם)' : 'משהו השתבש: ' + (x.code || x.message);
  } finally { btn.disabled = false; }
};

function afterLogin() { if (state.user && !state.user.units) openRegister(); }

// What went wrong when asking for a push token, in words a student can act on.
function pushError(x) {
  if (x.message === 'denied') return 'ההתראות חסומות בדפדפן. לוחצים על המנעול ליד הכתובת ← הרשאות ← התראות ← לאפשר.';
  if (x.message === 'unsupported') return isIOS && !standalone ? 'באייפון צריך קודם להוסיף את האתר למסך הבית ולהיכנס משם.' : 'הדפדפן הזה לא תומך בהתראות.';
  if (x.message === 'blocked') return `החיבור לשרת ההתראות של גוגל חסום (${x.hosts.join(', ')}). בדרך כלל זה חוסם פרסומות, סינון אינטרנט (כמו נטפרי או רימון) או VPN. אפשר לכבות את החוסם לאתר הזה, לבקש מהסינון לפתוח את הכתובות, או לנסות ברשת אחרת.`;
  return 'לא הצלחנו להפעיל התראות: ' + (x.code || x.message);
}
const notifState = x => x.message === 'denied' ? 'denied' : x.message === 'blocked' ? 'blocked' : x.message === 'unsupported' ? 'unsupported' : 'error';

async function enablePush() {
  const perm = askPermission();   // before any await, so the browser shows the prompt
  try {
    const token = await pushToken(perm);
    const { db, F } = await firebase();
    await F.updateDoc(F.doc(db, 'users', state.acct), { tokens: F.arrayUnion(token), [`devices.${state.uid}.token`]: token, notif: 'granted', 'prefs.enabled': true });
    state.problem = null; renderCta();
    toast('ההתראות פעילות ✓');
  } catch (x) {
    console.warn(x, x.cause);
    if (state.acct) firebase().then(({ db, F }) => F.updateDoc(F.doc(db, 'users', state.acct), { notif: notifState(x) })).catch(() => {});
    showProblem('ההתראות לא הופעלו', pushError(x));
  }
}

function showProblem(title, text) {
  state.problem = { title, text };
  renderCta();
  scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------- settings ----------
function openSettings() {
  const u = state.user?.units ? state.user : null;
  const body = $('#setBody');
  if (!u) {
    const vp = state.viewProfile || {};
    body.innerHTML = `<p class="hint">עוד לא נרשמת. אפשר לבחור איך להציג את המערכת, או להירשם כדי לקבל התראות.</p>
      <div class="field"><label>קבוצה</label><div class="seg" id="vpG"><button data-v="1">קבוצה 1 (א–ל)</button><button data-v="2">קבוצה 2 (מ–ת)</button></div></div>
      <div class="field"><label>אנגלית</label><div class="seg" id="vpU"><button data-v="4">4 יח״ל</button><button data-v="5">5 יח״ל</button></div></div>
      <div class="field"><label>מתמטיקה</label><div class="seg" id="vpM"><button data-v="4">4 יח״ל</button><button data-v="5">5 יח״ל</button></div></div>
      <div class="actions"><button class="btn" id="vpClear">הצג הכול</button><button class="btn primary" id="vpReg">הרשמה להתראות</button></div>`;
    const mark = () => { body.querySelectorAll('#vpG button').forEach(b => b.classList.toggle('on', +b.dataset.v === state.viewProfile?.group)); body.querySelectorAll('#vpU button').forEach(b => b.classList.toggle('on', +b.dataset.v === state.viewProfile?.units)); body.querySelectorAll('#vpM button').forEach(b => b.classList.toggle('on', +b.dataset.v === state.viewProfile?.math)); };
    const setVp = (k, v) => { state.viewProfile = { ...(state.viewProfile || {}), [k]: v }; store.set('viewProfile', state.viewProfile); mark(); render(); };
    body.querySelector('#vpG').onclick = e => { const b = e.target.closest('button'); if (b) setVp('group', +b.dataset.v); };
    body.querySelector('#vpU').onclick = e => { const b = e.target.closest('button'); if (b) setVp('units', +b.dataset.v); };
    body.querySelector('#vpM').onclick = e => { const b = e.target.closest('button'); if (b) setVp('math', +b.dataset.v); };
    body.querySelector('#vpClear').onclick = () => { state.viewProfile = null; store.set('viewProfile', null); mark(); render(); };
    body.querySelector('#vpReg').onclick = () => { closeSheet(body); state.user ? openRegister() : acc.openRegister({ done: () => setTimeout(afterLogin, 1500) }); };
    mark(); openSheet('#setSheet'); return;
  }
  const p = normPrefs(u.prefs);
  const learnFirst = ['lesson', 'seder', 'prayer', 'meal', 'break', 'activity', 'routine'];
  body.innerHTML = `
    <div class="row" style="margin:14px 0"><div class="grow"><b>התראות</b><div class="hint">הפעלה או השתקה של כל ההתראות</div></div>
      <label class="switch"><input type="checkbox" id="pEnabled" ${p.enabled ? 'checked' : ''}><span></span></label></div>
    <div class="field"><label>מתי להתריע</label>
      <select class="input" id="pLead">${[0, 1, 2, 3, 5, 10].map(n => `<option value="${n}" ${n === p.lead ? 'selected' : ''}>${n ? `${n} דקות לפני` : 'בדיוק בזמן ההתחלה'}</option>`).join('')}</select></div>
    <div class="field"><label>באילו ימים</label><div class="daypick">${WEEKDAY_LETTERS.slice(0, 6).map((l, i) => `<label><input type="checkbox" data-day="${i}" ${p.days[i] ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <div class="field"><label>על אילו מעברים להתריע</label>
      <div class="hint">שורה = מה נגמר, עמודה = מה מתחיל. למשל: הפסקה ← שיעור.</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin:6px 0">
        <button class="btn small" data-preset="learn">רק כניסה לשיעורים</button>
        <button class="btn small" data-preset="all">כל מעבר</button>
        <button class="btn small" data-preset="none">ניקוי</button>
      </div>
      <div class="scrollx"><table class="matrix"><thead><tr><th></th>${learnFirst.map(k => `<th><div class="colhead">${KINDS[k].label}</div></th>`).join('')}</tr></thead>
      <tbody>${learnFirst.map(f => `<tr><th class="from">${KINDS[f].label} ←</th>${learnFirst.map(t => `<td><input type="checkbox" data-rule="${f}>${t}" ${p.rules.includes(`${f}>${t}`) ? 'checked' : ''} aria-label="${KINDS[f].label} אל ${KINDS[t].label}"></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </div>
    <div class="actions"><button class="btn" id="pTest">התראת ניסיון</button><button class="btn primary" id="pSave">שמירה</button></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:20px 0">
    <div class="row"><div class="grow"><b>${esc(u.firstName)} ${esc(u.lastName)}</b><div class="hint">${u.phone ? `<span dir="ltr">${showPhone(u.phone)}</span> · ` : ''}קבוצה ${profileOf(u, state.schedule).group} · ${u.units} יח״ל אנגלית · ${u.math ? `${u.math} יח״ל מתמטיקה` : 'מתמטיקה: לא נבחר'}</div></div>
      <button class="btn small" id="pEdit">עריכת פרטים</button></div>
    <div class="actions"><button class="btn" id="pAccount">החשבון שלי והמכשירים</button><button class="btn danger" id="pLeave">הפסקת התראות במכשיר הזה</button></div>`;
  body.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
    const learn = ['lesson', 'seder'];
    body.querySelectorAll('[data-rule]').forEach(c => {
      const [f, t] = c.dataset.rule.split('>');
      c.checked = b.dataset.preset === 'all' ? f !== t || learn.includes(t) : b.dataset.preset === 'learn' ? DEFAULT_PREFS.rules.includes(c.dataset.rule) : false;
    });
  });
  body.querySelector('#pSave').onclick = async () => {
    const prefs = {
      enabled: body.querySelector('#pEnabled').checked,
      lead: +body.querySelector('#pLead').value,
      days: [...body.querySelectorAll('[data-day]')].map(c => c.checked),
      rules: [...body.querySelectorAll('[data-rule]:checked')].map(c => c.dataset.rule),
    };
    try {
      const { db, F } = await firebase();
      await F.updateDoc(F.doc(db, 'users', state.acct), { prefs });
      toast('ההגדרות נשמרו ✓'); closeSheet(body);
    } catch (x) { toast('שגיאה בשמירה: ' + (x.code || x.message)); }
  };
  body.querySelector('#pTest').onclick = async () => {
    try {
      if (Notification.permission !== 'granted') await enablePush();
      const reg = await navigator.serviceWorker.getRegistration(new URL('./', location.href).pathname);
      const opts = { body: 'כך תיראה התראה לפני שיעור', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'he', dir: 'rtl', data: { url: location.href } };
      if (reg) await reg.showNotification('בעוד 2 דק׳: אנגלית', opts); else new Notification('בעוד 2 דק׳: אנגלית', opts);
    } catch (x) { toast('לא ניתן להציג התראה במכשיר הזה'); }
  };
  body.querySelector('#pEdit').onclick = () => { closeSheet(body); openRegister(); };
  body.querySelector('#pAccount').onclick = () => { closeSheet(body); acc.openAccount(); };
  body.querySelector('#pLeave').onclick = async () => {
    if (!confirm('להפסיק התראות במכשיר הזה? (החשבון נשאר. למחיקת החשבון: "החשבון שלי")')) return;
    try {
      const { db, F } = await firebase(), dev = state.user.devices?.[state.uid] || {};
      await F.updateDoc(F.doc(db, 'users', state.acct), { [`devices.${state.uid}.token`]: null, ...(dev.token ? { tokens: F.arrayRemove(dev.token) } : {}) });
      closeSheet(body); toast('ההתראות במכשיר הזה הופסקו');
    } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
  };
  openSheet('#setSheet');
}
$('#openSettings').onclick = openSettings;
$('#banners').onclick = e => { if (e.target.matches('[data-dismiss]')) { state.problem = null; renderCta(); } };

// ---------- messages ----------
// New messages show at the top; ones already read fold into "הודעות שנקראו".
let msgSeenAtOpen = null;   // what counted as read when the sheet was opened (so new ones stay visible while it's open)
function renderMsgs() {
  const seen = store.get('seenMsgs', 0);
  const at = m => m.createdAt?.toMillis?.() || 0;
  $('#openMsgs').dataset.n = state.messages.filter(m => at(m) > seen).length;
  const cut = msgSeenAtOpen ?? seen;
  const fmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jerusalem' });
  const card = m => `<div class="msg"><b>${esc(m.title)}</b>${m.body ? `<div>${esc(m.body)}</div>` : ''}<time>${m.createdAt ? fmt.format(m.createdAt.toDate()) : ''}${m.audience === 'some' ? ' · אישית' : ''}</time></div>`;
  const fresh = state.messages.filter(m => at(m) > cut), old = state.messages.filter(m => at(m) <= cut);
  $('#msgList').innerHTML = !state.messages.length
    ? `<div class="empty"><div class="big">📭</div><p>${state.user ? 'אין הודעות' : 'אחרי ההרשמה יופיעו כאן הודעות מהמנהל'}</p></div>`
    : (fresh.length ? fresh.map(card).join('') : `<div class="empty"><div class="big">✅</div><p>אין הודעות חדשות</p></div>`)
      + (old.length ? `<details class="read-msgs"><summary>הודעות שנקראו (${old.length})</summary>${old.map(card).join('')}</details>` : '');
}
$('#openMsgs').onclick = () => {
  msgSeenAtOpen = store.get('seenMsgs', 0);
  renderMsgs(); openSheet('#msgSheet');
  const last = Math.max(0, ...state.messages.map(m => m.createdAt?.toMillis?.() || 0));
  store.set('seenMsgs', Math.max(store.get('seenMsgs', 0), last));
  $('#openMsgs').dataset.n = 0;
};
// once the sheet closes, what was shown counts as read
new MutationObserver(() => { if (!$('#msgSheet').classList.contains('open') && msgSeenAtOpen != null) { msgSeenAtOpen = null; renderMsgs(); } })
  .observe($('#msgSheet'), { attributes: true, attributeFilter: ['class'] });

// ---------- data ----------
async function loadDefault() {
  const r = await fetch('schedule-default.json', { cache: 'no-cache' });
  return r.json();
}

async function connect() {
  const { auth, db, A, F } = await firebase();
  F.onSnapshot(F.doc(db, 'config', 'schedule'), snap => {
    if (snap.exists()) { state.schedule = newestSchedule(snap.data(), state.def); store.set('schedule', state.schedule); render(); renderCta(); }
  }, e => console.warn('schedule', e));
  // the account module tells who is signed in on this device; luz adds the messages and the push token
  let msgUnsubs = [], msgAcct = null, touched = null;
  acc.on(st => {
    state.uid = st.uid; state.acct = st.acct; state.loading = st.loading;
    state.user = st.user && st.allowed ? st.user : null;
    state.locked = !st.loading && !st.allowed;
    renderCta(); render();
    const want = state.user && !state.user.blocked ? st.acct : null;
    if (want !== msgAcct) {
      msgUnsubs.forEach(f => f()); msgUnsubs = []; msgAcct = want; state.messages = []; renderMsgs();
      if (want) {
        const msgs = { all: [], me: [] };
        const merge = () => { state.messages = [...msgs.all, ...msgs.me].sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)).slice(0, 50); renderMsgs(); };
        msgUnsubs.push(F.onSnapshot(F.query(F.collection(db, 'messages'), F.where('audience', '==', 'all')), s => { msgs.all = s.docs.map(d => d.data()); merge(); }, () => {}));
        msgUnsubs.push(F.onSnapshot(F.query(F.collection(db, 'messages'), F.where('uids', 'array-contains', want)), s => { msgs.me = s.docs.map(d => d.data()); merge(); }, () => {}));
      }
    }
    // keep this device's push token fresh (once per visit)
    if (state.user?.units && touched !== st.acct && 'Notification' in window && Notification.permission === 'granted') {
      touched = st.acct;
      pushToken().then(t => {
        const u = state.user, upd = {};
        if (!(u.tokens || []).includes(t)) upd.tokens = F.arrayUnion(t);
        if (u.devices?.[st.uid]?.token !== t) upd[`devices.${st.uid}.token`] = t;
        if (u.notif !== 'granted') upd.notif = 'granted';
        if (Object.keys(upd).length) F.updateDoc(F.doc(db, 'users', st.acct), upd).catch(() => {});
      }).catch(() => {});
    }
  });
  onForegroundPush(p => toast(`${p.notification?.title || ''} ${p.notification?.body ? '· ' + p.notification.body : ''}`)).catch(() => {});
}

(async function init() {
  legend();
  const h = location.hash.slice(1);
  state.date = /^\d{4}-\d{2}-\d{2}$/.test(h) ? h : israelNow().date;
  state.def = await loadDefault().catch(() => null);
  state.schedule = newestSchedule(configured ? store.get('schedule', null) : null, state.def) || store.get('schedule', null);
  render(); renderCta(); renderMsgs();
  // keep the notification service worker up to date on phones that already allowed notifications
  if (configured && 'serviceWorker' in navigator && 'Notification' in window && Notification.permission === 'granted') registerWorker().catch(() => {});
  if (configured) connect().catch(e => { console.error(e); state.loading = false; renderCta(); toast('אין חיבור לשרת. מוצגת המערכת השמורה'); });
  // never leave the card spinning if the server doesn't answer
  setTimeout(() => { if (state.loading) { state.loading = false; renderCta(); } }, 10000);
  // keep the now-line moving; jump to the new day at midnight if the user is on "today"
  let lastToday = israelNow().date;
  setInterval(() => {
    const t = israelNow().date;
    if (t !== lastToday && state.date === lastToday) state.date = t;
    lastToday = t;
    render();
  }, 30000);
  addEventListener('hashchange', () => { const h = location.hash.slice(1); if (/^\d{4}-\d{2}-\d{2}$/.test(h) && h !== state.date) setDate(h, false); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
