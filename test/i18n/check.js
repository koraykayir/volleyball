// Static checks on a translated page: node check.js <page.html>
process.env.SRC = process.argv[2] || '/home/claude/fbwork/v12/index.html';
const { units, ttKeys, undecided, S } = require('./collect.js'); const { ast, code, lineOf, unparen } = S;
let bad = 0; const say = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) bad++; };
// the dictionary inside the page
const m = code.match(/\/\*TR:begin\*\/const TR = (\{[\s\S]*?\});\/\*TR:end\*\//); const TR = m ? (0, eval)('(' + m[1] + ')') : {};
say(units.length === 0, 'no visible text outside tt(): ' + units.length + (units.length ? ' e.g. line ' + units[0].line + ' ' + units[0].key.slice(0, 60) : ''));
const keys = [...new Set(ttKeys.map(k => k.key))]; const missing = keys.filter(k => !(k in TR));
say(missing.length === 0, 'every key has a Turkish text: ' + keys.length + ' keys, missing ' + missing.length + (missing.length ? ' e.g. ' + missing.slice(0, 3).join(' | ') : ''));
const unused = Object.keys(TR).filter(k => !keys.includes(k)); say(unused.length === 0, 'no dictionary entry without a use: ' + unused.length + (unused.length ? ' e.g. ' + unused.slice(0, 3).join(' | ') : ''));
// placeholders and inline tags
const ph = s => (s.match(/\{\d\}/g) || []); const tags = s => (s.match(/<\/?[a-z]+\s*\/?>/gi) || []).sort().join('');
const prob = keys.filter(k => k in TR && (ph(TR[k]).some(p => !ph(k).includes(p)) || tags(TR[k]) !== tags(k) || /[{}]/.test(TR[k].replace(/\{\d\}/g, ''))));
say(prob.length === 0, 'placeholders and inline tags match in every entry: problems ' + prob.length + (prob.length ? ' e.g. ' + prob[0] : ''));
const same = keys.filter(k => TR[k] === k && /\p{L}{3}/u.test(k.replace(/\{\d\}/g, ''))); say(true, 'entries that read the same in both languages: ' + same.length + ' (' + same.slice(0, 12).join(' | ') + ')');
// no tt() while the page loads (tables use tn and are translated where they are used)
let wrap = null; { const st = ast.body.find(x => x.type === 'ExpressionStatement' && unparen(x.expression).type === 'CallExpression'); if (st) { const c = unparen(unparen(st.expression).callee); if (/Function/.test(c.type)) wrap = c; } }
const early = []; (function w(n, fn) { if (!n || typeof n.type !== 'string') return; if (/Function/.test(n.type) && n !== wrap) fn = n; if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'tt' && !fn) early.push(lineOf(n.start)); for (const k of Object.keys(n)) { if (k === 'parent') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(c => w(c, fn)); else if (v && typeof v.type === 'string') w(v, fn); } })(ast, null);
say(early.length === 0, 'tt() never runs while the page loads: ' + early.length + (early.length ? ' at lines ' + early.slice(0, 8).join(', ') : ''));
say(undecided.length <= 3, 'plain strings without a decision: ' + undecided.length + ' (' + undecided.slice(0, 6).map(u => u.value.slice(0, 30)).join(' | ') + ')');
process.exit(bad ? 1 : 0);
