// One Firebase connection for every page of the site (project luz-class).
// The config lives in luz/firebase-config.js (public keys, safe to publish).
const V = '12.3.0';
export const CDN = `https://www.gstatic.com/firebasejs/${V}`;

let cfgP = null;
function loadConfig() {
  if (self.LUZ_FIREBASE_CONFIG) return Promise.resolve();
  return cfgP ||= new Promise(res => {
    const s = document.createElement('script');
    s.src = new URL('../luz/firebase-config.js', import.meta.url).href;
    s.onload = s.onerror = () => res();
    document.head.append(s);
  });
}
export async function configured() {
  await loadConfig();
  const c = self.LUZ_FIREBASE_CONFIG;
  return !!(c && c.apiKey && c.projectId);
}

// `name` gives a separate Firebase app (the admin page's Google sign-in must never replace a
// student's sign-in in the same browser: all pages share one origin and so one auth store).
const apps = {};
export async function firebase(name = '') {
  if (!(await configured())) return null;
  return apps[name] ||= (async () => {
    const [appM, authM, fsM] = await Promise.all([
      import(`${CDN}/firebase-app.js`), import(`${CDN}/firebase-auth.js`), import(`${CDN}/firebase-firestore.js`),
    ]);
    const cfg = self.LUZ_FIREBASE_CONFIG;
    const existing = appM.getApps().find(a => a.name === (name || '[DEFAULT]'));
    const app = existing || (name ? appM.initializeApp(cfg, name) : appM.initializeApp(cfg));
    return { app, auth: authM.getAuth(app), db: fsM.getFirestore(app), A: authM, F: fsM };
  })();
}
