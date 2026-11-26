// Rules between players (build v27): organizers define pairs that must (not) be in the same team or on the same
// court; the generator keeps them, and when they cannot all be kept it breaks as few as possible and shows which.
// The UI part runs against the rules port; gen-check.js proves the "as few as possible" on thousands of random cases.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const id = d.toISOString().slice(0, 10); window.__sid = id;
  const P = [['uOrg', 'Gürkan', 7], ['uAna', 'Ana', 8], ['uBen', 'Ben', 5], ['uCem', 'Cem', 2], ['uDia', 'Dia', 6], ['uEve', 'Eve', 9], ['uFay', 'Fay', 4], ['uGus', 'Gus', 3]];
  P.forEach(([uid, name]) => f.seedAccount((uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionIds: [id], currentSessionId: id });
  f.seed('sessions/' + id, { date: id, time: '19:00', place: 'X', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, roster: null, summary: null, playedAt: null });
  P.forEach(([uid, name, lvl], i) => { f.seed('players/' + uid, { name, lvl, email: (uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', createdAt: new f.Timestamp(1 + i) }); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  ['uAna', 'uBen', 'uCem', 'uDia', 'uEve', 'uFay'].forEach((uid, i) => { const name = P.find(p => p[0] === uid)[1]; f.seed('signups/' + id + '_' + uid, { sessionId: id, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }); });
  f.seed('signups/hand1', { sessionId: id, name: 'Handy', uid: 'uOrg', createdAt: new f.Timestamp(1010), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'organizer' });
  f.seed('signups/hand2', { sessionId: id, name: 'Guest', uid: 'uOrg', createdAt: new f.Timestamp(1011), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'organizer' });
  f.seed('signups/' + id + '_uGus', { sessionId: id, name: 'Gus', uid: 'uGus', createdAt: new f.Timestamp(1012), status: 'active', paid: false, noshow: false, guestOf: '', addedBy: 'self' }); // on the bench, not paid
  f.seed('ratings/_pairs', { together: 'Ana + Ben', apart: 'Cem / Dia, Nobody / Else' });
};
const mkPage = async (ctx, file) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(350); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); };
(async () => {
  const p = path.join(__dirname, 'fb27.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed);
  const org = await mkPage(ctx, p); const ana = await mkPage(ctx, p);
  const dump = () => org.evaluate(() => window.__fake.dump());
  const ruleDocs = async () => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('ratings/_rule_')).map(k => d[k]); };
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
  const toastOf = pg => pg.textContent('#vb-toast').catch(() => '');
  const err = () => org.textContent('#ruErr').catch(() => '');
  const add = async (a, t, b) => { await org.fill('#ruA', a); await org.selectOption('#ruT', t); await org.fill('#ruB', b); await org.click('[data-act="rule-add"]'); await sleep(350); };
  const rows = () => org.$$eval('.rrow .rt', els => els.map(e => e.textContent.trim()));
  await google(org, 'organizer@example.com', 'Gürkan'); await google(ana, 'ana@example.com', 'Ana');

  // ---- 1. the rules tab
  await org.click('.orgbtns [data-act="players-open"]'); await sleep(150);
  check('Players page has two tabs: Levels (selected) and Rules between players with a count', (await org.$$eval('.ptabs .chip', els => els.map(e => e.textContent.trim() + (e.classList.contains('sel') ? '*' : '')).join('|'))) === 'Levels*|Rules between players 0');
  await org.click('[data-act="players-tab"][data-t="rules"]'); await sleep(150);
  check('rules tab: explanation, form with the four kinds of rule, empty list', /breaks as few as possible/.test(await org.textContent('.card')) && (await org.$$eval('#ruT option', els => els.map(e => e.value + '=' + e.textContent).join('|'))) === 'sameTeam=must be in the same team as|sameCourt=must be on the same court as|diffTeam=must not be in the same team as|diffCourt=must not be on the same court as' && /No rules yet/.test(await org.textContent('.card')));
  const sugg = await org.$$eval('#ruNames option', els => els.map(e => e.value));
  check('name suggestions: every account plus the people added by hand', ['Ana', 'Ben', 'Cem', 'Dia', 'Eve', 'Fay', 'Gus', 'Gürkan', 'Handy', 'Guest'].every(n => sugg.includes(n)) && sugg.length === 10, sugg);
  check('the pairs from the old text fields are shown with an offer to turn them into rules', /Keep together \/ Keep apart/.test(await org.textContent('#oldPairs')) && /together: Ana \+ Ben/.test(await org.textContent('#oldPairs')) && /Turn into 3 rules/.test(await org.textContent('[data-act="rules-convert-old"]')));

  // ---- 2. adding, with validation
  await org.click('[data-act="rule-add"]'); await sleep(100); check('empty form: "Enter both players."', (await err()) === 'Enter both players.', await err());
  await add('Zed', 'diffCourt', 'Ana'); check('unknown name is refused and named', /Nobody here is called "Zed"/.test(await err()) && (await ruleDocs()).length === 0, await err());
  await org.fill('#ruA', 'Ana'); await sleep(100); check('the message disappears when the field is edited', !(await org.$('#ruErr')));
  await add('ana', 'diffCourt', 'ANA'); check('the same player twice is refused', (await err()) === 'Pick two different players.', await err());
  await add('ana', 'diffCourt', 'Cem'); let rd = await ruleDocs();
  check('rule stored: accounts by id, names as shown, type, who and when', rd.length === 1 && rd[0].t === 'diffCourt' && rd[0].a === 'u:uAna' && rd[0].b === 'u:uCem' && rd[0].an === 'Ana' && rd[0].bn === 'Cem' && rd[0].by === 'uOrg' && !!rd[0].at, rd);
  check('listed, counted, form cleared, toast, logged', (await rows()).join('|') === 'Ana and Cem must not be on the same court' && /Rules between players 1/.test(await org.textContent('.ptabs')) && (await org.inputValue('#ruA')) === '' && (await org.inputValue('#ruB')) === '' && /Rule added: Ana and Cem must not be on the same court/.test(await toastOf(org)) && (await logs('rule-add')).length === 1 && /Ana and Cem must not be on the same court/.test((await logs('rule-add'))[0].detail));
  await add('Cem', 'diffCourt', 'Ana'); check('the same rule the other way round: "already exists"', (await err()) === 'That rule already exists.' && (await ruleDocs()).length === 1, await err());
  await add('Ana', 'sameCourt', 'Cem'); check('a contradicting rule is refused, naming the one in the way', /contradicts a rule you already have: Ana and Cem must not be on the same court/.test(await err()) && (await ruleDocs()).length === 1, await err());
  await add('Cem', 'sameTeam', 'Ana'); check('same team vs. not the same court: refused too', /contradicts/.test(await err()) && (await ruleDocs()).length === 1);
  await add('Handy', 'sameTeam', 'Eve'); rd = await ruleDocs();
  check('someone added by hand can be part of a rule (stored by name)', rd.length === 2 && rd.some(r => r.a === 'n:handy' && r.b === 'u:uEve' && r.t === 'sameTeam' && r.an === 'Handy'), rd);
  await add('Gus', 'sameTeam', 'Ana'); // Gus has not paid: this rule is about someone who is not in the roster
  await add('Ben', 'sameCourt', 'Dia'); await add('Ben', 'diffTeam', 'Dia'); rd = await ruleDocs();
  check('two rules for one pair that fit together (same court, other team) are both accepted', rd.length === 5 && (await rows()).includes('Ben and Dia must be on the same court') && (await rows()).includes('Ben and Dia must not be in the same team'), await rows());

  // ---- 3. removing, undo
  const benDiaTeam = await org.evaluate(() => window.__vb.S.rules.find(r => r.t === 'diffTeam').id);
  await org.click('.rrow[data-id="' + benDiaTeam + '"] [data-act="rule-remove"]'); await sleep(350);
  check('Remove deletes the rule (logged), toast offers Undo', (await ruleDocs()).length === 4 && !(await rows()).includes('Ben and Dia must not be in the same team') && (await logs('rule-remove')).length === 1 && /Rule removed/.test(await toastOf(org)) && !!(await org.$('#vb-toast .tact')));
  await org.click('#vb-toast .tact'); await sleep(350);
  check('Undo puts it back', (await ruleDocs()).length === 5 && (await rows()).includes('Ben and Dia must not be in the same team'));

  // ---- 4. the old pair fields become rules
  await org.click('[data-act="rules-convert-old"]'); await sleep(600); rd = await ruleDocs(); let d = await dump();
  check('converted: Ana + Ben same team, Cem / Dia not the same team, the unknown pair kept by name; old text emptied', rd.length === 8 && rd.some(r => r.t === 'sameTeam' && r.a === 'u:uAna' && r.b === 'u:uBen') && rd.some(r => r.t === 'diffTeam' && r.a === 'u:uCem' && r.b === 'u:uDia') && rd.some(r => r.t === 'diffTeam' && r.a === 'n:nobody' && r.b === 'n:else') && d['ratings/_pairs'].together === '' && d['ratings/_pairs'].apart === '', [rd.map(r => r.t + ':' + r.a + '+' + r.b), d['ratings/_pairs']]);
  check('logged once; the note is gone; 8 rules listed', (await logs('rules-convert')).length === 1 && !(await org.$('#oldPairs')) && (await rows()).length === 8 && /Rules between players 8/.test(await org.textContent('.ptabs')));
  check('a player cannot read the rules (nothing arrives on the other device; a direct read is refused)', (await ana.evaluate(() => window.__vb.S.rules.length)) === 0 && (await ana.evaluate(async () => { try { await firebase.firestore().collection('ratings').get(); return 'read'; } catch (e) { return e.code; } })) === 'permission-denied');
  await org.click('.backbar [data-act="players-close"]'); await sleep(150);

  // ---- 5. a roster where every rule can be kept
  const state = () => org.evaluate(() => { const vb = window.__vb; const ctx = { id: vb.S.vm.eventId, ev: vb.S.vm.event, attendees: vb.S.vm.attendees, people: vb.S.vm.people, roster: vb.S.vm.roster, current: true }; const teams = vb.S.drafts[ctx.id] ? vb.S.drafts[ctx.id].t : []; const rules = vb.rulesFor(ctx, ctx.attendees); const slot = {}; teams.forEach((t, i) => t.forEach(x => { slot[x.n] = i; }));
    return { teams: teams.map(t => t.map(x => x.n)), slot, rules: rules.map(r => r.a.name + ' ' + r.t + ' ' + r.b.name), broken: vb.brokenRules(rules, teams).map(r => r.a.name + ' ' + r.t + ' ' + r.b.name), info: vb.S.genInfo }; });
  await org.click('[data-act="roster-open"]'); await sleep(150);
  await org.fill('#rc2v2', '2'); await org.fill('#rc3v3', '0'); await org.fill('#rc4v4', '0'); await org.fill('#rc5v5', '0'); await sleep(150); await org.click('[data-act="roster-generate"]'); await sleep(300);
  let st = await state();
  check('2 × 2v2 with 8 paid players: 6 rules apply to this roster, the generator keeps them all', st.teams.length === 4 && st.teams.every(t => t.length === 2) && st.info.rules === 6 && st.info.broken === 0 && st.broken.length === 0, st);
  check('…checked independently: Ana with Ben, Handy with Eve, Ana not on Cem\'s court, Ben and Dia same court but other team, Cem and Dia not in one team', st.slot.Ana === st.slot.Ben && st.slot.Handy === st.slot.Eve && (st.slot.Ana >> 1) !== (st.slot.Cem >> 1) && (st.slot.Ben >> 1) === (st.slot.Dia >> 1) && st.slot.Ben !== st.slot.Dia && st.slot.Cem !== st.slot.Dia, st.slot);
  check('toast and note say so; no chip is marked', /Teams generated · all 6 rules are kept/.test(await toastOf(org)) && /All 6 rules between these players are kept/.test(await org.textContent('.rulesok')) && !(await org.$('.chip.rulebad')) && !(await org.$('.rulebreak')), await toastOf(org));
  for (let i = 0; i < 6; i++) { await org.click('[data-act="roster-shuffle"]'); await sleep(120); st = await state(); if (st.broken.length) break; }
  check('Regenerate six times: never a broken rule', st.broken.length === 0 && /New teams generated · all 6 rules are kept/.test(await toastOf(org)), st);
  // levels & rules panel
  await org.click('[data-act="ratings-toggle"]'); await sleep(150);
  const rl = await org.$$eval('.rulesbox .rules li', els => els.map(e => e.textContent.trim() + (e.className ? ' [' + e.className + ']' : '')));
  check('"Levels & rules" lists the rules of this list with their state; the unpaid player\'s rule is "not both in the roster"', rl.length === 7 && rl.filter(x => /· kept \[ok\]$/.test(x)).length === 6 && rl.some(x => /^Gus and Ana must be in the same team · not both in the roster$/.test(x)) && /1 more rule about people who are not both here/.test(await org.textContent('.rulesbox')), rl);
  check('the old pair inputs are gone', !(await org.$('#pairsTogether')) && !(await org.$('#pairsApart')));

  // ---- 6. breaking a rule by hand
  const pos = name => org.evaluate(n => { const d = window.__vb.S.drafts[window.__vb.S.vm.eventId].t; for (let t = 0; t < d.length; t++) for (let i = 0; i < d[t].length; i++) if (d[t][i].n === n) return { t, i }; return null; }, name);
  const swap = async (a, b) => { const pa = await pos(a), pb = await pos(b); await org.click('.chip[data-act="roster-chip"][data-t="' + pa.t + '"][data-i="' + pa.i + '"]'); await sleep(60); await org.click('.chip[data-act="roster-chip"][data-t="' + pb.t + '"][data-i="' + pb.i + '"]'); await sleep(200); };
  await swap('Ben', 'Cem'); st = await state();
  check('swap Ben and Cem by hand: rules are broken now and listed with where the players are', st.broken.length >= 2 && new RegExp(st.broken.length + ' of 6 rules broken').test(await org.textContent('.rulebreak')) && /Ana and Ben must be in the same team \(Ana: court \d [AB] · Ben: court \d [AB]\)/.test(await org.textContent('.rulebreak')), [st.broken, await org.textContent('.rulebreak').catch(() => null)]);
  check('the players of the broken rules are marked; the note points to Regenerate', (await org.$$eval('.chip.rulebad', els => els.map(e => e.textContent))).includes('Ana') && /An arrangement with every rule kept exists/.test(await org.textContent('.rulebreak')), await org.$$eval('.chip.rulebad', els => els.map(e => e.textContent)));
  check('the panel shows which ones are broken', (await org.$$eval('.rulesbox .rules li.bad', els => els.length)) === st.broken.length);
  await org.click('[data-act="roster-preview"]'); await sleep(200);
  check('preview: same warning and marks for the organizer; the export text has no trace of the rules', !!(await org.$('.rulebreak')) && (await org.$$('.preview .chip.rulebad')).length >= 2 && !/rule|must/i.test(await org.evaluate(() => { const vb = window.__vb; return decodeURIComponent(document.querySelector('[data-act="export-wa"]').href.split('text=')[1]); })));
  await org.click('[data-act="roster-edit"]'); await sleep(150); await swap('Ben', 'Cem'); st = await state();
  check('swapping back: all kept again', st.broken.length === 0 && !!(await org.$('.rulesok')) && !(await org.$('.chip.rulebad')));

  // ---- 7. rules that cannot all be kept
  await org.click('[data-act="rules-open"]'); await sleep(150);
  check('"Add or change rules" opens the rules tab directly', !!(await org.$('#ruA')) && /Rules between players 8/.test(await org.textContent('.ptabs')));
  await add('Ana', 'sameTeam', 'Dia'); // Ana + Ben + Dia would have to be one team of two
  check('accepted (the clash is with a third player, not within this pair)', (await ruleDocs()).length === 9);
  await org.click('.backbar [data-act="players-close"]'); await sleep(200);
  st = await state(); check('the open roster notices the new rule at once', st.broken.length >= 1 && !!(await org.$('.rulebreak')) && /Swap the marked players, or tap Regenerate/.test(await org.textContent('.rulebreak')), [st.broken, await org.textContent('.rulebreak').catch(() => null)]);
  const brokenCounts = [];
  for (let i = 0; i < 8; i++) { await org.click('[data-act="roster-shuffle"]'); await sleep(150); st = await state(); brokenCounts.push(st.broken.length); }
  check('Regenerate 8 times: always exactly one rule broken (three people cannot be one team of two)', brokenCounts.every(n => n === 1) && st.info.exact === true && st.info.rules === 7, brokenCounts);
  check('toast: "1 of 7 rules could not be kept (no arrangement keeps more)"', /New teams generated · 1 of 7 rules could not be kept \(no arrangement keeps more\)/.test(await toastOf(org)), await toastOf(org));
  check('note: names the broken rule and says no arrangement breaks fewer', /1 of 7 rules broken/.test(await org.textContent('.rulebreak')) && /cannot all be kept with these players and courts: no arrangement breaks fewer/.test(await org.textContent('.rulebreak')) && (await org.$$('.chip.rulebad')).length === 2, await org.textContent('.rulebreak'));
  check('the teams are still complete: 8 players, 2 per team', st.teams.every(t => t.length === 2) && new Set(st.teams.flat()).size === 8, st.teams);
  // save; players see the teams without any marks
  await org.click('[data-act="roster-preview"]'); await sleep(150); await org.click('[data-act="roster-save"]'); await sleep(500);
  check('saved roster on a player\'s phone: teams shown, no marks, no rule text', (await ana.$$('.court')).length === 2 && !(await ana.$('.rulebad')) && !(await ana.$('.rulebreak')) && !/must/.test(await ana.textContent('.wrap')));
  const stats = await org.evaluate(() => window.__fake.ruleStats);
  check('rule look-ups within the limits; no refusals for the organizer', stats.overLimit.length === 0 && ((await org.evaluate(() => window.__fake.denials)) || []).length === 0, [stats, await org.evaluate(() => window.__fake.denials)]);
  check('activity log lines read well', await org.evaluate(() => { const vb = window.__vb; const d = window.__fake.dump(); const es = Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]); const lines = es.map(e => vb.logLine(Object.assign({}, e, { at: 1 }), true)); return lines.some(l => /Gürkan added a rule: Ana and Cem must not be on the same court/.test(l)) && lines.some(l => /Gürkan removed a rule: Ben and Dia must not be in the same team/.test(l)) && lines.some(l => /turned the old keep-together \/ keep-apart pairs into rules · 3 rules/.test(l)); }));
  check('no page errors', org.__errs.length === 0 && ana.__errs.length === 0, [org.__errs, ana.__errs]);
  await ctx.close();

  // ---- 8. demo mode: two example rules, and the old pair fields of an existing demo copy still count
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const dp = await mkPage(c2, SRC);
  await dp.click('[data-act="org-open"]'); await sleep(80); await dp.click('[data-act="org-demo"]'); await sleep(250);
  await dp.click('.orgbtns [data-act="players-open"]'); await sleep(150); await dp.click('[data-act="players-tab"][data-t="rules"]'); await sleep(150);
  check('demo: two example rules', (await dp.$$eval('.rrow .rt', els => els.map(e => e.textContent.trim()).join('|'))) === 'Ana and Jonas must be in the same team|Luca and Omar must not be on the same court');
  await dp.click('.backbar [data-act="players-close"]'); await sleep(150);
  await dp.evaluate(() => { const vb = window.__vb; vb.S.vm.attendees.forEach(() => {}); });
  await dp.click('[data-act="allpaid-ask"]'); await sleep(80); await dp.click('[data-act="allpaid-yes"]'); await sleep(250);
  await dp.click('[data-act="roster-open"]'); await sleep(150); if (await dp.$('[data-act="roster-generate"]')) { await dp.click('[data-act="roster-generate"]'); await sleep(300); }
  const ds = await dp.evaluate(() => { const vb = window.__vb; const d = vb.S.drafts[vb.S.vm.eventId].t; const slot = {}; d.forEach((t, i) => t.forEach(x => { slot[x.n] = i; })); return { slot, info: vb.S.genInfo, n: d.flat().length }; });
  check('demo: roster for 14 keeps both rules (Ana with Jonas, Luca and Omar on different courts)', ds.n === 14 && ds.slot.Ana === ds.slot.Jonas && (ds.slot.Luca >> 1) !== (ds.slot.Omar >> 1) && ds.info.broken === 0 && ds.info.rules === 2 && /all 2 rules are kept/.test(await dp.textContent('#vb-toast')), ds);
  check('demo: no page errors', dp.__errs.length === 0, dp.__errs);
  await c2.close();
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all rule checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
