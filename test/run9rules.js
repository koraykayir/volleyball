const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb9.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10'; const names = ['Ana', 'Ben', 'Cem', 'Dana', 'Eli', 'Fay', 'Gus'];
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { currentSessionId: D });
    // 1 court 4v4 = 8 spots; starts in 2 hours → leaving is immediate
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 2 * 3600e3) });
    names.forEach((n, i) => { f.seed('players/o' + i, { name: n, level: 3, email: n.toLowerCase() + '@example.com' }); f.seed('names/' + n.toLowerCase(), { uid: 'o' + i, name: n }); f.seed('signups/' + D + '_o' + i, { sessionId: D, name: n, uid: 'o' + i, createdAt: new f.Timestamp(1000 + i * 1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const order = () => page.$$eval('.row', rows => rows.map(r => r.querySelector('.pos').textContent + ':' + r.querySelector('.n').textContent.trim()));
  const logs = async (type) => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const seedBench = () => page.evaluate(() => { const f = window.__fake; const D = '2030-01-10'; [['Lena', 'b1'], ['Paul', 'b2']].forEach(([n, u], i) => { f.seed('players/' + u, { name: n, level: 3, email: n.toLowerCase() + '@example.com' }); f.seed('signups/' + D + '_' + u, { sessionId: D, name: n, uid: u, createdAt: new f.Timestamp(Date.now() + 50 + i * 10), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); }); f.notify(); });

  // Koray joins as #8, then Lena and Paul land on the bench
  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(250);
  await seedBench(); await sleep(150);
  check('setup: 8 playing in joining order, Lena B1, Paul B2', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Ben', '3:Cem', '4:Dana', '5:Eli', '6:Fay', '7:Gus', '8:Koray', 'B1:Lena', 'B2:Paul']), await order());

  // 1) #3 (Cem) leaves right away (within 3 h): Lena takes a playing spot, everyone keeps joining order
  await page.evaluate(() => { const f = window.__fake; const v = f.store.get('signups/2030-01-10_o2'); v.status = 'left'; v.leftAt = new f.Timestamp(Date.now()); f.notify(); }); await sleep(150);
  check('after #3 leaves: 4–8 move up one, Lena becomes #8, Paul becomes B1', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Ben', '3:Dana', '4:Eli', '5:Fay', '6:Gus', '7:Koray', '8:Lena', 'B1:Paul']), await order());
  check('own card shows the new position #7', (await page.textContent('.card')).includes("You're in · #7"), await page.textContent('.card'));

  // 2) Koray (#7) leaves himself: log says who moves up
  await page.click('[data-act="leave-ask"]'); await sleep(50);
  check('confirmation names the bench', (await page.textContent('.card')).includes('next person on the bench right away'), await page.textContent('.card'));
  await page.click('[data-act="leave-yes"]'); await sleep(250);
  const lv = await logs('leave');
  check('log: "Koray left the list · Paul moves up from the bench"', lv.length === 1 && lv[0].detail === 'Paul moves up from the bench', lv);
  check('after Koray leaves: Paul is #8, bench empty', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Ben', '3:Dana', '4:Eli', '5:Fay', '6:Gus', '7:Lena', '8:Paul']), await order());

  // 3) Koray rejoins → back of the queue = B1; a bench person leaving moves nobody up
  await page.click('button[data-act="join"]'); await sleep(250);
  check('rejoin goes to the bench (B1), not to the old #7', JSON.stringify(await order()).endsWith('"8:Paul","B1:Koray"]'), await order());

  // 4) organizer approval path, start 10 h away: Ana (#1) asks to leave, organizer lets her go → Koray moves up to #8
  await page.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.startsAtTs = new f.Timestamp(Date.now() + 10 * 3600e3); const v = f.store.get('signups/2030-01-10_o0'); v.status = 'leaving'; v.leaveRequestedAt = new f.Timestamp(Date.now()); f.notify(); }); await sleep(150);
  check('pending request: Ana keeps #1, Koray stays B1', JSON.stringify(await order()) === JSON.stringify(['1:Ana', '2:Ben', '3:Dana', '4:Eli', '5:Fay', '6:Gus', '7:Lena', '8:Paul', 'B1:Koray']), await order());
  await page.click('.status [data-act="logout"]'); await sleep(100);
  await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan'));
  await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page); await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page);
  await page.click('[data-act="leave-approve"][data-key="2030-01-10_o0"]'); await sleep(300);
  const ap = await logs('leave-approved');
  check('log: "Gürkan let Ana leave · Koray moves up from the bench"', ap.length === 1 && ap[0].detail === 'Koray moves up from the bench', ap);
  check('after approval: list in joining order, Koray #8, bench empty', JSON.stringify(await order()) === JSON.stringify(['1:Ben', '2:Dana', '3:Eli', '4:Fay', '5:Gus', '6:Lena', '7:Paul', '8:Koray']), await order());

  // 5) organizer removes someone from the playing group with a bench present
  await page.evaluate(() => { const f = window.__fake; f.seed('players/b3', { name: 'Omar', level: 3, email: 'omar@example.com' }); f.seed('signups/2030-01-10_b3', { sessionId: '2030-01-10', name: 'Omar', uid: 'b3', createdAt: new f.Timestamp(Date.now() + 50), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); f.notify(); }); await sleep(150);
  await page.click('[data-act="remove-ask"][data-key="2030-01-10_o3"]'); await page.click('[data-act="remove-yes"][data-key="2030-01-10_o3"]'); await sleep(300);
  const rm = await logs('org-remove');
  check('log: "Gürkan removed Dana · Omar moves up from the bench"', rm.length === 1 && rm[0].detail === 'Omar moves up from the bench', rm);
  check('after removal: Omar #8, bench empty', JSON.stringify(await order()) === JSON.stringify(['1:Ben', '2:Eli', '3:Fay', '4:Gus', '5:Lena', '6:Paul', '7:Koray', '8:Omar']), await order());
  // the activity page shows the moves
  await page.click('[data-act="log-open"]'); await sleep(250);
  const t = await page.textContent('#app');
  check('activity page shows who moved up', t.includes('Koray left the list · Paul moves up from the bench') && t.includes('Gürkan let Ana leave · Koray moves up from the bench') && t.includes('Gürkan removed Dana from the list · Omar moves up from the bench'), t.slice(0, 500));
  check('no page errors', errs.length === 0, errs);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
