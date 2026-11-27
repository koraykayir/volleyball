// Level range per event (build v27): the organizer limits an event to a range of levels (also while it is
// running), with or without players whose level is not set yet. Players outside the range get a warning instead of
// the Join button and the rules refuse their sign-up; people already on the list keep their spot and are shown to
// the organizer. Runs against the rules port (v27); the last part uses the live page (v26) against the same data.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = '/home/claude/fbwork/v12/index.v26.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const id = d.toISOString().slice(0, 10); window.__sid = id;
  const P = [['uOrg', 'Gürkan', { surveyAt: new f.Timestamp(4) }], ['uAna', 'Ana', { lvl: 5 }], ['uBen', 'Ben', { lvl: 8 }], ['uCem', 'Cem', { lvl: 2 }], ['uDia', 'Dia', { surveyAt: new f.Timestamp(5) }], ['uEve', 'Eve', { lvl: 10 }], ['uFay', 'Fay', { level: 3, surveyAt: new f.Timestamp(6) }]];   // Dia and Fay answered the questions once and were set back to Unknown: not asked again
  P.forEach(([uid, name]) => f.seedAccount((uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionId: id, pageUrl: 'https://example.com/v/' });
  f.seed('sessions/' + id, { date: id, time: '19:00', place: 'East61', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, roster: null, summary: null, playedAt: null, price: '8 €' });
  P.forEach(([uid, name, x], i) => { f.seed('players/' + uid, Object.assign({ name, email: (uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', createdAt: new f.Timestamp(1 + i) }, x)); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  [['uBen', 'Ben'], ['uDia', 'Dia']].forEach(([uid, name], i) => f.seed('signups/' + id + '_' + uid, { sessionId: id, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }));
  f.seed('signups/hand1', { sessionId: id, name: 'Handy', uid: 'uOrg', createdAt: new f.Timestamp(1010), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'organizer' });
  f.seed('ratings/handy', { name: 'Handy', r10: 3 });
};
const mkPage = async (ctx, file) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(300); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); };
(async () => {
  const p = path.join(__dirname, 'fb25.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const pOld = path.join(__dirname, 'fb25old.html'); fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed);
  const org = await mkPage(ctx, p); const dev = {}; for (const n of ['Ana', 'Cem', 'Fay', 'Eve']) dev[n] = await mkPage(ctx, p);
  const old = await mkPage(ctx, pOld); // a phone that still runs the live build
  const dump = () => org.evaluate(() => window.__fake.dump());
  const denials = pg => pg.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const sid = await org.evaluate(() => window.__sid); const sess = async () => (await dump())['sessions/' + sid];
  const card = pg => pg.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => !x.classList.contains('authcard')); return c ? c.textContent : ''; });
  const direct = (pg, uid, name) => pg.evaluate(async ([sid, uid, name]) => { const fs = firebase.firestore(); try { await fs.collection('signups').doc(sid + '_' + uid).set({ sessionId: sid, name, uid, createdAt: firebase.firestore.FieldValue.serverTimestamp(), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); return 'written'; } catch (e) { return e.code; } }, [sid, uid, name]);
  await google(org, 'organizer@example.com', 'Gürkan'); for (const n of Object.keys(dev)) await google(dev[n], n.toLowerCase() + '@example.com', n);

  // ---- 1. the form
  check('form: "Who can join" with All levels selected, both selects on Any, the unknown box disabled', (await org.textContent('.lvfield .chip.sel')) === 'All levels' && (await org.inputValue('#evLvMin')) === '0' && (await org.inputValue('#evLvMax')) === '0' && (await org.$eval('#evLvUnknown', el => el.disabled && !el.checked)));
  check('summary: everyone can join', /Everyone can join/.test(await org.textContent('#lvSummary')));
  check('no level pill in the band, no marks in the list, no level line in the announcement', !/Level/.test(await org.textContent('.band .ev-meta')) && !(await org.$('.row .pill.warn')) && !/📊/.test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))));
  check('player card without a range shows no level pill', !(await dev.Ana.$('.lvfor')) && !!(await dev.Ana.$('[data-act="join"]')));
  check('shortcuts follow the groups: All levels, Basics 1–2, Developing 3–4, Experienced 5–6, Advanced 7–10', (await org.$$eval('.lvfield .chip', els => els.map(e => e.textContent.trim()).join('|'))) === 'All levels|Basics 1–2|Developing 3–4|Experienced 5–6|Advanced 7–10', await org.$$eval('.lvfield .chip', els => els.map(e => e.textContent.trim())));
  await org.click('.lvfield .chip[data-lo="5"]'); await sleep(150);
  check('shortcut Experienced: selects show 5 and 6, the chip is selected, unsaved changes', (await org.inputValue('#evLvMin')) === '5' && (await org.inputValue('#evLvMax')) === '6' && (await org.textContent('.lvfield .chip.sel')) === 'Experienced 5–6' && !!(await org.$('.pill.dirty')) && !(await org.$eval('#evLvUnknown', el => el.disabled)) && /Levels 5–6 · Experienced can join/.test(await org.textContent('#lvSummary')));
  await org.selectOption('#evLvMin', '4'); await sleep(150);
  check('a range across two groups (4 to 6) picked by hand: no shortcut is marked', (await org.inputValue('#evLvMin')) === '4' && (await org.inputValue('#evLvMax')) === '6' && !(await org.$('.lvfield .chip.sel')));
  check('summary names the range and says unknown levels cannot join', /Levels 4–6 can join\. Players whose level is not set yet cannot\./.test(await org.textContent('#lvSummary')), await org.textContent('#lvSummary'));
  check('preview before saving: Ben (8), Dia (unknown) and Handy (3) are outside', /Ben \(8\), Dia \(unknown\), Handy \(3\)/.test(await org.textContent('#lvOutside')), await org.textContent('#lvOutside').catch(() => null));
  check('nothing stored yet', (await sess()).minLevel === undefined);
  await org.click('[data-act="ev-update"]'); await sleep(400);
  let s = await sess();
  check('saved on the running event: minLevel 4, maxLevel 6, allowUnknown false; everything else untouched', s.minLevel === 4 && s.maxLevel === 6 && s.allowUnknown === false && s.capacity === 8 && s.place === 'East61' && s.status === 'open' && s.price === '8 €', s);
  check('logged: levels all → 4–6', (await logs('session-update')).some(e => /levels all → 4–6/.test(e.detail)), await logs('session-update'));
  check('band shows the range', /Levels 4–6/.test(await org.textContent('.band .ev-meta')), await org.textContent('.band .ev-meta'));
  const pills = await org.$$eval('.row', els => els.map(e => e.querySelector('.n').textContent.trim() + ':' + [...e.querySelectorAll('.pill.warn')].map(x => x.textContent).join('/')));
  check('people already on the list stay; the organizer sees who is outside', pills.join('|') === 'Ben:level 8|Dia:level unknown|Handy:level 3', pills);
  check('announcement has the level line', /📊 Levels 4–6 only/.test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))), await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm)));

  // ---- 2. players
  check('Ana (5): sees who the event is for and can join', /Levels 4–6/.test(await dev.Ana.textContent('.lvfor')) && /Only for players in this range/.test(await dev.Ana.textContent('.lvfor')) && !!(await dev.Ana.$('[data-act="join"]')) && !(await dev.Ana.$('.lvwarn')));
  await dev.Ana.click('[data-act="join"]'); await sleep(400);
  check('Ana joined', (await dump())['signups/' + sid + '_uAna'].status === 'active' && /You're in/.test(await card(dev.Ana)), await denials(dev.Ana));
  check('Cem (2): warning instead of the Join button, with both the range and the own level', !(await dev.Cem.$('[data-act="join"]')) && /can't join this session: it is not open to your level/.test(await dev.Cem.textContent('.lvwarn')) && /levels 4–6/i.test(await dev.Cem.textContent('.lvwarn')) && /your level is 2 · Basics/.test(await dev.Cem.textContent('.lvwarn')), await dev.Cem.textContent('.lvwarn').catch(() => null));
  const joinCard = async pg => (await pg.$eval('.lvwarn', e => { const c = e.closest('.card'); return { h3: [...c.querySelectorAll('h3')].map(h => h.textContent.trim()), text: c.textContent.replace(/\s+/g, ' ').trim(), cd: !!c.querySelector('.countdown, .cd, [data-open]') || /\d+d \d\d:\d\d:\d\d|\d\d:\d\d:\d\d/.test(c.textContent), btn: !!e.querySelector('[data-act="survey-open"]') }; }));
  const cCem = await joinCard(dev.Cem);
  check('Cem: the heading of that card says "Not for your level" (v29), not "Join this session" with a count of free spots', cCem.h3.join('|') === 'Not for your level' && !/Join this session/.test(cCem.text) && !/spots? left/.test(cCem.text) && !/First come, first served/.test(cCem.text) && /Only for players in this range/.test(cCem.text) && !cCem.btn, cCem);
  // the same player while sign-ups are not open yet (the opening time is set on his copy of the data only)
  await dev.Cem.evaluate(([path]) => { const f = window.__fake; f.seed(path, Object.assign({}, f.store.get(path), { opensAt: new Date(Date.now() + 3 * 864e5).toISOString() })); }, ['sessions/' + sid]); await sleep(350);
  const cCem2 = await joinCard(dev.Cem);
  check('Cem before sign-ups open: the same heading; no "Not open yet", no countdown, no "Join button appears when it opens"', cCem2.h3.join('|') === 'Not for your level' && !/Not open yet/.test(cCem2.text) && !cCem2.cd && !/Join button appears/.test(cCem2.text) && /it is not open to your level/.test(cCem2.text) && /Opens in/.test(await dev.Cem.textContent('.tab .ts')), cCem2);
  await dev.Cem.evaluate(([path]) => { const f = window.__fake; const x = Object.assign({}, f.store.get(path)); delete x.opensAt; f.seed(path, x); }, ['sessions/' + sid]); await sleep(350);
  check('Cem: calling the join action anyway does nothing', (await dev.Cem.evaluate(async () => { await window.__vb.actions.join(); return true; })) && !(await dump())['signups/' + sid + '_uCem']);
  check('Cem: a sign-up written past the page is refused by the rules', (await direct(dev.Cem, 'uCem', 'Cem')) === 'permission-denied' && !(await dump())['signups/' + sid + '_uCem']);
  check('Fay (level not set): warning says the level has to be set first', !(await dev.Fay.$('[data-act="join"]')) && /your level has not been set/.test(await dev.Fay.textContent('.lvwarn')) && /an organizer has to set your level first/.test(await dev.Fay.textContent('.lvwarn')), await dev.Fay.textContent('.lvwarn').catch(() => null));
  const cFay = await joinCard(dev.Fay);
  check('Fay (answered the questions once, set back to Unknown): heading "Your level is not set yet"; no button to the questions, an organizer has to set it', cFay.h3.join('|') === 'Your level is not set yet' && !/Join this session/.test(cFay.text) && !/spots? left/.test(cFay.text) && !cFay.btn && !/Answer the 10/.test(cFay.text), cFay);
  check('Fay: refused by the rules as well (the old self-chosen level 3 does not count)', (await direct(dev.Fay, 'uFay', 'Fay')) === 'permission-denied');
  check('Eve (10): warning with her level', /your level is 10 · Advanced/.test(await dev.Eve.textContent('.lvwarn')));
  check('the organizer (own level not set) is not held to the range (v31): the Join button and the line for organizers, no warning', !(await org.$('.lvwarn')) && !!(await org.$('[data-act="join"]')) && /As an organizer you can join anyway\./.test(await org.textContent('.lvfor')), await org.textContent('.lvfor').catch(() => null));

  // ---- 3. allow unknown levels
  await org.check('#evLvUnknown'); await sleep(150);
  check('ticking the box: summary and preview follow (Dia no longer outside)', /and players whose level is not set yet/.test(await org.textContent('#lvSummary')) && /Ben \(8\), Handy \(3\)/.test(await org.textContent('#lvOutside')) && !/Dia/.test(await org.textContent('#lvOutside')), [await org.textContent('#lvSummary'), await org.textContent('#lvOutside')]);
  await org.click('[data-act="ev-update"]'); await sleep(400); s = await sess();
  check('saved: allowUnknown true', s.allowUnknown === true && s.minLevel === 4 && s.maxLevel === 6 && (await logs('session-update')).some(e => /levels 4–6 → 4–6 \+ unknown/.test(e.detail)), [s, await logs('session-update')]);
  check('Fay now sees the Join button by itself, and the card says unknown levels are welcome', !!(await dev.Fay.$('[data-act="join"]')) && !(await dev.Fay.$('.lvwarn')) && /Also open to players whose level is not set yet/.test(await dev.Fay.textContent('.lvfor')));
  await dev.Fay.click('[data-act="join"]'); await sleep(400);
  check('Fay joined', (await dump())['signups/' + sid + '_uFay'].status === 'active', await denials(dev.Fay));
  check('Cem and Eve still cannot', !!(await dev.Cem.$('.lvwarn')) && !!(await dev.Eve.$('.lvwarn')) && (await direct(dev.Eve, 'uEve', 'Eve')) === 'permission-denied');
  check('announcement: "(or level not set yet)"', /📊 Levels 4–6 \(or level not set yet\)/.test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))));

  // ---- 4. the organizer changes a level: the player's page follows
  await org.click('.orgbtns [data-act="players-open"]'); await sleep(150); await org.selectOption('.prow select[data-label="Cem"]', '4'); await sleep(400);
  check('Cem set to 4: the Join button appears on his phone, own level strip updated', !!(await dev.Cem.$('[data-act="join"]')) && !(await dev.Cem.$('.lvwarn')) && /4 · Developing/.test(await dev.Cem.textContent('.mylevel')));
  await dev.Cem.click('[data-act="join"]'); await sleep(400);
  check('Cem joined', (await dump())['signups/' + sid + '_uCem'].status === 'active', await denials(dev.Cem));
  await org.click('.backbar [data-act="players-close"]'); await sleep(150);

  // ---- 5. narrowing the range while people are on the list; from/to keep each other valid
  await org.selectOption('#evLvMin', '5'); await sleep(150);
  check('From 5: range 5–6 (now the group Experienced), Cem (4) listed as outside, nobody removed', /Levels 5–6 · Experienced can join/.test(await org.textContent('#lvSummary')) && /Ben \(8\), Handy \(3\), Cem \(4\)/.test(await org.textContent('#lvOutside')), [await org.textContent('#lvSummary'), await org.textContent('#lvOutside')]);
  await org.selectOption('#evLvMin', '8'); await sleep(150);
  check('From 8 with To 6: To follows to 8', (await org.inputValue('#evLvMax')) === '8' && /Level 8 can join/.test(await org.textContent('#lvSummary')), [await org.inputValue('#evLvMax'), await org.textContent('#lvSummary')]);
  await org.selectOption('#evLvMax', '3'); await sleep(150);
  check('To 3 with From 8: From follows to 3', (await org.inputValue('#evLvMin')) === '3' && (await org.inputValue('#evLvMax')) === '3');
  await org.selectOption('#evLvMin', '0'); await sleep(150);
  check('From Any, To 3: levels 1–3, across two groups, so no shortcut is marked', /Levels 1–3 can join/.test(await org.textContent('#lvSummary')) && !(await org.$('.lvfield .chip.sel')));
  await org.selectOption('#evLvMax', '2'); await sleep(150);
  check('From Any, To 2: levels 1–2 (Basics), the shortcut is marked', /Levels 1–2 · Basics can join/.test(await org.textContent('#lvSummary')) && (await org.textContent('.lvfield .chip.sel')) === 'Basics 1–2');
  await org.selectOption('#evLvMin', '5'); await org.selectOption('#evLvMax', '6'); await sleep(150); await org.click('[data-act="ev-update"]'); await sleep(400); s = await sess();
  check('saved 5–6 (+ unknown): Cem keeps his spot', s.minLevel === 5 && s.maxLevel === 6 && s.allowUnknown === true && (await dump())['signups/' + sid + '_uCem'].status === 'active' && /You're in/.test(await card(dev.Cem)));
  const pills2 = await org.$$eval('.row', els => els.map(e => e.querySelector('.n').textContent.trim() + ':' + [...e.querySelectorAll('.pill.warn')].map(x => x.textContent).join('/')));
  check('list marks: Ben 8, Handy 3, Cem 4; Dia, Ana, Fay fine', pills2.join('|') === 'Ben:level 8|Dia:|Handy:level 3|Ana:|Fay:|Cem:level 4', pills2);
  // Cem leaves (an organizer lets him go) and cannot come back
  await dev.Cem.click('[data-act="leave-ask"]'); await sleep(100); await dev.Cem.click('[data-act="leave-yes"]'); await sleep(400);
  await org.click('.row [data-act="leave-approve"]'); await sleep(400);
  check('Cem left; coming back is not offered (warning again)', (await dump())['signups/' + sid + '_uCem'].status === 'left' && !(await dev.Cem.$('[data-act="join"]')) && /your level is 4 · Developing/.test(await dev.Cem.textContent('.lvwarn')));
  const rejoin = await dev.Cem.evaluate(async (sid) => { try { await firebase.firestore().collection('signups').doc(sid + '_uCem').update({ status: 'active', createdAt: firebase.firestore.FieldValue.serverTimestamp(), name: 'Cem' }); return 'written'; } catch (e) { return e.code; } }, sid);
  check('…and a rejoin written past the page is refused', rejoin === 'permission-denied' && (await dump())['signups/' + sid + '_uCem'].status === 'left', rejoin);
  // the organizer can still add anyone
  await org.fill('#addName', 'Guest Nine'); await org.click('[data-act="add-player"]'); await sleep(400);
  check('"Add to list" by the organizer is not limited by the range', Object.values(await dump()).some(v => v && v.name === 'Guest Nine' && v.addedBy === 'organizer' && v.status === 'active'), await denials(org));

  // ---- 6. the live build (v26) on a phone that has not reloaded yet
  await google(old, 'eve@example.com', 'Eve');
  check('v26 page: shows the event and a Join button (it does not know about ranges)', !!(await old.$('[data-act="join"]')));
  await old.click('[data-act="join"]'); await sleep(900);
  check('v26 page: the sign-up of someone outside the range is refused by the rules', !(await dump())['signups/' + sid + '_uEve'] && (await denials(old)).length >= 1, await denials(old));
  check('v26 page: no page errors', old.__errs.length === 0, old.__errs);

  // ---- 7. back to all levels
  await org.click('.lvfield .chip[data-lo="0"]'); await sleep(150);
  check('All levels: selects back to Any, box cleared and disabled', (await org.inputValue('#evLvMin')) === '0' && (await org.inputValue('#evLvMax')) === '0' && (await org.$eval('#evLvUnknown', el => el.disabled && !el.checked)) && !(await org.$('#lvOutside')));
  await org.click('[data-act="ev-update"]'); await sleep(400); s = await sess();
  check('saved: no range any more', s.minLevel === null && s.maxLevel === null && s.allowUnknown === false && (await logs('session-update')).some(e => /levels 5–6 \+ unknown → all/.test(e.detail)), s);
  check('everyone gets the Join button back (Eve, Cem), marks and pills gone', !!(await dev.Eve.$('[data-act="join"]')) && !!(await dev.Cem.$('[data-act="join"]')) && !(await dev.Eve.$('.lvfor')) && !(await org.$('.row .pill.warn')) && !/Level/.test(await org.textContent('.band .ev-meta')));
  await dev.Eve.click('[data-act="join"]'); await dev.Cem.click('[data-act="join"]'); await sleep(500);
  const dd = await dump();
  check('Eve joined, Cem rejoined at the back', dd['signups/' + sid + '_uEve'].status === 'active' && dd['signups/' + sid + '_uCem'].status === 'active', [await denials(dev.Eve), await denials(dev.Cem)]);
  const st = await org.evaluate(() => window.__fake.ruleStats);
  check('rule look-ups within the limits on every device', st.overLimit.length === 0 && (await Promise.all(Object.values(dev).map(pg => pg.evaluate(() => window.__fake.ruleStats.overLimit.length)))).every(n => n === 0), st);
  console.log('RULESTATS ' + JSON.stringify(await dev.Ana.evaluate(() => window.__fake.ruleStats)));
  check('no page errors', [org].concat(Object.values(dev)).every(pg => pg.__errs.length === 0), [org].concat(Object.values(dev)).map(pg => pg.__errs));
  await ctx.close();

  // ---- 8. demo mode (no Firebase): the same warning
  const ctxL = await browser.newContext({ viewport: { width: 390, height: 900 } }); const lp = await ctxL.newPage(); const lerrs = []; lp.on('pageerror', e => lerrs.push(e.message)); await lp.route('**/cdn.jsdelivr.net/**', r => r.abort()); await lp.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await lp.goto('file://' + SRC); await sleep(300);
  await lp.click('[data-act="org-open"]'); await sleep(80); await lp.click('[data-act="org-demo"]'); await sleep(200);
  await lp.click('.lvfield .chip[data-lo="7"]'); await sleep(100); await lp.click('[data-act="ev-update"]'); await sleep(200);
  check('demo: Advanced 7–10 saved on the example event', await lp.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const s = db.sessions[db.config.currentSessionId]; return s.minLevel === 7 && s.maxLevel === 10 && s.allowUnknown === false; }));
  check('demo: the organizer sees the example players outside the range', (await lp.$$('.row .pill.warn')).length >= 5 && /On the list but outside this range/.test(await lp.textContent('#lvOutside')));
  await lp.click('[data-act="logout"]'); await sleep(200);
  await lp.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100); await lp.fill('#auName', 'Demo Me'); await lp.fill('#auEmail', 'me@example.com'); await lp.fill('#auPass', 'secret1'); await lp.click('[data-act="auth-register"]'); await sleep(300); await SV(lp);
  check('demo: a new account (level 5 from the questions) gets the warning, no Join button', !!(await lp.$('.lvwarn')) && !(await lp.$('[data-act="join"]')) && /Levels 7–10 · Advanced/.test(await lp.textContent('.band .ev-meta')) && /your level is 5 · Experienced/.test(await lp.textContent('.lvwarn')));
  check('demo: no page errors', lerrs.length === 0, lerrs);
  await ctxL.close();
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all level-range checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
