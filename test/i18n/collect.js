// Walks the page script and classifies every string: unit of visible text (to be wrapped in tt()), code, or undecided.
const S = require('./scan.js');
const { code, ast, lineOf, src, isStr, isPlus, unparen, flatten, scanChain, unitOf, hasLetters } = S;
const D = require('./decisions.js');
const fnName = n => { for (let p = n.parent; p; p = p.parent) { if (p.type === 'FunctionDeclaration') return p.id.name; if ((p.type === 'FunctionExpression' || p.type === 'ArrowFunctionExpression') && p.parent) { const q = p.parent; if (q.type === 'VariableDeclarator') return q.id.name || '?'; if (q.type === 'Property') return (q.key.name || q.key.value) + ':'; if (q.type === 'AssignmentExpression') return src(q.left).slice(0, 30); } } return 'top'; };
const calleeText = c => src(c).replace(/\s+/g, '').slice(0, 40);
function sink(n) {
  let c = n, p = n.parent;
  while (p && (p.type === 'ParenthesizedExpression' || (p.type === 'ConditionalExpression' && c !== p.test) || p.type === 'LogicalExpression' || isPlus(p))) { c = p; p = p.parent; }
  if (!p) return 'top';
  switch (p.type) {
    case 'CallExpression': case 'NewExpression': { if (p.callee === c) return 'callee'; const i = p.arguments.indexOf(c); return 'arg' + i + ':' + calleeText(p.callee); }
    case 'VariableDeclarator': return 'var:' + (p.id.name || src(p.id).slice(0, 20));
    case 'AssignmentExpression': return 'set:' + src(p.left).replace(/\s+/g, '').slice(0, 40);
    case 'ReturnStatement': return 'ret:' + fnName(p);
    case 'ArrowFunctionExpression': return 'ret:' + fnName(c);
    case 'Property': return p.key === c ? 'key' : 'prop:' + (p.key.name || p.key.value) + '<' + sink(p.parent);
    case 'ArrayExpression': return 'arr<' + sink(p);
    case 'BinaryExpression': return 'cmp:' + p.operator;
    case 'SwitchCase': return 'case';
    case 'MemberExpression': return p.property === c ? 'key' : 'obj.' + src(p.property).slice(0, 20);
    case 'ExpressionStatement': return 'stmt';
    case 'IfStatement': case 'WhileStatement': case 'ConditionalExpression': return 'test';
    case 'UnaryExpression': return 'unary:' + p.operator;
    case 'SpreadElement': return 'spread<' + sink(p);
    case 'ThrowStatement': return 'throw';
    default: return p.type;
  }
}
const hasTag = s => /<\/?[a-zA-Z][^>]*>?/.test(s);
const isTcall = n => n && n.type === 'CallExpression' && n.callee.type === 'Identifier' && (n.callee.name === 'tt' || n.callee.name === 'tn');
// the page script is one function (IIFE); "top level" means directly inside it
let WRAP = null; { const st = ast.body.find(x => x.type === 'ExpressionStatement' && unparen(x.expression).type === 'CallExpression'); if (st) { const c = unparen(unparen(st.expression).callee); if (/Function/.test(c.type)) WRAP = c; } }
const topLevel = n => { for (let p = n.parent; p; p = p.parent) if (/Function/.test(p.type)) return p === WRAP; return true; };

const seen = new Set();
const units = [];      // to wrap: {key, args, kind, startPos, endPos, root, sig, fn, line, lazy}
const skipped = [];    // units left alone by a decision (code sink or skip key)
const undecided = [];
const ttKeys = [];     // keys of tt()/tn() calls that are already in the source  // plain literals that look like text in a sink without a decision
const codeSink = sig => D.codeSinks.some(r => r.test(sig));
const lazyOf = sig => { const m = sig.match(/<var:(\w+)$/); return !!(m && D.lazyTables.includes(m[1])); };

function chain(root, init, via, forced) {
  const ops = flatten(root); ops.forEach(o => { if (isStr(o)) seen.add(o); });
  const anyHtml = ops.some(o => isStr(o) && hasTag(o.value));
  const sig = via || sink(root); const fn = fnName(root); const full = sig + ' @' + fn;
  const isCode = !forced && codeSink(full);
  const { runs, ctx } = scanChain(ops, init);
  for (const r of runs) {
    const u = unitOf(r); if (!u) continue;
    const rec = Object.assign(u, { root, sig, fn, line: lineOf(root.start), html: anyHtml, lazy: lazyOf(sig) && topLevel(root) });
    if (/[{}]/.test(u.parts.filter(p => p.t === 'text').map(p => p.text).join(''))) rec.brace = true;
    if (isCode || D.skipKey(u.key, full)) skipped.push(rec); else units.push(rec);
  }
  ops.forEach(o => { if (!isStr(o)) nested(o, isCode ? 'CODE' : (ctx.get(o) || 'CODE'), sig); });
}
function nested(n, state, sig) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'Group') { n.nodes.forEach(x => nested(x, state, sig)); return; }
  const u = unparen(n);
  if (isStr(u) || isPlus(u)) { if (state === 'CODE') markCode(u); else chain(u, 'TEXT', 'in:' + state + '<' + sig); return; }
  if (u.type === 'ConditionalExpression') { generic(u.test); nested(u.consequent, state, sig); nested(u.alternate, state, sig); return; }
  if (u.type === 'LogicalExpression') { if (u.operator === '&&') generic(u.left); else nested(u.left, state, sig); nested(u.right, state, sig); return; }
  if (u.type === 'CallExpression' && u.callee.type === 'Identifier' && u.callee.name === 'esc' && state !== 'CODE') { u.arguments.forEach(a => nested(a, state, sig)); return; }
  generic(u);
}
function markCode(n) { (function f(x) { x = unparen(x); if (isPlus(x)) { f(x.left); f(x.right); } else if (isStr(x)) seen.add(x); else if (x.type === 'ConditionalExpression') { generic(x.test); f(x.consequent); f(x.alternate); } else generic(x); })(n); }
function generic(n) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'VariableDeclarator' && n.id && n.id.name === 'TR') return;   // the dictionary itself
  if (isTcall(n)) {   // already translated: the first argument holds the key (or several, behind ? :)
    const a0 = n.arguments[0]; (function k(x) { x = unparen(x); if (!x) return; if (isStr(x)) { seen.add(x); if (x.value) ttKeys.push({ key: x.value, line: lineOf(x.start) }); } else if (x.type === 'ConditionalExpression') { generic(x.test); k(x.consequent); k(x.alternate); } else if (x.type === 'LogicalExpression') { k(x.left); k(x.right); } else generic(x); })(a0);
    n.arguments.slice(1).forEach(a => nested(a, 'TEXT', 'targ')); return;
  }
  if (isPlus(n)) { if (flatten(n).some(isStr)) { chain(n, 'TEXT'); return; } }
  if (isStr(n)) { if (!seen.has(n)) { seen.add(n); lone(n); } return; }
  for (const k of Object.keys(n)) { if (k === 'parent') continue; const v = n[k]; if (Array.isArray(v)) v.forEach(generic); else if (v && typeof v.type === 'string') generic(v); }
}
function lone(n) {
  const v = n.value; if (!v || !hasLetters(v)) return;
  const sig = sink(n); const fn = fnName(n); const full = sig + ' @' + fn;
  if (hasTag(v)) { chain(n, 'TEXT'); return; }
  if (codeSink(full)) return;
  if (D.uiPlain(v, full)) { chain(n, 'TEXT', null, true); return; }
  if (/\s/.test(v.trim()) || /^[A-Z][a-z]/.test(v) || /[….!?]$/.test(v)) undecided.push({ value: v, sig, fn, line: lineOf(n.start) });
}
generic(ast);
module.exports = { units, skipped, undecided, ttKeys, S };
