// Shared accounts for every page of the site.
// A student signs up once (name + phone, no password) and is logged in everywhere on this device;
// another device joins the same account by typing the phone number.
// Each site has an access level the admin sets (config/site → pages.<site>.access):
//   guest = everyone · registered = any user · verified = only users the admin verified.
// Verification is one status per user (users/{acct}.verified); a user asks for it (verifyRequest) and the admin decides.
//
// Usage in a page:
//   import { account } from '../account/account.js?v=8';
//   const acc = account('quotes');            // the site id
//   acc.mountChip(document.querySelector('#accountSlot'));
//   acc.on(s => { if (s.allowed) show(); });  // s: { loading, user, acct, uid, access, allowed, pending, blocked }
//   acc.gate(document.querySelector('main')); // optional: covers the page with a login / waiting screen when not allowed
import { firebase, configured } from './fb.js?v=1';
import { normPhone, showPhone, nameKey, deviceName } from './util.js?v=1';

export { firebase, normPhone, showPhone, nameKey, deviceName };

const SITE_NAMES = { luz: 'מערכת השעות', quotes: 'ציטוטי השכבה', milim: 'מחזור המלכים במילים', teachers: 'אנשי הצוות', toranut: 'תורני ארוחת ערב', home: 'דף הבית' };
// sites whose access is fixed in code and in firestore.rules, whatever config/site says (private data: staff phone numbers)
export const FIXED_ACCESS = { teachers: 'verified' };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ?code=XXXX in the link: taken out of the address bar at once (nothing on the page mentions it),
// then traded on the server for a pass on this device (passes/{uid}). The browser keeps only its sign-in, not the code.
let pendingCode = null;
try {
  const u = new URL(location.href), c = u.searchParams.get('code');
  if (c != null) {
    u.searchParams.delete('code');
    history.replaceState(history.state, '', u.pathname + (u.searchParams.size ? '?' + u.searchParams : '') + u.hash);
    if (/^[A-Za-z0-9_-]{4,32}$/.test(c.trim())) pendingCode = c.trim();
  }
} catch {}

let single = null;
export function account(site) {
  if (single) return single;
  const subs = new Set();
  const st = { site, loading: true, uid: null, acct: null, user: null, site_cfg: null, access: 'guest', allowed: true, pending: false, blocked: false, requested: false };
  const api = {
    state: st,
    siteName: SITE_NAMES[site] || site,
    on(fn) { subs.add(fn); fn(st); return () => subs.delete(fn); },
    openLogin, openRegister, openAccount,
    mountChip, gate,
    fb: () => firebase(),
    passCovers: s => !!st.pass && (st.pass.sites.includes('*') || st.pass.sites.includes(s)),
    requestAccess,
    addDeviceFields,   // pages may add their own per-device data (luz: push token)
  };
  single = api;

  // ---------- styles + sheet ----------
  const link = document.createElement('link');
  link.rel = 'stylesheet'; link.href = new URL('account.css?v=3', import.meta.url).href;
  document.head.append(link);
  const bg = document.createElement('div');
  bg.className = 'acc-bg'; bg.innerHTML = '<div class="acc-sheet" role="dialog" aria-modal="true"><div class="acc-top"><span class="acc-grab"></span><button class="acc-x" aria-label="סגירה">✕</button></div><div class="acc-body"></div></div>';
  document.body.append(bg);
  const body = bg.querySelector('.acc-body');
  const close = () => bg.classList.remove('open');
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('.acc-x')) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  // swipe the sheet down by its top bar to close it
  { const sheet = bg.querySelector('.acc-sheet'), top = bg.querySelector('.acc-top'); let y0 = null, dy = 0;
    top.addEventListener('pointerdown', e => { if (e.target.closest('.acc-x')) return; y0 = e.clientY; dy = 0; top.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; });
    top.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); sheet.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 == null) return; y0 = null; sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 80) close(); };
    top.addEventListener('pointerup', end); top.addEventListener('pointercancel', end); }
  const show = html => { body.innerHTML = html; bg.classList.add('open'); };
  const toast = t => { let el = document.querySelector('.acc-toast'); if (!el) { el = document.createElement('div'); el.className = 'acc-toast'; document.body.append(el); } el.textContent = t; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); };
  api.toast = toast;

  let authLoading = true, passLoading = !!pendingCode;
  function emit() {
    // not decided until both the sign-in and the site settings (who may enter) have arrived
    st.loading = authLoading || passLoading || !st.site_cfg;
    const u = st.user;
    st.blocked = !!u?.blocked;
    st.access = FIXED_ACCESS[site] || st.site_cfg?.pages?.[site]?.access || 'guest';
    st.verified = !!u?.verified;
    const pass = !st.blocked && api.passCovers(site);
    st.allowed = st.access === 'guest' || pass || (!!u && !st.blocked && (st.access === 'registered' || st.verified));
    st.pending = !!u && !st.blocked && st.access === 'verified' && !st.verified && !pass;
    st.requested = !!u?.verifyRequest;
    subs.forEach(f => { try { f(st); } catch (e) { console.error(e); } });
    renderChips();
  }

  // ---------- connection ----------
  (async () => {
    if (!(await configured())) { authLoading = false; st.site_cfg = {}; emit(); return; }
    const { auth, db, A, F } = await firebase();
    F.onSnapshot(F.doc(db, 'config', 'site'), s => { st.site_cfg = s.exists() ? s.data() : {}; emit(); }, () => { st.site_cfg ||= {}; emit(); });
    let unsubs = [], inner = [];
    const stopInner = () => { inner.forEach(f => f()); inner = []; };
    const signedOut = () => { stopInner(); st.acct = null; st.user = null; authLoading = false; emit(); };
    let firstAuth = true;
    A.onAuthStateChanged(auth, async user => {
      unsubs.forEach(f => f()); unsubs = [];
      // a Google sign-in left over from an old admin page is not a student
      if (user && !user.isAnonymous) { A.signOut(auth); return; }
      // a link with a code needs a device identity, so a visitor who never signed in gets one now
      if (!user && firstAuth && pendingCode) { firstAuth = false; A.signInAnonymously(auth).catch(() => { passLoading = false; emit(); }); return; }
      firstAuth = false;
      st.uid = user?.uid || null;
      if (!user) { st.pass = null; passLoading = false; signedOut(); return; }
      unsubs.push(watchPass(user.uid));
      if (pendingCode) { const c = pendingCode; pendingCode = null; redeem(user.uid, c).finally(() => { passLoading = false; emit(); }); }
      unsubs.push(stopInner);
      unsubs.push(F.onSnapshot(F.doc(db, 'devices', user.uid), { includeMetadataChanges: true }, dev => {
        if (dev.metadata.hasPendingWrites) return;   // the server must have it before the account can be read
        const acct = dev.exists() ? dev.data().account : null;
        if (acct === st.acct && inner.length) return;
        stopInner();
        st.acct = acct;
        if (!acct) { signedOut(); return; }
        listen(acct);
      }, () => signedOut()));
      function listen(acct) {
        let touched = false;
        inner.push(F.onSnapshot(F.doc(db, 'users', acct), snap => {
          st.user = snap.exists() ? { id: acct, ...snap.data() } : null;
          authLoading = false;
          emit();
          if (st.user && !touched && !st.user.blocked) {
            touched = true;
            const upd = { lastSeen: F.serverTimestamp(), ...extraFields(st.user) };
            if (!st.user.devices?.[user.uid]) upd[`devices.${user.uid}`] = { name: deviceName(), token: null, at: F.serverTimestamp() };
            F.updateDoc(snap.ref, upd).catch(() => {});
          }
          selfVerify();
          if (snap.exists() && bg.classList.contains('open') && body.querySelector('[data-view=account]')) renderAccount();
        }, () => {
          st.user = null; authLoading = false; emit();
          setTimeout(() => { if (st.acct === acct && !st.user) { stopInner(); listen(acct); } }, 2000);
        }));
      }
    });
    // ---- pass (code from a link) ----
    function watchPass(uid) {
      let stopCode = () => {};
      const stop = F.onSnapshot(F.doc(db, 'passes', uid), p => {
        stopCode();
        if (!p.exists()) { st.pass = null; emit(); return; }
        const pd = p.data();
        stopCode = F.onSnapshot(F.doc(db, 'codes', pd.code), c => {
          const d = c.data(), at = pd.at?.toMillis?.() || 0, reset = d?.resetAt?.toMillis?.() || 0;
          st.pass = d && d.active && at > reset ? { sites: d.sites || [], verify: !!d.verify } : null;
          emit(); selfVerify();
        }, () => { st.pass = null; emit(); });
      }, () => { st.pass = null; emit(); });
      return () => { stop(); stopCode(); };
    }
    async function redeem(uid, code) {
      try {
        const cur = await F.getDoc(F.doc(db, 'passes', uid));
        if (cur.exists() && cur.data().code === code) {
          // the same code again: keep the pass if it still works
          const c = await F.getDoc(F.doc(db, 'codes', code)).catch(() => null);
          const d = c?.data(); if (d?.active && (cur.data().at?.toMillis?.() || 0) > (d.resetAt?.toMillis?.() || 0)) return;
        }
        const tries = await F.getDoc(F.doc(db, 'tries', uid));
        await F.setDoc(F.doc(db, 'tries', uid), { n: (tries.data()?.n || 0) + 1, code });
        const b = F.writeBatch(db);
        b.set(F.doc(db, 'passes', uid), { code, at: F.serverTimestamp() });
        b.update(F.doc(db, 'codes', code), { uses: F.increment(1) });
        await b.commit();
      } catch {}   // a wrong or used-up code does nothing, and says nothing
    }
    // verified by the server when: the phone is on the admin's pre-verified list, or this device's code verifies
    let verifyTried = '';
    function selfVerify() {
      const u = st.user; if (!u || u.verified || u.blocked || !u.phone) return;
      const why = st.pass?.verify ? 'pass' : 'phone';
      if (verifyTried.includes(why)) return;
      verifyTried += why;
      F.updateDoc(F.doc(db, 'users', st.acct), { verified: true, verifyRequest: F.deleteField() }).then(() => toast('החשבון אומת ✓'), () => {});
    }

    // never spin forever
    setTimeout(() => { if (st.loading) { authLoading = passLoading = false; st.site_cfg ||= {}; emit(); } }, 10000);
  })().catch(e => { console.error(e); authLoading = passLoading = false; st.site_cfg ||= {}; emit(); });

  // ---------- Google protection ----------
  // Google signs in on a separate Firebase app (so the device stays the same anonymous user), writes a short-lived
  // proof for this device (gproof/{uid}), and signs out again.
  const googleApp = () => firebase('google');
  async function googleProof() {
    const { auth } = await firebase();
    const g = await googleApp();
    const prov = new g.A.GoogleAuthProvider(); prov.setCustomParameters({ prompt: 'select_account' });
    const cred = await g.A.signInWithPopup(g.auth, prov);
    try {
      await g.F.setDoc(g.F.doc(g.db, 'gproof', auth.currentUser.uid), { g: cred.user.uid, email: cred.user.email, at: g.F.serverTimestamp() });
      return { uid: cred.user.uid, email: cred.user.email };
    } finally { g.A.signOut(g.auth).catch(() => {}); }
  }
  const googleErr = x => x?.code === 'auth/popup-closed-by-user' || x?.code === 'auth/cancelled-popup-request' ? 'הכניסה עם Google בוטלה'
    : x?.code === 'auth/popup-blocked' ? 'הדפדפן חסם את חלון Google. אפשרו חלונות קופצים ונסו שוב.' : 'שגיאה: ' + (x?.code || x?.message);

  // fields a page wants written on every visit (e.g. nothing by default)
  const extras = [];
  function addDeviceFields(fn) { extras.push(fn); }
  const extraFields = u => Object.assign({}, ...extras.map(f => f(u) || {}));

  // ---------- views ----------
  function openRegister(opts = {}) {
    show(`<div data-view="register">
      <h2>הרשמה</h2>
      <p class="acc-hint">חשבון אחד לכל האתרים של המחזור. בלי סיסמה: נכנסים עם מספר הטלפון.</p>
      <p class="acc-hint">כבר נרשמת? <button type="button" class="acc-link" data-go="login">כניסה עם מספר טלפון</button></p>
      <form class="acc-form" novalidate>
        <div class="acc-row">
          <label class="acc-field"><span>שם פרטי</span><input name="fn" autocomplete="given-name" maxlength="40" required></label>
          <label class="acc-field"><span>שם משפחה</span><input name="ln" autocomplete="family-name" maxlength="40" required></label>
        </div>
        <label class="acc-field"><span>מספר טלפון</span><input name="ph" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="050-1234567" maxlength="20" required>
          <small>איתו נכנסים לחשבון מעוד מכשיר</small></label>
        <p class="acc-err"></p>
        <button class="acc-btn primary" type="submit">הרשמה</button>
      </form></div>`);
    const f = body.querySelector('form'), err = body.querySelector('.acc-err');
    body.querySelector('[data-go=login]').onclick = () => openLogin(null, opts);
    setTimeout(() => f.fn.focus(), 250);
    f.onsubmit = async e => {
      e.preventDefault();
      const firstName = f.fn.value.trim().replace(/\s+/g, ' '), lastName = f.ln.value.trim().replace(/\s+/g, ' ');
      const phone = normPhone(f.ph.value);
      if (!firstName || !lastName) { err.textContent = 'צריך למלא שם פרטי ושם משפחה'; return; }
      if (!/[א-ת]/.test(firstName + lastName)) { err.textContent = 'כתבו את השם בעברית'; return; }
      if (!phone) { err.textContent = 'מספר טלפון נייד ישראלי, למשל 050-1234567'; return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
      try {
        const { auth, db, A, F } = await firebase();
        if (!auth.currentUser) await A.signInAnonymously(auth);
        const uid = auth.currentUser.uid, key = nameKey(firstName, lastName);
        const owner = async (col, id) => { const d = await F.getDoc(F.doc(db, col, id)); return d.exists() ? d.data().account : null; };
        // an entry whose student was deleted can be cleared (the server allows it only then)
        const free = (col, id) => F.deleteDoc(F.doc(db, col, id)).then(() => true, () => false);
        let [po, no] = await Promise.all([owner('phones', phone), owner('names', key)]);
        if (po && await free('phones', phone)) po = null;
        if (no && await free('names', key)) no = null;
        if (po) { err.innerHTML = 'המספר הזה כבר רשום. <button type="button" class="acc-link" id="accToLogin">להיכנס לחשבון?</button>'; body.querySelector('#accToLogin').onclick = () => openLogin(phone, opts); return; }
        if (no) { err.innerHTML = `כבר רשום משתמש בשם ${esc(firstName)} ${esc(lastName)}. אם זה אתה, <button type="button" class="acc-link" id="accToLogin">היכנס עם מספר הטלפון</button>.`; body.querySelector('#accToLogin').onclick = () => openLogin(null, opts); return; }
        if (st.acct) await F.deleteDoc(F.doc(db, 'devices', uid)).catch(() => {});
        const acct = F.doc(F.collection(db, 'users')).id, name = deviceName();
        const batch = F.writeBatch(db);
        batch.set(F.doc(db, 'users', acct), { firstName, lastName, phone, nameKey: key, ua: navigator.userAgent.slice(0, 180),
          tokens: [], devices: { [uid]: { name, token: null, at: F.serverTimestamp() } }, ...(st.site_cfg?.pages?.[site]?.access === 'verified' ? { verifyRequest: F.serverTimestamp() } : {}),
          createdAt: F.serverTimestamp(), lastSeen: F.serverTimestamp() });
        batch.set(F.doc(db, 'devices', uid), { account: acct, phone, name, at: F.serverTimestamp() });
        batch.set(F.doc(db, 'phones', phone), { account: acct });
        batch.set(F.doc(db, 'names', key), { account: acct });
        await batch.commit();
        close();
        toast(`נרשמת, ${firstName}! ✓`);
        opts.done?.();
      } catch (x) {
        console.error(x);
        err.textContent = x.code === 'permission-denied' ? 'לא הצלחנו לשמור. ייתכן שהמספר או השם נרשמו הרגע.' : 'משהו השתבש: ' + (x.code || x.message);
      } finally { btn.disabled = false; }
    };
  }

  function openLogin(phone, opts = {}) {
    show(`<div data-view="login">
      <h2>כניסה</h2>
      <p class="acc-hint">מקלידים את מספר הטלפון שנרשמת איתו, והמכשיר הזה נכנס לחשבון שלך בכל האתרים.</p>
      <form class="acc-form" novalidate>
        <label class="acc-field"><span>מספר טלפון</span><input name="ph" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="050-1234567" maxlength="20" required value="${typeof phone === 'string' ? showPhone(phone) : ''}"></label>
        <p class="acc-err"></p>
        <button class="acc-btn primary" type="submit">כניסה</button>
        <p class="acc-hint center">אין לך חשבון? <button type="button" class="acc-link" data-go="register">הרשמה</button></p>
      </form></div>`);
    const f = body.querySelector('form'), err = body.querySelector('.acc-err');
    body.querySelector('[data-go=register]').onclick = () => openRegister(opts);
    setTimeout(() => f.ph.focus(), 250);
    f.onsubmit = async e => {
      e.preventDefault();
      const ph = normPhone(f.ph.value);
      if (!ph) { err.textContent = 'מספר טלפון נייד ישראלי, למשל 050-1234567'; return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true; err.textContent = '';
      // a protected account: Google first, straight from the click (a popup opened later may be blocked)
      if (f.dataset.google) {
        try { await googleProof(); } catch (x) { err.textContent = googleErr(x); btn.disabled = false; return; }
      }
      try {
        const { auth, db, A, F } = await firebase();
        if (!auth.currentUser) await A.signInAnonymously(auth);
        const uid = auth.currentUser.uid;
        const p = await F.getDoc(F.doc(db, 'phones', ph));
        const toReg = msg => { err.innerHTML = `${msg} <button type="button" class="acc-link" id="accToReg">להרשמה</button>`; body.querySelector('#accToReg').onclick = () => openRegister(opts); };
        if (!p.exists()) { toReg('המספר הזה לא רשום.'); return; }
        const acct = p.data().account;
        if (p.data().g && st.acct !== acct && !f.dataset.google) {
          f.dataset.google = '1';
          err.innerHTML = '';
          btn.textContent = 'כניסה עם Google';
          body.querySelector('.acc-hint').textContent = 'החשבון הזה מוגן עם Google: כדי להיכנס ממכשיר חדש צריך גם להיכנס עם חשבון ה-Google שלו.';
          googleApp();   // load it now, so the popup opens right on the next click
          return;
        }
        if (st.acct && st.acct !== acct) await F.deleteDoc(F.doc(db, 'devices', uid)).catch(() => {});
        const name = deviceName();
        if (st.acct !== acct) await F.setDoc(F.doc(db, 'devices', uid), { account: acct, phone: ph, name, at: F.serverTimestamp() });
        // the student behind this number may have been deleted: then free the number and start over
        if (!(await F.getDoc(F.doc(db, 'users', acct))).exists()) {
          await F.deleteDoc(F.doc(db, 'devices', uid)).catch(() => {});
          await F.deleteDoc(p.ref).catch(() => {});
          toReg('החשבון של המספר הזה נמחק.'); return;
        }
        await F.updateDoc(F.doc(db, 'users', acct), { [`devices.${uid}`]: { name, token: null, at: F.serverTimestamp() }, lastSeen: F.serverTimestamp() });
        close(); toast('נכנסת לחשבון ✓');
        opts.done?.();
      } catch (x) {
        console.error(x);
        err.textContent = x.code === 'permission-denied' ? (f.dataset.google ? 'זה לא חשבון ה-Google שמגן על החשבון הזה (או שהחשבון נחסם)' : 'אין הרשאה (ייתכן שהחשבון נחסם)') : 'משהו השתבש: ' + (x.code || x.message);
      } finally { btn.disabled = false; }
    };
  }

  function openAccount() {
    if (!st.user) { openLogin(); return; }
    renderAccount(true);
  }
  function renderAccount(open) {
    const u = st.user; if (!u) return;
    const fmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jerusalem' });
    const devs = Object.entries(u.devices || {}).sort(([a], [b]) => (b === st.uid) - (a === st.uid));
    const html = `<div data-view="account">
      <div class="acc-me"><div class="acc-avatar">${esc((u.firstName || '?')[0])}</div><div><h2>${esc(u.firstName)} ${esc(u.lastName)}</h2><div class="acc-hint" dir="ltr" style="text-align:right">${esc(showPhone(u.phone))}</div></div></div>
      <div class="acc-item" style="margin-top:14px"><span class="grow"><b>${u.verified ? 'משתמש מאומת' : 'משתמש'}</b><small>${u.verified ? 'נכנס לכל האתרים, גם לאלה שפתוחים רק למאומתים' : 'חלק מהאתרים פתוחים רק למשתמשים מאומתים'}</small></span>${u.verified ? '<span class="acc-tag ok">מאומת ✓</span>' : u.verifyRequest ? '<span class="acc-tag wait">ממתין לאימות</span>' : '<button class="acc-btn small" data-req>בקשת אימות</button>'}</div>
      <h3>הגנה עם Google</h3>
      <div class="acc-item"><span class="grow">${u.google ? `<b>🔐 מוגן</b><small>מכשיר חדש ייכנס רק עם המספר <b>וגם</b> עם <span dir="ltr">${esc(u.google.email)}</span></small>` : '<b>לא מוגן</b><small>כרגע מי שיודע את המספר יכול להיכנס לחשבון. עם ההגנה, כניסה ממכשיר חדש תדרוש גם את חשבון ה-Google שלך.</small>'}</span>
        ${u.google ? '<button class="acc-btn small" data-gp="off">ביטול</button>' : '<button class="acc-btn small primary" data-gp="on">הגנה עם Google</button>'}</div>
      <h3>המכשירים שלי</h3>
      <p class="acc-hint">להוספת מכשיר: נכנסים לאתר בו ← "כניסה" ← מקלידים <span dir="ltr">${esc(showPhone(u.phone))}</span>.</p>
      <div class="acc-list">${devs.map(([id, d]) => `<div class="acc-item"><div class="grow"><b>${esc(d.name || 'מכשיר')}</b>${id === st.uid ? ' <span class="acc-hint">· המכשיר הזה</span>' : ''}<small>${d.token ? '🔔 מקבל התראות · ' : ''}${d.at?.toDate ? 'נוסף ' + fmt.format(d.at.toDate()) : ''}</small></div>
        <button class="acc-btn small ${id === st.uid ? '' : 'danger'}" data-dev="${esc(id)}">${id === st.uid ? 'התנתקות' : 'הסרה'}</button></div>`).join('') || '<div class="acc-hint">אין</div>'}</div>
      <h3>פרטים</h3>
      <form class="acc-form" novalidate>
        <div class="acc-row">
          <label class="acc-field"><span>שם פרטי</span><input name="fn" maxlength="40" value="${esc(u.firstName)}"></label>
          <label class="acc-field"><span>שם משפחה</span><input name="ln" maxlength="40" value="${esc(u.lastName)}"></label>
        </div>
        <label class="acc-field"><span>מספר טלפון</span><input name="ph" type="tel" dir="ltr" maxlength="20" value="${esc(showPhone(u.phone))}"></label>
        <p class="acc-err"></p>
        <div class="acc-actions"><button type="button" class="acc-btn danger" data-leave>מחיקת החשבון</button><button class="acc-btn primary" type="submit">שמירה</button></div>
      </form>
      <div class="acc-close-row"><button type="button" class="acc-btn" data-close-acc>סגירה</button></div></div>`;
    if (open) show(html); else body.innerHTML = html;
    const f = body.querySelector('form'), err = body.querySelector('.acc-err');
    body.querySelectorAll('[data-req]').forEach(b => b.onclick = () => requestAccess());
    body.querySelector('[data-close-acc]').onclick = close;
    if (!u.google) googleApp();
    body.querySelectorAll('[data-gp]').forEach(b => b.onclick = async () => {
      const on = b.dataset.gp === 'on';
      if (!on && !confirm('לבטל את ההגנה? אחרי זה מספיק מספר הטלפון כדי להיכנס לחשבון.')) return;
      b.disabled = true;
      try {
        const { db, F } = await firebase();
        if (on) {
          const g = await googleProof();
          const batch = F.writeBatch(db);
          batch.update(F.doc(db, 'users', st.acct), { google: { uid: g.uid, email: g.email } });
          batch.update(F.doc(db, 'phones', st.user.phone), { g: true });
          await batch.commit(); toast('החשבון מוגן עם Google ✓');
        } else {
          const batch = F.writeBatch(db);
          batch.update(F.doc(db, 'users', st.acct), { google: F.deleteField() });
          batch.update(F.doc(db, 'phones', st.user.phone), { g: F.deleteField() });
          await batch.commit(); toast('ההגנה בוטלה');
        }
      } catch (x) { toast(googleErr(x)); } finally { b.disabled = false; }
    });
    body.querySelectorAll('[data-dev]').forEach(b => b.onclick = async () => {
      const self = b.dataset.dev === st.uid;
      if (!confirm(self ? 'להתנתק במכשיר הזה?' : 'להסיר את המכשיר מהחשבון? הוא ייצא מהחשבון ויפסיק לקבל התראות.')) return;
      try {
        const { db, F } = await firebase(), d = st.user.devices?.[b.dataset.dev] || {};
        const batch = F.writeBatch(db);
        batch.update(F.doc(db, 'users', st.acct), { [`devices.${b.dataset.dev}`]: F.deleteField(), ...(d.token ? { tokens: F.arrayRemove(d.token) } : {}) });
        batch.delete(F.doc(db, 'devices', b.dataset.dev));
        await batch.commit();
        toast(self ? 'התנתקת במכשיר הזה' : 'המכשיר הוסר'); if (self) close();
      } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
    });
    f.onsubmit = async e => {
      e.preventDefault();
      const firstName = f.fn.value.trim().replace(/\s+/g, ' '), lastName = f.ln.value.trim().replace(/\s+/g, ' '), phone = normPhone(f.ph.value);
      if (!firstName || !lastName) { err.textContent = 'צריך שם פרטי ושם משפחה'; return; }
      if (!phone) { err.textContent = 'מספר טלפון לא תקין'; return; }
      const cur = st.user, key = nameKey(firstName, lastName);
      try {
        const { db, F } = await firebase();
        const taken = async (col, id) => { const d = await F.getDoc(F.doc(db, col, id)); if (!d.exists() || d.data().account === st.acct) return false; return !(await F.deleteDoc(d.ref).then(() => true, () => false)); };
        if (phone !== cur.phone && await taken('phones', phone)) { err.textContent = 'המספר הזה רשום למשתמש אחר'; return; }
        if (key !== cur.nameKey && await taken('names', key)) { err.textContent = 'כבר יש משתמש בשם הזה'; return; }
        const batch = F.writeBatch(db);
        if (phone !== cur.phone) { batch.set(F.doc(db, 'phones', phone), { account: st.acct, ...(cur.google ? { g: true } : {}) }); if (cur.phone) batch.delete(F.doc(db, 'phones', cur.phone)); }
        if (key !== cur.nameKey) { batch.set(F.doc(db, 'names', key), { account: st.acct }); if (cur.nameKey) batch.delete(F.doc(db, 'names', cur.nameKey)); }
        batch.update(F.doc(db, 'users', st.acct), { firstName, lastName, phone, nameKey: key });
        await batch.commit(); toast('נשמר ✓');
      } catch (x) { err.textContent = 'שגיאה: ' + (x.code || x.message); }
    };
    body.querySelector('[data-leave]').onclick = async () => {
      if (!confirm('למחוק את החשבון בכל האתרים? אי אפשר לבטל.')) return;
      try {
        const { db, F } = await firebase(), cur = st.user;
        await Promise.all(Object.keys(cur.devices || {}).filter(id => id !== st.uid).map(id => F.deleteDoc(F.doc(db, 'devices', id)).catch(() => {})));
        const batch = F.writeBatch(db);
        batch.delete(F.doc(db, 'scores', st.acct));   // the game row goes with the account (only allowed together)
        if (cur.phone) batch.delete(F.doc(db, 'phones', cur.phone));
        if (cur.nameKey) batch.delete(F.doc(db, 'names', cur.nameKey));
        batch.delete(F.doc(db, 'users', st.acct));
        await batch.commit();
        await F.deleteDoc(F.doc(db, 'devices', st.uid)).catch(() => {});
        close(); toast('החשבון נמחק');
      } catch (x) { toast('שגיאה: ' + (x.code || x.message)); }
    };
  }

  async function requestAccess() {
    if (!st.user) return;
    const { db, F } = await firebase();
    await F.updateDoc(F.doc(db, 'users', st.acct), { verifyRequest: F.serverTimestamp() }).then(() => toast('הבקשה לאימות נשלחה למנהל ✓'), x => toast('שגיאה: ' + (x.code || x.message)));
  }

  // ---------- account chip (header button) ----------
  const chips = new Set();
  function mountChip(el) { if (!el) return; chips.add(el); renderChips(); }
  function renderChips() {
    for (const el of chips) {
      const u = st.user;
      el.innerHTML = st.loading ? '<button class="acc-chip loading" disabled><span class="acc-dot"></span></button>'
        : u ? `<button class="acc-chip" title="החשבון שלי"><span class="acc-avatar sm">${esc((u.firstName || '?')[0])}</span><span>${esc(u.firstName)}</span></button>`
        : '<button class="acc-chip"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><span>כניסה</span></button>';
      const b = el.querySelector('button'); if (b) b.onclick = () => (u ? openAccount() : openLogin());
    }
  }

  // ---------- gate: cover a page that this visitor may not see ----------
  function gate(target) {
    const cover = document.createElement('div');
    cover.className = 'acc-gate hidden';
    (target || document.body).append(cover);
    api.on(s => {
      const lock = !s.loading && !s.allowed;
      // while loading, cover only a site that was closed last time (so open sites never flash a spinner)
      let wasOpen = false; try { wasOpen = localStorage.getItem('acc-open-' + site) === '1'; } catch {}
      if (!s.loading) try { localStorage.setItem('acc-open-' + site, s.allowed ? '1' : '0'); } catch {}
      cover.classList.toggle('hidden', s.loading ? wasOpen || (!FIXED_ACCESS[site] && s.site_cfg?.pages?.[site]?.access === 'guest') : !lock);
      cover.classList.toggle('acc-gate-loading', s.loading);
      if (s.loading) { cover.innerHTML = '<div class="acc-gate-card"><div class="acc-spin"></div></div>'; return; }
      if (!lock) return;
      const u = s.user;
      cover.innerHTML = `<div class="acc-gate-card">
        <div class="acc-gate-ic">${s.blocked ? '⛔' : u ? '⏳' : '🔒'}</div>
        <h2>${s.blocked ? 'החשבון חסום' : u ? (s.requested ? 'מחכים לאימות' : 'צריך משתמש מאומת') : `${esc(api.siteName)} פתוח רק ל${s.access === 'verified' ? 'משתמשים מאומתים' : 'משתמשים רשומים'}`}</h2>
        <p>${s.blocked ? 'המנהל חסם את החשבון הזה.'
          : u ? (s.requested ? `שלום ${esc(u.firstName)}! הבקשה שלך להיות משתמש מאומת נשלחה. ברגע שהמנהל יאמת אותך, הדף ייפתח כאן לבד.` : `שלום ${esc(u.firstName)}! ${esc(api.siteName)} פתוח רק למשתמשים מאומתים. אפשר לבקש מהמנהל לאמת אותך.`)
          : (s.access === 'verified' ? 'נרשמים (שם ומספר טלפון, בלי סיסמה) ומבקשים אימות מהמנהל.' : 'נרשמים פעם אחת (שם ומספר טלפון, בלי סיסמה) ונכנסים לכל האתרים של המחזור.')}</p>
        <div class="acc-actions center">${s.blocked ? '' : u ? (s.requested ? '<button class="acc-btn" data-g="acct">החשבון שלי</button>' : '<button class="acc-btn primary" data-g="req">בקשת אימות</button>')
          : '<button class="acc-btn" data-g="login">כניסה</button><button class="acc-btn primary" data-g="reg">הרשמה</button>'}</div>
        <a class="acc-home" href="${new URL('../', import.meta.url).href}">← לדף הבית של המחזור</a></div>`;
      const on = (g, f) => { const b = cover.querySelector(`[data-g=${g}]`); if (b) b.onclick = f; };
      on('login', () => openLogin()); on('reg', () => openRegister()); on('acct', openAccount); on('req', () => requestAccess());
    });
  }

  return api;
}
