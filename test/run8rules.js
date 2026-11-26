const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb8.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } });
  await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10';
    f.seed('admins/organizer@example.com', {});
    f.seed('config/app', { currentSessionId: D });
    // session starts in 10 hours (real clock): leaving needs an organizer
    f.seed('sessions/' + D, { date: D, time: '19:00', courts: 1, courtsList: ['4v4'], status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 10 * 3600e3) });
    f.seed('players/other1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'other1', name: 'Ana' });
    f.seed('signups/' + D + '_other1', { sessionId: D, name: 'Ana', uid: 'other1', createdAt: new f.Timestamp(5), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' });
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + cfgPath); await sleep(300);
  const dump = () => page.evaluate(() => window.__fake.dump());
  const card = () => page.textContent('.card'); const app = () => page.textContent('#app');
  const logs = async (type) => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };

  // ---- register + join → log entries
  await page.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-register"]'); await sleep(250); await SV(page);
  await page.click('button[data-act="join"]'); await sleep(250);
  let d = await dump(); const uid = Object.keys(d).find(k => k.startsWith('players/p')).split('/')[1]; const myKey = '2030-01-10_' + uid;
  check('joined (#2)', (await card()).includes("You're in · #2"), await card());
  let reg = await logs('register'), jn = await logs('join');
  check('log: register entry (self; no level any more)', reg.length === 1 && reg[0].uid === uid && reg[0].by === uid && reg[0].name === 'Koray' && reg[0].detail === '' && reg[0].byName === 'Koray', reg);
  check('log: join entry in the same write as the sign-up', jn.length === 1 && jn[0].uid === uid && jn[0].sessionId === '2030-01-10' && jn[0].key === myKey && jn[0].at && jn[0].at.ms, jn);

  // ---- leave: confirmation first, then a request (start is 10 h away)
  await page.click('[data-act="leave-ask"]'); await sleep(80);
  const conf = await card();
  check('leave: asks for confirmation and explains the organizer rule', conf.includes('Leave the list?') && conf.includes('An organizer has to confirm this until') && conf.includes('3 hours before the start') && !!(await page.$('[data-act="leave-yes"]')), conf);
  await page.click('[data-act="leave-no"]'); await sleep(50);
  check('leave: "No, stay" keeps everything', !(await card()).includes('Leave the list?') && (await dump())[`signups/${myKey}`].status === 'active');
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(250);
  d = await dump();
  check('leave request: status leaving + timestamp, spot kept', d[`signups/${myKey}`].status === 'leaving' && d[`signups/${myKey}`].leaveRequestedAt && (await card()).includes('Leave requested') && (await app()).includes('wants to leave') && (await page.textContent('.band')).includes('2 / 8'), { s: d[`signups/${myKey}`], c: await card() });
  check('log: leave-request entry', (await logs('leave-request')).length === 1);
  // take it back
  await page.click('[data-act="leave-cancel"]'); await sleep(250);
  check('leave request taken back → active again', (await dump())[`signups/${myKey}`].status === 'active' && (await card()).includes("Can't make it?"), await card());
  check('log: leave-cancel entry', (await logs('leave-cancel')).length === 1);
  // request again (for the organizer)
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(250);

  // ---- organizer (same page, the fake store lives in this page): sees the request, declines, then approves a second one
  const asOrg = async () => { await page.click('.status [data-act="logout"]'); await sleep(100); await page.evaluate(() => window.__fake.setGoogleEmail('organizer@example.com', 'Gürkan')); await page.click('.card button[data-act="auth-open"]'); await page.click('[data-act="auth-google"]'); await sleep(250); await SV(page); if (await page.$('[data-act="profile-save"]')) { await page.click('[data-act="profile-save"]'); await sleep(300); await SV(page); } };
  const asKoray = async () => { await page.click('.status [data-act="logout"]'); await sleep(100); await page.click('.card button[data-act="auth-open"]'); await sleep(50); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await page.click('[data-act="auth-login"]'); await sleep(300); await SV(page); };
  await asOrg();
  check('organizer: notice "1 person wants to leave: Koray" + Let go / Keep buttons', (await app()).includes('1 person wants to leave') && (await app()).includes('Koray') && !!(await page.$('[data-act="leave-approve"]')) && !!(await page.$('[data-act="leave-decline"]')), await app());
  await page.click('[data-act="leave-decline"]'); await sleep(300);
  d = await dump();
  check('organizer declined: active again with a declined stamp', d[`signups/${myKey}`].status === 'active' && d[`signups/${myKey}`].leaveDeclinedAt, d[`signups/${myKey}`]);
  const dec = await logs('leave-declined');
  check('log: leave-declined entry by the organizer', dec.length === 1 && dec[0].byName === 'Gürkan' && dec[0].name === 'Koray' && dec[0].uid === uid, dec);
  await asKoray();
  check('player sees "an organizer kept you on the list"', (await card()).includes('An organizer kept you on the list'), await card());
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(250);
  check('player asks again: the "kept you" note is gone, request shown', (await card()).includes('Leave requested') && !(await card()).includes('kept you on the list'), await card());
  await asOrg();
  await page.click('[data-act="leave-approve"]'); await sleep(300);
  d = await dump();
  check('organizer approved: left, with leftAt; list shows 1 / 8', d[`signups/${myKey}`].status === 'left' && d[`signups/${myKey}`].leftAt && (await page.textContent('.band')).includes('1 / 8'), d[`signups/${myKey}`]);
  check('log: leave-approved entry', (await logs('leave-approved')).length === 1);
  await asKoray();
  check('player card offers to join again', !!(await page.$('button[data-act="join"]')), await card());

  // ---- inside the last 3 hours: leaving is immediate
  await page.click('button[data-act="join"]'); await sleep(250);
  check('rejoin → log rejoin', (await logs('rejoin')).length === 1 && (await card()).includes("You're in"), await card());
  await page.evaluate(() => { const f = window.__fake; const s = f.store.get('sessions/2030-01-10'); s.startsAtTs = new f.Timestamp(Date.now() + 2 * 3600e3); f.notify(); }); await sleep(200);
  await page.click('[data-act="leave-ask"]'); await sleep(50);
  check('leave within 3 h: confirmation says it is immediate', (await card()).includes('right away') && (await page.textContent('[data-act="leave-yes"]')) === 'Yes, leave', await card());
  await page.click('[data-act="leave-yes"]'); await sleep(250);
  d = await dump();
  check('leave within 3 h: left at once, no request', d[`signups/${myKey}`].status === 'left' && (await logs('leave')).length === 1 && (await logs('leave-request')).length === 3, d[`signups/${myKey}`]);
  // server refuses a direct leave (clock off) → falls back to a request
  await page.click('button[data-act="join"]'); await sleep(250);
  await page.evaluate(() => window.__fake.failNext('permission-denied'));
  await page.click('[data-act="leave-ask"]'); await page.click('[data-act="leave-yes"]'); await sleep(300);
  check('server says "not free": falls back to a leave request', (await dump())[`signups/${myKey}`].status === 'leaving', (await dump())[`signups/${myKey}`]);
  await asOrg();
  await page.click('[data-act="leave-approve"]'); await sleep(250);

  // ---- organizer changes are logged
  const org = page; const eo = [];
  await org.fill('#addName', 'Dana'); await org.click('[data-act="add-player"]'); await sleep(250);
  const add = await logs('org-add'); check('log: organizer added Dana', add.length === 1 && add[0].name === 'Dana' && add[0].byName === 'Gürkan' && add[0].key, add);
  const danaKey = add[0].key;
  await org.click(`input[data-act="paid-toggle"][data-key="${danaKey}"]`); await sleep(250);
  check('log: paid', (await logs('paid')).length === 1 && (await dump())[`signups/${danaKey}`].paid === true);
  await org.click(`input[data-act="paid-toggle"][data-key="${danaKey}"]`); await sleep(250);
  check('log: unpaid', (await logs('unpaid')).length === 1);
  await org.click(`[data-act="remove-ask"][data-key="${danaKey}"]`); await org.click(`[data-act="remove-yes"][data-key="${danaKey}"]`); await sleep(250);
  const rm = await logs('org-remove'); check('log: removed', rm.length === 1 && rm[0].name === 'Dana');
  await org.fill('#evTime', '20:00'); await org.fill('#evPlace', 'Beach'); await org.click('[data-act="ev-update"]'); await sleep(300);
  const su = await logs('session-update'); check('log: session update with a readable diff', su.length === 1 && /time 19:00 → 20:00/.test(su[0].detail) && /place – → Beach/.test(su[0].detail), su);
  const sess = (await dump())['sessions/2030-01-10']; check('session update stores startsAtTs for the new time', sess.startsAtTs && sess.startsAtTs.ms === new Date('2030-01-10T20:00').getTime(), sess.startsAtTs);
  await org.click('[data-act="done-ask"]'); await sleep(50); await org.click('[data-act="done-yes"]'); await sleep(300);
  const pl = await logs('played'); check('log: marked as played', pl.length === 1 && pl[0].detail === 'no no-shows', pl);
  // a played session is under Previous sessions now; reopening it happens there
  await org.click('[data-act="hist-toggle"]'); await sleep(150); await org.click('details.hist[data-id] summary'); await sleep(100); await org.click('details.hist[data-id] [data-act="reopen"]'); await sleep(400);
  check('log: reopened', (await logs('reopened')).length === 1);

  // ---- activity page
  await org.click('[data-act="log-open"]'); await sleep(300);
  const la = () => org.textContent('#app');
  check('activity page opens with entries, newest first', (await la()).includes('Activity') && (await org.$$('.lrow')).length >= 12, (await org.$$('.lrow')).length);
  const first = await org.textContent('.lrow'); check('newest entry first (reopened)', /reopened the session/.test(first), first);
  check('readable lines', (await la()).includes('Gürkan let Koray leave') && (await la()).includes('Gürkan kept Koray on the list') && (await la()).includes('Koray asked to leave') && (await la()).includes('Gürkan added Dana to the list') && (await la()).includes('Koray created an account') && !(await la()).includes('created an account · level'), await la());
  await org.click('.chip[data-act="log-type"][data-t="leaves"]'); await sleep(100);
  const rowsL = await org.$$eval('.lrow', els => els.map(e => e.textContent));
  check('filter: leaves only', rowsL.length > 0 && rowsL.every(t => /leave|left|removed|kept/.test(t)) && !rowsL.some(t => /joined|paid/.test(t)), rowsL);
  await org.click('.chip[data-act="log-type"][data-t="all"]'); await org.fill('#lgQ', 'dana'); await sleep(150);
  const rowsQ = await org.$$eval('.lrow', els => els.map(e => e.textContent));
  check('filter: by name (case-insensitive), typing keeps focus', rowsQ.length === 4 && rowsQ.every(t => /Dana/.test(t)) && (await org.evaluate(() => document.activeElement.id)) === 'lgQ', rowsQ);
  await org.fill('#lgQ', ''); await org.selectOption('#lgSession', '2030-01-10'); await sleep(150);
  check('filter: session select', (await org.$$('.lrow')).length >= 12 && !(await la()).includes('Nothing matches'));
  const csv = await org.evaluate(() => window.__vb && typeof window.__vb.logCSV === 'function' ? window.__vb.logCSV(window.__vb.logRows()) : null);
  check('CSV export has a header and one line per entry', csv && csv.startsWith('"Time","Session","What happened"') && csv.trim().split('\n').length === (await org.$$('.lrow')).length + 1, csv && csv.slice(0, 120));
  await org.click('[data-act="log-close"]'); await sleep(100);
  check('back to the organizer view', !!(await org.$('[data-act="log-open"]')) && !(await org.$('#lgQ')));
  // a non-organizer never gets the activity page
  await asKoray(); check('player: no activity button', !(await page.$('[data-act="log-open"]')) && !(await app()).includes('Activity log')); await asOrg();
  check('no page errors', errs.length === 0 && eo.length === 0, errs.concat(eo));
  await org.click('[data-act="log-open"]'); await sleep(200); await org.screenshot({ path: path.join(__dirname, 'fb8-log.png'), fullPage: true });

  // ---- demo mode: request flow + organizer demo, then #soon makes leaving immediate
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p2 = await c2.newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p2.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p2.goto('file://' + SRC); await sleep(200);
  await p2.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await p2.fill('#auName', 'Mia B'); await p2.fill('#auEmail', 'mb@example.com'); await p2.fill('#auPass', 'secret12'); await p2.click('[data-act="auth-register"]'); await sleep(100); await SV(p2);
  await p2.click('button[data-act="join"]'); await sleep(200);
  await p2.click('[data-act="leave-ask"]'); await sleep(50);
  check('demo: leave needs the organizer (session next week)', (await p2.textContent('.card')).includes('An organizer has to confirm'), await p2.textContent('.card'));
  await p2.click('[data-act="leave-yes"]'); await sleep(150);
  check('demo: request pending', (await p2.textContent('.card')).includes('Leave requested'));
  await p2.click('.status [data-act="logout"]'); await sleep(100);
  await p2.click('[data-act="org-open"]'); await p2.click('[data-act="org-demo"]'); await sleep(150);
  check('demo organizer: sees the request', (await p2.textContent('#app')).includes('1 person wants to leave') && !!(await p2.$('[data-act="leave-approve"]')));
  await p2.click('[data-act="leave-approve"]'); await sleep(150);
  check('demo organizer: approved', !(await p2.textContent('#app')).includes('wants to leave'));
  await p2.click('[data-act="log-open"]'); await sleep(150);
  const dl = await p2.textContent('#app');
  check('demo activity: seeded + new entries', dl.includes('Organizer let Mia B leave') && dl.includes('Mia B asked to leave') && dl.includes('Mia B joined') && dl.includes('Mia B created an account') && dl.includes('Tom asked to leave') && dl.includes('Ana joined'), dl.slice(0, 600));
  await p2.click('[data-act="log-close"]'); await p2.click('.status [data-act="logout"]'); await sleep(100);
  await p2.goto('file://' + SRC + '#soon'); await sleep(800);
  await p2.click('.card button[data-act="auth-open"]'); await sleep(50); await p2.fill('#auEmail', 'mb@example.com'); await p2.fill('#auPass', 'secret12'); await p2.click('[data-act="auth-login"]'); await sleep(150); await SV(p2);
  await p2.click('button[data-act="join"], button[data-act="bench"]'); await sleep(200);
  await p2.click('[data-act="leave-ask"]'); await sleep(50);
  check('demo #soon: session in 2 h → leaving is immediate', (await p2.textContent('.card')).includes('right away'), await p2.textContent('.card'));
  await p2.click('[data-act="leave-yes"]'); await sleep(150);
  check('demo #soon: left at once', !!(await p2.$('button[data-act="join"], button[data-act="bench"]')) && !(await p2.textContent('.card')).includes('Leave requested'), await p2.textContent('.card'));
  check('no page errors (demo)', e2.length === 0, e2);
  try { console.log('DENIALS ' + JSON.stringify(await page.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  try { console.log('RULESTATS ' + JSON.stringify(await page.evaluate(() => window.__fake.ruleStats))); } catch (e) { console.log('RULESTATS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
