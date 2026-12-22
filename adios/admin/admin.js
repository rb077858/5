// Adios admin: approve, block and remove users of the Adios app, and make sign-up codes.
// Only the admin's Google account gets in, and firestore.rules (ad_users, ad_codes) checks that on the server too.
import { firebase, configured } from '../../account/fb.js';
import { ADMIN_EMAIL } from '../../luz/core.js?v=13';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 2500); }
const when = ts => ts?.toDate ? ts.toDate().toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }) : '';
const STATUS = { approved: 'מאושר', pending: 'ממתין', blocked: 'חסום', invited: 'אושר מראש' };

const S = { fb: null, users: [], invites: [], codes: [] };

async function start() {
  if (!(await configured())) { $('#loginMsg').textContent = 'Firebase לא מוגדר.'; return; }
  S.fb = await firebase('adios-admin');
  const { auth, A } = S.fb;
  A.getRedirectResult(auth).catch(showErr);
  A.onAuthStateChanged(auth, user => {
    if (!user || user.isAnonymous) { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#logout').classList.add('hidden'); return; }
    if (user.email !== ADMIN_EMAIL) { $('#loginMsg').textContent = `החשבון ${user.email} אינו מנהל.`; A.signOut(auth); return; }
    enter(user);
  });
  $('#google').onclick = async () => {
    const p = new A.GoogleAuthProvider(); p.setCustomParameters({ login_hint: ADMIN_EMAIL, prompt: 'select_account' });
    try { await A.signInWithPopup(auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') A.signInWithRedirect(auth, p);
      else showErr(e);
    }
  };
  $('#logout').onclick = () => A.signOut(auth).then(() => location.reload());
}
function showErr(e) { if (e) $('#loginMsg').textContent = 'הכניסה נכשלה: ' + (e.code || e.message); }

function enter(user) {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); $('#logout').classList.remove('hidden');
  $('#who').textContent = user.email;
  const { db, F } = S.fb;
  F.onSnapshot(F.collection(db, 'ad_users'), s => { S.users = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => toast('שגיאה בקריאת משתמשים: ' + e.code));
  F.onSnapshot(F.collection(db, 'ad_invites'), s => { S.invites = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, () => {});
  F.onSnapshot(F.collection(db, 'ad_codes'), s => { S.codes = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, e => toast('שגיאה בקריאת קודים: ' + e.code));
}

// ---------- tabs ----------
document.querySelector('.tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]'); if (!b) return;
  document.querySelectorAll('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('[data-pane]').forEach(p => p.classList.toggle('hidden', p.dataset.pane !== b.dataset.tab));
});
$('#search').oninput = render; $('#filter').onchange = render;

function render() {
  const n = st => S.users.filter(u => u.status === st).length;
  $('#sApproved').textContent = n('approved'); $('#sPending').textContent = n('pending'); $('#sBlocked').textContent = n('blocked');
  $('#sCodes').textContent = S.codes.filter(c => c.active).length;
  renderUsers(); renderCodes();
}

function renderUsers() {
  const q = $('#search').value.trim().toLowerCase();
  const f = $('#filter').value;
  const order = { pending: 0, approved: 1, blocked: 2 };
  const list = S.users
    .filter(u => f === 'all' || u.status === f)
    .filter(u => !q || (u.email || '').toLowerCase().includes(q) || (u.name || '').toLowerCase().includes(q))
    .sort((a, b) => (order[a.status] ?? 3) - (order[b.status] ?? 3) || (b.at?.seconds || 0) - (a.at?.seconds || 0));
  const inv = (f === 'all' ? S.invites : []).filter(i => !q || i.id.includes(q));
  if (!list.length && !inv.length) { $('#users').innerHTML = '<div class="empty">אין כאן אף אחד עדיין</div>'; return; }
  $('#users').innerHTML = list.map(u => `
    <div class="item">
      <div class="main"><b>${esc(u.name || u.email)}</b><small>${esc(u.email)} · ${esc(when(u.at))}${u.code ? ' · קוד ' + esc(u.code) : ''}</small></div>
      <span class="pill ${esc(u.status)}">${STATUS[u.status] || esc(u.status)}</span>
      <div class="acts">
        ${u.status !== 'approved' ? `<button class="btn small" data-set="approved" data-id="${esc(u.id)}">אישור</button>` : ''}
        ${u.status !== 'blocked' ? `<button class="btn small danger" data-set="blocked" data-id="${esc(u.id)}">חסימה</button>` : ''}
        <button class="btn small ghost" data-del="${esc(u.id)}">מחיקה</button>
      </div>
    </div>`).join('') + inv.map(i => `
    <div class="item">
      <div class="main"><b>${esc(i.id)}</b><small>עוד לא נכנס לאפליקציה · ייכנס מאושר</small></div>
      <span class="pill approved">${STATUS.invited}</span>
      <div class="acts"><button class="btn small ghost" data-uninvite="${esc(i.id)}">ביטול</button></div>
    </div>`).join('');
}

$('#users').addEventListener('click', async e => {
  const { db, F } = S.fb;
  const set = e.target.closest('[data-set]'), del = e.target.closest('[data-del]'), un = e.target.closest('[data-uninvite]');
  try {
    if (set) { await F.updateDoc(F.doc(db, 'ad_users', set.dataset.id), { status: set.dataset.set }); toast(set.dataset.set === 'approved' ? 'אושר ✅' : 'נחסם 🚫'); }
    if (del && confirm('למחוק את המשתמש? הוא יוכל לבקש גישה מחדש.')) { await F.deleteDoc(F.doc(db, 'ad_users', del.dataset.del)); toast('נמחק'); }
    if (un) { await F.deleteDoc(F.doc(db, 'ad_invites', un.dataset.uninvite)); toast('בוטל'); }
  } catch (err) { toast('לא נשמר: ' + (err.code || err.message)); }
});

$('#addBtn').onclick = async () => {
  const email = $('#addEmail').value.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { toast('זה לא נראה כמו מייל'); return; }
  const { db, F } = S.fb;
  try { await F.setDoc(F.doc(db, 'ad_invites', email), { at: F.serverTimestamp() }); $('#addEmail').value = ''; toast('יאושר כשייכנס ✅'); }
  catch (err) { toast('לא נשמר: ' + (err.code || err.message)); }
};

// ---------- codes ----------
function randomCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const a = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(a, x => abc[x % abc.length]).join('');
}
function renderCodes() {
  if (!S.codes.length) { $('#codes').innerHTML = '<div class="empty">אין קודים עדיין</div>'; return; }
  const users = c => S.users.filter(u => u.code === c).length;
  $('#codes').innerHTML = S.codes.sort((a, b) => (b.at?.seconds || 0) - (a.at?.seconds || 0)).map(c => `
    <div class="item">
      <div class="main"><span class="code-id" dir="ltr">${esc(c.id)}</span>
        <small>${c.label ? esc(c.label) + ' · ' : ''}נוצל ${c.uses || 0}${c.max ? ' מתוך ' + c.max : ''} · ${users(c.id)} משתמשים</small></div>
      <span class="pill ${c.active ? 'approved' : 'off'}">${c.active ? 'פעיל' : 'כבוי'}</span>
      <div class="acts">
        <button class="btn small ghost" data-copy="${esc(c.id)}">העתקה</button>
        <button class="btn small ${c.active ? 'danger' : ''}" data-toggle="${esc(c.id)}">${c.active ? 'כיבוי' : 'הפעלה'}</button>
        <button class="btn small ghost" data-cdel="${esc(c.id)}">מחיקה</button>
      </div>
    </div>`).join('');
}
$('#cAdd').onclick = async () => {
  const id = ($('#cId').value.trim() || randomCode()).toUpperCase();
  if (!/^[A-Z0-9_-]{4,32}$/.test(id)) { toast('קוד: 4 עד 32 אותיות באנגלית או ספרות'); return; }
  if (S.codes.some(c => c.id === id)) { toast('הקוד כבר קיים'); return; }
  const max = Math.max(0, parseInt($('#cMax').value || '0', 10) || 0);
  const { db, F } = S.fb;
  try {
    await F.setDoc(F.doc(db, 'ad_codes', id), { label: $('#cLabel').value.trim().slice(0, 60), max, uses: 0, active: true, at: F.serverTimestamp() });
    $('#cId').value = ''; $('#cLabel').value = ''; $('#cMax').value = '';
    toast('הקוד ' + id + ' נוצר 🎉');
  } catch (err) { toast('לא נשמר: ' + (err.code || err.message)); }
};
$('#codes').addEventListener('click', async e => {
  const { db, F } = S.fb;
  const cp = e.target.closest('[data-copy]'), tg = e.target.closest('[data-toggle]'), dl = e.target.closest('[data-cdel]');
  try {
    if (cp) { await navigator.clipboard.writeText(cp.dataset.copy); toast('הועתק'); }
    if (tg) { const c = S.codes.find(x => x.id === tg.dataset.toggle); await F.updateDoc(F.doc(db, 'ad_codes', c.id), { active: !c.active }); }
    if (dl && confirm('למחוק את הקוד? מי שכבר נכנס איתו נשאר מאושר.')) await F.deleteDoc(F.doc(db, 'ad_codes', dl.dataset.cdel));
  } catch (err) { toast('לא נשמר: ' + (err.code || err.message)); }
});

start();
