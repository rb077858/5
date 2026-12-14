// Firebase for the two sites that came from repo b (cheder, bchira). They import from here exactly as
// they did there. The project is the same as for the rest of the site: the settings come from
// luz/firebase-config.js, so there is one place to change them.
import "../luz/firebase-config.js?v=2";

export const SDK = "https://www.gstatic.com/firebasejs/11.0.2";
export const firebaseConfig = self.LUZ_FIREBASE_CONFIG;

// the only address that may manage (also enforced in firestore.rules)
export const ADMIN_EMAIL = "rb077858@gmail.com";

const { initializeApp, getApps } = await import(`${SDK}/firebase-app.js`);
const { getFirestore } = await import(`${SDK}/firebase-firestore.js`);

// A separate, named Firebase app: the shared account (account/) signs in anonymously on the default
// app of this domain, and a Google sign-in here must never replace it. (cheder makes its own "cheder" app.)
export const app = getApps().find(a => a.name === "bchira") || initializeApp(firebaseConfig, "bchira");
export const db = getFirestore(app);
