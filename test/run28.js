// Going live on existing data (build v28): the database as it is today (a running session with a list, bench,
// payments, leave requests; older sessions, one of them never marked as played; self-chosen 1-5 levels that were
// never converted, an account from build v27 without any level, one with a level set by an organizer; Turkish names;
// the old pair fields and a rule) is opened with the new build. Nothing may be lost or rewritten by just opening the
// page, the running session must carry on untouched, and every step only adds what it says. New in v28: a player
// without a level answers the level questions at the first visit, and that adds lvl + surveyAt to the own profile.
// Also: the new page before the new rules are published (rules v27), and the live page (v27) after the new one was used.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = '/home/claude/fbwork/v12/index.v27.html';   // the page that is live today
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 1500) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const CUR = iso(2), O1 = iso(-19), O2 = iso(-12), O3 = iso(-5); const eu = s => s.slice(8) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4);
const seed = ([CUR, O1, O2, O3]) => { if (window.top !== window) return;
  const f = window.__fake; const T = n => new f.Timestamp(n); const now = Date.now();
  const P = [['g1', 'Gürkan', 4, 'organizer@example.com', 'gurkan'], ['g2', 'Koray', 3, 'second@example.com'], ['u1', 'Ana', 3, 'ana@example.com'], ['u2', 'Ben', 5, 'ben@example.com'], ['u3', 'Deniz Doğa Çalışkan', 2, 'deniz@example.com', 'deniz doga caliskan'], ['u4', 'İrem', 4, 'irem@example.com', 'irem'], ['u5', 'Özlem', 1, 'ozlem@example.com', 'ozlem'], ['u6', 'Cem', 2, 'cem@example.com'], ['u7', 'Dia', 3, 'dia@example.com'], ['u8', 'Eve', 5, 'eve@example.com'], ['u9', 'Fay', 3, 'fay@example.com'], ['u10', 'Gus', 4, 'gus@example.com'], ['u11', 'Hal', 2, 'hal@example.com'], ['u12', 'Old Timer', 3, 'old@example.com']];
  P.forEach(([uid, name, , email]) => f.seedAccount(email, { uid, name, provider: uid[0] === 'g' ? 'google.com' : 'password', pw: 'secret12' }));
  f.seedAccount('nil@example.com', { uid: 'u13', name: 'Nil', provider: 'password', pw: 'secret12' }); f.seedAccount('ivo@example.com', { uid: 'u14', name: 'Ivo', provider: 'password', pw: 'secret12' });
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('admins/second@example.com', {});
  f.seed('config/app', { title: 'Volley Berlin', organizer: 'Gürkan', pageUrl: 'https://koraykayir.github.io/volleyball/', currentSessionId: CUR });
  P.forEach(([uid, name, level, email, key], i) => { f.seed('players/' + uid, Object.assign({ name, level, email, createdAt: T(1000 + i) }, key ? { nameKey: key } : {})); if (uid !== 'u12') f.seed('names/' + (key || name.toLowerCase()), { uid, name }); }); // u12: an account from before unique names (no claim)
  const sess = (id, x) => f.seed('sessions/' + id, Object.assign({ date: id, time: '19:00', place: 'East61', mapUrl: 'https://maps.app.goo.gl/abc', venueType: 'indoor', formats: '4v4', capacity: 8, benchCap: 4, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: T(new Date(id + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: T(now - 30 * 86400e3) }, x));
  const att = (sid, list) => ({ attendees: list.map(([uid, name, paid, noshow]) => ({ key: uid ? sid + '_' + uid : 'h' + name, uid: uid || '', name, paid: !!paid, noshow: !!noshow, guestOf: '' })) });
  sess(O1, { status: 'played', playedAt: T(now - 18 * 86400e3), summary: att(O1, [['u1', 'Ana', 1], ['u2', 'Ben', 1], ['u6', 'Cem', 1], ['u7', 'Dia', 1]]), roster: { teams: [{ p: ['Ana', 'Ben'] }, { p: ['Cem', 'Dia'] }], b: [], c: ['2v2'] }, capacity: 4 });
  sess(O2, { summary: att(O2, [['u1', 'Ana', 1], ['u2', 'Ben', 0], ['u8', 'Eve', 1], ['', 'Walk In', 0]]), capacity: 4 }); // replaced by "New session" in v26 without ever being marked as played
  sess(O3, { status: 'played', playedAt: T(now - 4 * 86400e3), summary: att(O3, [['u1', 'Ana', 1], ['u2', 'Ben', 1], ['u3', 'Deniz Doğa Çalışkan', 0], ['u4', 'İrem', 1, 1], ['u8', 'Eve', 1], ['u9', 'Fay', 1], ['u10', 'Gus', 1], ['u11', 'Hal', 0]]), roster: { teams: [{ p: ['Ana', 'Ben', 'Deniz Doğa Çalışkan', 'İrem'] }, { p: ['Eve', 'Fay', 'Gus', 'Hal'] }], b: [], c: ['4v4'] } });
  sess(CUR, { opensAt: 'x', opensAtTs: T(now - 6 * 3600e3), note: 'bring a dark shirt', createdAt: T(now - 3 * 86400e3) });
  const su = (sid, uid, name, i, x) => f.seed('signups/' + sid + '_' + uid, Object.assign({ sessionId: sid, name, uid, createdAt: T(now - 6 * 3600e3 + i * 1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }, x));
  [['u1', 'Ana', 1], ['u2', 'Ben', 1], ['u6', 'Cem', 1], ['u7', 'Dia', 1]].forEach(([u, n, p], i) => su(O1, u, n, i, { paid: !!p, createdAt: T(now - 20 * 86400e3 + i) }));
  [['u1', 'Ana', 1], ['u2', 'Ben', 0], ['u8', 'Eve', 1]].forEach(([u, n, p], i) => su(O2, u, n, i, { paid: !!p, createdAt: T(now - 13 * 86400e3 + i) })); f.seed('signups/hWalk', { sessionId: O2, name: 'Walk In', uid: 'g1', createdAt: T(now - 13 * 86400e3 + 9), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'organizer' });
  [['u1', 'Ana', 1], ['u2', 'Ben', 1], ['u3', 'Deniz Doğa Çalışkan', 0], ['u4', 'İrem', 1, 1], ['u8', 'Eve', 1], ['u9', 'Fay', 1], ['u10', 'Gus', 1], ['u11', 'Hal', 0]].forEach(([u, n, p, ns], i) => su(O3, u, n, i, { paid: !!p, noshow: !!ns, createdAt: T(now - 6 * 86400e3 + i) }));
  // the running session: 8 play, 2 on the bench; payments, a claim, a leave request, someone who left, someone removed, one added by hand
  su(CUR, 'u2', 'Ben', 0, { paid: true }); su(CUR, 'u3', 'Deniz Doğa Çalışkan', 1, { paid: true }); su(CUR, 'u4', 'İrem', 2, { paidClaimedAt: T(now - 3600e3) }); su(CUR, 'u5', 'Özlem', 3, {});
  su(CUR, 'u6', 'Cem', 4, { status: 'leaving', leaveRequestedAt: T(now - 1800e3) }); su(CUR, 'u7', 'Dia', 5, { paid: true }); su(CUR, 'u8', 'Eve', 6, {});
  f.seed('signups/handA', { sessionId: CUR, name: 'Handy', uid: 'g1', createdAt: T(now - 6 * 3600e3 + 7000), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'organizer' }); f.seed('contacts/handA', { email: 'handy@example.com', sessionId: CUR });
  su(CUR, 'u9', 'Fay', 8, {}); su(CUR, 'u10', 'Gus', 9, {}); su(CUR, 'u11', 'Hal', 10, { status: 'left', leftAt: T(now - 900e3) }); su(CUR, 'u12', 'Old Timer', 11, { status: 'removed' });
  f.seed('ratings/handy', { name: 'Handy', r: 4 }); f.seed('ratings/walk in', { name: 'Walk In', r: 2 }); f.seed('ratings/_pairs', { together: 'Ben + Dia', apart: 'Cem / Eve' });
  for (let i = 0; i < 6; i++) f.seed('log/seed' + i, { sessionId: CUR, type: i ? 'join' : 'session-create', name: i ? 'Ben' : '', uid: i ? 'u2' : '', key: '', detail: '', by: i ? 'u2' : 'g1', byName: i ? 'Ben' : 'Gürkan', at: T(now - 6 * 3600e3 + i) });
  // from build v27: an account without any level, one whose level an organizer set (with its log line), a rule between them
  f.seed('players/u13', { name: 'Nil', email: 'nil@example.com', createdAt: T(now - 2 * 86400e3) }); f.seed('names/nil', { uid: 'u13', name: 'Nil' });
  f.seed('players/u14', { name: 'Ivo', level: 2, lvl: 6, email: 'ivo@example.com', createdAt: T(2000) }); f.seed('names/ivo', { uid: 'u14', name: 'Ivo' });
  f.seed('ratings/_rule_r1', { t: 'diffCourt', a: 'u:u13', b: 'u:u14', an: 'Nil', bn: 'Ivo', at: T(now - 86400e3), by: 'g1' });
  f.seed('log/seedL', { sessionId: '', type: 'level', name: 'Ivo', uid: 'u14', key: '', detail: 'Unknown → 6 · Experienced', by: 'g1', byName: 'Gürkan', at: T(now - 86400e3) });
  window.__seedDump = JSON.stringify(f.dump());
};
const mkPage = async (ctx, file) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(400); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(450); await SV(page); };
const login = async (page, email) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.fill('#auEmail', email); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-login"]'); await sleep(450); await SV(page); };
const loginRaw = async (page, email) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.fill('#auEmail', email); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-login"]'); await sleep(450); };
const googleRaw = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(450); };
const notNow = async page => { if (await page.$('.svcard [data-act="survey-skip"]')) { await page.click('.svcard [data-act="survey-skip"]'); await sleep(200); } };
const rowsOf = pg => pg.$$eval('.row', els => els.map(e => e.querySelector('.pos').textContent + ':' + e.querySelector('.n').textContent.trim()));
// what changed between two dumps: { path: [changed top-level fields] }, plus added and removed documents
const diff = (a, b) => { const ch = {}; const add = Object.keys(b).filter(k => !(k in a)); const del = Object.keys(a).filter(k => !(k in b)); Object.keys(a).forEach(k => { if (!(k in b)) return; const x = a[k], y = b[k]; const keys = [...new Set(Object.keys(x).concat(Object.keys(y)))].filter(f => JSON.stringify(x[f]) !== JSON.stringify(y[f])); if (keys.length) ch[k] = keys; }); return { ch, add, del }; };
(async () => {
  const p = path.join(__dirname, 'fb28.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const pOld = path.join(__dirname, 'fb28old.html'); fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async (ver, ch) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(([v, c]) => { if (window.top !== window) return; window.__rulesVersion = v; window.__fakeChannel = c; }, [ver, ch]); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed, [CUR, O1, O2, O3]); return ctx; };

  // =================== A. new page, new rules
  const ctx = await newCtx('v28', 'A'); const vis = await mkPage(ctx, p); const ana = await mkPage(ctx, p); const org = await mkPage(ctx, p); const oldPhone = await mkPage(ctx, pOld);
  const dump = () => vis.evaluate(() => window.__fake.dump()); const seed0 = JSON.parse(await vis.evaluate(() => window.__seedDump));
  const denials = pg => pg.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const wantRows = ['1:Ben', '2:Deniz Doğa Çalışkan', '3:İrem', '4:Özlem', '5:Cem', '6:Dia', '7:Eve', '8:Handy', 'B1:Fay', 'B2:Gus'];
  check('a visitor sees the running session as before: 8 play, 2 on the bench, in the stored order; its card on top', JSON.stringify(await rowsOf(vis)) === JSON.stringify(wantRows) && /East61/.test(await vis.textContent('.band')) && (await vis.$$('.tab')).length === 1 && /East61/.test(await vis.textContent('.tab .tp')) && /8 \/ 8/.test((await vis.textContent('.band')).replace(/\s+/g, ' ')), await rowsOf(vis));
  check('history: the three older sessions, the unmarked one flagged', (await vis.evaluate(() => window.__vb.S.vm.history.map(h => h.id + ':' + h.played).join(','))) === [O1 + ':true', O2 + ':false', O3 + ':true'].join(','));
  let d = await dump(); let df = diff(seed0, d);
  check('just opening the page writes nothing at all', Object.keys(df.ch).length === 0 && df.add.length === 0 && df.del.length === 0, df);

  // an existing player logs in
  await loginRaw(ana, 'ana@example.com'); d = await dump(); df = diff(seed0, d);
  check('a player logging in changes nothing but the own clock document', Object.keys(df.ch).length === 0 && df.del.length === 0 && df.add.every(k => k === 'clock/u1'), df);
  check('she has no level (the old self-chosen 3 is not one): the level questions are on screen, the list is not reachable until they are answered', /Question 1 of 10/.test(await ana.textContent('.svcard')) && !(await ana.$('[data-act="join"]')) && !(await ana.$('.row')));
  const lvAna = await SV(ana, PICKS_FOR[4], { wait: 0 }); const d1 = await dump(); df = diff(d, d1);
  check('answering adds lvl and surveyAt to her own profile and one log line; nothing else moves', lvAna === 4 && JSON.stringify(df.ch) === JSON.stringify({ 'players/u1': ['lvl', 'surveyAt'] }) && df.del.length === 0 && df.add.length === 1 && df.add[0].startsWith('log/') && d1[df.add[0]].type === 'level-self' && d1['players/u1'].lvl === 4 && d1['players/u1'].level === 3, df);
  check('her level shows as 4 · Developing; the list is full: bench offered', /4 · Developing/.test(await ana.textContent('.mylevel .pill')) && /Put me on the bench/.test(await ana.textContent('[data-act="join"]')));
  await ana.click('[data-act="join"]'); await sleep(450);
  d = await dump(); check('joining works: B3 at the back', d['signups/' + CUR + '_u1'].status === 'active' && (await rowsOf(ana)).slice(-1)[0] === 'B3:Ana' && (await denials(ana)).length === 0, [await rowsOf(ana), await denials(ana)]);

  // the organizer logs in
  await googleRaw(org, 'organizer@example.com', 'Gürkan');
  check('the organizer has no level either: the questions show with "Not now", and the tools open after that', !!(await org.$('.svcard [data-act="survey-skip"]'))); await notNow(org);
  const before = await dump(); df = diff(seed0, before);
  check('the organizer logging in changes nothing (clock only; Ana\'s answer and join aside)', JSON.stringify(df.ch) === JSON.stringify({ 'players/u1': ['lvl', 'surveyAt'] }) && df.del.length === 0 && df.add.every(k => /^clock\/|^log\/|^signups\/.*_u1$/.test(k)) && !('lvl' in before['players/g1']), df);
  check('organizer view: leave request of Cem, claim of İrem, emails, "Players · 14 unknown" (16 accounts, Ana and Ivo have a level), hint about the 13 old levels', /1 person wants to leave/.test(await org.textContent('.wrap')) && /Says paid: İrem/.test(await org.textContent('.org')) && /handy@example\.com/.test(await org.textContent('.list')) && /Players · 14 unknown/.test(await org.textContent('.orgbtns')) && /13 players still have a level on the old 1–5 scale/.test(await org.textContent('.org')));
  check('form shows the running session unchanged (no unsaved changes)', (await org.inputValue('#evDate')) === eu(CUR) && (await org.inputValue('#evNote')) === 'bring a dark shirt' && (await org.inputValue('#evLvMin')) === '0' && !(await org.$('.pill.dirty')) && (await org.$eval('[data-act="ev-update"]', el => el.disabled)));
  check('the phone that has not reloaded yet (v27 page) shows the same list', JSON.stringify((await rowsOf(oldPhone)).slice(0, 10)) === JSON.stringify(wantRows));

  // ---- levels: one-time conversion
  await org.click('.orgbtns [data-act="players-open"]'); await sleep(200); await org.click('[data-act="levels-convert-ask"]'); await sleep(100); await org.click('[data-act="levels-convert-yes"]'); await sleep(1500);
  let after = await dump(); df = diff(before, after);
  check('conversion: only `lvl` is added to the 13 profiles that have just an old level, config remembers it, one log line; nothing else moves', Object.keys(df.ch).length === 14 && Object.keys(df.ch).filter(k => k.startsWith('players/')).every(k => JSON.stringify(df.ch[k]) === '["lvl"]') && JSON.stringify(df.ch['config/app']) === '["levelsConverted"]' && df.del.length === 0 && df.add.length === 1 && df.add[0].startsWith('log/'), df);
  check('values: 1→1, 2→3, 3→5, 4→7, 5→9', after['players/u5'].lvl === 1 && after['players/u3'].lvl === 3 && after['players/u7'].lvl === 5 && after['players/g1'].lvl === 7 && after['players/u2'].lvl === 9 && after['players/u2'].level === 5);
  check('not converted: Ana keeps the 4 from her answers, Ivo the 6 an organizer gave him, Nil (no old level) stays Unknown', after['players/u1'].lvl === 4 && after['players/u14'].lvl === 6 && !('lvl' in after['players/u13']) && /4 · Developing/.test(await ana.textContent('.mylevel .pill')));
  // ---- the old pair fields
  await org.click('[data-act="players-tab"][data-t="rules"]'); await sleep(150); const b2 = await dump();
  await org.click('[data-act="rules-convert-old"]'); await sleep(600); after = await dump(); df = diff(b2, after);
  check('old pairs → rules: two rule documents and a log line added, the old text emptied, nothing else', df.add.filter(k => k.startsWith('ratings/_rule_')).length === 2 && JSON.stringify(after['ratings/_rule_r1']) === JSON.stringify(b2['ratings/_rule_r1']) && df.add.filter(k => k.startsWith('log/')).length === 1 && df.add.length === 3 && JSON.stringify(df.ch) === JSON.stringify({ 'ratings/_pairs': ['together', 'apart'] }) && df.del.length === 0, df);
  await org.click('.backbar [data-act="players-close"]'); await sleep(200);

  // ---- a second session next to the running one
  const b3 = await dump();
  await org.click('[data-act="ev-new-open"]'); await sleep(150); await org.fill('#evDate', eu(iso(4))); await org.fill('#evPlace', 'Beach 7'); await org.click('.lvfield .chip[data-lo="1"]'); await sleep(100); await org.check('#evLvUnknown'); await sleep(100); await org.click('[data-act="ev-new-ask"]'); await sleep(700);
  after = await dump(); df = diff(b3, after); const NEW = iso(4);
  check('new session: its document and a log line are added; config gains the list of open sessions; the running session and every sign-up are untouched', JSON.stringify(df.ch) === JSON.stringify({ 'config/app': ['currentSessionIds'] }) && df.del.length === 0 && df.add.length === 2 && df.add.includes('sessions/' + NEW) && JSON.stringify(after['config/app'].currentSessionIds) === JSON.stringify([CUR, NEW]) && after['config/app'].currentSessionId === CUR, df);
  check('players get two tabs; the running one stays selected with its list', (await ana.$$('.tab')).length === 2 && (await ana.$eval('.tab.sel', e => e.dataset.id)) === CUR && (await rowsOf(ana)).length === 11);
  check('the old phone keeps showing the running session', /East61/.test(await oldPhone.textContent('.band')) && (await rowsOf(oldPhone)).length === 11 && oldPhone.__errs.length === 0, oldPhone.__errs);

  // ---- the running session carries on: leave request, claim, payment
  await org.click('.tab[data-id="' + CUR + '"]'); await sleep(200);
  await org.click('.row [data-act="leave-approve"]'); await sleep(450); await org.click('[data-act="claims-confirm"]'); await sleep(450);
  after = await dump();
  check('Cem is let go (Fay moves up), İrem\'s claim is confirmed', after['signups/' + CUR + '_u6'].status === 'left' && after['signups/' + CUR + '_u4'].paid === true && (await rowsOf(org)).includes('8:Fay') && (await rowsOf(org)).includes('B2:Ana'), await rowsOf(org));
  // roster with the converted levels and rules (Ben + Dia same team, Cem / Eve: Cem has left, so that one does not apply)
  await org.click('.row input[data-act="paid-toggle"]:not(:checked) >> nth=0'); await sleep(350);
  await org.click('[data-act="roster-open"]'); await sleep(200); await org.fill('#rc4v4', '1'); await org.fill('#rc2v2', '0'); await org.fill('#rc3v3', '0'); await org.fill('#rc5v5', '0'); await sleep(100); await org.click('[data-act="roster-generate"]'); await sleep(300);
  const gi = await org.evaluate(() => { const vb = window.__vb; const dft = vb.S.drafts[vb.S.vm.eventId].t; const slot = {}; dft.forEach((t, i) => t.forEach(x => { slot[x.n] = i; })); return { slot, info: vb.S.genInfo }; });
  check('roster: the converted pair rule (Ben with Dia) is kept', gi.slot.Ben != null && gi.slot.Ben === gi.slot.Dia && gi.info.rules === 1 && gi.info.broken === 0, gi);
  await org.click('[data-act="roster-preview"]'); await sleep(100); await org.click('[data-act="roster-save"]'); await sleep(450); await org.click('[data-act="roster-close"]'); await sleep(150);

  // ---- mark the running session as played
  const b4 = await dump();
  await org.click('[data-act="done-ask"]'); await sleep(150); await org.click('input[data-act="noshow-sel"] >> nth=3'); await org.click('[data-act="done-yes"]'); await sleep(900);
  after = await dump(); df = diff(b4, after);
  check('played: the session gets status, time and summary; one no-show on the sign-up; config drops it from the open ones; no sign-up is deleted', after['sessions/' + CUR].status === 'played' && after['sessions/' + CUR].summary.attendees.length === 10 && JSON.stringify(Object.keys(df.ch).sort()) === JSON.stringify(['config/app', 'sessions/' + CUR, 'signups/' + CUR + '_u5'].sort()) && JSON.stringify(df.ch['signups/' + CUR + '_u5']) === '["noshow"]' && df.del.length === 0 && JSON.stringify(after['config/app'].currentSessionIds) === JSON.stringify([NEW]) && after['config/app'].currentSessionId === NEW, df);
  check('everyone lands on the other session; the old phone too', (await ana.$$('.tab')).length === 1 && /Beach 7/.test(await ana.textContent('.tab .tp')) && /Beach 7/.test(await ana.textContent('.band')) && /Beach 7/.test(await oldPhone.textContent('.band')));
  check('Ana (was on the bench) is told where the session went', /marked as played/.test(await ana.textContent('#vb-toast').catch(() => '')), await ana.textContent('#vb-toast').catch(() => ''));

  // ---- Previous sessions: ticks on old ones, reopen the one that was never marked
  await org.click('[data-act="hist-toggle"]'); await sleep(200);
  const open = async id => { if (!(await org.$eval('details.hist[data-id="' + id + '"]', el => el.open))) { await org.click('details.hist[data-id="' + id + '"] summary'); await sleep(120); } };
  await open(O3); await org.click('details.hist[data-id="' + O3 + '"] li >> nth=2 >> [data-act="past-paid"]'); await sleep(500);
  after = await dump();
  check('tick paid on last week\'s session (Deniz): summary and sign-up', after['sessions/' + O3].summary.attendees[2].paid === true && after['signups/' + O3 + '_u3'].paid === true && after['sessions/' + O3].summary.attendees[2].name === 'Deniz Doğa Çalışkan');
  await open(O2); check('the session that was never marked as played says so and can be reopened', /not marked as played/.test(await org.textContent('details.hist[data-id="' + O2 + '"] summary')) && !!(await org.$('details.hist[data-id="' + O2 + '"] [data-act="reopen"]')));
  await org.click('details.hist[data-id="' + O2 + '"] li >> nth=3 >> [data-act="past-paid"]'); await sleep(500); after = await dump();
  check('tick paid for the walk-in there (added by hand, the summary names a sign-up that does not exist): the summary takes it', after['sessions/' + O2].summary.attendees[3].paid === true && !(await org.$('.note.bad.banner')), after['sessions/' + O2].summary.attendees);
  await org.click('details.hist[data-id="' + O2 + '"] [data-act="reopen"]'); await sleep(700); after = await dump();
  check('reopen it: back among the open sessions with the list from its sign-ups', JSON.stringify(after['config/app'].currentSessionIds.slice().sort()) === JSON.stringify([O2, NEW].sort()) && (await org.$eval('.tab.sel', e => e.dataset.id)) === O2 && JSON.stringify(await rowsOf(org)) === JSON.stringify(['1:Ana', '2:Ben', '3:Eve', '4:Walk In']), [after['config/app'], await rowsOf(org)]);
  await org.click('[data-act="done-ask"]'); await sleep(100); await org.click('[data-act="done-yes"]'); await sleep(800);

  // ---- nothing was lost along the way
  after = await dump(); df = diff(seed0, after);
  check('end of the day: no document of the original data was deleted', df.del.length === 0, df.del);
  const okChange = { players: ['lvl', 'surveyAt'], sessions: ['status', 'playedAt', 'summary', 'roster'], signups: ['status', 'leftAt', 'paid', 'noshow'], config: ['currentSessionIds', 'currentSessionId', 'levelsConverted'], ratings: ['together', 'apart'] };
  const odd = Object.keys(df.ch).filter(k => !df.ch[k].every(f => (okChange[k.split('/')[0]] || []).includes(f)));
  check('…and existing documents only changed in the fields those steps are about', odd.length === 0 && Object.keys(df.ch).filter(k => df.ch[k].includes('surveyAt')).join() === 'players/u1', odd.map(k => k + ':' + df.ch[k]));
  check('names, emails, old levels, name claims, contacts, old log lines: all as they were', Object.keys(seed0).filter(k => /^(names|contacts|log|admins)\//.test(k)).every(k => JSON.stringify(seed0[k]) === JSON.stringify(after[k])) && Object.keys(seed0).filter(k => k.startsWith('players/')).every(k => ['name', 'email', 'level', 'nameKey', 'createdAt'].every(f => JSON.stringify(seed0[k][f]) === JSON.stringify(after[k][f]))));
  check('sign-up order and times of the played session are as stored', ['u2', 'u3', 'u4', 'u5', 'u7', 'u8', 'u9', 'u10'].every(u => JSON.stringify(seed0['signups/' + CUR + '_' + u].createdAt) === JSON.stringify(after['signups/' + CUR + '_' + u].createdAt)));
  const st = await Promise.all([org, ana].map(pg => pg.evaluate(() => window.__fake.ruleStats)));
  check('rule look-ups within the limits; no refusals; no page errors', st.every(s => s.overLimit.length === 0) && (await denials(org)).length === 0 && (await denials(ana)).length === 0 && [vis, ana, org, oldPhone].every(pg => pg.__errs.length === 0), [st.map(s => s.overLimit), await denials(org), await denials(ana), [vis, ana, org, oldPhone].map(pg => pg.__errs)]);
  await ctx.close();

  // =================== B. the new page while the rules of today (v27) are still published: everything works except
  // saving the answer to the level questions; that one write is refused, the page says so and the player goes on
  const ctxB = await newCtx('v27', 'B'); const pb = await mkPage(ctxB, p); const ob = await mkPage(ctxB, p); const dB = () => pb.evaluate(() => window.__fake.dump()); const seedB = JSON.parse(await pb.evaluate(() => window.__seedDump));
  const denB = pg => pg.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  await loginRaw(pb, 'ana@example.com'); await SV(pb, 2, { wait: 0, stay: true });
  check('[rules of today] an existing player answers the questions: saving is refused with a clear message, nothing is half-written', /newer than the database rules/.test(await pb.textContent('.svcard .note.bad')) && !('lvl' in (await dB())['players/u1']) && !('surveyAt' in (await dB())['players/u1']) && (await denB(pb)).length === 1 && /^update players\/u1 \+ set log\//.test((await denB(pb))[0]), await denB(pb));
  await pb.click('.svcard [data-act="survey-skip"]'); await sleep(200); await pb.click('[data-act="join"]'); await sleep(450);
  check('[rules of today] she continues without a level and joins', (await dB())['signups/' + CUR + '_u1'].status === 'active' && (await denB(pb)).length === 1, await denB(pb));
  await pb.click('[data-act="leave-ask"]'); await sleep(100); await pb.click('[data-act="leave-yes"]'); await sleep(450);
  check('[rules of today] …and asks to leave', (await dB())['signups/' + CUR + '_u1'].status === 'leaving');
  await googleRaw(ob, 'organizer@example.com', 'Gürkan'); await notNow(ob);
  await ob.click('.row input[data-act="paid-toggle"]:not(:checked) >> nth=0'); await sleep(400);
  await ob.fill('#evNote', 'bring water'); await sleep(80); await ob.click('[data-act="ev-update"]'); await sleep(400);
  await ob.click('[data-act="ev-new-open"]'); await sleep(150); await ob.fill('#evDate', eu(iso(4))); await sleep(80); await ob.click('[data-act="ev-new-ask"]'); await sleep(700);
  let x = await dB();
  check('[rules of today] the organizer ticks a payment, edits the session and opens a second one', x['sessions/' + CUR].note === 'bring water' && !!x['sessions/' + iso(4)] && JSON.stringify(x['config/app'].currentSessionIds) === JSON.stringify([CUR, iso(4)]) && (await ob.$$('.tab')).length === 2, x['config/app']);
  await ob.click('.orgbtns [data-act="players-open"]'); await sleep(200); await ob.selectOption('.prow select[data-label="Ana"]', '6'); await sleep(450);
  check('[rules of today] the organizer sets a level as before', (await dB())['players/u1'].lvl === 6 && !(await ob.$('.note.bad.banner')));
  await ob.click('[data-act="levels-convert-ask"]'); await sleep(100); await ob.click('[data-act="levels-convert-yes"]'); await sleep(1500); x = await dB();
  check('[rules of today] the conversion of the old levels works as before', x['players/u2'].lvl === 9 && x['players/u5'].lvl === 1 && x['config/app'].levelsConverted === true && x['players/u1'].lvl === 6);
  const dfB = diff(seedB, x);
  check('[rules of today] nothing was deleted or damaged; the only refusal was the answer to the questions', dfB.del.length === 0 && Object.keys(dfB.ch).every(k => /^(config\/app|sessions\/|signups\/|players\/)/.test(k)) && Object.keys(dfB.ch).filter(k => k.startsWith('players/')).every(k => JSON.stringify(dfB.ch[k]) === '["lvl"]') && (await denB(ob)).length === 0 && pb.__errs.length === 0 && ob.__errs.length === 0, [dfB, await denB(ob), pb.__errs, ob.__errs]);
  await ctxB.close();

  // =================== C. the page that is live today (v27) after the new one has been used
  const ctxC = await newCtx('v28', 'C'); const oc = await mkPage(ctxC, p); const nc = await mkPage(ctxC, p); const pc = await mkPage(ctxC, pOld); const dC = () => oc.evaluate(() => window.__fake.dump());
  const denC = pg => pg.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  await googleRaw(oc, 'organizer@example.com', 'Gürkan'); await notNow(oc);
  await oc.click('.orgbtns [data-act="players-open"]'); await sleep(200); await oc.click('[data-act="levels-convert-ask"]'); await sleep(100); await oc.click('[data-act="levels-convert-yes"]'); await sleep(1500); await oc.click('.backbar [data-act="players-close"]'); await sleep(150);
  await oc.click('.lvfield .chip[data-lo="5"]'); await sleep(100); await oc.click('[data-act="ev-update"]'); await sleep(450); // the running session becomes Experienced 5–6 only
  await loginRaw(nc, 'nil@example.com'); const lvNil = await SV(nc, PICKS_FOR[5], { wait: 0 });   // Nil answers on the new page: level 5
  check('[new page] Nil (account from v27, no level) answers the questions: level 5', lvNil === 5 && (await dC())['players/u13'].lvl === 5 && !!(await dC())['players/u13'].surveyAt);
  await login(pc, 'ana@example.com'); // on the v27 page: level 5 after the conversion (old 3)
  check('[v27 page] loads the data written by the new build without errors; shows the list', (await rowsOf(pc)).length === 10 && pc.__errs.length === 0 && !(await pc.$('.svcard')), pc.__errs);
  check('[v27 page] shows the level under the names it knows: "5 · Experienced" for Ana, the range of the session in the band', /5 · Experienced/.test(await pc.textContent('.mylevel .pill')) && /Levels 5–6 · Map/.test(await pc.textContent('.band .ev-meta')), [await pc.textContent('.mylevel').catch(() => ''), await pc.textContent('.band .ev-meta')]);
  await pc.click('[data-act="join"]'); await sleep(500);
  check('[v27 page] a player whose level fits (Ana, 5) joins as usual', (await dC())['signups/' + CUR + '_u1'].status === 'active' && (await denC(pc)).length === 0, await denC(pc));
  await pc.click('[data-act="logout"]'); await sleep(250); await login(pc, 'nil@example.com');
  check('[v27 page] Nil, who answered on the new page, has her level here too and can join', /5 · Experienced/.test(await pc.textContent('.mylevel .pill')) && !!(await pc.$('[data-act="join"]')) && pc.__errs.length === 0);
  await pc.click('[data-act="logout"]'); await sleep(250); await login(pc, 'hal@example.com'); // level 2 → 3, left earlier: outside the range
  check('[v27 page] a player outside the range gets the warning instead of the button', !!(await pc.$('.lvwarn')) && !(await pc.$('[data-act="join"]')) && (await dC())['signups/' + CUR + '_u11'].status === 'left');
  await pc.click('[data-act="logout"]'); await sleep(250);
  await pc.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100); await pc.fill('#auName', 'Late Joiner'); await pc.fill('#auEmail', 'late@example.com'); await pc.fill('#auPass', 'secret12'); await pc.click('[data-act="auth-register"]'); await sleep(700);
  x = await dC(); const lj = Object.keys(x).filter(k => k.startsWith('players/')).map(k => x[k]).find(v => v.name === 'Late Joiner');
  check('[v27 page] a new sign-up still works with the new rules: a profile without a level, no questions on that page', !!lj && !('lvl' in lj) && !('level' in lj) && !(await pc.$('.svcard')) && (await denC(pc)).length === 0, [lj, await denC(pc)]);
  await pc.click('[data-act="logout"]'); await sleep(250);
  const ljUid = Object.keys(x).find(k => k.startsWith('players/') && x[k].name === 'Late Joiner').slice(8);
  await nc.evaluate(([uid]) => window.__fake.seedAccount('late@example.com', { uid, pw: 'secret12', name: 'Late Joiner', provider: 'password' }), [ljUid]); // the stand-in keeps accounts per page
  await nc.click('.status [data-act="logout"]'); await sleep(250); await loginRaw(nc, 'late@example.com');
  check('[new page] the same account then opens the new page: the level questions come up', /Question 1 of 10/.test(await nc.textContent('.svcard').catch(() => '')));
  const lvL = await SV(nc, PICKS_FOR[2], { wait: 0 }); x = await dC();
  check('[new page] …and are answered once: level 2', lvL === 2 && Object.keys(x).filter(k => k.startsWith('players/')).map(k => x[k]).find(v => v.name === 'Late Joiner').lvl === 2);
  await googleRaw(pc, 'organizer@example.com', 'Gürkan'); await pc.click('[data-act="log-open"]'); await sleep(400);
  const lt = (await pc.textContent('.card')).replace(/\s+/g, ' ');
  check('[v27 page] the activity log lists the new kind of entry in its plain form, without errors', /Nil level-self · 5 · Experienced/.test(lt) && /Late Joiner level-self · 2 · Basics/.test(lt) && pc.__errs.length === 0, lt.slice(0, 300));
  await pc.click('[data-act="log-close"]'); await sleep(150); await pc.click('.orgbtns [data-act="players-open"]'); await sleep(250);
  check('[v27 page] its Players page shows the levels with the group names it knows (Late Joiner: 2 · Basics, Nil: 5 · Experienced) and can change them', (await pc.inputValue('.prow select[data-label="Late Joiner"]')) === '2' && (await pc.inputValue('.prow select[data-label="Nil"]')) === '5');
  await pc.selectOption('.prow select[data-label="Nil"]', '7'); await sleep(450); x = await dC();
  check('[v27 page] an organizer changes a level there: stored, the time of the answer stays', x['players/u13'].lvl === 7 && !!x['players/u13'].surveyAt && (await denC(pc)).length === 0, [x['players/u13'], await denC(pc)]);
  check('[v27 page] no page errors', pc.__errs.length === 0 && oc.__errs.length === 0 && nc.__errs.length === 0, [pc.__errs, oc.__errs, nc.__errs]);
  await ctxC.close();
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all going-live checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
