// Firebase wiring for the browser. Everything degrades to "not configured" when firebase-config.js is empty.
const V = '12.3.0';
const CDN = `https://www.gstatic.com/firebasejs/${V}`;

export const config = self.LUZ_FIREBASE_CONFIG;
export const vapidKey = self.LUZ_VAPID_KEY;
export const configured = !!(config && config.apiKey && config.projectId);

// The admin page runs its own Firebase app so its Google sign-in never replaces a student's
// anonymous sign-in on the same browser (both pages share one origin, and so one auth store).
let fb = null;
export async function firebase(name) {
  if (!configured) return null;
  if (fb) return fb;
  const [appM, authM, fsM] = await Promise.all([
    import(`${CDN}/firebase-app.js`),
    import(`${CDN}/firebase-auth.js`),
    import(`${CDN}/firebase-firestore.js`),
  ]);
  const app = name ? appM.initializeApp(config, name) : appM.initializeApp(config);
  fb = { app, auth: authM.getAuth(app), db: fsM.getFirestore(app), A: authM, F: fsM };
  return fb;
}

// Ask for notification permission. Must be called synchronously inside the tap/click handler,
// before any await: Safari (iPhone) and Firefox silently ignore the request otherwise.
export function askPermission() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return Promise.resolve('unsupported');
  if (Notification.permission !== 'default') return Promise.resolve(Notification.permission);
  // newer browsers return a promise, old Safari only calls the callback: handle both, ask once
  return new Promise(res => { const p = Notification.requestPermission(res); if (p && p.then) p.then(res, () => res('denied')); });
}

// Push token for this browser, or a reason why there isn't one.
// `perm` is the promise from askPermission(), started at the moment of the tap.
export async function pushToken(perm = askPermission()) {
  const granted = await perm;
  if (granted === 'unsupported') throw new Error('unsupported');
  if (granted !== 'granted') throw new Error('denied');
  const { app } = await firebase();
  const m = await import(`${CDN}/firebase-messaging.js`);
  if (!(await m.isSupported())) throw new Error('unsupported');
  const reg = await registerWorker();
  await navigator.serviceWorker.ready;
  try {
    return await m.getToken(m.getMessaging(app), { vapidKey, serviceWorkerRegistration: reg });
  } catch (e) {
    // "Failed to fetch" means a request to Google never got an answer: find out which server is unreachable.
    if (e instanceof TypeError || /failed to fetch|network/i.test(e.message)) {
      const blocked = await unreachable(PUSH_HOSTS);
      if (blocked.length) throw Object.assign(new Error('blocked'), { hosts: blocked, cause: e });
    }
    throw e;
  }
}

const PUSH_HOSTS = ['firebaseinstallations.googleapis.com', 'fcmregistrations.googleapis.com', 'fcm.googleapis.com'];
async function unreachable(hosts) {
  const res = await Promise.all(hosts.map(h =>
    fetch(`https://${h}/`, { mode: 'no-cors', cache: 'no-store' }).then(() => null, () => h)));
  return res.filter(Boolean);
}

// The service worker that shows notifications. The version in the URL makes phones that already
// have it pick up a new one right away (and not hours later, after caches expire).
const SW_VERSION = 2;
export function registerWorker() {
  return navigator.serviceWorker.register(new URL(`./firebase-messaging-sw.js?v=${SW_VERSION}`, import.meta.url), { scope: new URL('./', import.meta.url).pathname });
}

// Show messages that arrive while the page is open (the service worker handles the rest).
export async function onForegroundPush(cb) {
  const { app } = await firebase();
  const m = await import(`${CDN}/firebase-messaging.js`);
  if (!(await m.isSupported())) return;
  m.onMessage(m.getMessaging(app), cb);
}
