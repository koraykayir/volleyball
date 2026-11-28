// Drag and drop in the roster editor (build v30): a second way to do what tapping does.
//   a player onto another player: they swap · onto a team: the player moves there · onto the free space of
//   "Not in the roster": taken out · a player from "Not in the roster" onto a player: takes that place · onto a team:
//   joins it · a placed player onto a player under "Not in the roster": that one comes in, the dragged one goes out
// Mouse: the drag starts after a few pixels. Finger: after a short press and hold; a swipe still scrolls the page,
// and holding without moving is a (slow) tap. Nothing moves when a drag starts, and the page keeps its place after.
// Runs on the demo page (mouse, simulated touch, Turkish, narrow phone) and on the Firebase stand-in (changes that
// arrive while a drag is on, rules between players, saving).
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV } = require('./sv.js');
const fs = require('fs'); const path = require('path');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const OLD = process.env.OLD || '/home/claude/fbwork/v12/index.v29.html';   // the page that is live today
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CFG = '<script id="vb-config" type="application/json">{"firebase":{"apiKey":"k","projectId":"volley-test","appId":"1"}}</script>';
const EMPTY = '<script id="vb-config" type="application/json">{}</script>';
const J = x => JSON.stringify(x);
// waits until a press has turned into a drag (the page asks for 300 ms of holding; on a busy machine its timer can be late)
const holdOn = async page => { for (let i = 0; i < 80; i++) { await sleep(25); if (await page.evaluate(() => document.documentElement.classList.contains('dnd-on'))) break; } await sleep(40); };

// ---- what the editor shows
const teams = page => page.evaluate(() => [...document.querySelectorAll('.team[data-team]')].map(t => [...t.querySelectorAll('.chip[data-act="roster-chip"]')].map(c => c.dataset.k)));
const names = page => page.evaluate(() => [...document.querySelectorAll('.team[data-team]')].map(t => [...t.querySelectorAll('.chip[data-act="roster-chip"]')].map(c => c.textContent.trim())));
const pool = page => page.evaluate(() => [...document.querySelectorAll('[data-drop="pool"] .chip[data-act="roster-pool"]')].map(c => c.dataset.key));
const draft = page => page.evaluate(() => { const v = window.__vb.S; const d = v.drafts[v.vm.eventId]; return d ? (d.t || d).map(t => t.map(p => p.k)) : null; });
const dragState = page => page.evaluate(() => { const q = s => document.querySelector(s); const src = q('.dnd-src'), ov = q('.dnd-over');
  return { on: document.documentElement.classList.contains('dnd-on'), ghost: (q('.dnd-ghost') || {}).textContent || '', ghosts: document.querySelectorAll('.dnd-ghost').length,
    src: src ? src.dataset.k || src.dataset.key || '?' : '', over: !ov ? '' : ov.dataset.k ? 'chip:' + ov.dataset.k : ov.dataset.key ? 'out:' + ov.dataset.key : ov.dataset.team != null ? 'team:' + ov.dataset.team : ov.dataset.drop ? 'pool' : '?', overs: document.querySelectorAll('.dnd-over').length,
    add: [...new Set([...document.querySelectorAll('.chip.add[data-act="roster-add"]')].map(x => x.textContent))].join('|'), out: (q('.dnd-out') || {}).textContent || '', sel: document.querySelectorAll('.courts .chip.sel, [data-drop="pool"] .chip.sel').length }; });
const IDLE = o => J(Object.assign({ on: false, ghost: '', ghosts: 0, src: '', over: '', overs: 0, add: '+ add', out: '', sel: 0 }, o || {}));
const scrollY = page => page.evaluate(() => Math.round(window.scrollY));
// where everything in the courts sits (page coordinates): a drag must not move any of it
const courtsGeo = page => page.evaluate(() => JSON.stringify([...document.querySelectorAll('.courts .chip, .courts .team, .courts h5, .courts h4')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + window.scrollY), Math.round(r.width), Math.round(r.height)]; })));
const pt = async (page, sel) => { const p = await page.evaluate(s => { const el = document.querySelector(s); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, left: r.left, top: r.top, bottom: r.bottom, right: r.right }; }, sel); if (!p) throw new Error('nothing matches ' + sel); return p; };
const chip = k => '.chip[data-act="roster-chip"][data-k="' + k + '"]'; const pchip = k => '.chip[data-act="roster-pool"][data-key="' + k + '"]';
const teamSlot = t => '.team[data-team="' + t + '"] .chip.add'; const POOL = '[data-drop="pool"] h2'; const OUT = '[data-drop="pool"] .dnd-out';
// scrolls (if needed) until all of these are well inside the window, away from the edges that scroll the page during a drag
const see = (page, sels) => page.evaluate(ss => { const rs = ss.map(s => document.querySelector(s)).filter(Boolean).map(e => e.getBoundingClientRect()); if (!rs.length) return; const top = Math.min.apply(null, rs.map(r => r.top)), bot = Math.max.apply(null, rs.map(r => r.bottom)); if (top >= 96 && bot <= window.innerHeight - 96) return; window.scrollBy(0, (top + bot) / 2 - window.innerHeight / 2); }, sels);
const swapped = (T, a, b) => T.map(t => t.map(k => (k === a ? b : k === b ? a : k)));
const where = (T, k) => { for (let t = 0; t < T.length; t++) { const i = T[t].indexOf(k); if (i >= 0) return { t, i }; } return null; };

// ---- a mouse: press, move a little (the drag starts), move to the target, release
const mdrag = async (page, from, to, o) => { o = o || {}; await see(page, [from, to === OUT ? POOL : to].filter(x => typeof x === 'string')); await sleep(40);
  const a = await pt(page, from); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 3, { steps: 2 });
  const b = typeof to === 'string' ? await pt(page, to) : to; await page.mouse.move(b.x, b.y, { steps: o.steps || 6 }); await sleep(30);
  const mid = o.mid ? await o.mid(a, b) : await dragState(page); if (!o.keep) { await page.mouse.up(); await sleep(o.after || 300); } return mid; };
// ---- a finger (touch events through the browser's input pipeline, so scrolling behaves like on a phone)
const finger = async page => { const cdp = await page.context().newCDPSession(page); const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: Math.round(p.x), y: Math.round(p.y), id: p.id == null ? i : p.id })) });
  const along = async (a, b, n, ms) => { for (let i = 1; i <= n; i++) { await send('touchMove', [{ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n }]); await sleep(ms == null ? 16 : ms); } };
  return { send, along,
    // press and hold, then drag to the target (if any) and let go
    drag: async (from, to, o) => { o = o || {}; await see(page, [from, to === OUT ? POOL : to].filter(x => typeof x === 'string')); await sleep(80); const a = await pt(page, from);
      await send('touchStart', [a]); if (o.hold == null) await holdOn(page); else await sleep(o.hold); const held = await dragState(page); let b = a;
      if (to) { b = typeof to === 'string' ? await pt(page, to) : to; await along(a, b, o.steps || 6); } await sleep(30);
      const mid = o.mid ? await o.mid(a, b) : await dragState(page); if (!o.keep) { await send('touchEnd', []); await sleep(o.after || 320); } return { held, mid, a, b }; },
    // a quick swipe that starts on an element
    swipe: async (from, dy) => { const a = await pt(page, from); await send('touchStart', [a]); await along(a, { x: a.x, y: a.y + dy }, 8, 12); await send('touchEnd', []); await sleep(400); } }; };

const demoPage = async (browser, o) => { const ctx = await browser.newContext(Object.assign({ viewport: { width: 900, height: 1000 }, locale: 'en-GB' }, o || {})); const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); page.__errs = errs;
  await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await page.goto('file://' + SRC); await sleep(500); return page; };
// the demo organizer with freshly generated teams in the editor
const openEditor = async page => { await page.click('[data-act="org-open"]'); await sleep(80); await page.click('[data-act="org-demo"]'); await sleep(300); await page.click('[data-act="roster-open"]'); await sleep(200); await page.click('[data-act="roster-generate"]'); await sleep(400); await page.evaluate(() => document.querySelector('.courts').scrollIntoView({ block: 'center' })); await sleep(100); };

(async () => {
  const browser = await chromium.launch();

  // =================== 1. mouse, demo page
  {
    const page = await demoPage(browser); await openEditor(page);
    let T = await teams(page), P = await pool(page), T2, P2, mid;
    check('the editor is up: ' + T.length + ' teams with ' + T.flat().length + ' players, ' + P.length + ' not in the roster; the hint names both ways', T.length >= 4 && T.flat().length >= 8 && P.length >= 2 && /Drag a player onto another to swap them, or onto a team to move them there; on a phone, press and hold first\. Tapping works too/.test(await page.textContent('.legend')), [T, P]);
    check('nothing is being dragged; the free spot of every team reads "+ add"', J(await dragState(page)) === IDLE(), await dragState(page));
    check('the map above is there (a frame on the page: the redraw after a drop must not make the page jump)', (await page.$$('.map iframe')).length === 1);

    // a click is still a click
    const a0 = await pt(page, chip(T[0][0])); await page.mouse.move(a0.x, a0.y); await page.mouse.down(); await page.mouse.move(a0.x + 3, a0.y + 2); await page.mouse.up(); await sleep(120);
    check('press, move 3 px, release: a click as before (the player is selected, nothing is dragged)', (await page.$eval(chip(T[0][0]), e => e.classList.contains('sel'))) && !(await dragState(page)).on && J(await teams(page)) === J(T));
    await page.click(chip(T[0][0])); await sleep(100);

    // swap
    const A = T[0][0], B = T[1][0]; const geo0 = await courtsGeo(page); const y0 = await scrollY(page); let geo1 = '';
    let ghostBox = null; const plainBg = await page.$eval(chip(B), e => getComputedStyle(e).backgroundColor);
    mid = await mdrag(page, chip(A), chip(B), { mid: async (a, b) => { geo1 = await courtsGeo(page); await sleep(220); ghostBox = await page.evaluate(([s, x, y, plain]) => { const q = e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }; return { g: q(document.querySelector('.dnd-ghost')), t: q(document.querySelector(s)), p: { x, y }, fill: getComputedStyle(document.querySelector(s)).backgroundColor, plain }; }, [chip(B), b.x, b.y, plainBg]); return dragState(page); } });
    check('while dragging: the player floats under the pointer, its own chip is dimmed, the target is marked, "Not in the roster" offers "Take out of the roster"', mid.on && mid.ghosts === 1 && mid.ghost.length > 1 && mid.src === A && mid.over === 'chip:' + B && mid.overs === 1 && mid.out === 'Take out of the roster' && mid.sel === 0, mid);
    check('… and nothing in the courts moves when the drag starts: every team, chip and label sits where it was (the free spots keep reading "+ add")', geo1 === geo0 && mid.add === '+ add', [geo0.length, geo1.length]);
    check('… the floating chip hangs just below the pointer, so the name it would be dropped on stays readable (it does not cover that chip)', ghostBox && ghostBox.g.top >= ghostBox.p.y + 8 && ghostBox.g.top <= ghostBox.p.y + 24 && ghostBox.g.left <= ghostBox.p.x && ghostBox.g.right >= ghostBox.p.x && ghostBox.g.top >= ghostBox.t.bottom - 6 && ghostBox.fill !== ghostBox.plain, ghostBox);
    T2 = await teams(page);
    check('dropped on another player: the two swap, everyone else stays where they were', J(T2) === J(swapped(T, A, B)) && J(await draft(page)) === J(T2) && J(await pool(page)) === J(P), [T, T2]);
    check('after the drop: no floating chip, nothing selected, nothing marked', J(await dragState(page)) === IDLE(), await dragState(page));
    check('… and the page is where it was (' + y0 + ' px): the redraw does not make it jump', (await scrollY(page)) === y0, [y0, await scrollY(page)]);
    check('the draft is kept on the device like after a tap', J(await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('vb.drafts')); const x = d[window.__vb.S.vm.eventId]; return (x.t || x).map(t => t.map(p => p.k)); })) === J(T2));
    T = T2;

    // clicks after a drag
    await page.click(chip(T[2][0])); await sleep(100);
    check('a click a moment after a drag is a click again', await page.$eval(chip(T[2][0]), e => e.classList.contains('sel')));
    mid = await mdrag(page, chip(T[0][1]), chip(T[3][0])); T2 = await teams(page);
    check('a drag while a player was selected by tap: the selection is let go, only the dragged pair swaps', mid.sel === 0 && J(T2) === J(swapped(T, T[0][1], T[3][0])) && (await dragState(page)).sel === 0, [mid, T2]);
    T = T2;
    await mdrag(page, chip(T[0][0]), chip(T[1][0]), { after: 20 }); const guard = await page.evaluate(s => { const d = window.__vb.DND; const left = d.noClick - Date.now(); d.noClick = Date.now() + 200; document.querySelector(s).click(); return { left, after: d.noClick }; }, chip(T[2][0])); await sleep(80); const stray = (await dragState(page)).sel; T2 = await teams(page);
    await sleep(300); await page.evaluate(s => document.querySelector(s).click(), chip(T[2][0])); await sleep(80);
    check('a stray click right after the drop (some browsers send one) is ignored for a quarter of a second; one a moment later counts', guard.left > -3000 && guard.left <= 250 && guard.after === 0 && stray === 0 && J(T2) === J(swapped(T, T[0][0], T[1][0])) && (await dragState(page)).sel === 1, [guard, stray, await dragState(page)]);
    await page.click(chip(T[2][0])); await sleep(80); T = T2;

    // onto a team
    const M = T[0][0]; mid = await mdrag(page, chip(M), teamSlot(3)); T2 = await teams(page);
    check('dropped on the free spot of another team: the player moves to the end of that team', mid.over === 'team:3' && J(T2[0]) === J(T[0].slice(1)) && J(T2[3]) === J(T[3].concat([M])) && J(T2[1]) === J(T[1]) && J(T2[2]) === J(T[2]), [mid, T, T2]);
    check('the counts next to the team names follow (' + T2[0].length + ' and ' + T2[3].length + ')', new RegExp('^' + T2[0].length + '/').test(await page.$eval('.team[data-team="0"] h5 span:last-child', e => e.textContent)) && new RegExp('^' + T2[3].length + '/').test(await page.$eval('.team[data-team="3"] h5 span:last-child', e => e.textContent)));
    T = T2;
    mid = await mdrag(page, chip(T[1][0]), '.team[data-team="2"] h5'); T2 = await teams(page);
    check('anywhere on a team that is not a player counts as that team (here: its heading)', mid.over === 'team:2' && J(T2[2]) === J(T[2].concat([T[1][0]])) && T2[1].length === T[1].length - 1, [mid, T2]);
    T = T2;
    mid = await mdrag(page, chip(T[3][0]), teamSlot(3)); T2 = await teams(page);
    check('dropped on the own team: nothing is marked and nothing changes', mid.on && mid.over === '' && J(T2) === J(T), [mid, T2]);
    mid = await mdrag(page, chip(T[3][0]), chip(T[3][1])); T2 = await teams(page);
    check('dropped on a player of the own team: the two change places', mid.over === 'chip:' + T[3][1] && J(T2) === J(swapped(T, T[3][0], T[3][1])), [mid, T2]);
    T = T2;

    // out of the roster and back in
    const O = T[2][0]; mid = await mdrag(page, chip(O), OUT); T2 = await teams(page); P2 = await pool(page);
    check('dropped on "Take out of the roster": the player is taken out and shows up under "Not in the roster"', mid.over === 'pool' && where(T2, O) === null && P2.includes(O) && P2.length === P.length + 1 && T2.flat().length === T.flat().length - 1, [mid, P2]);
    T = T2; P = P2;
    const O2 = T[3][0]; mid = await mdrag(page, chip(O2), POOL); T2 = await teams(page); P2 = await pool(page);
    check('… the heading "Not in the roster" works as well (the whole area takes the drop)', mid.over === 'pool' && where(T2, O2) === null && P2.includes(O2) && P2.length === P.length + 1, [mid, P2]);
    T = T2; P = P2;
    const X = T[1][0]; mid = await mdrag(page, pchip(O), chip(X)); T2 = await teams(page); P2 = await pool(page);
    check('a player from "Not in the roster" dropped on a player takes that place; the other one goes to "Not in the roster"', mid.over === 'chip:' + X && mid.out === '' && J(T2) === J(T.map(t => t.map(k => (k === X ? O : k)))) && P2.includes(X) && !P2.includes(O) && P2.length === P.length, [mid, T2, P2]);
    T = T2; P = P2;
    mid = await mdrag(page, pchip(X), teamSlot(0)); T2 = await teams(page); P2 = await pool(page);
    check('… dropped on a team joins it', mid.over === 'team:0' && J(T2[0]) === J(T[0].concat([X])) && !P2.includes(X) && P2.length === P.length - 1, [mid, T2]);
    T = T2; P = P2;
    mid = await mdrag(page, pchip(P[0]), pchip(P[1]));
    check('… dropped inside "Not in the roster" (on another player, or on free space): nothing is marked, nothing changes', mid.on && mid.over === '' && J(await teams(page)) === J(T) && J(await pool(page)) === J(P) && (await mdrag(page, pchip(P[0]), POOL)).over === '' && J(await pool(page)) === J(P), mid);
    const I = P[1], D = T[2][0]; let tgt = null; mid = await mdrag(page, chip(D), pchip(I), { mid: async () => { tgt = await page.$eval(pchip(I), e => { const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color, unpaid: e.classList.contains('unpaid') }; }); return dragState(page); } }); T2 = await teams(page); P2 = await pool(page);
    check('a placed player dropped on a player under "Not in the roster": they swap too (that one comes in, the dragged one goes out)', mid.over === 'out:' + I && J(T2) === J(T.map(t => t.map(k => (k === D ? I : k)))) && P2.includes(D) && !P2.includes(I) && P2.length === P.length, [mid, T2, P2]);
    check('… the marked target is filled in the court colour with light text, also when it is a dashed "not paid" chip (readable, not white on pale)', tgt && tgt.unpaid && tgt.bg !== tgt.fg && /^rgb\((\d+), (\d+), (\d+)\)$/.test(tgt.bg) && (m => +m[2] > +m[0] + 60)(tgt.bg.match(/\d+/g)) && tgt.fg === 'rgb(255, 255, 255)', tgt);
    T = T2; P = P2;

    // not on a target, Escape, leaving the window
    mid = await mdrag(page, chip(T[0][0]), '.legend');
    check('dropped somewhere else (on the hint): nothing changes', mid.on && mid.over === '' && J(await teams(page)) === J(T) && J(await dragState(page)) === IDLE());
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true }); await page.keyboard.press('Escape'); await sleep(80); const escd = await dragState(page); await page.mouse.up(); await sleep(300);
    check('Escape while dragging: the drag is called off, releasing the button afterwards does nothing', mid.on && J(escd) === IDLE() && J(await teams(page)) === J(T) && (await dragState(page)).sel === 0, [mid, escd]);
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true }); await page.evaluate(() => window.dispatchEvent(new Event('blur'))); await sleep(80); const blurd = await dragState(page); await page.mouse.up(); await sleep(300);
    check('the window loses the focus while dragging: called off as well', mid.on && J(blurd) === IDLE() && J(await teams(page)) === J(T));
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await sleep(80); const hid = await dragState(page); await page.mouse.up(); await sleep(300);
    check('the page goes to the background while dragging: called off as well', mid.on && J(hid) === IDLE() && J(await teams(page)) === J(T));
    // the button is let go where the page cannot see it (outside the window, on a browser without pointer capture)
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true, mid: async (a, b) => { const on = (await dragState(page)).on; await page.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 0, clientX: x, clientY: y, bubbles: true })), [b.x, b.y]); await sleep(60); return { on, after: await dragState(page) }; } }); await page.mouse.up(); await sleep(300);
    check('the mouse comes back with no button held (it was let go outside): the drag is called off instead of sticking to the pointer', mid.on && J(mid.after) === IDLE() && J(await teams(page)) === J(T), mid);
    { const a = await pt(page, chip(T[0][0])); await page.mouse.move(a.x, a.y); await page.mouse.down(); const pend1 = await page.evaluate(() => !!window.__vb.DND.pend); await page.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', buttons: 0, clientX: x + 80, clientY: y + 40, bubbles: true })), [a.x, a.y]); const st = await page.evaluate(() => ({ pend: !!window.__vb.DND.pend, on: window.__vb.DND.on })); await page.mouse.up(); await sleep(150);
      check('… the same before the drag has started: a press that was let go unseen does not turn into a drag later', pend1 && !st.pend && !st.on && J(await teams(page)) === J(T), [pend1, st]); if ((await dragState(page)).sel) { await page.click(chip(T[0][0])); await sleep(80); } }
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true, mid: async (a, b) => { await page.evaluate(([x, y]) => window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', button: 0, buttons: 1, clientX: x, clientY: y, bubbles: true })), [b.x, b.y]); await sleep(60); return dragState(page); } }); await page.mouse.up(); await sleep(300);
    check('a new press while a drag is still on (its end was missed): the old drag is called off', J(mid) === IDLE() && J(await teams(page)) === J(T), mid);
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true, mid: async () => { await page.evaluate(() => document.querySelector('[data-act="roster-preview"]').click()); await sleep(80); return Object.assign(await dragState(page), { editing: await page.evaluate(() => window.__vb.S.ui && !!document.querySelector('.chip[data-act="roster-chip"]')) }); } }); await page.mouse.up(); await sleep(300); T2 = await teams(page);
    check('another button is pressed while a drag is on (the keyboard, a second pointer): ignored; the drag goes on and its drop lands', mid.on && mid.editing && (await page.$$('.chip[data-act="roster-chip"]')).length > 0 && J(T2) === J(swapped(T, T[0][0], T[1][0])), mid); T = T2;
    // the page is not redrawn under the pointer
    mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true, mid: async () => { await page.evaluate(() => { document.querySelector('.dnd-src').dataset.mark = 'same'; const v = window.__vb; v.S.lastHTML = ''; v.render(); }); return page.evaluate(() => ({ mark: (document.querySelector('.dnd-src') || { dataset: {} }).dataset.mark || '', ghosts: document.querySelectorAll('.dnd-ghost').length })); } });
    await page.mouse.up(); await sleep(300); T2 = await teams(page);
    check('a redraw that is asked for during a drag waits: the chips under the pointer stay, the drop still lands', mid.mark === 'same' && mid.ghosts === 1 && J(T2) === J(swapped(T, T[0][0], T[1][0])) && !(await page.$('[data-mark]')), [mid, T2]);
    T = T2;
    // another chip has the keyboard focus when the drop comes: the page still stays where it is
    { const ys = await scrollY(page); mid = await mdrag(page, chip(T[0][0]), chip(T[1][0]), { keep: true, mid: async () => { await page.evaluate(s => document.querySelector(s).focus({ preventScroll: true }), chip(T[2][0])); return page.evaluate(() => document.activeElement.dataset.k || ''); } }); await page.mouse.up(); await sleep(300); T2 = await teams(page);
      check('another player has the keyboard focus when the drop comes: the page still stays where it is', mid === T[2][0] && J(T2) === J(swapped(T, T[0][0], T[1][0])) && (await scrollY(page)) === ys, [mid, ys, await scrollY(page)]); T = T2; }
    // the wheel during a drag (fresh teams first: two players in each again)
    await page.click('[data-act="roster-shuffle"]'); await sleep(400); T = await teams(page); P = await pool(page);
    { await page.evaluate(() => document.querySelector('.courts').scrollIntoView({ block: 'center' })); await sleep(100); const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[1][0])), c = await pt(page, chip(T[3][0])); const ys = await scrollY(page);
      await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 3, { steps: 2 }); await page.mouse.move(c.left + 12, c.y, { steps: 5 }); await sleep(40); const over1 = (await dragState(page)).over;
      await page.mouse.wheel(0, -Math.round(c.top - b.top)); let over2 = ''; for (let i = 0; i < 25; i++) { await sleep(60); over2 = (await dragState(page)).over; if (over2 === 'chip:' + T[1][0]) break; }
      const ym = await scrollY(page); await page.mouse.up(); await sleep(300); T2 = await teams(page);
      check('the wheel turns during a drag: the page scrolls under the pointer (' + ys + ' → ' + ym + ' px), the mark follows, the drop lands on what is under the pointer then', T.every(t => t.length === 2) && over1 === 'chip:' + T[3][0] && over2 === 'chip:' + T[1][0] && ym < ys && J(T2) === J(swapped(T, T[0][0], T[1][0])) && (await scrollY(page)) === ym, [over1, over2, ys, ym, T2]); T = T2; }

    // a pen that reports as a pointer only (Windows): like a mouse
    { await see(page, [chip(T[0][0]), chip(T[1][0])]); await sleep(60); const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[1][0]));
      const st = await page.evaluate(([s, a, b]) => { const ev = (t, x, y, buttons, el) => (el || window).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'pen', pointerId: 5, button: 0, buttons, clientX: x, clientY: y })); const d = window.__vb.DND;
        ev('pointerdown', a.x, a.y, 1, document.querySelector(s)); const pend = !!(d.pend && d.pend.pen); ev('pointermove', a.x + 10, a.y + 3, 1); const on = d.on && !d.touch; ev('pointermove', b.x, b.y, 1); const over = !!document.querySelector('.chip.dnd-over'); ev('pointerup', b.x, b.y, 0); return { pend, on, over, after: d.on }; }, [chip(T[0][0]), a, b]); await sleep(300); T2 = await teams(page);
      check('a pen that reports as a pointer only (Windows): it drags like a mouse', st.pend && st.on && st.over && !st.after && J(T2) === J(swapped(T, T[0][0], T[1][0])), st); T = T2; }

    // tapping still does everything it did
    await page.click(chip(T[0][0])); await sleep(80); await page.click(chip(T[1][0])); await sleep(120); T2 = await teams(page);
    check('tapping one player and then another still swaps them', J(T2) === J(swapped(T, T[0][0], T[1][0])));
    T = T2; await page.click(chip(T[0][0])); await sleep(80); const addTxt = await page.$eval(teamSlot(2), e => e.textContent); await page.click(teamSlot(2)); await sleep(120); T2 = await teams(page);
    check('tapping a player and then "Move here" still moves them', addTxt === 'Move here' && J(T2[2]) === J(T[2].concat([T[0][0]])) && J(T2[0]) === J(T[0].slice(1)), [addTxt, T2]);
    T = T2; await page.click(chip(T[1][0])); await sleep(80); await page.click('[data-act="roster-remove"]'); await sleep(120);
    check('tapping a player and "Remove from roster" still takes them out', where(await teams(page), T[1][0]) === null && (await pool(page)).includes(T[1][0]));
    T = await teams(page); P = await pool(page);
    await page.click(pchip(P[0])); await sleep(80); await page.click(chip(T[1][0])); await sleep(120); T2 = await teams(page);
    check('tapping a player under "Not in the roster" and then a placed player still puts the first in that place', J(T2) === J(T.map(t => t.map(k => (k === T[1][0] ? P[0] : k)))) && (await pool(page)).includes(T[1][0]), T2);
    T = T2;
    await page.focus(chip(T[0][0])); await page.keyboard.press('Enter'); await sleep(100);
    check('with the keyboard a player is still picked with Enter', await page.$eval(chip(T[0][0]), e => e.classList.contains('sel'))); await page.focus(chip(T[0][0])); await page.keyboard.press('Enter'); await sleep(80);
    // right button, Ctrl: no drag
    const rb = await pt(page, chip(T[0][0])); await page.mouse.move(rb.x, rb.y); await page.mouse.down({ button: 'right' }); await page.mouse.move(rb.x + 40, rb.y + 30, { steps: 4 }); const rst = await dragState(page); await page.mouse.up({ button: 'right' }); await sleep(100);
    check('the right mouse button does not drag', !rst.on && rst.ghosts === 0 && J(await teams(page)) === J(T));
    await page.keyboard.down('Control'); await page.mouse.move(rb.x, rb.y); await page.mouse.down(); await page.mouse.move(rb.x + 40, rb.y + 30, { steps: 4 }); const cst = await dragState(page); await page.mouse.up(); await page.keyboard.up('Control'); await sleep(100);
    check('a press with Ctrl held (the context menu on a Mac) does not drag', !cst.on && cst.ghosts === 0 && J(await teams(page)) === J(T)); await page.evaluate(() => { const c = document.querySelector('.courts .chip.sel'); if (c) c.click(); }); await sleep(80);

    // preview and save carry what was dragged
    const N = await names(page); await page.click('[data-act="roster-preview"]'); await sleep(250);
    check('in the preview nothing can be dragged; it shows the teams as arranged', (await page.$$('.chip[data-act="roster-chip"]')).length === 0 && J(await page.evaluate(() => [...document.querySelectorAll('.court .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())))) === J(N), N);
    { const c = await pt(page, '.court .team .chip'); await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 60, c.y + 40, { steps: 4 }); const st = await dragState(page); await page.mouse.up(); await sleep(100); check('… pressing and moving on a name there does nothing', !st.on && st.ghosts === 0); }
    await page.click('[data-act="roster-save"]'); await sleep(400);
    check('saving stores the teams as they were dragged', J(await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const s = db.sessions[window.__vb.S.vm.eventId]; return s.roster.t; })) === J(N), N);
    check('no page errors (mouse)', page.__errs.length === 0, page.__errs);
    await page.context().close();
  }

  // =================== 2. mouse: the page scrolls when the pointer is near the edge
  {
    const page = await demoPage(browser, { viewport: { width: 900, height: 430 } }); await openEditor(page);
    const T = await teams(page); await page.evaluate(() => document.querySelector('.team[data-team="0"]').scrollIntoView({ block: 'start' })); await sleep(120); await page.evaluate(() => window.scrollBy(0, -110)); await sleep(100);
    const last = T.length - 1; const y0 = await scrollY(page);
    const a = await pt(page, chip(T[0][0])); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 8, a.y + 3, { steps: 2 }); await page.mouse.move(a.x, 425, { steps: 5 }); // at the bottom edge, and wait
    let y1 = y0; for (let i = 0; i < 50; i++) { await sleep(60); const r = await page.evaluate(s => { const b = document.querySelector(s).getBoundingClientRect(); return { y: Math.round(window.scrollY), mid: b.top + b.height / 2 }; }, chip(T[last][0])); y1 = r.y; if (r.mid < 300) break; }
    await page.mouse.move(a.x, 215, { steps: 3 }); await sleep(150); const y2 = await scrollY(page); await sleep(250); const y3 = await scrollY(page);   // away from the edge: the page stands still
    const c = await pt(page, chip(T[last][0])); await page.mouse.move(c.x, c.y, { steps: 4 }); await sleep(60); const st = await dragState(page); await page.mouse.up(); await sleep(300); const T2 = await teams(page);
    check('dragging to the bottom edge scrolls the page (' + y0 + ' → ' + y1 + ' px) until a team further down is in reach; away from the edge the page stands still; the drop lands on the player there', y1 > y0 + 40 && y3 === y2 && st.over === 'chip:' + T[last][0] && J(T2) === J(swapped(T, T[0][0], T[last][0])) && (await scrollY(page)) === y3, [y0, y1, y2, y3, st]);
    const b = await pt(page, chip(T2[last][0])); const ys = await scrollY(page); await page.mouse.move(b.x, b.y); await page.mouse.down(); await page.mouse.move(b.x + 8, b.y + 3, { steps: 2 }); await page.mouse.move(b.x, 4, { steps: 5 }); await sleep(900); const yu = await scrollY(page); await page.keyboard.press('Escape'); await page.mouse.up(); await sleep(150);
    check('… and to the top edge scrolls back up (' + ys + ' → ' + yu + ' px)', yu < ys - 60, [ys, yu]);
    // picked up right at the top edge: the page does not run off by itself
    { const T3 = await teams(page); await page.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); window.scrollBy(0, r.top - 30); }, chip(T3[0][0])); await sleep(120); const c = await pt(page, chip(T3[0][0])); const s0 = await scrollY(page);
      await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 9, c.y, { steps: 2 }); await sleep(500); const on = (await dragState(page)).on; const s1 = await scrollY(page);
      await page.mouse.move(c.x + 9, c.y - 14, { steps: 2 }); await sleep(500); const s2 = await scrollY(page); await page.keyboard.press('Escape'); await page.mouse.up(); await sleep(150);
      check('a player picked up right at the top edge (' + Math.round(c.y) + ' px from it): the page stays (' + s0 + ' → ' + s1 + ' px) until the pointer moves towards the edge (→ ' + s2 + ' px)', on && c.y < 72 && s1 === s0 && s2 < s1 - 20, [c.y, s0, s1, s2]); }
    check('no page errors (scrolling)', page.__errs.length === 0, page.__errs);
    await page.context().close();
  }

  // =================== 3. a finger on a phone
  {
    const page = await demoPage(browser, { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await openEditor(page); const f = await finger(page);
    let T = await teams(page), P = await pool(page), T2, P2, r, y0, y1, st;
    // a tap
    await see(page, [chip(T[0][0])]); await sleep(80); await page.tap(chip(T[0][0])); await sleep(150);
    check('a tap is a tap: the player is selected, nothing is dragged', (await page.$eval(chip(T[0][0]), e => e.classList.contains('sel'))) && !(await dragState(page)).on); await page.tap(chip(T[0][0])); await sleep(150);
    // a swipe that starts on a player scrolls the page
    y0 = await scrollY(page); await f.swipe(chip(T[0][0]), -160); y1 = await scrollY(page); st = await dragState(page);
    check('a swipe that starts on a player scrolls the page (' + y0 + ' → ' + y1 + ' px) and drags nobody', y1 > y0 + 60 && J(st) === IDLE() && J(await teams(page)) === J(T), [y0, y1, st]);
    // press and hold, then drag
    const A = T[0][0], B = T[1][0]; await see(page, [chip(A), chip(B)]); await sleep(120); y0 = await scrollY(page); const geo0 = await courtsGeo(page); let geo1 = '';
    r = await f.drag(chip(A), chip(B), { mid: async () => { geo1 = await courtsGeo(page); return dragState(page); } }); y1 = await scrollY(page); T2 = await teams(page);
    check('press and hold picks the player up (after about 0.3 s, without moving); "Not in the roster" offers "Take out of the roster"', r.held.on && r.held.ghosts === 1 && r.held.src === A && r.held.out === 'Take out of the roster' && r.held.add === '+ add', r.held);
    check('… nothing in the courts moves at that moment', geo1 === geo0, [geo0.length, geo1.length]);
    check('… dragged onto another player and let go: the two swap', r.mid.over === 'chip:' + B && J(T2) === J(swapped(T, A, B)), [r.mid, T2]);
    check('… the page did not scroll while the finger moved, and nothing is selected afterwards (no tap follows a drag)', y1 === y0 && J(await dragState(page)) === IDLE(), [y0, y1, await dragState(page)]);
    T = T2;
    { const a = await pt(page, chip(T[0][0])); await f.send('touchStart', [a]); await holdOn(page); await sleep(220); const g = await page.evaluate(() => { const r = document.querySelector('.dnd-ghost').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }); await f.send('touchCancel', []); await sleep(200);
      check('the picked-up player floats above the fingertip (about 20 px clear), so the name is not under the finger', g.bottom <= a.y - 14 && g.bottom > a.y - 34 && g.left < a.x && g.right > a.x, { a, g }); }
    // a slow tap: hold without moving
    r = await f.drag(chip(T[0][0]), null); st = await dragState(page);
    check('press and hold, then let go without moving: that is a slow tap, the player is selected as by a tap (nothing moved)', r.held.on && J(await teams(page)) === J(T) && J(st) === IDLE({ sel: 1, add: 'Move here' }) && (await page.$eval(chip(T[0][0]), e => e.classList.contains('sel'))), [r.held, st]);
    r = await f.drag(chip(T[1][0]), null); T2 = await teams(page);
    check('… and a second slow tap on another player swaps the two, like two taps', J(T2) === J(swapped(T, T[0][0], T[1][0])) && J(await dragState(page)) === IDLE(), [T2, await dragState(page)]);
    T = T2;
    await see(page, [pchip(P[0])]); await sleep(80); r = await f.drag(pchip(P[0]), null); st = await dragState(page);
    check('… a slow tap on a player under "Not in the roster" selects that one', st.sel === 1 && (await page.$eval(pchip(P[0]), e => e.classList.contains('sel'))) && J(await teams(page)) === J(T), st); await page.tap(pchip(P[0])); await sleep(150);
    // too short a press
    await see(page, [chip(T[0][0]), chip(T[1][0])]); await sleep(120);
    r = await f.drag(chip(T[0][0]), chip(T[1][0]), { hold: 60, steps: 3 });
    check('a press that is too short does not pick anyone up', !r.held.on && !r.mid.on && J(await teams(page)) === J(T) && J(await dragState(page)) === IDLE(), r);
    // a finger that trembles while holding
    { await see(page, [chip(T[0][0]), teamSlot(3)]); await sleep(120); const a = await pt(page, chip(T[0][0])); await f.send('touchStart', [a]); await sleep(90); await f.send('touchMove', [{ x: a.x + 3, y: a.y + 2 }]); await sleep(90); await f.send('touchMove', [{ x: a.x + 4, y: a.y - 3 }]); await holdOn(page); const held = await dragState(page); const b = await pt(page, teamSlot(3)); await f.along(a, b, 6); await sleep(30); const over = (await dragState(page)).over; await f.send('touchEnd', []); await sleep(320); T2 = await teams(page);
      check('a finger that trembles a few pixels while holding still picks the player up; dropped on a team: moved there', held.on && over === 'team:3' && J(T2[3]) === J(T[3].concat([T[0][0]])) && J(T2[0]) === J(T[0].slice(1)), [held, over, T2]); T = T2; }
    // out and in
    const O = T[1][0]; r = await f.drag(chip(O), OUT); T2 = await teams(page); P2 = await pool(page);
    check('dragged onto "Take out of the roster": taken out', r.mid.over === 'pool' && where(T2, O) === null && P2.includes(O), [r.mid, P2]);
    T = T2; P = P2;
    const X = T[2][0]; r = await f.drag(pchip(O), chip(X)); T2 = await teams(page); P2 = await pool(page);
    check('a player from "Not in the roster" dragged onto a player takes that place', r.mid.over === 'chip:' + X && J(T2) === J(T.map(t => t.map(k => (k === X ? O : k)))) && P2.includes(X) && !P2.includes(O), [r.mid, T2, P2]);
    T = T2; P = P2;
    r = await f.drag(chip(T[3][0]), pchip(X)); T2 = await teams(page); P2 = await pool(page);
    check('a placed player dragged onto a player under "Not in the roster": they swap', r.mid.over === 'out:' + X && J(T2) === J(T.map(t => t.map(k => (k === T[3][0] ? X : k)))) && P2.includes(T[3][0]) && !P2.includes(X), [r.mid, T2, P2]);
    T = T2; P = P2;
    r = await f.drag(pchip(P[0]), teamSlot(1)); T2 = await teams(page);
    check('a player from "Not in the roster" dragged onto a team joins it', r.mid.over === 'team:1' && J(T2[1]) === J(T[1].concat([P[0]])) && !(await pool(page)).includes(P[0]), [r.mid, T2]);
    T = T2; P = await pool(page);
    // a second finger, the system taking the touch away, a touch whose end was missed
    await see(page, [chip(T[0][0]), chip(T[2][0])]); await sleep(120);
    { const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[2][0])); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, b, 4); const on1 = (await dragState(page)).on; await f.send('touchStart', [{ x: b.x, y: b.y, id: 0 }, { x: 60, y: 300, id: 1 }]); await sleep(80); const st2 = await dragState(page); await f.send('touchEnd', []); await sleep(320);
      check('a second finger on the screen calls the drag off', on1 && J(st2) === IDLE() && J(await teams(page)) === J(T), [on1, st2]); }
    { const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[2][0])); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, b, 4); const on1 = (await dragState(page)).on; await f.send('touchCancel', []); await sleep(200); const st3 = await dragState(page);
      check('the touch is taken away by the system (a call, a gesture): called off, nothing changes', on1 && J(st3) === IDLE() && J(await teams(page)) === J(T), st3); }
    { const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[2][0])); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, b, 4); const on1 = (await dragState(page)).on;
      await page.evaluate(() => { const t = new Touch({ identifier: 4711, target: document.body, clientX: 20, clientY: 20 }); window.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], targetTouches: [t], changedTouches: [t] })); }); await sleep(80); const st4 = await dragState(page); await f.send('touchEnd', []); await sleep(320);
      check('a new touch while a drag is still on (its end was missed): the old drag is called off, so it can never stick', on1 && J(st4) === IDLE() && J(await teams(page)) === J(T), st4); }
    { const a = await pt(page, chip(T[0][0])), b = await pt(page, chip(T[2][0])); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, b, 4); const on1 = (await dragState(page)).on;
      await page.evaluate(() => { const d = window.__vb.DND; const t = new Touch({ identifier: d.tid, target: d.src, clientX: d.x + 12, clientY: d.y + 12 }); window.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: false, touches: [t], targetTouches: [t], changedTouches: [t] })); }); await sleep(80); const st5 = await dragState(page); await f.send('touchEnd', []); await sleep(320);
      check('the browser takes the gesture over and scrolls (the move can no longer be stopped): the drag gives up instead of fighting it', on1 && J(st5) === IDLE() && J(await teams(page)) === J(T), st5); }
    // a pen that also reports as a touch (iPad, Android): the press is taken as a finger's, so a stroke does not drag at once
    { await see(page, [chip(T[0][0]), chip(T[2][0])]); await sleep(120); const a = await pt(page, chip(T[0][0]));
      const st = await page.evaluate(async ([s, a]) => { const el = document.querySelector(s); const d = window.__vb.DND; const wait = ms => new Promise(r => setTimeout(r, ms));
        const pev = (t, x, y, buttons, on) => (on || window).dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerType: 'pen', pointerId: 9, button: 0, buttons, clientX: x, clientY: y }));
        const T = (x, y) => new Touch({ identifier: 3, target: el, clientX: x, clientY: y }); const tev = (type, list, changed) => el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: list, targetTouches: list, changedTouches: changed }));
        pev('pointerdown', a.x, a.y, 1, el); const pen = !!(d.pend && d.pend.pen); const t0 = T(a.x, a.y); tev('touchstart', [t0], [t0]); const asTouch = !!(d.pend && d.pend.touch);
        pev('pointermove', a.x + 12, a.y + 2, 1); const noDragYet = !d.on && !!d.pend;   // the pen's own move does not start a mouse-style drag
        await wait(360); const held = d.on && d.touch; pev('pointerup', a.x, a.y, 0); const stillOn = d.on; tev('touchend', [], [t0]); await wait(50);
        return { pen, asTouch, noDragYet, held, stillOn, after: d.on, sel: document.querySelectorAll('.courts .chip.sel').length }; }, [chip(T[0][0]), a]); await sleep(300);
      check('a pen that also reports as a touch (iPad, Android) is handled like a finger: its stroke does not drag at once, press and hold does', st.pen && st.asTouch && st.noDragYet && st.held && st.stillOn && !st.after && st.sel === 1 && J(await teams(page)) === J(T), st); await page.tap(chip(T[0][0])); await sleep(200); }
    // the edge scrolls with a finger too
    { await page.evaluate(() => document.querySelector('.team[data-team="0"]').scrollIntoView({ block: 'start' })); await sleep(120); await page.evaluate(() => window.scrollBy(0, -130)); await sleep(120);
      const a = await pt(page, chip(T[0][0])); const ya = await scrollY(page); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, { x: a.x, y: 772 }, 8); await sleep(900); const yb = await scrollY(page); const on = (await dragState(page)).on; await f.send('touchCancel', []); await sleep(200);
      check('holding a player at the bottom edge scrolls the page with a finger too (' + ya + ' → ' + yb + ' px)', on && yb > ya + 80 && J(await teams(page)) === J(T), [ya, yb]); }
    check('no page errors (finger)', page.__errs.length === 0, page.__errs);

    // Turkish, on the same phone
    await page.evaluate(() => window.scrollTo(0, 0)); await sleep(100); await page.tap('.lang .lg[data-l="tr"]'); await sleep(300);
    T = await teams(page); r = await f.drag(chip(T[0][0]), chip(T[2][0]), { keep: true }); const leg = await page.textContent('.legend'); await f.send('touchEnd', []); await sleep(320);
    check('Turkish: the hint, "+ ekle" on every team and "Kadrodan çıkar" while dragging; the swap works', /sürükleyerek yerlerini değiştir/.test(leg) && /telefonda önce basılı tut/.test(leg) && r.mid.add === '+ ekle' && r.mid.out === 'Kadrodan çıkar' && J(await teams(page)) === J(swapped(T, T[0][0], T[2][0])), [r.mid, leg.slice(0, 200)]);
    check('no page errors (Turkish)', page.__errs.length === 0, page.__errs);
    await page.context().close();
  }

  // =================== 4. a narrow phone (320 px)
  {
    const page = await demoPage(browser, { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true }); await openEditor(page); const f = await finger(page); const T = await teams(page);
    const wide0 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    const r = await f.drag(chip(T[0][0]), chip(T[3][0]), { mid: async () => Object.assign(await dragState(page), { wide: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) }) });
    check('320 px wide: press and hold, drag down to a team on the other court, swap', r.held.on && r.mid.over === 'chip:' + T[3][0] && J(await teams(page)) === J(swapped(T, T[0][0], T[3][0])), r);
    { const a = await pt(page, chip(T[3][0])); await f.send('touchStart', [a]); await holdOn(page); await f.along(a, { x: 317, y: 6 }, 6); await sleep(260); const g1 = await page.evaluate(() => { const r = document.querySelector('.dnd-ghost').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; }); await f.along({ x: 317, y: 6 }, { x: 2, y: 330 }, 6); await sleep(120); const g2 = await page.evaluate(() => { const r = document.querySelector('.dnd-ghost').getBoundingClientRect(); return { left: r.left, right: r.right }; }); await f.send('touchCancel', []); await sleep(200);
      check('320 px wide: at the edges the floating chip stays inside the window', g1.top >= 0 && g1.right <= 320 && g1.left >= 0 && g2.left >= 0 && g2.right <= 320, [g1, g2]); }
    check('320 px wide: the page is not wider than the phone, before, during and after a drag', !wide0 && !r.mid.wide && !(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) && page.__errs.length === 0, [wide0, r.mid.wide, page.__errs]);
    await page.context().close();
  }

  // =================== 5. Firebase stand-in: changes that arrive during a drag, rules between players, saving
  {
    const file = path.join(__dirname, 'fb33.html'); fs.writeFileSync(file, fs.readFileSync(SRC, 'utf8').replace(EMPTY, CFG));
    const fileOld = path.join(__dirname, 'fb33old.html'); const hasOld = fs.existsSync(OLD); if (hasOld) fs.writeFileSync(fileOld, fs.readFileSync(OLD, 'utf8').replace(EMPTY, CFG));
    const seed = () => { if (window.top !== window) return; const f = window.__fake; const d = new Date(); d.setDate(d.getDate() + 2); const id = d.toISOString().slice(0, 10); window.__sid = id;
      const P = [['uOrg', 'Gürkan'], ['uAna', 'Ana'], ['uBen', 'Ben'], ['uCem', 'Cem'], ['uDia', 'Dia'], ['uEve', 'Eve'], ['uFay', 'Fay'], ['uGus', 'Gus'], ['uHal', 'Hal'], ['uZed', 'Zed']];
      P.forEach(([uid, name]) => f.seedAccount((uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', { uid, name })); if (f.store.size) return;
      f.seed('admins/organizer@example.com', {}); f.seed('config/app', { title: 'T', organizer: 'Gürkan', currentSessionIds: [id], currentSessionId: id, levelsConverted: true });
      f.seed('sessions/' + id, { date: id, time: '19:00', place: 'X', capacity: 12, benchCap: 4, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(new Date(id + 'T19:00').getTime()), duration: 120, roster: null, summary: null, playedAt: null });
      P.forEach(([uid, name], i) => { f.seed('players/' + uid, { name, lvl: 3 + (i % 5), email: (uid === 'uOrg' ? 'organizer' : name.toLowerCase()) + '@example.com', createdAt: new f.Timestamp(1 + i) }); f.seed('names/' + name.toLowerCase().replace('ü', 'u'), { uid, name }); });
      ['uAna', 'uBen', 'uCem', 'uDia', 'uEve', 'uFay', 'uGus', 'uHal'].forEach((uid, i) => { const name = P.find(p => p[0] === uid)[1]; f.seed('signups/' + id + '_' + uid, { sessionId: id, name, uid, createdAt: new f.Timestamp(1000 + i), status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }); });
      f.seed('ratings/_rule_r1', { t: 'sameTeam', a: 'u:uAna', b: 'u:uBen', an: 'Ana', bn: 'Ben', at: new f.Timestamp(50), by: 'uOrg' }); };
    const ctx = await browser.newContext({ viewport: { width: 900, height: 1000 }, locale: 'en-GB' }); await ctx.addInitScript(() => { window.__fakeChannel = 'dnd' + 1; }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES); await ctx.addInitScript(seed);
    const mk = async src => { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.__errs = errs; await pg.route('**/cdn.jsdelivr.net/**', r => r.abort()); await pg.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await pg.goto('file://' + (src || file)); await sleep(400); return pg; };
    const google = async (pg, email, name) => { await pg.click('.status [data-act="auth-open"]:not([data-mode])'); await sleep(80); await pg.evaluate(([e, n]) => window.__fake.setGoogleEmail(e, n), [email, name]); await pg.click('[data-act="auth-google"]'); await sleep(400); await SV(pg); };
    const org = await mk(), zed = await mk(hasOld ? fileOld : file); const sid = await org.evaluate(() => window.__sid);   // Zed's page is the build that is live today
    await google(org, 'organizer@example.com', 'Gürkan'); await google(zed, 'zed@example.com', 'Zed');
    await org.click('[data-act="roster-open"]'); await sleep(200); await org.click('[data-act="roster-generate"]'); await sleep(450); await org.evaluate(() => document.querySelector('.courts').scrollIntoView({ block: 'center' })); await sleep(100);
    const K = u => sid + '_' + u;   // players are known by their sign-up
    let T = await teams(org), T2, P2; const tOf = k => where(T, k).t;
    check('the generator kept the rule "Ana and Ben in the same team" (' + T.map(t => t.length).join('+') + ' players)', tOf(K('uAna')) === tOf(K('uBen')) && /The rule between these players is kept/.test(await org.textContent('.rulesok').catch(() => '')), T);
    // break the rule by dragging, and mend it by dragging back
    const other = T.findIndex((t, i) => i !== tOf(K('uAna'))); const Y = T[other][0];
    await mdrag(org, chip(K('uBen')), chip(Y)); T2 = await teams(org);
    check('dragging Ben into another team breaks the rule: the page says so and marks both players', J(T2) === J(swapped(T, K('uBen'), Y)) && /1 of 1 rule broken/.test(await org.textContent('.rulebreak').catch(() => '')) && (await org.$eval(chip(K('uAna')), e => e.classList.contains('rulebad'))) && (await org.$eval(chip(K('uBen')), e => e.classList.contains('rulebad'))), T2);
    const ghost = await mdrag(org, chip(K('uBen')), chip(Y), { mid: async () => org.evaluate(() => { const g = document.querySelector('.dnd-ghost'); return { cls: g.className, act: g.getAttribute('data-act'), hidden: g.getAttribute('aria-hidden'), inApp: !!g.closest('#app'), text: g.textContent }; }) }); T2 = await teams(org);
    check('dragging him back mends it; the floating chip is a picture only (no action of its own, hidden from screen readers, outside the page content)', J(T2) === J(T) && /The rule between these players is kept/.test(await org.textContent('.rulesok').catch(() => '')) && ghost.act === null && ghost.hidden === 'true' && !ghost.inApp && /dnd-ghost/.test(ghost.cls) && /Ben/.test(ghost.text), ghost);
    // somebody joins while a drag is on
    const A = T[0][0], B = T[1][0];
    const mid = await mdrag(org, chip(A), chip(B), { keep: true, mid: async () => { await org.evaluate(() => { document.querySelector('.dnd-src').dataset.mark = 'same'; }); await zed.click('[data-act="join"]'); await sleep(700); return org.evaluate(() => ({ mark: (document.querySelector('.dnd-src') || { dataset: {} }).dataset.mark || '', ghosts: document.querySelectorAll('.dnd-ghost').length, on: document.documentElement.classList.contains('dnd-on'), poolNow: [...document.querySelectorAll('[data-drop="pool"] .chip[data-act="roster-pool"]')].map(c => c.dataset.key), known: window.__vb.S.vm.attendees.some(p => p.name === 'Zed') })); } });
    await org.mouse.up(); await sleep(300); T2 = await teams(org); P2 = await pool(org);
    check('a player joins while the organizer is dragging: the page already knows, but the chips under the pointer are left alone', mid.on && mid.mark === 'same' && mid.ghosts === 1 && mid.known && !mid.poolNow.includes(K('uZed')), mid);
    check('… after the drop both are there: the swap, and the new player under "Not in the roster"', J(T2) === J(swapped(T, A, B)) && P2.includes(K('uZed')) && org.__errs.length === 0, [T2, P2, org.__errs]);
    T = T2;
    // the dragged player leaves the session while being dragged
    const L = T[2][0]; const lname = await org.evaluate(k => window.__vb.S.vm.people.get(k).name, L);
    const leave = key => org.evaluate(([p]) => { const f = window.__fake; f.seed(p, Object.assign({}, f.store.get(p), { status: 'left' })); }, ['signups/' + key]);
    const mid2 = await mdrag(org, chip(L), chip(T[3][0]), { keep: true, mid: async () => { await leave(L); await sleep(300); return dragState(org); } });
    await org.mouse.up(); await sleep(300); T2 = await teams(org);
    check('a placed player (' + lname + ') leaves the session while being dragged: no error; the drop is still carried out on the draft, as a tap would', mid2.on && J(T2) === J(swapped(T, L, T[3][0])) && org.__errs.length === 0, [mid2, T2, org.__errs]);
    T = T2;
    const mid3 = await mdrag(org, pchip(K('uZed')), teamSlot(0), { keep: true, mid: async () => { await leave(K('uZed')); await sleep(300); return Object.assign(await dragState(org), { gone: await org.evaluate(() => !window.__vb.S.vm.attendees.some(p => p.name === 'Zed')) }); } });
    await org.mouse.up(); await sleep(300); T2 = await teams(org);
    check('a player from "Not in the roster" (Zed) leaves while being dragged onto a team: the drop does nothing, he is not put into a team he is no longer there for', mid3.on && mid3.gone && mid3.over === 'team:0' && J(T2) === J(T) && !(await pool(org)).includes(K('uZed')) && org.__errs.length === 0, [mid3, T2, org.__errs]);
    // save what was dragged
    await org.click('[data-act="roster-preview"]'); await sleep(250); const N = await org.evaluate(() => [...document.querySelectorAll('.court .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim()))); await org.click('[data-act="roster-save"]'); await sleep(600);
    // (teams are stored as a list of maps, each with its players: Firestore takes no list directly inside a list; build v33)
    const saved = await org.evaluate(([id]) => { const r = window.__fake.store.get('sessions/' + id).roster; return r && Array.isArray(r.teams) ? r.teams.map(x => x.p) : null; }, [sid]);
    check('saving writes the teams as they were dragged; the rules of the database accept it', Array.isArray(saved) && J(saved) === J(N) && N.flat().length >= 6, [saved, N]);
    const seen = await zed.evaluate(() => ({ ver: (document.body.textContent.match(/\(v\d+\)/) || [''])[0], teams: [...document.querySelectorAll('.court .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())) }));
    const here = await org.evaluate(() => { const s = [...document.querySelectorAll('section')].find(x => { const h = x.querySelector(':scope > h2.sec'); return h && /^Final roster/.test(h.textContent.trim()); }); return s ? [...s.querySelectorAll('.court .team')].map(t => [...t.querySelectorAll('.chip')].map(c => c.textContent.trim())) : []; });
    check('the final roster on the page shows exactly these teams. A page of an older build ' + seen.ver + ', open next to it, keeps working and shows no teams until it reloads: teams are stored in a new shape since build v33 (the old one was never accepted by Firestore)', hasOld && seen.ver === '(v29)' && J(here) === J(N) && seen.teams.length === 0, [here, seen]);
    check('no page errors (Firebase stand-in)', org.__errs.length === 0 && zed.__errs.length === 0, [org.__errs, zed.__errs]);
    await ctx.close();
  }

  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'ALL OK')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });
