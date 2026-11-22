const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const A = ['Ana', 'Ben', 'Cem', 'Dia', 'Eva', 'Fil', 'Gus', 'Hal'], Bn = ['Ivo', 'Jan', 'Kim', 'Lia', 'Max', 'Nia', 'Oli', 'Pia'];
function db({ names, levels, courts, history, pairs }) {
  const date = '2030-01-10'; const d = { example: false, config: { title: 'T', currentSessionId: date }, sessions: {}, signups: {}, contacts: {}, ratings: {}, players: {}, accounts: {}, pairs: pairs || { together: '', apart: '' } };
  d.sessions[date] = { id: date, date, time: '19:00', place: 'X', courts: courts.length, courtsList: courts, price: '', note: '', opensAt: '', duration: 120, status: 'open', playedAt: null, roster: null, summary: null, createdAt: 1 };
  names.forEach((n, i) => { d.players['u' + i] = { name: n, lvl: levels[i], email: '' }; /* organizer-set level (1-10 scale; the values used here are 1 to 5) */ d.signups[date + '_u' + i] = { id: date + '_u' + i, sessionId: date, name: n, uid: 'u' + i, createdAt: 100 + i, status: 'active', paid: true, noshow: false, guestOf: '', addedBy: 'self' }; });
  (history || []).forEach((t, h) => { const id = '2029-12-0' + (h + 1); d.sessions[id] = { id, date: id, time: '19:00', courts: t.length / 2, courtsList: Array(t.length / 2).fill('4v4'), status: 'played', roster: { t, b: [], c: Array(t.length / 2).fill('4v4') }, summary: { attendees: [] }, createdAt: h }; });
  return d;
}
async function teamsFor(browser, spec, runs) {
  const ctx = await browser.newContext(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p.addInitScript(d => { if (window.top !== window) return; localStorage.setItem('vb.localdb', JSON.stringify(d)); localStorage.setItem('vb.localAdmin', 'true'); window.__courts = d.__courts; }, Object.assign(db(spec), { __courts: spec.courts }));
  await p.goto('file:///home/claude/fbwork/v12/index.html'); await sleep(150);
  const out = await p.evaluate(n => { const vb = window.__vb; const res = []; for (let i = 0; i < n; i++) { const ctx = { id: vb.S.vm.eventId, ev: vb.S.vm.event, attendees: vb.S.vm.attendees, people: vb.S.vm.people, roster: null, current: true }; res.push(vb.generateTeams(ctx, window.__courts).map(t => t.map(x => x.n))); } return res; }, runs || 1);
  await ctx.close(); if (errs.length) throw new Error(errs.join('|')); return out;
}
const avg = (t, lv) => t.reduce((s, n) => s + lv[n], 0) / t.length;
function bestDiff(court, lv, nA) { let best = Infinity; const n = court.length; for (let m = 0; m < 1 << n; m++) { const a = [], b = []; court.forEach((x, i) => (m & 1 << i ? a : b).push(x)); if (a.length !== nA) continue; best = Math.min(best, Math.abs(avg(a, lv) - avg(b, lv))); } return best; }

(async () => {
  const browser = await chromium.launch();
  // groups A and B always played together (as opponents too) in 3 past sessions
  const names = shuffleNames(A.concat(Bn)); const levels = names.map((n, i) => [5, 1, 3, 4, 2, 3, 4, 2][i % 8]); const lv = Object.fromEntries(names.map((n, i) => [n, levels[i]]));
  const history = [0, 1, 2].map(() => [A.slice(0, 4), A.slice(4), Bn.slice(0, 4), Bn.slice(4)]);
  const runs = await teamsFor(browser, { names, levels, courts: ['4v4', '4v4'], history }, 8);
  const sameGroup = court => court.every(n => A.includes(n)) || court.every(n => Bn.includes(n));
  check('familiar groups share a court (8/8 runs)', runs.every(t => sameGroup(t[0].concat(t[1])) && sameGroup(t[2].concat(t[3]))), runs[0]);
  check('teams are 4+4 per court', runs.every(t => t.every(x => x.length === 4)));
  check('team split is level-optimal on every court', runs.every(t => [0, 1].every(c => Math.abs(Math.abs(avg(t[2 * c], lv) - avg(t[2 * c + 1], lv)) - bestDiff(t[2 * c].concat(t[2 * c + 1]), lv, 4)) < 1e-9)), runs[0]);
  // weaker signal: one shared session only for 3 pairs → still prefers them
  const h2 = [[['Ana', 'Ivo', 'Ben', 'Jan'], ['Cem', 'Kim', 'Dia', 'Lia'], ['Eva', 'Max', 'Fil', 'Nia'], ['Gus', 'Oli', 'Hal', 'Pia']]];
  const r2 = await teamsFor(browser, { names, levels, courts: ['4v4', '4v4'], history: h2 }, 5);
  const c1 = ['Ana', 'Ivo', 'Ben', 'Jan', 'Cem', 'Kim', 'Dia', 'Lia'];
  check('mixed history: courts follow last session\'s courts', r2.every(t => { const c = t[0].concat(t[1]); return c.every(n => c1.includes(n)) || c.every(n => !c1.includes(n)); }), r2[0]);
  // no history: still valid and balanced, varies between runs
  const r3 = await teamsFor(browser, { names, levels, courts: ['4v4', '4v4'], history: [] }, 6);
  check('no history: all 16 placed, balanced', r3.every(t => t.flat().length === 16 && [0, 1].every(c => Math.abs(Math.abs(avg(t[2 * c], lv) - avg(t[2 * c + 1], lv)) - bestDiff(t[2 * c].concat(t[2 * c + 1]), lv, 4)) < 1e-9)));
  check('no history: regenerate gives variety', new Set(r3.map(t => JSON.stringify(t.map(x => x.slice().sort())))).size > 1);
  // single court, 7 players (4 vs 3), pairs
  const n7 = A.slice(0, 7); const l7 = [5, 5, 1, 1, 3, 3, 2]; const lv7 = Object.fromEntries(n7.map((n, i) => [n, l7[i]]));
  const r4 = await teamsFor(browser, { names: n7, levels: l7, courts: ['4v4'], history: [], pairs: { together: 'Ana + Ben', apart: 'Cem / Dia' } }, 6);
  check('single court 7 players → 4 + 3', r4.every(t => t[0].length + t[1].length === 7 && Math.abs(t[0].length - t[1].length) === 1), r4[0]);
  check('keep-together respected', r4.every(t => t.some(x => x.includes('Ana') && x.includes('Ben'))), r4[0]);
  check('keep-apart respected', r4.every(t => !t.some(x => x.includes('Cem') && x.includes('Dia'))), r4[0]);
  // mixed sizes with history: groups first, then the stronger GROUP takes the smaller court
  const n14 = A.concat(Bn.slice(0, 6)); const h14 = [[A.slice(0, 4), A.slice(4), Bn.slice(0, 3), Bn.slice(3, 6)]];
  // (a) group B (6 players) is the stronger group → the whole of B plays 3v3, A plays 4v4
  const lA = n14.map((_, i) => i < 8 ? 2 : 5); const lvA = Object.fromEntries(n14.map((n, i) => [n, lA[i]]));
  const r5 = await teamsFor(browser, { names: n14, levels: lA, courts: ['3v3', '4v4'], history: h14 }, 4);
  check('3v3 + 4v4, stronger group of 6: that group takes the 3v3 court intact', r5.every(t => { const s = t[0].concat(t[1]); return s.length === 6 && s.every(n => Bn.slice(0, 6).includes(n)) && t[2].concat(t[3]).every(n => A.includes(n)); }), r5[0]);
  // (b) group A (8 players) is the stronger group: it still stays whole on the 4v4 (the only court it fits), B plays 3v3
  const lB = n14.map((_, i) => i < 8 ? [5, 5, 4, 4, 3, 3, 1, 1][i] : 2); const lvB = Object.fromEntries(n14.map((n, i) => [n, lB[i]]));
  const r5b = await teamsFor(browser, { names: n14, levels: lB, courts: ['3v3', '4v4'], history: h14 }, 4);
  check('3v3 + 4v4, stronger group of 8: the group stays whole on the 4v4, the six others play 3v3', r5b.every(t => { const s = t[0].concat(t[1]), b = t[2].concat(t[3]); return s.length === 6 && s.every(n => Bn.slice(0, 6).includes(n)) && b.length === 8 && b.every(n => A.includes(n)); }), r5b[0]);
  check('3v3 + 4v4: teams split level-optimally inside each court', r5b.every(t => [0, 1].every(c => Math.abs(Math.abs(avg(t[2 * c], lvB) - avg(t[2 * c + 1], lvB)) - bestDiff(t[2 * c].concat(t[2 * c + 1]), lvB, t[2 * c].length)) < 1e-9)));
  // (c) ratings cut across the groups: groups still win
  const lC = n14.map((_, i) => [5, 1, 5, 1, 5, 1, 5, 1, 5, 1, 5, 1, 3, 3][i]);
  const r5c = await teamsFor(browser, { names: n14, levels: lC, courts: ['3v3', '4v4'], history: h14 }, 4);
  check('3v3 + 4v4, mixed ratings: groups intact (B on the 3v3, A on the 4v4)', r5c.every(t => { const s = t[0].concat(t[1]); return s.every(n => Bn.slice(0, 6).includes(n)) && t[2].concat(t[3]).every(n => A.includes(n)); }), r5c[0]);
  // (d) one past group of 8 plus six newcomers, courts 2v2 + 3v3 + 4v4 (14 → 4 + 6 + 8 = 18? no: 14 = 4v4 + 3v3): with 2v2 + 5v5 the
  //     group of 8 lands on the 5v5 with two newcomers; the four STRONGEST newcomers take the 2v2 (strength as tie-breaker)
  const lD = n14.map((_, i) => i < 8 ? 3 : [5, 1, 4, 2, 4, 2][i - 8]); const lvD = Object.fromEntries(n14.map((n, i) => [n, lD[i]]));
  const h14b = [[A.slice(0, 4), A.slice(4), Bn.slice(0, 3), Bn.slice(3, 6)], [A.slice(0, 4), A.slice(4), Bn.slice(0, 3), Bn.slice(3, 6)]];
  const hOnlyA = [[A.slice(0, 4), A.slice(4)], [A.slice(4), A.slice(0, 4)]];
  const r5d = await teamsFor(browser, { names: n14, levels: lD, courts: ['2v2', '5v5'], history: hOnlyA }, 4);
  check('2v2 + 5v5, one past group of 8 + newcomers: the group stays whole on the 5v5, the four strongest newcomers play 2v2', r5d.every(t => { const s = t[0].concat(t[1]), b = t[2].concat(t[3]); const strongNew = ['Ivo', 'Kim', 'Max']; return s.length === 4 && s.every(n => Bn.slice(0, 6).includes(n)) && strongNew.every(n => s.includes(n)) && A.every(n => b.includes(n)); }), r5d[0]);
  // three tiers: 2v2 + 3v3 + 4v4 (18 players) with a keep-together pair that straddles tiers
  const n18 = A.concat(Bn).concat(['Quin', 'Rae']); const l18 = n18.map((_, i) => [5, 1, 4, 2, 3, 5, 2, 4, 3, 1, 5, 2, 4, 3, 1, 4, 3, 2][i]); const lv18 = Object.fromEntries(n18.map((n, i) => [n, l18[i]]));
  const r6 = await teamsFor(browser, { names: n18, levels: l18, courts: ['4v4', '2v2', '3v3'], history: [], pairs: { together: 'Ben + Ana', apart: '' } }, 4);
  check('2v2 + 3v3 + 4v4: courts filled by rating tier in the order given', r6.every(t => { const c4 = t[0].concat(t[1]), c2 = t[2].concat(t[3]), c3 = t[4].concat(t[5]); const np = l => l.filter(n => n !== 'Ben' && n !== 'Ana'); return c4.length === 8 && c2.length === 4 && c3.length === 6 && Math.min(...np(c2).map(n => lv18[n])) >= Math.max(...np(c3).map(n => lv18[n])) && Math.min(...np(c3).map(n => lv18[n])) >= Math.max(...np(c4).map(n => lv18[n])); }), r6[0]);
  check('2v2 + 3v3 + 4v4: keep-together pair stays in one team', r6.every(t => t.some(x => x.includes('Ana') && x.includes('Ben'))), r6[0]);
  // two courts of the same size and no history: not sorted by strength (both courts mixed)
  const r7 = await teamsFor(browser, { names, levels, courts: ['4v4', '4v4'], history: [] }, 6);
  check('same-size courts: strength is spread, not stacked on court 1', r7.some(t => avg(t[0].concat(t[1]), lv) < Math.max(...levels) && Math.abs(avg(t[0].concat(t[1]), lv) - avg(t[2].concat(t[3]), lv)) < 1.5), r7[0]);
  await browser.close();
  console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
function shuffleNames(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = (i * 7 + 3) % (i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; }
