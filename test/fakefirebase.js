// Minimal in-memory stand-in for the Firebase compat SDK (app, auth, firestore) used by the page.
if (window.top !== window) { /* frames (the map embed) don't get the stand-in */ } else (function () {
  const SERVER_TS = { __ts: true }; const DELETE = { __del: true };
  class Timestamp { constructor(ms, ns) { this.ms = ms; this.seconds = Math.floor(ms / 1000); this.nanoseconds = ns != null ? ns : (ms % 1000) * 1e6; } toMillis() { return this.ms; } toDate() { return new Date(this.ms); } static fromDate(d) { return new Timestamp(d.getTime()); } static now() { return new Timestamp(Date.now()); } }
  const store = new Map(); // path -> data
  const listeners = new Set();
  let autoId = 0; let failNext = null; let latency = 30;
  // how long a listener waits for its first answer; a suite can set window.__fakeFirstSnapMs to look at the page while it is still loading
  const FIRST_MS = window.__fakeFirstSnapMs || 5;
  // optional security-rules stand-in: { get(path, user, store) -> bool, write(ops, user, before, after) -> bool }
  let rules = null;
  const denied = () => Promise.reject(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));
  function afterOf(ops) { const after = new Map(store); ops.forEach(op => { const cur = after.get(op.path); if (op.type === 'delete') { after.delete(op.path); return; } const data = {}; for (const k of Object.keys(op.data)) if (op.data[k] !== DELETE) data[k] = op.data[k]; const next = op.type === 'set' && !op.merge ? data : Object.assign({}, cur || {}, data); for (const k of Object.keys(op.data)) if (op.data[k] === DELETE) delete next[k]; after.set(op.path, next); }); return after; }
  const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o, (k, v) => v instanceof Timestamp ? { __tsv: v.ms, __ns: v.nanoseconds } : v), (k, v) => v && typeof v === 'object' && '__tsv' in v ? new Timestamp(v.__tsv, v.__ns) : v);
  const pendingPaths = new Set();
  // What the real SDK refuses in the data of a write, at the call itself (set() / update() throw, nothing is sent):
  // undefined, a list directly inside a list, things that are not plain data, serverTimestamp() inside a list, delete()
  // anywhere but the top level of an update or a merge. The wording is the SDK's, so the page shows what it would show
  // live. Why this is here: up to build v32 the teams were stored as a list of lists. The stand-in took that, Firestore
  // does not ("Nested arrays are not supported"), so saving teams failed on the real database only (found 28 Nov 2026).
  // A suite can switch the checks off with window.__fakeLoose = true, to stand in for the old behaviour.
  // (compared with the real SDK, firebase 10.12.2, on several thousand generated shapes: same verdict and same words; run36)
  const fieldStr = segs => segs.map(x => { x = x.replace(/\\/g, '\\\\').replace(/`/g, '\\`'); return /^[_a-zA-Z][_a-zA-Z0-9]*$/.test(x) ? x : '`' + x + '`'; }).join('.');
  // segs: the path of the field as a list of names, or null where the SDK names none (inside a list)
  function invalidData(fn, why, docPath, segs) { const e = new Error('Function ' + fn + '() called with invalid data. ' + why + ' (found' + (segs && segs.length ? ' in field ' + fieldStr(segs) : '') + ' in document ' + docPath + ')'); e.code = 'invalid-argument'; e.name = 'FirebaseError'; return e; }
  function checkData(fn0, docPath, data, kind) {
    if (window.__fakeLoose) return;
    let fn = fn0;
    if (data === null || typeof data !== 'object' || Array.isArray(data) || data instanceof Timestamp || data instanceof Date) throw invalidData(fn, 'Data must be an object, but it was: ' + (Array.isArray(data) ? 'an array' : data === null ? 'null' : typeof data === 'object' ? 'a custom ' + data.constructor.name + ' object' : typeof data === 'string' ? JSON.stringify(data) : String(data)), docPath, null);
    // a name of a field: not empty, not __like_this__. The message carries the path including that name.
    const child = (name, path) => { const c = path ? path.concat([name]) : null; if (name.length === 0) throw invalidData(fn, 'Document fields must not be empty', docPath, c); if (/^__.*__$/.test(name)) throw invalidData(fn, 'Document fields cannot begin and end with "__"', docPath, c); return c; };
    // el: the value is an element of a list (only there a list is refused). path: null once inside a list.
    const walk = (v, path, el, top) => {
      if (v === undefined) throw invalidData(fn, 'Unsupported field value: undefined', docPath, path);
      if (v === null || typeof v === 'string' || typeof v === 'boolean' || typeof v === 'number') return;   // NaN and Infinity are stored as they are
      if (typeof v === 'function') throw invalidData(fn, 'Unsupported field value: a function', docPath, path);
      if (typeof v === 'symbol' || typeof v === 'bigint') throw invalidData(fn, 'Unsupported field value: ' + String(typeof v), docPath, path);
      if (v === SERVER_TS) { if (el || !path) throw invalidData(fn, 'FieldValue.serverTimestamp() is not currently supported inside arrays', docPath, path); return; }
      if (v === DELETE) { if (el || !path) throw invalidData(fn, 'FieldValue.delete() is not currently supported inside arrays', docPath, path); if (kind === 'set') throw invalidData(fn, 'FieldValue.delete() cannot be used with set() unless you pass {merge:true}', docPath, path); if (kind === 'update' && !top) throw invalidData(fn, 'FieldValue.delete() can only appear at the top level of your update data', docPath, path); return; }   // in a merge it may sit at any depth
      if (isArr(v)) { const name = 'FieldValue.' + (v.__au ? 'arrayUnion' : 'arrayRemove'); if (el || !path) throw invalidData(fn, name + '() is not currently supported inside arrays', docPath, path); const outer = fn; fn = name; try { (v.__au || v.__ar).forEach(x => walk(x, null, true, false)); } finally { fn = outer; } return; }   // what is wrong inside it is reported under its own name
      if (v instanceof Timestamp || v instanceof Date) return;
      if (Array.isArray(v)) { if (el) throw invalidData(fn, 'Nested arrays are not supported', docPath, path); v.forEach(x => walk(x, null, true, false)); return; }
      const proto = Object.getPrototypeOf(v);
      if (proto !== Object.prototype && proto !== null) throw invalidData(fn, 'Unsupported field value: a custom ' + ((v.constructor && v.constructor.name) || 'Object') + ' object', docPath, path);
      // a map: its values are fields again, also when the map itself sits in a list (a list of maps that hold lists is fine)
      Object.keys(v).forEach(k => walk(v[k], child(k, path), false, false));
    };
    Object.keys(data).forEach(k => {
      if (kind !== 'update') { walk(data[k], child(k, []), false, true); return; }
      // update(): a key is a path. The SDK reads "a.b" as field b inside a; this stand-in keeps keys as they are, so it refuses dots instead of storing something else than Firestore would.
      if (/[~*\/\[\]]/.test(k)) throw invalidData(fn, 'Invalid field path (' + k + "). Paths must not contain '~', '*', '/', '[', or ']'", docPath, null);
      const parts = k.split('.'); if (parts.some(x => x.length === 0)) throw invalidData(fn, 'Invalid field path (' + k + "). Paths must not be empty, begin with '.', end with '.', or contain '..'", docPath, null);
      if (parts.some(x => /^__.*__$/.test(x))) throw invalidData(fn, 'Document fields cannot begin and end with "__"', docPath, parts);
      if (parts.length > 1) { const e = new Error('The stand-in does not model dotted paths in update() ("' + k + '" in ' + docPath + '): Firestore would write a nested field. Teach fakefirebase.js first.'); e.code = 'fake-unsupported'; throw e; }
      walk(data[k], parts, false, true);
    });
  }
  function resolveTs(data, now) { const o = {}; for (const k of Object.keys(data)) { const v = data[k]; o[k] = v === SERVER_TS ? new Timestamp(now) : v; } return o; }
  function snapDoc(path, data) {
    const id = path.split('/').pop();
    return { id, exists: data !== undefined, ref: { id, path }, metadata: { hasPendingWrites: pendingPaths.has(path), fromCache: false },
      data(opts) { if (data === undefined) return undefined; const o = clone(data); for (const k of Object.keys(o)) if (o[k] && o[k].__pending) o[k] = opts && opts.serverTimestamps === 'none' ? null : new Timestamp(o[k].__pending); return o; } };
  }
  function notify() { persist(); listeners.forEach(l => { try { l(); } catch (e) { console.error(e); } }); }
  // Other pages of the same browser context share the data (like other devices on the real database):
  // committed writes are broadcast and applied there too.
  let bc = null; try { bc = new BroadcastChannel('fake-firestore-' + (window.__fakeChannel || 'default')); } catch (e) {}
  const serialize = ops => JSON.stringify(ops, (k, v) => v === SERVER_TS ? { __sts: true } : v === DELETE ? { __del: true } : v instanceof Timestamp ? { __tsv: v.ms, __ns: v.nanoseconds } : v);
  const unserialize = txt => JSON.parse(txt, (k, v) => v && typeof v === 'object' ? (v.__sts ? SERVER_TS : v.__del ? DELETE : '__tsv' in v ? new Timestamp(v.__tsv, v.__ns) : v) : v);
  function applyRemote(ops0, now) {
    const ops = resolveArrays(ops0); // arrayUnion / arrayRemove arrive as such and are applied to this page's copy (like the server applies them to the stored value)
    ops.forEach(op => {
      if (op.type === 'delete') { store.delete(op.path); return; }
      const data = resolveTs(op.data, now); const cur = store.get(op.path);
      if (op.type === 'update' && cur === undefined) return;
      const next = op.type === 'set' && !op.merge ? {} : Object.assign({}, cur || {});
      for (const k of Object.keys(data)) { if (data[k] === DELETE) delete next[k]; else next[k] = data[k]; }
      store.set(op.path, next);
    });
    notify();
  }
  if (bc) bc.onmessage = ev => { try { const m = ev.data; applyRemote(unserialize(m.ops), m.now); } catch (e) { console.error('fake sync', e); } };
  // arrayUnion / arrayRemove are turned into the resulting array against the stored value before anything else
  const isArr = v => v && typeof v === 'object' && (Array.isArray(v.__au) || Array.isArray(v.__ar));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function resolveArrays(ops) {
    return ops.map(op => { if (!op.data || !Object.keys(op.data).some(k => isArr(op.data[k]))) return op; const cur = store.get(op.path) || {}; const data = {};
      for (const k of Object.keys(op.data)) { const v = op.data[k]; if (!isArr(v)) { data[k] = v; continue; } const base = Array.isArray(cur[k]) && !(op.type === 'set' && !op.merge) ? cur[k].slice() : [];
        if (v.__au) { v.__au.forEach(x => { if (!base.some(y => same(x, y))) base.push(x); }); data[k] = base; } else data[k] = base.filter(y => !v.__ar.some(x => same(x, y))); }
      return Object.assign({}, op, { data }); });
  }
  function apply(ops0) {
    const ops = resolveArrays(ops0);
    if (failNext) { const e = failNext; failNext = null; return Promise.reject(e); }
    if (rules && rules.write) { let ok = false; try { ok = rules.write(ops, currentUser, store, afterOf(ops)); } catch (e) { ok = false; } if (!ok) { window.__fake.denials = (window.__fake.denials || []).concat([ops.map(o => o.type + ' ' + o.path)]); return denied(); } }
    // an update of a document that does not exist fails the whole write, after the rules had their say (unless an earlier operation of the batch creates it)
    { const made = new Set(); for (const op of ops) { if (op.type === 'set') made.add(op.path); else if (op.type === 'delete') made.delete(op.path); else if (op.type === 'update' && !store.has(op.path) && !made.has(op.path)) { window.__fake.notFound = (window.__fake.notFound || []).concat([op.path]); return Promise.reject(Object.assign(new Error('No document to update: ' + op.path), { code: 'not-found' })); } } }
    const now = (window.__serverNow || Date.now)();
    // optimistic local write: mark pending, serverTimestamp estimated
    ops.forEach(op => {
      if (op.type === 'delete') return;
      const est = {}; for (const k of Object.keys(op.data)) if (op.data[k] !== DELETE) est[k] = op.data[k] === SERVER_TS ? { __pending: now } : op.data[k];
      const cur = store.get(op.path);
      if (op.type === 'update' && cur === undefined) return;
      const next = op.type === 'set' && !op.merge ? est : Object.assign({}, cur || {}, est);
      for (const k of Object.keys(op.data)) if (op.data[k] === DELETE) delete next[k];
      store.set(op.path, next);
      pendingPaths.add(op.path);
    });
    notify();
    return new Promise(res => setTimeout(() => {
      ops.forEach(op => {
        if (op.type === 'delete') { store.delete(op.path); return; }
        const cur = store.get(op.path) || {}; const fixed = {};
        for (const k of Object.keys(cur)) fixed[k] = cur[k] && cur[k].__pending ? new Timestamp(now) : cur[k];
        store.set(op.path, fixed); pendingPaths.delete(op.path);
      });
      if (bc) { try { bc.postMessage({ ops: serialize(ops0), now }); } catch (e) {} }
      notify(); res();
    }, latency));
  }
  function docRef(path) {
    const id = path.split('/').pop();
    return {
      id, path,
      collection: sub => colRef(path + '/' + sub),
      set: (data, opts) => { checkData('DocumentReference.set', path, data, opts && opts.merge ? 'merge' : 'set'); return apply([{ type: 'set', path, data, merge: !!(opts && opts.merge) }]); },
      update: data => { checkData('DocumentReference.update', path, data, 'update'); return store.has(path) ? apply([{ type: 'update', path, data }]) : Promise.reject(Object.assign(new Error('No document to update'), { code: 'not-found' })); },
      delete: () => apply([{ type: 'delete', path }]),
      get: () => { if (rules && rules.get) { let ok = false; try { ok = rules.get(path, currentUser, store); } catch (e) { ok = false; } if (!ok) { window.__fake.denials = (window.__fake.denials || []).concat([['get ' + path]]); return denied(); } } return Promise.resolve(snapDoc(path, store.get(path))); },
      onSnapshot(a, b, c) { const next = typeof a === 'function' ? a : b; const onErr = typeof a === 'function' ? b : c; if (rules && rules.get) { let ok = false; try { ok = rules.get(path, currentUser, store); } catch (e) { ok = false; } if (!ok) { window.__fake.denials = (window.__fake.denials || []).concat([['listen ' + path]]); setTimeout(() => onErr && onErr(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })), 5); return () => {}; } } const l = () => next(snapDoc(path, store.get(path))); listeners.add(l); setTimeout(l, FIRST_MS); return () => listeners.delete(l); }
    };
  }
  function query(colPath, filters, order, lim) {
    const tsv = v => v && v.__pending ? v.__pending : (v && typeof v.toMillis === 'function' ? v.toMillis() : v);
    const docsNow = () => { let rows = [...store.keys()].filter(p => p.startsWith(colPath + '/') && p.split('/').length === colPath.split('/').length + 1)
      .map(p => [p, store.get(p)]).filter(([p, d]) => filters.every(([f, op, v]) => op === '==' ? d[f] === v : true));
      if (order) rows.sort((a, b) => { const x = tsv(a[1][order[0]]), y = tsv(b[1][order[0]]); const c = x == null ? (y == null ? 0 : 1) : (y == null ? -1 : (x < y ? -1 : (x > y ? 1 : 0))); return order[1] === 'desc' ? -c : c; });
      if (lim) rows = rows.slice(0, lim);
      return rows.map(([p, d]) => snapDoc(p, d)); };
    return {
      where: (f, op, v) => query(colPath, filters.concat([[f, op, v]]), order, lim),
      orderBy: (f, dir) => query(colPath, filters, [f, dir || 'asc'], lim),
      limit: n => query(colPath, filters, order, n),
      get: () => { if (rules && rules.list) { let ok = false; try { ok = rules.list(colPath, currentUser, store); } catch (e) { ok = false; } if (!ok) { window.__fake.denials = (window.__fake.denials || []).concat([['list ' + colPath]]); return denied(); } } return Promise.resolve({ docs: docsNow() }); },
      onSnapshot(a, b, c) { const next = typeof a === 'function' ? a : b; const onErr = typeof a === 'function' ? b : c; if (rules && rules.list) { let ok = false; try { ok = rules.list(colPath, currentUser, store); } catch (e) { ok = false; } if (!ok) { window.__fake.denials = (window.__fake.denials || []).concat([['query ' + colPath]]); setTimeout(() => onErr && onErr(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })), 5); return () => {}; } } const l = () => next({ docs: docsNow(), metadata: { fromCache: false, hasPendingWrites: false } }); listeners.add(l); setTimeout(l, FIRST_MS); return () => listeners.delete(l); }
    };
  }
  function colRef(path) { const q = query(path, []); return Object.assign(q, { path, doc: id => docRef(path + '/' + (id || ('auto' + (++autoId) + Math.random().toString(36).slice(2, 7)))) }); }
  const db = { collection: colRef, batch() { const ops = []; return { set(ref, data, opts) { checkData('WriteBatch.set', ref.path, data, opts && opts.merge ? 'merge' : 'set'); ops.push({ type: 'set', path: ref.path, data, merge: !!(opts && opts.merge) }); }, update(ref, data) { checkData('WriteBatch.update', ref.path, data, 'update'); ops.push({ type: 'update', path: ref.path, data }); }, delete(ref) { ops.push({ type: 'delete', path: ref.path }); }, commit: () => apply(ops) }; } };
  // ---- auth
  const authListeners = new Set(); let currentUser = null; let nextGoogleEmail = 'organizer@example.com'; let nextGoogleName = 'Organizer Person';
  const accounts = {}; let uidSeq = 0; let disabled = {};
  const err = (code) => Promise.reject(Object.assign(new Error(code), { code }));
  function mkUser(uid, email, name, provider) { const u = { uid, email, displayName: name || null, isAnonymous: false, providerData: [{ providerId: provider }], getIdToken: () => Promise.resolve('t'), updateProfile: async p => { u.displayName = p.displayName; if (accounts[email]) accounts[email].name = p.displayName; },
    reauthenticateWithCredential: async c => { const a = accounts[c.email]; if (!a || a.pw !== c.password) return err('auth/invalid-credential'); },
    updatePassword: async pw => { if (pw.length < 6) return err('auth/weak-password'); accounts[email].pw = pw; },
    reauthenticateWithPopup: async () => { window.__fake.reauthPopups = (window.__fake.reauthPopups || 0) + 1; },
    delete: async () => { delete accounts[email]; window.__fake.deletedUsers = (window.__fake.deletedUsers || []).concat([uid]); setUser(null); } }; return u; }
  function setUser(u) { currentUser = u; auth.currentUser = u; persist(); authListeners.forEach(l => setTimeout(() => l(u), 0)); }
  const auth = {
    currentUser: null,
    onAuthStateChanged(l) { authListeners.add(l); setTimeout(() => l(currentUser), 0); return () => authListeners.delete(l); },
    signInAnonymously() { return err('auth/should-not-be-used'); },
    signInWithPopup() { if (disabled.google) return err('auth/operation-not-allowed'); const e = nextGoogleEmail; if (!accounts[e]) accounts[e] = { uid: 'g' + (++uidSeq), name: nextGoogleName, provider: 'google.com' }; const u = mkUser(accounts[e].uid, e, accounts[e].name, 'google.com'); setUser(u); return Promise.resolve({ user: u }); },
    signInWithRedirect() { return auth.signInWithPopup(); },
    getRedirectResult() { return Promise.resolve({ user: null }); },
    createUserWithEmailAndPassword(e, pw) { if (disabled.password) return err('auth/operation-not-allowed'); if (accounts[e]) return err('auth/email-already-in-use'); if (pw.length < 6) return err('auth/weak-password'); accounts[e] = { uid: 'p' + (++uidSeq), pw, provider: 'password' }; const u = mkUser(accounts[e].uid, e, null, 'password'); setUser(u); return Promise.resolve({ user: u }); },
    signInWithEmailAndPassword(e, pw) { const a = accounts[e]; if (!a || a.pw !== pw) return err('auth/invalid-credential'); const u = mkUser(a.uid, e, a.name, 'password'); setUser(u); return Promise.resolve({ user: u }); },
    sendPasswordResetEmail(e) { window.__fake.resetSent = e; return Promise.resolve(); },
    signOut() { setUser(null); return Promise.resolve(); }
  };
  // Optional (window.__fakePersist, set by a suite before this script): data, accounts and the signed-in user survive a
  // reload of the same tab, like with the real SDK (the sign-in is remembered, the data comes back from the server).
  // Without the flag a reload starts from the seed again, which is what the older suites expect.
  // The state travels in window.name: it stays with the tab across a reload and is read synchronously (sessionStorage
  // came back empty in about one of six reloads of a file:// page in this headless browser).
  const PERSIST = !!window.__fakePersist; const PKEY = '__fake_state:';
  function persist() { if (!PERSIST) return; try { window.name = PKEY + JSON.stringify({ store: [...store.entries()], accounts, uidSeq, autoId, user: currentUser ? currentUser.email : null }, (k, v) => v instanceof Timestamp ? { __tsv: v.ms, __ns: v.nanoseconds } : v); } catch (e) { console.error('fake persist', e); } }
  if (PERSIST) {
    try { const raw = String(window.name || ''); if (raw.indexOf(PKEY) === 0) { const st = JSON.parse(raw.slice(PKEY.length), (k, v) => v && typeof v === 'object' && '__tsv' in v ? new Timestamp(v.__tsv, v.__ns) : v);
      st.store.forEach(([k, v]) => store.set(k, v)); Object.assign(accounts, st.accounts); uidSeq = st.uidSeq; autoId = st.autoId;
      const a = st.user && accounts[st.user]; if (a) { currentUser = mkUser(a.uid, st.user, a.name, a.provider); auth.currentUser = currentUser; } } } catch (e) { console.error('fake restore', e); }
    window.addEventListener('pagehide', persist);
  }
  function GoogleAuthProvider() { this.setCustomParameters = () => {}; }
  const EmailAuthProvider = { credential: (email, password) => ({ email, password }) };
  const firestoreFn = () => db; firestoreFn.FieldValue = { serverTimestamp: () => SERVER_TS, delete: () => DELETE, arrayUnion: (...xs) => ({ __au: xs }), arrayRemove: (...xs) => ({ __ar: xs }) }; firestoreFn.Timestamp = Timestamp;
  const authFn = () => auth; authFn.GoogleAuthProvider = GoogleAuthProvider; authFn.EmailAuthProvider = EmailAuthProvider;
  window.firebase = { apps: [], initializeApp(c) { this.apps.push({ options: c }); window.__fbConfig = c; return this.apps[0]; }, app() { return this.apps[0]; }, firestore: firestoreFn, auth: authFn };
  window.__fake = {
    store, notify, Timestamp,
    seed(path, data) { checkData('seed', path, data, 'set'); store.set(path, data); notify(); },   // a suite can only seed what Firestore could hold
    failNext(code) { failNext = Object.assign(new Error(code), { code }); },
    setGoogleEmail(e, n) { nextGoogleEmail = e; if (n) nextGoogleName = n; }, disable(k, v) { disabled[k] = v; }, setLatency(ms) { latency = ms; },
    setRules(r) { rules = r; }, isServerTs: v => v === SERVER_TS, isDelete: v => v === DELETE, get user() { return currentUser; },
    seedAccount(email, a) { accounts[email] = Object.assign({ uid: 'x' + (++uidSeq), provider: 'google.com' }, a); },
    dump() { const o = {}; store.forEach((v, k) => { o[k] = clone(v); }); return o; }
  };
})();
