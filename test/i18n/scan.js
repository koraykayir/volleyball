// i18n tooling for the single-file page: finds every piece of visible text in the page script.
// Usage: node scan.js <index.html> [--json out.json]
// A "unit" is a run of visible text inside one string concatenation: the text between structural HTML tags (or a
// title / aria-label / placeholder / alt attribute value), with the dynamic operands in between as {0}, {1}, ...
const acorn = require('/opt/npm-tools/node_modules/acorn');
const fs = require('fs');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const html = fs.readFileSync(SRC, 'utf8');
const mm = html.match(/<script id="vb-app">\n?/); const OFF = mm.index + mm[0].length; const END = html.indexOf('\n</script>', OFF);
const code = html.slice(OFF, END);
const lineOf = pos => html.slice(0, OFF + pos).split('\n').length;
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script', preserveParens: true });

// ---- parents
(function link(node, parent, key) {
  if (!node || typeof node.type !== 'string') return; node.parent = parent; node.pkey = key;
  for (const k of Object.keys(node)) { if (k === 'parent') continue; const v = node[k]; if (Array.isArray(v)) v.forEach(c => link(c, node, k)); else if (v && typeof v.type === 'string') link(v, node, k); }
})(ast, null, null);
const src = n => code.slice(n.start, n.end);
const isStr = n => n && n.type === 'Literal' && typeof n.value === 'string';
const isPlus = n => n && n.type === 'BinaryExpression' && n.operator === '+';
const unparen = n => { while (n && n.type === 'ParenthesizedExpression') n = n.expression; return n; };

// ---- flatten a + chain into operands; operands left of the first string are kept as one unit when there are several
function flatten(root) {
  const ops = []; (function f(n) { if (isPlus(n)) { f(n.left); ops.push(n.right); } else ops.push(n); })(root);
  // left-assoc: a + b + 'x' -> (a + b) is evaluated first and may be numeric; group everything before the first string
  let first = ops.findIndex(o => isStr(o) || o.type === 'TemplateLiteral');
  if (first > 1) { const grp = { type: 'Group', start: ops[0].start, end: ops[first - 1].end, nodes: ops.slice(0, first) }; ops.splice(0, first, grp); }
  return ops;
}
// ---- cooked index -> raw offset map for a quoted literal
function litMap(n) {
  const raw = code.slice(n.start, n.end); const q = raw[0]; const map = []; let cooked = ''; let i = 1;
  while (i < raw.length - 1) {
    const at = n.start + i; let ch = raw[i];
    if (ch === '\\') {
      const c = raw[i + 1];
      if (c === 'u') { if (raw[i + 2] === '{') { const e = raw.indexOf('}', i); ch = String.fromCodePoint(parseInt(raw.slice(i + 3, e), 16)); i = e + 1; } else { ch = String.fromCharCode(parseInt(raw.slice(i + 2, i + 6), 16)); i += 6; } }
      else if (c === 'x') { ch = String.fromCharCode(parseInt(raw.slice(i + 2, i + 4), 16)); i += 4; }
      else if (c === '\n') { ch = ''; i += 2; }
      else { ch = ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' })[c]; if (ch === undefined) ch = c; i += 2; }
    } else i++;
    for (const u of ch) { map.push(at); cooked += u; }   // one entry per UTF-16 unit
  }
  map.push(n.end - 1); // position of the closing quote
  if (cooked !== n.value) throw new Error('litMap mismatch at line ' + lineOf(n.start) + ': ' + raw.slice(0, 60));
  return { q, map, cooked };
}
const INLINE = /^<\/?(b|i|em|strong|u|br|wbr|code|kbd|s|sup|sub)\s*\/?>/i;
const TEXT_ATTR = new Set(['title', 'aria-label', 'placeholder', 'alt', 'data-tip', 'aria-description']);
const hasLetters = s => /\p{L}/u.test(s.replace(/<[^>]*>/g, '').replace(/&[a-z]+;|&#\d+;/gi, '').replace(/\{\d+\}/g, ''));

// ---- scan one chain: returns runs and the html state seen by each expression operand
function scanChain(ops, init) {
  let state = init || 'TEXT'; let tagBuf = ''; let rawEnd = ''; let attr = null; let run = null; const runs = []; const ctx = new Map();
  const endRun = () => { if (run) { runs.push(run); run = null; } };
  const add = (part, kind) => { if (!run) run = { kind, parts: [] }; run.parts.push(part); };
  ops.forEach((op, oi) => {
    if (!isStr(op)) {
      if (state === 'TEXT') { add({ t: 'expr', op }, 'text'); ctx.set(op, 'TEXT'); }
      else if ((state === 'DQ' || state === 'SQ') && attr && TEXT_ATTR.has(attr)) { add({ t: 'expr', op }, 'attr:' + attr); ctx.set(op, 'ATTR'); }
      else ctx.set(op, 'CODE');
      return;
    }
    const lm = litMap(op); const s = lm.cooked; let i = 0; let seg = null;   // seg: current text piece inside this literal
    const flush = to => { if (seg) { seg.to = to; seg.text = s.slice(seg.from, to); if (seg.text) add(seg, seg.kind); seg = null; } };
    while (i < s.length) {
      const ch = s[i];
      if (state === 'TEXT') {
        if (ch === '<') {
          const m = s.slice(i).match(INLINE);
          if (m) { if (!seg) seg = { t: 'text', op, lm, from: i, kind: 'text' }; i += m[0].length; continue; }
          if (/^<(?:[a-zA-Z\/!])/.test(s.slice(i, i + 2)) || i === s.length - 1) { flush(i); endRun(); state = 'TAG'; tagBuf = '<'; i++; continue; }
        }
        if (!seg) seg = { t: 'text', op, lm, from: i, kind: 'text' };
        i++;
      } else if (state === 'TAG') {
        tagBuf += ch;
        if (ch === '"' || ch === "'") { const m = tagBuf.match(/([\w:-]+)\s*=\s*["']$/); attr = m ? m[1].toLowerCase() : null; state = ch === '"' ? 'DQ' : 'SQ'; }
        else if (ch === '>') { const m = tagBuf.match(/^<\s*(style|script)\b/i); if (m) { state = 'RAW'; rawEnd = '</' + m[1].toLowerCase(); } else state = 'TEXT'; tagBuf = ''; }
        i++;
      } else if (state === 'DQ' || state === 'SQ') {
        if (ch === (state === 'DQ' ? '"' : "'")) { flush(i); endRun(); state = 'TAG'; tagBuf += ch; attr = null; i++; continue; }
        if (attr && TEXT_ATTR.has(attr)) { if (!seg) seg = { t: 'text', op, lm, from: i, kind: 'attr:' + attr }; }
        i++;
      } else if (state === 'RAW') {
        if (s.slice(i, i + rawEnd.length).toLowerCase() === rawEnd) { state = 'TAG'; tagBuf = '<'; i++; continue; }
        i++;
      }
    }
    flush(s.length);
  });
  endRun();
  return { runs, ctx, endState: state };
}
// a run -> unit {key, args, edit range}; null when there is nothing to translate
function unitOf(run) {
  const parts = run.parts.slice();
  if (!parts.some(p => p.t === 'text' && hasLetters(p.text))) return null;
  // trim whitespace at the outer ends (it stays outside the T() call)
  let first = parts[0], last = parts[parts.length - 1]; let key = ''; const args = [];
  let lead = 0, trail = 0;
  if (first.t === 'text') { lead = first.text.length - first.text.replace(/^\s+/, '').length; }
  if (last.t === 'text') { trail = last.text.length - last.text.replace(/\s+$/, '').length; }
  parts.forEach((p, k) => {
    if (p.t === 'expr') { key += '{' + args.length + '}'; args.push(p.op); return; }
    let t = p.text; if (p === last && trail) t = t.slice(0, t.length - trail); if (p === first && lead) t = t.slice(lead); key += t;
  });
  if (!key.trim()) return null;
  const startPos = first.t === 'text' ? { lit: first.op, lm: first.lm, ci: first.from + lead } : { at: first.op.start };
  const endPos = last.t === 'text' ? { lit: last.op, lm: last.lm, ci: last.to - trail } : { at: last.op.end };
  return { key, args, kind: run.kind, startPos, endPos, parts };
}
module.exports = { code, ast, OFF, END, html, lineOf, src, isStr, isPlus, unparen, flatten, litMap, scanChain, unitOf, hasLetters };
