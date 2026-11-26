const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb6.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  // Device clock runs 2 minutes AHEAD of the server. The fake server stamps with the real clock; the page's Date.now() is shifted.
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const realNow = Date.now.bind(Date); const SKEW = 120000; window.__realNow = realNow;
    Date.now = () => realNow() + SKEW;
    const OrigDate = Date; const D = function (...a) { return a.length ? new OrigDate(...a) : new OrigDate(realNow() + SKEW); };
    D.prototype = OrigDate.prototype; D.now = Date.now; D.UTC = OrigDate.UTC; D.parse = OrigDate.parse; window.Date = D;
    // the fake server must use the REAL clock
    window.__serverNow = realNow;
  });
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10'; const opens = window.__realNow() + 8000; // opens 8 s from now (real time)
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', opensAt: 'x', opensAtTs: new f.Timestamp(opens), createdAt: new f.Timestamp(1) });
    f.seed('players/other1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'other1', name: 'Ana' });
    window.__openAt = opens;
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  // logged out: no server clock yet, so the skewed device clock thinks it is already open; joining needs login anyway
  check('logged out with a fast clock: only "Log in to join" is offered', !(await page.$('button[data-act="join"]')) && (await page.textContent('.card')).includes('Log in to join'));
  // log in → clock sync against the (real-time) server → countdown corrected
  await page.evaluate(() => window.__fake.setGoogleEmail('ana@example.com', 'Ana'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page);
  // the fake's google login creates a fresh uid; give it Ana's profile
  const uid = await page.evaluate(() => firebase.auth().currentUser.uid);
  await page.evaluate(u => { const f = window.__fake; f.seed('players/' + u, { name: 'Ana', level: 4, lvl: 6, email: 'ana@example.com' }); }, uid);   // with a level, so the questionnaire is not in the way await sleep(300);
  const off = await page.evaluate(() => window.__vb.S.data.clockOffset);
  check('clock offset measured against the server (about -120 s)', off < -119000 && off > -121000, off);
  check('clock doc written for this user only', !!(await page.evaluate(u => window.__fake.dump()['clock/' + u], uid)));
  const cd0 = await page.textContent('#countdown').catch(() => null);
  check('after login the countdown appears (server time), despite the fast device clock', cd0 && /^\d\d:\d\d:\d\d$/.test(cd0), cd0);
  const left = await page.evaluate(() => +document.querySelector('#countdown').dataset.open - window.__vb.S.data.clockOffset - Date.now());
  check('countdown counts to the server opening time, not the device time', left > 0 && left < 9000, left);
  check('join button not shown before opening even though device clock is past it', !(await page.$('button[data-act="join"]')) && (await page.textContent('.card')).includes('Join button appears when it opens'));
  // wait for the countdown to reach zero (real time)
  await sleep(9000);
  check('join button appears by itself when the countdown ends', !!(await page.$('button[data-act="join"]')), await page.textContent('.card'));
  await page.click('button[data-act="join"]'); await sleep(300);
  check('join succeeds right after opening', (await page.textContent('.card')).includes("You're in · #1"), await page.textContent('.card'));
  check('no page errors', errs.length === 0, errs);
  await page.screenshot({ path: path.join(__dirname, 'fb6.png'), fullPage: true });

  // retry path: server says "not yet" for the first two attempts (clock a few hundred ms ahead), then accepts
  const p2 = await ctx.newPage(); await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p2.addInitScript(() => { if (window.top !== window) return; window.__fake.setGoogleEmail('ben@example.com', 'Ben'); });
  await p2.goto('file://' + cfgPath); await sleep(300);
  await p2.click('.card button[data-act="auth-open"]'); await p2.click('[data-act="auth-google"]'); await sleep(200); await SV(p2); await p2.click('[data-act="profile-save"]'); await sleep(300); await SV(p2);
  await p2.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.opensAtTs = new f.Timestamp(window.__realNow() + 1200); f.notify(); window.__fake.failNext('permission-denied'); });
  await sleep(100);
  check('p2: countdown again (1 s)', !!(await p2.$('#countdown')));
  await sleep(1500);
  await p2.click('button[data-act="join"]'); await sleep(1500);
  check('join retries after an early "not open yet" refusal and lands', (await p2.textContent('.card')).includes("You're in · #1"), await p2.textContent('.card'));
  // demo page (no skew): countdown for a logged-out visitor, then the switch to the join state
  const c3 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p3 = await c3.newPage(); const e3 = []; p3.on('pageerror', e => e3.push(e.message));
  await p3.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p3.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p3.goto('file://' + SRC); await sleep(200);
  await p3.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const id = db.config.currentSessionId; const o = new Date(Date.now() + 3000); const pad = n => String(n).padStart(2, '0'); db.sessions[id].opensAt = o.getFullYear() + '-' + pad(o.getMonth() + 1) + '-' + pad(o.getDate()) + 'T' + pad(o.getHours()) + ':' + pad(o.getMinutes()) + ':' + pad(o.getSeconds()); localStorage.setItem('vb.localdb', JSON.stringify(db)); });
  await p3.reload(); await sleep(250);
  check('demo: countdown + "log in now" for a logged-out visitor', !!(await p3.$('#countdown')) && (await p3.textContent('.card')).includes("Log in now, so you're ready"));
  const a = await p3.textContent('#countdown'); await sleep(1100); const b = await p3.textContent('#countdown');
  check('demo: countdown ticks every second', a !== b, [a, b]);
  await sleep(2500);
  check('demo: switches to the join state when it reaches zero', !(await p3.$('#countdown')) && (await p3.textContent('.card')).includes('Log in to join'));
  check('no page errors (demo)', e3.length === 0, e3);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
