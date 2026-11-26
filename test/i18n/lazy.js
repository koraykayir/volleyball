// Messages that stay on screen are stored as lazyText(() => …) so that they are put into words when the page is drawn
// (and follow the language toggle). This rewrites the places that store one:
//   ui.authErr = tt('…')            ->  ui.authErr = lazyText(() => tt('…'))
//   fail(tt('…', x))                ->  fail(lazyText(() => tt('…', x)))
// A place is rewritten when the stored value is made by tt() or by one of the functions that return translated text.
// Usage: node lazy.js <index.html> [--check]     (--check only reports what would still have to be rewritten)
const acorn = require('/opt/npm-tools/node_modules/acorn'); const fs = require('fs');
const FILE = process.argv[2]; const CHECK = process.argv.includes('--check');
const html = fs.readFileSync(FILE, 'utf8'); const mm = html.match(/<script id="vb-app">\n?/); const OFF = mm.index + mm[0].length; const END = html.indexOf('\n</script>', OFF);
const code = html.slice(OFF, END); const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
const FIELDS = new Set(['authErr', 'authInfo', 'joinErr', 'acErr', 'acInfo', 'ruErr', 'err', 'error', 'authError']); // properties that hold a message
const TEXTY = new Set(['tt', 'authText', 'fbExplain', 'nameProblem', 'ruleLine']);                                      // functions that return translated text
const SINKS = new Set(['fail']);                                                                                       // local helpers that store their argument as a message
const src = n => code.slice(n.start, n.end); const lineOf = pos => html.slice(0, OFF + pos).split('\n').length;
const hasText = n => { let f = false; (function w(x) { if (!x || typeof x.type !== 'string' || f) return; if (x.type === 'CallExpression' && x.callee.type === 'Identifier' && TEXTY.has(x.callee.name)) { f = true; return; } if (/Function/.test(x.type)) return; for (const k of Object.keys(x)) { const v = x[k]; if (Array.isArray(v)) v.forEach(w); else if (v && typeof v.type === 'string') w(v); } })(n); return f; };
const isLazy = n => n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'lazyText';
const edits = [];
(function walk(n) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'VariableDeclarator' && n.id && n.id.name === 'TR') return;
  if (n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'MemberExpression' && !n.left.computed && FIELDS.has(n.left.property.name) && !isLazy(n.right) && hasText(n.right)) edits.push(n.right);
  if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && SINKS.has(n.callee.name) && n.arguments.length === 1 && !isLazy(n.arguments[0]) && hasText(n.arguments[0])) edits.push(n.arguments[0]);
  for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
})(ast);
if (CHECK) { edits.forEach(e => console.log('  line ' + lineOf(e.start) + ': ' + src(e).slice(0, 90))); console.log((edits.length ? 'FAIL' : 'ok  ') + ' messages kept on screen are stored as lazyText: ' + edits.length + ' still plain'); process.exit(edits.length ? 1 : 0); }
let out = code; edits.sort((a, b) => b.start - a.start).forEach(e => { const s = src(e); out = out.slice(0, e.start) + 'lazyText(() => ' + (e.type === 'ObjectExpression' ? '(' + s + ')' : s) + ')' + out.slice(e.end); });
fs.writeFileSync(FILE, html.slice(0, OFF) + out + html.slice(END)); console.log('lazy.js: ' + edits.length + ' stored messages rewritten');
