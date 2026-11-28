// Saving teams on the real database (build v33). Koray, 28 Nov 2026 12:16: "We have a bug when I click generate
// roster" / "it is when i click the save button after the roster", with the message "Function WriteBatch.update()
// called with invalid data. Nested arrays are not supported (found in document sessions/2026-11-28)".
//
// The page keeps teams as a list of lists of names and, up to build v32, sent that to Firestore as it was. Firestore
// takes no list directly inside a list, so every save of teams was refused by the SDK, at the call, before anything
// was sent. The stand-in of these suites took the shape, which is why no suite saw it. Since this build the stand-in
// refuses what the SDK refuses (fakefirebase.js: checkData), and teams are stored as a list of maps
// ({ teams: [{ p: [names] }, …], b, c }) and read back into the page's shape at the edge of the Firebase backend.
//
// A. the stand-in refuses what the SDK refuses, in the SDK's words; and, where the real SDK is installed next to
// playwright (npm install firebase@10.12.2), the two are compared on a few thousand generated shapes of data
// B. build v32 (live when the bug was found): the bug, reproduced   C. this build: generate, save, read, edit, a
// device without the draft, played, Previous sessions, reopen   D. a save that fails for another reason
// E. a v32 page next to teams stored in the new shape
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = process.env.OLD || '/home/claude/fbwork/v12/index.v32.html';   // the page that was live when the bug was found
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const J = x => JSON.stringify(x);
const NESTED = 'Nested arrays are not supported';
// One organizer and eight players, all paid, on the list of a session for 8 (one court 4v4). A session played last week
// has its teams stored the way this build stores them.
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }; const A = day(2), H = day(-5); window.__A = A; window.__H = H;
  const P = [['uOrg', 'Gürkan', 'organizer'], ['uAna', 'Ana', 'ana'], ['uBen', 'Ben', 'ben'], ['uCem', 'Cem', 'cem'], ['uDia', 'Dia', 'dia'], ['uEve', 'Eve', 'eve'], ['uFay', 'Fay', 'fay'], ['uGus', 'Gus', 'gus'], ['uHal', 'Hal', 'hal']];
  P.forEach(([uid, name, mail]) => f.seedAccount(mail + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {});
  f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionIds: [A], currentSessionId: A, levelsConverted: true, pageUrl: 'https://example.com/v/' });
  const sess = (id, x) => f.seed('sessions/' + id, Object.assign({ date: id, time: '19:00', place: 'East61', capacity: 8, benchCap: 4, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: new f.Timestamp(Date.now() - 9 * 86400e3) }, x));
  sess(A, {});
  sess(H, { status: 'played', playedAt: new f.Timestamp(Date.now() - 5 * 86400e3), roster: { teams: [{ p: ['Ana', 'Ben', 'Cem', 'Dia'] }, { p: ['Eve', 'Fay', 'Gus', 'Hal'] }], b: [], c: ['4v4'] }, summary: { attendees: P.slice(1).map(([uid, name]) => ({ key: H + '_' + uid, uid, name, paid: true, noshow: false, guestOf: '' })) } });
  P.forEach(([uid, name, mail], i) => { f.seed('players/' + uid, { name, lvl: 3 + (i % 5), email: mail + '@example.com', createdAt: new f.Timestamp(1 + i) }); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  P.slice(1).forEach(([uid, name], i) => { f.seed('signups/' + A + '_' + uid, { sessionId: A, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }); f.seed('signups/' + H + '_' + uid, { sessionId: H, name, uid, createdAt: new f.Timestamp(500 + i), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }); });
};
const mkPage = async (ctx, file) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(300); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); if (await page.$('[data-act="survey-later"]')) { await page.click('[data-act="survey-later"]'); await sleep(120); } };
const toastText = page => page.evaluate(() => { const t = document.querySelector('#vb-toast'); return t && t.classList.contains('on') ? t.textContent : ''; });
const errBox = page => page.evaluate(() => { const e = document.querySelector('.note.bad.banner span'); return e ? e.textContent : ''; });
const editorTeams = page => page.evaluate(() => [...document.querySelectorAll('.team[data-team]')].map(t => [...t.querySelectorAll('.chip[data-act="roster-chip"]')].map(c => c.textContent.trim())));
// the section "Final roster" that everybody sees, not the editor or its preview
const shownTeams = page => page.evaluate(() => { const s = [...document.querySelectorAll('section')].find(x => { const h = x.querySelector(':scope > h2.sec'); return h && /^Final roster/.test(h.textContent.trim()); }); return s ? [...s.querySelectorAll('.court .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())) : []; });
// ---- data for the comparison with the real SDK: values described in JSON, with markers for what JSON cannot say. Both sides
//      build the same value from a description and answer "accepted" or with the message of the refusal.
const SHARED = `
function build(d, T) {
  if (d === null || typeof d !== 'object') return d;
  if (Array.isArray(d)) return d.map(x => build(x, T));
  if ('$list' in d) return d.$list.map(x => build(x, T));
  if ('$map' in d) { const o = {}; Object.keys(d.$map).forEach(k => { o[k] = build(d.$map[k], T); }); return o; }
  if ('$date' in d) return new Date(86400000); if ('$ts' in d) return T.ts(d.$ts); if ('$undef' in d) return undefined; if ('$fn' in d) return function () {}; if ('$mapobj' in d) return new Map(); if ('$nan' in d) return NaN;
  if ('$server' in d) return T.server(); if ('$del' in d) return T.del(); if ('$union' in d) return T.union(d.$union.map(x => build(x, T))); if ('$remove' in d) return T.remove(d.$remove.map(x => build(x, T)));
  throw new Error('odd description');
}
function answers(cases, fsx, T) {
  const ref = fsx.collection('sessions').doc('2026-11-28'); const quiet = p => { if (p && p.catch) p.catch(() => {}); };
  return cases.map(c => { try { const data = {}; Object.keys(c.data).forEach(k => { data[k] = build(c.data[k], T); });
      if (c.op === 'batch.set') fsx.batch().set(ref, data); else if (c.op === 'batch.merge') fsx.batch().set(ref, data, { merge: true }); else if (c.op === 'batch.update') fsx.batch().update(ref, data);
      else if (c.op === 'doc.set') quiet(ref.set(data)); else if (c.op === 'doc.merge') quiet(ref.set(data, { merge: true })); else quiet(ref.update(data));
      return 'accepted'; } catch (e) { return e.message; } });
}`;
function makeCases(count, seed) {
  let a = seed; const rnd = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const LEAVES = [null, true, false, 0, 1.5, -3, '', 'x', 'Ana', { $date: 1 }, { $ts: 5 }, { $undef: 1 }, { $fn: 1 }, { $mapobj: 1 }, { $nan: 1 }, { $server: 1 }, { $del: 1 }, { $union: ['a', 'b'] }, { $remove: ['a'] }, { $union: [['a']] }, { $union: [{ $undef: 1 }] }];
  const KEYS = ['a', 'b', 'name', 'roster', 't', 'p', '', 'a.b', '~x', '__x__', 'x/y', 'a..b', '.a', 'ü ö', '[0]', 'x*'];
  const OPS = ['batch.set', 'batch.merge', 'batch.update', 'doc.set', 'doc.merge', 'doc.update']; const pick = l => l[Math.floor(rnd() * l.length)];
  const gen = depth => { const r = rnd(); if (depth <= 0 || r < 0.42) return pick(LEAVES);
    if (r < 0.72) { const n = Math.floor(rnd() * 3); const o = []; for (let i = 0; i <= n; i++) o.push(gen(depth - 1)); return { $list: o }; }
    const n = Math.floor(rnd() * 3); const o = {}; for (let i = 0; i <= n; i++) o[pick(KEYS)] = gen(depth - 1); return { $map: o }; };
  const L = x => ({ $list: x }), M = x => ({ $map: x }); const out = [];
  // by hand first: what this page writes, and what it wrote up to build v32
  [{ roster: M({ t: L([L(['Ana', 'Ben']), L(['Cem', 'Dia'])]), b: L([]), c: L(['2v2']) }) }, { roster: M({ teams: L([M({ p: L(['Ana', 'Ben']) }), M({ p: L(['Cem', 'Dia']) })]), b: L([]), c: L(['2v2']) }) },
    { summary: M({ attendees: L([M({ key: 'k', uid: '', name: 'Ana', paid: true, noshow: false, guestOf: '', cash: true })]) }) }, { status: 'played', playedAt: { $server: 1 }, summary: M({ attendees: L([]) }) },
    { cash: true, cashAskedAt: { $del: 1 }, cashDeclinedAt: { $del: 1 } }, { cashAskedAt: { $server: 1 } }, { lvl: { $del: 1 } }, { currentSessionIds: { $union: ['2026-11-28'] } }, { currentSessionIds: L([]) }, { roster: null }, { note: { $undef: 1 } },
    { a: L([L([])]) }, { a: L([M({ q: L([L([1])]) })]) }, { a: M({ b: M({ c: L([1, M({ d: L([2]) })]) }) }) }].forEach(d => OPS.forEach(op => out.push({ op, data: d })));
  while (out.length < count) { const n = 1 + Math.floor(rnd() * 3); const d = {}; for (let i = 0; i < n; i++) d[pick(KEYS)] = gen(3); out.push({ op: pick(OPS), data: d }); }
  return out;
}
// a list directly inside a list, anywhere in a value
const nested = v => Array.isArray(v) ? v.some(x => Array.isArray(x) || nested(x)) : v && typeof v === 'object' ? Object.values(v).some(nested) : false;

(async () => {
  const p = path.join(__dirname, 'fb36.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const hasOld = fs.existsSync(OLD); const pOld = path.join(__dirname, 'fb36old.html'); if (hasOld) fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async channel => { const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-GB' }); await ctx.addInitScript(c => { if (window.top !== window) return; window.__fakeChannel = c; }, channel); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed); return ctx; };

  // =================== A. the stand-in refuses what the SDK refuses
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); await page.addInitScript(FAKE); await page.goto('about:blank');
    const R = await page.evaluate(() => { const f = window.__fake; const fsx = firebase.firestore(); const FV = firebase.firestore.FieldValue; const out = {};
      const t = (name, fn) => { try { fn(); out[name] = 'accepted'; } catch (e) { out[name] = e.message + ' [' + e.code + ']'; } };
      const b = () => fsx.batch(); const ref = fsx.collection('sessions').doc('2026-11-28');
      t('lists', () => b().update(ref, { roster: { t: [['Ana', 'Ben'], ['Cem', 'Dia']], b: [], c: ['2v2'] } }));
      t('maps', () => b().update(ref, { roster: { teams: [{ p: ['Ana', 'Ben'] }, { p: ['Cem', 'Dia'] }], b: [], c: ['2v2'] } }));
      t('deepOk', () => b().set(ref, { summary: { attendees: [{ name: 'Ana', tags: ['x'], more: { deep: [1, 2, { z: [3] }] } }] } }));
      t('deepBad', () => b().set(ref, { a: [{ q: [[1]] }] }));
      t('docSet', () => { ref.set({ t: [[1]] }); }); t('docUpdate', () => { ref.update({ t: [[1]] }); });
      t('undef', () => b().update(ref, { note: undefined })); t('undefMap', () => b().set(ref, { a: { b: undefined } })); t('undefList', () => b().set(ref, { a: [1, undefined] }));
      t('tsTop', () => b().update(ref, { at: FV.serverTimestamp() })); t('tsList', () => b().update(ref, { at: [FV.serverTimestamp()] }));
      t('delTop', () => b().update(ref, { x: FV.delete() })); t('delDeep', () => b().update(ref, { x: { y: FV.delete() } })); t('delSet', () => b().set(ref, { x: FV.delete() })); t('delMerge', () => b().set(ref, { x: FV.delete() }, { merge: true }));
      t('union', () => b().update(ref, { ids: FV.arrayUnion('a', 'b') })); t('mapObj', () => b().set(ref, { m: new Map() })); t('fn', () => b().set(ref, { m: () => 1 }));
      t('dates', () => b().set(ref, { d: new Date(), ts: new f.Timestamp(5), n: null, s: '', z: 0, no: false }));
      t('seed', () => f.seed('sessions/x', { roster: { t: [['a']] } })); t('list', () => b().set(ref, [1]));
      window.__fakeLoose = true; t('loose', () => b().update(ref, { roster: { t: [['Ana']] } })); window.__fakeLoose = false;
      return out; });
    check('stand-in: teams as a list of lists are refused, in the words Koray saw live ("Function WriteBatch.update() called with invalid data. Nested arrays are not supported (found in document sessions/2026-11-28)")', R.lists === 'Function WriteBatch.update() called with invalid data. Nested arrays are not supported (found in document sessions/2026-11-28) [invalid-argument]', R.lists);
    check('stand-in: the same teams as a list of maps, each with its list of players, are accepted; so is any depth of lists inside maps inside lists', R.maps === 'accepted' && R.deepOk === 'accepted', [R.maps, R.deepOk]);
    check('stand-in: a list directly inside a list is refused wherever it sits, for set() and update(), on a batch and on a document', [R.deepBad, R.docSet, R.docUpdate].every(x => x.includes(NESTED)) && /DocumentReference\.set\(\)/.test(R.docSet) && /DocumentReference\.update\(\)/.test(R.docUpdate) && /WriteBatch\.set\(\)/.test(R.deepBad), [R.deepBad, R.docSet, R.docUpdate]);
    check('stand-in: undefined is refused, with the field where the SDK names one ("Unsupported field value: undefined (found in field a.b in document …)")', /Unsupported field value: undefined \(found in field note in document/.test(R.undef) && /\(found in field a\.b in document/.test(R.undefMap) && /Unsupported field value: undefined \(found in document/.test(R.undefList), [R.undef, R.undefMap, R.undefList]);
    check('stand-in: the server\'s time and delete() are accepted where Firestore takes them (top level; delete in an update or a merge) and refused elsewhere (inside a list; delete deeper down or in a plain set)', R.tsTop === 'accepted' && /serverTimestamp\(\) is not currently supported inside arrays/.test(R.tsList) && R.delTop === 'accepted' && R.delMerge === 'accepted' && /can only appear at the top level of your update data/.test(R.delDeep) && /cannot be used with set\(\) unless you pass \{merge:true\}/.test(R.delSet), [R.tsTop, R.tsList, R.delTop, R.delDeep, R.delSet, R.delMerge]);
    check('stand-in: plain values, dates, timestamps and arrayUnion are accepted; a Map object, a function and a list as the whole data are refused', R.dates === 'accepted' && R.union === 'accepted' && /a custom Map object/.test(R.mapObj) && /a function/.test(R.fn) && /Data must be an object/.test(R.list), [R.dates, R.union, R.mapObj, R.fn, R.list]);
    check('stand-in: a suite cannot seed what Firestore could not hold either; the checks can be switched off on purpose (window.__fakeLoose)', R.seed.includes(NESTED) && R.loose === 'accepted', [R.seed, R.loose]);
    // ---- the same questions to the real SDK (the version the page loads), offline: a batch checks its data at the call and sends nothing
    const SDK = ['/opt/npm-tools/node_modules/firebase', path.join(__dirname, 'node_modules', 'firebase')].find(d => fs.existsSync(path.join(d, 'package.json')));
    const pageVer = (fs.readFileSync(SRC, 'utf8').match(/FB_VERSION = '([^']+)'/) || [])[1];
    if (!SDK) console.log('note the real Firebase SDK is not installed here (cd /opt/npm-tools && npm install firebase@' + pageVer + '): the comparison with it was skipped');
    else {
      const N = 3000; const cases = makeCases(N, 20261128); const sdkVer = JSON.parse(fs.readFileSync(path.join(SDK, 'package.json'), 'utf8')).version;
      const script = path.join(__dirname, 'fb36sdk.js');
      fs.writeFileSync(script, "const firebase = require(" + J(path.join(SDK, 'compat', 'app')) + "); require(" + J(path.join(SDK, 'compat', 'firestore')) + ");\n" + SHARED + "\nfirebase.initializeApp({ apiKey: 'k', projectId: 'volley-check', appId: '1' }); const fsx = firebase.firestore(); const FV = firebase.firestore.FieldValue;\n" +
        "const T = { server: () => FV.serverTimestamp(), del: () => FV.delete(), union: l => FV.arrayUnion(...l), remove: l => FV.arrayRemove(...l), ts: ms => firebase.firestore.Timestamp.fromMillis(ms) };\n" +
        "const cases = JSON.parse(require('fs').readFileSync(0, 'utf8')); process.stdout.write(JSON.stringify(answers(cases, fsx, T)), () => process.exit(0));\n");
      const real = JSON.parse(require('child_process').execFileSync(process.execPath, [script], { input: J(cases), maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'ignore'] }).toString());
      await page.evaluate('(() => {' + SHARED + '; window.__answers = answers; })()');
      const port = await page.evaluate(cases => { const FV = firebase.firestore.FieldValue; const f = window.__fake; return window.__answers(cases, firebase.firestore(), { server: () => FV.serverTimestamp(), del: () => FV.delete(), union: l => FV.arrayUnion(...l), remove: l => FV.arrayRemove(...l), ts: ms => new f.Timestamp(ms) }); }, cases);
      let verdict = 0, words = 0, dotted = 0; const ex = [];
      for (let i = 0; i < N; i++) { if (/^The stand-in does not model dotted paths/.test(port[i])) { dotted++; continue; } if ((real[i] === 'accepted') !== (port[i] === 'accepted')) { verdict++; if (ex.length < 4) ex.push([cases[i].op, J(cases[i].data).slice(0, 140), real[i], port[i]]); } else if (real[i] !== port[i]) { words++; if (ex.length < 4) ex.push([cases[i].op, J(cases[i].data).slice(0, 140), real[i], port[i]]); } }
      const refused = real.filter(x => x !== 'accepted').length;
      check('real SDK (firebase ' + sdkVer + ', the version the page loads): it refuses the teams as build v32 sent them with the message from the live page, and accepts them as this build sends them', sdkVer === pageVer && real[2] === 'Function WriteBatch.update() called with invalid data. Nested arrays are not supported (found in document sessions/2026-11-28)' && real[8] === 'accepted' && cases[2].op === 'batch.update' && cases[8].op === 'batch.update' && 't' in cases[2].data.roster.$map && 'teams' in cases[8].data.roster.$map, [sdkVer, pageVer, real[2], real[8]]);
      check('real SDK and stand-in, ' + N + ' generated shapes of data (lists, maps, odd field names, undefined, functions, the special values; set, merge and update on batches and documents): the same verdict every time, ' + refused + ' refusals', verdict === 0 && refused > 500 && real.length === N && port.length === N, ex);
      check('… and the same words in every refusal. ' + dotted + ' shapes with a dotted path in update() are not modelled by the stand-in, which says so instead of storing something Firestore would not', words === 0 && dotted > 0 && dotted < N / 10, ex);
    }
    await ctx.close();
  }

  // =================== B. build v32, live when the bug was found
  if (hasOld) {
    const ctx = await newCtx('b'); const org = await mkPage(ctx, pOld), ana = await mkPage(ctx, pOld); const A = await org.evaluate(() => window.__A);
    await google(org, 'organizer@example.com', 'Gürkan'); await google(ana, 'ana@example.com', 'Ana');
    const ver = await org.evaluate(() => (document.body.textContent.match(/\(v\d+\)/) || [''])[0]);
    await org.click('[data-act="roster-open"]'); await sleep(250); await org.click('[data-act="roster-generate"]'); await sleep(500);
    const drafted = (await editorTeams(org)).flat().length;
    await org.click('[data-act="roster-preview"]'); await sleep(250); await org.click('[data-act="roster-save"]'); await sleep(700);
    const d = await org.evaluate(() => window.__fake.dump()); const box = await errBox(org);
    check('[build ' + ver + '] the bug, reproduced: "Generate teams" works (8 players in the draft), "Save teams" is refused with the message from the live page', ver === '(v32)' && drafted === 8 && box === 'Function WriteBatch.update() called with invalid data. Nested arrays are not supported (found in document sessions/' + A + ')', [ver, drafted, box]);
    check('[build ' + ver + '] … nothing was written (no teams on the session, no log line), players see no teams, and the draft is still there to share', d['sessions/' + A].roster === null && !Object.keys(d).some(k => k.startsWith('log/')) && (await shownTeams(ana)).length === 0 && (await org.evaluate(() => { const a = document.querySelector('a[data-act="export-wa"]'); return a ? decodeURIComponent(a.getAttribute('href')) : ''; })).includes('A: '), d['sessions/' + A].roster);
    await ctx.close();
  }

  // =================== C. this build
  {
    // org2: a second device of the organizer, open from the start (pages of the stand-in follow each other's writes from the moment they are open)
    const ctx = await newCtx('c'); const org = await mkPage(ctx, p), ana = await mkPage(ctx, p), org2 = await mkPage(ctx, p); const A = await org.evaluate(() => window.__A), H = await org.evaluate(() => window.__H);
    const dump = () => org.evaluate(() => window.__fake.dump()); const sess = async id => (await dump())['sessions/' + id];
    const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
    await google(org, 'organizer@example.com', 'Gürkan'); await google(ana, 'ana@example.com', 'Ana'); await google(org2, 'organizer@example.com', 'Gürkan');
    const ver = await org.evaluate(() => (document.body.textContent.match(/\(v\d+\)/) || [''])[0]);
    // ---- the played session: teams that are stored the new way are shown
    if (!(await org.$('details.hist[data-id]'))) { await org.click('[data-act="hist-toggle"]'); await sleep(300); }
    await org.evaluate(() => { const d = document.querySelector('details.hist[data-id]'); if (d && !d.open) d.querySelector('summary').click(); }); await sleep(300);
    const histTeams = page => page.evaluate(() => [...document.querySelectorAll('details.hist[data-id] .hroster .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())));
    check('[build ' + ver + '] Previous sessions: the teams of last week, stored as a list of maps, are shown (Ana, Ben, Cem, Dia against Eve, Fay, Gus, Hal)', J(await histTeams(org)) === J([['Ana', 'Ben', 'Cem', 'Dia'], ['Eve', 'Fay', 'Gus', 'Hal']]), await histTeams(org));
    // ---- generate and save
    await org.click('.sub [data-act="roster-open"]'); await sleep(250); await org.click('[data-act="roster-generate"]'); await sleep(500);
    const T1 = await editorTeams(org);
    await org.click('[data-act="roster-preview"]'); await sleep(250); await org.click('[data-act="roster-save"]'); await sleep(700);
    let s = await sess(A); const t1 = await toastText(org);
    check('"Generate teams", preview, "Save teams": no red box, "Teams saved", the button reads "Saved"', (await errBox(org)) === '' && /Teams saved/.test(t1) && (await org.evaluate(() => { const b = document.querySelector('[data-act="roster-save"]'); return b.textContent.trim() + (b.disabled ? ' (off)' : ''); })) === 'Saved (off)' && T1.flat().length === 8, [await errBox(org), t1]);
    check('the session holds the teams as a list of maps, each with its players, in the order of the editor; bench and courts next to it; no list inside a list anywhere in the document', s.roster && J(s.roster.teams) === J(T1.map(t => ({ p: t }))) && J(s.roster.b) === '[]' && J(s.roster.c) === J(['4v4']) && !('t' in s.roster) && !nested(s), s.roster);
    check('… logged as the organizer\'s ("saved the teams · 1 court · 4v4")', (await logs('roster')).filter(e => e.sessionId === A && e.by === 'uOrg' && /1 court · 4v4/.test(e.detail)).length === 1, await logs('roster'));
    check('a player sees the final roster on the page, the same teams', J(await shownTeams(ana)) === J(T1) && ana.__errs.length === 0, [await shownTeams(ana), ana.__errs]);
    // ---- change and save again
    await org.click('[data-act="roster-edit"]'); await sleep(250);
    await org.click('.team[data-team="0"] .chip[data-act="roster-chip"] >> nth=0'); await sleep(120); await org.click('.team[data-team="1"] .chip[data-act="roster-chip"] >> nth=0'); await sleep(250);
    const T2 = await editorTeams(org);
    await org.click('[data-act="roster-preview"]'); await sleep(250); await org.click('[data-act="roster-save"]'); await sleep(700); s = await sess(A);
    check('two players swapped by hand and saved again: the stored teams and the player\'s page follow', J(T2) !== J(T1) && T2[0][0] === T1[1][0] && T2[1][0] === T1[0][0] && J(s.roster.teams) === J(T2.map(t => ({ p: t }))) && J(await shownTeams(ana)) === J(T2) && (await logs('roster')).length === 2 && (await errBox(org)) === '', [T1, T2, s.roster]);
    // ---- a device of the organizer that holds no draft (a draft stays with the page that made it): the teams come from the database
    const noDraft = await org2.evaluate(() => Object.keys(window.__vb.S.drafts || {}).length === 0);
    await org2.click('.sub [data-act="roster-open"]'); await sleep(350);
    check('a device of the organizer without the draft: "Open the roster" shows the saved teams in the editor, read back from the database', noDraft && J(await editorTeams(org2)) === J(T2) && org2.__errs.length === 0, [noDraft, await editorTeams(org2)]);
    await org2.click('[data-act="roster-preview"]'); await sleep(250);
    check('… and they count as saved there ("Saved")', (await org2.evaluate(() => { const b = document.querySelector('[data-act="roster-save"]'); return b ? b.textContent.trim() + (b.disabled ? ' (off)' : '') : ''; })) === 'Saved (off)');
    await org2.click('[data-act="roster-close"]').catch(() => {}); await sleep(150);
    // ---- a draft that was not saved yet when the session is marked as played is saved on the way
    await org.click('[data-act="roster-edit"]'); await sleep(250); await org.click('[data-act="roster-shuffle"]'); await sleep(500); const T3 = await editorTeams(org);
    await org.click('[data-act="roster-close"]'); await sleep(200);
    await org.click('[data-act="done-ask"]'); await sleep(150); await org.click('[data-act="done-yes"]'); await sleep(1000); s = await sess(A);
    check('"Regenerate" without saving, then "Mark as played": the draft is saved on the way, in the same shape, and the session is played', s.status === 'played' && J(s.roster.teams) === J(T3.map(t => ({ p: t }))) && !nested(s) && s.summary && s.summary.attendees.length === 8 && (await errBox(org)) === '', [T3, s.roster, await errBox(org)]);
    await org.evaluate(id => { const d = document.querySelector('details.hist[data-id="' + id + '"]'); if (d && !d.open) d.querySelector('summary').click(); }, A); await sleep(300);
    const histOf = (page, id) => page.evaluate(i => [...document.querySelectorAll('details.hist[data-id="' + i + '"] .hroster .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())), id);
    check('Previous sessions shows the teams of the session just played, for the organizer', J(await histOf(org, A)) === J(T3), await histOf(org, A));
    if (!(await ana.$('details.hist[data-id]'))) { await ana.click('[data-act="hist-toggle"]').catch(() => {}); await sleep(300); }
    await ana.evaluate(id => { const d = document.querySelector('details.hist[data-id="' + id + '"]'); if (d && !d.open) d.querySelector('summary').click(); }, A); await sleep(300);
    check('… and for a player', J(await histOf(ana, A)) === J(T3) && ana.__errs.length === 0, [await histOf(ana, A), ana.__errs]);
    // ---- teams of a played session, changed afterwards
    await org.click('details.hist[data-id="' + A + '"] [data-act="roster-open"]'); await sleep(350); await org.click('[data-act="roster-shuffle"]'); await sleep(500); const T4 = await editorTeams(org);
    await org.click('[data-act="roster-preview"]'); await sleep(250); await org.click('[data-act="roster-save"]'); await sleep(700); s = await sess(A);
    check('"Edit teams" of the played session, "Regenerate", save: stored in the same shape', J(s.roster.teams) === J(T4.map(t => ({ p: t }))) && !nested(s) && (await errBox(org)) === '', [T4, s.roster]);
    await org.click('[data-act="roster-close"]').catch(() => {}); await sleep(200);
    // ---- reopened: the saved teams come back with the session
    await org.click('details.hist[data-id="' + A + '"] [data-act="reopen"]'); await sleep(900);
    check('"Reopen this session": the saved teams are the final roster again, for the organizer and for the player', J(await shownTeams(ana)) === J(T4) && (await sess(A)).status === 'open', await shownTeams(ana));
    const all = await dump();
    check('at the end no document of the database holds a list inside a list (' + Object.keys(all).length + ' documents), and no page had an error', !Object.keys(all).some(k => nested(all[k])) && org.__errs.length === 0 && ana.__errs.length === 0, [Object.keys(all).filter(k => nested(all[k])), org.__errs, ana.__errs]);
    await ctx.close();
  }

  // =================== D. a save that fails for another reason
  {
    const ctx = await newCtx('d'); const org = await mkPage(ctx, p); const A = await org.evaluate(() => window.__A);
    await google(org, 'organizer@example.com', 'Gürkan');
    await org.click('.sub [data-act="roster-open"]'); await sleep(250); await org.click('[data-act="roster-generate"]'); await sleep(500); await org.click('[data-act="roster-preview"]'); await sleep(250);
    await org.evaluate(() => { const t = document.querySelector('#vb-toast'); if (t) t.classList.remove('on'); window.__fake.failNext('unavailable'); });
    await org.click('[data-act="roster-save"]'); await sleep(700);
    const box = await errBox(org), toast = await toastText(org); const d = await org.evaluate(() => window.__fake.dump());
    check('the database cannot be reached while saving: a red box says so, nothing claims "Already saved" or "Teams saved", nothing is stored, and the button still offers "Save teams"', box.length > 10 && !/saved/i.test(toast) && d['sessions/' + A].roster === null && (await org.evaluate(() => { const b = document.querySelector('[data-act="roster-save"]'); return b.textContent.trim() + (b.disabled ? ' (off)' : ''); })) === 'Save teams', [box, toast]);
    await org.click('[data-act="roster-save"]'); await sleep(700);
    check('… the next tap saves', /Teams saved/.test(await toastText(org)) && !!(await org.evaluate(() => window.__fake.dump()))['sessions/' + A].roster.teams, await toastText(org));
    await org.click('[data-act="roster-save"]', { force: true }).catch(() => {}); await sleep(300);
    await ctx.close();
  }

  // =================== E. a page of build v32 next to teams stored the new way
  if (hasOld) {
    const ctx = await newCtx('e'); const org = await mkPage(ctx, p), old = await mkPage(ctx, pOld); const A = await org.evaluate(() => window.__A);
    await google(org, 'organizer@example.com', 'Gürkan'); await google(old, 'ana@example.com', 'Ana');
    await org.click('.sub [data-act="roster-open"]'); await sleep(250); await org.click('[data-act="roster-generate"]'); await sleep(500); await org.click('[data-act="roster-preview"]'); await sleep(250); await org.click('[data-act="roster-save"]'); await sleep(800);
    const o = await old.evaluate(() => ({ ver: (document.body.textContent.match(/\(v\d+\)/) || [''])[0], list: document.querySelectorAll('.list .row').length, teams: document.querySelectorAll('.court .team').length, blank: document.querySelector('#app').children.length === 0, card: !![...document.querySelectorAll('.wrap > section.card')].find(x => x.querySelector('[data-act="leave-ask"]')) }));
    check('a phone still on build ' + o.ver + ' while the teams are saved the new way: the page keeps working (list of 8, own card), shows no teams until it reloads, and has no error', o.ver === '(v32)' && o.list === 8 && o.card && o.teams === 0 && !o.blank && old.__errs.length === 0, [o, old.__errs]);
    await ctx.close();
  }

  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'ALL OK')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
