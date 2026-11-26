const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  // ---- demo: visitor / player view vs organizer view
  const c1 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p = await c1.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.goto('file://' + SRC); await sleep(200);
  const rows = () => p.$$eval('.list .row', els => els.map(e => e.textContent));
  const rowsHTML = () => p.$$eval('.list .row', els => els.map(e => e.innerHTML).join(''));
  let r = await rows();
  check('visitor: rows show name + join time only (no paid, no email, no checkboxes, no ×)', r.length === 15 && r.every(t => /joined/.test(t) && !/paid|@|no-show/.test(t)) && !/type="checkbox"|data-act="remove-ask"|data-act="paid-toggle"/.test(await rowsHTML()), r.slice(0, 3));
  await p.click('[data-act="hist-toggle"]'); await sleep(80); await p.click('.hist summary'); await sleep(80);
  const hist = await p.textContent('.histlist');
  check('visitor: previous session shows names, no payment info', !/paid/i.test(hist) && hist.includes('Mia'), hist.slice(0, 300));
  // a logged-in player: same, plus "you" on the own row
  await p.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await p.fill('#auName', 'Koray'); await p.fill('#auEmail', 'k@example.com'); await p.fill('#auPass', 'secret12'); await p.click('[data-act="auth-register"]'); await sleep(100); await SV(p);
  await p.click('button[data-act="join"]'); await sleep(150);
  r = await rows();
  check('player: own row marked "you", still no paid/email anywhere', r.some(t => /Koray.*you/.test(t)) && r.every(t => !/paid|@/.test(t)) && !/type="checkbox"/.test(await rowsHTML()), r.filter(t => /Koray/.test(t)));
  check('player: own card shows the own payment state', /Pay 8 €|Not paid yet/.test(await p.textContent('.card')));
  check('player: no organizer panel, no activity log, no remove/paid controls', !(await p.$('.org')) && !(await p.$('[data-act="log-open"]')) && !(await p.$('[data-act="remove-ask"]')) && !(await p.$('[data-act="paid-toggle"]')));
  await p.click('.status [data-act="logout"]'); await sleep(100);
  // organizer sees everything
  await p.click('[data-act="org-open"]'); await p.click('[data-act="org-demo"]'); await sleep(150);
  r = await rows();
  check('organizer: emails, paid checkboxes and remove buttons', r.every(t => /@example.com|@/.test(t) || /Koray/.test(t)) && (await p.$$('.list input[data-act="paid-toggle"]')).length === 16 && (await p.$$('.list [data-act="remove-ask"]')).length === 16, r.slice(0, 2));
  if (!(await p.$('.hist summary'))) { await p.click('[data-act="hist-toggle"]'); await sleep(80); } if (!(await p.$('.hist[open]'))) { await p.click('.hist summary'); await sleep(80); }
  check('organizer: previous session shows paid info', /8 paid/.test(await p.textContent('.histlist')) && /paid/.test(await p.textContent('.histlist')));
  check('no page errors (demo)', errs.length === 0, errs);

  // ---- firebase: a player cannot read other players' records (so no emails) and gets no organizer data
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb11.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); await c2.addInitScript(FAKE); await c2.addInitScript(RULES);
  await c2.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10';
    f.seed('admins/organizer@example.com', {}); f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 2 * 3600e3) });
    f.seed('players/o1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'o1', name: 'Ana' });
    f.seed('signups/' + D + '_o1', { sessionId: D, name: 'Ana', uid: 'o1', createdAt: new f.Timestamp(5), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' });
    f.seed('signups/manual1', { sessionId: D, name: 'Guest Gil', uid: 'orgx', createdAt: new f.Timestamp(6), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'organizer' });
    f.seed('contacts/manual1', { email: 'gil@example.com', sessionId: D });
  });
  const q = await c2.newPage(); const e2 = []; q.on('pageerror', e => e2.push(e.message)); await q.route('**/cdn.jsdelivr.net/**', r => r.abort()); await q.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await q.goto('file://' + cfgPath); await sleep(300);
  await q.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await q.fill('#auName', 'Koray'); await q.fill('#auEmail', 'koray@example.com'); await q.fill('#auPass', 'secret12'); await q.click('[data-act="auth-register"]'); await sleep(250); await SV(q);
  const d = await q.evaluate(() => ({ players: Object.keys(window.__vb.S.data.players || {}), contacts: Object.keys(window.__vb.S.data.contacts || {}), log: window.__vb.S.data.log }));
  check('player: page holds no other players, contacts or log data', d.players.length === 0 && d.contacts.length === 0 && d.log === null, d);
  const rq = await q.$$eval('.list .row', els => els.map(e => e.textContent));
  check('player: list shows Ana and the guest without emails or paid state', rq.length === 2 && rq.every(t => !/@|paid/.test(t)), rq);
  check('no page errors (firebase)', e2.length === 0, e2);
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
