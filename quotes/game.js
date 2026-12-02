// "מי אמר?" — a quote appears, pick who said it. Every day brings energy; every question costs one.
// The server (firestore.rules, scores) checks every answer, so energy can't be faked.
const SECONDS = 15, STREAK_EVERY = 3, EARN_CAP = 13;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- sound (tiny synth, no files) ----------
let ac = null, muted = (() => { try { return localStorage.getItem('quotes-mute') === '1'; } catch { return false; } })();
function tone(freqs, dur = .12, type = 'sine', vol = .12) {
  if (muted) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    let t = ac.currentTime;
    for (const f of [].concat(freqs)) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = type; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
      o.start(t); o.stop(t + dur); t += dur * .8;
    }
  } catch {}
}
const sfx = {
  tick: () => tone(880, .05, 'square', .04),
  go: () => tone([523, 659, 784, 1047], .1, 'triangle'),
  right: () => tone([660, 880, 1320], .09, 'triangle', .14),
  wrong: () => tone([220, 160], .18, 'sawtooth', .08),
  end: () => tone([523, 659, 784, 659, 784, 1047], .13, 'triangle'),
  zap: () => tone([988, 1319, 1760, 2093], .07, 'square', .07),
};

// ---------- confetti ----------
let cv, cx, parts = [], raf = 0;
function confetti(n = 90, x = innerWidth / 2, y = innerHeight / 3) {
  if (reduced) return;
  if (!cv) { cv = document.createElement('canvas'); cv.className = 'g-confetti'; document.body.append(cv); cx = cv.getContext('2d'); }
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  const colors = ['#FFB547', '#FF5E62', '#8A5CFF', '#2FD39A', '#4DA3FF', '#FFE066'];
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 4 + Math.random() * 9;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 6, r: 4 + Math.random() * 5, c: colors[i % colors.length], rot: Math.random() * 6, vr: (Math.random() - .5) * .4, life: 90 + Math.random() * 50, shape: Math.random() < .5 });
  }
  if (!raf) raf = requestAnimationFrame(step);
}
function step() {
  cx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter(p => p.life-- > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.vy += .32; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = Math.min(1, p.life / 30); cx.fillStyle = p.c;
    if (p.shape) cx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); else { cx.beginPath(); cx.arc(0, 0, p.r / 1.4, 0, 7); cx.fill(); }
    cx.restore();
  }
  raf = parts.length ? requestAnimationFrame(step) : 0;
  if (!raf) cx.clearRect(0, 0, innerWidth, innerHeight);
}

// ---------- days and energy ----------
// day number by the Israel calendar (the same number the server rules compute)
function israelParts(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, +x.value]));
  return p;
}
const todayNum = () => { const p = israelParts(); return Date.UTC(p.year, p.month - 1, p.day) / 864e5; };
const msToMidnight = () => { const p = israelParts(); return ((24 * 60 - p.hour * 60 - p.minute) * 60 - p.second) * 1000; };
const hms = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60].map((x, i) => i ? String(x).padStart(2, '0') : x).join(':'); };
const dayBonusFor = days => days >= 5 ? 3 : days >= 3 ? 2 : days >= 2 ? 1 : 0;

// ---------- game ----------
export function setupGame({ quotes, people, acc, colorOf }) {
  const fullName = s => s;   // quotes keep full names ("תומר אדלשטיין")
  const pool = quotes.filter(q => q.by && q.text && q.text.length < 260);
  const speakers = [...new Set(pool.map(q => q.by))];
  if (pool.length < 4 || speakers.length < 4) return null;

  const root = document.createElement('div');
  root.className = 'g-root'; root.hidden = true;
  root.innerHTML = `<div class="g-bgfx"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="g-top">
      <button class="g-icon" data-a="close" aria-label="יציאה מהמשחק">✕</button>
      <div class="g-progress" title="אנרגיה"><div class="g-progress-in"></div></div>
      <button class="g-icon" data-a="mute" aria-label="צליל">${muted ? '🔇' : '🔊'}</button>
    </div>
    <div class="g-stage"></div>`;
  document.body.append(root);
  const stage = $('.g-stage', root), prog = $('.g-progress-in', root);
  root.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'close') close();
    if (a === 'mute') { muted = !muted; try { localStorage.setItem('quotes-mute', muted ? '1' : '0'); } catch {} e.target.textContent = muted ? '🔇' : '🔊'; }
  });
  addEventListener('keydown', e => {
    if (root.hidden) return;
    if (e.key === 'Escape') close();
    const n = '1234'.indexOf(e.key); if (n >= 0) stage.querySelectorAll('.g-opt')[n]?.click();
  });

  // ---------- my energy row (scores/{acct}; a guest keeps it in this browser) ----------
  let me = null, cfg = { daily: 10 }, saving = Promise.resolve(), clock = 0;
  const guest = () => !acc.state.user;
  const localGet = () => { try { return JSON.parse(localStorage.getItem('quotes-energy') || 'null'); } catch { return null; } };
  async function load() {
    try {
      const { db, F } = await acc.fb();
      const c = await F.getDoc(F.doc(db, 'config', 'game')).catch(() => null);
      cfg = { daily: 10, ...(c?.data() || {}) };
      me = guest() ? localGet() : (await F.getDoc(F.doc(db, 'scores', acc.state.acct))).data() || null;
    } catch (e) { console.warn(e); me = guest() ? localGet() : me; }
  }
  // what today looks like: energy left, today's bonus, the cap
  function view() {
    const T = todayNum(), fresh = !me || me.day !== T;
    const days = fresh ? (me && me.day === T - 1 ? (me.days || 0) + 1 : 1) : me.days;
    const dayBonus = fresh ? dayBonusFor(days) : null;
    const gift = cfg.giftDay === T ? (cfg.gift || 0) : 0;
    const mine = fresh ? 0 : me.gift || 0;   // energy the admin gave just me today
    const used = fresh ? 0 : me.used, earned = fresh ? dayBonus : me.earned;
    const max = (cfg.daily ?? 10) + gift + mine + earned;
    return { T, fresh, days, dayBonus, gift: gift + mine, mine, used, earned, max, left: Math.max(0, max - used) };
  }
  function record(ok, gain, earn) {
    const v = view(), u = acc.state.user;
    const n = {
      name: u ? `${u.firstName} ${(u.lastName || '')[0] || ''}.`.trim() : 'אורח',
      total: (me?.total || 0) + gain, day: v.T, dayPts: (v.fresh ? 0 : me.dayPts || 0) + gain,
      used: v.used + 1, earned: v.earned + (earn ? 1 : 0), gift: v.mine,
      correct: (me?.correct || 0) + (ok ? 1 : 0), answered: (me?.answered || 0) + 1,
      best: Math.max(me?.best || 0, g?.streak || 0), days: v.days,
    };
    me = n;
    if (guest()) { try { localStorage.setItem('quotes-energy', JSON.stringify(n)); } catch {} return; }
    saving = saving.then(() => write(n)).catch(async e => {
      console.warn(e); await load();   // someone (the admin?) changed the row: start again from the server
      acc.toast?.('התשובה לא נשמרה: ' + (e.code || e.message));
    });
  }
  async function write(n) {
    const { db, F } = await acc.fb();
    await F.setDoc(F.doc(db, 'scores', acc.state.acct), { ...n, at: F.serverTimestamp() });
  }

  let g = null, timer = 0, unsubs = [];
  async function open() {
    root.hidden = false; document.body.classList.add('g-lock');
    requestAnimationFrame(() => root.classList.add('on'));
    stage.innerHTML = '<div class="g-count" style="font-size:3rem">⚡</div>';
    await load();
    intro();
    watch();
  }
  // live: gifts the admin gives or takes back show up right away
  async function watch() {
    unsubs.forEach(f => f()); unsubs = [];
    try {
      const { db, F } = await acc.fb();
      const refresh = () => { if (root.hidden) return; if (!g) { if ($('.g-intro', stage)) intro(); } else { const en = $('.g-en .g-left', stage); if (en) en.textContent = view().left; setProg(view()); } };
      unsubs.push(F.onSnapshot(F.doc(db, 'config', 'game'), s => { cfg = { daily: 10, ...(s.data() || {}) }; refresh(); }, () => {}));
      if (!guest()) unsubs.push(F.onSnapshot(F.doc(db, 'scores', acc.state.acct), s => { if (s.exists()) { me = s.data(); refresh(); } }, () => {}));
    } catch {}
  }
  function close() {
    unsubs.forEach(f => f()); unsubs = [];
    clearInterval(timer); clearInterval(clock); g = null;
    root.classList.remove('on'); document.body.classList.remove('g-lock');
    setTimeout(() => { root.hidden = true; }, 250);
  }
  const setProg = v => { prog.style.width = `${v.max ? v.left / v.max * 100 : 0}%`; };
  function meter(v) {
    const cells = Math.min(v.max, 24);
    const full = Math.round(v.left / v.max * cells) || (v.left ? 1 : 0);
    return `<div class="g-energy ${v.left ? '' : 'empty'}"><div class="g-bolt">⚡</div><div><b class="g-left">${v.left}</b><span>/${v.max} אנרגיה להיום</span></div></div>
      <div class="g-cells">${Array.from({ length: cells }, (_, i) => `<i class="${i < full ? 'on' : ''}" style="--d:${i * 35}ms"></i>`).join('')}</div>`;
  }
  function refill(el) {
    clearInterval(clock);
    const tick = () => { if (!el.isConnected) return clearInterval(clock); const ms = msToMidnight(); el.textContent = hms(ms); if (ms <= 1000) { clearInterval(clock); setTimeout(intro, 1500); } };
    tick(); clock = setInterval(tick, 1000);
  }

  function intro() {
    clearInterval(timer);
    const v = view(), u = acc.state.user;
    setProg(v);
    stage.innerHTML = `<div class="g-intro g-in">
      <div class="g-logo">🎭</div>
      <h2><span class="g-grad">מי אמר?</span></h2>
      ${meter(v)}
      <div class="g-badges">${v.fresh && v.dayBonus ? `<span class="g-badge">🔥 ${v.days} ימים ברצף: +${v.dayBonus}⚡</span>` : ''}${v.gift ? `<span class="g-badge gift">🎁 מתנה מהמנהל: +${v.gift}⚡</span>` : ''}</div>
      ${v.left ? `<p>כל שאלה עולה ⚡1. יש ${SECONDS} שניות, ומהר יותר = יותר נקודות.</p><button class="g-play" data-go>▶ יאללה, מתחילים</button>`
        : `<p>נגמרה האנרגיה להיום 😴<br>אנרגיה חדשה בעוד <b class="g-clock" dir="ltr"></b></p>`}
      <details class="g-how"><summary>⚡ איך משיגים עוד אנרגיה?</summary><ul>
        <li><b>כל יום</b> מקבלים ${cfg.daily ?? 10} ⚡ חדשות (בחצות).</li>
        <li><b>${STREAK_EVERY} נכונות ברצף</b>: ⚡1 במתנה, וככה כל ${STREAK_EVERY}.</li>
        <li><b>חוזרים כל יום</b>: יומיים ברצף +1, שלושה +2, חמישה ומעלה +3 בתחילת היום.</li>
        <li><b>מתנות מהמנהל</b> 🎁, למשל כשנוספים ציטוטים חדשים.</li></ul></details>
      ${u ? '' : '<p class="g-note">כדי להופיע בטבלת השיאים צריך <button class="g-link" data-reg>להירשם</button></p>'}
      ${board()}
    </div>`;
    const go = $('[data-go]', stage); if (go) go.onclick = countdown;
    const c = $('.g-clock', stage); if (c) refill(c);
    const r = $('[data-reg]', stage); if (r) r.onclick = () => acc.openRegister({ done: open });
    wireBoard();
  }

  function countdown() {
    let n = 3;
    stage.innerHTML = '<div class="g-count"></div>';
    const el = $('.g-count', stage);
    const show = () => {
      if (!g && root.hidden) return;
      el.textContent = n || 'יאללה!'; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      if (n) sfx.tick(); else sfx.go();
      if (n-- > 0) setTimeout(show, 650); else setTimeout(start, 600);
    };
    show();
  }

  function start() {
    g = { deck: shuffle(pool), i: 0, n: 0, score: 0, streak: 0, bestStreak: 0, correct: 0, earned: 0, log: [] };
    round();
  }

  function round() {
    const v = view();
    if (!v.left) return finish();
    if (g.i >= g.deck.length) { g.deck = shuffle(pool); g.i = 0; }
    const q = g.deck[g.i];
    const wrong = shuffle(speakers.filter(s => s !== q.by)).slice(0, 3);
    const opts = shuffle([q.by, ...wrong]);
    setProg(v);
    stage.innerHTML = `<div class="g-hud">
        <div class="g-pill g-en">⚡ <b class="g-left">${v.left}</b></div>
        <div class="g-pill g-streak ${g.streak >= 2 ? 'hot' : ''}">🔥 <b>${g.streak}</b></div>
        <div class="g-pill">⭐ <b class="g-score" data-v="${g.score}">${g.score.toLocaleString('he')}</b></div>
      </div>
      <div class="g-card g-flip"><div class="g-mark">”</div><p class="g-quote">${esc(q.text)}</p>${q.context ? `<p class="g-ctx">${esc(q.context)}</p>` : ''}</div>
      <div class="g-timer"><div class="g-timer-in"></div></div>
      <div class="g-opts">${opts.map((o, k) => `<button class="g-opt" style="--d:${k * 70}ms;--c:${colorOf(o)}" data-who="${esc(o)}"><span class="g-av">${esc([...fullName(o)][0])}</span><span>${esc(fullName(o))}</span><kbd>${k + 1}</kbd></button>`).join('')}</div>`;
    const bar = $('.g-timer-in', stage);
    const t0 = performance.now();
    let left = SECONDS;
    g.answered = false;
    clearInterval(timer);
    timer = setInterval(() => {
      const el = (performance.now() - t0) / 1000;
      bar.style.transform = `scaleX(${Math.max(0, 1 - el / SECONDS)})`;
      bar.classList.toggle('low', el > SECONDS - 4);
      const l = Math.ceil(SECONDS - el);
      if (l !== left && l <= 3 && l > 0) sfx.tick();
      left = l;
      if (el >= SECONDS) answer(null, q, t0);
    }, 50);
    stage.querySelectorAll('.g-opt').forEach(b => b.onclick = () => answer(b, q, t0));
  }

  function answer(btn, q, t0) {
    if (!g || g.answered) return;
    g.answered = true;
    clearInterval(timer);
    const secs = (performance.now() - t0) / 1000;
    const ok = btn?.dataset.who === q.by;
    const opts = stage.querySelectorAll('.g-opt');
    opts.forEach(b => { b.disabled = true; if (b.dataset.who === q.by) b.classList.add('right'); });
    let gain = 0, earn = false;
    if (ok) {
      g.streak++; g.correct++; g.bestStreak = Math.max(g.bestStreak, g.streak);
      const mult = g.streak >= 5 ? 2 : g.streak >= 3 ? 1.5 : 1;
      gain = Math.min(300, Math.round((100 + Math.max(0, SECONDS - secs) / SECONDS * 50) * mult));
      g.score += gain;
      earn = g.streak % STREAK_EVERY === 0 && view().earned < EARN_CAP;
      sfx.right();
      const r = btn.getBoundingClientRect();
      confetti(g.streak >= 3 ? 70 : 35, r.left + r.width / 2, r.top + r.height / 2);
      floatText(btn, `+${gain}${mult > 1 ? ` ×${mult}` : ''}`);
    } else {
      g.streak = 0;
      sfx.wrong();
      if (btn) btn.classList.add('wrong');
      $('.g-card', stage).classList.add('shake');
      if (!btn) floatText($('.g-timer', stage), 'נגמר הזמן ⏰', true);
    }
    g.n++; g.i++;
    record(ok, gain, earn);
    const v = view();
    // energy: one spent, maybe one earned
    const en = $('.g-en', stage), enB = $('.g-left', en);
    enB.textContent = v.left; en.classList.remove('bump', 'drain', 'charge'); void en.offsetWidth; en.classList.add(earn ? 'charge' : 'drain');
    setProg(v);
    if (earn) { g.earned++; setTimeout(() => { sfx.zap(); floatText(en, `+1⚡ ${STREAK_EVERY} ברצף!`); zapFlash(); }, 350); }
    g.log.push({ q, ok, pick: btn?.dataset.who || null });
    const sc = $('.g-score', stage); bump(sc, g.score);
    const stk = $('.g-streak', stage); stk.querySelector('b').textContent = g.streak; stk.classList.toggle('hot', g.streak >= 2);
    if (ok && g.streak >= 3) { stk.classList.remove('flare'); void stk.offsetWidth; stk.classList.add('flare'); }
    const when = q.date ? new Date(q.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' }) : '';
    const reveal = document.createElement('div');
    reveal.className = `g-reveal ${ok ? 'ok' : 'no'}`;
    reveal.innerHTML = `<b>${ok ? ['בול! 🎯', 'מושלם! ✨', 'אלוף! 🏅', 'נכון! 🙌'][g.n % 4] : btn ? 'אופס… 😅' : 'לא הספקת 🐢'}</b> ${esc(fullName(q.by))} אמר את זה${when ? ` ב־${when}` : ''}.
      <span class="g-rbtns">${v.left ? '<button class="g-stop" data-stop>עצירה</button>' : ''}<button class="g-next" data-next>${v.left ? 'הבא ⚡1 ←' : 'נגמרה האנרגיה 🏁'}</button></span>`;
    stage.append(reveal);
    $('[data-next]', reveal).onclick = () => v.left ? round() : finish();
    const st = $('[data-stop]', reveal); if (st) st.onclick = finish;
    $('[data-next]', reveal).focus({ preventScroll: true });
  }

  function zapFlash() {
    if (reduced) return;
    const f = document.createElement('div'); f.className = 'g-zap'; root.append(f); setTimeout(() => f.remove(), 700);
  }
  function floatText(anchor, text, bad) {
    const r = anchor.getBoundingClientRect(), f = document.createElement('div');
    f.className = 'g-float' + (bad ? ' bad' : ''); f.textContent = text;
    f.style.left = `${r.left + r.width / 2}px`; f.style.top = `${r.top}px`;
    document.body.append(f); setTimeout(() => f.remove(), 1200);
  }
  function bump(el, to) {
    const from = +el.dataset.v || 0; el.dataset.v = to;
    const t0 = performance.now();
    const f = now => { const k = Math.min(1, (now - t0) / 500); el.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3)).toLocaleString('he'); if (k < 1) requestAnimationFrame(f); };
    requestAnimationFrame(f);
    el.parentElement.classList.remove('bump'); void el.offsetWidth; el.parentElement.classList.add('bump');
  }

  async function finish() {
    clearInterval(timer);
    if (!g) return intro();
    const v = view(), n = g.n;
    if (!n) { g = null; return intro(); }
    setProg(v);
    sfx.end();
    const pct = g.correct / n;
    const [title, emo] = pct === 1 ? ['מושלם! אתה יודע הכול', '🤯'] : pct >= .8 ? ['מלך הציטוטים', '👑'] : pct >= .5 ? ['לא רע בכלל', '😎'] : pct > 0 ? ['צריך לקרוא עוד ציטוטים', '📚'] : ['אפס… אבל באהבה', '💔'];
    stage.innerHTML = `<div class="g-end g-in">
      <div class="g-trophy">${pct >= .8 ? '🏆' : pct >= .5 ? '🥈' : '🎭'}</div>
      <h2><span class="g-grad">${title}</span> ${emo}</h2>
      <div class="g-final"><b class="g-final-n">0</b><span>נקודות בסבב הזה</span></div>
      <div class="g-chips"><span>✅ ${g.correct}/${n} נכונות</span><span>🔥 רצף שיא ${g.bestStreak}</span>${g.earned ? `<span>⚡ הרווחת ${g.earned}</span>` : ''}<span>⭐ היום ${(me?.dayPts || 0).toLocaleString('he')}</span></div>
      ${meter(v)}
      ${v.left ? '' : '<p class="g-sub">אנרגיה חדשה בעוד <b class="g-clock" dir="ltr"></b></p>'}
      <div class="g-actions">${v.left ? `<button class="g-play" data-again>⚡ להמשיך (${v.left} נשארו)</button>` : ''}<button class="g-ghost" data-out>לציטוטים</button></div>
      ${acc.state.user ? '' : '<p class="g-note">התוצאה לא נשמרה בטבלה. <button class="g-link" data-reg>הרשמה</button> כדי להופיע בה.</p>'}
      <details class="g-review"><summary>מה היה בסבב (${n})</summary>${g.log.map(l => `<div class="${l.ok ? 'ok' : 'no'}"><span>${l.ok ? '✅' : '❌'}</span><p>"${esc(l.q.text)}"<small>${esc(fullName(l.q.by))}${!l.ok && l.pick ? ` · ניחשת ${esc(fullName(l.pick))}` : ''}</small></p></div>`).join('')}</details>
      ${board()}
    </div>`;
    const nEl = $('.g-final-n', stage); bump(nEl, g.score);
    if (pct >= .5) setTimeout(() => confetti(160), 250);
    const again = $('[data-again]', stage); if (again) again.onclick = countdown;
    $('[data-out]', stage).onclick = close;
    const c = $('.g-clock', stage); if (c) refill(c);
    const r = $('[data-reg]', stage); if (r) r.onclick = () => acc.openRegister({ done: open });
    g = null;
    await saving;
    wireBoard();
  }

  // ---------- leaderboard: today / all time ----------
  let tab = 'day';
  const board = () => `<div class="g-board-wrap"><h3>🏆 טבלת השיאים</h3>
    <div class="g-tabs"><button data-tab="day" class="${tab === 'day' ? 'on' : ''}">היום</button><button data-tab="all" class="${tab === 'all' ? 'on' : ''}">כל הזמנים</button></div>
    <div class="g-board">טוען…</div></div>`;
  function wireBoard() {
    const wrap = $('.g-board-wrap', stage); if (!wrap) return;
    wrap.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; wrap.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b)); loadBoard($('.g-board', wrap)); });
    loadBoard($('.g-board', wrap));
  }
  async function loadBoard(el) {
    try {
      const { db, F } = await acc.fb();
      const T = todayNum();
      const snap = tab === 'day'
        ? await F.getDocs(F.query(F.collection(db, 'scores'), F.where('day', '==', T)))
        : await F.getDocs(F.query(F.collection(db, 'scores'), F.orderBy('total', 'desc'), F.limit(20)));
      const key = tab === 'day' ? 'dayPts' : 'total';
      const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 20);
      const mine = acc.state.acct;
      el.innerHTML = !rows.length ? `<p class="g-note">${tab === 'day' ? 'עוד אף אחד לא שיחק היום. תהיה הראשון!' : 'עוד אף אחד לא שיחק. תהיה הראשון!'}</p>`
        : `<ol>${rows.map((x, i) => `<li class="${x.id === mine ? 'me' : ''}" style="--d:${i * 50}ms"><span class="g-rank">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="g-name">${esc(x.name)}${x.id === mine ? ' (אתה)' : ''}</span><span class="g-acc">${x.answered ? Math.round(x.correct / x.answered * 100) + '%' : ''}</span><b>${(x[key] || 0).toLocaleString('he')}</b></li>`).join('')}</ol>`;
    } catch (e) { console.warn(e); el.innerHTML = '<p class="g-note">הטבלה לא זמינה כרגע</p>'; }
  }

  return { open };
}
