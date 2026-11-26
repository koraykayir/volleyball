const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = '/home/claude/fbwork/v12/index.html';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8');
const RULES = require('fs').readFileSync(require('path').join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch();
  // =============== demo mode
  const c1 = await browser.newContext({ viewport: { width: 390, height: 900 } }); const p = await c1.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.goto('file://' + SRC); await sleep(200);
  const app = () => p.textContent('#app'); const toastText = () => p.evaluate(() => { const t = document.querySelector('#vb-toast'); return t ? t.textContent : ''; });
  // 11. how it works
  check('visitor: "How it works" on the join card', (await app()).includes('How it works') && (await app()).includes('First come, first served'));
  await p.click('.card button[data-act="auth-open"]'); await sleep(50);
  check('login page: "How it works" too', (await p.textContent('.authcard')).includes('How it works') && (await p.textContent('.authcard')).includes('3 hours'));
  // register + join
  await p.click('[data-act="auth-mode"][data-mode="register"]'); await sleep(50);
  await p.fill('#auName', 'Koray'); await p.fill('#auEmail', 'k@example.com'); await p.fill('#auPass', 'secret12'); await p.click('[data-act="auth-register"]'); await sleep(100); await SV(p);
  await p.click('button[data-act="join"]'); await sleep(150);
  // 4. I've paid + bank details
  check('own card: just an I-have-paid checkbox, no payment link or bank details', !!(await p.$('input[data-act="paid-claim"]')) && !(await p.$('[data-act="pay-copy"]')) && !(await p.textContent('.card')).includes('Pay online') && !(await p.textContent('.card')).includes('IBAN'));
  await p.click('[data-act="paid-claim"]'); await sleep(150);
  check('claim: pill "waiting for the organizer", toast, take-back button', (await p.textContent('.card')).includes('Paid? waiting for the organizer') && (await toastText()).includes('Noted') && !!(await p.$('[data-act="paid-unclaim"]')), await p.textContent('.card'));
  const myKey = await p.evaluate(() => window.__vb.S.vm.myKey);
  check('claim stored as a timestamp, paid stays false', await p.evaluate(k => { const db = JSON.parse(localStorage.getItem('vb.localdb')); return !!db.signups[k].paidClaimedAt && db.signups[k].paid === false; }, myKey));
  await p.click('[data-act="paid-unclaim"]'); await sleep(150);
  check('take back: claim removed', await p.evaluate(k => { const db = JSON.parse(localStorage.getItem('vb.localdb')); return !db.signups[k].paidClaimedAt; }, myKey) && !!(await p.$('[data-act="paid-claim"]')));
  await p.click('[data-act="paid-claim"]'); await sleep(150);
  // 5. own record on the account page
  await p.click('.status button[data-act="account-open"]'); await sleep(200);
  const acct = await p.textContent('.authcard');
  check('account page: own record block', acct.includes('Your record') && /played/.test(acct) && /left the list/.test(acct), acct.slice(0, 300));
  const rec = await p.evaluate(() => window.__vb.myRecord());
  check('record counts: nothing played yet, 0 left', rec && rec.played === 0 && rec.left === 0, rec);
  // 10. delete account: blocked while on the list
  check('account page: "Delete my account" link', !!(await p.$('[data-act="account-delete-ask"]')));
  await p.click('[data-act="account-delete-ask"]'); await sleep(80);
  check('delete: asks for the password and is blocked while on the current list', !!(await p.$('#acDelPw')) && !!(await p.$('[data-act="account-delete-yes"][disabled]')) && (await p.textContent('.authcard')).includes('leave it first'));
  await p.click('[data-act="account-delete-no"]'); await p.click('[data-act="account-close"]'); await sleep(80);
  await p.click('.status [data-act="logout"]'); await sleep(100);
  // organizer: says paid → confirm; settings with payment link; announcement; presets; copy list; undo remove; late leaves; next week
  await p.click('[data-act="org-open"]'); await p.click('[data-act="org-demo"]'); await sleep(150);
  check('organizer: "says paid" pill in the row and a confirm banner in Payments', (await app()).includes('says paid') && (await app()).includes('Says paid: Koray') && !!(await p.$('[data-act="claims-confirm"]')));
  await p.click('[data-act="claims-confirm"]'); await sleep(150);
  check('confirm: paid, toast, log entry "says they have paid" + "paid"', await p.evaluate(k => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const L = Object.values(db.log); return db.signups[k].paid === true && L.some(e => e.type === 'paid-claim' && e.name === 'Koray') && L.some(e => e.type === 'paid' && e.name === 'Koray'); }, myKey) && (await toastText()).includes('Confirmed: Koray'), await toastText());
  // settings: payment link + details
  await p.click('[data-act="setup-toggle"]'); await sleep(80);
  check('settings: no payment link / bank details fields', !(await p.$('#suPayLink')) && !(await p.$('#suPayDetails')));
  await p.fill('#suPageUrl', 'https://koraykayir.github.io/volleyball/'); await p.click('[data-act="setup-save"]'); await sleep(200);
  await p.click('[data-act="setup-toggle"]'); await sleep(50);
  // WhatsApp announcement format
  await p.selectOption('#evVenueType', 'outdoor'); await p.fill('#evFormats', '3v3 / 4v4'); await p.click('[data-act="ev-update"]'); await sleep(200);
  const t = await p.evaluate(() => window.__vb.announceText(window.__vb.S.vm));
  const lines = t.split('\n');
  check('announcement: title line', lines[0] === '🏐 Volleyball' && lines[1] === '', lines.slice(0, 2));
  check('announcement: 📅 Weekday, D Month · time', /^📅 [A-Z][a-z]+day, \d{1,2} [A-Z][a-z]+ · 19:00$/.test(lines[2]), lines[2]);
  check('announcement: 📍 venue · Outdoor', lines[3] === '📍 Sporthalle · Outdoor', lines[3]);
  check('announcement: 🗺️ map link for the place', lines[4] === '🗺️ https://www.google.com/maps/search/?api=1&query=Sporthalle', lines[4]);
  check('announcement: 🏐 Mixed games · 3v3 / 4v4', lines[5] === '🏐 Mixed games · 3v3 / 4v4', lines[5]);
  check('announcement: 👥 14 spots', lines[6] === '👥 14 spots', lines[6]);
  check('announcement: 💶 8 EUR per person', lines[7] === '💶 8 EUR per person', lines[7]);
  check('announcement: waitlist sentence + link', t.includes('Spots are filled in sign-up order. If we’re full, we’ll add you to the waitlist. If a spot opens up, we’ll contact the next person on the list.') && t.includes('👉 Sign up: https://koraykayir.github.io/volleyball/'), t);
  check('announcement section: Copy link + QR box + Save QR button', !!(await p.$('[data-act="link-copy"]')) && !!(await p.$('#qrBox')) && !!(await p.$('[data-act="qr-save"]')));
  // QR: library blocked in this sandbox → graceful fallback text
  await sleep(300);
  check('QR: when the library cannot load, the box says so instead of breaking', (await p.textContent('#qrBox')).includes('could not be loaded') || !!(await p.$('#qrBox svg')), await p.textContent('#qrBox'));
  // formats default when the field is empty: from the saved roster or the suggestion
  await p.fill('#evFormats', ''); await p.click('[data-act="ev-update"]'); await sleep(150);
  check('announcement: formats fall back to the suggested courts (14 → 3v3 / 4v4)', (await p.evaluate(() => window.__vb.announceText(window.__vb.S.vm))).includes('🏐 Mixed games · 3v3 / 4v4'));
  // 9. opening presets
  await p.fill('#evDate', '2030-01-10'); await p.click('.chip[data-act="ev-open-preset"][data-p="mon"]'); await sleep(80);
  check('preset: Monday before, 20:00 (session Thu 10 Jan 2030 → Mon 7 Jan)', (await p.inputValue('#evOpensAt')) === '07-01-2030 20:00', await p.inputValue('#evOpensAt'));
  await p.click('.chip[data-act="ev-open-preset"][data-p="d3"]'); await sleep(80);
  check('preset: 3 days before', (await p.inputValue('#evOpensAt')) === '07-01-2030 20:00');
  await p.click('.chip[data-act="ev-open-preset"][data-p="d7"]'); await sleep(80);
  check('preset: 1 week before', (await p.inputValue('#evOpensAt')) === '03-01-2030 20:00');
  await p.click('.chip[data-act="ev-open-preset"][data-p="none"]'); await sleep(80);
  check('preset: right away clears it', (await p.inputValue('#evOpensAt')) === '' && (await app()).includes('Unsaved changes'));
  await p.fill('#evDate', await p.evaluate(() => window.__vb.S.vm.event.date)); await p.click('[data-act="ev-update"]'); await sleep(150);
  // 7. copy list
  const lt = await p.evaluate(() => window.__vb.listText(window.__vb.S.vm));
  check('copy list text: header, numbered playing, bench, link', /^🏐 Volleyball · /.test(lt) && lt.includes('Playing (14/14):') && lt.includes('1. Ana') && lt.includes('Bench:') && /B1\. /.test(lt) && lt.includes('Sign up: https://'), lt.slice(0, 200));
  check('copy list button for organizers', !!(await p.$('[data-act="list-copy"]')));
  // 8. undo a removal
  const anaKey = await p.evaluate(() => [...window.__vb.S.vm.people.values()].find(x => x.name === 'Ana').key);
  await p.click(`[data-act="remove-ask"][data-key="${anaKey}"]`); await p.click(`[data-act="remove-yes"][data-key="${anaKey}"]`); await sleep(150);
  check('remove: toast with Undo', (await toastText()).includes('Ana removed from the list') && !!(await p.$('#vb-toast .tact')), await toastText());
  await p.click('#vb-toast .tact'); await sleep(200);
  check('undo: Ana is back at #1, log says so', (await p.$$eval('.row', r => r[0].textContent)).includes('Ana') && await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('vb.localdb')).log).some(e => e.type === 'org-restore' && e.name === 'Ana')), await toastText());
  // 8. late leaves column (organizer): make Jonas leave late in the previous session's data
  await p.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const prev = Object.values(db.sessions).find(s => s.status === 'played'); const st = new Date(prev.date + 'T' + prev.time).getTime(); db.signups['late1'] = { id: 'late1', sessionId: prev.id, name: 'Jonas', uid: 'demo-1', createdAt: st - 86400e3, status: 'left', leftAt: st - 3600e3, paid: false, noshow: false, guestOf: '', addedBy: 'self' }; db.signups['early1'] = { id: 'early1', sessionId: prev.id, name: 'Mia', uid: 'demo-2', createdAt: st - 86400e3, status: 'left', leftAt: st - 10 * 3600e3, paid: false, noshow: false, guestOf: '', addedBy: 'self' }; const json = JSON.stringify(db); localStorage.setItem('vb.localdb', json); window.dispatchEvent(new StorageEvent('storage', { key: 'vb.localdb', newValue: json })); /* taken over like a change from another tab (a reload sometimes came up with stale web storage in this browser) */ });
  await sleep(300); await p.click('[data-act="hist-toggle"]'); await sleep(100); await p.click('.hist.stats summary'); await sleep(300);
  const late = await p.evaluate(() => Object.fromEntries(window.__vb.lateLeaves(window.__vb.S.vm)));
  check('late leaves: Jonas (1 h before) counts, Mia (10 h before) does not', late.jonas === 1 && !late.mia, late);
  check('stats grid has the organizer column', (await p.textContent('.statgrid')).includes('Late leave'));
  // 6. next week in one tap after "played"
  const before = await p.evaluate(() => window.__vb.S.vm.event.date);
  await p.click('[data-act="done-ask"]'); await sleep(50); await p.click('[data-act="done-yes"]'); await sleep(300);
  check('played: the session moves to Previous sessions and the toast offers next week\'s', (await p.evaluate(d => window.__vb.S.vm.history.some(h => h.id === d && h.played) && window.__vb.S.vm.eventId !== d, before)) && (await toastText()).includes('Previous sessions') && !!(await p.$('#vb-toast .tact')), await toastText());
  await p.click('#vb-toast .tact'); await sleep(400);
  const ev = await p.evaluate(() => ({ date: window.__vb.S.vm.event.date, time: window.__vb.S.vm.event.time, place: window.__vb.S.vm.event.place, cap: window.__vb.S.vm.capacity, venue: window.__vb.S.vm.event.venueType, played: window.__vb.S.vm.played, n: window.__vb.S.vm.attendees.length }));
  check('next week: new session 7 days later with the same settings, empty list, announcement ready', ev.date === (d => { const x = new Date(d + 'T12:00'); x.setDate(x.getDate() + 7); return x.toISOString().slice(0, 10); })(before) && ev.time === '19:00' && ev.place === 'Sporthalle' && ev.cap === 14 && ev.venue === 'outdoor' && !ev.played && ev.n === 0 && (await app()).includes('Announcement'), ev);
  check('next week: toast', (await toastText()).includes('Session created'), await toastText());
  check('no page errors (demo)', errs.length === 0, errs);

  // =============== firebase: account deletion (password + google), claims written, own history query
  const html = fs.readFileSync(SRC, 'utf8'); const cfgPath = path.join(__dirname, 'fb13.html');
  fs.writeFileSync(cfgPath, html.replace('<script id="vb-config" type="application/json">{}</script>', '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>'));
  const c2 = await browser.newContext({ viewport: { width: 390, height: 900 } }); await c2.addInitScript(FAKE); await c2.addInitScript(RULES);
  await c2.addInitScript(() => { if (window.top !== window) return;
    const f = window.__fake; const D = '2030-01-10'; const P = '2029-12-20';
    f.seed('admins/organizer@example.com', {}); f.seed('config/app', { currentSessionId: D, payLink: 'https://paypal.me/x', payDetails: 'IBAN 1' });
    f.seed('sessions/' + D, { date: D, time: '19:00', capacity: 8, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.now() + 2 * 3600e3) });
    f.seed('sessions/' + P, { date: P, time: '19:00', capacity: 8, benchCap: 4, status: 'played', createdAt: new f.Timestamp(0), startsAtTs: new f.Timestamp(new Date('2029-12-20T19:00').getTime()), playedAt: new f.Timestamp(1), summary: { attendees: [{ key: 'a', uid: 'o1', name: 'Ana', paid: true, noshow: false, guestOf: '' }] } });
    f.seed('players/o1', { name: 'Ana', level: 4, email: 'ana@example.com' }); f.seed('names/ana', { uid: 'o1', name: 'Ana' });
  });
  const q = await c2.newPage(); const e2 = []; q.on('pageerror', e => e2.push(e.message)); await q.route('**/cdn.jsdelivr.net/**', r => r.abort()); await q.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await q.goto('file://' + cfgPath); await sleep(300);
  await q.click('.card button[data-act="auth-open"][data-mode="register"]'); await sleep(50);
  await q.fill('#auName', 'Koray'); await q.fill('#auEmail', 'koray@example.com'); await q.fill('#auPass', 'secret12'); await q.click('[data-act="auth-register"]'); await sleep(250); await SV(q);
  await q.click('button[data-act="join"]'); await sleep(250);
  check('firebase: no payment link even if the config has one', !(await q.textContent('.card')).includes('Pay online') && !(await q.$('a[href="https://paypal.me/x"]')));
  await q.click('[data-act="paid-claim"]'); await sleep(250);
  let d = await q.evaluate(() => window.__fake.dump()); const uid = Object.keys(d).find(k => k.startsWith('players/p')).split('/')[1]; const key = '2030-01-10_' + uid;
  check('firebase: claim written as a server timestamp + log paid-claim', d[`signups/${key}`].paidClaimedAt && d[`signups/${key}`].paidClaimedAt.ms && Object.values(d).some(e => e.type === 'paid-claim' && e.uid === uid), d[`signups/${key}`]);
  await q.click('[data-act="paid-unclaim"]'); await sleep(250); d = await q.evaluate(() => window.__fake.dump());
  check('firebase: claim removed (field deleted) + log paid-unclaim', !('paidClaimedAt' in d[`signups/${key}`]) && Object.values(d).some(e => e.type === 'paid-unclaim'), d[`signups/${key}`]);
  // leave (within 3 h → immediate), then delete the account with the password
  await q.click('[data-act="leave-ask"]'); await q.click('[data-act="leave-yes"]'); await sleep(300);
  await q.click('.status button[data-act="account-open"]'); await sleep(300);
  const rec2 = await q.evaluate(() => window.__vb.myRecord());
  check('firebase: own record uses the own sign-ups (1 left, late)', rec2 && rec2.left === 1 && rec2.late === 1, rec2);
  await q.click('[data-act="account-delete-ask"]'); await sleep(80);
  await q.fill('#acDelPw', 'wrong'); await q.click('[data-act="account-delete-yes"]'); await sleep(250);
  check('delete: wrong password refused', (await q.textContent('.authcard')).includes('The password is wrong'), await q.textContent('.authcard'));
  await q.fill('#acDelPw', 'secret12'); await q.click('[data-act="account-delete-yes"]'); await sleep(400);
  d = await q.evaluate(() => window.__fake.dump());
  check('delete: profile, name claim and login gone; log entry; logged out', !d['players/' + uid] && !d['names/koray'] && Object.values(d).some(e => e.type === 'account-delete' && e.uid === uid) && (await q.evaluate(() => (window.__fake.deletedUsers || []).length)) === 1 && !(await q.$('.status button[data-act="account-open"]')), Object.keys(d).filter(k => /players|names/.test(k)));
  check('delete: toast', (await q.evaluate(() => document.querySelector('#vb-toast').textContent)).includes('Your account has been deleted'));
  // Google account: popup re-auth path
  await q.evaluate(() => window.__fake.setGoogleEmail('g@example.com', 'Gina'));
  await q.click('.card button[data-act="auth-open"]'); await q.click('[data-act="auth-google"]'); await sleep(200); await SV(q); await q.click('[data-act="profile-save"]'); await sleep(300); await SV(q);
  await q.click('.status button[data-act="account-open"]'); await sleep(200); await q.click('[data-act="account-delete-ask"]'); await sleep(80);
  check('delete (Google): no password field, explains the Google confirmation', !(await q.$('#acDelPw')) && (await q.textContent('.authcard')).includes('Google will ask you'));
  await q.click('[data-act="account-delete-yes"]'); await sleep(400);
  check('delete (Google): re-auth popup used, account gone', (await q.evaluate(() => window.__fake.reauthPopups)) === 1 && (await q.evaluate(() => (window.__fake.deletedUsers || []).length)) === 2);
  check('no page errors (firebase)', e2.length === 0, e2);
  try { console.log('DENIALS ' + JSON.stringify(await q.evaluate(() => window.__fake.denials || []))); } catch (e) { console.log('DENIALS n/a ' + e.message); }
  try { console.log('RULESTATS ' + JSON.stringify(await q.evaluate(() => window.__fake.ruleStats))); } catch (e) { console.log('RULESTATS n/a ' + e.message); }
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
