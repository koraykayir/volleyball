// Team generator with rules between players: on random small cases the number of broken rules must equal the true
// minimum (found here by plain exhaustive search, written independently of the page), the teams must be complete and
// the right size, and without a conflict nothing may be broken. Also timing on a full-size case.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 900) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch(); const ctx = await browser.newContext(); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' }));
  await p.goto('file://' + (process.env.SRC || '/home/claude/fbwork/v12/index.html')); await sleep(400);
  const res = await p.evaluate(({ runs, seed0 }) => {
    const vb = window.__vb; const S = vb.S; let seed = seed0; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; const ri = n => Math.floor(rnd() * n);
    const TYPES = ['sameTeam', 'sameCourt', 'diffTeam', 'diffCourt']; const size = f => 2 * parseInt(f, 10);
    const CONFIGS = [['2v2'], ['3v3'], ['2v2', '2v2'], ['2v2', '3v3'], ['3v3', '3v3'], ['4v4'], ['2v2', '4v4'], ['3v3', '4v4'], ['4v4', '4v4'], ['2v2', '2v2', '2v2'], ['2v2', '3v3', '4v4'], ['4v4', '4v4', '4v4']];
    const broken = (teams, rules) => { const slot = {}; teams.forEach((t, i) => t.forEach(x => { slot[x.k] = i; })); return rules.filter(r => { const x = slot[r.ka], y = slot[r.kb]; if (x == null || y == null) return false; const sameT = x === y, sameC = (x >> 1) === (y >> 1); return r.t === 'sameTeam' ? !sameT : r.t === 'sameCourt' ? !sameC : r.t === 'diffTeam' ? sameT : sameC; }).length; };
    // exhaustive: every way to put the players that have a rule into the team slots (no pruning, no symmetry tricks)
    const bruteMin = (involved, rules, tCount) => { const nS = tCount.length; const load = new Array(nS).fill(0); const at = {}; let best = Infinity;
      const rec = k => { if (k === involved.length) { let v = 0; for (const r of rules) { const x = at[r.ka], y = at[r.kb]; const sameT = x === y, sameC = (x >> 1) === (y >> 1); if (r.t === 'sameTeam' ? !sameT : r.t === 'sameCourt' ? !sameC : r.t === 'diffTeam' ? sameT : sameC) v++; } if (v < best) best = v; return; }
        for (let s = 0; s < nS; s++) { if (load[s] >= tCount[s]) continue; load[s]++; at[involved[k]] = s; rec(k + 1); load[s]--; } };
      rec(0); return best; };
    const out = { n: 0, bad: [], zeroWhenPossible: 0, conflicts: 0, maxBroken: 0, inexact: 0, withHistory: 0, short: 0, ms: 0 };
    for (let run = 0; run < runs; run++) {
      const courts = CONFIGS[ri(CONFIGS.length)]; const total = courts.reduce((t, f) => t + size(f), 0);
      const nAtt = total + ri(4); const short = ri(4) === 0 ? ri(Math.min(3, total - 2)) : 0; // sometimes fewer paid players than places
      const people = Array.from({ length: nAtt }, (_, i) => ({ key: 'k' + i, uid: 'u' + i, name: 'P' + i, addedBy: 'self', paid: i < total - short, active: true }));
      const pool = people.filter(x => x.paid).slice(0, total);
      S.skills = {}; people.forEach(x => { if (ri(5)) S.skills[x.name.toLowerCase()] = 1 + ri(10); });
      const nInv = Math.min(pool.length, 2 + ri(courts.length * 2 > 4 ? 5 : 6)); const inv = []; while (inv.length < nInv) { const c = pool[ri(pool.length)]; if (!inv.includes(c)) inv.push(c); }
      const nR = 1 + ri(8); const rules = []; const srules = [];
      for (let i = 0; i < nR; i++) { const a = inv[ri(inv.length)], b = inv[ri(inv.length)]; if (a === b) continue; const t = TYPES[ri(4)]; if (rules.some(r => r.t === t && ((r.ka === a.key && r.kb === b.key) || (r.ka === b.key && r.kb === a.key)))) continue; rules.push({ t, ka: a.key, kb: b.key }); srules.push({ id: 'r' + i, t, a: 'u:' + a.uid, b: 'u:' + b.uid, an: a.name, bn: b.name }); }
      S.rules = srules; S.pairs = { together: '', apart: '' };
      // sometimes a shared past: two earlier sessions with random courts of four
      const hist = []; if (ri(3) === 0) { out.withHistory++; for (let h = 0; h < 2; h++) { const names = pool.map(x => x.name).sort(() => rnd() - 0.5); const t = []; for (let i = 0; i + 3 < names.length; i += 4) { t.push(names.slice(i, i + 2), names.slice(i + 2, i + 4)); } hist.push({ id: 'h' + h, roster: { t } }); } }
      S.vm.history = hist; S.vms = new Map();
      const c = { id: 'test', ev: {}, attendees: people, people: new Map(people.map(x => [x.key, x])), roster: null, current: true };
      const t0 = performance.now(); const teams = vb.generateTeams(c, courts); out.ms += performance.now() - t0;
      // shape: everyone of the pool exactly once, team sizes as even as the capacities allow
      const caps = []; courts.forEach(f => { const n = parseInt(f, 10); caps.push(n, n); }); const tCount = caps.map(() => 0);
      pool.forEach(() => { let best = 0, r = Infinity; caps.forEach((cap, i) => { const q = tCount[i] / cap; if (q < r - 1e-9) { r = q; best = i; } }); tCount[best]++; });
      const flat = teams.flat().map(x => x.k).sort(); const want = pool.map(x => x.key).sort();
      const shapeOk = teams.length === caps.length && JSON.stringify(flat) === JSON.stringify(want) && teams.every((t, i) => t.length === tCount[i]);
      const got = broken(teams, rules); const involved = [...new Set(rules.flatMap(r => [r.ka, r.kb]))]; const min = involved.length <= 8 ? bruteMin(involved, rules, tCount) : null;
      out.n++; if (short) out.short++; if (min === 0) out.zeroWhenPossible++; if (min > 0) out.conflicts++; if (got > out.maxBroken) out.maxBroken = got; if (!S.genInfo.exact) out.inexact++;
      if (!shapeOk || (min != null && got !== min) || S.genInfo.broken !== got || S.genInfo.rules !== rules.length) out.bad.push({ run, courts, pool: pool.length, tCount, rules, got, min, info: S.genInfo, shapeOk, teams: teams.map(t => t.map(x => x.k)) });
    }
    return out;
  }, { runs: +(process.env.RUNS || 1500), seed0: +(process.env.SEED || 20261122) });
  console.log(JSON.stringify(Object.assign({}, res, { bad: res.bad.length })));
  check(res.n + ' random cases: teams complete, sizes right, and the number of broken rules is the true minimum every time', res.bad.length === 0, res.bad.slice(0, 2));
  check('the cases cover both situations: all rules can be kept (' + res.zeroWhenPossible + ') and some cannot (' + res.conflicts + ')', res.zeroWhenPossible > 100 && res.conflicts > 100);
  check('cases with a shared past (' + res.withHistory + ') and with fewer paid players than places (' + res.short + ') are in the mix', res.withHistory > 100 && res.short > 50);
  check('the search was exact in every case', res.inexact === 0, res.inexact);
  check('fast enough: ' + (res.ms / res.n).toFixed(1) + ' ms per roster on average', res.ms / res.n < 150, res.ms / res.n);
  check('no page errors', errs.length === 0, errs);
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all generator checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
