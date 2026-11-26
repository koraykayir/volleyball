const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb4.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10'; const T = Date.UTC(2030, 0, 3, 18, 0, 0, 0);
    f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', createdAt: new f.Timestamp(T) });
    // surge: 5 people in the same millisecond, server stamps differ only in microseconds; IDs deliberately in the opposite order
    [['zed', 900], ['yan', 700], ['xia', 500], ['wim', 300], ['vic', 100]].forEach(([n, us], i) => f.seed('signups/' + D + '_' + n, { sessionId: D, name: n.toUpperCase(), uid: n, createdAt: new f.Timestamp(T + 5000, 5 * 1e6 + us * 1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }));
    f.seed('signups/' + D + '_aaa', { sessionId: D, name: 'AAA', uid: 'aaa', createdAt: new f.Timestamp(T + 6000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' });
    f.seed('players/me', { name: 'Koray', level: 3, email: 'k@example.com' });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const order = await page.$$eval('.list .row .n', els => els.map(e => e.textContent.trim()));
  check('same-millisecond surge ordered by microseconds, not by ID', JSON.stringify(order.slice(0, 6)) === JSON.stringify(['VIC', 'WIM', 'XIA', 'YAN', 'ZED', 'AAA']), order);
  const t = await page.$eval('.list .row .t', e => e.textContent);
  check('registration time shown to the second + ms', /joined (\d+ \w+ )?\d\d:\d\d:\d\d\.\d{3}/.test(t), t);
  check('everyone sees same order on a second device', JSON.stringify(await (async () => { const p2 = await ctx.newPage(); await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p2.goto('file://' + cfgPath); await sleep(300); const o = await p2.$$eval('.list .row .n', els => els.map(e => e.textContent.trim())); await p2.close(); return o; })()) === JSON.stringify(order));
  // own join while pending: sorted last as "saving…", then placed by server time
  await page.evaluate(() => { window.__fake.setLatency(400); window.__fake.setGoogleEmail('k@example.com', 'Koray'); });
  await page.evaluate(() => { const f = window.__fake; }); // sign in as an existing player with uid 'me'
  await page.evaluate(() => { const a = firebase.auth(); a.currentUser = null; });
  // log in via Google (fake creates a new uid, so give it a profile right after)
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(150); await SV(page);
  await page.fill('#pfName', 'Koray'); await page.click('[data-act="profile-save"]'); await sleep(700); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(120);
  const mid = await page.$$eval('.list .row', els => els.map(e => e.querySelector('.n').textContent.trim() + '|' + (e.querySelector('.t') ? e.querySelector('.t').textContent : '')));
  check('while pending: own entry last and marked saving…', mid[mid.length - 1].startsWith('Koray|saving'), mid);
  await sleep(600);
  const fin = await page.$$eval('.list .row .n', els => els.map(e => e.textContent.trim()));
  check('after server confirms: placed by server time (earlier than the seeded 2030 stamps)', fin[0] === 'Koray' && (await page.textContent('.card')).includes('Registered at'), fin);
  check('card shows server time', /Registered at \d\d:\d\d:\d\d\.\d{3}/.test(await page.textContent('.card')), await page.textContent('.card'));
  check('no page errors', errs.length === 0, errs);
  await page.screenshot({ path: path.join(__dirname, 'fb4.png'), fullPage: true });
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
