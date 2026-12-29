/**
 * Real-time Firebase Auth & Firestore sync module for Our Shared Diary (2027).
 * Uses Firebase JS SDK v11.6.0 via gstatic CDN ES modules.
 * Falls back gracefully to local/offline mode when firebase-config.json is unavailable.
 */

const SDK_VERSION = '11.6.0';
const ENTRY_ID_RE = /^[a-zA-Z0-9_-]{3,80}$/;
const MAX_IMAGE_LEN = 650000;

const state = {
  available: false,
  initialized: false,
  user: null,
  status: 'offline',
  error: null,
  needsExternalBrowser: false,
};

let app = null;
let auth = null;
let db = null;
let firebaseFns = null;
let profileUnsub = null;
let entriesUnsub = null;
let entryCreatedAtCache = new Map();
const listeners = new Set();

function isEmbeddedFrame() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function serializeUser(u) {
  if (!u) return null;
  return {
    uid: u.uid,
    email: u.email || '',
    displayName: u.displayName || '',
    photoURL: u.photoURL || '',
  };
}

function snapshotState() {
  return {
    available: state.available,
    user: state.user ? { ...state.user } : null,
    status: state.status,
    error: state.error,
    needsExternalBrowser: state.needsExternalBrowser,
  };
}

function emitState() {
  const snap = snapshotState();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch (err) {
      console.error('DiarySync listener error:', err);
    }
  });
}

function setStatus(status, error = null, extra = {}) {
  state.status = status;
  state.error = error;
  if (typeof extra.needsExternalBrowser === 'boolean') {
    state.needsExternalBrowser = extra.needsExternalBrowser;
  }
  emitState();
}

function logFirestoreError(operation, path, err) {
  const info = {
    operation,
    path,
    code: err?.code || 'unknown',
    message: err?.message || String(err),
    authUid: auth?.currentUser?.uid || null,
    timestamp: new Date().toISOString(),
  };
  console.error('FirestoreErrorInfo:', JSON.stringify(info));
  return info;
}

function clampString(value, maxLen, fallback = '') {
  const raw = typeof value === 'string' ? value : fallback;
  return raw.trim().slice(0, maxLen);
}

function clampNumber(value, fallback, min, max) {
  const num = typeof value === 'number' ? value : parseFloat(value);
  if (!Number.isFinite(num)) return fallback;
  let out = num;
  if (typeof min === 'number' && out < min) out = min;
  if (typeof max === 'number' && out > max) out = max;
  return out;
}

function sanitizeImageRef(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_LEN) return '';
  if (
    /^assets\/[a-zA-Z0-9._/-]+$/.test(trimmed) ||
    /^https:\/\//.test(trimmed) ||
    /^data:image\/(jpeg|jpg|png|webp);base64,/.test(trimmed)
  ) {
    return trimmed;
  }
  return '';
}

function sanitizeEntryId(rawId) {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 80);
  if (ENTRY_ID_RE.test(cleaned)) {
    return cleaned;
  }
  return `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeProfilePayload(data, uid) {
  const now = Date.now();
  const src = data && typeof data === 'object' ? data : {};
  const metaSrc = src.meta && typeof src.meta === 'object' ? src.meta : {};

  // Keep meta strictly under 30 keys as required by firestore.rules
  const meta = {};
  const metaKeys = Object.keys(metaSrc).slice(0, 30);
  for (const k of metaKeys) {
    const val = metaSrc[k];
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      meta[k] = val;
    }
  }

  const payload = {
    ownerId: uid,
    meta,
    updatedAt: now > 0 ? now : 1,
  };

  if (Array.isArray(src.stats)) {
    payload.stats = src.stats.slice(0, 12);
  }
  if (Array.isArray(src.chapters)) {
    payload.chapters = src.chapters.slice(0, 40);
  }
  if (Array.isArray(src.traits)) {
    payload.traits = src.traits.slice(0, 30);
  }
  if (Array.isArray(src.soundtrack)) {
    payload.soundtrack = src.soundtrack.slice(0, 20);
  }
  if (Array.isArray(src.wishes)) {
    payload.wishes = src.wishes.slice(0, 80);
  }
  if (Array.isArray(src.deckHighlights)) {
    payload.deckHighlights = src.deckHighlights.slice(0, 16);
  }
  if (src.letter && typeof src.letter === 'object' && !Array.isArray(src.letter)) {
    const letter = {};
    const letterKeys = Object.keys(src.letter).slice(0, 12);
    for (const k of letterKeys) {
      letter[k] = src.letter[k];
    }
    payload.letter = letter;
  }

  return payload;
}

function sanitizeEntryPayload(entry, uid, existingCreatedAt) {
  const now = Date.now();
  const baseCreated =
    typeof existingCreatedAt === 'number' && Number.isFinite(existingCreatedAt) && existingCreatedAt > 0
      ? Math.floor(existingCreatedAt)
      : typeof entry.createdAt === 'number' && Number.isFinite(entry.createdAt) && entry.createdAt > 0
        ? Math.floor(entry.createdAt)
        : now;

  const updatedAt = Math.max(now, baseCreated);
  const title = clampString(entry.title, 160) || 'Untitled Memory';
  const story = clampString(entry.story, 4000);
  const date = clampString(entry.date, 80);
  const location = clampString(entry.location, 120);
  const caption = clampString(entry.caption, 200);
  const tag = clampString(entry.tag, 40) || 'Memory';
  const author = clampString(entry.author, 40) || 'Us';
  const mood = clampString(entry.mood, 40) || 'Sweet';
  const image = sanitizeImageRef(entry.image);
  const tilt = Math.round(clampNumber(entry.tilt, 0, -6, 6) * 100) / 100;
  const sortOrder = clampNumber(entry.sortOrder, baseCreated, -1e15, 1e15);

  return {
    ownerId: uid,
    title,
    date,
    location,
    caption,
    story,
    image,
    tag,
    author,
    mood,
    tilt,
    sortOrder,
    createdAt: baseCreated,
    updatedAt,
  };
}

function sortEntriesClientSide(entries) {
  return [...entries].sort((a, b) => {
    const ao = typeof a.sortOrder === 'number' ? a.sortOrder : Number.MAX_SAFE_INTEGER;
    const bo = typeof b.sortOrder === 'number' ? b.sortOrder : Number.MAX_SAFE_INTEGER;
    if (ao !== bo) return ao - bo;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

function stopListeners() {
  if (typeof profileUnsub === 'function') {
    profileUnsub();
    profileUnsub = null;
  }
  if (typeof entriesUnsub === 'function') {
    entriesUnsub();
    entriesUnsub = null;
  }
}

function formatAuthError(err) {
  const code = err?.code || '';
  if (code === 'auth/popup-blocked') {
    return {
      message: 'Sign-in popup was blocked. Please allow popups or open this diary in your browser.',
      needsExternalBrowser: true,
    };
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      message: 'Sign-in was cancelled before finishing.',
      needsExternalBrowser: isEmbeddedFrame(),
    };
  }
  if (code === 'auth/unauthorized-domain') {
    return {
      message: 'This address is not authorized for Google Sign-In. Try opening from localhost or the live URL.',
      needsExternalBrowser: true,
    };
  }
  if (code === 'auth/network-request-failed') {
    return {
      message: 'Network issue while signing in. Your diary is still safe locally.',
      needsExternalBrowser: false,
    };
  }
  return {
    message: err?.message || 'Could not sign in with Google right now.',
    needsExternalBrowser: isEmbeddedFrame(),
  };
}

function normalizeLocalhostUrl() {
  if (window.location.hostname === '127.0.0.1') {
    const url = new URL(window.location.href);
    url.hostname = 'localhost';
    return url.toString();
  }
  return null;
}

async function initFirebase() {
  if (state.initialized) return;
  state.initialized = true;

  if (window.location.protocol === 'file:') {
    state.available = false;
    setStatus('offline', 'Running locally (file://). Open the live link to sync across both devices.');
    return;
  }

  let config;
  try {
    const res = await fetch('./firebase-config.json', { cache: 'no-store' });
    if (!res.ok) {
      state.available = false;
      setStatus('offline', 'Cloud sync is not configured right now.');
      return;
    }
    config = await res.json();
    if (!config || !config.apiKey || !config.projectId || !config.appId) {
      state.available = false;
      setStatus('offline', 'Cloud sync configuration is incomplete.');
      return;
    }
  } catch {
    state.available = false;
    setStatus('offline', 'Offline mode — diary entries stay saved on this device.');
    return;
  }

  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app.js`),
      import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-auth.js`),
      import(`https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-firestore.js`),
    ]);

    firebaseFns = {
      ...appMod,
      ...authMod,
      ...fsMod,
    };

    app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(config);
    auth = authMod.getAuth(app);
    db = fsMod.getFirestore(app, config.firestoreDatabaseId || '(default)');

    state.available = true;
    state.needsExternalBrowser = isEmbeddedFrame();

    authMod.onAuthStateChanged(auth, (fbUser) => {
      state.user = serializeUser(fbUser);
      if (fbUser) {
        setStatus('synced', null);
      } else {
        stopListeners();
        entryCreatedAtCache.clear();
        setStatus('signed-out', null);
      }
    });
  } catch (err) {
    console.error('Firebase init failed:', err);
    state.available = false;
    setStatus('offline', 'Cloud sync could not load. Diary still works locally.');
  }
}

async function signIn() {
  if (!state.available || !auth || !firebaseFns) {
    return {
      ok: false,
      error: 'Cloud sync is unavailable right now. Your diary is saved locally.',
      needsExternalBrowser: isEmbeddedFrame(),
    };
  }

  const localhostRedirect = normalizeLocalhostUrl();
  if (localhostRedirect) {
    window.location.replace(localhostRedirect);
    return { ok: false, error: 'Switching to localhost for Google Sign-In...' };
  }

  if (isEmbeddedFrame()) {
    state.needsExternalBrowser = true;
  }

  setStatus('syncing', null);
  try {
    const provider = new firebaseFns.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await firebaseFns.signInWithPopup(auth, provider);
    state.user = serializeUser(cred.user);
    setStatus('synced', null, { needsExternalBrowser: false });
    return { ok: true, user: state.user };
  } catch (err) {
    const friendly = formatAuthError(err);
    setStatus('error', friendly.message, {
      needsExternalBrowser: friendly.needsExternalBrowser,
    });
    return {
      ok: false,
      error: friendly.message,
      needsExternalBrowser: friendly.needsExternalBrowser,
    };
  }
}

async function signOut() {
  stopListeners();
  entryCreatedAtCache.clear();
  if (!auth || !firebaseFns) {
    state.user = null;
    setStatus('signed-out', null);
    return { ok: true };
  }
  try {
    await firebaseFns.signOut(auth);
    state.user = null;
    setStatus('signed-out', null);
    return { ok: true };
  } catch (err) {
    const msg = err?.message || 'Could not sign out.';
    setStatus('error', msg);
    return { ok: false, error: msg };
  }
}

function startListeners({ onProfile, onEntries } = {}) {
  stopListeners();
  if (!db || !firebaseFns || !auth?.currentUser) {
    return () => {};
  }

  const uid = auth.currentUser.uid;
  const profileRef = firebaseFns.doc(db, 'diaries', uid);
  const entriesQuery = firebaseFns.query(
    firebaseFns.collection(db, 'diary_entries'),
    firebaseFns.where('ownerId', '==', uid)
  );

  profileUnsub = firebaseFns.onSnapshot(
    profileRef,
    (snap) => {
      if (snap.exists() && typeof onProfile === 'function') {
        onProfile(snap.data());
      }
      if (state.status !== 'synced') {
        setStatus('synced', null);
      }
    },
    (err) => {
      logFirestoreError('listen_profile', `diaries/${uid}`, err);
      setStatus('error', 'Could not sync diary settings.');
    }
  );

  entriesUnsub = firebaseFns.onSnapshot(
    entriesQuery,
    (snapshot) => {
      const list = [];
      const nextCache = new Map();
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data && typeof data.createdAt === 'number') {
          nextCache.set(docSnap.id, data.createdAt);
        }
        list.push({
          ...data,
          id: docSnap.id,
        });
      });
      entryCreatedAtCache = nextCache;
      if (typeof onEntries === 'function') {
        onEntries(sortEntriesClientSide(list));
      }
      if (state.status !== 'synced') {
        setStatus('synced', null);
      }
    },
    (err) => {
      logFirestoreError('listen_entries', 'diary_entries', err);
      setStatus('error', 'Could not sync diary entries.');
    }
  );

  return stopListeners;
}

async function saveProfile(data) {
  if (!db || !firebaseFns || !auth?.currentUser) {
    return { ok: false, error: 'Not signed in.' };
  }
  const uid = auth.currentUser.uid;
  const path = `diaries/${uid}`;
  const payload = sanitizeProfilePayload(data, uid);

  setStatus('syncing', null);
  try {
    await firebaseFns.setDoc(firebaseFns.doc(db, 'diaries', uid), payload);
    setStatus('synced', null);
    return { ok: true };
  } catch (err) {
    logFirestoreError('save_profile', path, err);
    const msg = 'Could not sync diary changes to the cloud.';
    setStatus('error', msg);
    return { ok: false, error: msg };
  }
}

async function upsertEntry(entry) {
  if (!db || !firebaseFns || !auth?.currentUser) {
    return { ok: false, error: 'Not signed in.' };
  }
  const uid = auth.currentUser.uid;
  const entryId = sanitizeEntryId(entry?.id);
  const path = `diary_entries/${entryId}`;
  const ref = firebaseFns.doc(db, 'diary_entries', entryId);

  setStatus('syncing', null);
  try {
    let existingCreatedAt = entryCreatedAtCache.get(entryId);
    if (typeof existingCreatedAt !== 'number') {
      try {
        const existingSnap = await firebaseFns.getDoc(ref);
        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          if (existingData && typeof existingData.createdAt === 'number') {
            existingCreatedAt = existingData.createdAt;
          }
        }
      } catch (lookupErr) {
        const code = lookupErr?.code || '';
        if (code !== 'permission-denied' && code !== 'not-found') {
          throw lookupErr;
        }
        // Under firestore.rules, get on a non-existent doc evaluates resource as null
        // and throws permission-denied. Proceed to setDoc create for new entries.
      }
    }

    const payload = sanitizeEntryPayload(entry || {}, uid, existingCreatedAt);
    await firebaseFns.setDoc(ref, payload);
    entryCreatedAtCache.set(entryId, payload.createdAt);
    setStatus('synced', null);
    return { ok: true, id: entryId, entry: { ...payload, id: entryId } };
  } catch (err) {
    logFirestoreError('upsert_entry', path, err);
    const msg = 'Could not save this event to the cloud. Check your connection or photo size.';
    setStatus('error', msg);
    return { ok: false, error: msg };
  }
}

async function deleteEntry(entryId) {
  if (!db || !firebaseFns || !auth?.currentUser) {
    return { ok: false, error: 'Not signed in.' };
  }
  const safeId = sanitizeEntryId(entryId);
  const path = `diary_entries/${safeId}`;

  setStatus('syncing', null);
  try {
    await firebaseFns.deleteDoc(firebaseFns.doc(db, 'diary_entries', safeId));
    entryCreatedAtCache.delete(safeId);
    setStatus('synced', null);
    return { ok: true, id: safeId };
  } catch (err) {
    logFirestoreError('delete_entry', path, err);
    const msg = 'Could not delete this event from the cloud.';
    setStatus('error', msg);
    return { ok: false, error: msg };
  }
}

async function seedIfEmpty(localData) {
  if (!db || !firebaseFns || !auth?.currentUser) {
    return { ok: false, seeded: false, error: 'Not signed in.' };
  }
  const uid = auth.currentUser.uid;
  const profileRef = firebaseFns.doc(db, 'diaries', uid);

  setStatus('syncing', null);
  try {
    const profileSnap = await firebaseFns.getDoc(profileRef);
    if (profileSnap.exists()) {
      setStatus('synced', null);
      return { ok: true, seeded: false };
    }

    const profilePayload = sanitizeProfilePayload(localData, uid);
    await firebaseFns.setDoc(profileRef, profilePayload);

    const memories = Array.isArray(localData?.memories) ? localData.memories : [];
    const baseTime = Date.now() - memories.length * 1000;

    const batch = firebaseFns.writeBatch(db);
    memories.forEach((mem, idx) => {
      const entryId = sanitizeEntryId(mem?.id || `mem_${idx + 1}`);
      const createdAt = baseTime + idx * 1000;
      const entryPayload = sanitizeEntryPayload(
        {
          ...mem,
          sortOrder: typeof mem?.sortOrder === 'number' ? mem.sortOrder : idx,
        },
        uid,
        createdAt
      );
      entryCreatedAtCache.set(entryId, entryPayload.createdAt);
      batch.set(firebaseFns.doc(db, 'diary_entries', entryId), entryPayload);
    });

    await batch.commit();
    setStatus('synced', null);
    return { ok: true, seeded: true };
  } catch (err) {
    logFirestoreError('seed_if_empty', `diaries/${uid}`, err);
    const msg = 'Could not seed initial diary entries to the cloud.';
    setStatus('error', msg);
    return { ok: false, seeded: false, error: msg };
  }
}

const api = {
  isAvailable: () => state.available,
  getUser: () => (state.user ? { ...state.user } : null),
  getStatus: () => state.status,
  getLastError: () => state.error,
  needsExternalBrowser: () => state.needsExternalBrowser,
  onStateChange(cb) {
    if (typeof cb !== 'function') return () => {};
    listeners.add(cb);
    cb(snapshotState());
    return () => {
      listeners.delete(cb);
    };
  },
  signIn,
  signOut,
  startListeners,
  saveProfile,
  upsertEntry,
  deleteEntry,
  seedIfEmpty,
};

window.DiarySync = api;

initFirebase().finally(() => {
  window.dispatchEvent(new CustomEvent('diary-sync-ready', { detail: api }));
});
