// The level questionnaire (build v28): ten questions, 0 to 3 points each, the total gives the starting level 1 to 10.
// Shown once and mandatory to every signed-in player without a level (new sign-ups, and existing players at their
// next visit); only the level is stored. Organizers can change it afterwards and can put the questions off.
// Runs against the rules port (v28), plus the new page with the rules that are live today (v27) and the demo mode.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
// the scoring table of the document: total -> level, group
const TABLE = [[0, 4, 1, 'Basics'], [5, 9, 2, 'Basics'], [10, 13, 3, 'Developing'], [14, 16, 4, 'Developing'], [17, 20, 5, 'Experienced'], [21, 23, 6, 'Experienced'], [24, 25, 7, 'Advanced'], [26, 27, 8, 'Advanced'], [28, 29, 9, 'Advanced'], [30, 30, 10, 'Advanced']];
// the source texts of the document (Turkish)
const DOC = {
  q: ['Ne kadar zamandır düzenli voleybol oynuyorsun?', 'Plaj voleybolunu ne sıklıkla oynadın?', 'Manşetle gelen topu takım arkadaşına yönlendirebiliyor musun?', 'Parmak pasla takım arkadaşına hücum edebileceği bir top verebiliyor musun?', 'Servisini maçta düzenli olarak rakip sahaya atabiliyor musun?', 'Rakibin servisini, takım arkadaşının pas verebileceği şekilde karşılayabiliyor musun?', 'Takımın topu karşılarken ve hücum ederken sahada nereye geçeceğini biliyor musun?', 'Hücumda topu rakip sahada seçtiğin bölgeye gönderebiliyor musun?', 'Rakibin vuruşuna göre yerini değiştirip sert ya da kısa topları çıkarabiliyor musun?', 'Hızlı bir rallide rakibin yerleşimine bakıp sert vuruş, plase veya kontrollü top arasında seçim yapabiliyor musun?'],
  o1: ['Henüz düzenli oynamadım', '6 aydan az', '6 ay–2 yıl', '2 yıldan fazla'], o2: ['Hiç oynamadım', 'Birkaç kez oynadım', 'Ara sıra oynuyorum', 'Düzenli oynuyorum'],
  skill: ['Henüz yapamıyorum.', 'Antrenmanda veya kolay koşullarda yapabiliyorum.', 'Normal maç temposunda çoğu zaman yapabiliyorum.', 'Zor koşullarda ve hızlı maç temposunda da düzenli olarak yapabiliyorum.'],
  q5o3: 'Maç baskısı altında da servisimi düzenli olarak rakip sahaya atabiliyorum.'
};
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const id = d.toISOString().slice(0, 10); window.__sid = id;
  [['organizer@example.com', 'uOrg', 'Gürkan'], ['ana@example.com', 'uAna', 'Ana'], ['ben@example.com', 'uBen', 'Ben'], ['cem@example.com', 'uCem', 'Cem'], ['dia@example.com', 'uDia', 'Dia'], ['eve@example.com', 'uEve', 'Eve'], ['fay@example.com', 'uFay', 'Fay'], ['org2@example.com', 'uOrg2', 'Selin']].forEach(([e, uid, name]) => f.seedAccount(e, { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {}); f.seed('admins/org2@example.com', {}); f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionId: id, currentSessionIds: [id], levelsConverted: true });
  f.seed('sessions/' + id, { date: id, time: '19:00', place: 'X', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(d.getTime()), duration: 120, roster: null, summary: null, playedAt: null, minLevel: null, maxLevel: null, allowUnknown: false });
  // Ana has a level; Ben only the old 1-5 pick; Cem nothing at all; Dia answered once and was set back to Unknown; Eve and Fay: no level
  const P = [['uOrg', 'Gürkan', { lvl: 7 }], ['uOrg2', 'Selin', {}], ['uAna', 'Ana', { lvl: 6 }], ['uBen', 'Ben', { level: 3 }], ['uCem', 'Cem', {}], ['uDia', 'Dia', { surveyAt: new f.Timestamp(5000) }], ['uEve', 'Eve', {}], ['uFay', 'Fay', {}]];
  P.forEach(([uid, name, x], i) => { f.seed('players/' + uid, Object.assign({ name, email: (uid === 'uOrg' ? 'organizer' : uid === 'uOrg2' ? 'org2' : uid.slice(1).toLowerCase()) + '@example.com', createdAt: new f.Timestamp(1 + i) }, x)); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
};
const mkPage = async (ctx) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; return page; };
// log in with a seeded account, without answering the questions
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); };
const logout = async page => { await page.click('.status [data-act="logout"]'); await sleep(200); };
const card = page => page.textContent('.svcard').then(t => t.replace(/\s+/g, ' ').trim(), () => '');
// like a person: an answer is given after the question has been on screen for a moment (see the double-tap checks below)
const pick = async (page, v) => { await sleep(430); await (await page.$$('.svopt'))[v].click(); await sleep(60); };
(async () => {
  const html = fs.readFileSync(SRC, 'utf8'); const p = path.join(__dirname, 'fb31.html'); fs.writeFileSync(p, html.replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async (ver, channel, extra) => { const ctx = await browser.newContext(Object.assign({ viewport: { width: 390, height: 900 } }, extra || {})); await ctx.addInitScript(([v, c]) => { if (window.top !== window) return; if (v) window.__rulesVersion = v; window.__fakeChannel = c; window.__fakePersist = true; /* a reload keeps the sign-in and the data, like the real thing */ }, [ver, channel]); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed); return ctx; };
  const ctx = await newCtx('', 'a');
  const page = await mkPage(ctx); await page.goto('file://' + p); await sleep(300);
  const org = await mkPage(ctx); await org.goto('file://' + p); await sleep(300); // the organizer's device, open from the start
  const dump = () => page.evaluate(() => window.__fake.dump());
  const denials = pg => (pg || page).evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
  const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };

  // ---- 1. the definition: ten questions, the scoring table and the wording of the document
  const def = await page.evaluate(() => { const v = window.__vb; const en = v.SV_Q.map((x, i) => ({ q: x.q, o: v.svOptions(i) })); v.setLang('tr'); const tr = v.SV_Q.map((x, i) => ({ q: v.tt(x.q), o: v.svOptions(i).map(o => v.tt(o)) })); v.setLang('en'); return { en, tr, levels: Array.from({ length: 31 }, (x, t) => v.surveyLevel(t)), bands: Array.from({ length: 10 }, (x, i) => v.bandOf(i + 1)) }; });
  check('ten questions with four answers each', def.en.length === 10 && def.en.every(x => x.o.length === 4 && typeof x.q === 'string' && x.q.length > 10));
  const wrong = []; TABLE.forEach(([lo, hi, lvl, grp]) => { for (let t = lo; t <= hi; t++) if (def.levels[t] !== lvl || def.bands[lvl - 1] !== grp) wrong.push([t, def.levels[t], def.bands[lvl - 1]]); });
  check('every total from 0 to 30 gives the level and the group of the document', wrong.length === 0 && def.levels.length === 31, wrong);
  check('the groups are Basics 1–2, Developing 3–4, Experienced 5–6, Advanced 7–10', def.bands.join(',') === 'Basics,Basics,Developing,Developing,Experienced,Experienced,Advanced,Advanced,Advanced,Advanced', def.bands);
  check('Turkish questions are the source texts of the document', def.tr.every((x, i) => x.q === DOC.q[i]), def.tr.map(x => x.q).filter((q, i) => q !== DOC.q[i]));
  check('Turkish answers of questions 1 and 2 are the source texts', def.tr[0].o.join('|') === DOC.o1.join('|') && def.tr[1].o.join('|') === DOC.o2.join('|'), [def.tr[0].o, def.tr[1].o]);
  check('questions 3 to 10 share the four skill answers; question 5 has its own last answer', [2, 3, 5, 6, 7, 8, 9].every(i => def.tr[i].o.join('|') === DOC.skill.join('|')) && def.tr[4].o.slice(0, 3).join('|') === DOC.skill.slice(0, 3).join('|') && def.tr[4].o[3] === DOC.q5o3, def.tr[4].o);
  check('English and Turkish differ in every text (nothing left untranslated)', def.en.every((x, i) => x.q !== def.tr[i].q && x.o.every((o, k) => o !== def.tr[i].o[k])));

  // ---- 2. a new sign-up: the questions come right after, and nothing else is reachable
  await page.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100);
  check('sign-up form announces the questions and no longer says an organizer sets the level', /10 short questions/.test(await page.textContent('.authcard')) && !/organizer sets your level/i.test(await page.textContent('.authcard')));
  await page.fill('#auName', 'Zoe New'); await page.fill('#auEmail', 'zoe@example.com'); await page.fill('#auPass', 'secret1'); await page.click('[data-act="auth-register"]'); await sleep(500);
  let t = await card(page);
  check('after signing up the questionnaire is on screen: title, intro, question 1 of 10', /^Find your playing level/.test(t) && /Question 1 of 10/.test(t) && /How long have you been playing volleyball regularly\?/.test(t) && /You answer only once/.test(t), t.slice(0, 200));
  check('the intro says what is kept: "Only the level is saved, not your answers."', /Only the level is saved, not your answers\./.test(t), t.slice(0, 330));
  check('it is mandatory: no list, no join button, no tabs, no skip for a player', !(await page.$('[data-act="join"]')) && !(await page.$('.lists')) && !(await page.$('[data-act="survey-skip"]')) && !(await page.$('.tabsbar')) && !!(await page.$('.svcard [data-act="logout"]')));
  check('four answers, no points visible anywhere', (await page.$$('.svopt')).length === 4 && !/\b[0-3] (points?|puan)\b/i.test(t) && !/points|puan/i.test(t));
  const zoe = await page.evaluate(() => window.__fake.user.uid);
  let d = await dump();
  check('the new profile has no level yet', d['players/' + zoe] && !('lvl' in d['players/' + zoe]) && !('surveyAt' in d['players/' + zoe]), d['players/' + zoe]);
  // answering: 14 points = level 4 (the example of the document): 3,3,2,2,2,2,0,0,0,0
  await pick(page, 3); t = await card(page);
  check('an answer moves on to question 2; the intro is gone', /Question 2 of 10/.test(t) && /How often have you played beach volleyball\?/.test(t) && !/You answer only once/.test(t), t.slice(0, 160));
  await page.click('[data-act="survey-back"]'); await sleep(60);
  check('Back returns to question 1 with the answer still marked; Next goes forward without picking again', /Question 1 of 10/.test(await card(page)) && (await page.$$eval('.svopt', b => b.map(x => x.getAttribute('aria-checked')).join(','))) === 'false,false,false,true' && !!(await page.$('[data-act="survey-next"]')));
  await page.click('[data-act="survey-next"]'); await sleep(60);
  check('an unanswered question has no Next button', /Question 2 of 10/.test(await card(page)) && !(await page.$('[data-act="survey-next"]')));
  for (const v of [3, 2, 2]) await pick(page, v);
  check('question 5 shows its own fourth answer', /Question 5 of 10/.test(await card(page)) && /even under match pressure/.test((await page.$$eval('.svopt', b => b.map(x => x.textContent)))[3]));
  // a reload in the middle: nothing was stored, the questions start again
  await page.reload(); await sleep(500);
  d = await dump();
  check('reload in the middle: still mandatory, starts at question 1, nothing stored', /Question 1 of 10/.test(await card(page)) && !('lvl' in d['players/' + zoe]) && !Object.keys(d).some(k => /survey|answers/i.test(k)));
  // a double tap: the second tap lands on the same spot, which by then holds an answer of question 2
  await sleep(430); await (await page.$$('.svopt'))[3].click(); await sleep(40); await (await page.$$('.svopt'))[3].click(); await sleep(80); t = await card(page);
  check('a double tap does not answer the next question unseen: question 2 is up, nothing marked', /Question 2 of 10/.test(t) && (await page.$$eval('.svopt', b => b.map(x => x.getAttribute('aria-checked')).join(','))) === 'false,false,false,false' && !(await page.$('[data-act="survey-next"]')), t.slice(0, 80));
  for (const v of [3, 2, 2, 2, 2, 0, 0, 0]) await pick(page, v);
  check('a moment later answers count again: question 10 of 10 before the last answer', /Question 10 of 10/.test(await card(page)));
  await pick(page, 0); t = await card(page);
  check('after the last answer: a step to confirm, with Back', /10 of 10 answered/.test(t) && /You answer only once/.test(t) && !!(await page.$('[data-act="survey-save"]')) && !!(await page.$('[data-act="survey-back"]')), t.slice(0, 200));
  await page.click('[data-act="survey-back"]'); await sleep(60);
  check('Back from the confirm step shows question 10 with its answer', /Question 10 of 10/.test(await card(page)) && (await page.$$eval('.svopt', b => b.map(x => x.getAttribute('aria-checked')).join(','))) === 'true,false,false,false');
  await page.click('[data-act="survey-next"]'); await sleep(60);
  await page.click('[data-act="survey-save"]'); await sleep(500);
  t = await card(page);
  check('result: "Your suggested starting level · 4 — Developing"', /^Your suggested starting level · 4 — Developing/.test(t) && /An organizer can change your level at any time/.test(t) && (await page.textContent('.svres .n')) === '4', t.slice(0, 160));
  d = await dump(); const zp = d['players/' + zoe];
  check('stored: lvl 4 and the time, and nothing else (no answers, no total)', zp.lvl === 4 && !!zp.surveyAt && Object.keys(zp).sort().join(',') === 'createdAt,email,lvl,name,surveyAt', Object.keys(zp));
  const lg = await logs('level-self');
  check('one activity log line for it, with the level only', lg.length === 1 && lg[0].name === 'Zoe New' && lg[0].uid === zoe && lg[0].detail === '4 · Developing' && lg[0].by === zoe, lg);
  check('nothing was refused by the rules', (await denials()).length === 0, await denials());
  await page.click('[data-act="survey-continue"]'); await sleep(250);
  check('Continue leads to the page; "Your level 4 · Developing" on the main page; Join is there', !(await page.$('.svcard')) && /Your level\s*4 · Developing/.test(await page.textContent('.mylevel')) && !!(await page.$('button[data-act="join"]')), await page.textContent('.mylevel').catch(() => ''));
  await page.reload(); await sleep(500);
  check('once only: after a reload the questions do not come back', !(await page.$('.svcard')) && /4 · Developing/.test(await page.textContent('.mylevel')));
  // ---- 3. the rules: once, own profile, only lvl + surveyAt
  const rw = async (pg, patch) => { const uid = patch.__uid; const clean = Object.assign({}, patch); delete clean.__uid; return pg.evaluate(async ([pt, uid]) => { const u = window.__fake.user; const data = {}; for (const k in pt) data[k] = pt[k] === '__ts' ? firebase.firestore.FieldValue.serverTimestamp() : pt[k]; try { await firebase.firestore().collection('players').doc(uid || u.uid).update(data); return 'ok'; } catch (e) { return String(e.code || e.message); } }, [clean, uid]); };
  check('a second answer is refused by the rules', /permission-denied/.test(await rw(page, { lvl: 9, surveyAt: '__ts' })) && (await dump())['players/' + zoe].lvl === 4);
  check('a player cannot change the own level afterwards', /permission-denied/.test(await rw(page, { lvl: 9 })));
  await logout(page); await google(page, 'eve@example.com', 'Eve');
  check('Eve (no level): the questionnaire is there after logging in', /Question 1 of 10/.test(await card(page)));
  check('rules: level 11 refused', /permission-denied/.test(await rw(page, { lvl: 11, surveyAt: '__ts' })));
  check('rules: level 0 refused', /permission-denied/.test(await rw(page, { lvl: 0, surveyAt: '__ts' })));
  check('rules: a level as text refused', /permission-denied/.test(await rw(page, { lvl: '5', surveyAt: '__ts' })));
  check('rules: level without the time refused', /permission-denied/.test(await rw(page, { lvl: 5 })));
  check('rules: the time without a level refused', /permission-denied/.test(await rw(page, { surveyAt: '__ts' })));
  check('rules: a made-up time refused', /permission-denied/.test(await page.evaluate(async () => { try { await firebase.firestore().collection('players').doc(window.__fake.user.uid).update({ lvl: 5, surveyAt: new window.__fake.Timestamp(1) }); return 'ok'; } catch (e) { return String(e.code || e.message); } })));
  check('rules: nothing else may ride along (old level field, name)', /permission-denied/.test(await rw(page, { lvl: 5, surveyAt: '__ts', level: 5 })) && /permission-denied/.test(await rw(page, { lvl: 5, surveyAt: '__ts', name: 'Hacker' })));
  check('rules: not on somebody else\'s profile', /permission-denied/.test(await rw(page, { lvl: 5, surveyAt: '__ts', __uid: 'uFay' })));
  check('rules: a log line "level-self" without the answer in the same write is refused', /permission-denied/.test(await page.evaluate(async () => { const u = window.__fake.user; try { await firebase.firestore().collection('log').doc().set({ sessionId: '', type: 'level-self', name: 'Eve', uid: u.uid, key: '', detail: '10 · Advanced', by: u.uid, byName: 'Eve', at: firebase.firestore.FieldValue.serverTimestamp() }); return 'ok'; } catch (e) { return String(e.code || e.message); } })));
  d = await dump(); check('after all refused attempts Eve still has no level', !('lvl' in d['players/uEve']) && !('surveyAt' in d['players/uEve']), d['players/uEve']);
  // every level is reachable through the page: Eve answers for 30 points
  const lvE = await SV(page, 3, { wait: 0 });
  check('30 points: level 10 · Advanced', lvE === 10 && (await dump())['players/uEve'].lvl === 10 && /10 · Advanced/.test(await page.textContent('.mylevel')));
  await logout(page);

  // ---- 4. existing players
  await google(page, 'ana@example.com', 'Ana');
  check('Ana has a level: no questions', !(await page.$('.svcard')) && /6 · Experienced/.test(await page.textContent('.mylevel')));
  await logout(page); await google(page, 'ben@example.com', 'Ben');
  check('Ben has only the old 1–5 pick: the questions are mandatory at this visit', /Question 1 of 10/.test(await card(page)) && !(await page.$('button[data-act="join"]')));
  const lvB = await SV(page, PICKS_FOR[2], { wait: 0 }); d = await dump();
  check('Ben answers (5 points): level 2 · Basics; the old pick stays stored as it was', lvB === 2 && d['players/uBen'].lvl === 2 && d['players/uBen'].level === 3 && !!d['players/uBen'].surveyAt, d['players/uBen']);
  await logout(page); await google(page, 'dia@example.com', 'Dia');
  check('Dia answered once and was set back to Unknown: not asked again, no button for it', !(await page.$('.svcard')) && /Unknown/.test(await page.textContent('.mylevel')) && !(await page.$('[data-act="survey-open"]')) && /Not set yet/.test(await page.textContent('.mylevel')), await page.textContent('.mylevel').catch(() => ''));
  check('for her the rules refuse an answer too', /permission-denied/.test(await rw(page, { lvl: 5, surveyAt: '__ts' })));
  await logout(page);

  // ---- 5. organizers
  await google(org, 'org2@example.com', 'Selin');
  t = await card(org);
  check('an organizer without a level gets the questions too, with "Not now"', /Question 1 of 10/.test(t) && !!(await org.$('[data-act="survey-skip"]')), t.slice(0, 120));
  await org.click('[data-act="survey-skip"]'); await sleep(200);
  check('"Not now": the organizer tools are reachable; the main page offers the questions', !(await org.$('.svcard')) && !!(await org.$('.org')) && !!(await org.$('.mylevel [data-act="survey-open"]')) && !('lvl' in (await dump())['players/uOrg2']));
  // a session limited to levels, people without a level not allowed: an organizer is not held to it (v31), with or without a level
  await org.click('.lvfield .chip[data-lo="5"]'); await sleep(120); await org.uncheck('#evLvUnknown'); await sleep(80); await org.click('[data-act="ev-update"]'); await sleep(450);
  const cOrg = await org.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => !x.classList.contains('authcard') && x.querySelector('.lvfor')); return c ? { h3: [...c.querySelectorAll('h3')].map(h => h.textContent.trim()).join('|'), lvfor: c.querySelector('.lvfor').textContent.replace(/\s+/g, ' ').trim(), warn: !!c.querySelector('.lvwarn'), join: !!c.querySelector('[data-act="join"]') } : null; });
  check('a session for levels 5 to 6 only: the organizer without a level is not held to it. "Join this session", the Join button, the line "As an organizer you can join anyway.", no warning and no detour over the questions', !!cOrg && cOrg.h3 === 'Join this session' && cOrg.join && !cOrg.warn && /Levels 5–6 · Experienced/.test(cOrg.lvfor) && /As an organizer you can join anyway\./.test(cOrg.lvfor) && !(await org.$('.lvwarn')), cOrg);
  check('… the questions stay on offer under "Your level"', !!(await org.$('.mylevel [data-act="survey-open"]')));
  await org.click('.lvfield .chip[data-lo="0"]'); await sleep(120); await org.click('[data-act="ev-update"]'); await sleep(450); // open to all levels again for the rest
  check('(the session is open to all levels again: Join button back, no warning)', !(await org.$('.lvwarn')) && !!(await org.$('[data-act="join"]')) && org.__errs.length === 0, org.__errs);
  await org.click('.mylevel [data-act="survey-open"]'); await sleep(150);
  check('"Answer the 10 questions" opens them again', /Question 1 of 10/.test(await card(org)));
  await org.click('[data-act="survey-skip"]'); await sleep(150);
  await org.reload(); await sleep(500);
  check('at the next visit the organizer is asked again', /Question 1 of 10/.test(await card(org)));
  await org.click('[data-act="survey-skip"]'); await sleep(150);
  // Players page
  await org.click('.orgbtns [data-act="players-open"]'); await sleep(300);
  const chips = await org.$$eval('.chips:not(.ptabs) .chip', b => b.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  check('Players filters: Everyone, Unknown, Basics 1–2, Developing 3–4, Experienced 5–6, Advanced 7–10', chips.map(c => c.replace(/ \d+$/, '')).join('|') === 'Everyone|Unknown|Basics 1–2|Developing 3–4|Experienced 5–6|Advanced 7–10', chips);
  const optsZ = await org.$$eval('.prow select[data-label="Zoe New"] option', o => o.map(x => x.textContent.trim()));
  check('level menu labels follow the groups (3 · Developing, 4 · Developing, 7 · Advanced)', optsZ.includes('2 · Basics') && optsZ.includes('3 · Developing') && optsZ.includes('4 · Developing') && optsZ.includes('5 · Experienced') && optsZ.includes('6 · Experienced') && optsZ.includes('7 · Advanced') && optsZ.includes('10 · Advanced') && !optsZ.some(o => /Expert/.test(o)), optsZ);
  const rowText = name => org.$$eval('.prow', (rows, n) => { const r = rows.find(x => x.querySelector('.n').textContent === n); return r ? r.textContent.replace(/\s+/g, ' ') : ''; }, name);
  check('the Players page says who answered the questions', /answered the level questions/.test(await rowText('Zoe New')) && /answered the level questions/.test(await rowText('Dia')) && !/answered the level questions/.test(await rowText('Ana')) && !/answered the level questions/.test(await rowText('Cem')), [await rowText('Zoe New'), await rowText('Cem')]);
  check('Players intro explains where levels come from', /starting level from the 10 questions/.test(await org.textContent('.card')));
  // the organizer changes a level that came from the questions
  await org.selectOption('.prow select[data-label="Zoe New"]', '6'); await sleep(350);
  d = await dump();
  check('the organizer can change the level at any time (4 → 6); the time of the answer stays', d['players/' + zoe].lvl === 6 && !!d['players/' + zoe].surveyAt && (await denials(org)).length === 0, [d['players/' + zoe], await denials(org)]);
  await org.selectOption('.prow select[data-label="Zoe New"]', '0'); await sleep(350);
  d = await dump(); check('… also back to Unknown', !('lvl' in d['players/' + zoe]) && !!d['players/' + zoe].surveyAt, d['players/' + zoe]);
  await google(page, 'zoe@example.com', 'Zoe New').catch(() => {}); // she registered with a password: log in with it
  if (!(await page.evaluate(() => !!window.__fake.user))) { await page.click('.status [data-act="auth-open"]:not([data-mode])').catch(() => {}); await sleep(80); await page.fill('#auEmail', 'zoe@example.com'); await page.fill('#auPass', 'secret1'); await page.click('[data-act="auth-login"]'); await sleep(400); }
  check('Zoe, set back to Unknown by the organizer, is not asked again', !(await page.$('.svcard')) && /Unknown/.test(await page.textContent('.mylevel')), await page.textContent('.mylevel').catch(() => 'no level line'));
  await logout(page);
  // a level set by the organizer while the player is answering
  await google(page, 'fay@example.com', 'Fay'); await pick(page, 1); await pick(page, 1);
  check('Fay is in the middle of the questions', /Question 3 of 10/.test(await card(page)));
  await org.selectOption('.prow select[data-label="Fay"]', '8'); await sleep(450);
  check('the organizer sets her level meanwhile: the questions go away, the level shows, no error', !(await page.$('.svcard')) && /8 · Advanced/.test(await page.textContent('.mylevel')) && page.__errs.length === 0, page.__errs);
  d = await dump(); check('her profile carries the organizer\'s level and no answer time', d['players/uFay'].lvl === 8 && !('surveyAt' in d['players/uFay']));
  await logout(page);
  // the log
  await org.click('.backbar [data-act="players-close"]'); await sleep(150); await org.click('[data-act="log-open"]'); await sleep(350);
  const logText = (await org.textContent('.card')).replace(/\s+/g, ' ');
  check('activity log: "Zoe New answered the level questions: 4 · Developing"; filter Accounts shows it', /Zoe New answered the level questions: 4 · Developing/.test(logText) && /Eve answered the level questions: 10 · Advanced/.test(logText) && /Ben answered the level questions: 2 · Basics/.test(logText), logText.slice(0, 300));
  await org.click('.chip[data-act="log-type"][data-t="account"]'); await sleep(150);
  check('… under the filter "Accounts"', /answered the level questions/.test(await org.textContent('.card')));
  await org.click('.lang .lg[data-l="tr"]'); await sleep(200);
  check('… and in Turkish', /Zoe New seviye sorularını yanıtladı: 4 · Developing/.test((await org.textContent('.card')).replace(/\s+/g, ' ')), (await org.textContent('.card')).replace(/\s+/g, ' ').slice(0, 300));
  await org.click('.lang .lg[data-l="en"]'); await sleep(150);

  // ---- 6. in Turkish, switching in the middle
  await google(page, 'cem@example.com', 'Cem');
  await page.click('.lang .lg[data-l="tr"]'); await sleep(200);
  check('Turkish intro on question 1, with the sentence about what is saved', /10 kısa soru/.test(await card(page)) && /Yalnızca seviyen kaydedilir, cevapların kaydedilmez\./.test(await card(page)), (await card(page)).slice(0, 300));
  await page.click('.lang .lg[data-l="en"]'); await sleep(200);
  await pick(page, 2); await pick(page, 2);
  await page.click('.lang .lg[data-l="tr"]'); await sleep(200); t = await card(page);
  check('switching to Turkish in the middle keeps the place and the answers', /^Oyun Seviyeni Belirle/.test(t) && /Soru 3 \/ 10/.test(t) && t.includes(DOC.q[2]) && DOC.skill.every(o => t.includes(o)), t.slice(0, 200));
  await page.click('[data-act="survey-back"]'); await sleep(60);
  check('… the earlier answer is still marked', (await page.$$eval('.svopt', b => b.map(x => x.getAttribute('aria-checked')).join(','))) === 'false,false,true,false' && (await card(page)).includes(DOC.q[1]));
  await page.click('[data-act="survey-next"]'); await sleep(60);
  for (const v of [2, 2, 2, 2, 2, 2, 2, 2]) await pick(page, v);
  t = await card(page); check('Turkish confirm step', /10 sorudan 10 tanesi yanıtlandı/.test(t) && /Seviyemi göster/.test(t), t.slice(0, 160));
  await page.click('[data-act="survey-save"]'); await sleep(500); t = await card(page);
  check('Turkish result in the wording of the document: "Önerilen başlangıç seviyen · 5 — Experienced"', /^Önerilen başlangıç seviyen · 5 — Experienced/.test(t), t.slice(0, 120));
  d = await dump(); check('the stored log detail is English whatever the language of the page', (await logs('level-self')).some(e => e.name === 'Cem' && e.detail === '5 · Experienced') && d['players/uCem'].lvl === 5);
  await page.click('[data-act="survey-continue"]'); await sleep(200); await page.click('.lang .lg[data-l="en"]'); await sleep(150); await logout(page);
  // an organizer answers after all: the same once-only write as for a player (the organizer rule alone would not allow the time)
  await org.click('[data-act="log-close"]'); await sleep(200); await org.click('.mylevel [data-act="survey-open"]'); await sleep(200);
  const lvO = await SV(org, PICKS_FOR[8], { wait: 0 }); d = await dump();
  check('an organizer who answers gets the level like everyone (26 points: 8 · Advanced), with the log line', lvO === 8 && d['players/uOrg2'].lvl === 8 && !!d['players/uOrg2'].surveyAt && (await logs('level-self')).some(e => e.name === 'Selin' && e.detail === '8 · Advanced') && (await denials(org)).length === 0 && /8 · Advanced/.test(await org.textContent('.mylevel')), [d['players/uOrg2'], await denials(org)]);
  check('… and is not asked again; "Answer the 10 questions" is gone', !(await org.$('.svcard')) && !(await org.$('[data-act="survey-open"]')));
  check('no page errors', page.__errs.length === 0 && org.__errs.length === 0, [page.__errs, org.__errs]);
  await ctx.close();

  // ---- 7. the new page with the rules that are live today (v27): the answer cannot be saved, the player is not locked out
  {
    const c2 = await newCtx('v27', 'b'); const pg = await mkPage(c2); await pg.goto('file://' + p); await sleep(300);
    await pg.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100);
    await pg.fill('#auName', 'Old Rules'); await pg.fill('#auEmail', 'old@example.com'); await pg.fill('#auPass', 'secret1'); await pg.click('[data-act="auth-register"]'); await sleep(500);
    check('[page v28 + rules v27] sign-up works and the questions show', /Question 1 of 10/.test(await card(pg)));
    for (let i = 0; i < 10; i++) await pick(pg, 2);
    await pg.click('[data-act="survey-save"]'); await sleep(500); const tt2 = await card(pg);
    check('[page v28 + rules v27] saving is refused with a clear message, and the player may continue without a level', /could not be saved: this page is newer than the database rules/.test(tt2) && !!(await pg.$('[data-act="survey-skip"]')), tt2.slice(0, 260));
    const dd = await pg.evaluate(() => window.__fake.dump()); const uid = await pg.evaluate(() => window.__fake.user.uid);
    check('[page v28 + rules v27] nothing half-written: no level, no log line', !('lvl' in dd['players/' + uid]) && !('surveyAt' in dd['players/' + uid]) && !Object.keys(dd).some(k => k.startsWith('log/') && dd[k].type === 'level-self'));
    await pg.click('[data-act="survey-skip"]'); await sleep(200);
    check('[page v28 + rules v27] "Continue without a level": the page works, level Unknown, joining an open session works', !(await pg.$('.svcard')) && /Unknown/.test(await pg.textContent('.mylevel')) && !!(await pg.$('button[data-act="join"]')));
    // The session gets limited to levels 5 to 6, people without a level not allowed. This player has no level and can
    // still answer the questions, so the card names that way out (v29). Until v31 this was shown with an organizer
    // who had tapped "Not now"; organizers are no longer held to a range, so a player shows it.
    const sk = await pg.evaluate(() => Object.keys(window.__fake.dump()).filter(k => k.indexOf('sessions/') === 0)[0]);
    const range = on => pg.evaluate(([k, on]) => { const f = window.__fake; f.seed(k, Object.assign({}, f.store.get(k), on ? { minLevel: 5, maxLevel: 6, allowUnknown: false } : { minLevel: null, maxLevel: null, allowUnknown: false })); }, [sk, on]);
    await range(true); await sleep(350);
    const wPl = await pg.$eval('.lvwarn', e => { const c = e.closest('.card'); return { h3: [...c.querySelectorAll('h3')].map(h => h.textContent.trim()).join('|'), warn: e.textContent.replace(/\s+/g, ' ').trim(), card: c.textContent.replace(/\s+/g, ' ').trim(), btn: !!e.querySelector('[data-act="survey-open"]') }; }).catch(() => null);
    check('no level yet and the questions still open: heading "Your level is not set yet", the warning points to the 10 questions with a button instead of "ask an organizer"', !!wPl && wPl.h3 === 'Your level is not set yet' && /You can't join this session yet: your level has not been set\./.test(wPl.warn) && /levels 5–6 · Experienced/.test(wPl.warn) && /Answer the 10 level questions to get your level/.test(wPl.warn) && !/organizer/i.test(wPl.warn) && wPl.btn && !/Join this session/.test(wPl.card) && !/spots? left/.test(wPl.card) && !(await pg.$('[data-act="join"]')), wPl);
    await pg.click('.lang .lg[data-l="tr"]'); await sleep(200);
    const wTr = await pg.$eval('.lvwarn', e => ({ h3: e.closest('.card').querySelector('h3').textContent.trim(), warn: e.textContent.replace(/\s+/g, ' ').trim() }));
    check('… the same in Turkish', wTr.h3 === 'Seviyen henüz belirlenmedi' && /seviyen belirlenmemiş\./.test(wTr.warn) && /10 seviye sorusunu yanıtla/.test(wTr.warn) && /10 soruyu yanıtla$/.test(wTr.warn), wTr);
    await pg.click('.lang .lg[data-l="en"]'); await sleep(200);
    await pg.click('.lvwarn [data-act="survey-open"]'); await sleep(200);
    check('the button in the warning opens the questions', !!(await pg.$('.svcard')) && !!(await pg.$('[data-act="survey-skip"]')), (await card(pg)).slice(0, 160));
    await pg.click('[data-act="survey-skip"]'); await sleep(150);
    await range(false); await sleep(350); // open to all levels again
    await pg.click('button[data-act="join"]'); await sleep(400);
    check('[page v28 + rules v27] … joined', /You're in/.test(await pg.textContent('.wrap')) && pg.__errs.length === 0, pg.__errs);
    await c2.close();
  }
  // ---- 8. demo mode
  {
    const c3 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const pg = await mkPage(c3); await pg.goto('file://' + SRC); await sleep(400);
    await pg.click('[data-act="org-open"]'); await pg.click('[data-act="org-demo"]'); await sleep(300);
    check('[demo] the demo organizer is never asked', !(await pg.$('.svcard')) && !!(await pg.$('.org')));
    await pg.click('.status [data-act="logout"]'); await sleep(200);
    await pg.click('.card button[data-act="auth-open"]'); await sleep(80); await pg.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(80);
    await pg.fill('#auName', 'Demo Kid'); await pg.fill('#auEmail', 'kid@example.com'); await pg.fill('#auPass', 'secret12'); await pg.click('[data-act="auth-register"]'); await sleep(300);
    check('[demo] a new demo account gets the questions', /Question 1 of 10/.test(await card(pg)));
    const lv = await SV(pg, PICKS_FOR[7], { wait: 0 });
    const st = await pg.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const pl = Object.values(db.players).find(x => x.name === 'Demo Kid'); return { pl, log: Object.values(db.log).filter(l => l.type === 'level-self').length }; });
    check('[demo] 24 points: level 7 · Advanced, stored on this device with one log line', lv === 7 && st.pl.lvl === 7 && !!st.pl.surveyAt && st.log === 1 && /7 · Advanced/.test(await pg.textContent('.mylevel')), st);
    const again = await pg.evaluate(async () => { try { await window.__vb.B.saveSurvey(2, { type: 'level-self', name: 'Demo Kid' }); return 'ok'; } catch (e) { return String(e.code || e.message); } });
    check('[demo] a second answer is refused there too', /permission-denied|not allowed/.test(again), again);
    const tabs = await pg.$$('.tab'); await tabs[1].click(); await sleep(200);
    check('[demo] the example session for Basics (1–2) is not open to level 7: warning with the reason', /can't join this session: it is not open to your level/i.test(await pg.textContent('.wrap')) && /Levels 1–2 · Basics/.test(await pg.textContent('.wrap')), (await pg.textContent('.lvwarn').catch(() => '')).slice(0, 200));
    check('[demo] no page errors', pg.__errs.length === 0, pg.__errs);
    await c3.close();
  }
  await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
