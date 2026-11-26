// Second net for untranslated text: every string of the page script that is not a key of tt()/tn() and still reads
// like language (two words, or one capitalised word) once HTML tags are taken out. The list is meant to be read by a
// person: what is left must be code (selectors, log types, stored English details, keys of tables).
// Usage: node audit.js <index.html>
const acorn = require('/opt/npm-tools/node_modules/acorn'); const fs = require('fs');
const SRC = process.argv[2] || process.env.SRC || '/home/claude/fbwork/v12/index.html';
const html = fs.readFileSync(SRC, 'utf8'); const mm = html.match(/<script id="vb-app">\n?/); const OFF = mm.index + mm[0].length; const END = html.indexOf('\n</script>', OFF);
const code = html.slice(OFF, END); const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'script' });
const lineOf = pos => html.slice(0, OFF + pos).split('\n').length;
const out = [];
(function walk(n, ctx) {
  if (!n || typeof n.type !== 'string') return;
  if (n.type === 'VariableDeclarator' && n.id && n.id.name === 'TR') return;            // the dictionary itself
  let c = ctx;
  if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && (n.callee.name === 'tt' || n.callee.name === 'tn')) {
    // the key (first argument, possibly a ?: of keys) is translated; the other arguments are walked normally
    const keyNodes = new Set(); (function k(x) { if (!x) return; if (x.type === 'ConditionalExpression') { k(x.consequent); k(x.alternate); } else keyNodes.add(x); })(n.arguments[0]);
    n.arguments.forEach((a, i) => { if (i === 0) { (function k(x) { if (!x) return; if (x.type === 'ConditionalExpression') { walk(x.test, c); k(x.consequent); k(x.alternate); } else if (!(x.type === 'Literal' && typeof x.value === 'string')) walk(x, c); })(a); } else walk(a, c); });
    return;
  }
  if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'inEnglish') c = 'inEnglish';
  if (n.type === 'Literal' && typeof n.value === 'string') note(n, n.value, c);
  if (n.type === 'TemplateElement') note(n, n.value.cooked || '', c);
  for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(x => walk(x, c)); else if (v && typeof v.type === 'string') walk(v, c); }
})(ast, '');
function note(n, v, ctx) {
  const t = v.replace(/<[^>]*>/g, ' ').replace(/<[^>]*$/, ' ').replace(/^[^<]*>/, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ');
  if (!(/\p{L}{2,}[ ,.:;!?]+\p{L}{2,}/u.test(t) || /^\s*\p{Lu}\p{Ll}{2,}\s*[.:!?]?\s*$/u.test(t))) return;
  const ln = lineOf(n.start); const line = html.split('\n')[ln - 1]; const col = n.start - (code.lastIndexOf('\n', n.start) + 1);
  out.push({ ln, ctx, v, around: line.slice(Math.max(0, col - 70), col + Math.min(v.length, 90) + 40) });
}
const ignore = fs.existsSync(__dirname + '/audit-ok.txt') ? new Set(fs.readFileSync(__dirname + '/audit-ok.txt', 'utf8').split('\n').filter(l => l && l[0] !== '#')) : new Set();
let shown = 0;
for (const o of out) { if (ignore.has(o.v)) continue; shown++; console.log(o.ln + (o.ctx ? ' [' + o.ctx + ']' : '') + ' | ' + JSON.stringify(o.v.slice(0, 110)) + '\n      … ' + o.around.replace(/\s+/g, ' ')); }
console.log('\n' + shown + ' strings to look at (' + out.length + ' found, ' + (out.length - shown) + ' on the list of known code strings)');
