const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb12.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10'; const names = ['Ana', 'Ben', 'Cem', 'Dana', 'Eli', 'Fay', 'Gus', 'Hal'];
    f.seed('admins/organizer@example.com', {}); f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 10 * 3600e3) });
    names.forEach((n, i) => { f.seed('players/o' + i, { name: n, level: 3, email: n.toLowerCase() + '@example.com' }); f.seed('names/' + n.toLowerCase(), { uid: 'o' + i, name: n }); f.seed('signups/' + D + '_o' + i, { sessionId: D, name: n, uid: 'o' + i, createdAt: new f.Timestamp(1000 + i * 1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const toastText = () => page.evaluate(() => { const t = document.querySelector('#vb-toast'); return t ? t.textContent : ''; });
  const app = () => page.textContent('#app'); const title = () => page.title();
  const setSignup = (id, patch) => page.evaluate(([id, patch]) => { const f = window.__fake; const v = f.store.get('signups/' + id); Object.keys(patch).forEach(k => { v[k] = patch[k] === '@now' ? new f.Timestamp(Date.now()) : patch[k]; }); f.notify(); }, [id, patch]);

  check('title while logged out: Open / Bench open', /^(Open|Bench open) · /.test(await title()), await title());
  // ---- join → confirmation, bench position, title
  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(300);
  check('join: toast confirms the bench position', (await toastText()).includes("You're on the bench · B1"), await toastText());
  check('title shows the own position (B1)', (await title()).startsWith('B1 · '), await title());
  const myKey = await page.evaluate(() => window.__vb.S.vm.myKey);
  check('own row is highlighted and marked new', await page.$eval('.row.moved.new', el => el.textContent.includes('Koray')).catch(() => false));
  check('recent line: "Koray joined · just now"', (await app()).includes('Recent:') && /Koray joined · just now/.test(await app()), (await app()).slice(-400));
  check('status line shows the last change', /Live · [\dv.]+ \(v\d+\) · last change/.test(await page.textContent('#statusText')), await page.textContent('#statusText'));
  // ---- someone leaves: you move up
  await setSignup('2030-01-10_o2', { status: 'left', leftAt: '@now' }); await sleep(250);
  check('moved up: toast + vibration path + title #8', (await toastText()).includes("You moved up: you're in · #8") && (await title()).startsWith('#8 · '), [await toastText(), await title()]);
  check('recent line shows the leave', /Cem left · just now/.test(await app()));
  check('rows that moved are highlighted', (await page.$$('.row.moved')).length >= 5, (await page.$$('.row.moved')).length);
  // ---- organizer marks you paid
  await setSignup(myKey, { paid: true }); await sleep(250);
  check('paid by the organizer: toast', (await toastText()).includes("You're marked as paid"), await toastText());
  // ---- leave request flow with organizer decisions (simulated server-side)
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  check('request sent: toast', (await toastText()).includes('Request sent. An organizer will confirm it.'), await toastText());
  await setSignup(myKey, { status: 'active', leaveDeclinedAt: '@now' }); await sleep(250);
  check('declined by the organizer: toast', (await toastText()).includes('An organizer kept you on the list.'), await toastText());
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  await setSignup(myKey, { status: 'left', leftAt: '@now' }); await sleep(250);
  check('let go by the organizer: toast + title back to Open', (await toastText()).includes('An organizer let you leave') && (await title()).startsWith('Open · '), [await toastText(), await title()]);
  // ---- rejoin after being let go: confirmation of the new spot
  await page.click('button[data-act="join"]'); await sleep(300);
  check('after rejoining: confirmation of the new spot', (await toastText()).includes("You're in · #8"), await toastText());
  // ---- errors stay until dismissed
  await page.evaluate(() => window.__fake.failNext('permission-denied'));
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  check('error: red toast + inline note with Dismiss', (await page.evaluate(() => document.querySelector('#vb-toast').classList.contains('err'))) && !!(await page.$('[data-act="err-dismiss"]')) && (await app()).includes('Firebase refused this change'), await app().then(t => t.slice(0, 300)));
  await page.click('[data-act="err-dismiss"]'); await sleep(80);
  check('error note dismissed', !(await page.$('[data-act="err-dismiss"]')));
  // ---- offline banner
  await ctx.setOffline(true); await sleep(200);
  check('offline: banner with Refresh, status says offline', (await app()).includes("You're offline") && !!(await page.$('[data-act="reload"]')) && /Offline/.test(await page.textContent('#statusText')), await page.textContent('#statusText'));
  await ctx.setOffline(false); await sleep(200);
  check('back online: banner gone + toast', !(await page.$('[data-act="reload"]')) && (await toastText()).includes('Back online'), await toastText());
  // ---- list full / free again for someone not on the list (Koray asks to leave, the organizer lets him go)
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  await setSignup(myKey, { status: 'left', leftAt: '@now' }); await sleep(250);
  await page.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.capacity = 7; s.benchCap = 0; f.notify(); }); await sleep(250);
  check('list full: toast for a logged-in person who is not on it', (await toastText()).includes('The list is full now'), await toastText());
  check('title: Full', (await title()).startsWith('Full · '), await title());
  await page.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.capacity = 8; s.benchCap = 4; f.notify(); }); await sleep(250);
  check('free again: toast', (await toastText()).includes('A place is free again'), await toastText());
  // ---- sign-ups open moment
  await page.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.opensAtTs = new f.Timestamp(Date.now() + 1500); f.notify(); }); await sleep(250);
  check('title before opening: Opens HH:MM', /^Opens \d\d:\d\d · /.test(await title()), await title());
  await sleep(3600);
  check('opening: toast + pulsing join button', (await toastText()).includes('Sign-ups are open!') && !!(await page.$('button[data-act="join"].pulse')), await toastText());
  await sleep(2800);
  check('pulse stops by itself', !(await page.$('button[data-act="join"].pulse')));
  // ---- organizer side
  await page.click('.status [data-act="logout"]'); await sleep(100);
  await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page); await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page);
  check('organizer: Update button disabled until something changes, no "Unsaved changes" pill', !!(await page.$('[data-act="ev-update"][disabled]')) && !(await app()).includes('Unsaved changes'));
  await page.fill('#evPlace', 'Beach'); await sleep(120);
  check('organizer: typing enables Update and shows the pill', !(await page.$('[data-act="ev-update"][disabled]')) && (await app()).includes('Unsaved changes'));
  await page.fill('#evCap', '13'); await sleep(120);
  check('organizer: odd roster count warns and blocks saving', (await app()).includes("can't be split into courts") && !!(await page.$('[data-act="ev-update"][disabled]')) && !!(await page.$('[data-act="ev-new-open"]:not([disabled])')), (await app()).slice(0, 100));
  await page.fill('#evCap', '8'); await page.evaluate(() => window.__fake.setLatency(500)); await page.click('[data-act="ev-update"]'); await sleep(80);
  const busy = await page.$eval('[data-act="ev-update"]', el => ({ d: el.disabled, t: el.textContent }));
  check('busy button: disabled with a waiting label while the write is in flight', busy.d && busy.t === 'Saving…', busy);
  await page.click('[data-act="ev-update"]', { force: true }).catch(() => {}); await sleep(900); await page.evaluate(() => window.__fake.setLatency(30));
  const updates = await page.evaluate(() => Object.keys(window.__fake.dump()).filter(k => k.startsWith('log/')).map(k => window.__fake.dump()[k]).filter(e => e.type === 'session-update').length);
  check('second tap during the write does nothing (one update logged)', updates === 1, updates);
  check('organizer: saved → pill gone, Update disabled again, toast', !(await app()).includes('Unsaved changes') && !!(await page.$('[data-act="ev-update"][disabled]')) && (await toastText()).includes('Session updated'), [await toastText(), await page.$eval('[data-act="ev-update"]', el => el.textContent)]);
  await setSignup('2030-01-10_o0', { status: 'leaving', leaveRequestedAt: '@now' }); await sleep(250);
  check('organizer: toast when someone asks to leave', (await toastText()).includes('Ana asks to leave'), await toastText());
  await page.click('input[data-act="paid-toggle"][data-key="2030-01-10_o1"]'); await sleep(250);
  check('organizer: paid toggle confirms by name', (await toastText()).includes('Ben: paid'), await toastText());
  await page.click('[data-act="leave-decline"][data-key="2030-01-10_o0"]'); await sleep(250);
  check('organizer: Keep confirms', (await toastText()).includes('Ana stays on the list.'), await toastText());
  await page.fill('#addName', 'Dana2'); await page.click('[data-act="add-player"]'); await sleep(250);
  check('organizer: add confirms', (await toastText()).includes('Dana2 added to the list.'), await toastText());
  await page.click('[data-act="remove-ask"][data-key="2030-01-10_o3"]'); await page.click('[data-act="remove-yes"][data-key="2030-01-10_o3"]'); await sleep(250);
  check('organizer: remove confirms by name', /^Dana removed from the list/.test(await toastText()), await toastText());
  check('no page errors', errs.length === 0, errs);

  // ---- demo: the same feedback without a server
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p2.goto('file://' + SRC); await sleep(200);
  await p2.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await p2.fill('#auName', 'Mia B'); await p2.fill('#auEmail', 'mb@example.com'); await p2.fill('#auPass', 'secret12'); await p2.click('[data-act="auth-register"]'); await sleep(100); await SV(p2);
  await p2.click('button[data-act="join"]'); await sleep(200);
  const t2 = await p2.evaluate(() => document.querySelector('#vb-toast').textContent);
  check('demo: join confirmation + title', t2.includes("You're on the bench · B2") && (await p2.title()).startsWith('B2 · '), [t2, await p2.title()]);
  check('no page errors (demo)', e2.length === 0, e2);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
