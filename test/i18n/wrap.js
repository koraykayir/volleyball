// Rewrites the page script: every unit of visible text becomes tt('key', args…) (tn('key') in module-level tables).
// node wrap.js <out.html>   (reads SRC like scan.js). English output of the page stays the same.
const fs = require('fs');
const { units, undecided, S } = require('./collect.js');
const { code, html, OFF, END, lineOf, isStr, isPlus } = S;
const TR = require('./tr.js');
const missing = [...new Set(units.map(u => u.key))].filter(k => !(k in TR));
if (missing.length) { console.error('missing translations:', missing.length); missing.slice(0, 20).forEach(k => console.error('  ' + k)); process.exit(1); }
if (units.some(u => u.brace)) { console.error('text with braces:', units.filter(u => u.brace).map(u => u.line + ' ' + u.key)); process.exit(1); }
const jsq = s => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t') + "'";
const SAFE_BIN = new Set(['+', '===', '!==', '==', '!=', '<', '>', '<=', '>=', 'in', 'instanceof']);
const unsafeParent = n => { const p = n.parent; if (!p) return false; if (p.type === 'MemberExpression') return p.object === n; if (p.type === 'UnaryExpression' || p.type === 'AwaitExpression' || p.type === 'TaggedTemplateExpression' || p.type === 'UpdateExpression') return true; if (p.type === 'BinaryExpression') return !SAFE_BIN.has(p.operator); if (p.type === 'CallExpression' || p.type === 'NewExpression') return p.callee === n; return false; };
const edits = [];
const call = u => (u.lazy ? 'tn(' : 'tt(') + jsq(u.key) + u.args.map(a => ', ' + render(a.start, a.end)).join('') + ')';
// units grouped by root
const byRoot = new Map(); units.forEach(u => { if (!byRoot.has(u.root)) byRoot.set(u.root, []); byRoot.get(u.root).push(u); });
for (const [root, us] of byRoot) {
  if (isStr(root)) {   // a literal on its own: one edit for the whole literal
    const lm = us[0].startPos.lm; const q = lm.q; const len = lm.cooked.length; const raw = (i, j) => code.slice(lm.map[i], lm.map[j]);
    us.sort((a, b) => a.startPos.ci - b.startPos.ci);
    edits.push({ start: root.start, end: root.end, build: () => {
      const out = []; let cur = 0;
      for (const u of us) { const a = u.startPos.ci, b = u.endPos.ci; if (a > cur) out.push(q + raw(cur, a) + q); out.push(call(u)); cur = b; }
      if (cur < len) out.push(q + raw(cur, len) + q);
      const s = out.join(' + '); return out.length > 1 && unsafeParent(root) ? '(' + s + ')' : s;
    } });
    continue;
  }
  for (const u of us) {
    let start, end, pre = '', post = '';
    if (u.startPos.lit) { const { lit, lm, ci } = u.startPos; if (ci === 0) start = lit.start; else { start = lm.map[ci]; pre = lm.q + ' + '; } } else start = u.startPos.at;
    if (u.endPos.lit) { const { lit, lm, ci } = u.endPos; if (ci === lm.cooked.length) end = lit.end; else { end = lm.map[ci]; post = ' + ' + lm.q; } } else end = u.endPos.at;
    edits.push({ start, end, build: () => pre + call(u) + post });
  }
}
edits.sort((a, b) => a.start - b.start || b.end - a.end);
const building = new Set();
function render(a, b) {
  let out = '', pos = a;
  for (const e of edits) {
    if (e.start < pos || e.start < a || building.has(e)) continue; if (e.start >= b) break;
    if (e.end > b) throw new Error('edit crosses a range at line ' + lineOf(e.start));
    building.add(e); out += code.slice(pos, e.start) + e.build(); building.delete(e); pos = e.end;
  }
  return out + code.slice(pos, b);
}
const outCode = render(0, code.length);
require('/opt/npm-tools/node_modules/acorn').parse(outCode, { ecmaVersion: 'latest' });   // must still be valid
const outFile = process.argv[2];
if (outFile) fs.writeFileSync(outFile, html.slice(0, OFF) + outCode + html.slice(END));
console.log('wrapped units', units.length, '| edits', edits.length, '| tt calls', (outCode.match(/\btt\(/g) || []).length, '| tn', (outCode.match(/\btn\(/g) || []).length, '| script', code.length, '->', outCode.length, '| undecided', undecided.length);
