// The level questionnaire in tests. It shows after signing up and at the first login of a player without a level;
// SV(page) answers it when it is there and does nothing otherwise.
//   picks: one answer (0..3) per question, or one number for all ten. Default 2 everywhere = 20 points = level 5.
//   opts: wait (polls of 25 ms for the card to show, default 12), stay (do not tap Continue), stopBeforeSave
const sleep = ms => new Promise(r => setTimeout(r, ms));
// An answer only counts once its question has been on screen for 0.4 s (a guard against double taps, tested in
// run31.js with real waits). The helpers here do not wait: they tell the page that the question has been up long enough.
const ready = page => page.evaluate(() => { const v = window.__vb; if (v && v.S && v.S.sv) v.S.sv.at = 0; });
const pickFast = async (page, v, pause) => { await ready(page); await (await page.$$('.svopt'))[v].click(); await sleep(pause == null ? 50 : pause); };
async function SV(page, picks, opts) {
  const o = opts || {};
  for (let k = 0; k < (o.wait == null ? 12 : o.wait) && !(await page.$('.svcard')); k++) await sleep(25);
  if (!(await page.$('.svcard'))) return 0;
  const a = Array.isArray(picks) ? picks : Array(10).fill(picks == null ? 2 : picks);
  for (let i = 0; i < 10; i++) { const b = await page.$$('.svopt'); if (b.length !== 4) break; await ready(page); await b[a[i]].click(); await sleep(o.step || 25); }
  if (o.stopBeforeSave) return -1;
  if (!(await page.$('[data-act="survey-save"]'))) return -2;
  await page.click('[data-act="survey-save"]');
  for (let k = 0; k < 80 && !(await page.$('[data-act="survey-continue"]')) && !(await page.$('.svcard .note.bad')); k++) await sleep(25);
  const lvl = await page.$eval('.svres .n', e => +e.textContent).catch(() => 0);
  // refused by rules that do not know the questionnaire yet: the page offers to go on without a level
  if (!lvl && !o.stay && await page.$('.svcard [data-act="survey-skip"]')) { await page.click('.svcard [data-act="survey-skip"]'); await sleep(o.after == null ? 120 : o.after); return 0; }
  if (o.stay || !lvl) return lvl;
  await page.click('[data-act="survey-continue"]'); await sleep(o.after == null ? 120 : o.after);
  return lvl;
}
// points per level, for tests that want a certain level: answers that add up to the lowest total of that level
const PICKS_FOR = { 1: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 2: [3, 2, 0, 0, 0, 0, 0, 0, 0, 0], 3: [3, 3, 2, 2, 0, 0, 0, 0, 0, 0], 4: [3, 3, 2, 2, 2, 2, 0, 0, 0, 0], 5: [3, 3, 3, 2, 2, 2, 2, 0, 0, 0], 6: [3, 3, 3, 3, 3, 2, 2, 2, 0, 0], 7: [3, 3, 3, 3, 3, 3, 2, 2, 2, 0], 8: [3, 3, 3, 3, 3, 3, 3, 3, 2, 0], 9: [3, 3, 3, 3, 3, 3, 3, 3, 3, 1], 10: [3, 3, 3, 3, 3, 3, 3, 3, 3, 3] };
module.exports = { SV, PICKS_FOR, pickFast };
