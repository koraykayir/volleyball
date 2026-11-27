// Screenshots for the organizer guide (demo page, 2x). Build v32 (first written for v28): session cards, the level questions, Turkish,
// levels in four groups, Players page, rules between players, a player being dragged in the roster editor, cash face to face
// (a second player asks for it, the organizer approves; another one is marked by the organizer and shows as "· cash" in the teams).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR, pickFast } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OUT = process.env.OUT || '/home/claude/volleyball/guide/img'; fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.route('**/fonts.googleapis.com/**', r => r.abort());
  const killToast = () => p.evaluate(() => { const t = document.querySelector('#vb-toast'); if (t) t.remove(); });
  const save = async (name, el) => { if (!el) throw new Error('nothing to shoot for ' + name); await killToast(); await p.mouse.move(1, 1); await sleep(40); await el.screenshot({ path: path.join(OUT, name + '.png') }); console.log('shot', name); }; // pointer out of the way: nothing looks hovered
  const sub = async (prefix) => { const ss = await p.$$('.org .sub'); for (const s of ss) { if ((await s.textContent()).startsWith(prefix)) return s; } return null; };
  const shotPage = async (name, h) => { await killToast(); await p.mouse.move(1, 1); await sleep(40); await p.screenshot({ path: path.join(OUT, name + '.png'), clip: h ? { x: 0, y: 0, width: 390, height: h } : undefined }); console.log('shot', name); };
  const scrollTo = async (sel, idx) => { await p.evaluate(([sel, idx]) => { const el = document.querySelectorAll(sel)[idx || 0]; if (el) window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64); }, [sel, idx || 0]); await sleep(120); };
  const top = async () => { await p.evaluate(() => window.scrollTo(0, 0)); await sleep(100); };
  const asOrg = async () => { if (await p.$('.status [data-act="logout"]')) { await p.click('.status [data-act="logout"]'); await sleep(150); } await p.click('[data-act="org-open"]'); await p.click('[data-act="org-demo"]'); await sleep(250); };
  const tabN = async n => { const t = await p.$$('.tab'); if (t[n]) { await t[n].click(); await sleep(200); } };
  const addRule = async (a, t, b) => { await p.fill('#ruA', a); await p.selectOption('#ruT', t); await p.fill('#ruB', b); await p.click('[data-act="rule-add"]'); await sleep(250); };

  await p.goto('file://' + SRC); await sleep(400);
  await p.addStyleTag({ content: '.backbar{position:static!important}' }); // a picture of a whole card is stitched while scrolling: the bar that sticks to the top would cover the card's heading
  // ---- group settings first, and the Saturday example session for Basics only (so a new player sees the level warning)
  await asOrg();
  await p.click('[data-act="setup-toggle"]'); await sleep(50); await p.fill('#suTitle', 'Volley Berlin | Beachvolleyball'); await p.fill('#suOrganizer', 'Gürkan'); await p.fill('#suPageUrl', 'https://koraykayir.github.io/volleyball/'); await p.click('[data-act="setup-save"]'); await sleep(150);
  await save('org-settings', await sub('Settings'));
  await p.click('[data-act="setup-toggle"]'); await sleep(80);
  await tabN(1); await p.uncheck('#evLvUnknown'); await sleep(100); await p.click('[data-act="ev-update"]'); await sleep(200); await tabN(0);
  await p.click('.status [data-act="logout"]'); await sleep(150);

  // ---- player side: two open sessions in tabs, register, level warning, join, I've paid, leave
  await top(); await shotPage('player-tabs', 470);
  await p.click('.lang .lg[data-l="tr"]'); await sleep(200); await top(); await shotPage('player-turkish', 640); await p.click('.lang .lg[data-l="en"]'); await sleep(200);
  await p.click('.card button[data-act="auth-open"]'); await sleep(80);
  await save('player-login', await p.$('.authcard'));
  await p.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(80);
  await p.fill('#auName', 'Koray'); await p.fill('#auEmail', 'koray@example.com'); await p.fill('#auPass', 'secret12'); await p.click('[data-act="auth-register"]'); await sleep(350);
  // the level questions: every answer "most of the time" = 20 points = level 5; pictures of a skill question and of the result
  await pickFast(p, 2); await pickFast(p, 2); await sleep(100);
  await save('player-questions', await p.$('.svcard'));
  for (let i = 0; i < 8; i++) await pickFast(p, 2);
  await p.click('[data-act="survey-save"]'); await sleep(400);
  await save('player-level-result', await p.$('.svcard'));
  await p.click('[data-act="survey-continue"]'); await sleep(250);
  await tabN(1); await sleep(100);
  await save('player-level-warning', await p.$('.wrap > section.card'));
  await tabN(0);
  await p.click('button[data-act="join"]'); await sleep(250);
  await save('player-card', await p.$('.wrap > section.card'));
  await p.click('input[data-act="paid-claim"]'); await sleep(150);
  await p.click('[data-act="leave-ask"]'); await sleep(80);
  await save('player-leave-confirm', await p.$('.wrap > section.card'));
  await p.click('[data-act="leave-yes"]'); await sleep(200);
  await save('player-leave-requested', await p.$('.wrap > section.card'));
  await p.click('.status button[data-act="account-open"]'); await sleep(250);
  await save('player-account', await p.$('.authcard'));
  await p.click('[data-act="account-close"]'); await sleep(100);
  // a second player, who brings cash: "I will pay cash face to face", and the card while waiting for an organizer
  await p.click('.status [data-act="logout"]'); await sleep(150);
  await p.click('.card button[data-act="auth-open"]'); await sleep(80); await p.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(80);
  await p.fill('#auName', 'Selin'); await p.fill('#auEmail', 'selin@example.com'); await p.fill('#auPass', 'secret12'); await p.click('[data-act="auth-register"]'); await sleep(350);
  for (let i = 0; i < 10; i++) await pickFast(p, 2);
  await p.click('[data-act="survey-save"]'); await sleep(400); await p.click('[data-act="survey-continue"]'); await sleep(250);
  await p.click('button[data-act="join"]'); await sleep(250);
  await p.click('input[data-act="cash-ask"]'); await sleep(250);
  await save('player-cash-waiting', await p.$('.wrap > section.card'));

  // ---- organizer: the tabs from the organizer side, then one session only for the rest
  await asOrg();
  await p.click('[data-act="ev-new-open"]'); await sleep(150); { const d = new Date(); d.setDate(d.getDate() + 16); const p2 = x => String(x).padStart(2, '0'); await p.fill('#evDate', p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear()); } await sleep(100);
  await save('org-new-session', await sub('New session'));
  await p.click('[data-act="ev-new-cancel"]'); await sleep(120);
  await tabN(1); await p.click('[data-act="ev-delete-ask"]'); await sleep(80); await p.click('[data-act="ev-delete-yes"]'); await sleep(250); // the Saturday example goes; the rest shows the usual single session
  await top(); await shotPage('player-one-card', 322); // a single open session: its card over the band
  await save('org-panel-head', await p.$('.orghead'));
  await p.selectOption('#evVenueType', 'outdoor'); await p.fill('#evFormats', '3v3 / 4v4'); await p.click('.chip[data-act="ev-open-preset"][data-p="mon"]'); await sleep(80);
  await save('org-session-form', await sub('Session'));
  await p.click('[data-act="ev-update"]'); await sleep(200);
  await save('org-announcement', await sub('Announcement'));
  // list: notice + Let go/Keep, add row
  await scrollTo('.note.warn', 0);
  await shotPage('org-list-leave-request');
  await p.click('[data-act="leave-decline"]'); await sleep(150);
  await p.fill('#addName', 'Dana'); await p.fill('#addEmail', 'dana@example.com');
  await scrollTo('#addName'); await shotPage('org-add-player');
  await p.click('[data-act="add-player"]'); await sleep(200);
  // payments: Niko brings cash (the organizer's own tick), Selin's request is open, Koray says he has paid
  const keyOf = name => p.evaluate(n => (window.__vb.S.vm.attendees.find(x => x.name === n) || {}).key || '', name);
  const nikoKey = await keyOf('Niko'), selinKey = await keyOf('Selin'); if (!nikoKey || !selinKey) throw new Error('Niko or Selin is not on the list');
  await p.click('input[data-act="cash-toggle"][data-key="' + nikoKey + '"]'); await sleep(200);
  await save('org-payments', await sub('Payments'));
  // the request in the list, and the same rows after "Approve"
  await scrollTo('section.bench'); await save('org-cash-request', await p.$('section.bench .list'));
  await p.click('[data-act="cash-approve"][data-key="' + selinKey + '"]'); await sleep(250);
  await scrollTo('section.bench'); await save('org-cash-approved', await p.$('section.bench .list'));
  await p.click('[data-act="claims-confirm"]'); await sleep(150);
  await p.click('[data-act="allpaid-ask"]'); await p.click('[data-act="allpaid-yes"]'); await sleep(200);
  // "Mark everyone paid" took Niko along; his money has not arrived, so the paid tick comes off again and he is down for cash as before
  await p.click('input[data-act="paid-toggle"][data-key="' + nikoKey + '"]'); await sleep(200);
  if (!(await p.$('input[data-act="cash-toggle"][data-key="' + nikoKey + '"]:checked'))) throw new Error('Niko should be down for cash again');
  // players page: levels, rules
  await p.click('.orgbtns [data-act="players-open"]'); await sleep(200); await top();
  await p.selectOption('.prow select[data-label="Koray"]', '6'); await sleep(250);
  await save('org-players', await p.$('.wrap > section.card'));
  await p.click('[data-act="players-tab"][data-t="rules"]'); await sleep(150);
  await addRule('Sara', 'sameCourt', 'Julia');
  await p.fill('#ruA', 'Nik'); await sleep(60);
  await save('org-rules', await p.$('.wrap > section.card'));
  await p.fill('#ruA', ''); await p.click('.backbar [data-act="players-close"]'); await sleep(150);
  // roster
  await p.click('[data-act="roster-open"]'); await sleep(150);
  await save('org-courts-step', await sub('Final roster'));
  await p.click('[data-act="roster-generate"]'); await sleep(250);
  await save('org-roster-editor', await sub('Final roster'));
  // a player being dragged onto another (mouse; the drag is called off afterwards, so the teams stay as generated)
  { await scrollTo('.courts'); const cs = await p.$$('.courts .team[data-team="0"] .chip[data-act="roster-chip"], .courts .team[data-team="3"] .chip[data-act="roster-chip"]'); const a = await cs[0].boundingBox(), b = await cs[cs.length - 1].boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(a.x + a.width / 2 + 8, a.y + a.height / 2 + 3, { steps: 2 }); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 6 }); await sleep(320); await killToast();
    const clip = await p.evaluate(() => { const a = document.querySelector('.courts').getBoundingClientRect(), b = document.querySelector('[data-drop="pool"]').getBoundingClientRect(); const y = Math.max(0, a.top - 10); return { x: 0, y, width: 390, height: Math.min(window.innerHeight, b.bottom + 10) - y }; });
    if (!(await p.$('.dnd-ghost')) || !(await p.$('.chip.dnd-over'))) throw new Error('the drag for the picture did not get going');
    await p.screenshot({ path: path.join(OUT, 'org-roster-drag.png'), clip }); console.log('shot', 'org-roster-drag');
    await p.keyboard.press('Escape'); await p.mouse.up(); await sleep(200); }
  await p.click('[data-act="ratings-toggle"]'); await sleep(120);
  await p.evaluate(() => { const el = document.querySelector('.rulesbox'); window.scrollTo(0, el.getBoundingClientRect().bottom + window.scrollY - 800); }); await sleep(150); await shotPage('org-ratings'); // the last levels and the rules of this list
  await p.click('[data-act="ratings-toggle"]'); await sleep(80);
  // rules that cannot all be kept: Ana with Jonas (example rule), Ana with Mia, but Jonas and Mia on different courts
  await p.click('[data-act="ratings-toggle"]'); await sleep(80); await p.click('[data-act="rules-open"]'); await sleep(150);
  await addRule('Ana', 'sameTeam', 'Mia'); await addRule('Jonas', 'diffCourt', 'Mia');
  await p.click('.backbar [data-act="players-close"]'); await sleep(150); await p.click('[data-act="ratings-toggle"]'); await sleep(80);
  await p.click('[data-act="roster-shuffle"]'); await sleep(250);
  await save('org-roster-broken', await sub('Final roster'));
  await p.click('[data-act="ratings-toggle"]'); await sleep(80); await p.click('[data-act="rules-open"]'); await sleep(150);
  for (const txt of ['Ana and Mia', 'Jonas and Mia']) { const rows = await p.$$('.rrow'); for (const r of rows) { if ((await r.textContent()).includes(txt)) { await (await r.$('[data-act="rule-remove"]')).click(); await sleep(200); break; } } }
  await p.click('.backbar [data-act="players-close"]'); await sleep(150); await p.click('[data-act="ratings-toggle"]'); await sleep(80);
  await p.click('[data-act="roster-shuffle"]'); await sleep(250);
  await p.click('[data-act="roster-preview"]'); await sleep(150);
  await save('org-roster-preview', await sub('Final roster'));
  await p.click('[data-act="roster-save"]'); await sleep(150); await p.click('[data-act="roster-close"]'); await sleep(120);
  await scrollTo('h2.sec', 0); await shotPage('everyone-final-roster');
  // the whole panel
  await save('org-panel-full', await p.$('.org'));
  // played
  await p.click('[data-act="done-ask"]'); await sleep(100);
  await save('org-mark-played', await sub('Session'));
  const boxes = await p.$$('input[data-act="noshow-sel"]'); if (boxes[3]) await boxes[3].click();
  await p.click('[data-act="done-yes"]'); await sleep(300);
  // Previous sessions: ticks, reopen, delete
  await p.click('[data-act="hist-toggle"]'); await sleep(150);
  const entries = await p.$$('details.hist[data-id]'); await (await entries[0].$('summary')).click(); await sleep(150);
  await p.evaluate(() => { const el = document.querySelector('details.hist[data-id][open]'); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70); }); await sleep(120);
  await save('org-after-played', await p.$('details.hist[data-id][open]'));
  await (await entries[0].$('summary')).click(); await sleep(100);
  if (await p.$('.hist.stats summary')) { await p.click('.hist.stats summary'); await sleep(300); }
  await scrollTo('.histlist'); await shotPage('org-history');
  // activity log
  await p.click('[data-act="log-open"]'); await sleep(300);
  await p.click('.chip[data-act="log-type"][data-t="org"]'); await sleep(100);
  await save('org-activity-log', await p.$('.wrap > section.card'));
  await p.click('[data-act="log-close"]'); await sleep(100);
  if (errs.length) { console.error('PAGE ERRORS', errs); process.exit(1); }
  await browser.close();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
