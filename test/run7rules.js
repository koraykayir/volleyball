const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb7.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10';
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', createdAt: new f.Timestamp(1) });
    f.seed('players/other1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'other1', name: 'Ana' });
    f.seed('signups/' + D + '_other1', { sessionId: D, name: 'Ana', uid: 'other1', createdAt: new f.Timestamp(5), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const card = () => page.textContent('.card'); const app = () => page.textContent('#app');
  const acct = () => page.textContent('.authcard');

  // ---- login page: reset by email is offered up front
  await page.click('.card button[data-act="auth-open"]'); await sleep(50);
  check('login page: "Forgot your password? Reset it by email" button', !!(await page.$('[data-act="auth-mode"][data-mode="reset"]')));
  await page.click('[data-act="auth-mode"][data-mode="reset"]'); await sleep(50);
  check('reset page: email field + send button', !!(await page.$('#auEmail')) && !!(await page.$('[data-act="auth-reset"]')));
  await page.fill('#auEmail', 'Someone@Example.com'); await page.click('[data-act="auth-reset"]'); await sleep(150);
  check('reset page: sends the reset email and confirms', (await page.evaluate(() => window.__fake.resetSent)) === 'someone@example.com' && (await acct()).includes('a reset link is on its way'), await acct());

  // ---- register + join
  await page.click('[data-act="auth-mode"][data-mode="login"]'); await sleep(50); await page.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(50);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(250);
  let d = await dump(); const uid = Object.keys(d).find(k => k.startsWith('players/p')).split('/')[1];
  check('joined as Koray (#2 after Ana)', (await card()).includes("You're in · #2"), await card());

  // ---- account page
  await page.click('.status button[data-act="account-open"]'); await sleep(80);
  check('account page opens from the name in the status bar', !!(await page.$('#acName')) && (await page.inputValue('#acName')) === 'Koray');
  check('account page: level is shown read-only, no level picker', (await acct()).includes('Level') && !(await page.$('.lvl[data-n="3"]')));
  check('account page: password section for an email/password account', !!(await page.$('#acPw0')) && !!(await page.$('[data-act="account-password"]')) && !!(await page.$('[data-act="account-forgot"]')));

  // rename: taken (case-insensitive) → refused
  await page.fill('#acName', 'ana'); await page.click('[data-act="account-rename"]'); await sleep(200);
  check('rename: taken name refused', (await acct()).includes('already taken'), await acct());
  d = await dump(); check('rename: nothing changed on refusal', d['players/' + uid].name === 'Koray' && d['names/koray'] && d['names/koray'].uid === uid && d['signups/2030-01-10_' + uid].name === 'Koray');
  // rename: same name → gentle note
  await page.fill('#acName', 'Koray'); await page.click('[data-act="account-rename"]'); await sleep(100);
  check('rename: same name → "already your name"', (await acct()).includes('already your name'), await acct());
  // rename: ok
  await page.fill('#acName', ' Koray  K '); await page.click('[data-act="account-rename"]'); await sleep(300);
  d = await dump();
  check('rename: confirmation shown', (await acct()).includes('Name changed to Koray K.'), await acct());
  check('rename: profile, name claim and own list entry change together', d['players/' + uid].name === 'Koray K' && !d['names/koray'] && d['names/koray k'] && d['names/koray k'].uid === uid && d['signups/2030-01-10_' + uid].name === 'Koray K', { p: d['players/' + uid], n: Object.keys(d).filter(k => k.startsWith('names/')), s: d['signups/2030-01-10_' + uid] });
  check('rename: status bar shows the new name', (await page.textContent('.status')).includes('Koray K'));
  check('rename: old name is free again', !d['names/koray']);

  // password: validation and wrong current password
  await page.fill('#acPw0', 'wrongpass'); await page.fill('#acPw1', 'newpass99'); await page.fill('#acPw2', 'newpass99'); await page.click('[data-act="account-password"]'); await sleep(200);
  check('password: wrong current password → clear message', (await acct()).includes('current password is wrong'), await acct());
  await page.fill('#acPw0', 'secret12'); await page.fill('#acPw1', 'newpass99'); await page.fill('#acPw2', 'other'); await page.click('[data-act="account-password"]'); await sleep(100);
  check('password: mismatch → message', (await acct()).includes('do not match'), await acct());
  await page.fill('#acPw1', 'abc'); await page.fill('#acPw2', 'abc'); await page.click('[data-act="account-password"]'); await sleep(100);
  check('password: too short → message', (await acct()).includes('at least 6'), await acct());
  await page.fill('#acPw1', 'newpass99'); await page.fill('#acPw2', 'newpass99'); await page.click('[data-act="account-password"]'); await sleep(250);
  check('password: changed with the right current password', (await acct()).includes('Password changed.') && (await page.inputValue('#acPw0')) === '', await acct());
  // forgot it → reset email to own address
  await page.click('[data-act="account-forgot"]'); await sleep(150);
  check('account page: "Forgot it?" sends a reset link to the own email', (await page.evaluate(() => window.__fake.resetSent)) === 'koray@example.com' && (await acct()).includes('Reset link sent to koray@example.com'), await acct());
  // back to the list: the list shows the new name
  await page.click('[data-act="account-close"]'); await sleep(80);
  check('back to the list: own entry shows the new name', (await app()).includes('Koray K') && !(await page.$('#acName')));
  // log out, log in with the new password (old one fails)
  await page.click('.status [data-act="logout"]'); await sleep(150);
  await page.click('.card button[data-act="auth-open"]'); await sleep(50);
  await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-login"]'); await sleep(200); await SV(page);
  check('login with the old password fails', !!(await page.$('.authcard')) && !(await page.textContent('.status')).includes('Koray K'));
  await page.fill('#auPass', 'newpass99'); await page.click('[data-act="auth-login"]'); await sleep(250); await SV(page);
  check('login with the new password works, name kept', (await page.textContent('.status')).includes('Koray K'), await page.textContent('.status'));

  // ---- live list: another person joins / leaves / renames while this page is open (no refresh)
  await page.evaluate(() => { const f = window.__fake; f.seed('signups/2030-01-10_other2', { sessionId: '2030-01-10', name: 'Ben', uid: 'other2', createdAt: new f.Timestamp(Date.now()), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); f.notify(); }); await sleep(150);
  check('live: a new sign-up appears without refresh', /Benjoined/.test(await app()), await app());
  await page.evaluate(() => { const f = window.__fake; const v = f.store.get('signups/2030-01-10_other1'); v.name = 'Ana B'; f.notify(); }); await sleep(150);
  check('live: a rename by someone else shows at once', (await app()).includes('Ana B') && !/\bAna\b(?! B)/.test(await app()), await app());
  await page.evaluate(() => { const f = window.__fake; const v = f.store.get('signups/2030-01-10_other2'); v.status = 'left'; f.notify(); }); await sleep(150);
  check('live: someone leaving disappears without refresh', !/Benjoined/.test(await app()), await app());

  // ---- organizer typing while the list changes: keeps focus, caret and text
  await page.click('.status [data-act="logout"]'); await sleep(100);
  await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(200); await SV(page); await page.click('[data-act="profile-save"]'); await sleep(250); await SV(page);
  check('organizer logged in', (await page.textContent('.status')).includes('organizer'), await page.textContent('.status'));
  await page.click('#addName'); await page.type('#addName', 'Char');
  await page.evaluate(() => { const f = window.__fake; f.seed('signups/2030-01-10_other3', { sessionId: '2030-01-10', name: 'Dana', uid: 'other3', createdAt: new f.Timestamp(Date.now()), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); f.notify(); }); await sleep(150);
  await page.type('#addName', 'lie');
  const st = await page.evaluate(() => { const a = document.activeElement; return { id: a && a.id, v: a && a.value, s: a && a.selectionStart }; });
  check('live update while typing: list updated (Dana) and the field keeps focus + text', (await app()).includes('Dana') && st.id === 'addName' && st.v === 'Charlie' && st.s === 7, st);
  // organizer renames someone in the list (edit flow unchanged) — and the organizer's own account page has no password section (Google)
  await page.click('.status button[data-act="account-open"]'); await sleep(80);
  check('account page (Google account): no password fields, explains Google login', !(await page.$('#acPw0')) && /Google/.test(await acct()), await acct());
  await page.click('[data-act="account-close"]'); await sleep(50);
  check('no page errors', errs.length === 0, errs);
  await page.screenshot({ path: path.join(__dirname, 'fb7.png'), fullPage: true });

  // ---- demo mode: two tabs stay in sync through localStorage; password change works locally
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } });
  const pA = await c2.newPage(); const pB = await c2.newPage(); const e2 = []; pA.on('pageerror', e => e2.push(e.message)); pB.on('pageerror', e => e2.push(e.message));
  await pA.route('**/cdn.jsdelivr.net/**', r => r.abort()); await pA.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await pB.route('**/cdn.jsdelivr.net/**', r => r.abort()); await pB.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await pA.goto('file://' + SRC); await sleep(200); await pB.goto('file://' + SRC); await sleep(200);
  await pA.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await pA.fill('#auName', 'Mia B'); await pA.fill('#auEmail', 'mb@example.com'); await pA.fill('#auPass', 'secret12'); await pA.click('[data-act="auth-register"]'); await sleep(100); await SV(pA);
  await pA.click('button[data-act="join"], button[data-act="bench"]'); await sleep(300);
  check('demo: joined in tab A', /You're in|on the bench/.test(await pA.textContent('.card')), await pA.textContent('.card'));
  check('demo: tab B shows the new sign-up without refresh', (await pB.textContent('#app')).includes('Mia B'), await pB.textContent('#app'));
  await pA.click('.status button[data-act="account-open"]'); await sleep(50);
  await pA.fill('#acName', 'Mia C'); await pA.click('[data-act="account-rename"]'); await sleep(300);
  check('demo: rename in tab A', (await pA.textContent('.authcard')).includes('Name changed to Mia C.'), await pA.textContent('.authcard'));
  check('demo: tab B shows the renamed entry without refresh', (await pB.textContent('#app')).includes('Mia C') && !(await pB.textContent('#app')).includes('Mia B'), await pB.textContent('#app'));
  await pA.fill('#acPw0', 'secret12'); await pA.fill('#acPw1', 'newpass99'); await pA.fill('#acPw2', 'newpass99'); await pA.click('[data-act="account-password"]'); await sleep(100);
  check('demo: password change', (await pA.textContent('.authcard')).includes('Password changed.'), await pA.textContent('.authcard'));
  await pA.click('[data-act="account-close"]'); await pA.click('.status [data-act="logout"]'); await sleep(100);
  await pA.click('.card button[data-act="auth-open"]'); await sleep(50);
  await pA.fill('#auEmail', 'mb@example.com'); await pA.fill('#auPass', 'newpass99'); await pA.click('[data-act="auth-login"]'); await sleep(150); await SV(pA);
  check('demo: login with the new password', (await pA.textContent('.status')).includes('Mia C'), await pA.textContent('.status'));
  check('no page errors (demo)', e2.length === 0, e2);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  try { console.log('RULESTATS ' + JSON.stringify(await page.evaluate(() => window.__fake.ruleStats))); } catch (e) { console.log('RULESTATS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
