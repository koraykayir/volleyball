// Random walk through the demo page (build v32): hundreds of random taps on anything tappable, as an organizer and
// as a player, on two seeds each. A third walk stays in the roster editor and mostly drags players at random (mouse
// and finger; dropped, called off, or left hanging), mixed with taps on players, free spots and the editor's buttons. The page must never throw, never go blank, and the data must stay well-formed
// (every open session exists and is not played; every sign-up belongs to a session; teams never hold a player twice;
// the marks for cash face to face are yes or no, and nobody is down for cash with a request still open).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR } = require('./sv.js');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 1500) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
(async () => {
  const browser = await chromium.launch();
  for (const role of (process.env.ROLES || 'organizer,player,roster').split(',')) for (const seed of (process.env.SEEDS || '11,4242').split(',').map(Number)) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, locale: process.env.LOCALE || 'en-GB' }); const p = await ctx.newPage(); const errs = []; // LOCALE=tr-TR starts the walk on the Turkish page (the EN | TR toggle is tapped at random either way) p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.dismiss().catch(() => {}));
    await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.route('https://wa.me/**', r => r.abort()); await p.route('https://calendar.google.com/**', r => r.abort());
    await p.goto('file://' + SRC); await sleep(400);
    if (role !== 'player') { await p.click('[data-act="org-open"]'); await sleep(60); await p.click('[data-act="org-demo"]'); await sleep(200); if (role === 'roster') { await p.click('[data-act="roster-open"]'); await sleep(150); await p.click('[data-act="roster-generate"]'); await sleep(300); } }
    else { await p.click('.status [data-act="auth-open"][data-mode="register"]'); await sleep(80); await p.fill('#auName', 'Monkey'); await p.fill('#auEmail', 'm@example.com'); await p.fill('#auPass', 'secret1'); await p.click('[data-act="auth-register"]'); await sleep(300); await SV(p); }
    const steps = role === 'roster' ? +(process.env.RSTEPS || 260) : +(process.env.STEPS || 450); let done = 0; const hist = [];
    const res = await p.evaluate(async ({ steps, seed, role }) => {
      let s = seed; const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; const pick = a => a[Math.floor(rnd() * a.length)];
      const skip = new Set(['logout', 'clear-yes', 'clear-examples', 'reload', 'account-delete-yes', 'export-pdf', 'export-html', 'cal-ics', 'log-csv', 'qr-save', 'auth-google', 'org-demo', 'export-wa']);
      const hist = []; const wait = ms => new Promise(r => setTimeout(r, ms)); const texts = ['Ana', 'Zed', 'Mia', '12', '26-12-2026', '19:30', 'x', '', 'Jonas', 'Beach', '8 €'];
      // a random drag in the roster editor: any player onto anything, with a mouse or a finger; mostly dropped, sometimes called off or left hanging
      let moved = 0; const mid = e => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };
      const drag = async () => {
        const src = pick([...document.querySelectorAll('#app .chip[data-act="roster-chip"], #app .chip[data-act="roster-pool"]')]);
        const tgt = pick([...document.querySelectorAll('#app .chip[data-act="roster-chip"], #app .chip[data-act="roster-pool"], #app .team[data-team] h5, #app .chip.add[data-act="roster-add"], #app [data-drop="pool"] h2, #app .legend')]);
        src.scrollIntoView({ block: 'center' }); const a = mid(src); const end = rnd();
        if (rnd() < 0.55 || typeof Touch !== 'function') {
          const ev = (t, x, y, buttons, el) => (el || window).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, button: 0, buttons, clientX: x, clientY: y }));
          ev('pointerdown', a.x, a.y, 1, src); ev('pointermove', a.x + 9, a.y + 4, 1); tgt.scrollIntoView({ block: 'center' }); const b = mid(tgt); ev('pointermove', b.x, b.y, 1);
          if (end < 0.75) ev('pointerup', b.x, b.y, 0); else if (end < 0.85) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); else if (end < 0.93) ev('pointermove', b.x + 1, b.y, 0);
          hist.push('drag:mouse' + (end < 0.75 ? '' : end < 0.93 ? ':off' : ':hanging'));
        } else {
          const T = (x, y) => new Touch({ identifier: 7, target: src, clientX: x, clientY: y }); const tev = (type, list, changed) => src.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: changed }));
          const held = rnd() < 0.85; const t0 = T(a.x, a.y); tev('touchstart', [t0], [t0]); await wait(held ? 340 : 30);
          const far = rnd() < 0.85; if (far) tgt.scrollIntoView({ block: 'center' }); const b = far ? mid(tgt) : mid(src); const t1 = T(b.x, b.y); if (far) tev('touchmove', [t1], [t1]);
          if (end < 0.8) tev('touchend', [], [t1]); else if (end < 0.92) tev('touchcancel', [], [t1]);
          hist.push('drag:finger' + (!held ? ':short' : !far ? ':slowtap' : end < 0.8 ? '' : end < 0.92 ? ':off' : ':hanging'));
        }
      };
      for (let i = 0; i < steps; i++) {
        const r = rnd();
        if (role === 'roster') {   // stay in the editor: drag most of the time, tap now and then, come back when a tap led out of it
          if (!document.querySelector('#app .chip[data-act="roster-chip"], #app .chip[data-act="roster-pool"]')) { const b = document.querySelector('#app [data-act="roster-edit"]') || document.querySelector('#app [data-act="roster-generate"]') || document.querySelector('#app [data-act="roster-open"]'); if (b) { hist.push('back:' + b.dataset.act); b.click(); } }
          else if (r < 0.7) { const was = JSON.stringify(window.__vb.S.drafts); await drag(); if (JSON.stringify(window.__vb.S.drafts) !== was) moved++; }
          else { const els = [...document.querySelectorAll('#app .courts [data-act], #app [data-drop="pool"] [data-act], #app [data-act="roster-remove"], #app [data-act="roster-shuffle"], #app [data-act="roster-preview"]')].filter(e => e.offsetParent && !e.disabled); if (els.length) { const el = pick(els); hist.push(el.dataset.act); el.click(); } }
          await wait(i % 25 === 0 ? 60 : 4); if (!document.querySelector('#app').children.length) return { blank: i, hist: hist.slice(-12) }; continue;
        }
        if (r < 0.12) { const inputs = [...document.querySelectorAll('#app input:not([type=checkbox]):not([type=hidden]):not(.native), #app select')].filter(e => e.offsetParent && !e.disabled); if (inputs.length) { const el = pick(inputs); if (el.tagName === 'SELECT') { el.value = pick([...el.options]).value; el.dispatchEvent(new Event('change', { bubbles: true })); hist.push('select#' + el.id); } else if (!/Pick$/.test(el.id)) { el.value = pick(texts); el.dispatchEvent(new Event('input', { bubbles: true })); hist.push('type#' + el.id); } } }
        else if (r < 0.2) { const boxes = [...document.querySelectorAll('#app input[type=checkbox]')].filter(e => e.offsetParent && !e.disabled); if (boxes.length) { const el = pick(boxes); el.click(); hist.push('box:' + (el.dataset.act || el.id)); } }
        else if (r < 0.3 && document.querySelector('#app .chip[data-act="roster-chip"], #app .chip[data-act="roster-pool"]')) await drag();
        else { const els = [...document.querySelectorAll('#app [data-act], #vb-toast .tact')].filter(e => e.offsetParent && !e.disabled && e.tagName !== 'INPUT' && e.tagName !== 'SELECT' && e.tagName !== 'A' && !skip.has(e.dataset.act)); if (els.length) { const el = pick(els); hist.push(el.dataset.act || 'toast-action'); el.click(); } }
        await wait(i % 25 === 0 ? 60 : 4);
        if (!document.querySelector('#app').children.length) return { blank: i, hist: hist.slice(-12) };
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300);
      // the data must still be well-formed
      const db = JSON.parse(localStorage.getItem('vb.localdb')); const vb = window.__vb; const problems = [];
      const act = vb.activeIds({ config: db.config, sessions: Object.values(db.sessions) });
      (db.config.currentSessionIds || []).forEach(id => { if (db.sessions[id] && db.sessions[id].status === 'played' && act.includes(id)) problems.push('played session counted as open: ' + id); });
      if ((db.config.currentSessionId || '') !== (act[0] || '') && !(db.config.currentSessionId && !db.sessions[db.config.currentSessionId])) problems.push('old-style id ' + db.config.currentSessionId + ' vs first open ' + act[0]);
      Object.values(db.signups).forEach(x => { if (!db.sessions[x.sessionId]) problems.push('sign-up without session: ' + x.id); if (!['active', 'leaving', 'left', 'removed'].includes(x.status)) problems.push('bad status ' + x.id);
        if ('cash' in x && typeof x.cash !== 'boolean') problems.push('cash mark is not yes or no: ' + x.id); if (x.cash === true && 'cashAskedAt' in x) problems.push('down for cash with the request still open: ' + x.id); if (typeof x.paid !== 'boolean') problems.push('paid mark is not yes or no: ' + x.id); });
      Object.values(db.sessions).forEach(x => ((x.summary && x.summary.attendees) || []).forEach(a => { if ('cash' in a && !(a.cash === true && typeof a.paid === 'boolean')) problems.push('odd cash note in the summary of ' + x.id); }));
      const cash = hist.filter(h => /cash-/.test(h)).length; const cashMarks = Object.values(db.signups).filter(x => x.cash === true).length;
      Object.values(db.sessions).forEach(x => { if (x.roster && Array.isArray(x.roster.t)) { const all = x.roster.t.flat(); if (new Set(all).size !== all.length) problems.push('player twice in the saved teams of ' + x.id); } if (x.status === 'played' && !(x.summary && Array.isArray(x.summary.attendees))) problems.push('played without summary: ' + x.id); if (x.minLevel != null && !(x.minLevel >= 1 && x.maxLevel <= 10 && x.minLevel <= x.maxLevel)) problems.push('bad range ' + x.id); });
      Object.values(db.players).forEach(pl => { if ('lvl' in pl && !(Number.isInteger(pl.lvl) && pl.lvl >= 1 && pl.lvl <= 10)) problems.push('bad level ' + pl.name + ' ' + pl.lvl); });
      Object.values(db.rules || {}).forEach(r => { if (!['sameTeam', 'sameCourt', 'diffTeam', 'diffCourt'].includes(r.t) || !r.a || !r.b || r.a === r.b) problems.push('bad rule ' + r.id); });
      // the teams being edited: every entry a player, nobody twice; no drag left on
      Object.entries(vb.S.drafts || {}).forEach(([id, d]) => { const t = d && Array.isArray(d.t) ? d.t : d; if (!Array.isArray(t)) return; const all = t.flat(); if (all.some(p => !p || !p.k || typeof p.n !== 'string')) problems.push('broken entry in the draft of ' + id); const ks = all.filter(Boolean).map(p => p.k); if (new Set(ks).size !== ks.length) problems.push('player twice in the draft of ' + id); });
      if (vb.DND.on || vb.DND.pend || document.querySelector('.dnd-ghost') || document.documentElement.classList.contains('dnd-on')) problems.push('a drag is still on after the walk');
      const drags = {}; hist.forEach(h => { if (h.indexOf('drag:') === 0) drags[h.slice(5)] = (drags[h.slice(5)] || 0) + 1; });
      return { drags, moved, cash, cashMarks, kinds: [...new Set(hist)].length, n: hist.length, problems, open: act.length, sessions: Object.keys(db.sessions).length, rules: Object.keys(db.rules || {}).length, last: hist.slice(-6) };
    }, { steps, seed, role });
    check(`[${role}, seed ${seed}] ${res.n} random actions (${res.kinds} different kinds${res.drags && Object.keys(res.drags).length ? '; drags in the roster editor: ' + Object.entries(res.drags).map(([k, v]) => v + ' ' + k).join(', ') : ''}): no error, never blank`, errs.length === 0 && res.blank === undefined, [errs, res]);
    if (role === 'roster') check(`[${role}, seed ${seed}] the drags did their work: ${res.moved} of them changed the teams (the rest were called off, too short, or ended on nothing)`, res.moved >= 25, res.moved);
    check(`[${role}, seed ${seed}] data still well-formed afterwards (${res.sessions} sessions, ${res.open} open, ${res.rules} rules${res.cash ? `; ${res.cash} taps on the cash controls, ${res.cashMarks} people down for cash at the end` : ''})`, res.problems && res.problems.length === 0, res.problems);
    await ctx.close();
  }
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all random-walk checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
