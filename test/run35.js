// Cash face to face (build v32, version 2.3). Koray, 27 Nov 2026: "Add an option as 'will be paid cash face to
// face'. And let organizer to be able to mark this and let user to choose 'I will pay cash face to face'. If user
// chooses this, organizer needs to approve. When I generate roster, include people 'paid' and 'Will be paid cash
// face to face' people and only people that has been approved by the organizer. Rest of the functionality stays
// same, still organizer can include people manually even though if they are not paid, but they are not part of the
// automatic roster generation."
//
// A player asks ("I will pay cash face to face") or takes that back; an organizer approves or declines, or sets and
// clears the mark with the tick "cash" in the list. A row shows one answer: with "cash" set only that tick, with "paid"
// set only that one (Koray, 27 Nov 19:00: "hide the paid checkbox if cash is clicked and hide the cash checkbox if paid
// is clicked"). "Generate roster" takes who is paid and who is approved for
// cash; a request alone counts as little as "I've paid" alone. Reminders leave the approved people out. The session
// summary keeps who was down for cash, and a reopened session shows the same marks again. Many requests are approved
// in batches. The organizer's okay stays with a sign-up through leaving and joining again, like a paid mark. Runs with
// the rules of this build (v32); a page of build v31 (live before) is open next to it, and the new page is also run
// against the rules that are live today (v28).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = process.env.OLD || '/home/claude/fbwork/v12/index.v31.html';   // the page that was live before
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const J = x => JSON.stringify(x);
// One organizer and ten players. Nine are on the list of a session for 12 (fee 8 €): Ana, Ben, Cem and Dia have paid,
// Eve, Fay, Gus, Hal and Ida have not. Jan is not on the list.
const seed = () => { if (window.top !== window) return;
  const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const A = d.toISOString().slice(0, 10); window.__A = A;
  const P = [['uOrg', 'Gürkan', 'organizer'], ['uAna', 'Ana', 'ana'], ['uBen', 'Ben', 'ben'], ['uCem', 'Cem', 'cem'], ['uDia', 'Dia', 'dia'], ['uEve', 'Eve', 'eve'], ['uFay', 'Fay', 'fay'], ['uGus', 'Gus', 'gus'], ['uHal', 'Hal', 'hal'], ['uIda', 'Ida', 'ida'], ['uJan', 'Jan', 'jan']];
  P.forEach(([uid, name, mail]) => f.seedAccount(mail + '@example.com', { uid, name }));
  if (f.store.size) return;
  f.seed('admins/organizer@example.com', {});
  f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionIds: [A], currentSessionId: A, levelsConverted: true, pageUrl: 'https://example.com/v/' });
  f.seed('sessions/' + A, { date: A, time: '19:00', place: 'East61', capacity: 12, benchCap: 4, price: '8 €', note: '', opensAt: '', opensAtTs: null, startsAtTs: new f.Timestamp(new Date(A + 'T19:00').getTime()), duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: new f.Timestamp(Date.now() - 86400e3) });
  P.forEach(([uid, name, mail], i) => { f.seed('players/' + uid, { name, lvl: 3 + (i % 5), email: mail + '@example.com', createdAt: new f.Timestamp(1 + i) }); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
  P.slice(1, 10).forEach(([uid, name], i) => f.seed('signups/' + A + '_' + uid, { sessionId: A, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: i < 4, noshow: false, guestOf: '', addedBy: 'self' }));
};
const mkPage = async (ctx, file, w) => { const page = await ctx.newPage(); if (w) await page.setViewportSize({ width: w, height: 800 }); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); page.__errs = errs; await page.goto('file://' + file); await sleep(300); return page; };
const google = async (page, email, name) => { await page.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await page.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await page.click('[data-act="auth-google"]'); await sleep(350); await SV(page); if (await page.$('[data-act="survey-later"]')) { await page.click('[data-act="survey-later"]'); await sleep(120); } };
// what a page shows
const toastText = page => page.evaluate(() => { const t = document.querySelector('#vb-toast'); return t ? t.textContent : ''; });
const myCard = page => page.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => x.querySelector('[data-act="leave-ask"], [data-act="leave-cancel"], [data-act="leave-yes"]')); if (!c) return null; const q = s => c.querySelector(s);
  return { pill: [...c.querySelectorAll('.actions .pill')].map(x => x.textContent.trim()).join(' | '), paidTick: !!q('input[data-act="paid-claim"]'), cashTick: !!q('input[data-act="cash-ask"]'), ticked: [...c.querySelectorAll('.payacts input:checked')].length, unask: (q('[data-act="cash-unask"]') || {}).textContent || '', unclaim: !!q('[data-act="paid-unclaim"]'), no: (q('.cashno') || {}).textContent || '', labels: [...c.querySelectorAll('.payacts .chk')].map(x => x.textContent.trim()).join(' | '), text: c.textContent.replace(/\s+/g, ' ') }; });
const orgRow = (page, key) => page.evaluate(k => { const any = document.querySelector('input[data-act="paid-toggle"][data-key="' + k + '"], input[data-act="cash-toggle"][data-key="' + k + '"]'); if (!any) return null; const r = any.closest('.row'); const cb = r.querySelector('input[data-act="paid-toggle"]'); const cash = r.querySelector('input[data-act="cash-toggle"]'); const d = r.querySelector('.decide.cashask');
  return { paid: cb ? cb.checked : null, cash: cash ? cash.checked : null, cashLabel: cash ? cash.closest('label').textContent.trim() : '', cashTitle: cash ? cash.closest('label').title : '', pills: [...r.querySelectorAll('.right .pill')].map(x => x.textContent.trim()).join(' | '), ask: d ? d.querySelector('span').textContent : '', askBtns: d ? [...d.querySelectorAll('button')].map(b => b.textContent.trim()).join(' | ') : '' }; }, key);
const sub = (page, title) => page.evaluate(t => { const s = [...document.querySelectorAll('.sub')].find(x => (x.querySelector('h2') || {}).textContent.trim().indexOf(t) === 0); return s ? s.textContent.replace(/\s+/g, ' ').trim() : null; }, title);
const remind = page => page.evaluate(() => { const a = [...document.querySelectorAll('.sub a[href^="https://wa.me/?text="]')].find(x => x.closest('.sub').querySelector('.cashline, [data-act="allpaid-ask"]')); return a ? decodeURIComponent(a.getAttribute('href').split('text=')[1]) : null; });
const teamNames = page => page.evaluate(() => [...document.querySelectorAll('.team[data-team]')].map(t => [...t.querySelectorAll('.chip[data-act="roster-chip"]')].map(c => ({ n: c.textContent.trim(), dashed: c.classList.contains('unpaid'), title: c.title }))));
const poolNames = page => page.evaluate(() => [...document.querySelectorAll('[data-drop="pool"] .chip[data-act="roster-pool"]')].map(c => ({ n: c.textContent.trim(), dashed: c.classList.contains('unpaid') })));

(async () => {
  const p = path.join(__dirname, 'fb35.html'); fs.writeFileSync(p, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
  const hasOld = fs.existsSync(OLD); const pOld = path.join(__dirname, 'fb35old.html'); if (hasOld) fs.writeFileSync(pOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
  const browser = await chromium.launch();
  const newCtx = async (ver, channel) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-GB' }); await ctx.addInitScript(([v, c]) => { if (window.top !== window) return; if (v) window.__rulesVersion = v; window.__fakeChannel = c; }, [ver, channel]); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed); return ctx; };

  // =================== A. the rules of this build
  {
    const ctx = await newCtx('', 'a');
    const org = await mkPage(ctx, p), eve = await mkPage(ctx, p), fay = await mkPage(ctx, p), jan = await mkPage(ctx, p), old = await mkPage(ctx, hasOld ? pOld : p);
    const A = await org.evaluate(() => window.__A); const K = u => A + '_' + u;
    const dump = () => org.evaluate(() => window.__fake.dump());
    const denials = page => page.evaluate(() => (window.__fake.denials || []).map(d => d.join(' + ')));
    const logs = async type => { const d = await dump(); return Object.keys(d).filter(k => k.startsWith('log/')).map(k => d[k]).filter(e => !type || e.type === type); };
    const su = async uid => (await dump())['signups/' + K(uid)];
    const write = (page, uid, patch) => page.evaluate(async ([k, patch]) => { const fsx = firebase.firestore(); const FV = firebase.firestore.FieldValue; const x = {}; Object.keys(patch).forEach(f => { x[f] = patch[f] === '__ts' ? FV.serverTimestamp() : patch[f] === '__del' ? FV.delete() : patch[f]; }); try { await fsx.collection('signups').doc(k).update(x); return 'written'; } catch (e) { return e.code; } }, [K(uid), patch]);
    const before = await dump();
    await google(org, 'organizer@example.com', 'Gürkan'); await google(eve, 'eve@example.com', 'Eve'); await google(fay, 'fay@example.com', 'Fay'); await google(jan, 'jan@example.com', 'Jan'); await google(old, 'gus@example.com', 'Gus');
    const sameSignups = (a, b) => J(Object.keys(a).filter(k => k.startsWith('signups/')).sort().map(k => [k, a[k]])) === J(Object.keys(b).filter(k => k.startsWith('signups/')).sort().map(k => [k, b[k]]));
    check('existing data: nine sign-ups without any of the new fields; opening the new page as organizer and as players changes none of them', sameSignups(before, await dump()) && Object.keys(before).filter(k => k.startsWith('signups/')).every(k => !('cash' in before[k]) && !('cashAskedAt' in before[k])) && (await logs()).length === 0, Object.keys(await dump()).filter(k => k.startsWith('log/')));

    // ---- 1. a player's card
    let c = await myCard(eve);
    check('Eve (not paid): "Pay 8 € to Gürkan", and two ticks to choose from: "I\'ve paid" and "I will pay cash face to face"', /Pay 8 € to Gürkan/.test(c.pill) && c.paidTick && c.cashTick && c.labels === "I've paid | I will pay cash face to face" && !c.unask && !c.no, c);
    let r = await orgRow(org, K('uEve'));
    check('organizer, her row: a tick "cash" above the tick "paid", both empty, nothing to decide', r && r.paid === false && r.cash === false && r.cashLabel === 'cash' && r.cashTitle === 'Will be paid cash face to face' && !r.ask, r);
    check('organizer, a paid row (Ana): only the tick "paid"', J(await orgRow(org, K('uAna'))) === J({ paid: true, cash: null, cashLabel: '', cashTitle: '', pills: '', ask: '', askBtns: '' }), await orgRow(org, K('uAna')));

    // ---- 2. the player asks, and takes it back
    await eve.click('[data-act="cash-ask"]'); await sleep(450); let s = await su('uEve'); const t1 = await toastText(eve); c = await myCard(eve);
    check('Eve ticks "I will pay cash face to face": the request is stored with the server\'s time, nothing else changes (not approved, not paid)', s.cashAskedAt && s.cashAskedAt.ms > 0 && !('cash' in s) && s.paid === false && s.status === 'active' && (await denials(eve)).length === 0, [s, await denials(eve)]);
    check('… logged as hers ("Eve wants to pay cash face to face"); she reads "Noted. An organizer has to approve it."', (await logs('cash-ask')).filter(e => e.uid === 'uEve' && e.by === 'uEve' && e.sessionId === A).length === 1 && /Noted\. An organizer has to approve it\./.test(t1), [await logs('cash-ask'), t1]);
    check('… her card: "Cash face to face? waiting for an organizer to approve", and one thing to do: take it back', /Cash face to face\? waiting for an organizer to approve/.test(c.pill) && c.unask === 'No cash after all, take it back' && !c.paidTick && !c.cashTick, c);
    r = await orgRow(org, K('uEve')); let pay = await sub(org, 'Payments'); let ros = await sub(org, 'Final roster');
    check('organizer, her row: "Wants to pay cash face to face." with Approve and Decline; the tick "cash" is still empty', r.ask === 'Wants to pay cash face to face.' && r.askBtns === 'Approve | Decline' && r.cash === false && r.paid === false, r);
    check('organizer, Payments: "Wants to pay cash face to face: Eve" with "Approve it"; she is still among those who have to pay', /Wants to pay cash face to face: Eve ?Approve it/.test(pay) && /Still to pay: Eve, Fay, Gus, Hal, Ida/.test(pay) && !/Cash face to face:/.test(pay) && /Paid: 4 of 9/.test(pay), pay);
    check('organizer, Final roster: a request does not count yet ("4 paid of 9 signed up · not paid yet: Eve, Fay, Gus, Hal, Ida.")', /4 paid of 9 signed up · not paid yet: Eve, Fay, Gus, Hal, Ida\./.test(ros), ros);
    await eve.click('[data-act="cash-unask"]'); await sleep(450); s = await su('uEve'); c = await myCard(eve);
    check('Eve takes it back: the request is gone from her sign-up, logged, both ticks are back; the organizer has nothing to decide', !('cashAskedAt' in s) && (await logs('cash-unask')).filter(e => e.uid === 'uEve').length === 1 && c.paidTick && c.cashTick && !c.unask && !(await orgRow(org, K('uEve'))).ask && !/Wants to pay cash/.test(await sub(org, 'Payments')) && (await denials(eve)).length === 0, [s, c]);

    // ---- 3. approve
    await eve.click('[data-act="cash-ask"]'); await sleep(450);
    await org.click('[data-act="cash-approve"][data-key="' + K('uEve') + '"]'); await sleep(500); s = await su('uEve'); const t2 = await toastText(eve); const t2o = await toastText(org); c = await myCard(eve); r = await orgRow(org, K('uEve')); pay = await sub(org, 'Payments'); ros = await sub(org, 'Final roster');
    check('she asks again and the organizer taps Approve: cash is set on her sign-up, the request is cleared, paid stays off', s.cash === true && !('cashAskedAt' in s) && s.paid === false && (await denials(org)).length === 0, [s, await denials(org)]);
    check('… logged as the organizer\'s ("Gürkan approved cash face to face for Eve"); the organizer reads "Eve: cash approved."', (await logs('cash-approved')).filter(e => e.key === K('uEve') && e.by === 'uOrg' && e.byName === 'Gürkan').length === 1 && /Eve: cash approved\./.test(t2o), [await logs('cash-approved'), t2o]);
    check('… Eve is told at once ("Cash face to face is approved. Bring the money to the session.") and her card says "Cash face to face · approved"', /Cash face to face is approved\. Bring the money to the session\./.test(t2) && c.pill === 'Cash face to face · approved' && c.paidTick && !c.cashTick && !c.unask, [t2, c]);
    check('organizer, her row: only the tick "cash" is left, set; the tick "paid" is hidden; nothing left to decide', r.cash === true && r.paid === null && !r.ask, r);
    check('organizer, Payments: "· cash face to face: 1", "Cash face to face: Eve", and she is no longer among those to remind', /Paid: 4 of 9 · collected 32 € · outstanding 40 € · cash face to face: 1/.test(pay) && /Still to pay: Fay, Gus, Hal, Ida ?Cash face to face: Eve/.test(pay) && !/Wants to pay cash/.test(pay), pay);
    const rem = await remind(org);
    check('… the reminder for WhatsApp names Fay, Gus, Hal and Ida, not Eve', /still to pay/.test(rem) && /Fay, Gus, Hal, Ida\./.test(rem) && !/Eve/.test(rem), rem);
    check('organizer, Final roster: "4 paid and 1 cash face to face of 9 signed up · not paid yet: Fay, Gus, Hal, Ida."', /4 paid and 1 cash face to face of 9 signed up · not paid yet: Fay, Gus, Hal, Ida\./.test(ros), ros);

    // ---- 4. decline, ask again, approve from Payments
    await fay.click('[data-act="cash-ask"]'); await sleep(450);
    await org.click('[data-act="cash-decline"][data-key="' + K('uFay') + '"]'); await sleep(500); s = await su('uFay'); const t3 = await toastText(fay); c = await myCard(fay);
    check('Fay asks, the organizer taps Decline: the request is cleared and the time of the "no" is kept; cash is not set', !('cashAskedAt' in s) && s.cashDeclinedAt && s.cashDeclinedAt.ms > 0 && !s.cash && (await logs('cash-declined')).filter(e => e.key === K('uFay') && e.by === 'uOrg').length === 1 && /Fay: cash not approved\./.test(await toastText(org)), [s, await logs('cash-declined')]);
    check('… Fay is told ("Cash face to face was not approved. Please pay ahead."), her card keeps saying so, and both ticks are back', /Cash face to face was not approved\. Please pay ahead\./.test(t3) && c.no === 'Cash face to face was not approved. Please pay ahead.' && c.paidTick && c.cashTick && /Pay 8 € to Gürkan/.test(c.pill), [t3, c]);
    await fay.click('[data-act="paid-claim"]'); await sleep(450); c = await myCard(fay);
    const c4 = c; await fay.click('[data-act="paid-unclaim"]'); await sleep(450); c = await myCard(fay);
    check('… she ticks "I\'ve paid" instead: "Paid? waiting…" without the "not approved" line; taken back, the line and both ticks return', /Paid\? waiting for the organizer to confirm/.test(c4.pill) && !c4.no && c4.unclaim && !!c.no && c.paidTick && c.cashTick && c.ticked === 0, [c4, c]);
    await fay.click('[data-act="cash-ask"]'); await sleep(450); c = await myCard(fay); pay = await sub(org, 'Payments');
    check('she can ask again: waiting once more, the "not approved" line is gone', /waiting for an organizer to approve/.test(c.pill) && !c.no && /Wants to pay cash face to face: Fay ?Approve it/.test(pay), [c, pay]);
    await org.click('[data-act="cash-approve-all"]'); await sleep(500); s = await su('uFay');
    check('"Approve it" in Payments approves her, and clears the earlier "no"', s.cash === true && !('cashAskedAt' in s) && !('cashDeclinedAt' in s) && /Cash approved: Fay/.test(await toastText(org)) && (await myCard(fay)).pill === 'Cash face to face · approved' && (await logs('cash-approved')).filter(e => e.key === K('uFay')).length === 1, s);

    // ---- 5. what the rules allow a player
    const D = [];
    D.push(['approving oneself (cash: true)', await write(jan, 'uJan', { cash: true })]);   // Jan is not on the list: no document at all
    await jan.click('[data-act="join"]'); await sleep(450);
    D.push(['approving oneself (cash: true)', await write(jan, 'uJan', { cash: true })]);
    D.push(['request together with the approval', await write(jan, 'uJan', { cashAskedAt: '__ts', cash: true })]);
    D.push(['request together with paid', await write(jan, 'uJan', { cashAskedAt: '__ts', paid: true })]);
    D.push(['a request with a time of its own', await write(jan, 'uJan', { cashAskedAt: 12345 })]);
    D.push(['a "no" of an organizer', await write(jan, 'uJan', { cashDeclinedAt: '__ts' })]);
    D.push(['a request on somebody else\'s sign-up', await write(jan, 'uHal', { cashAskedAt: '__ts' })]);
    check('the rules refuse a player: ' + [...new Set(D.map(x => x[0]))].join(' · '), D.every(x => x[1] === 'permission-denied' || x[1] === 'not-found') && D.slice(1).every(x => x[1] === 'permission-denied') && !('cash' in (await su('uJan'))) && !('cashAskedAt' in (await su('uJan'))) && !('cashAskedAt' in (await su('uHal'))), D);
    const logOnly = await jan.evaluate(async ([sid]) => { try { await firebase.firestore().collection('log').doc().set({ sessionId: sid, at: firebase.firestore.FieldValue.serverTimestamp(), type: 'cash-ask', name: 'Jan', uid: 'uJan', key: sid + '_uJan', by: 'uJan', byName: 'Jan' }); return 'written'; } catch (e) { return e.code; } }, [A]);
    check('… and a log line "wants to pay cash" without the request itself', logOnly === 'permission-denied', logOnly);
    check('… while the plain request, and taking it back, are accepted (Jan, through the rules directly)', (await write(jan, 'uJan', { cashAskedAt: '__ts' })) === 'written' && (await su('uJan')).cashAskedAt.ms > 0 && (await write(jan, 'uJan', { cashAskedAt: '__del' })) === 'written' && !('cashAskedAt' in (await su('uJan'))));

    // ---- 6. the organizer's own tick, without a request
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uGus') + '"]'); await sleep(450); s = await su('uGus');
    check('the organizer ticks "cash" for Gus, who did not ask: set, logged as "marked … as paying cash face to face"', s.cash === true && (await logs('cash')).filter(e => e.key === K('uGus') && e.by === 'uOrg').length === 1 && (await logs('cash-approved')).filter(e => e.key === K('uGus')).length === 0 && /Gus: cash ✓/.test(await toastText(org)), s);
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uHal') + '"]'); await sleep(400); await org.click('input[data-act="cash-toggle"][data-key="' + K('uHal') + '"]'); await sleep(450); s = await su('uHal');
    check('ticked for Hal and unticked again: off, logged as "removed the cash mark"', s.cash === false && (await logs('cash-undo')).filter(e => e.key === K('uHal')).length === 1 && /Hal: no cash mark/.test(await toastText(org)) && J([(await orgRow(org, K('uHal'))).cash, (await orgRow(org, K('uHal'))).paid]) === '[false,false]', s);
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uFay') + '"]'); await sleep(500); s = await su('uFay'); const t6 = await toastText(fay); c = await myCard(fay);
    check('the organizer takes the mark away from Fay (approved before): she is told ("Your cash mark was removed. Please pay ahead."), her card is back at "Pay 8 € to Gürkan" with both ticks, and the old "not approved" line does not come back', s.cash === false && /Your cash mark was removed\. Please pay ahead\./.test(t6) && /Pay 8 € to Gürkan/.test(c.pill) && c.paidTick && c.cashTick && !c.no && (await logs('cash-undo')).filter(e => e.key === K('uFay')).length === 1, [s, t6, c]);
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uFay') + '"]'); await sleep(500);
    check('… and sets it again', (await su('uFay')).cash === true && (await myCard(fay)).pill === 'Cash face to face · approved' && /Cash face to face is approved\. Bring the money to the session\./.test(await toastText(fay)));
    // a tick on someone who asked is an approval
    await jan.click('[data-act="cash-ask"]'); await sleep(450); await org.click('input[data-act="cash-toggle"][data-key="' + K('uJan') + '"]'); await sleep(450); s = await su('uJan');
    check('the tick on someone who asked (Jan) is the approval: set, the request cleared, logged as approved', s.cash === true && !('cashAskedAt' in s) && (await logs('cash-approved')).filter(e => e.key === K('uJan')).length === 1 && (await myCard(jan)).pill === 'Cash face to face · approved', s);

    // ---- 7. generating the roster
    // Hal says he has paid, Ida asks for cash: neither is confirmed by the organizer
    await write(org, 'uHal', { paidClaimedAt: '__ts' }); await write(org, 'uIda', { cashAskedAt: '__ts' }); await sleep(400);
    ros = await sub(org, 'Final roster');
    check('before generating: "4 paid and 4 cash face to face of 10 signed up · not paid yet: Hal, Ida."', /4 paid and 4 cash face to face of 10 signed up · not paid yet: Hal, Ida\./.test(ros), ros);
    await org.click('[data-act="roster-open"]'); await sleep(250); const step = await sub(org, 'Final roster');
    check('choosing the courts: "(8 paid or cash so far)"', /\(8 paid or cash so far\)/.test(step), step);
    await org.click('[data-act="roster-generate"]'); await sleep(500);
    let T = await teamNames(org), P = await poolNames(org); const inTeams = T.flat().map(x => x.n.replace(' · cash', '')).sort();
    check('"Generate teams" takes the four who paid and the four an organizer approved for cash, nobody else', J(inTeams) === J(['Ana', 'Ben', 'Cem', 'Dia', 'Eve', 'Fay', 'Gus', 'Jan']), T);
    check('… Hal ("says paid", not confirmed) and Ida (asked for cash, not approved) stay under "Not in the roster", dashed, "· not paid"', J(P) === J([{ n: 'Hal · not paid', dashed: true }, { n: 'Ida · not paid', dashed: true }]), P);
    check('… in the teams the cash people carry "· cash" and are not dashed; the hint explains it', T.flat().filter(x => / · cash$/.test(x.n)).map(x => x.n).sort().join() === 'Eve · cash,Fay · cash,Gus · cash,Jan · cash' && T.flat().every(x => !x.dashed) && T.flat().filter(x => / · cash$/.test(x.n)).every(x => x.title === 'Pays cash face to face') && /Dashed chips haven't paid\. "· cash" pays cash face to face\./.test(await org.textContent('.legend')), T);
    // by hand: anyone
    await org.click('[data-drop="pool"] .chip[data-act="roster-pool"] >> nth=0'); await sleep(120); await org.click('.team[data-team="0"] .chip.add'); await sleep(250); T = await teamNames(org); P = await poolNames(org);
    check('by hand the organizer still puts anyone in: Hal joins team A, dashed ("Not paid")', T[0].some(x => x.n === 'Hal' && x.dashed && x.title === 'Not paid') && J(P) === J([{ n: 'Ida · not paid', dashed: true }]), [T[0], P]);
    await org.click('[data-act="roster-shuffle"]'); await sleep(450); T = await teamNames(org); P = await poolNames(org);
    check('"Regenerate" is automatic again: Hal is out, the same eight are in', J(T.flat().map(x => x.n.replace(' · cash', '')).sort()) === J(['Ana', 'Ben', 'Cem', 'Dia', 'Eve', 'Fay', 'Gus', 'Jan']) && P.map(x => x.n).join() === 'Hal · not paid,Ida · not paid', [T, P]);
    await org.click('[data-act="roster-preview"]'); await sleep(250);
    const prev = await org.evaluate(() => [...document.querySelectorAll('.preview .chip')].map(c => ({ n: c.textContent.trim(), dashed: c.classList.contains('unpaid') })));
    check('the preview shows plain names: no "cash", nothing dashed', prev.length === 8 && prev.every(x => !x.dashed && !/cash/.test(x.n)), prev);
    await org.click('[data-act="roster-save"]'); await sleep(600);
    const pub = await eve.evaluate(() => [...document.querySelectorAll('.court .team .chip')].map(c => c.textContent.trim()));
    check('saved: players see the teams with plain names (Eve\'s page: no word about money in the roster)', pub.length === 8 && pub.every(n => !/cash|paid/.test(n)) && pub.includes('Eve') && (await denials(org)).length === 0, pub);

    // ---- 8. one answer per person: the tick that is set is the only one in the row
    await org.click('[data-act="roster-close"]').catch(() => {}); await sleep(150);
    r = await orgRow(org, K('uEve')); const rAna = await orgRow(org, K('uAna')); const rIda = await orgRow(org, K('uIda'));
    check('one answer per row: Eve (cash) shows only the tick "cash", Ana (paid) only the tick "paid", Ida (neither) both', r.cash === true && r.paid === null && rAna.paid === true && rAna.cash === null && rIda.cash === false && rIda.paid === false, [r, rAna, rIda]);
    // cash turns into paid: the cash tick off, then paid
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uEve') + '"]'); await sleep(450); r = await orgRow(org, K('uEve'));
    check('Eve brings the money. The organizer takes the tick "cash" off: both ticks are back', r.cash === false && r.paid === false && (await su('uEve')).cash === false, r);
    await org.click('input[data-act="paid-toggle"][data-key="' + K('uEve') + '"]'); await sleep(450); s = await su('uEve'); const t8 = await toastText(eve); r = await orgRow(org, K('uEve')); pay = await sub(org, 'Payments');
    check('… and ticks "paid": only the tick "paid" is left; her card says "Paid" ("You\'re marked as paid. Thanks!"); Payments count her as paid', s.paid === true && s.cash === false && r.paid === true && r.cash === null && (await myCard(eve)).pill === 'Paid' && /You're marked as paid\. Thanks!/.test(t8) && /Paid: 5 of 10/.test(pay) && /cash face to face: 3/.test(pay) && /Cash face to face: Fay, Gus, Jan/.test(pay), [s, r, pay]);
    await org.click('input[data-act="paid-toggle"][data-key="' + K('uEve') + '"]'); await sleep(450); r = await orgRow(org, K('uEve')); c = await myCard(eve);
    check('"paid" unticked again: neither is set, both ticks are shown; her card is back at "Pay 8 € to Gürkan" with both ticks', (await su('uEve')).paid === false && r.cash === false && r.paid === false && /Pay 8 € to Gürkan/.test(c.pill) && c.paidTick && c.cashTick, [r, c]);
    // "I've paid" from someone who is down for cash: the organizer sees it and confirms it in Payments
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uEve') + '"]'); await sleep(450);
    await eve.click('[data-act="paid-claim"]'); await sleep(450); c = await myCard(eve); r = await orgRow(org, K('uEve'));
    check('down for cash again, Eve transfers after all and ticks "I\'ve paid": "Paid? waiting for the organizer to confirm"; her row shows "says paid" next to the tick "cash" (no tick "paid")', /Paid\? waiting for the organizer to confirm/.test(c.pill) && c.unclaim && r.pills === 'says paid' && r.cash === true && r.paid === null, [c, r]);
    const cb = await org.evaluate(() => { const b = document.querySelector('[data-act="claims-confirm"]'); return b.closest('.banner').textContent.replace(/\s+/g, ' '); });
    await org.click('[data-act="claims-confirm"]'); await sleep(500); r = await orgRow(org, K('uEve')); s = await su('uEve');
    check('"Says paid: Eve, Hal" with "Confirm all 2": both are paid; Eve\'s row shows only the tick "paid" (paid counts, the cash mark stays underneath)', /Says paid: Eve, Hal ?Confirm all 2/.test(cb) && s.paid === true && s.cash === true && (await su('uHal')).paid === true && (await myCard(eve)).pill === 'Paid' && r.paid === true && r.cash === null, [cb, s, r]);
    await org.click('input[data-act="paid-toggle"][data-key="' + K('uEve') + '"]'); await sleep(450); r = await orgRow(org, K('uEve'));
    check('… "paid" unticked for her ("Your payment mark was removed."): she is down for cash again, only the tick "cash" is shown, and her own "I\'ve paid" is an open note again ("says paid")', (await su('uEve')).paid === false && r.cash === true && r.paid === null && r.pills === 'says paid' && /Paid\? waiting for the organizer to confirm/.test((await myCard(eve)).pill) && /Your payment mark was removed\./.test(await toastText(eve)), [r, await myCard(eve), await toastText(eve)]);
    await eve.click('[data-act="paid-unclaim"]'); await sleep(450); r = await orgRow(org, K('uEve'));
    check('… she takes that note back: "Cash face to face · approved", and the row is the tick "cash" alone', (await myCard(eve)).pill === 'Cash face to face · approved' && r.pills === '' && r.cash === true && r.paid === null, [r, await myCard(eve)]);

    // ---- 9. the activity log, in words
    await org.click('[data-act="log-open"]'); await sleep(500);
    const lg = await org.evaluate(() => [...document.querySelectorAll('.lrow')].map(x => x.textContent.replace(/\s+/g, ' ')).join('\n'));
    await org.click('[data-act="log-close"]'); await sleep(250);
    check('activity log: every step in words', ['Eve wants to pay cash face to face', 'Eve took back the cash request', 'Gürkan approved cash face to face for Eve', 'Gürkan did not approve cash face to face for Fay', 'Gürkan marked Gus as paying cash face to face', 'Gürkan removed the cash mark of Hal'].every(x => lg.includes(x)), lg.slice(0, 900));

    // ---- 10. the page that was live before (build v31), open as Gus
    if (hasOld) {
      const oc = await old.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => /You're in/.test(x.textContent)); return { ver: (document.body.textContent.match(/\(v\d+\)/) || [''])[0], text: c ? c.textContent.replace(/\s+/g, ' ') : '', tick: !!document.querySelector('input[data-act="paid-claim"]'), cash: !!document.querySelector('[data-act="cash-ask"]') }; });
      check('a page of build v31 ' + oc.ver + ' next to all this (Gus, approved for cash): works as before. It knows nothing of cash and shows "Pay 8 € to Gürkan" with "I\'ve paid"', oc.ver === '(v31)' && /You're in/.test(oc.text) && /Pay 8 € to Gürkan/.test(oc.text) && oc.tick && !oc.cash && old.__errs.length === 0, [oc, old.__errs]);
      await old.click('[data-act="paid-claim"]'); await sleep(450); s = await su('uGus');
      check('… "I\'ve paid" from that page is accepted by the new rules and leaves the cash mark alone', !!s.paidClaimedAt && s.cash === true && (await denials(old)).length === 0, [s, await denials(old)]);
    }

    // ---- 11. played: the summary keeps who was down for cash
    await org.click('[data-act="done-ask"]'); await sleep(150); await org.click('[data-act="done-yes"]'); await sleep(900);
    const sum = ((await dump())['sessions/' + A].summary || {}).attendees || [];
    check('marked as played: the summary keeps "cash" for Eve, Fay, Gus and Jan (approved, not paid) and for nobody else', sum.length === 10 && sum.filter(a => a.cash).map(a => a.name).sort().join() === 'Eve,Fay,Gus,Jan' && sum.filter(a => a.paid).map(a => a.name).sort().join() === 'Ana,Ben,Cem,Dia,Hal' && sum.every(a => !('cashAskedAt' in a)), sum);
    if (!(await org.$('.hist'))) { await org.click('[data-act="hist-toggle"]'); await sleep(300); }
    await org.evaluate(() => { const d = document.querySelector('details.hist[data-id]'); if (d && !d.open) d.querySelector('summary').click(); }); await sleep(300);
    const hrows = await org.evaluate(() => [...document.querySelectorAll('details.hist[data-id] li')].map(li => ({ n: li.querySelector('.pn').firstChild.textContent.trim(), cash: !!li.querySelector('.pn .pill.warn'), paid: (li.querySelector('input[data-act="past-paid"]') || {}).checked })));
    check('Previous sessions (organizer): "cash" next to Eve, Fay, Gus and Jan, whose "paid" is still to tick', hrows.filter(x => x.cash).map(x => x.n).join() === 'Eve,Fay,Gus,Jan' && hrows.filter(x => x.cash).every(x => x.paid === false), hrows);
    await org.evaluate(() => { const li = [...document.querySelectorAll('details.hist[data-id] li')].find(x => x.querySelector('.pn').firstChild.textContent.trim() === 'Fay'); li.querySelector('input[data-act="past-paid"]').click(); }); await sleep(600);
    const hrows2 = await org.evaluate(() => [...document.querySelectorAll('details.hist[data-id] li')].map(li => ({ n: li.querySelector('.pn').firstChild.textContent.trim(), cash: !!li.querySelector('.pn .pill.warn'), paid: (li.querySelector('input[data-act="past-paid"]') || {}).checked })));
    check('… ticking "paid" for Fay there: paid, and the "cash" note goes', hrows2.find(x => x.n === 'Fay').paid === true && !hrows2.find(x => x.n === 'Fay').cash && hrows2.filter(x => x.cash).map(x => x.n).join() === 'Eve,Gus,Jan' && (await su('uFay')).paid === true, hrows2);
    // teams of a played session are made the same way: paid, or down for cash
    await org.evaluate(() => { const d = document.querySelector('details.hist[data-id]'); if (!d.open) d.querySelector('summary').click(); }); await sleep(250);
    await org.click('details.hist[data-id] [data-act="roster-open"]'); await sleep(350);
    await org.click('[data-act="roster-shuffle"]'); await sleep(500);
    T = await teamNames(org); P = await poolNames(org);
    check('Previous sessions, "Edit teams" and "Regenerate": the six who paid and the three who were down for cash (Eve, Gus, Jan, with "· cash") are in, Ida is not', J(T.flat().map(x => x.n).sort()) === J(['Ana', 'Ben', 'Cem', 'Dia', 'Eve · cash', 'Fay', 'Gus · cash', 'Hal', 'Jan · cash']) && T.flat().every(x => !x.dashed) && J(P) === J([{ n: 'Ida · not paid', dashed: true }]), [T, P]);
    await org.click('[data-act="roster-close"]').catch(() => {}); await sleep(200);
    // the played session reopened: its list comes back with the same marks (Fay was ticked as paid under Previous sessions)
    await org.click('details.hist[data-id] [data-act="reopen"]'); await sleep(900);
    const rr = { eve: await orgRow(org, K('uEve')), fay: await orgRow(org, K('uFay')), gus: await orgRow(org, K('uGus')), ida: await orgRow(org, K('uIda')) };
    check('"Reopen this session": the list is back with its marks. Eve and Gus show the tick "cash" alone, Fay (paid in the meantime) the tick "paid" alone, Ida both boxes with her request still to decide', rr.eve && rr.eve.cash === true && rr.eve.paid === null && rr.gus.cash === true && rr.gus.paid === null && rr.fay.paid === true && rr.fay.cash === null && rr.ida.cash === false && rr.ida.paid === false && rr.ida.ask === 'Wants to pay cash face to face.' && ((await dump())['sessions/' + A].status === 'open'), rr);
    const den = [].concat(await denials(org), await denials(eve), await denials(fay));
    check('nothing of the organizer, Eve or Fay was refused on the way; no page errors', den.length === 0 && [org, eve, fay, jan, old].every(x => x.__errs.length === 0), [den, [org, eve, fay, jan, old].map(x => x.__errs)]);
    await ctx.close();
  }

  // =================== B. Turkish and a narrow phone
  {
    const ctx = await newCtx('', 'b'); const org = await mkPage(ctx, p, 320), eve = await mkPage(ctx, p, 320); const A = await org.evaluate(() => window.__A); const K = u => A + '_' + u;
    await google(org, 'organizer@example.com', 'Gürkan'); await google(eve, 'eve@example.com', 'Eve');
    await eve.click('.lang .lg[data-l="tr"]'); await sleep(250); let c = await myCard(eve);
    check('Turkish, Eve\'s card: "Ödedim" and "Elden nakit ödeyeceğim"', c && c.labels === 'Ödedim | Elden nakit ödeyeceğim', c);
    await eve.click('[data-act="cash-ask"]'); await sleep(450); c = await myCard(eve);
    check('Turkish: "Elden nakit mi? Bir organizatörün onayı bekleniyor", "Nakit olmayacak, geri al"', /Elden nakit mi\? Bir organizatörün onayı bekleniyor/.test(c.pill) && c.unask === 'Nakit olmayacak, geri al' && /Not edildi\. Bir organizatörün onaylaması gerekiyor\./.test(await toastText(eve)), [c, await toastText(eve)]);
    // nothing in her card sticks out of it (the waiting text is the longest of all)
    const cardFits = page => page.evaluate(() => { const c = [...document.querySelectorAll('.wrap > section.card')].find(x => x.querySelector('[data-act="leave-ask"]')); const a = c.getBoundingClientRect(); return [...c.querySelectorAll('*')].every(x => { const b = x.getBoundingClientRect(); return b.width === 0 || (b.left >= a.left - 1 && b.right <= a.right + 1); }) && document.documentElement.scrollWidth <= window.innerWidth + 1; });
    check('320 px wide, her card while waiting: everything stays inside the card (the long text wraps)', await cardFits(eve));
    await org.click('.lang .lg[data-l="tr"]'); await sleep(250); let r = await orgRow(org, K('uEve'));
    check('Turkish, the organizer\'s row: "nakit" above "ödedi"; "Elden nakit ödemek istiyor." with Onayla and Reddet', r.cashLabel === 'nakit' && r.cashTitle === 'Elden nakit ödenecek' && r.ask === 'Elden nakit ödemek istiyor.' && r.askBtns === 'Onayla | Reddet', r);
    const wide = () => org.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const rowsOk = () => org.evaluate(() => [...document.querySelectorAll('.list .row')].every(r => { const a = r.getBoundingClientRect(); const n = r.querySelector('.who .n').getBoundingClientRect(); return [...r.querySelectorAll('.right > *, .decide > *')].every(x => { const b = x.getBoundingClientRect(); return b.left >= a.left - 1 && b.right <= a.right + 1; }) && n.width >= 60; }));
    check('320 px wide: the list is not wider than the phone, every tick and button stays inside its row, names keep room (' + (await org.$$('.list .row')).length + ' rows)', !(await wide()) && (await rowsOk()));
    await org.click('[data-act="cash-approve"][data-key="' + K('uEve') + '"]'); await sleep(500); c = await myCard(eve); const pay = await sub(org, 'Ödemeler');
    check('Turkish: approved ("Elden nakit · onaylandı"); Payments say "· elden nakit: 1" and "Elden nakit: Eve"', c.pill === 'Elden nakit · onaylandı' && /· elden nakit: 1/.test(pay) && /Elden nakit: Eve/.test(pay), [c, pay]);
    await org.fill('#addName', 'Gil'); await org.click('[data-act="add-player"]'); await sleep(600);
    const gk = await org.evaluate(() => (window.__vb.S.vm.attendees.find(p => p.name === 'Gil') || {}).key || '');
    await org.click('input[data-act="cash-toggle"][data-key="' + gk + '"]'); await sleep(500);
    await org.click('[data-act="roster-open"]'); await sleep(250); await org.click('[data-act="roster-generate"]'); await sleep(500);
    const TB = await teamNames(org);
    check('someone the organizer added by hand (Gil) gets the tick "nakit" too, and "Generate teams" takes him: Ana, Ben, Cem, Dia, Eve · nakit, Gil · nakit', !!gk && J(TB.flat().map(x => x.n).sort()) === J(['Ana', 'Ben', 'Cem', 'Dia', 'Eve · nakit', 'Gil · nakit']) && TB.flat().every(x => !x.dashed) && /"· nakit" olanlar elden nakit ödeyecek\./.test(await org.textContent('.legend')), TB);
    await org.click('[data-act="roster-close"]').catch(() => {}); await sleep(200);
    check('320 px wide, her card when approved: inside too', await cardFits(eve));
    const dumpB = () => org.evaluate(() => window.__fake.dump()); const rowsB = () => org.evaluate(() => [...document.querySelectorAll('.list .row')].map(r => [!!r.querySelector('input[data-act="cash-toggle"]'), !!r.querySelector('input[data-act="paid-toggle"]')].join()));
    const before = await rowsB();
    await org.click('[data-act="allpaid-ask"]'); await sleep(200); await org.click('[data-act="allpaid-yes"]'); await sleep(700);
    let dB = await dumpB(); const sB = Object.keys(dB).filter(k => k.startsWith('signups/')).map(k => dB[k]);
    check('"Mark everyone paid" takes the people down for cash along: all ' + sB.length + ' are paid (Eve and Gil keep the cash mark underneath) and every row shows only the tick "ödedi"', sB.length === 10 && sB.every(x => x.paid === true) && sB.filter(x => x.cash === true).map(x => x.name).sort().join() === 'Eve,Gil' && (await rowsB()).every(x => x === 'false,true') && before.filter(x => x === 'true,false').length === 2 && before.filter(x => x === 'true,true').length === 4 && before.filter(x => x === 'false,true').length === 4, [before, await rowsB()]);
    await org.click('input[data-act="paid-toggle"][data-key="' + gk + '"]'); await sleep(500); const rG = await orgRow(org, gk);
    check('… "ödedi" unticked for Gil: he is down for cash again, only the tick "nakit" is shown', rG.cash === true && rG.paid === null, rG);
    check('320 px wide, after that: still inside', !(await wide()) && (await rowsOk()) && org.__errs.length === 0 && eve.__errs.length === 0, [org.__errs, eve.__errs]);
    await ctx.close();
  }

  // =================== C. the new page with the rules that are live today (v28): until the new rules are published
  {
    const ctx = await newCtx('v28', 'c'); const org = await mkPage(ctx, p), eve = await mkPage(ctx, p); const A = await org.evaluate(() => window.__A); const K = u => A + '_' + u;
    const dump = () => org.evaluate(() => window.__fake.dump());
    await google(org, 'organizer@example.com', 'Gürkan'); await google(eve, 'eve@example.com', 'Eve');
    await eve.click('[data-act="cash-ask"]'); await sleep(500); const t = await toastText(eve); const c = await myCard(eve); const d = await dump();
    check('[page v32 + rules v28] the request of a player is refused, with a message that points at the rules ("Firebase refused this. The security rules may be out of date; tell the organizer."); nothing is written and the tick is empty again', /Firebase refused this\. The security rules may be out of date; tell the organizer\./.test(t) && !('cashAskedAt' in d['signups/' + K('uEve')]) && !Object.keys(d).some(k => k.startsWith('log/') && d[k].type === 'cash-ask') && c.cashTick && c.paidTick && c.ticked === 0 && /Pay 8 € to Gürkan/.test(c.pill), [t, c]);
    await eve.click('[data-act="paid-claim"]'); await sleep(450);
    check('[page v32 + rules v28] "I\'ve paid" works as before', !!(await dump())['signups/' + K('uEve')].paidClaimedAt && /Paid\? waiting/.test((await myCard(eve)).pill));
    await org.click('input[data-act="cash-toggle"][data-key="' + K('uFay') + '"]'); await sleep(450);
    check('[page v32 + rules v28] the organizer\'s tick "cash" works already (organizers may write any sign-up)', (await dump())['signups/' + K('uFay')].cash === true && (await orgRow(org, K('uFay'))).cash === true && org.__errs.length === 0 && eve.__errs.length === 0);
    await ctx.close();
  }

  // =================== D. the demo page
  {
    const dctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: 'en-GB' }); const page = await dctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
    await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
    await page.goto('file://' + SRC); await sleep(500); await page.click('[data-act="org-open"]'); await sleep(80); await page.click('[data-act="org-demo"]'); await sleep(300);
    const st = () => page.evaluate(() => { const v = window.__vb.S.vm; return { paid: v.attendees.filter(p => p.paid).length, cash: v.attendees.filter(p => p.cash && !p.paid).map(p => p.name), n: v.attendees.length }; });
    const s0 = await st();
    const unpaidKey = await page.evaluate(() => window.__vb.S.vm.attendees.find(p => !p.paid).key);
    await page.click('input[data-act="cash-toggle"][data-key="' + unpaidKey + '"]'); await sleep(300); const s1 = await st();
    await page.click('[data-act="roster-open"]'); await sleep(200); await page.click('[data-act="roster-generate"]'); await sleep(450);
    const T = await teamNames(page); const who = s1.cash[0];
    check('demo: ' + s0.paid + ' of ' + s0.n + ' have paid; the organizer ticks "cash" for ' + who + ' and generates: ' + (s0.paid + 1) + ' players in the teams, ' + who + ' among them with "· cash"', s0.cash.length === 0 && s1.cash.length === 1 && T.flat().length === s0.paid + 1 && T.flat().some(x => x.n === who + ' · cash' && !x.dashed) && errs.length === 0, [s0, s1, T, errs]);
    await page.click('[data-act="roster-close"]'); await sleep(150); await page.click('input[data-act="cash-toggle"][data-key="' + unpaidKey + '"]'); await sleep(300);
    await page.click('[data-act="roster-open"]'); await sleep(200); await page.click('[data-act="roster-shuffle"]'); await sleep(450);
    check('demo: tick off and "Regenerate": back to ' + s0.paid + ' players', (await teamNames(page)).flat().length === s0.paid && (await st()).cash.length === 0 && errs.length === 0, [await st(), errs]);
    await page.click('[data-act="roster-close"]').catch(() => {}); await sleep(150);
    await page.click('[data-act="logout"]'); await sleep(250);
    await page.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(100); await page.fill('#auName', 'Demo Me'); await page.fill('#auEmail', 'me@example.com'); await page.fill('#auPass', 'secret1'); await page.click('[data-act="auth-register"]'); await sleep(350); await SV(page);
    await page.click('[data-act="join"]'); await sleep(350);
    let dc = await myCard(page); const d0 = dc;
    await page.click('[data-act="cash-ask"]'); await sleep(350); dc = await myCard(page);
    check('demo: a new player joins and ticks "I will pay cash face to face": waiting for an organizer', d0 && d0.cashTick && d0.paidTick && /Cash face to face\? waiting for an organizer to approve/.test(dc.pill) && dc.unask === 'No cash after all, take it back', [d0, dc]);
    await page.click('[data-act="org-open"]'); await sleep(80); await page.click('[data-act="org-demo"]'); await sleep(300);
    const dk = await page.evaluate(() => window.__vb.S.vm.myKey);
    const dr = await orgRow(page, dk);
    await page.click('[data-act="cash-approve"][data-key="' + dk + '"]'); await sleep(350); dc = await myCard(page);
    check('demo: as organizer the same person sees the request in the row and approves it: "Cash face to face · approved"', dr && dr.ask === 'Wants to pay cash face to face.' && dc.pill === 'Cash face to face · approved' && (await orgRow(page, dk)).cash === true && errs.length === 0, [dr, dc, errs]);
    await dctx.close();
  }

  // =================== E. many requests at once, and leaving and joining again
  {
    const ctx = await newCtx('', 'e'); const org = await mkPage(ctx, p), eve = await mkPage(ctx, p); const A = await org.evaluate(() => window.__A); const K = u => A + '_' + u;
    const dump = () => org.evaluate(() => window.__fake.dump()); const su = async uid => (await dump())['signups/' + K(uid)];
    const adminWrite = (uid, patch) => org.evaluate(async ([k, patch]) => { const FV = firebase.firestore.FieldValue; const x = {}; Object.keys(patch).forEach(f => { x[f] = patch[f] === '__ts' ? FV.serverTimestamp() : patch[f]; }); try { await firebase.firestore().collection('signups').doc(k).update(x); return 'written'; } catch (e) { return e.code; } }, [K(uid), patch]);
    await google(org, 'organizer@example.com', 'Gürkan'); await google(eve, 'eve@example.com', 'Eve');
    // seven people ask: the five who have not paid, and Ana and Ben after their payment was unticked (written as the organizer, who may write any sign-up)
    const W = []; for (const u of ['uAna', 'uBen']) W.push(await adminWrite(u, { paid: false })); for (const u of ['uAna', 'uBen', 'uEve', 'uFay', 'uGus', 'uHal', 'uIda']) W.push(await adminWrite(u, { cashAskedAt: '__ts' })); await sleep(500);
    const banner = await org.evaluate(() => { const b = document.querySelector('[data-act="cash-approve-all"]'); return b ? b.closest('.banner').textContent.replace(/\s+/g, ' ') : ''; });
    await org.click('[data-act="cash-approve-all"]'); await sleep(900);
    let d = await dump(); const ok7 = ['uAna', 'uBen', 'uEve', 'uFay', 'uGus', 'uHal', 'uIda'].map(u => d['signups/' + K(u)]); const lg = Object.keys(d).filter(k => k.startsWith('log/') && d[k].type === 'cash-approved');
    check('seven requests at once ("Approve all 7"): all seven are approved and logged, written in two batches (five and two) within the look-up limits of the rules; nothing refused', W.every(x => x === 'written') && /Wants to pay cash face to face: Ana, Ben, Eve, Fay, Gus, Hal, Ida ?Approve all 7/.test(banner) && ok7.every(x => x.cash === true && !('cashAskedAt' in x)) && lg.length === 7 && ((await org.evaluate(() => (window.__fake.denials || []).length)) === 0) && /Cash approved: Ana, Ben, Eve, Fay, Gus, Hal, Ida/.test(await toastText(org)), [banner, ok7.map(x => x.cash), lg.length]);
    check('… Eve reads "Cash face to face · approved", and the roster line counts "2 paid and 7 cash face to face of 9 signed up."', (await myCard(eve)).pill === 'Cash face to face · approved' && /2 paid and 7 cash face to face of 9 signed up\./.test(await sub(org, 'Final roster')), await sub(org, 'Final roster'));
    // leaving and joining again: the organizer's okay stays with the sign-up, like a paid mark does
    await eve.click('[data-act="leave-ask"]'); await sleep(150); await eve.click('[data-act="leave-yes"]'); await sleep(500);
    await org.click('[data-act="leave-approve"][data-key="' + K('uEve') + '"]'); await sleep(600);
    const gone = await su('uEve'); const payGone = await sub(org, 'Payments');
    check('Eve (down for cash) asks to leave and is let go: off the list, and no longer among "Cash face to face" in Payments', gone.status === 'left' && gone.cash === true && /Cash face to face: Ana, Ben, Fay, Gus, Hal, Ida(?!,)/.test(payGone) && !/Eve/.test(payGone), [gone, payGone]);
    await eve.click('[data-act="join"]'); await sleep(600); const back = await su('uEve'); const rb = await orgRow(org, K('uEve'));
    check('she joins again (at the back): still down for cash, as before she left. Her card says "Cash face to face · approved", her row shows the tick "cash"', back.status === 'active' && back.cash === true && (await myCard(eve)).pill === 'Cash face to face · approved' && rb && rb.cash === true && rb.paid === null && ((await eve.evaluate(() => (window.__fake.denials || []).length)) === 0) && org.__errs.length === 0 && eve.__errs.length === 0, [back, rb]);
    await ctx.close();
  }

  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'ALL OK')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
