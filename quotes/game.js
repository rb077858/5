// "מי אמר?" — a quote appears, pick who said it. 10 rounds, a timer, streaks, confetti and a leaderboard.
const ROUNDS = 10, SECONDS = 15;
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

// ---------- game ----------
export function setupGame({ quotes, people, acc, colorOf }) {
  // full display name: "תומר אדלשטיין" when we know the first name, else as written ("י. כהנא")
  const fullName = s => { const first = (people[s] || [])[0], last = s.split('. ')[1]; return first && last ? `${first} ${last}` : s; };
  const pool = quotes.filter(q => q.by && q.text && q.text.length < 260);
  const speakers = [...new Set(pool.map(q => q.by))];
  if (pool.length < 4 || speakers.length < 4) return null;

  const root = document.createElement('div');
  root.className = 'g-root'; root.hidden = true;
  root.innerHTML = `<div class="g-bgfx"><i></i><i></i><i></i><i></i><i></i></div>
    <div class="g-top">
      <button class="g-icon" data-a="close" aria-label="יציאה מהמשחק">✕</button>
      <div class="g-progress"><div class="g-progress-in"></div></div>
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

  let g = null, timer = 0;
  function open() {
    root.hidden = false; document.body.classList.add('g-lock');
    requestAnimationFrame(() => root.classList.add('on'));
    intro();
  }
  function close() {
    clearInterval(timer); g = null;
    root.classList.remove('on'); document.body.classList.remove('g-lock');
    setTimeout(() => { root.hidden = true; }, 250);
  }

  function intro() {
    prog.style.width = '0%';
    const s = acc.state, u = s.user;
    stage.innerHTML = `<div class="g-intro g-in">
      <div class="g-logo">🎭</div>
      <h2><span class="g-grad">מי אמר?</span></h2>
      <p>${ROUNDS} ציטוטים, ${SECONDS} שניות לכל אחד.<br>מהר יותר = יותר נקודות. רצף תשובות נכונות מכפיל!</p>
      <button class="g-play" data-go>▶ יאללה, מתחילים</button>
      ${u ? '' : '<p class="g-note">כדי להופיע בטבלת השיאים צריך <button class="g-link" data-reg>להירשם</button></p>'}
      <div class="g-board-wrap"><h3>🏆 טבלת השיאים</h3><div class="g-board">טוען…</div></div>
    </div>`;
    $('[data-go]', stage).onclick = countdown;
    const r = $('[data-reg]', stage); if (r) r.onclick = () => acc.openRegister({ done: intro });
    loadBoard($('.g-board', stage));
  }

  function countdown() {
    let n = 3;
    stage.innerHTML = '<div class="g-count"></div>';
    const el = $('.g-count', stage);
    const show = () => {
      el.textContent = n || 'יאללה!'; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
      if (n) sfx.tick(); else sfx.go();
      if (n-- > 0) setTimeout(show, 650); else setTimeout(start, 600);
    };
    show();
  }

  function start() {
    const qs = shuffle(pool).slice(0, Math.min(ROUNDS, pool.length));
    g = { qs, i: 0, score: 0, streak: 0, bestStreak: 0, correct: 0, log: [] };
    round();
  }

  function round() {
    const q = g.qs[g.i];
    const wrong = shuffle(speakers.filter(s => s !== q.by)).slice(0, 3);
    const opts = shuffle([q.by, ...wrong]);
    prog.style.width = `${(g.i / g.qs.length) * 100}%`;
    stage.innerHTML = `<div class="g-hud">
        <div class="g-pill">שאלה <b>${g.i + 1}</b>/${g.qs.length}</div>
        <div class="g-pill g-streak ${g.streak >= 2 ? 'hot' : ''}">🔥 <b>${g.streak}</b></div>
        <div class="g-pill">⭐ <b class="g-score">${g.score.toLocaleString('he')}</b></div>
      </div>
      <div class="g-card g-flip"><div class="g-mark">”</div><p class="g-quote">${esc(q.text)}</p>${q.context ? `<p class="g-ctx">${esc(q.context)}</p>` : ''}</div>
      <div class="g-timer"><div class="g-timer-in"></div></div>
      <div class="g-opts">${opts.map((o, k) => `<button class="g-opt" style="--d:${k * 70}ms;--c:${colorOf(o)}" data-who="${esc(o)}"><span class="g-av">${esc([...fullName(o)][0])}</span><span>${esc(fullName(o))}</span><kbd>${k + 1}</kbd></button>`).join('')}</div>`;
    const bar = $('.g-timer-in', stage);
    const t0 = performance.now();
    let left = SECONDS;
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
    if (!g || g.answered === g.i) return;
    g.answered = g.i;
    clearInterval(timer);
    const secs = (performance.now() - t0) / 1000;
    const ok = btn?.dataset.who === q.by;
    const opts = stage.querySelectorAll('.g-opt');
    opts.forEach(b => { b.disabled = true; if (b.dataset.who === q.by) b.classList.add('right'); });
    let gain = 0;
    if (ok) {
      g.streak++; g.correct++; g.bestStreak = Math.max(g.bestStreak, g.streak);
      const mult = g.streak >= 5 ? 2 : g.streak >= 3 ? 1.5 : 1;
      gain = Math.round((100 + Math.max(0, SECONDS - secs) / SECONDS * 100) * mult);
      g.score += gain;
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
    g.log.push({ q, ok, pick: btn?.dataset.who || null });
    const sc = $('.g-score', stage); bump(sc, g.score);
    const stk = $('.g-streak', stage); stk.querySelector('b').textContent = g.streak; stk.classList.toggle('hot', g.streak >= 2);
    if (ok && g.streak >= 3) { stk.classList.remove('flare'); void stk.offsetWidth; stk.classList.add('flare'); }
    const when = q.date ? new Date(q.date).toLocaleDateString('he-IL', { day: 'numeric', month: 'long' }) : '';
    const reveal = document.createElement('div');
    reveal.className = `g-reveal ${ok ? 'ok' : 'no'}`;
    reveal.innerHTML = `<b>${ok ? ['בול! 🎯', 'מושלם! ✨', 'אלוף! 🏅', 'נכון! 🙌'][g.i % 4] : btn ? 'אופס… 😅' : 'לא הספקת 🐢'}</b> ${esc(fullName(q.by))} אמר את זה${when ? ` ב־${when}` : ''}.
      <button class="g-next" data-next>${g.i + 1 < g.qs.length ? 'הבא ←' : 'לתוצאות 🏁'}</button>`;
    stage.append(reveal);
    const next = () => { g.i++; g.i < g.qs.length ? round() : finish(); };
    $('[data-next]', reveal).onclick = next;
    $('[data-next]', reveal).focus({ preventScroll: true });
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
    prog.style.width = '100%';
    sfx.end();
    const s = acc.state, u = s.user, n = g.qs.length;
    const pct = g.correct / n;
    const [title, emo] = pct === 1 ? ['מושלם! אתה יודע הכול', '🤯'] : pct >= .8 ? ['מלך הציטוטים', '👑'] : pct >= .5 ? ['לא רע בכלל', '😎'] : pct > 0 ? ['צריך לקרוא עוד ציטוטים', '📚'] : ['אפס… אבל באהבה', '💔'];
    stage.innerHTML = `<div class="g-end g-in">
      <div class="g-trophy">${pct >= .8 ? '🏆' : pct >= .5 ? '🥈' : '🎭'}</div>
      <h2><span class="g-grad">${title}</span> ${emo}</h2>
      <div class="g-final"><b class="g-final-n">0</b><span>נקודות</span></div>
      <div class="g-chips"><span>✅ ${g.correct}/${n} נכונות</span><span>🔥 רצף שיא ${g.bestStreak}</span></div>
      <div class="g-newbest" hidden>🎉 שיא אישי חדש!</div>
      <div class="g-actions"><button class="g-play" data-again>🔁 עוד סיבוב</button><button class="g-ghost" data-out>לציטוטים</button></div>
      ${u ? '' : '<p class="g-note">התוצאה לא נשמרה. <button class="g-link" data-reg>הרשמה</button> כדי להופיע בטבלה.</p>'}
      <details class="g-review"><summary>מה היה בסיבוב</summary>${g.log.map(l => `<div class="${l.ok ? 'ok' : 'no'}"><span>${l.ok ? '✅' : '❌'}</span><p>"${esc(l.q.text)}"<small>${esc(fullName(l.q.by))}${!l.ok && l.pick ? ` · ניחשת ${esc(fullName(l.pick))}` : ''}</small></p></div>`).join('')}</details>
      <div class="g-board-wrap"><h3>🏆 טבלת השיאים</h3><div class="g-board">טוען…</div></div>
    </div>`;
    const nEl = $('.g-final-n', stage); bump(nEl, g.score);
    if (pct >= .5) setTimeout(() => confetti(160), 250);
    $('[data-again]', stage).onclick = countdown;
    $('[data-out]', stage).onclick = close;
    const r = $('[data-reg]', stage); if (r) r.onclick = () => acc.openRegister({ done: () => save(true) });
    const res = { score: g.score, correct: g.correct, n, streak: g.bestStreak };
    await save();
    async function save(again) {
      if (!acc.state.user) { loadBoard($('.g-board', stage)); return; }
      const best = await saveScore(res);
      if (best) { $('.g-newbest', stage).hidden = false; if (!again) confetti(120, innerWidth / 2, innerHeight / 2); }
      loadBoard($('.g-board', stage));
    }
  }

  async function saveScore(r) {
    const s = acc.state, u = s.user; if (!u) return false;
    try {
      const { db, F } = await acc.fb();
      const ref = F.doc(db, 'scores', s.acct);
      const cur = (await F.getDoc(ref)).data() || {};
      const best = r.score > (cur.best || 0);
      await F.setDoc(ref, {
        name: `${u.firstName} ${(u.lastName || '')[0] || ''}.`.trim(), best: Math.max(cur.best || 0, r.score),
        games: (cur.games || 0) + 1, correct: (cur.correct || 0) + r.correct, answered: (cur.answered || 0) + r.n,
        streak: Math.max(cur.streak || 0, r.streak), at: F.serverTimestamp(),
      });
      return best;
    } catch (e) { console.warn(e); acc.toast?.('התוצאה לא נשמרה: ' + (e.code || e.message)); return false; }
  }

  async function loadBoard(el) {
    try {
      const { db, F } = await acc.fb();
      const snap = await F.getDocs(F.query(F.collection(db, 'scores'), F.orderBy('best', 'desc'), F.limit(15)));
      const mine = acc.state.acct;
      el.innerHTML = snap.empty ? '<p class="g-note">עוד אף אחד לא שיחק. תהיה הראשון!</p>'
        : `<ol>${snap.docs.map((d, i) => { const x = d.data(); return `<li class="${d.id === mine ? 'me' : ''}" style="--d:${i * 50}ms"><span class="g-rank">${['🥇', '🥈', '🥉'][i] || i + 1}</span><span class="g-name">${esc(x.name)}${d.id === mine ? ' (אתה)' : ''}</span><span class="g-acc">${x.answered ? Math.round(x.correct / x.answered * 100) + '%' : ''}</span><b>${(x.best || 0).toLocaleString('he')}</b></li>`; }).join('')}</ol>`;
    } catch (e) { el.innerHTML = '<p class="g-note">הטבלה לא זמינה כרגע</p>'; }
  }

  return { open };
}
