const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb5.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10';
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', createdAt: new f.Timestamp(1) });
    f.seed('players/other1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'other1', name: 'Ana' });
    // an account from before names were unique: profile but no claim
    f.seed('players/old1', { name: 'Old Timer', level: 3, email: 'old@example.com' });
    // organizer added a "Koray" by hand
    f.seed('signups/' + D + '_manual', { sessionId: D, name: 'Koray', uid: 'org', createdAt: new f.Timestamp(5), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'organizer' });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const reg = async (name, email) => { await page.fill('#auName', name); await page.fill('#auEmail', email); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page); };

  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await reg('ana', 'ana2@example.com');
  check('register: name taken (case-insensitive) is refused with a hint', (await page.textContent('.authcard')).includes('already taken'));
  check('register: no account created when the name is taken', !Object.keys(await dump()).some(k => k.startsWith('players/p')));
  await reg('Koray', 'koray@example.com');
  let d = await dump(); const uid = Object.keys(d).find(k => k.startsWith('players/p')).split('/')[1];
  check('register: profile + name claim written together', d['names/koray'] && d['names/koray'].uid === uid && d['players/' + uid].name === 'Koray', d['names/koray']);
  // join blocked: organizer already added a "Koray"
  await page.click('button[data-act="join"]'); await sleep(150);
  check('join: same name already on the list is blocked', (await page.textContent('.card')).includes('already a Koray on the list'), await page.textContent('.card'));
  check('join: nothing written', !d['signups/2030-01-10_' + uid] && !(await dump())['signups/2030-01-10_' + uid]);
  // organizer removes the manual entry, then join works; a double tap stays one entry
  await page.evaluate(() => { const f = window.__fake; const v = f.store.get('signups/2030-01-10_manual'); v.status = 'removed'; f.notify(); }); await sleep(80);
  await page.click('button[data-act="join"]'); await page.evaluate(() => window.__vb.actions.join()); await sleep(250);
  d = await dump(); const mine = Object.keys(d).filter(k => k.startsWith('signups/') && d[k].uid === uid && d[k].status === 'active');
  check('join: one entry per account even with a double tap', mine.length === 1 && mine[0] === 'signups/2030-01-10_' + uid, mine);
  // second account (Google) tries to take the same name
  await page.click('.status [data-act="logout"]'); await sleep(100);
  await page.evaluate(() => window.__fake.setGoogleEmail('second.account@example.com', 'Koray'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(200); await SV(page); await page.click('[data-act="profile-save"]'); await sleep(200); await SV(page);
  check('google profile: taken name refused', (await page.textContent('.authcard')).includes('already taken'));
  await page.fill('#pfName', 'Koray K'); await page.click('[data-act="profile-save"]'); await sleep(250); await SV(page);
  d = await dump(); check('google profile: other name accepted and claimed', d['names/koray k'] && (await page.textContent('.card')).includes('Join as Koray K'), Object.keys(d).filter(k => k.startsWith('names/')));
  await page.click('.status [data-act="logout"]'); await sleep(100);
  // old account without a claim gets one on login
  await page.evaluate(() => { const f = window.__fake; f.setGoogleEmail('old@example.com', 'Old Timer'); });
  await page.evaluate(() => { const a = window.__fake; }); // (fake creates new uid for google; emulate old account by seeding a player for that uid after login)
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(200); await SV(page);
  const guid = await page.evaluate(() => firebase.auth().currentUser.uid);
  await page.evaluate(u => { const f = window.__fake; f.seed('players/' + u, { name: 'Old Timer', level: 3, email: 'old@example.com' }); }, guid); await sleep(300);
  d = await dump(); check('existing profile claims its name on load', d['names/old timer'] && d['names/old timer'].uid === guid, d['names/old timer']);
  check('no page errors', errs.length === 0, errs);
  // demo mode
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p2.goto('file://' + SRC); await sleep(200);
  await p2.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await p2.fill('#auName', 'mia'); await p2.fill('#auEmail', 'm@example.com'); await p2.fill('#auPass', 'secret12'); await p2.click('[data-act="auth-register"]'); await sleep(80); await SV(p2);
  check('demo: example names are taken too', (await p2.textContent('.authcard')).includes('already taken'));
  await p2.fill('#auName', 'Mia B'); await p2.click('[data-act="auth-register"]'); await sleep(80); await SV(p2);
  check('demo: unique name registers', !(await p2.$('.authcard')) && (await p2.textContent('.status')).includes('Mia B'));
  check('no page errors (demo)', e2.length === 0, e2);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
