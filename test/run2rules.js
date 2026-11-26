const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const day = off => { const d = new Date(); d.setDate(d.getDate() + off); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };

(async () => {
  const html = fs.readFileSync(SRC, 'utf8');
  const cfgPath = path.join(__dirname, 'fb2.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","authDomain":"x.firebaseapp.com","projectId":"volley-test","appId":"1:2:web:3"}}</script>'));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(`(${(D) => { if (window.top !== window) return;
    const f = window.__fake;
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { title: 'Thursday Volley', currentSessionId: D });
    f.seed('sessions/' + D, { date: D, time: '19:00', place: 'Halle', courts: 1, format: '4v4', courtsList: ['4v4'], price: '8 €', note: '', opensAt: '', duration: 120, status: 'open', playedAt: null, roster: null, summary: null, startsAtTs: new f.Timestamp(Date.now() + 2 * 3600e3), createdAt: new f.Timestamp(Date.now() - 3600e3) });
    f.seed('signups/' + D + '_other1', { sessionId: D, name: 'Ana', uid: 'other1', createdAt: new f.Timestamp(Date.now() - 1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' });
    f.seed('players/other1', { name: 'Ana', level: 4, email: 'ana@example.com' });
  }})(${JSON.stringify(day(4))})`);
  const page = await ctx.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const txt = sel => page.textContent(sel);

  // logged out: can view, no name/email fields, log in button
  check('list visible without login', (await txt('.list')).includes('Ana'));
  check('no name/email inputs on join card', !(await page.$('#joinName')) && !(await page.$('#joinEmail')));
  check('log in to join button', !!(await page.$('.card button[data-act="auth-open"]')));
  check('account bar shows Log in', (await txt('.status')).includes('Log in'));
  check('no organizer link on live page', !(await page.$('[data-act="org-open"]')));

  // register with email
  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  check('register form shown, without a level picker', (await txt('.authcard')).includes('Create your account') && (await page.$$('.lvl')).length === 0);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12');
  await page.fill('#auPass', '123'); await page.click('[data-act="auth-register"]'); await sleep(50); await SV(page);
  check('password length enforced', (await txt('.authcard')).includes('at least 6'));
  await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(300); await SV(page);
  let d = await dump(); const myUid = Object.keys(d).find(k => k.startsWith('players/p')).split('/')[1];
  check('profile created with name and email; the level comes from the questionnaire (20 points: 5), no old-style level', !('level' in d['players/' + myUid]) && d['players/' + myUid].lvl === 5 && !!d['players/' + myUid].surveyAt && d['players/' + myUid].name === 'Koray' && d['players/' + myUid].email === 'koray@example.com', d['players/' + myUid]);
  check('back on list, logged in', !(await page.$('.authcard')) && (await txt('.status')).includes('Koray') && (await txt('.status')).includes('Log out'));
  check('join button says Join as Koray', (await txt('.card')).includes('Join as Koray'));
  // join
  await page.click('button[data-act="join"]'); await sleep(200);
  d = await dump(); const sid = d['config/app'].currentSessionId; const mine = d['signups/' + sid + '_' + myUid];
  check('signup id = session_uid, no email stored', mine && mine.name === 'Koray' && mine.uid === myUid && mine.guestOf === '' && !Object.keys(d).some(k => k.startsWith('contacts/')), mine);
  check('card: You\'re in #2', (await txt('.card')).includes("You're in · #2"));
  check('no +1 button', !(await page.$('[data-act="guest-open"]')));
  // leave + rejoin goes to back
  await page.evaluate(s => { const f = window.__fake; f.seed('signups/' + s + '_other2', { sessionId: s, name: 'Ben', uid: 'other2', createdAt: new f.Timestamp(Date.now()), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); }, sid); await sleep(50);
  await page.click('button[data-act="leave-ask"]'); await page.click('button[data-act="leave-yes"]'); await sleep(150);
  check('left', (await dump())['signups/' + sid + '_' + myUid].status === 'left');
  await page.click('button[data-act="join"]'); await sleep(200);
  d = await dump(); check('rejoin reuses doc, active, back of queue', d['signups/' + sid + '_' + myUid].status === 'active' && (await txt('.card')).includes("You're in · #3"), await txt('.card'));
  // logout / login
  await page.click('.status [data-act="logout"]'); await sleep(150);
  check('logged out', (await txt('.status')).includes('Log in') && !!(await page.$('.card button[data-act="auth-open"]')));
  await page.click('.status [data-act="auth-open"]'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'wrong999'); await page.click('[data-act="auth-login"]'); await sleep(100); await SV(page);
  check('wrong password message', (await txt('.authcard')).includes('Wrong email or password'));
  await page.fill('#auPass', 'secret12'); await page.press('#auPass', 'Enter'); await sleep(250);
  check('login with Enter works, recognised as #3', (await txt('.card')).includes("You're in · #3"));
  // reset password
  await page.click('.status [data-act="logout"]'); await sleep(100); await page.click('.status [data-act="auth-open"]');
  await page.click('[data-act="auth-mode"][data-mode="reset"]'); await page.fill('#auEmail', 'koray@example.com'); await page.click('[data-act="auth-reset"]'); await sleep(100);
  check('reset link sent', (await page.evaluate(() => window.__fake.resetSent)) === 'koray@example.com' && (await txt('.authcard')).includes('reset link'));
  await page.click('[data-act="auth-close"]'); await sleep(50);

  // first Google login → profile step
  await page.evaluate(() => window.__fake.setGoogleEmail('mia@example.com', 'Mia Müller'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page);
  check('google first login asks for profile', !!(await page.$('.authcard')) && (await txt('.authcard')).includes('One more step') && (await page.inputValue('#pfName')) === 'Mia Müller');
  check('list hidden until profile done', !(await page.$('.list')));
  await page.fill('#pfName', 'Mia'); await page.click('[data-act="profile-save"]'); await sleep(250); await SV(page);
  d = await dump(); const miaUid = Object.keys(d).find(k => /^players\/g/.test(k) && d[k].email === 'mia@example.com').split('/')[1];
  check('google profile saved (no level)', d['players/' + miaUid].name === 'Mia' && !('level' in d['players/' + miaUid]));
  check('then sees Join as Mia', (await txt('.card')).includes('Join as Mia'));
  await page.click('button[data-act="join"]'); await sleep(200);
  await page.click('.status [data-act="logout"]'); await sleep(100);

  // organizer via Google, sees levels + emails, can change level
  await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page);
  check('organizer also completes profile once', (await txt('.authcard')).includes('One more step')); await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page);
  check('organizer panel appears after login', !!(await page.$('.org')) && (await txt('.status')).includes('organizer'));
  check('organizer sees player emails', (await txt('.list')).includes('koray@example.com') && (await txt('.list')).includes('mia@example.com'));
  await page.click('.org button[data-act="roster-open"]'); await sleep(80); await page.click('[data-act="roster-generate"]'); await sleep(80); await page.click('button[data-act="ratings-toggle"]'); await sleep(50);
  const sel = await page.$eval('button[data-act="skill-set"][data-name="koray"].sel', e => e.dataset.n).catch(() => null);
  check('rating panel: the level from the questionnaire (5) is selected for the new player', sel === 5 || sel === '5', sel);
  await page.click('button[data-act="skill-set"][data-name="koray"][data-n="2"]'); await sleep(150);
  d = await dump(); check('organizer sets the level on the profile (lvl)', d['players/' + myUid].lvl === 2 && !('level' in d['players/' + myUid]));
  // organizer-added person still works (no account) with rating doc
  await page.click('.org button[data-act="roster-close"]');
  await page.fill('#addName', 'Walk-in'); await page.click('button[data-act="add-player"]'); await sleep(150);
  check('organizer can still add people by hand', docs(await dump(), 'signups').some(x => x.name === 'Walk-in' && x.addedBy === 'organizer'));
  check('no page errors', errors.length === 0, errors);
  await page.screenshot({ path: path.join(__dirname, 'fb2.png'), fullPage: true });

  // provider switched off
  const p2 = await ctx.newPage(); await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p2.addInitScript(() => { if (window.top !== window) return; window.__fake.disable('password', true); });
  await p2.goto('file://' + cfgPath); await sleep(250);
  await p2.click('.card button[data-act="auth-open"][data-mode="register"]'); await p2.fill('#auName', 'X'); await p2.fill('#auEmail', 'x@example.com'); await p2.fill('#auPass', 'secret12'); await p2.click('[data-act="auth-register"]'); await sleep(100); await SV(p2);
  check('email sign-in switched off is explained', (await p2.textContent('.authcard')).includes('switched off'));

  // demo mode
  const c3 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p3 = await c3.newPage(); const e3 = []; p3.on('pageerror', e => e3.push(e.message));
  await p3.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p3.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p3.goto('file://' + SRC); await sleep(200);
  check('demo: examples + log in to join', /14\s*\/\s*14/.test(await p3.textContent('.band')) && !!(await p3.$('.card button[data-act="auth-open"]')));
  await p3.click('.card button[data-act="auth-open"]'); await p3.click('[data-act="auth-google"]'); await sleep(50); await SV(p3);
  check('demo: google asks profile', (await p3.textContent('.authcard')).includes('One more step'));
  await p3.fill('#pfName', 'Koray'); await p3.click('[data-act="profile-save"]'); await sleep(50); await SV(p3);
  await p3.click('button[data-act="join"]'); await sleep(50);
  check('demo: joined to bench', (await p3.textContent('.card')).includes('B2'));
  await p3.click('[data-act="org-open"]'); await p3.click('[data-act="org-demo"]'); await sleep(50);
  check('demo: organizer tools', !!(await p3.$('.org')));
  await p3.click('.org button[data-act="roster-open"]'); await sleep(80); await p3.click('[data-act="roster-generate"]'); await sleep(80); await p3.click('button[data-act="ratings-toggle"]'); await sleep(30);
  check('demo: example levels shown', (await p3.$$('button[data-act="skill-set"].sel')).length >= 15);
  check('no page errors (demo)', e3.length === 0, e3);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
function docs(d, col) { return Object.entries(d).filter(([k]) => k.startsWith(col + '/')).map(([k, v]) => Object.assign({ _id: k.split('/')[1] }, v)); }
