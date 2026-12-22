// Google sign-in for the Adios Android app. The app opens this page with ?s=<random state>.
// After signing in, the page hands the Firebase refresh token back to the app with an
// adios:// link, and the app checks in Firestore (ad_users) whether the account is approved.
import { firebase, configured } from '../account/fb.js';

const $ = s => document.querySelector(s);
const state = new URLSearchParams(location.search).get('s') || '';
const show = id => ['#step-login', '#step-back', '#step-noapp'].forEach(x => $(x).classList.toggle('hidden', x !== id));

function backLink(rt) {
  const q = `rt=${encodeURIComponent(rt)}&s=${encodeURIComponent(state)}`;
  return `intent://auth?${q}#Intent;scheme=adios;package=com.rb077858.adios;end`;
}

async function main() {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(state)) { show('#step-noapp'); return; }
  if (!(await configured())) { $('#msg').textContent = 'Firebase לא מוגדר באתר.'; return; }
  // A separate Firebase app, so this never touches a student's sign-in on the same site.
  const { auth, A } = await firebase('adios');
  A.getRedirectResult(auth).catch(err);
  A.onAuthStateChanged(auth, async user => {
    if (!user || user.isAnonymous) return;
    const link = backLink(user.refreshToken);
    $('#who').textContent = `נכנסת בתור ${user.email}`;
    $('#back').href = link;
    show('#step-back');
    // The app keeps its own copy of the sign-in; this browser doesn't need to stay signed in.
    try { await A.signOut(auth); } catch (e) { }
    location.href = link;
  });
  $('#google').onclick = async () => {
    const p = new A.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    try { await A.signInWithPopup(auth, p); }
    catch (e) {
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') A.signInWithRedirect(auth, p);
      else err(e);
    }
  };
}
function err(e) {
  if (!e) return;
  $('#msg').textContent = e.code === 'auth/popup-closed-by-user' ? 'החלון נסגר. אפשר לנסות שוב.' : 'הכניסה נכשלה: ' + (e.code || e.message);
}
main();
