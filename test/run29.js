// Edge cases of build v27: two organizers working at the same moment, writes that fail, session states by the
// clock (playing now / ended), names and places with markup in them, a narrow phone with many tabs, dark mode,
// six open sessions and a rename across all of them, a stale deep link, and the generator at full size.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OUT = '/tmp/claude-0/-home-claude/82e4117e-3441-59d5-9fb9-4e4b0005f9db/scratchpad/v27/';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const iso = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const eu = s => s.slice(8) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4);
const A = iso(3);
const seedBase = ([A]) => { if (window.top !== window) return;
  const f = window.__fake; [['uOrg', 'Gürkan', 'organizer'], ['uTwo', 'Koray', 'second'], ['uAna', 'Ana', 'ana'], ['uBen', 'Ben', 'ben']].forEach(([uid, name, e]) => f.seedAccount(e + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('admins/second@example.com', {}); f.seed('config/app', { title: 'Volley', organizer: 'Gürkan', currentSessionIds: [A], currentSessionId: A, pageUrl: 'https://example.com/v/', levelsConverted: true });
  f.seed('sessions/' + A, { date: A, time: '19:00', place: 'East61', capacity: 4, benchCap: 2, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: new f.Timestamp(new Date(A + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: new f.Timestamp(Date.now() - 86400e3) });
  [['uOrg', 'Gürkan', 7], ['uTwo', 'Koray', 6], ['uAna', 'Ana', 5], ['uBen', 'Ben', 4]].forEach(([uid, name, lvl], i) => { f.seed('players/' + uid, { name, lvl, email: uid + '@example.com', createdAt: new f.Timestamp(1 + i) }); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  f.seed('signups/' + A + '_uBen', { sessionId: A, name: 'Ben', uid: 'uBen', createdAt: new f.Timestamp(1000), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' });
};
const mkPage = async (ctx, file, hash) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file + (hash || '')); await sleep(350); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); };
const tabs = pg => pg.$$eval('.tab', els => els.map(e => ({ id: e.dataset.id, st: e.dataset.state, sel: e.classList.contains('sel'), state: e.querySelector('.ts').textContent, place: e.querySelector('.tp').textContent, me: (e.querySelector('.tme') || {}).textContent || '' })));
const newSession = async (pg, date, place) => { await pg.click('[data-act="ev-new-open"]'); await sleep(120); await pg.fill('#evDate', eu(date)); if (place) await pg.fill('#evPlace', place); await sleep(80); await pg.click('[data-act="ev-new-ask"]'); };
(async () => {
  const p = path.join(__dirname, 'fb29.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async (ch, opts) => { const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 900 } }, opts || {})); await ctx.addInitScript(c => { if (window.top === window) window.__fakeChannel = c; }, ch); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seedBase, [A]); return ctx; };

  // ================= 1. two organizers at the same moment
  let ctx = await newCtx('c1'); const o1 = await mkPage(ctx, p); const o2 = await mkPage(ctx, p); const pl = await mkPage(ctx, p);
  await google(o1, 'organizer@example.com', 'Gürkan'); await google(o2, 'second@example.com', 'Koray'); await google(pl, 'ana@example.com', 'Ana');
  const cfg = pg => pg.evaluate(() => window.__fake.dump()['config/app']);
  await Promise.all([o1, o2].map(pg => pg.evaluate(() => window.__fake.setLatency(500))));
  const B = iso(5), C = iso(6);
  await Promise.all([newSession(o1, B, 'Hall B'), newSession(o2, C, 'Hall C')]); await sleep(1600);
  // what counts is which sessions are open on each device. (The stored list may keep the id of a session that was played or deleted in the
  // same moment someone else added one; such ids are ignored. This stand-in has no single server order, so the raw lists can differ here.)
  const ids = pg => pg.evaluate(() => window.__vb.activeIds(window.__vb.S.data).slice().sort());
  check('two organizers create a session each at the same moment: both end up in the list of open sessions, on every device', JSON.stringify(await ids(o1)) === JSON.stringify([A, B, C]) && JSON.stringify(await ids(o2)) === JSON.stringify([A, B, C]) && JSON.stringify(await ids(pl)) === JSON.stringify([A, B, C]) && (await tabs(pl)).length === 3, [await ids(o1), await ids(o2), await ids(pl)]);
  check('each organizer is on the session they made', (await o1.evaluate(() => window.__vb.S.sel)) === B && (await o2.evaluate(() => window.__vb.S.sel)) === C);
  // one creates a fourth session while the other marks A as played
  const D = iso(8); await o2.click('.tab[data-id="' + A + '"]'); await sleep(200); await o2.click('[data-act="done-ask"]'); await sleep(100);
  await Promise.all([newSession(o1, D, 'Hall D'), o2.click('[data-act="done-yes"]')]); await sleep(1800);
  check('create and "mark as played" at the same moment: the new one is in, the played one is out, everywhere', JSON.stringify(await ids(o1)) === JSON.stringify([B, C, D]) && JSON.stringify(await ids(o2)) === JSON.stringify([B, C, D]) && JSON.stringify(await ids(pl)) === JSON.stringify([B, C, D]) && (await o1.evaluate(a => window.__fake.dump()['sessions/' + a].status, A)) === 'played', [await ids(o1), await ids(o2), await ids(pl)]);
  check('the old-style id (for phones on the old build) is the earliest open session, or the one just played if that write came last', [A, B].includes((await cfg(o1)).currentSessionId) && [A, B].includes((await cfg(pl)).currentSessionId), [(await cfg(o1)).currentSessionId, (await cfg(pl)).currentSessionId]);
  // both delete different sessions at once
  await Promise.all([o1, o2].map(pg => pg.evaluate(() => window.__fake.setLatency(300))));
  await o1.click('.tab[data-id="' + B + '"]'); await o2.click('.tab[data-id="' + C + '"]'); await sleep(200);
  await o1.click('[data-act="ev-delete-ask"]'); await o2.click('[data-act="ev-delete-ask"]'); await sleep(100);
  await Promise.all([o1.click('[data-act="ev-delete-yes"]'), o2.click('[data-act="ev-delete-yes"]')]); await sleep(1500);
  check('two deletions at the same moment: only the third session is left open', JSON.stringify(await ids(o1)) === JSON.stringify([D]) && JSON.stringify(await ids(o2)) === JSON.stringify([D]) && JSON.stringify(await ids(pl)) === JSON.stringify([D]) && (await tabs(pl)).length === 1 && (await tabs(pl))[0].id === D && (await tabs(pl))[0].sel && /Hall D/.test(await pl.textContent('.band')), [await ids(o1), await ids(o2), await ids(pl)]);
  check('no page errors (two organizers)', [o1, o2, pl].every(pg => pg.__errs.length === 0), [o1.__errs, o2.__errs, pl.__errs]);
  await ctx.close();

  // ================= 2. writes that fail
  ctx = await newCtx('c2'); const o = await mkPage(ctx, p); await google(o, 'organizer@example.com', 'Gürkan');
  const dump = () => o.evaluate(() => window.__fake.dump());
  await o.click('[data-act="ev-new-open"]'); await sleep(120); await o.fill('#evDate', eu(iso(5))); await o.fill('#evPlace', 'Will Fail'); await sleep(80);
  await o.evaluate(() => window.__fake.failNext('unavailable')); await o.click('[data-act="ev-new-ask"]'); await sleep(500);
  check('creating fails (no connection): message shown, nothing stored, the filled-in form is still there to try again', /No connection to Firebase/.test(await o.textContent('.note.bad.banner')) && !(await dump())['sessions/' + iso(5)] && (await o.inputValue('#evPlace')) === 'Will Fail' && !!(await o.$('[data-act="ev-new-ask"]')) && (await o.evaluate(() => window.__vb.S.want)) === null);
  await o.click('[data-act="ev-new-ask"]'); await sleep(600);
  check('second try works; the error banner is gone', !!(await dump())['sessions/' + iso(5)] && !(await o.$('.note.bad.banner')) && (await tabs(o)).length === 2 && (await tabs(o))[1].sel);
  await o.click('[data-act="done-ask"]'); await sleep(100); await o.evaluate(() => window.__fake.failNext('unavailable')); await o.click('[data-act="done-yes"]'); await sleep(500);
  check('"Mark as played" fails: the session stays open and in the tabs', (await dump())['sessions/' + iso(5)].status === 'open' && (await tabs(o)).length === 2 && /No connection/.test(await o.textContent('.note.bad.banner')));
  await o.click('[data-act="done-ask"]'); await sleep(100); await o.click('[data-act="done-yes"]'); await sleep(600);
  await o.click('[data-act="hist-toggle"]'); await sleep(150); await o.click('details.hist[data-id="' + iso(5) + '"] summary'); await sleep(100);
  await o.evaluate(() => window.__fake.failNext('unavailable')); await o.click('details.hist[data-id="' + iso(5) + '"] [data-act="reopen"]'); await sleep(500);
  check('Reopen fails: it stays under Previous sessions, nothing half-done', (await dump())['sessions/' + iso(5)].status === 'played' && (await tabs(o)).length === 1 && (await tabs(o))[0].id === A && (await o.evaluate(() => window.__vb.S.want)) === null && JSON.stringify((await dump())['config/app'].currentSessionIds) === JSON.stringify([A]));
  // a tick in Previous sessions that fails goes back
  await o.click('[data-act="done-ask"]'); await sleep(100); await o.click('[data-act="done-yes"]'); await sleep(600); // A played (Ben on it)
  await o.click('details.hist[data-id="' + A + '"] summary'); await sleep(120);
  await o.evaluate(() => window.__fake.failNext('unavailable')); await o.click('details.hist[data-id="' + A + '"] [data-act="past-paid"]'); await sleep(500);
  check('a failed tick in Previous sessions is shown as not ticked again', (await o.$eval('details.hist[data-id="' + A + '"] [data-act="past-paid"]', el => el.checked)) === false && (await dump())['sessions/' + A].summary.attendees[0].paid === false);
  check('no page errors (failing writes)', o.__errs.length === 0, o.__errs);
  await ctx.close();

  // ================= 3. states by the clock, markup in names, narrow phone, dark mode
  ctx = await newCtx('c3', { viewport: { width: 320, height: 700 }, colorScheme: 'dark' });
  await ctx.addInitScript(([A]) => { if (window.top !== window) return; const f = window.__fake; if (f.store.has('sessions/live')) return; const now = Date.now(); const T = n => new f.Timestamp(n);
    const base = f.store.get('sessions/' + A); const day = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }; const hm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
    f.seed('sessions/live', Object.assign({}, base, { date: day(now - 1800e3), time: hm(now - 1800e3), startsAtTs: T(now - 1800e3), place: 'Playing <b>now</b> hall with a very long name that does not fit' }));
    f.seed('sessions/ended', Object.assign({}, base, { date: day(now - 5 * 3600e3), time: hm(now - 5 * 3600e3), startsAtTs: T(now - 5 * 3600e3), place: '<img src=x onerror="window.__xss=1">' }));
    f.seed('sessions/soon', Object.assign({}, base, { date: day(now + 3 * 86400e3), time: '18:00', startsAtTs: T(now + 3 * 86400e3), opensAt: 'x', opensAtTs: T(now + 2 * 3600e3), minLevel: 7, maxLevel: 10, allowUnknown: false }));
    f.seed('config/app', Object.assign({}, f.store.get('config/app'), { currentSessionIds: [A, 'live', 'ended', 'soon'] }));
    f.seed('players/uX', { name: '<script>window.__xss=2</script>', lvl: 3, email: 'x@example.com', createdAt: T(9) }); f.seed('names/<script>window.__xss=2<', { uid: 'uX', name: 'x' });
    f.seed('signups/live_uX', { sessionId: 'live', name: '<script>window.__xss=2</script>', uid: 'uX', createdAt: T(1000), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' });
    f.seed('ratings/_rule_x1', { t: 'diffCourt', a: 'u:uX', b: 'n:<i>y</i>', an: '<script>window.__xss=3</script>', bn: '<i onmouseover="window.__xss=4">y</i>', at: T(5), by: 'uOrg' });
  }, [A]);
  const n = await mkPage(ctx, p); let t = await tabs(n);
  check('four tabs ordered by start: ended, playing now, the one not open yet (18:00), the open one (19:00 the same day)', t.map(x => x.st).join(',') === 'ended,live,soon,open' && t[0].state === 'Ended' && t[1].state === 'Playing now' && /^Opens in 0(1:5\d|2:00):\d\d$/.test(t[2].state) && /Levels 7–10 · Advanced/.test(t[2].me) && t[3].state === '3 spots left', t);
  check('a visitor lands on the first session that has not ended (the one being played)', t[1].sel && (await n.evaluate(() => window.__vb.S.sel)) === 'live');
  const colours = await n.$$eval('.tab', els => els.map(e => getComputedStyle(e).borderTopColor));
  check('each state has its own colour', new Set(colours).size === 4, colours);
  check('320 px wide: the page does not scroll sideways, the tab row does', await n.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && document.querySelector('.tabs').scrollWidth > document.querySelector('.tabs').clientWidth), await n.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth, document.querySelector('.tabs').scrollWidth, document.querySelector('.tabs').clientWidth]));
  check('markup in a place name is shown as text (tab, band)', (await n.evaluate(() => window.__xss)) === undefined && /Playing <b>now<\/b> hall/.test(await n.textContent('.band')) && /<img src=x/.test((await tabs(n))[0].place) && !(await n.$('.tab img')) && !(await n.$('.band b')));
  await n.screenshot({ path: OUT + 'tabs-320-dark.png' });
  await google(n, 'organizer@example.com', 'Gürkan');
  await n.click('.orgbtns [data-act="players-open"]'); await sleep(200);
  check('markup in a player name is shown as text (Players page, list)', (await n.evaluate(() => window.__xss)) === undefined && (await n.$$eval('.prow .n', els => els.map(e => e.textContent))).includes('<script>window.__xss=2</script>'));
  await n.click('[data-act="players-tab"][data-t="rules"]'); await sleep(200);
  check('…and in a rule (names from the rule itself and from the account)', (await n.evaluate(() => window.__xss)) === undefined && /<script>window\.__xss=2<\/script> and <i onmouseover/.test(await n.textContent('.rrow .rt')) && !(await n.$('.rrow i')));
  check('rules tab at 320 px: no sideways scroll', await n.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await n.click('.backbar [data-act="players-close"]'); await sleep(200);
  await n.click('.tab[data-id="soon"]'); await sleep(200);
  check('organizer level 7 on the Advanced tab: countdown card, range pill; keyboard: tabs are buttons with role and aria-selected', !!(await n.$('#countdown')) && /Levels 7–10 · Advanced/.test(await n.textContent('.lvfor')) && (await n.$$eval('.tab', els => els.every(e => e.tagName === 'BUTTON' && e.getAttribute('role') === 'tab'))) && (await n.$eval('.tab.sel', e => e.getAttribute('aria-selected'))) === 'true');
  await n.focus('.tab[data-id="live"]'); await n.keyboard.press('Enter'); await sleep(200);
  check('Enter on a focused tab selects it', (await n.evaluate(() => window.__vb.S.sel)) === 'live');
  await n.evaluate(() => window.scrollTo(0, 0)); await n.screenshot({ path: OUT + 'tabs-320-dark-org.png' });
  check('no page errors (states / markup / narrow / dark)', n.__errs.length === 0, n.__errs);
  await ctx.close();

  // ================= 4. six open sessions, one player on all of them
  ctx = await newCtx('c4');
  await ctx.addInitScript(([A]) => { if (window.top !== window) return; const f = window.__fake; if (f.store.has('sessions/s2')) return; const base = f.store.get('sessions/' + A); const ids = [A];
    for (let i = 2; i <= 6; i++) { const d = new Date(Date.now() + (3 + i) * 86400e3); const id = 's' + i; ids.push(id); f.seed('sessions/' + id, Object.assign({}, base, { date: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'), startsAtTs: new f.Timestamp(d.getTime()), place: 'Hall ' + i })); }
    f.seed('config/app', Object.assign({}, f.store.get('config/app'), { currentSessionIds: ids }));
    ids.forEach((id, i) => f.seed('signups/' + id + '_uAna', { sessionId: id, name: 'Ana', uid: 'uAna', createdAt: new f.Timestamp(2000 + i), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }));
  }, [A]);
  const a6 = await mkPage(ctx, p, '#e=does-not-exist'); await google(a6, 'ana@example.com', 'Ana');
  check('six tabs; a link to a session that is not open falls back to the first one and is forgotten', (await tabs(a6)).length === 6 && (await tabs(a6))[0].sel && (await a6.evaluate(() => window.__vb.S.want)) === null);
  check('every tab shows where Ana stands', (await tabs(a6)).map(x => x.me).join('|') === 'You: #2|You: #1|You: #1|You: #1|You: #1|You: #1', (await tabs(a6)).map(x => x.me));
  await a6.click('[data-act="leave-ask"]'); await sleep(100);
  check('leave confirmation open on the first tab', !!(await a6.$('[data-act="leave-yes"]')));
  await a6.click('.tab[data-id="s3"]'); await sleep(200);
  check('switching tabs closes the confirmation of the other session', !(await a6.$('[data-act="leave-yes"]')) && !!(await a6.$('[data-act="leave-ask"]')) && /Hall 3/.test(await a6.textContent('.band')));
  await a6.click('[data-act="account-open"]'); await sleep(200); await a6.fill('#acName', 'Ana Six'); await a6.click('[data-act="account-rename"]'); await sleep(1200);
  const d6 = await a6.evaluate(() => window.__fake.dump()); const st6 = await a6.evaluate(() => window.__fake.ruleStats);
  check('rename with entries on six lists: all six follow, within the look-up limits, nothing refused', [A, 's2', 's3', 's4', 's5', 's6'].every(id => d6['signups/' + id + '_uAna'].name === 'Ana Six') && d6['players/uAna'].name === 'Ana Six' && st6.overLimit.length === 0 && st6.maxPerBatch <= 20 && ((await a6.evaluate(() => window.__fake.denials)) || []).length === 0, [st6, await a6.evaluate(() => window.__fake.denials)]);
  check('no page errors (six sessions)', a6.__errs.length === 0, a6.__errs);
  await ctx.close();

  // ================= 5. the generator at full size
  const c5 = await browser.newContext(); const g = await c5.newPage(); const gerr = []; g.on('pageerror', e => gerr.push(e.message)); await g.route('**/maps.google.com/**', r => r.abort()); await g.goto('file://' + SRC); await sleep(400);
  const big = await g.evaluate(() => { const vb = window.__vb; const S = vb.S; const out = [];
    for (const [nR, mode] of [[0, 'none'], [12, 'mixed'], [30, 'mixed'], [24, 'clash']]) {
      const people = Array.from({ length: 64 }, (_, i) => ({ key: 'k' + i, uid: 'u' + i, name: 'P' + i, addedBy: 'self', paid: i < 60, active: true })); S.skills = {}; people.forEach((x, i) => { S.skills[x.name.toLowerCase()] = 1 + (i * 7) % 10; });
      const T = ['sameTeam', 'sameCourt', 'diffTeam', 'diffCourt']; const rules = [];
      if (mode === 'clash') { // six players chained into one team of five, two of them also told apart, a seventh tied to one but barred from the next, and two pairs with rules that contradict each other
        [['sameTeam', 0, 1], ['sameTeam', 1, 2], ['sameTeam', 2, 3], ['sameTeam', 3, 4], ['sameTeam', 4, 5], ['diffCourt', 0, 3], ['sameCourt', 6, 0], ['diffCourt', 6, 1], ['sameTeam', 6, 7], ['diffTeam', 7, 6], ['diffCourt', 8, 9], ['sameTeam', 8, 9]].forEach(([t, a, b], i) => rules.push({ id: 'k' + i, t, a: 'u:u' + a, b: 'u:u' + b, an: 'P' + a, bn: 'P' + b }));
      } else for (let i = 0; i < nR; i++) { const a = (i * 5) % 60, b = (i * 11 + 7) % 60; if (a === b) continue; rules.push({ id: 'r' + i, t: T[i % 4], a: 'u:u' + a, b: 'u:u' + b, an: 'P' + a, bn: 'P' + b }); }
      S.rules = rules; S.pairs = { together: '', apart: '' };
      const hist = []; for (let h = 0; h < 3; h++) { const t = []; for (let i = 0; i < 60; i += 10) { t.push(people.slice(i, i + 5).map(x => x.name), people.slice(i + 5, i + 10).map(x => x.name)); } hist.push({ id: 'h' + h, roster: { t } }); }
      S.vm.history = hist; S.vms = new Map();
      const c = { id: 'big', ev: {}, attendees: people, people: new Map(people.map(x => [x.key, x])), roster: null, current: true };
      const t0 = performance.now(); const teams = vb.generateTeams(c, ['5v5', '5v5', '5v5', '5v5', '5v5', '5v5']); const ms = performance.now() - t0;
      out.push({ nR, mode, ms: Math.round(ms), sizes: teams.map(t => t.length).join(','), placed: new Set(teams.flat().map(x => x.k)).size, info: { rules: S.genInfo.rules, broken: S.genInfo.broken, exact: S.genInfo.exact } });
    } return out; });
  console.log('FULL SIZE ' + JSON.stringify(big));
  check('60 players on six 5v5 courts with a shared past: complete teams of five in every run', big.every(r => r.sizes === '5,5,5,5,5,5,5,5,5,5,5,5' && r.placed === 60), big);
  check('…without rules, with 12 and with 30 rules: each well under 8 seconds even while other suites keep the machine busy (about 0.3 s on its own; build v26 needed 18 s), all rules kept where that is possible', big.slice(0, 3).every(r => r.ms < 8000) && big[1].info.broken === 0, big.map(r => r.ms));
  check('…and a knot of contradicting rules among ten players: answer within seconds, exact, 3 of 12 broken (the fewest: giving up the first link of the chain of six settles that whole knot, plus one each for the two pairs that contradict themselves)', big[3].ms < 8000 && big[3].info.rules === 12 && big[3].info.broken === 3 && big[3].info.exact === true, big[3]);
  check('no page errors (full size)', gerr.length === 0, gerr);
  await c5.close();
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all edge-case checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
