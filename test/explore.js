const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync('/home/claude/fbwork/v12/index.html', 'utf8'); const cfgPath = path.join(__dirname, 'fbx.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE);
  await ctx.addInitScript(() => { if (window.top !== window) return; const f = window.__fake; const D = '2030-01-10'; f.seed('admins/organizer@example.com', {}); f.seed('config/app', { currentSessionId: D }); f.seed('sessions/' + D, { date: D, time: '19:00', capacity: 4, benchCap: 1, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 10 * 3600e3) }); });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const card = () => page.textContent('.card');
  // organizer joins and leaves immediately (no request), even days before
  await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page); await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(250); await page.click('[data-act="leave-ask"]'); await sleep(60);
  check('organizer: leaving own entry is immediate', (await card()).includes('right away'));
  await page.click('[data-act="leave-yes"]'); await sleep(300);
  check('organizer left', !!(await page.$('button[data-act="join"]')));
  // a removed player cannot rejoin
  await page.click('.status [data-act="logout"]'); await sleep(100);
  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'k@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(250);
  const myKey = await page.evaluate(() => window.__vb.S.vm.myKey);
  await page.evaluate(k => { const f = window.__fake; const v = f.store.get('signups/' + k); v.status = 'removed'; f.notify(); }, myKey); await sleep(250);
  check('removed by the organizer: note shown, no join button, toast', (await card()).includes('took you off') && !(await page.$('button[data-act="join"]')) && (await page.evaluate(() => document.querySelector('#vb-toast').textContent)).includes('took you off the list'));
  // desktop layout: content stays centered and narrow, nothing overflows
  const c2 = await browser.newContext({ viewport: { width: 1200, height: 900 } }); const p2 = await c2.newPage(); await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p2.goto('file:///home/claude/fbwork/v12/index.html'); await sleep(250);
  const w = await p2.$eval('.wrap', el => el.getBoundingClientRect().width);
  check('desktop: column width capped (~620px), no horizontal scroll', w <= 630 && !(await p2.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)), w);
  await p2.screenshot({ path: path.join(__dirname, 'explore-desktop.png') });
  // reduced motion: no animations; vibration guarded
  await p2.emulateMedia({ reducedMotion: 'reduce' }); await sleep(50);
  check('reduced motion honoured in CSS', await p2.evaluate(() => { const el = document.createElement('div'); el.className = 'row new'; document.body.appendChild(el); const a = getComputedStyle(el).animationName; el.remove(); return a === 'none'; }));
  // page weight
  const bytes = fs.statSync('/home/claude/volleyball/index.html').size;
  const gz = require('zlib').gzipSync(fs.readFileSync('/home/claude/volleyball/index.html'), { level: 9 }).length; // what a phone downloads (GitHub Pages serves it compressed)
  check('page weight: under 125 KB on the wire (' + Math.round(gz / 1024) + ' KB compressed, ' + Math.round(bytes / 1024) + ' KB as a file; version 2.1 added about 26 KB compressed, 19 of them the Turkish texts; dragging in 2.2 about 5 KB, cash face to face in 2.3 about 3 KB)', gz < 125 * 1024 && bytes < 420 * 1024, [gz, bytes]);
  check('no page errors', errs.length === 0, errs);
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
