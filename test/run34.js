// Organizers and the level range of a session (build v31). Koray, 27 Nov 2026: "organizers should be able to join
// any event without the level restrictions. Slot restrictions still apply."
// The range keeps players out, as before. An organizer whose level is outside it (or not set) gets the usual join
// card with one line that says why, and joins like anyone else: a spot on the list while there is one, then the
// bench, then nothing; not before sign-ups open; to the back of the queue after leaving.
// Runs against the rules that are live (26 Nov 2026), which need no change for this: they have always let an
// organizer write any sign-up. A page of build v30 (live before this) is open next to the new one.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = process.env.OLD || '/home/claude/fbwork/v12/index.v30.html';   // the page that was live before
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const J = x => JSON.stringify(x);
// Three organizers (level 3, no level, level 1) and three players (8 fits, 2 does not, one without a level).
// Session A: levels 7 to 10, two spots and one bench place, open. Session B: the same range, opens in an hour.
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }; const A = day(2), B = day(3); window.__A = A; window.__B = B;
  const P = [['uOrg', 'Gürkan', 'organizer', { lvl: 3 }], ['uKor', 'Koray', 'koray', { surveyAt: new f.Timestamp(4) }], ['uSel', 'Selin', 'selin', { lvl: 1 }], ['uAna', 'Ana', 'ana', { lvl: 8 }], ['uCem', 'Cem', 'cem', { lvl: 2 }], ['uDia', 'Dia', 'dia', { surveyAt: new f.Timestamp(5) }]];
  P.forEach(([uid, name, mail]) => f.seedAccount(mail + '@example.com', { uid, name }));
  if (f.store.size) return;
  ['organizer', 'koray', 'selin'].forEach(m => f.seed('admins/' + m + '@example.com', {}));
  f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionIds: [A, B], currentSessionId: A, levelsConverted: true, pageUrl: 'https://example.com/v/' });
  const sess = (id, x) => f.seed('sessions/' + id, Object.assign({ date: id, time: '19:00', place: 'East61', capacity: 2, benchCap: 1, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: new f.Timestamp(Date.now() - 86400e3), minLevel: 7, maxLevel: 10, allowUnknown: false }, x));
  sess(A, {}); sess(B, { capacity: 6, benchCap: 2, opensAt: 'x', opensAtTs: new f.Timestamp(Date.now() + 3600e3) });
  P.forEach(([uid, name, mail, x], i) => { f.seed('players/' + uid, Object.assign({ name, email: mail + '@example.com', createdAt: new f.Timestamp(1 + i) }, x)); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
};
const mkPage = async (ctx, file) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(300); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); if (await page.$('[data-act="survey-later"]')) { await page.click('[data-act="survey-later"]'); await sleep(120); } };
(async () => {
  const p = path.join(__dirname, 'fb34.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const hasOld = fs.existsSync(OLD); const pOld = path.join(__dirname, 'fb34old.html'); if (hasOld) fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-GB' }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed);
  const pg = {}; for (const n of ['org', 'kor', 'sel', 'ana', 'cem', 'dia']) pg[n] = await mkPage(ctx, p);
  const old = await mkPage(ctx, hasOld ? pOld : p);   // Gürkan's other phone, which has not reloaded yet
  const A = await pg.org.evaluate(() => window.__A), B = await pg.org.evaluate(() => window.__B);
  const dump = () => pg.org.evaluate(() => window.__fake.dump());
  const denials = page => page.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  // the card a person joins with (or sees why not): heading, the line about the range, the warning, the button
  const card = page => page.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => !x.classList.contains('authcard')); if (!c) return null; const b = c.querySelector('button.btn.big');
    return { h: (c.querySelector('h3') || {}).textContent || '', lvfor: (c.querySelector('.lvfor') || {}).textContent || '', org: (c.querySelector('.lvorg') || {}).textContent || '', warn: (c.querySelector('.lvwarn') || {}).textContent || '', join: !!c.querySelector('[data-act="join"]'), btn: b ? b.textContent.trim() : '', off: b ? b.disabled : null, err: (c.querySelector('.note.bad') || {}).textContent || '', text: c.textContent }; });
  const tabs = page => page.$$eval('.tab[data-act="tab-select"]', els => els.map(e => ({ id: e.dataset.id, lock: (e.querySelector('.tme.lock') || {}).textContent || '', me: (e.querySelector('.tme:not(.lock)') || {}).textContent || '' })));
  const tab = async (page, id) => { await page.click('.tab[data-act="tab-select"][data-id="' + id + '"]'); await sleep(200); };
  const direct = (page, sid, uid, name) => page.evaluate(async ([sid, uid, name]) => { const fs = firebase.firestore(); try { await fs.collection('signups').doc(sid + '_' + uid).set({ sessionId: sid, name, uid, createdAt: firebase.firestore.FieldValue.serverTimestamp(), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); return 'written'; } catch (e) { return e.code; } }, [sid, uid, name]);
  const su = async (sid, uid) => (await dump())['signups/' + sid + '_' + uid];
  // who is where on session A, by the order of the server: [list names], [bench names]
  const order = () => pg.ana.evaluate(() => { const v = window.__vb.S.vms.get(window.__A); return { list: v.playing.map(p => p.name), bench: v.bench.map(p => p.name) }; });
  // an organizer takes someone off the list (a write through the rules, so every page hears of it)
  const takeOff = (uid) => pg.kor.evaluate(([k]) => firebase.firestore().collection('signups').doc(k).update({ status: 'left', leftAt: firebase.firestore.FieldValue.serverTimestamp() }).then(() => 'ok', e => e.code), [A + '_' + uid]);

  if (hasOld) await google(old, 'organizer@example.com', 'Gürkan');
  await google(pg.org, 'organizer@example.com', 'Gürkan'); await google(pg.kor, 'koray@example.com', 'Koray'); await google(pg.sel, 'selin@example.com', 'Selin');
  await google(pg.ana, 'ana@example.com', 'Ana'); await google(pg.cem, 'cem@example.com', 'Cem'); await google(pg.dia, 'dia@example.com', 'Dia');
  const who = await Promise.all(['org', 'kor', 'sel', 'cem'].map(n => pg[n].evaluate(() => ({ org: !!(window.__vb.S.data.user && window.__vb.S.data.user.isAdmin), lv: window.__vb.lvlOf(window.__vb.S.data.profile) }))));
  check('the people: Gürkan (organizer, level 3), Koray (organizer, no level), Selin (organizer, level 1), Cem (player, level 2); session A is for levels 7 to 10', J(who) === J([{ org: true, lv: 3 }, { org: true, lv: 0 }, { org: true, lv: 1 }, { org: false, lv: 2 }]), who);

  // ---- 1. what each of them sees before anyone has joined
  let c = await card(pg.org); let t = await tabs(pg.org);
  check('organizer, level outside the range: the usual join card ("Join this session", 2 spots left) with the Join button, no warning', c.h === 'Join this session' && /2 spots left/.test(c.text) && c.join && c.btn === 'Join as Gürkan' && !c.warn, c);
  check('… the card still says who the session is for, and adds one line: "As an organizer you can join anyway."', /Levels 7–10/.test(c.lvfor) && /Only for players in this range\./.test(c.lvfor) && c.org === 'As an organizer you can join anyway.', c);
  check('… and neither session card at the top says "Not for your level": they name the range, as for a player who fits', t.length === 2 && t.every(x => x.lock === 'Levels 7–10 · Advanced'), t);
  c = await card(pg.kor);
  check('organizer without a level: the same (no "Your level is not set yet", no questions to answer first)', c.h === 'Join this session' && c.join && c.btn === 'Join as Koray' && !c.warn && c.org === 'As an organizer you can join anyway.' && (await tabs(pg.kor)).every(x => x.lock === 'Levels 7–10 · Advanced'), c);
  c = await card(pg.cem); t = await tabs(pg.cem);
  check('a player outside the range: as before. "Not for your level", the warning with both levels, no Join button, no line about organizers', c.h === 'Not for your level' && !c.join && /not open to your level/.test(c.warn) && /your level is 2/.test(c.warn) && !c.org && t.every(x => x.lock === 'Not for your level'), [c, t]);
  c = await card(pg.dia);
  check('a player without a level: as before. "Your level is not set yet", no Join button', c.h === 'Your level is not set yet' && !c.join && /your level has not been set/.test(c.warn) && !c.org, c);
  c = await card(pg.ana);
  check('a player inside the range: the Join button, and no line about organizers', c.h === 'Join this session' && c.join && !c.org && !c.warn, c);
  check('the rules still refuse a player outside the range who writes past the page (Cem, Dia)', (await direct(pg.cem, A, 'uCem', 'Cem')) === 'permission-denied' && (await direct(pg.dia, A, 'uDia', 'Dia')) === 'permission-denied' && !(await su(A, 'uCem')) && !(await su(A, 'uDia')));
  if (hasOld) { c = await card(old); check('a phone that still runs build v30 ' + (await old.evaluate(() => (document.body.textContent.match(/\(v\d+\)/) || [''])[0])) + ': the organizer sees the old block there until the page reloads', c.h === 'Not for your level' && !c.join && /\(v30\)/.test(await old.textContent('body')), c); }

  // ---- 2. an organizer joins: a spot on the list, like anyone
  await pg.org.click('[data-act="join"]'); await sleep(450);
  let s = await su(A, 'uOrg'); let lg = (await logs('join')).filter(e => e.uid === 'uOrg');
  check('Gürkan (level 3) joins the session for levels 7 to 10: his own entry, written by himself, accepted by the rules', s && s.status === 'active' && s.addedBy === 'self' && s.name === 'Gürkan' && s.uid === 'uOrg' && s.paid === false && (await denials(pg.org)).length === 0, [s, await denials(pg.org)]);
  check('… logged as a join of his, and he is number 1 of 2', lg.length === 1 && lg[0].sessionId === A && lg[0].by === 'uOrg' && J(await order()) === J({ list: ['Gürkan'], bench: [] }) && /You're in/.test((await card(pg.org)).text), [lg, await order()]);
  check('… the list marks him for organizers as outside the range (level 3), like anyone who is on it and outside', (await pg.kor.$$eval('.row', els => els.map(e => e.querySelector('.n').textContent.trim() + ':' + [...e.querySelectorAll('.pill.warn')].map(x => x.textContent).join('/')))).join('|') === 'Gürkan:level 3', await pg.kor.$$eval('.row', els => els.map(e => e.textContent.trim().slice(0, 60))));
  if (hasOld) check('… and his other phone (build v30) shows him on the list too: the entry has the form it always had', /You're in/.test((await card(old)).text) && old.__errs.length === 0, (await card(old)).text.slice(0, 120));

  // ---- 3. slots: the list has two spots, the bench one. They count for organizers as for everyone.
  await pg.ana.click('[data-act="join"]'); await sleep(450);
  check('Ana (level 8) takes the second spot: the list is full', J(await order()) === J({ list: ['Gürkan', 'Ana'], bench: [] }), await order());
  c = await card(pg.kor);
  check('Koray (organizer) now sees what everyone sees: "Full · join the bench", he would be B1, the button reads "Put me on the bench"', c.h === 'Full · join the bench' && /You'll be B1/.test(c.text) && c.join && c.btn === 'Put me on the bench' && c.org === 'As an organizer you can join anyway.', c);
  await pg.kor.click('[data-act="join"]'); await sleep(450);
  check('he joins and is on the bench, not on the list: no spot is made for an organizer', (await su(A, 'uKor')).status === 'active' && J(await order()) === J({ list: ['Gürkan', 'Ana'], bench: ['Koray'] }) && (await denials(pg.kor)).length === 0, [await order(), await denials(pg.kor)]);
  c = await card(pg.sel); t = await tabs(pg.sel);
  check('Selin (organizer, level 1): list and bench are full, so there is no way in for her either. "Full · the bench is full too", the button is off', c.h === 'Full · the bench is full too' && !c.join && c.btn === 'The list is full' && c.off === true && !c.warn, c);
  await pg.sel.evaluate(() => window.__vb.actions.join()); await sleep(350); c = await card(pg.sel);
  check('… asking the page anyway: "The list is full, including the bench." and nothing is written', /The list is full, including the bench\./.test(c.err) && !(await su(A, 'uSel')) && J(await order()) === J({ list: ['Gürkan', 'Ana'], bench: ['Koray'] }), [c.err, await order()]);
  // a spot frees up: everyone moves up by the order of joining, organizer or not
  const off1 = await takeOff('uAna'); await sleep(450);
  check('Ana is taken off the list: Koray moves up from the bench to spot 2', off1 === 'ok' && J(await order()) === J({ list: ['Gürkan', 'Koray'], bench: [] }), [off1, await order()]);
  c = await card(pg.sel);
  check('… and Selin can take the bench place that is free now', c.h === 'Full · join the bench' && c.join && c.btn === 'Put me on the bench', c);
  await pg.sel.click('[data-act="join"]'); await sleep(450);
  check('she joins: bench B1', (await su(A, 'uSel')).status === 'active' && J(await order()) === J({ list: ['Gürkan', 'Koray'], bench: ['Selin'] }) && (await denials(pg.sel)).length === 0, await order());

  // ---- 4. back of the queue after leaving
  const off2 = await takeOff('uOrg'); await sleep(450);
  c = await card(pg.org);
  check('Gürkan is off the list: Selin moves up; for him the list is full again and the bench is open', off2 === 'ok' && J(await order()) === J({ list: ['Koray', 'Selin'], bench: [] }) && c.h === 'Full · join the bench' && c.btn === 'Put me on the bench', [off2, await order(), c]);
  await pg.org.click('[data-act="join"]'); await sleep(450); s = await su(A, 'uOrg');
  check('he joins again: to the back of the queue (bench B1), logged as a rejoin, accepted by the rules', s.status === 'active' && J(await order()) === J({ list: ['Koray', 'Selin'], bench: ['Gürkan'] }) && (await logs('rejoin')).filter(e => e.uid === 'uOrg').length === 1 && (await denials(pg.org)).length === 0, [s, await order(), await denials(pg.org)]);

  // ---- 5. the opening time counts for organizers as well
  await tab(pg.sel, B); c = await card(pg.sel);
  check('session B (same range) opens in an hour: an organizer sees "Not open yet" and the button that waits, like everyone', c.h === 'Not open yet' && !c.join && c.btn === 'Join button appears when it opens' && c.off === true && !c.warn, c);
  await pg.sel.evaluate(() => window.__vb.actions.join()); await sleep(300);
  check('… asking the page anyway writes nothing', !(await su(B, 'uSel')) && (await denials(pg.sel)).length === 0);
  await tab(pg.cem, B); c = await card(pg.cem);
  check('… while a player outside the range reads "Not for your level" there, as before', c.h === 'Not for your level' && !c.join, c);

  // ---- 6. where the range is set, the form says it
  await tab(pg.org, A);
  const sum = await pg.org.textContent('#lvSummary');
  check('the session form: "Levels 7–10 · Advanced can join … Organizers can always join, and you can still add anyone yourself with "Add to list"."', /Levels 7–10 · Advanced can join\. Players whose level is not set yet cannot\. Organizers can always join, and you can still add anyone yourself with "Add to list"\./.test(sum), sum);
  check('… and it still lists who is on the list but outside the range (the organizers, here)', /Koray \(unknown\)/.test(await pg.org.textContent('#lvOutside')) && /Selin \(1\)/.test(await pg.org.textContent('#lvOutside')) && /Gürkan \(3\)/.test(await pg.org.textContent('#lvOutside')), await pg.org.textContent('#lvOutside').catch(() => null));

  // ---- 7. Turkish
  await tab(pg.sel, B); await pg.sel.click('.lang .lg[data-l="tr"]'); await sleep(250); c = await card(pg.sel);
  check('Turkish: "Organizatör olarak yine de katılabilirsin."', c.org === 'Organizatör olarak yine de katılabilirsin.' && /Yalnızca bu aralıktaki oyuncular için\./.test(c.lvfor), c);
  await tab(pg.org, A); await pg.org.click('.lang .lg[data-l="tr"]'); await sleep(250);
  check('Turkish: the form says "Organizatörler her zaman katılabilir"', /Organizatörler her zaman katılabilir; "Listeye ekle" ile yine de istediğin kişiyi kendin ekleyebilirsin\./.test(await pg.org.textContent('#lvSummary')), await pg.org.textContent('#lvSummary'));

  // ---- 8. nothing else was written, nobody was refused
  const d = await dump(); const sus = Object.keys(d).filter(k => k.startsWith('signups/')).map(k => k.split('/')[1] + ':' + d[k].status + ':' + d[k].addedBy).sort();
  check('the sign-ups in the end: Ana left, three organizers on session A, nobody on session B', J(sus) === J([A + '_uAna:left:self', A + '_uKor:active:self', A + '_uOrg:active:self', A + '_uSel:active:self'].sort()), sus);
  check('the sessions are untouched (range, sizes, state)', d['sessions/' + A].minLevel === 7 && d['sessions/' + A].maxLevel === 10 && d['sessions/' + A].capacity === 2 && d['sessions/' + A].benchCap === 1 && d['sessions/' + A].status === 'open' && d['sessions/' + B].capacity === 6);
  const den = [].concat(await denials(pg.org), await denials(pg.kor), await denials(pg.sel), await denials(pg.ana));
  check('no write of an organizer or of Ana was refused; no page errors', den.length === 0 && Object.values(pg).every(x => x.__errs.length === 0) && old.__errs.length === 0, [den, Object.values(pg).map(x => x.__errs)]);
  await ctx.close();

  // ---- 9. the demo page: the demo organizer has no level
  {
    const dctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-GB' }); const page = await dctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
    await page.goto('file://' + SRC); await sleep(500); await page.click('[data-act="org-open"]'); await sleep(80); await page.click('[data-act="org-demo"]'); await sleep(300);
    // limit the open demo session to Advanced 7–10
    await page.click('.lvfield .chip[data-lo="7"]'); await sleep(150); await page.click('[data-act="ev-update"]'); await sleep(400);
    const before = await page.evaluate(() => { const v = window.__vb.S.vm; return { n: v.attendees.length, cap: v.capacity, bench: v.bench.length, range: window.__vb.rangeText(window.__vb.levelRange(v.event)) }; });
    c = await card(page);
    check('demo: the session is limited to ' + before.range + '; the demo organizer (no level) gets the join card with the line for organizers, not a warning', /Levels 7–10/.test(before.range) && c.join && !c.warn && c.org === 'As an organizer you can join anyway.' && !/not set yet/.test(c.h), [before, c]);
    await page.click('[data-act="join"]'); await sleep(400);
    const after = await page.evaluate(() => { const v = window.__vb.S.vm; return { list: v.playing.map(p => p.name), bench: v.bench.map(p => p.name), cap: v.capacity }; });
    check('demo: joining puts "Organizer" where the next person goes (' + (before.n >= before.cap ? 'the bench: the list was full' : 'the list') + ')', (before.n >= before.cap ? after.bench.includes('Organizer') && !after.list.includes('Organizer') : after.list.includes('Organizer')) && after.list.length <= after.cap && errs.length === 0, [before, after, errs]);
    await dctx.close();
  }

  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'ALL OK')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
