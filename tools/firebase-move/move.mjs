// Copies the site's data into the new Firebase project ("5"), without deleting anything anywhere.
//   - everything in luz-class (all collections, sub-collections and users)
//   - from reembir-b: only the two sites that moved here: תורנויות חדר (ch_*, sites/cheder)
//     and שותפים לחדר (rm_*), and only the users who appear in them
// Users keep the same IDs, so everyone's documents still belong to them.
// The old projects are only read. Nothing in this file deletes a document or a user.
//
// STEP=check       counts what is in each project, writes nothing
// STEP=copy        copies (again, if needed), then checks the counts
// STEP=final-copy  like copy, then locks: after the sites switch, a copy would overwrite new data
// STEP=rules       publishes ../../firestore.rules to the new project
//
// Keys come from the environment (GitHub Secrets): SA_LUZ, SA_B, SA_5.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, DocumentReference } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getSecurityRules } from 'firebase-admin/security-rules';
import fs from 'node:fs';

const LUZ = 'luz-class', B = 'reembir-b-b65b76';
const STEP = process.env.STEP || 'check';
const die = m => { console.error('✗ ' + m); process.exit(1); };

function key(name, expect) {
  let k; try { k = JSON.parse(process.env[name] || ''); } catch { die(`Secret for ${name} is missing or is not the JSON key file.`); }
  if (expect && k.project_id !== expect) die(`${name} is a key for "${k.project_id}", expected "${expect}".`);
  return k;
}
const kDst = key('SA_5');
if ([LUZ, B].includes(kDst.project_id)) die(`SA_5 is a key for an old project (${kDst.project_id}). It must be the new project.`);
const app = (k, n) => initializeApp({ credential: cert(k), projectId: k.project_id }, n);
const dst = app(kDst, 'dst');
const DST = kDst.project_id;
const dstDb = getFirestore(dst), dstAuth = getAuth(dst);
console.log(`New project: ${DST}\nStep: ${STEP}\n`);

if (STEP === 'rules') {
  const src = fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const r = await getSecurityRules(dst).releaseFirestoreRulesetFromSource(src);
  console.log(`✓ Rules published to ${DST} (ruleset ${r.name}).`);
  process.exit(0);
}

const luz = app(key('SA_LUZ', LUZ), 'luz'), b = app(key('SA_B', B), 'b');
const SOURCES = [
  { name: LUZ, db: getFirestore(luz), auth: getAuth(luz), keep: () => true, docs: [] },
  { name: B, db: getFirestore(b), auth: getAuth(b), keep: c => /^(ch|rm)_/.test(c), docs: ['sites/cheder'] },
];

// ---------- reading ----------
async function roots(src) {
  const cols = (await src.db.listCollections()).map(c => c.id).filter(src.keep);
  return { cols, docs: src.docs };
}
// every document under a collection (also "missing" parents that only hold sub-collections)
async function* walkCol(col) {
  const refs = await col.listDocuments();
  for (let i = 0; i < refs.length; i += 300) {
    const part = refs.slice(i, i + 300);
    const snaps = await col.firestore.getAll(...part);
    for (let j = 0; j < part.length; j++) {
      if (snaps[j].exists) yield snaps[j];
      for (const sub of await part[j].listCollections()) yield* walkCol(sub);
    }
  }
}
async function* walkDoc(ref) {
  const s = await ref.get();
  if (s.exists) yield s;
  for (const sub of await ref.listCollections()) yield* walkCol(sub);
}
async function count(db, { cols, docs }) {
  const out = {};
  for (const c of cols) { let n = 0; for await (const _ of walkCol(db.collection(c))) n++; out[c] = n; }
  for (const d of docs) { let n = 0; for await (const _ of walkDoc(db.doc(d))) n++; out[d] = n; }
  return out;
}

// ---------- users ----------
async function allUsers(auth) {
  const out = []; let t;
  do { const r = await auth.listUsers(1000, t); out.push(...r.users); t = r.pageToken; } while (t);
  return out;
}
// in reembir-b, only the people of the two sites that moved
async function bPeople(db) {
  const uids = new Set(), emails = new Set();
  for (const s of (await db.collection('rm_users').get()).docs) uids.add(s.id);
  for (const s of (await db.collection('rm_claims').get()).docs) { const a = s.get('author'); if (a) uids.add(a); }
  for (const s of (await db.collection('rm_people').get()).docs) { const a = s.get('createdBy'); if (a) uids.add(a); }
  for (const s of (await db.collection('ch_members').get()).docs) emails.add(s.id.toLowerCase());
  return u => uids.has(u.uid) || (u.email && emails.has(u.email.toLowerCase()));
}
function record(u) {
  return {
    uid: u.uid, email: u.email, emailVerified: u.emailVerified, displayName: u.displayName, photoURL: u.photoURL,
    phoneNumber: u.phoneNumber, disabled: u.disabled, customClaims: u.customClaims,
    metadata: { creationTime: u.metadata.creationTime, lastSignInTime: u.metadata.lastSignInTime || undefined },
    providerData: (u.providerData || []).filter(p => p.providerId !== 'password' && p.providerId !== 'phone')
      .map(p => ({ uid: p.uid, providerId: p.providerId, email: p.email, displayName: p.displayName, photoURL: p.photoURL })),
  };
}
const strip = o => JSON.parse(JSON.stringify(o)); // drops undefined fields

async function planUsers() {
  const plan = [], skipped = [], seen = new Map(); // email -> uid already planned
  for (const src of SOURCES) {
    const users = await allUsers(src.auth);
    const keep = src.name === B ? await bPeople(src.db) : () => true;
    let n = 0;
    for (const u of users.filter(keep)) {
      n++;
      if (u.providerData.some(p => p.providerId === 'password')) { skipped.push(`${u.uid} (${src.name}): signs in with a password, not copied`); continue; }
      const e = u.email?.toLowerCase();
      if (e && seen.has(e) && seen.get(e) !== u.uid) { skipped.push(`${u.email} (${src.name}): already comes from ${LUZ} with another ID, so this copy is skipped`); continue; }
      if (e) seen.set(e, u.uid);
      plan.push({ src: src.name, u });
    }
    console.log(`Users in ${src.name} to copy: ${n}`);
  }
  return { plan, skipped };
}
async function copyUsers({ plan, skipped }) {
  const todo = [];
  for (const { src, u } of plan) {
    try { await dstAuth.getUser(u.uid); continue; } catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
    if (u.email) {
      try { const o = await dstAuth.getUserByEmail(u.email); skipped.push(`${u.email} (${src}): already in ${DST} with ID ${o.uid}, not copied`); continue; }
      catch (e) { if (e.code !== 'auth/user-not-found') throw e; }
    }
    todo.push(strip(record(u)));
  }
  let ok = 0;
  for (let i = 0; i < todo.length; i += 1000) {
    const r = await dstAuth.importUsers(todo.slice(i, i + 1000));
    ok += r.successCount;
    r.errors.forEach(e => skipped.push(`${todo[i + e.index].uid}: ${e.error.message}`));
  }
  console.log(`✓ Users copied now: ${ok} (already there before: ${plan.length - todo.length})`);
}

// ---------- documents ----------
const fix = v => v instanceof DocumentReference ? dstDb.doc(v.path)
  : Array.isArray(v) ? v.map(fix)
  : v && typeof v === 'object' && v.constructor === Object ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fix(x)]))
  : v;
async function copyDocs(src, r) {
  const w = dstDb.bulkWriter(); let n = 0, bad = 0;
  w.onWriteError(e => { if (e.failedAttempts < 5) return true; bad++; console.error(`  ✗ ${e.documentRef.path}: ${e.message}`); return false; });
  const put = s => { n++; w.set(dstDb.doc(s.ref.path), fix(s.data())); };
  for (const c of r.cols) for await (const s of walkCol(src.db.collection(c))) put(s);
  for (const d of r.docs) for await (const s of walkDoc(src.db.doc(d))) put(s);
  await w.close();
  console.log(`✓ ${src.name}: ${n - bad} documents written${bad ? `, ${bad} failed` : ''}`);
  return bad;
}

// ---------- run ----------
const lock = dstDb.doc('_move/status');
const locked = (await lock.get()).get('locked') === true;
let problems = 0;
const roster = [];
for (const src of SOURCES) roster.push({ src, r: await roots(src) });

if (STEP === 'copy' || STEP === 'final-copy') {
  if (locked) die(`The final copy was already made, and the sites now write to ${DST}. Copying again would overwrite their new data, so nothing was copied.`);
  for (const { src, r } of roster) problems += await copyDocs(src, r);
  const users = await planUsers();
  await copyUsers(users);
  if (users.skipped.length) { console.log('\nUsers not copied:'); users.skipped.forEach(s => console.log('  - ' + s)); }
} else if (STEP !== 'check') die(`Unknown step "${STEP}".`);

console.log('\nDocuments: old project → new project');
for (const { src, r } of roster) {
  const a = await count(src.db, r), z = await count(dstDb, r);
  for (const k of Object.keys(a)) {
    const good = z[k] >= a[k];
    if (!good && STEP !== 'check') problems++;
    console.log(`  ${good ? '✓' : '·'} ${src.name}/${k}: ${a[k]} → ${z[k]}`);
  }
}
if (STEP === 'check') { const { plan } = await planUsers(); console.log(`Users that would be copied: ${plan.length}`); }
if (locked) console.log(`\nThe final copy was already made (${DST} is locked against more copies).`);

if (problems) die(`${problems} problem(s). Nothing was locked; the sites still use the old projects.`);
if (STEP === 'final-copy') {
  await lock.set({ locked: true, at: new Date() });
  console.log(`\n✓ Final copy done and locked. Now the sites can switch to ${DST}.`);
}
console.log('\nDone. Nothing was deleted anywhere.');
