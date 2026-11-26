// Puts the dictionary into the page between /*TR:begin*/ and /*TR:end*/: only keys that the page uses, in source order.
// node embed.js <page.html>
const fs = require('fs'); const file = process.argv[2];
process.env.SRC = file; const { units, ttKeys } = require('./collect.js'); const TR = require('./tr.js');
if (units.length) { console.error('the page still has ' + units.length + ' unwrapped texts; run wrap.js first'); process.exit(1); }
const used = []; const seen = new Set(); ttKeys.forEach(u => { if (!seen.has(u.key)) { seen.add(u.key); used.push(u.key); } });
const missing = used.filter(k => !(k in TR)); if (missing.length) { console.error('no translation for', missing.length, 'keys:'); missing.slice(0, 30).forEach(k => console.error('  ' + k)); process.exit(1); }
const jsq = s => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n') + "'";
const body = used.map(k => jsq(k) + ': ' + jsq(TR[k])).join(',\n');
let html = fs.readFileSync(file, 'utf8'); const a = html.indexOf('/*TR:begin*/'), b = html.indexOf('/*TR:end*/'); if (a < 0 || b < 0) throw new Error('no TR markers');
html = html.slice(0, a) + '/*TR:begin*/const TR = {\n' + body + '\n};' + html.slice(b);
if (/<\/script/i.test(body)) throw new Error('dictionary must not contain </script');
fs.writeFileSync(file, html); console.log('dictionary embedded:', used.length, 'keys,', Buffer.byteLength(body), 'bytes; not used from tr.js:', Object.keys(TR).filter(k => !seen.has(k)).length);
