// Random walk through the demo page (build v28): hundreds of random taps on anything tappable, as an organizer and
// as a player, on two seeds each. The page must never throw, never go blank, and the data must stay well-formed
// (every open session exists and is not played; every sign-up belongs to a session; teams never hold a player twice).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 1500) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
(async () => {
  const browser = await chromium.launch();
  for (const role of ['organizer', 'player']) for (const seed of (process.env.SEEDS || '11,4242').split(',').map(Number)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: process.env.LOCALE || 'en-GB' }); const p = await ctx.newPage(); const errs = []; // LOCALE=tr-TR starts the walk on the Turkish page (the EN | TR toggle is tapped at random either way) p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.route('https://wa.me/**', r => r.abort()); await p.route('https://calendar.google.com/**', r => r.abort());
    await p.goto('file://' + SRC); await sleep(400);
    if (role === 'organizer') { await p.click('[data-act="org-open"]'); await sleep(60); await p.click('[data-act="org-demo"]'); await sleep(200); }
    else { await p.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(80); await p.fill('#auName', 'Monkey'); await p.fill('#auEmail', 'm@example.com'); await p.fill('#auPass', 'secret1'); await p.click('[data-act="auth-register"]'); await sleep(300); await SV(p); }
    const steps = +(process.env.STEPS || 450); let done = 0; const hist = [];
    const res = await p.evaluate(async ({ steps, seed, role }) => {
      let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; const pick = a => a[Math.floor(rnd() * a.length)];
      const skip = new Set(['logout', 'clear-yes', 'clear-examples', 'reload', 'account-delete-yes', 'export-pdf', 'export-html', 'cal-ics', 'log-csv', 'qr-save', 'auth-google', 'org-demo', 'export-wa']);
      const hist = []; const wait = ms => new Promise(r => setTimeout(r, ms)); const texts = ['Ana', 'Zed', 'Mia', '12', '26-12-2026', '19:30', 'x', '', 'Jonas', 'Beach', '8 €'];
      for (let i = 0; i < steps; i++) {
        const r = rnd();
        if (r < 0.12) { const inputs = [...document.querySelectorAll('#app input:not([type=checkbox]):not([type=hidden]):not(.native), #app select')].filter(e => e.offsetParent && !e.disabled); if (inputs.length) { const el = pick(inputs); if (el.tagName === 'SELECT') { el.value = pick([...el.options]).value; el.dispatchEvent(new Event('change', { bubbles: true })); hist.push('select#' + el.id); } else if (!/Pick$/.test(el.id)) { el.value = pick(texts); el.dispatchEvent(new Event('input', { bubbles: true })); hist.push('type#' + el.id); } } }
        else if (r < 0.2) { const boxes = [...document.querySelectorAll('#app input[type=checkbox]')].filter(e => e.offsetParent && !e.disabled); if (boxes.length) { const el = pick(boxes); el.click(); hist.push('box:' + (el.dataset.act || el.id)); } }
        else { const els = [...document.querySelectorAll('#app [data-act], #vb-toast .tact')].filter(e => e.offsetParent && !e.disabled && e.tagName !== 'INPUT' && e.tagName !== 'SELECT' && e.tagName !== 'A' && !skip.has(e.dataset.act)); if (els.length) { const el = pick(els); hist.push(el.dataset.act || 'toast-action'); el.click(); } }
        await wait(i % 25 === 0 ? 60 : 4);
        if (!document.querySelector('#app').children.length) return { blank: i, hist: hist.slice(-12) };
      }
      await wait(300);
      // the data must still be well-formed
      const db = JSON.parse(localStorage.getItem('vb.localdb')); const vb = window.__vb; const problems = [];
      const act = vb.activeIds({ config: db.config, sessions: Object.values(db.sessions) });
      (db.config.currentSessionIds || []).forEach(id => { if (db.sessions[id] && db.sessions[id].status === 'played' && act.includes(id)) problems.push('played session counted as open: ' + id); });
      if ((db.config.currentSessionId || '') !== (act[0] || '') && !(db.config.currentSessionId && !db.sessions[db.config.currentSessionId])) problems.push('old-style id ' + db.config.currentSessionId + ' vs first open ' + act[0]);
      Object.values(db.signups).forEach(x => { if (!db.sessions[x.sessionId]) problems.push('sign-up without session: ' + x.id); if (!['active', 'leaving', 'left', 'removed'].includes(x.status)) problems.push('bad status ' + x.id); });
      Object.values(db.sessions).forEach(x => { if (x.roster && Array.isArray(x.roster.t)) { const all = x.roster.t.flat(); if (new Set(all).size !== all.length) problems.push('player twice in the saved teams of ' + x.id); } if (x.status === 'played' && !(x.summary && Array.isArray(x.summary.attendees))) problems.push('played without summary: ' + x.id); if (x.minLevel != null && !(x.minLevel >= 1 && x.maxLevel <= 10 && x.minLevel <= x.maxLevel)) problems.push('bad range ' + x.id); });
      Object.values(db.players).forEach(pl => { if ('lvl' in pl && !(Number.isInteger(pl.lvl) && pl.lvl >= 1 && pl.lvl <= 10)) problems.push('bad level ' + pl.name + ' ' + pl.lvl); });
      Object.values(db.rules || {}).forEach(r => { if (!['sameTeam', 'sameCourt', 'diffTeam', 'diffCourt'].includes(r.t) || !r.a || !r.b || r.a === r.b) problems.push('bad rule ' + r.id); });
      return { kinds: [...new Set(hist)].length, n: hist.length, problems, open: act.length, sessions: Object.keys(db.sessions).length, rules: Object.keys(db.rules || {}).length, last: hist.slice(-6) };
    }, { steps, seed, role });
    check(`[${role}, seed ${seed}] ${res.n} random actions (${res.kinds} different kinds): no error, never blank`, errs.length === 0 && res.blank === undefined, [errs, res]);
    check(`[${role}, seed ${seed}] data still well-formed afterwards (${res.sessions} sessions, ${res.open} open, ${res.rules} rules)`, res.problems && res.problems.length === 0, res.problems);
    await ctx.close();
  }
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all random-walk checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
