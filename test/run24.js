// Levels (build v27): the scale is 1 to 10 in three bands plus Unknown, and only organizers set it.
// Registration no longer asks for a level, the player sees the own level on the main page, organizers edit every
// account on the Players page, and the old self-chosen 1-5 levels are converted once (1→1, 2→3, 3→5, 4→7, 5→9)
// without touching the stored old value. Runs against the rules port (v27), plus two cross-version checks:
// the new page with the rules that are live today (v21) and the live page (v26) with the new rules.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = '/home/claude/fbwork/v12/index.v26.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const id = d.toISOString().slice(0, 10); window.__sid = id;
  f.seedAccount('organizer@example.com', { uid: 'uOrg', name: 'Gürkan' }); f.seedAccount('ana@example.com', { uid: 'uAna', name: 'Ana' }); f.seedAccount('newbie@example.com', { uid: 'uNew', name: 'Newbie' });
  if (f.store.size) return; // a second page of the same context: the data is already there
  f.seed('admins/organizer@example.com', {}); f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionId: id });
  f.seed('sessions/' + id, { date: id, time: '19:00', place: 'X', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(d.getTime()), duration: 120, roster: null, summary: null, playedAt: null });
  const P = [['uOrg', 'Gürkan', { level: 4 }], ['uAna', 'Ana', { level: 3 }], ['uBen', 'Ben', { level: 5 }], ['uCem', 'Çem Öz', { level: 1, nameKey: 'cem oz' }], ['uDia', 'Dia', { level: 2, lvl: 8 }], ['uEve', 'Eve', {}], ['uFay', 'Fay', { level: 4 }]];
  P.forEach(([uid, name, x], i) => { f.seed('players/' + uid, Object.assign({ name, email: uid.slice(1).toLowerCase() + '@example.com', createdAt: new f.Timestamp(1 + i) }, x)); f.seed('names/' + (x.nameKey || name.toLowerCase()), { uid, name }); });
  ['uAna', 'uBen', 'uDia'].forEach((uid, i) => { const name = P.find(p => p[0] === uid)[1]; f.seed('signups/' + id + '_' + uid, { sessionId: id, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }); });
  f.seed('signups/hand1', { sessionId: id, name: 'Handy', uid: 'uOrg', createdAt: new f.Timestamp(1010), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'organizer' });
  f.seed('ratings/handy', { name: 'Handy', r: 4 });
};
const mkPage = async (ctx) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; return page; };
const googleRaw = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); };
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const p = path.join(__dirname, 'fb24.html'); fs.writeFileSync(p, html.replace(EMPTY, CFG));
  const pOld = path.join(__dirname, 'fb24old.html'); fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async (ver, channel) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(([v, c]) => { if (v) window.__rulesVersion = v; window.__fakeChannel = c; }, [ver, channel]); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed); return ctx; };
  const ctx = await newCtx('', 'a');
  const page = await mkPage(ctx); await page.goto('file://' + p); await sleep(300);
  const page2 = await mkPage(ctx); await page2.goto('file://' + p); await sleep(300); // a second device, open from the start so it sees every change
  const dump = () => page.evaluate(() => window.__fake.dump());
  const denials = () => page.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const sid = await page.evaluate(() => window.__sid);

  // ---- 1. registration without a level
  await page.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100);
  check('sign-up form has no level picker and announces the 10 questions', !(await page.$('.lvl')) && !(await page.$('.levels')) && /10 short questions/i.test(await page.textContent('.authcard')));
  await page.fill('#auName', 'Zoe New'); await page.fill('#auEmail', 'zoe@example.com'); await page.fill('#auPass', 'secret1'); await page.click('[data-act="auth-register"]'); await sleep(500); await SV(page);
  let d = await dump(); const zoeUid = Object.keys(d).filter(k => k.startsWith('players/')).map(k => [k, d[k]]).find(([k, v]) => v.name === 'Zoe New');
  check('account created: no old-style level; the questionnaire (20 points) gave lvl 5', !!zoeUid && !('level' in zoeUid[1]) && zoeUid[1].lvl === 5 && !!zoeUid[1].surveyAt && d['names/zoe new'].uid === zoeUid[0].split('/')[1], zoeUid);
  check('registration is logged without a level', (await logs('register')).some(e => e.name === 'Zoe New' && e.detail === ''), await logs('register'));
  check('main page shows "Your level 5 · Experienced"', /Your level/.test(await page.textContent('.mylevel')) && /5 · Experienced/.test(await page.textContent('.mylevel .pill')) && !(await page.$('.mylevel [data-act="survey-open"]')), await page.textContent('.mylevel').catch(() => null));
  check('no refusals so far', (await denials()).length === 0, await denials());
  // a player cannot give themselves a level
  const selfSet = await page.evaluate(async (uid) => { try { await firebase.firestore().collection('players').doc(uid).update({ lvl: 9 }); return 'written'; } catch (e) { return e.code; } }, zoeUid[0].split('/')[1]);
  check('a player cannot change the own lvl afterwards (refused by the rules)', selfSet === 'permission-denied' && (await dump())[zoeUid[0]].lvl === 5, selfSet);
  // joining an event without level limits works with an unknown level
  await page.click('[data-act="join"]'); await sleep(400);
  check('joining an event that is open to everyone works', !!(await dump())['signups/' + sid + '_' + zoeUid[0].split('/')[1]] && /You're in/.test(await page.textContent('.card')), await denials());
  await page.click('[data-act="account-open"]'); await sleep(150);
  check('account page: Level 5 · Experienced · an organizer can change it; no picker', /Level:\s*5 · Experienced/.test(await page.textContent('.authcard')) && /an organizer can change it/.test(await page.textContent('.authcard')) && !(await page.$('.lvl')));
  await page.click('[data-act="account-close"]'); await sleep(80); await page.click('[data-act="logout"]'); await sleep(250);

  // ---- 2. Google sign-in: the profile step has no level picker either
  await google(page, 'newbie@example.com', 'Newbie');
  check('profile step (Google): name only', !!(await page.$('[data-act="profile-save"]')) && !(await page.$('.lvl')) && (await page.inputValue('#pfName')) === 'Newbie');
  await page.click('[data-act="profile-save"]'); await sleep(400); await SV(page);
  d = await dump(); check('profile saved; the questionnaire gave lvl 5, no old-style level', d['players/uNew'] && d['players/uNew'].name === 'Newbie' && !('level' in d['players/uNew']) && d['players/uNew'].lvl === 5, d['players/uNew']);
  await page.click('[data-act="logout"]'); await sleep(250);

  // ---- 3. organizer: Players page
  await googleRaw(page, 'organizer@example.com', 'Gürkan');
  check('organizer without a level: the questions show with "Not now"', !!(await page.$('.svcard [data-act="survey-skip"]'))); await page.click('[data-act="survey-skip"]'); await sleep(200);
  check('organizer sees the own level strip too (unknown until converted)', /Unknown/.test(await page.textContent('.mylevel .pill')));
  const pb = await page.textContent('[data-act="players-open"]');
  check('organizer header: Players button with the number of unknown levels', /Players · 6 unknown/.test(pb), pb);
  check('organizer panel: hint that 5 players still have an old level', /5 players still have a level on the old 1–5 scale/.test(await page.textContent('.org')), (await page.textContent('.org')).slice(0, 300));
  await page.click('.orgbtns [data-act="players-open"]'); await sleep(150);
  const rows = () => page.$$eval('.prow', els => els.map(e => ({ name: e.querySelector('.n').textContent, email: (e.querySelector('.e') || {}).textContent || '', hint: (e.querySelector('.t') || {}).textContent || '', val: e.querySelector('select').value })));
  let r = await rows();
  check('Players page lists all 9 accounts by name', r.length === 9 && r.map(x => x.name).join(',') === 'Ana,Ben,Çem Öz,Dia,Eve,Fay,Gürkan,Newbie,Zoe New', r.map(x => x.name));
  check('levels: Dia 8, the two new players 5 from the questions, the other six Unknown; hints for the old pick and for the answers', r.find(x => x.name === 'Dia').val === '8' && r.find(x => x.name === 'Zoe New').val === '5' && r.find(x => x.name === 'Newbie').val === '5' && r.filter(x => x.val === '0').length === 6 && /picked 3 of 5/.test(r.find(x => x.name === 'Ana').hint) && r.find(x => x.name === 'Eve').hint === '' && r.find(x => x.name === 'Dia').hint === '' && /answered the level questions/.test(r.find(x => x.name === 'Zoe New').hint), r);
  const chips = await page.$$eval('.chip[data-act="players-filter"]', els => els.map(e => e.textContent.trim()));
  check('filter chips with counts', chips.join('|') === 'Everyone 9|Unknown 6|Basics 1–2 0|Developing 3–4 0|Experienced 5–6 2|Advanced 7–10 1', chips);
  check('level select offers Unknown and 1 to 10 in four groups', (await page.$$eval('.prow select >> nth=0 >> option', els => els.map(e => e.value).join(','))) === '0,1,2,3,4,5,6,7,8,9,10' && (await page.$$eval('.prow select >> nth=0 >> optgroup', els => els.map(e => e.label).join(','))) === 'Basics,Developing,Experienced,Advanced');
  // search: accent-insensitive, also by email
  await page.fill('#plQ', 'cem'); await sleep(100); r = await rows();
  check('search "cem" finds Çem Öz', r.length === 1 && r[0].name === 'Çem Öz', r);
  check('search field keeps the focus and the text while the list re-renders', (await page.evaluate(() => document.activeElement && document.activeElement.id)) === 'plQ' && (await page.inputValue('#plQ')) === 'cem');
  await page.fill('#plQ', 'fay@'); await sleep(100); r = await rows(); check('search by email', r.length === 1 && r[0].name === 'Fay', r);
  await page.fill('#plQ', 'zzz'); await sleep(100); check('no match: "Nobody matches."', /Nobody matches/.test(await page.textContent('.card')));
  await page.fill('#plQ', ''); await sleep(100);

  // ---- 4. set a level, set it back to unknown
  const setLevel = async (name, v) => { await page.selectOption('.prow select[data-label="' + name + '"]', String(v)); await sleep(350); };
  await setLevel('Eve', 6); d = await dump();
  check('Eve → 6: stored as lvl 6, no old level added', d['players/uEve'].lvl === 6 && !('level' in d['players/uEve']), d['players/uEve']);
  check('logged as level change "Unknown → 6 · Experienced"', (await logs('level')).some(e => e.name === 'Eve' && e.uid === 'uEve' && e.detail === 'Unknown → 6 · Experienced'), await logs('level'));
  check('toast names the player and the level', /Eve: level 6 · Experienced/.test(await page.textContent('#vb-toast').catch(() => '')), await page.textContent('#vb-toast').catch(() => ''));
  await setLevel('Ana', 10); d = await dump();
  check('Ana → 10: lvl 10, the old level 3 stays stored', d['players/uAna'].lvl === 10 && d['players/uAna'].level === 3, d['players/uAna']);
  await setLevel('Eve', 0); d = await dump();
  check('Eve → Unknown: the lvl field is removed', !('lvl' in d['players/uEve']) && (await logs('level')).some(e => e.name === 'Eve' && e.detail === '6 · Experienced → Unknown'), d['players/uEve']);
  await page.click('.chip[data-act="players-filter"][data-f="Advanced"]'); await sleep(100); r = await rows();
  check('filter Advanced shows Ana (10) and Dia (8)', r.map(x => x.name).join(',') === 'Ana,Dia', r);
  await page.click('.chip[data-act="players-filter"][data-f="all"]'); await sleep(100);

  // ---- 5. a second device: the player sees the own level live
  await google(page2, 'ana@example.com', 'Ana');
  check('Ana (other device) sees "Your level 10 · Advanced" on the main page', /10 · Advanced/.test(await page2.textContent('.mylevel .pill')) && !/organizer sets it/i.test(await page2.textContent('.mylevel')), await page2.textContent('.mylevel').catch(() => null));
  await setLevel('Ana', 4); await sleep(200);
  check('…and it changes by itself when the organizer edits it (4 · Developing)', /4 · Developing/.test(await page2.textContent('.mylevel .pill')), await page2.textContent('.mylevel').catch(() => null));
  await page2.click('[data-act="account-open"]'); await sleep(150);
  check('account page: "Level: 4 · Developing · an organizer can change it"', /Level:\s*4 · Developing/.test(await page2.textContent('.authcard')) && /an organizer can change it/.test(await page2.textContent('.authcard')));
  check('a player has no Players button and cannot open the page', !(await page2.$('[data-act="players-open"]')) && (await page2.evaluate(() => { window.__vb.S.ui.playersOpen = true; window.__vb.S.lastHTML = ''; window.__vb.render(); return !document.querySelector('.prow'); })));
  await page2.evaluate(() => { window.__vb.S.ui.playersOpen = false; });

  // ---- 6. one-time conversion of the old levels
  d = await dump(); const before = JSON.parse(JSON.stringify(d));
  check('conversion offer lists the 4 players that still have only an old level', /4 players have a level on the old 1–5 scale/.test(await page.textContent('.card .note.warn')), await page.textContent('.card .note.warn').catch(() => null));
  await page.click('[data-act="levels-convert-ask"]'); await sleep(100);
  check('asks for confirmation first', !!(await page.$('[data-act="levels-convert-yes"]')) && /Yes, convert 4/.test(await page.textContent('[data-act="levels-convert-yes"]')));
  await page.click('[data-act="levels-convert-no"]'); await sleep(80); check('cancel changes nothing', JSON.stringify(await dump()) === JSON.stringify(before));
  await page.click('[data-act="levels-convert-ask"]'); await sleep(80); await page.click('[data-act="levels-convert-yes"]'); await sleep(900);
  d = await dump();
  check('converted: Gürkan 4→7, Ben 5→9, Çem 1→1, Fay 4→7', d['players/uOrg'].lvl === 7 && d['players/uBen'].lvl === 9 && d['players/uCem'].lvl === 1 && d['players/uFay'].lvl === 7, [d['players/uOrg'], d['players/uBen'], d['players/uCem'], d['players/uFay']]);
  check('levels set by hand are not touched (Ana stays 4, Dia stays 8), unknown stays unknown', d['players/uAna'].lvl === 4 && d['players/uDia'].lvl === 8 && !('lvl' in d['players/uEve']) && d['players/uNew'].lvl === 5);
  check('the old values are all still stored as they were', ['uOrg', 'uAna', 'uBen', 'uCem', 'uDia', 'uFay'].every(u => d['players/' + u].level === before['players/' + u].level) && ['uOrg', 'uAna', 'uBen', 'uCem', 'uDia', 'uEve', 'uFay'].every(u => d['players/' + u].name === before['players/' + u].name && d['players/' + u].email === before['players/' + u].email));
  check('config remembers the conversion; one log line', d['config/app'].levelsConverted === true && (await logs('levels-convert')).length === 1 && /4 players/.test((await logs('levels-convert'))[0].detail), [d['config/app'], await logs('levels-convert')]);
  check('the offer is gone, counts updated', !(await page.$('[data-act="levels-convert-ask"]')) && (await page.$$eval('.chip[data-act="players-filter"]', els => els.map(e => e.textContent.trim()).join('|'))) === 'Everyone 9|Unknown 1|Basics 1–2 1|Developing 3–4 1|Experienced 5–6 2|Advanced 7–10 4');
  check('nothing was deleted: same documents as before plus log lines', Object.keys(before).every(k => k in d) && Object.keys(d).filter(k => !(k in before)).every(k => k.startsWith('log/')));
  await page.click('.backbar [data-act="players-close"]'); await sleep(120);
  check('back on the list; the old-level hint in the organizer panel is gone', !(await page.$('.prow')) && !/old 1–5 scale/.test(await page.textContent('.org')) && /Players · 1 unknown/.test(await page.textContent('.orgbtns')));
  check('own level strip of the organizer now 7 · Advanced', /7 · Advanced/.test(await page.textContent('.mylevel .pill')));

  // ---- 7. roster panel: levels 1-10, hand-added people keep their own rating document
  await page.click('[data-act="roster-open"]'); await sleep(150);
  if (await page.$('[data-act="roster-generate"]')) { await page.click('[data-act="roster-generate"]'); await sleep(200); }
  await page.click('[data-act="ratings-toggle"]'); await sleep(150);
  const rl = () => page.$$eval('.rating', els => els.map(e => ({ name: e.querySelector('.rn').childNodes[0].textContent.trim(), band: e.querySelector('.rn .muted').textContent, sel: (e.querySelector('.chip.sel') || {}).textContent || '', n: e.querySelectorAll('.chip').length })));
  let rr = await rl();
  check('ratings panel: ten chips per player, current level selected (Ana 4, Ben 9, Dia 8, Zoe 5 from the questions)', rr.every(x => x.n === 10) && rr.find(x => x.name === 'Ana').sel === '4' && rr.find(x => x.name === 'Ben').sel === '9' && rr.find(x => x.name === 'Dia').sel === '8' && rr.find(x => x.name === 'Zoe New').sel === '5' && rr.find(x => x.name === 'Zoe New').band === 'Experienced', rr);
  check('hand-added Handy: old rating 4 shows as 7 (Advanced)', rr.find(x => x.name === 'Handy').sel === '7' && rr.find(x => x.name === 'Handy').band === 'Advanced', rr.find(x => x.name === 'Handy'));
  await page.click('.rating .chip[data-label="Handy"][data-n="6"]'); await sleep(350); d = await dump();
  check('Handy → 6: stored as r10 next to the old r', d['ratings/handy'].r10 === 6 && d['ratings/handy'].r === 4 && d['ratings/handy'].name === 'Handy', d['ratings/handy']);
  await page.click('.rating .chip[data-label="Zoe New"][data-n="2"]'); await sleep(350); d = await dump();
  check('Zoe New → 2 from the roster panel: lvl 2 on the profile', d[zoeUid[0]].lvl === 2, d[zoeUid[0]]);
  await page.click('.rating .chip[data-label="Zoe New"][data-n="2"]'); await sleep(350); d = await dump();
  check('tapping the current level again sets it back to Unknown', !('lvl' in d[zoeUid[0]]), d[zoeUid[0]]);
  const st = await page.evaluate(() => window.__fake.ruleStats);
  check('rule look-ups stay within the limits (10 per write, 20 per batch)', st.overLimit.length === 0 && st.maxPerBatch <= 20, st);
  check('only the one expected refusal (the player\'s own lvl)', (await denials()).length === 1, await denials());
  check('no page errors', page.__errs.length === 0 && page2.__errs.length === 0, [page.__errs, page2.__errs]);
  await ctx.close();

  // ---- 8. new page, rules as published today (v27): everything works except saving the answer to the level questions
  const ctxB = await newCtx('v27', 'b'); const pb1 = await mkPage(ctxB); await pb1.goto('file://' + p); await sleep(300);
  await pb1.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100);
  await pb1.fill('#auName', 'Old Rules'); await pb1.fill('#auEmail', 'oldrules@example.com'); await pb1.fill('#auPass', 'secret1'); await pb1.click('[data-act="auth-register"]'); await sleep(600); await SV(pb1, 2, { stay: true });
  const dB = await pb1.evaluate(() => window.__fake.dump()); const orl = Object.keys(dB).filter(k => k.startsWith('players/')).map(k => dB[k]).find(v => v.name === 'Old Rules');
  check('rules of today (v27): the sign-up works; the level answer is refused and nothing is half-written', !!orl && !('lvl' in orl) && !('surveyAt' in orl) && !!dB['names/old rules'] && !Object.keys(dB).some(k => k.startsWith('log/') && dB[k].type === 'level-self'), orl);
  check('…and the page says why and lets the player continue', /newer than the database rules/.test(await pb1.textContent('.svcard .note.bad')) && !!(await pb1.$('.svcard [data-act="survey-skip"]')), await pb1.textContent('.svcard .note.bad').catch(() => null));
  await pb1.click('.svcard [data-act="survey-skip"]'); await sleep(200);
  await pb1.click('[data-act="logout"]'); await sleep(200);
  await google(pb1, 'organizer@example.com', 'Gürkan'); await pb1.click('.orgbtns [data-act="players-open"]'); await sleep(150);
  await pb1.selectOption('.prow select[data-label="Eve"]', '5'); await sleep(400);
  const dB2 = await pb1.evaluate(() => window.__fake.dump());
  check('rules of today (v27): an organizer sets a level as before', dB2['players/uEve'].lvl === 5 && (await pb1.inputValue('.prow select[data-label="Eve"]')) === '5', dB2['players/uEve']);
  check('no page errors (rules of today)', pb1.__errs.length === 0, pb1.__errs);
  await ctxB.close();

  // ---- 9. the live page (v26) with the new rules: registration with a level and the 1-5 chips still work
  const ctxC = await newCtx('v28', 'c'); const pc = await mkPage(ctxC); await pc.goto('file://' + pOld); await sleep(300);
  await pc.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100);
  await pc.fill('#auName', 'Still Old'); await pc.fill('#auEmail', 'stillold@example.com'); await pc.fill('#auPass', 'secret1'); await pc.click('.lvl[data-n="4"]'); await pc.click('[data-act="auth-register"]'); await sleep(600); await SV(pc);
  let dC = await pc.evaluate(() => window.__fake.dump()); const so = Object.keys(dC).filter(k => k.startsWith('players/')).map(k => dC[k]).find(v => v.name === 'Still Old');
  check('v26 page + new rules: sign-up with a self-chosen level still works', !!so && so.level === 4 && !('lvl' in so), so);
  await pc.click('[data-act="join"]'); await sleep(400); dC = await pc.evaluate(() => window.__fake.dump());
  check('v26 page + new rules: joining works', Object.keys(dC).some(k => k.startsWith('signups/') && dC[k].name === 'Still Old' && dC[k].status === 'active'), await pc.evaluate(() => window.__fake.denials));
  await pc.click('[data-act="logout"]'); await sleep(200);
  await google(pc, 'organizer@example.com', 'Gürkan'); await pc.click('[data-act="roster-open"]'); await sleep(150);
  if (await pc.$('[data-act="roster-generate"]')) { await pc.click('[data-act="roster-generate"]'); await sleep(200); }
  await pc.click('[data-act="ratings-toggle"]'); await sleep(150); await pc.click('.rating .chip[data-label="Ben"][data-n="2"]'); await sleep(350);
  dC = await pc.evaluate(() => window.__fake.dump());
  check('v26 page + new rules: the organizer can still change an old level (Ben 5 → 2)', dC['players/uBen'].level === 2, dC['players/uBen']);
  check('v26 page + new rules: no refusals, no page errors', ((await pc.evaluate(() => window.__fake.denials)) || []).length === 0 && pc.__errs.length === 0, [await pc.evaluate(() => window.__fake.denials), pc.__errs]);
  await ctxC.close();
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all level checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
