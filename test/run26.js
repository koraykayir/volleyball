// Several open sessions at the same time (build v27): one tab per session, coloured by its state; every session
// has its own countdown, list, payments and roster; "Mark as played" moves a session to Previous sessions, where
// organizers can still tick payments and no-shows or reopen it. Runs against the rules port, with a second
// device, and with a phone that still runs the live build (v26) on the same data.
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
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const A = iso(3), B = iso(5), H = iso(-4); const eu = s => s.slice(8) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4);
const seed = ([A, H]) => { if (window.top !== window) return;
  const f = window.__fake; const P = [['uOrg', 'Gürkan', 7], ['uAna', 'Ana', 8], ['uBen', 'Ben', 5], ['uCem', 'Cem', 2], ['uDia', 'Dia', 0]];
  P.forEach(([uid, name]) => f.seedAccount((uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('config/app', { title: 'Volley', organizer: 'Gürkan', currentSessionId: A, pageUrl: 'https://example.com/v/' }); // as build v26 left it: one id, no list
  const sess = (id, x) => f.seed('sessions/' + id, Object.assign({ date: id, time: '19:00', place: 'East61', capacity: 4, benchCap: 2, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: new f.Timestamp(Date.now() - 86400e3) }, x));
  sess(A, {});
  sess(H, { status: 'played', playedAt: new f.Timestamp(Date.now() - 3 * 86400e3), roster: { teams: [{ p: ['Ben', 'Cem'] }, { p: ['Dia', 'Old Guest'] }], b: [], c: ['2v2'] }, summary: { attendees: [{ key: H + '_uBen', uid: 'uBen', name: 'Ben', paid: true, noshow: false, guestOf: '' }, { key: H + '_uCem', uid: 'uCem', name: 'Cem', paid: false, noshow: false, guestOf: '' }, { key: H + '_uDia', uid: 'uDia', name: 'Dia', paid: false, noshow: false, guestOf: '' }, { name: 'Old Guest', paid: false, noshow: false }] } });
  P.forEach(([uid, name, lvl], i) => { f.seed('players/' + uid, Object.assign({ name, email: (uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', createdAt: new f.Timestamp(1 + i) }, lvl ? { lvl } : {})); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  const su = (sid, uid, name, i, x) => f.seed('signups/' + sid + '_' + uid, Object.assign({ sessionId: sid, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }, x));
  su(A, 'uBen', 'Ben', 0, {}); su(A, 'uCem', 'Cem', 1, {}); su(H, 'uBen', 'Ben', 0, { paid: true }); su(H, 'uCem', 'Cem', 1, {}); // Dia's sign-up for the old session is gone (deleted account, say)
};
const mkPage = async (ctx, file, hash) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file + (hash || '')); await sleep(350); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); };
const tabs = pg => pg.$$eval('.tab', els => els.map(e => ({ id: e.dataset.id, st: e.dataset.state, sel: e.classList.contains('sel'), aria: e.getAttribute('aria-selected'), date: e.querySelector('.td').textContent, place: e.querySelector('.tp').textContent, state: e.querySelector('.ts').textContent, me: (e.querySelector('.tme') || {}).textContent || '' })));
const toastOf = pg => pg.textContent('#vb-toast').catch(() => '');
const names = pg => pg.$$eval('.row .n', els => els.map(e => e.textContent.trim()));
(async () => {
  const p = path.join(__dirname, 'fb26.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const pOld = path.join(__dirname, 'fb26old.html'); fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed, [A, H]);
  const org = await mkPage(ctx, p); const ana = await mkPage(ctx, p); const ben = await mkPage(ctx, p); const old = await mkPage(ctx, pOld);
  const dump = () => org.evaluate(() => window.__fake.dump());
  const denials = pg => pg.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const cfg = async () => (await dump())['config/app'];
  await google(org, 'organizer@example.com', 'Gürkan'); await google(ana, 'ana@example.com', 'Ana'); await google(ben, 'ben@example.com', 'Ben'); await google(old, 'cem@example.com', 'Cem');

  // ---- 1. one open session: the page looks as before
  const one = await tabs(ana); const oneBox = await ana.evaluate(() => { const t = document.querySelector('.tab'), w = document.querySelector('.tabs'); if (!t || !w) return null; const r = t.getBoundingClientRect(), wr = w.getBoundingClientRect(), cs = getComputedStyle(w); return { card: Math.round(r.width), room: Math.round(wr.width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), one: w.classList.contains('one'), label: document.querySelector('.tabsbar').getAttribute('aria-label'), above: document.querySelector('.tabsbar').getBoundingClientRect().top < document.querySelector('.band').getBoundingClientRect().top }; });
  check('one open session: its card is shown too (since v28), alone and selected: date, time and place, state', one.length === 1 && one[0].id === A && one[0].sel && one[0].aria === 'true' && /\d/.test(one[0].date) && one[0].place.length > 3 && one[0].state.length > 2, one);
  check('the single card spans the width of the page, above the band; the old single id is enough to find the session', !!oneBox && oneBox.one && oneBox.above && Math.abs(oneBox.card - oneBox.room) <= 1 && oneBox.label === 'Open session' && (await ana.evaluate(() => window.__vb.S.vm.eventId)) === A && (await names(ana)).join(',') === 'Ben,Cem', oneBox);
  await ana.click('.tab'); await sleep(150);
  check('tapping the single card changes nothing (it is the session on screen)', (await tabs(ana)).length === 1 && (await ana.evaluate(() => window.__vb.S.vm.eventId)) === A && ana.__errs.length === 0, ana.__errs);
  check('organizer form: Update this session + "+ New session", no reset button', !!(await org.$('[data-act="ev-update"]')) && !!(await org.$('[data-act="ev-new-open"]')) && !(await org.$('[data-act="ev-new-ask"]')) && !/resets the list/.test(await org.textContent('.org')) && /Current: /.test(await org.textContent('.org .sub')));
  check('history: the played session, nothing else', (await org.evaluate(() => window.__vb.S.vm.history.map(h => h.id).join(','))) === H);

  // ---- 2. "+ New session"
  await org.fill('#evNote', 'bring water'); await sleep(100); // an unsaved edit of the current session
  await org.click('[data-act="ev-new-open"]'); await sleep(150);
  check('new-session form: date empty, time / place / sizes / price taken over, levels open, note empty', (await org.inputValue('#evDate')) === '' && (await org.inputValue('#evTime')) === '19:00' && (await org.inputValue('#evPlace')) === 'East61' && (await org.inputValue('#evCap')) === '4' && (await org.inputValue('#evBench')) === '2' && (await org.inputValue('#evPrice')) === '8 €' && (await org.inputValue('#evNote')) === '' && (await org.inputValue('#evLvMin')) === '0');
  check('says that the open session stays as it is; Create is disabled until there is a date', /A new session, next to the open one/.test(await org.textContent('#evNewNote')) && (await org.$eval('[data-act="ev-new-ask"]', el => el.disabled)) && /Enter the date first/.test(await org.textContent('.org .sub')) && (await org.textContent('[data-act="ev-new-ask"]')) === 'Create session');
  check('while a new session is filled in: no Update / Mark as played / Delete / announcement of the other one', !(await org.$('[data-act="ev-update"]')) && !(await org.$('[data-act="done-ask"]')) && !(await org.$('[data-act="ev-delete-ask"]')) && !(await org.$('[data-act="announce-copy"]')));
  await org.click('[data-act="ev-new-cancel"]'); await sleep(150);
  check('Cancel: back to the current session with its unsaved edit', (await org.inputValue('#evNote')) === 'bring water' && (await org.inputValue('#evDate')) === eu(A) && !!(await org.$('.pill.dirty')) && !!(await org.$('[data-act="ev-update"]')));
  await org.click('[data-act="ev-new-open"]'); await sleep(150);
  await org.fill('#evDate', eu(B)); await org.fill('#evTime', '11:00'); await org.fill('#evPlace', 'Beach 7'); await org.click('.lvfield .chip[data-lo="7"]'); await sleep(150);
  check('Create enabled once the date is in', !(await org.$eval('[data-act="ev-new-ask"]', el => el.disabled)));
  await org.click('[data-act="ev-new-ask"]'); await sleep(600);
  let d = await dump();
  check('second session created (Advanced only), the first one untouched', d['sessions/' + B] && d['sessions/' + B].status === 'open' && d['sessions/' + B].place === 'Beach 7' && d['sessions/' + B].minLevel === 7 && d['sessions/' + B].maxLevel === 10 && d['sessions/' + A].status === 'open' && d['sessions/' + A].summary === null && d['sessions/' + A].note === '' && Object.keys(d).filter(k => k.startsWith('signups/' + A)).length === 2, [d['sessions/' + B], d['sessions/' + A]]);
  check('config: both sessions listed (the one from before v27 included), old-style id on the earlier one', JSON.stringify(d['config/app'].currentSessionIds) === JSON.stringify([A, B]) && d['config/app'].currentSessionId === A, d['config/app']);
  check('logged with the level range', (await logs('session-create')).some(e => e.sessionId === B && /Beach 7/.test(e.detail) && /levels 7–10/.test(e.detail)), await logs('session-create'));
  let t = await tabs(org);
  check('organizer: two tabs, the new session selected, toast', t.length === 2 && t[0].id === A && t[1].id === B && t[1].sel && !t[0].sel && t[1].aria === 'true' && /Session created/.test(await toastOf(org)), [t, await toastOf(org)]);
  check('organizer form now edits the new session; the unsaved edit of the first one is kept for its tab', (await org.inputValue('#evPlace')) === 'Beach 7' && (await org.inputValue('#evNote')) === '' && !(await org.$('.pill.dirty')) && /Selected: /.test(await org.textContent('.org .sub')));
  await org.click('.tab[data-id="' + A + '"]'); await sleep(150);
  check('back on the first tab: its unsaved note is still in the form', (await org.inputValue('#evNote')) === 'bring water' && !!(await org.$('.pill.dirty')));
  await org.click('[data-act="ev-update"]'); await sleep(300);
  check('updating one session leaves the other alone', (await dump())['sessions/' + A].note === 'bring water' && (await dump())['sessions/' + B].note === '');

  // ---- 3. players see the tabs appear
  t = await tabs(ana);
  check('player: tabs appear by themselves; the earlier session stays selected', t.length === 2 && t[0].sel && t[0].id === A && (await ana.evaluate(() => window.__vb.S.vm.eventId)) === A, t);
  check('tab texts: date, time · place, state; colours by state (2 of 4 taken → open)', t[0].place === '19:00 · East61' && t[0].st === 'open' && t[0].state === '2 spots left' && t[1].place === '11:00 · Beach 7' && t[1].st === 'open' && t[1].state === '4 spots left' && /Levels 7–10 · Advanced/.test(t[1].me), t);
  check('Ben (level 5): the Advanced tab says "Not for your level"', (await tabs(ben))[1].me === 'Not for your level', await tabs(ben));
  await ana.click('.tab[data-id="' + B + '"]'); await sleep(200);
  check('switching the tab: band, list and address follow; the choice is remembered', /Beach 7/.test(await ana.textContent('.band')) && (await names(ana)).length === 0 && (await ana.evaluate(() => location.hash)) === '#e=' + B && (await ana.evaluate(() => JSON.parse(localStorage.getItem('vb.sel')))) === B && (await tabs(ana))[1].sel);
  await ana.click('[data-act="join"]'); await sleep(450);
  check('Ana (level 8) joins the Advanced session: #1 there, the other list unchanged', (await dump())['signups/' + B + '_uAna'].status === 'active' && /You're in · #1/.test(await ana.textContent('.wrap')) && (await tabs(ana))[1].me === 'You: #1' && (await tabs(ana))[0].me === '', [await tabs(ana), await denials(ana)]);
  await ana.click('.tab[data-id="' + A + '"]'); await sleep(200); await ana.click('[data-act="join"]'); await sleep(450);
  check('…and the other session too: #3 there; both tabs show where she stands', (await dump())['signups/' + A + '_uAna'].status === 'active' && (await tabs(ana))[0].me === 'You: #3' && (await tabs(ana))[1].me === 'You: #1' && (await names(ana)).join(',') === 'Ben,Cem,Ana', await tabs(ana));
  check('Ben sees the first list grow; the Advanced session shows the warning instead of Join', (await names(ben)).join(',') === 'Ben,Cem,Ana' && (await tabs(ben))[0].state === '1 spot left' && (await tabs(ben))[0].me === 'You: #1');
  await ben.click('.tab[data-id="' + B + '"]'); await sleep(200);
  check('Ben on the Advanced tab: warning, no Join button', !!(await ben.$('.lvwarn')) && !(await ben.$('[data-act="join"]')) && (await names(ben)).join(',') === 'Ana');
  await ben.click('.tab[data-id="' + A + '"]'); await sleep(150);

  // ---- 4. the live build (v26) on the same data
  check('v26 page: shows the earlier session (the old-style id) with the up-to-date list', /East61/.test(await old.textContent('.band')) && (await names(old)).join(',') === 'Ben,Cem,Ana' && old.__errs.length === 0, old.__errs);

  // ---- 5. things that happen behind the other tab
  await org.click('.tab[data-id="' + B + '"]'); await sleep(200);
  await ana.click('[data-act="leave-ask"]'); await sleep(100); await ana.click('[data-act="leave-yes"]'); await sleep(500);
  check('organizer on tab B is told about a leave request on A, with the session named', new RegExp('^' + (await tabs(org))[0].date + ': Ana asks to leave').test(await toastOf(org)), await toastOf(org));
  await org.click('.tab[data-id="' + A + '"]'); await sleep(200); await org.click('.row [data-act="leave-approve"]'); await sleep(500);
  check('Ana (looking at A) is told she is off that list; her spot on B is untouched', /let you leave/.test(await toastOf(ana)) && (await tabs(ana))[0].me === '' && (await tabs(ana))[1].me === 'You: #1' && (await dump())['signups/' + B + '_uAna'].status === 'active', await toastOf(ana));
  // the list of A fills up: state and colour of its tab change for everyone
  await ana.click('[data-act="join"]'); await sleep(400); await org.fill('#addName', 'Walk In'); await org.click('[data-act="add-player"]'); await sleep(400);
  t = await tabs(ben); check('4 of 4 on A: its tab turns to "Full · bench open" (bench colour)', t[0].st === 'bench' && t[0].state === 'Full · bench open', t);
  await org.fill('#addName', 'Bench One'); await org.click('[data-act="add-player"]'); await sleep(350); await org.fill('#addName', 'Bench Two'); await org.click('[data-act="add-player"]'); await sleep(400);
  t = await tabs(ben); check('bench full as well: "Full" (full colour)', t[0].st === 'full' && t[0].state === 'Full' && t[1].st === 'open', t);
  check('adding by hand went to the selected session only', Object.values(await dump()).filter(v => v && v.addedBy === 'organizer' && v.sessionId === A).length === 3 && Object.values(await dump()).filter(v => v && v.addedBy === 'organizer' && v.sessionId === B).length === 0);

  // ---- 6. payments and roster per session
  await org.click('.row input[data-act="paid-toggle"] >> nth=0'); await sleep(350);
  d = await dump(); check('paid tick on A', d['signups/' + A + '_uBen'].paid === true && d['signups/' + B + '_uAna'].paid === false);
  await org.click('.tab[data-id="' + B + '"]'); await sleep(200);
  check('B has its own payments section and announcement (with its own link)', /Paid: 0 of 1/.test(await org.textContent('.org')) && new RegExp('Sign up: https://example\\.com/v/#e=' + B).test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))) && /📊 Levels 7–10 · Advanced only/.test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))), await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm)));
  await org.click('.tab[data-id="' + A + '"]'); await sleep(200);
  check('A\'s announcement links to A', new RegExp('Sign up: https://example\\.com/v/#e=' + A).test(await org.evaluate(() => window.__vb.announceText(window.__vb.S.vm))));

  // ---- 7. a countdown behind another tab
  await org.evaluate(([C]) => { const f = window.__fake; const now = Date.now(); const b = firebase.firestore().batch(); const fsx = firebase.firestore();
    b.set(fsx.collection('sessions').doc(C), { date: C, time: '20:00', place: 'Hall C', capacity: 4, benchCap: 0, price: '', note: '', opensAt: 'x', opensAtTs: new f.Timestamp(now + 5000), startsAtTs: new f.Timestamp(new Date(C + 'T20:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    b.set(fsx.collection('config').doc('app'), { currentSessionIds: firebase.firestore.FieldValue.arrayUnion(C) }, { merge: true }); return b.commit(); }, [iso(6)]);
  await sleep(600); const C = iso(6);
  t = await tabs(ana); check('third tab with a countdown ("Opens in …", not-open colour)', t.length === 3 && t[2].id === C && t[2].st === 'soon' && /^Opens in 00:00:0\d$/.test(t[2].state), t);
  const c1 = (await tabs(ana))[2].state; await sleep(1300); const c2 = (await tabs(ana))[2].state;
  check('the countdown in the tab ticks', c1 !== c2 && /^Opens in/.test(c2), [c1, c2]);
  await ana.click('.tab[data-id="' + C + '"]'); await sleep(200);
  check('on that tab: the big countdown and no Join button yet', !!(await ana.$('#countdown')) && !(await ana.$('[data-act="join"]')) && /Not open yet/.test(await ana.textContent('.wrap')));
  await ana.click('.tab[data-id="' + A + '"]'); await sleep(4200);
  t = await tabs(ana); check('when it opens: the tab switches to open by itself and a toast names the session', t[2].st === 'open' && t[2].state === '4 spots left' && new RegExp('Sign-ups are open for ' + t[2].date + '!').test(await toastOf(ana)), [t[2], await toastOf(ana)]);

  // ---- 8. rename with entries on several lists
  await ana.click('.tab[data-id="' + C + '"]'); await sleep(150); await ana.click('[data-act="join"]'); await sleep(450);
  await ana.click('[data-act="account-open"]'); await sleep(200); await ana.fill('#acName', 'Ana K'); await ana.click('[data-act="account-rename"]'); await sleep(900);
  d = await dump();
  check('rename: the entries on all three lists follow', d['signups/' + A + '_uAna'].name === 'Ana K' && d['signups/' + B + '_uAna'].name === 'Ana K' && d['signups/' + C + '_uAna'].name === 'Ana K' && d['players/uAna'].name === 'Ana K' && (await denials(ana)).length === 0, [await denials(ana), d['signups/' + B + '_uAna']]);
  await ana.click('[data-act="account-delete-ask"]'); await sleep(100);
  check('deleting the account is blocked while on the list of any open session', (await ana.$eval('[data-act="account-delete-yes"]', el => el.disabled)) && /leave it first/.test(await ana.textContent('.authcard')));
  await ana.click('[data-act="account-close"]'); await sleep(150);

  // ---- 9. mark as played: the session leaves the tabs
  await org.click('.tab[data-id="' + A + '"]'); await sleep(200);
  await org.click('[data-act="done-ask"]'); await sleep(150);
  check('confirm text: moves to Previous sessions right away', /moves to Previous sessions right away/.test(await org.textContent('.org')));
  await org.click('input[data-act="noshow-sel"] >> nth=1'); await org.click('[data-act="done-yes"]'); await sleep(900);
  d = await dump();
  check('A is played: summary stored with the no-show (Cem), sign-ups kept', d['sessions/' + A].status === 'played' && d['sessions/' + A].summary.attendees.length === 6 && d['sessions/' + A].summary.attendees.find(a => a.name === 'Cem').noshow === true && d['signups/' + A + '_uCem'].noshow === true && Object.keys(d).filter(k => k.startsWith('signups/') && d[k].sessionId === A).length === 6, d['sessions/' + A].summary);
  check('config: A removed from the list, old-style id moves on to B', JSON.stringify(d['config/app'].currentSessionIds) === JSON.stringify([B, C]) && d['config/app'].currentSessionId === B, d['config/app']);
  t = await tabs(org); check('organizer: A is gone from the tabs, the next session is selected, toast offers next week', t.length === 2 && t[0].id === B && t[0].sel && /Previous sessions now/.test(await toastOf(org)) && !!(await org.$('#vb-toast .tact')), [t, await toastOf(org)]);
  t = await tabs(ben); check('players: the tab disappears for everyone; Ben (was looking at A) lands on the next session', t.length === 2 && t.every(x => x.id !== A) && t[0].sel && (await ben.evaluate(() => window.__vb.S.vm.eventId)) === B, t);
  check('v26 page follows the old-style id to B', /Beach 7/.test(await old.textContent('.band')), await old.textContent('.band'));
  check('A is under Previous sessions for players, with the list', (await ben.evaluate(() => window.__vb.S.vm.history.map(h => h.id).join(','))) === [H, A].sort().join(','));
  // the toast action: next week's session with the same settings
  await org.click('#vb-toast .tact'); await sleep(800); const A2 = iso(10);
  d = await dump();
  check('"Start next week\'s": same settings 7 days later, added to the open sessions and selected', d['sessions/' + A2] && d['sessions/' + A2].place === 'East61' && d['sessions/' + A2].time === '19:00' && d['sessions/' + A2].capacity === 4 && d['sessions/' + A2].note === 'bring water' && JSON.stringify(d['config/app'].currentSessionIds) === JSON.stringify([B, C, A2]) && d['config/app'].currentSessionId === B && (await org.evaluate(() => window.__vb.S.sel)) === A2, [d['config/app'], d['sessions/' + A2]]);

  // ---- 10. Previous sessions: ticks and reopen
  await org.click('[data-act="hist-toggle"]'); await sleep(200);
  await org.click('details.hist[data-id="' + A + '"] summary'); await sleep(150);
  const ticks = sid => org.$$eval('details.hist[data-id="' + sid + '"] li', els => els.map(e => e.querySelector('.pn').textContent.trim() + ':' + (e.querySelector('[data-act="past-paid"]').checked ? 'P' : '-') + (e.querySelector('[data-act="past-noshow"]').checked ? 'N' : '-')));
  check('organizer sees paid / no-show ticks for the four who played', (await ticks(A)).join('|') === 'Ben:P-|Cem:-N|Ana K:--|Walk In:--', await ticks(A));
  await org.click('details.hist[data-id="' + A + '"] li >> nth=2 >> [data-act="past-paid"]'); await sleep(500);
  d = await dump();
  check('tick paid for Ana K: summary and her sign-up both updated, logged for that session', d['sessions/' + A].summary.attendees.find(a => a.name === 'Ana K').paid === true && d['signups/' + A + '_uAna'].paid === true && (await logs('paid')).some(e => e.sessionId === A && e.name === 'Ana K'), d['sessions/' + A].summary.attendees);
  await org.click('details.hist[data-id="' + A + '"] li >> nth=1 >> [data-act="past-noshow"]'); await sleep(500);
  d = await dump(); check('untick the no-show of Cem', d['sessions/' + A].summary.attendees.find(a => a.name === 'Cem').noshow === false && d['signups/' + A + '_uCem'].noshow === false && (await logs('noshow-undo')).some(e => e.sessionId === A));
  check('the details stay open while ticking', await org.$eval('details.hist[data-id="' + A + '"]', el => el.open));
  // the session from before v27: one attendee has no sign-up any more, one has no key at all
  await org.click('details.hist[data-id="' + H + '"] summary'); await sleep(150);
  await org.click('details.hist[data-id="' + H + '"] li >> nth=2 >> [data-act="past-paid"]'); await sleep(600);
  await org.click('details.hist[data-id="' + H + '"] li >> nth=3 >> [data-act="past-paid"]'); await sleep(600);
  d = await dump();
  check('old session: ticks land in the summary even where the sign-up is gone or was never linked', d['sessions/' + H].summary.attendees[2].paid === true && d['sessions/' + H].summary.attendees[3].paid === true && !d['signups/' + H + '_uDia'] && !(await org.$('.note.bad.banner')), [d['sessions/' + H].summary.attendees, await org.evaluate(() => window.__fake.notFound)]);
  check('players see no ticks, but their own payment state', !(await ben.$('[data-act="past-paid"]')) && (await ben.evaluate(() => { window.__vb.S.ui.histOpen = true; window.__vb.S.lastHTML = ''; window.__vb.render(); const li = [...document.querySelectorAll('details.hist li')].find(x => /Ben/.test(x.textContent) && x.closest('details').dataset.id); return li ? li.textContent : ''; })).includes('you'));
  // reopen
  await org.click('details.hist[data-id="' + A + '"] [data-act="reopen"]'); await sleep(700);
  d = await dump(); t = await tabs(org);
  check('Reopen: A is open again, back in the list of open sessions and selected; the old-style id returns to A', d['sessions/' + A].status === 'open' && JSON.stringify(d['config/app'].currentSessionIds.slice().sort()) === JSON.stringify([A, B, C, A2].sort()) && d['config/app'].currentSessionId === A && t.length === 4 && t[0].id === A && t[0].sel && (await logs('reopened')).some(e => e.sessionId === A), [d['config/app'], t]);
  check('its list is back as it was, with the ticks made meanwhile', (await names(org)).join(',') === 'Ben,Cem,Ana K,Walk In,Bench One,Bench Two' && (await org.$$eval('.row input[data-act="paid-toggle"]', els => els.map(e => e.checked ? 1 : 0).join(''))) === '101000');
  check('players get the tab back', (await tabs(ben)).length === 4 && (await tabs(ben))[0].id === A);

  // ---- 11. delete one of several
  await org.click('.tab[data-id="' + C + '"]'); await sleep(200); await org.click('[data-act="ev-delete-ask"]'); await sleep(100); await org.click('[data-act="ev-delete-yes"]'); await sleep(800);
  d = await dump();
  check('Delete: only that session and its sign-ups are gone', !d['sessions/' + C] && !d['signups/' + C + '_uAna'] && !!d['sessions/' + A] && !!d['signups/' + B + '_uAna'] && JSON.stringify(d['config/app'].currentSessionIds.slice().sort()) === JSON.stringify([A, B, A2].sort()) && (await tabs(org)).length === 3, d['config/app']);

  // ---- 12. an organizer who still has the live build (v26) open
  const oldOrg = await mkPage(ctx, pOld); await sleep(300); await google(oldOrg, 'organizer@example.com', 'Gürkan');
  const D = iso(12); await oldOrg.fill('#evDate', eu(D)); await oldOrg.fill('#evPlace', 'From v26'); await sleep(100);
  await oldOrg.click('[data-act="ev-new-ask"]'); await sleep(150); if (await oldOrg.$('[data-act="ev-new-yes"]')) await oldOrg.click('[data-act="ev-new-yes"]'); await sleep(800);
  d = await dump();
  check('v26 organizer page starts a session: it only sets the old-style id', d['sessions/' + D] && d['config/app'].currentSessionId === D && !d['config/app'].currentSessionIds.includes(D), d['config/app']);
  t = await tabs(org); check('…the new build still shows it, next to the others', t.length === 4 && t.some(x => x.id === D) && t.some(x => x.id === A), t.map(x => x.id));
  await org.click('.tab[data-id="' + A2 + '"]'); await sleep(200); await org.click('[data-act="done-ask"]'); await sleep(100); await org.click('[data-act="done-yes"]'); await sleep(900);
  d = await dump();
  check('the next change by the new build writes the full list, so the v26-made session is not lost', JSON.stringify(d['config/app'].currentSessionIds.slice().sort()) === JSON.stringify([A, B, D].sort()) && d['config/app'].currentSessionId === A && (await tabs(org)).length === 3, d['config/app']);
  check('no page errors on the v26 pages', old.__errs.length === 0 && oldOrg.__errs.length === 0, [old.__errs, oldOrg.__errs]);

  const st = await Promise.all([org, ana, ben].map(pg => pg.evaluate(() => window.__fake.ruleStats)));
  console.log('RULESTATS ' + JSON.stringify(st.map(s => ({ op: s.maxPerOp, batch: s.maxPerBatch, worst: s.worstBatch }))));
  check('rule look-ups within the limits everywhere (10 per write, 20 per batch)', st.every(s => s.overLimit.length === 0 && s.maxPerBatch <= 20), st.map(s => s.overLimit));
  check('no refusals for the organizer or the players', (await denials(org)).length === 0 && (await denials(ana)).length === 0 && (await denials(ben)).length === 0, [await denials(org), await denials(ana), await denials(ben)]);
  check('no page errors', [org, ana, ben].every(pg => pg.__errs.length === 0), [org.__errs, ana.__errs, ben.__errs]);
  await ctx.close();

  // ---- 13. data as build v26 can leave it: the current session already marked as played
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx2.addInitScript(() => { window.__fakeChannel = 'p2'; }); await ctx2.addInitScript(FAKE); await ctx2.addInitScript(RULES); await ctx2.addInitScript(seed, [A, H]);
  await ctx2.addInitScript(([A]) => { if (window.top !== window) return; const f = window.__fake; const s = f.store.get('sessions/' + A); if (s.status === 'played') return; f.seed('sessions/' + A, Object.assign({}, s, { status: 'played', playedAt: new f.Timestamp(Date.now() - 3600e3), summary: { attendees: [{ key: A + '_uBen', uid: 'uBen', name: 'Ben', paid: false, noshow: false, guestOf: '' }, { key: A + '_uCem', uid: 'uCem', name: 'Cem', paid: false, noshow: false, guestOf: '' }] } })); }, [A]);
  const o2 = await mkPage(ctx2, p); const b2 = await mkPage(ctx2, p); await google(o2, 'organizer@example.com', 'Gürkan'); await google(b2, 'ben@example.com', 'Ben');
  check('played "current" session of v26: nothing open, band says so, the session is under Previous sessions', /No session scheduled yet/.test(await b2.textContent('.band')) && (await b2.evaluate(() => window.__vb.S.vm.history.map(h => h.id + ':' + h.played).join(','))) === [H + ':true', A + ':true'].sort().join(',') && !(await b2.$('.tabsbar')));
  check('organizer: empty form to start a session, plus "Same as last time, +7 days"', !!(await o2.$('[data-act="ev-new-ask"]')) && (await o2.textContent('[data-act="ev-new-ask"]')) === 'Start the session' && !!(await o2.$('[data-act="ev-copy-last"]')) && !(await o2.$('[data-act="ev-update"]')));
  await o2.click('[data-act="hist-toggle"]'); await sleep(150); await o2.click('details.hist[data-id="' + A + '"] summary'); await sleep(100);
  await o2.click('details.hist[data-id="' + A + '"] li >> nth=0 >> [data-act="past-paid"]'); await sleep(500);
  let d2 = await o2.evaluate(() => window.__fake.dump());
  check('payments can be ticked there without reopening', d2['sessions/' + A].summary.attendees[0].paid === true && d2['signups/' + A + '_uBen'].paid === true);
  await o2.click('[data-act="ev-copy-last"]'); await sleep(200);
  check('"Same as last time": filled from the last session, one week later', (await o2.inputValue('#evDate')) === eu(iso(10)) && (await o2.inputValue('#evPlace')) === 'East61');
  await o2.click('[data-act="ev-new-ask"]'); await sleep(700); d2 = await o2.evaluate(() => window.__fake.dump());
  check('first session started by the new build: list written from scratch, old-style id set', JSON.stringify(d2['config/app'].currentSessionIds) === JSON.stringify([iso(10)]) && d2['config/app'].currentSessionId === iso(10) && /Session started/.test(await toastOf(o2)) && /East61/.test(await b2.textContent('.band')), d2['config/app']);
  check('no page errors, no refusals (played-current data)', o2.__errs.length === 0 && b2.__errs.length === 0 && ((await o2.evaluate(() => window.__fake.denials)) || []).length === 0, [o2.__errs, b2.__errs, await o2.evaluate(() => window.__fake.denials)]);
  await ctx2.close();

  // ---- 14. demo mode: two example sessions, deep link, remembered tab
  const demo = async (hash, init) => { const c = await browser.newContext({ viewport: { width: 390, height: 900 } }); if (init) await c.addInitScript(init); const pg = await mkPage(c, SRC, hash); return [c, pg]; };
  let [c3, dp] = await demo('');
  t = await tabs(dp); const d2id = t[1] && t[1].id;
  check('demo: two example sessions in tabs; the Thursday one selected, the Saturday one counting down for Basics', t.length === 2 && t[0].sel && t[0].st === 'bench' && t[1].st === 'soon' && /^Opens in 1d /.test(t[1].state) && /Levels 1–2 · Basics/.test(t[1].me), t);
  await c3.close();
  [c3, dp] = await demo('#e=' + d2id);
  check('demo: a link with #e=<id> opens that session', (await tabs(dp))[1].sel && /Beach court/.test(await dp.textContent('.band')), await tabs(dp));
  await dp.evaluate(() => { location.hash = '#e=' + window.__vb.S.vm.active[0]; }); await sleep(250);
  check('demo: changing the hash switches the tab', (await tabs(dp))[0].sel);
  await c3.close();
  [c3, dp] = await demo('', `if (window.top === window) localStorage.setItem('vb.sel', JSON.stringify('${d2id}'));`);
  check('demo: the tab picked last time is selected again', (await tabs(dp))[1].sel, await tabs(dp));
  await dp.click('[data-act="org-open"]'); await sleep(80); await dp.click('[data-act="org-demo"]'); await sleep(250);
  await dp.click('[data-act="done-ask"]'); await sleep(100); await dp.click('[data-act="done-yes"]'); await sleep(400);
  check('demo: marking one of two as played leaves a single session with its card', (await tabs(dp)).length === 1 && (await tabs(dp))[0].sel && /Sporthalle/.test((await tabs(dp))[0].place) && /Sporthalle/.test(await dp.textContent('.band')) && dp.__errs.length === 0, [await tabs(dp), dp.__errs]);
  await c3.close();
  // ---- the card while the page is still loading: an empty card holds its place, so the band does not jump (v28)
  {
    const slow = async (seedFn, args) => { const c = await browser.newContext({ viewport: { width: 390, height: 900 } }); await c.addInitScript(() => { window.__fakeChannel = 'slow' + Math.random(); window.__fakeFirstSnapMs = 900; }); await c.addInitScript(FAKE); await c.addInitScript(RULES); await c.addInitScript(seedFn, args); const pg = await c.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.route('**/cdn.jsdelivr.net/**', r => r.abort()); await pg.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); pg.__errs = errs; await pg.goto('file://' + p); return [c, pg]; };
    const look = pg => pg.evaluate(() => { const t = document.querySelector('.tab'), b = document.querySelector('.band'); return { skel: !!document.querySelector('.tab.skel'), tabs: document.querySelectorAll('.tab').length, real: document.querySelectorAll('.tab[data-id]').length, cardH: t ? Math.round(t.getBoundingClientRect().height) : 0, bandTop: Math.round(b.getBoundingClientRect().top), band: b.textContent.replace(/\s+/g, ' ').slice(0, 60), hidden: t ? (t.closest('.tabsbar').getAttribute('aria-hidden') || '') : '', act: t ? (t.getAttribute('data-act') || '') : '' }; });
    const [c1, pg] = await slow(seed, [A, H]); await sleep(350); const early = await look(pg); await sleep(1300); const late = await look(pg);
    check('while the page loads: the band says so and an empty card holds the place of the session card (hidden from screen readers, not tappable)', /Loading/.test(early.band) && early.skel && early.tabs === 1 && early.real === 0 && early.hidden === 'true' && early.act === '' && early.cardH > 60, early);
    check('when the data is there: the real card takes its place and the band stays where it was', !late.skel && late.real === 1 && !/Loading/.test(late.band) && Math.abs(late.bandTop - early.bandTop) <= 2 && Math.abs(late.cardH - early.cardH) <= 2 && pg.__errs.length === 0, [early, late, pg.__errs]);
    await c1.close();
    const none = () => { if (window.top !== window) return; const f = window.__fake; if (f.store.size) return; f.seed('config/app', { title: 'T', organizer: 'G' }); };
    const [c2, pg2] = await slow(none, []); await sleep(350); const e2 = await look(pg2); await sleep(1300); const l2 = await look(pg2);
    check('nothing scheduled: the placeholder goes away once that is known', e2.skel && !l2.skel && l2.tabs === 0 && /No session scheduled yet/.test(l2.band) && pg2.__errs.length === 0, [e2, l2, pg2.__errs]);
    await c2.close();
  }
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all multi-session checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
