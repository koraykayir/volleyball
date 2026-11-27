// End-to-end: one full week of the group, start to finish, on the Firebase stand-in (one page, switching accounts).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb15.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return; window.__fake.seed('admins/organizer@example.com', {}); window.__fake.seed('config/app', { title: 'Volley Berlin | Beachvolleyball', organizer: 'Gürkan', pageUrl: 'https://koraykayir.github.io/volleyball/' }); });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const app = () => page.textContent('#app'); const card = () => page.textContent('.card');
  const toastText = () => page.evaluate(() => { const t = document.querySelector('#vb-toast'); return t ? t.textContent : ''; });
  const order = () => page.$$eval('.row', rows => rows.map(r => r.querySelector('.pos').textContent + ':' + r.querySelector('.n').textContent.trim()));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const logout = async () => { if (await page.$('.status [data-act="logout"]')) { await page.click('.status [data-act="logout"]'); await sleep(120); } };
  const openAuth = async () => { if (!(await page.$('.authcard'))) { await page.click('[data-act="auth-open"]'); await sleep(60); } };
  const register = async (name, email) => { await logout(); await openAuth(); if (!(await page.$('#auName'))) { await page.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(50); } await page.fill('#auName', name); await page.fill('#auEmail', email); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(300); await SV(page); };
  const login = async email => { await logout(); await openAuth(); if (await page.$('#auName')) { await page.click('[data-act="auth-mode"][data-mode="login"]'); await sleep(50); } await page.fill('#auEmail', email); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-login"]'); await sleep(300); await SV(page); };
  const asOrg = async () => { await logout(); await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan')); await openAuth(); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page); if (await page.$('[data-act="profile-save"]')) { await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page); } };
  const setSession = patch => page.evaluate(([patch]) => { const f = window.__fake; const id = f.store.get('config/app').currentSessionId; const s = f.store.get('sessions/' + id); Object.keys(patch).forEach(k => { s[k] = typeof patch[k] === 'number' && /Ts$/.test(k) ? new f.Timestamp(patch[k]) : patch[k]; }); f.notify(); }, [patch]);

  // ---------- 1. the organizer starts the session
  check('fresh group: no session yet', (await app()).includes('No session scheduled yet'));
  await asOrg();
  check('organizer recognised, Guide + Activity log in the panel', (await page.textContent('.status')).includes('organizer') && !!(await page.$('.orghead a[href$="guide/"]')) && !!(await page.$('[data-act="log-open"]')));
  const D = (() => { const d = new Date(); d.setDate(d.getDate() + 5); return d.toISOString().slice(0, 10); })(); // 5 days out, so "3 days before, 20:00" is always in the future
  await page.fill('#evDate', D); await page.fill('#evTime', '19:00'); await page.fill('#evPlace', 'Beach Mitte'); await page.selectOption('#evVenueType', 'outdoor'); await page.fill('#evFormats', '2v2');
  await page.fill('#evCap', '4'); await page.fill('#evBench', '2'); await page.fill('#evPrice', '8 €'); await page.click('.chip[data-act="ev-open-preset"][data-p="d3"]'); await sleep(60);
  await page.click('[data-act="ev-new-ask"]'); await sleep(300);
  let d = await dump(); const sid = d['config/app'].currentSessionId; const sess = d['sessions/' + sid];
  check('session created with all fields and server-side times', sess && sess.capacity === 4 && sess.benchCap === 2 && sess.venueType === 'outdoor' && sess.formats === '2v2' && sess.price === '8 €' && sess.startsAtTs && sess.opensAtTs && sess.status === 'open', sess);
  check('log: session-create by Gürkan', (await logs('session-create')).length === 1 && (await logs('session-create'))[0].byName === 'Gürkan');
  const ann = await page.evaluate(() => window.__vb.announceText(window.__vb.S.vm));
  check('announcement: group format with venue, games, spots, price, link, opening time', ann.startsWith('🏐 Volley Berlin | Beachvolleyball\n\n📅 ') && ann.includes('📍 Beach Mitte · Outdoor') && ann.includes('🏐 Mixed games · 2v2') && ann.includes('👥 4 spots') && ann.includes('💶 8 EUR per person') && ann.includes('👉 Sign up: https://koraykayir.github.io/volleyball/') && ann.includes('⏰ Sign-ups open'), ann);
  // sign-ups open in 6 seconds (the preset set a date days away; the stand-in lets us move it). Not 2 any more:
  // since 2.1 signing up includes the level questions, and on a busy machine that alone can take 2 seconds
  await setSession({ opensAtTs: Date.now() + 6000 });

  // ---------- 2. players arrive before the opening
  await register('Ana', 'ana@example.com');
  check('before opening: countdown, no join button', !!(await page.$('#countdown')) && !(await page.$('button[data-act="join"]')));
  for (let i = 0; i < 40 && !(await page.$('button[data-act="join"]')); i++) await sleep(250);   // until the opening time has come
  await sleep(300);
  check('at zero: join button appears by itself + toast', !!(await page.$('button[data-act="join"]')) && (await toastText()).includes('Sign-ups are open!'), await toastText());
  await page.click('button[data-act="join"]'); await sleep(300);
  check('Ana is #1', (await card()).includes("You're in · #1"));
  await register('Ben', 'ben@example.com'); await page.click('button[data-act="join"]'); await sleep(300);
  check('Ben is #2', (await card()).includes("You're in · #2"));
  await asOrg(); await page.fill('#addName', 'Guest Gil'); await page.fill('#addEmail', 'gil@example.com'); await page.click('[data-act="add-player"]'); await sleep(250);
  check('organizer adds a guest by hand → #3 with email', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Ben', '3:Guest Gil']) && (await app()).includes('gil@example.com'), await order());
  await register('Cem', 'cem@example.com'); await page.click('button[data-act="join"]'); await sleep(300);
  check('Cem is #4 (list full)', (await card()).includes("You're in · #4"));
  await register('Dana', 'dana@example.com');
  check('Dana sees "Full · join the bench"', (await card()).includes('Full · join the bench') && (await card()).includes("You'll be B1 of 2"));
  await page.click('button[data-act="join"]'); await sleep(300);
  check('Dana is B1', (await card()).includes("You're on the bench · B1"));
  await register('Eli', 'eli@example.com'); await page.click('button[data-act="join"]'); await sleep(300);
  check('Eli is B2', (await card()).includes("You're on the bench · B2"));
  await register('Fay', 'fay@example.com');
  check('Fay: list full including the bench, no join button', (await card()).includes('the bench is full too') && !(await page.$('button[data-act="join"]')));
  check('band: 4 / 4, +2 of 2 on the bench; tab title Full', (await page.textContent('.band')).includes('4 / 4') && (await page.textContent('.band')).includes('+2 of 2 on the bench') && (await page.title()).startsWith('Full · '), await page.title());

  // ---------- 3. payments
  await login('ana@example.com'); await page.click('input[data-act="paid-claim"]'); await sleep(250);
  check('Ana ticks I have paid', (await card()).includes('waiting for the organizer'));
  await asOrg();
  check('organizer sees "says paid" + confirm banner', (await app()).includes('says paid') && !!(await page.$('[data-act="claims-confirm"]')));
  await page.click('[data-act="claims-confirm"]'); await sleep(250);
  const keyOf = async name => page.evaluate(n => [...window.__vb.S.vm.people.values()].find(p => p.name === n).key, name);
  for (const n of ['Ben', 'Guest Gil', 'Cem']) { await page.click(`input[data-act="paid-toggle"][data-key="${await keyOf(n)}"]`); await sleep(200); }
  d = await dump();
  check('paid: Ana (confirmed), Ben, Guest, Cem; Dana/Eli not', ['Ana', 'Ben', 'Guest Gil', 'Cem'].every(n => Object.values(d).some(x => x.name === n && x.sessionId === sid && x.paid === true)) && ['Dana', 'Eli'].every(n => Object.values(d).some(x => x.name === n && x.sessionId === sid && x.paid === false)));
  check('payments summary: 4 of 6 paid, collected 32 €', (await app()).includes('Paid: 4 of 6') && (await app()).includes('collected 32 €'), (await app()).match(/Paid:[^.]*/)?.[0]);

  // ---------- 4. leave request: Keep, then Let go → bench moves up, a place frees up for Fay
  await login('ben@example.com'); await page.click('[data-act="leave-ask"]'); await sleep(60);
  check('Ben: leaving needs the organizer (start is days away)', (await card()).includes('An organizer has to confirm this'));
  await page.click('[data-act="leave-yes"]'); await sleep(300);
  await asOrg();
  check('organizer: request notice + toast', (await app()).includes('1 person wants to leave: Ben'));
  await page.click('[data-act="leave-decline"]'); await sleep(250);
  await login('ben@example.com');
  check('Ben: kept on the list', (await card()).includes('An organizer kept you on the list'));
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  await asOrg(); await page.click('[data-act="leave-approve"]'); await sleep(300);
  check('after Let go: Dana moves up to #4, Eli is B1', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Guest Gil', '3:Cem', '4:Dana', 'B1:Eli']), await order());
  check('toast names who moved up', (await toastText()).includes('Ben left the list · Dana moves up from the bench'), await toastText());
  await login('fay@example.com');
  check('Fay can join now (bench has room)', !!(await page.$('button[data-act="join"]')));
  await page.click('button[data-act="join"]'); await sleep(300);
  check('Fay is B2', (await card()).includes("You're on the bench · B2"));

  // ---------- 5. rename
  await login('cem@example.com'); await page.click('.status button[data-act="account-open"]'); await sleep(200);
  await page.fill('#acName', 'Cem K'); await page.click('[data-act="account-rename"]'); await sleep(300); await page.click('[data-act="account-close"]'); await sleep(100);
  check('rename shows on the list at once', (await order()).includes('3:Cem K'), await order());

  // ---------- 6. roster: pay Dana, courts step (4 → 2v2), generate, save; everyone sees it
  await asOrg(); await page.click(`input[data-act="paid-toggle"][data-key="${await keyOf('Dana')}"]`); await sleep(200);
  await page.click('[data-act="roster-open"]'); await sleep(150);
  check('courts step suggests one 2v2 for 4 players', (await page.inputValue('#rc2v2')) === '1' && (await app()).includes('room for exactly 4 players'));
  await page.click('[data-act="roster-generate"]'); await sleep(250);
  const teams = await page.$$eval('.org .courts .team', ts => ts.map(t => [...t.querySelectorAll('.chip:not(.add)')].map(x => x.textContent.trim())));
  check('one court, two teams of two, all four paid players placed', teams.length === 2 && teams[0].length === 2 && teams[1].length === 2 && teams.flat().sort().join() === ['Ana', 'Guest Gil', 'Cem K', 'Dana'].sort().join(), teams);
  await page.click('[data-act="roster-preview"]'); await page.click('[data-act="roster-save"]'); await sleep(300);
  d = await dump();
  check('roster saved with courts + log entry', d['sessions/' + sid].roster && JSON.stringify(d['sessions/' + sid].roster.c) === JSON.stringify(['2v2']) && (await logs('roster')).length === 1, d['sessions/' + sid].roster);
  await page.click('[data-act="roster-close"]'); await sleep(100);
  await login('eli@example.com');
  check('a player sees the final roster with the court label', (await app()).includes('Final roster 1 court · 2v2') && (await app()).includes('Team A'));

  // ---------- 7. inside the last 3 hours: Eli (bench) leaves right away
  await setSession({ startsAtTs: Date.now() + 3600e3 }); await sleep(200);
  await page.click('[data-act="leave-ask"]'); await sleep(60);
  check('within 3 h: leaving is immediate', (await card()).includes('right away'));
  await page.click('[data-act="leave-yes"]'); await sleep(300);
  check('Eli left; Fay is B1; log has a plain leave', (await order()).includes('B1:Fay') && !(await order()).some(x => x.includes('Eli')) && (await logs('leave')).length === 1, await order());

  // ---------- 8. after the game: mark as played with a no-show
  await asOrg(); await page.click('[data-act="done-ask"]'); await sleep(80);
  await page.click(`input[data-act="noshow-sel"][data-key="${await keyOf('Cem K')}"]`); await page.click('[data-act="done-yes"]'); await sleep(400);
  d = await dump();
  check('session played, summary keeps the no-show, log says who', d['sessions/' + sid].status === 'played' && d['sessions/' + sid].summary.attendees.find(a => a.name === 'Cem K').noshow === true && (await logs('played'))[0].detail === 'no-show: Cem K', d['sessions/' + sid].summary);
  check('players: after the game the session is under Previous sessions; nothing is open to join', await (async () => { await login('fay@example.com'); return /No session scheduled yet/.test(await page.textContent('.band')) && !(await page.$('[data-act="join"]')) && (await page.evaluate(id => window.__vb.S.vm.history.some(h => h.id === id && h.played), sid)); })());

  // ---------- 9. next week in one tap
  await asOrg(); await page.click('[data-act="ev-copy-last"]'); await sleep(150); await page.click('[data-act="ev-new-ask"]'); await sleep(500); // "Same as last time, +7 days", then "Start the session"
  d = await dump(); const sid2 = d['config/app'].currentSessionId; const s2 = d['sessions/' + sid2];
  check('next week: new session, +7 days, same settings, empty list', sid2 !== sid && s2.capacity === 4 && s2.benchCap === 2 && s2.place === 'Beach Mitte' && s2.venueType === 'outdoor' && s2.date > sess.date && (await page.$$('.row')).length === 0, s2);
  check('previous session in history with its summary, attendance + late leaves for the organizer', (await (async () => { await page.click('[data-act="hist-toggle"]'); await sleep(100); if (await page.$('.hist.stats summary')) { await page.click('.hist.stats summary'); await sleep(400); } return await app(); })()).includes('Attendance so far') && Object.fromEntries(await page.evaluate(() => [...window.__vb.lateLeaves(window.__vb.S.vm)])).eli === 1, Object.fromEntries(await page.evaluate(() => [...window.__vb.lateLeaves(window.__vb.S.vm)])));
  const stats = await page.evaluate(() => window.__vb.attendanceStats(window.__vb.S.vm).map(r => r.name + ':' + r.played + '/' + r.bench + '/' + r.noshow));
  check('attendance: Ana, Guest, Dana played; Cem K no-show; Fay bench', stats.includes('Ana:1/0/0') && stats.includes('Guest Gil:1/0/0') && stats.includes('Dana:1/0/0') && stats.includes('Cem K:0/0/1') && stats.includes('Fay:0/1/0'), stats);

  // ---------- 10. activity log: everything is there
  await page.click('[data-act="log-open"]'); await sleep(300);
  const types = (await logs()).reduce((m, e) => { m[e.type] = (m[e.type] || 0) + 1; return m; }, {});
  const expected = ['session-create', 'register', 'join', 'org-add', 'paid-claim', 'paid', 'leave-request', 'leave-declined', 'leave-approved', 'rename', 'roster', 'leave', 'noshow', 'played'];
  check('log covers every kind of event of the week', expected.every(t => types[t] > 0), types);
  check('log: 7 registrations (6 players + organizer), 6 joins, 2 leave requests, 2 sessions', types.register === 7 && types.join === 6 && types['leave-request'] === 2 && types['session-create'] === 2, types);
  const rows = await page.$$eval('.lrow', els => els.length);
  check('activity page lists them (newest first)', rows === (await logs()).length && /started the session|reopened|marked the session as played/.test(await page.$eval('.lrow', e => e.textContent)), rows);
  const csv = await page.evaluate(() => window.__vb.logCSV(window.__vb.logRows()));
  check('CSV: header + one line per entry', csv.trim().split('\n').length === rows + 1);
  await page.click('[data-act="log-close"]'); await sleep(100);

  // ---------- 11. records and account deletion
  await login('eli@example.com'); await page.click('.status button[data-act="account-open"]'); await sleep(300);
  const rec = await page.evaluate(() => window.__vb.myRecord());
  check('Eli record: 1 left, 1 late', rec.left === 1 && rec.late === 1, rec);
  await page.click('[data-act="account-delete-ask"]'); await sleep(60); await page.fill('#acDelPw', 'secret12'); await page.click('[data-act="account-delete-yes"]'); await sleep(400);
  d = await dump();
  check('Eli deleted: no profile, name free, history keeps the name', !Object.keys(d).some(k => k.startsWith('players/') && d[k].name === 'Eli') && !d['names/eli'] && Object.values(d).some(x => x.sessionId === sid && x.name === 'Eli'), Object.keys(d).filter(k => /names/.test(k)));
  await register('Eli', 'eli2@example.com');
  check('the freed name can be registered again', (await page.textContent('.status')).includes('Eli'));

  // ---------- 12. what a visitor sees
  await logout();
  const vis = await app(); 
  check('visitor: no emails, no paid info, how it works, open session', !/@example\.com/.test(vis) && !(await page.$('input[data-act="paid-toggle"]')) && !(await page.$('.list .pill.ok')) && !/says paid|Paid: \d/.test(vis) && vis.includes('How it works') && /^(Open|Opens .*|Bench open) · /.test(await page.title()), await page.title());
  check('no page errors in the whole week', errs.length === 0, errs);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  try { console.log('RULESTATS ' + JSON.stringify(await page.evaluate(() => window.__fake.ruleStats))); } catch (e) { console.log('RULESTATS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
