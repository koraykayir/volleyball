// Stable numbering of the keys (keys.json): new keys are appended, numbers never change.
const { units, ttKeys } = require('./collect.js'); const fs = require('fs');
let keys = []; try { keys = JSON.parse(fs.readFileSync('keys.json', 'utf8')); } catch (e) {}
const first = new Map(); units.forEach(u => { if (!first.has(u.key)) first.set(u.key, u); }); ttKeys.forEach(u => { if (!first.has(u.key)) first.set(u.key, { line: u.line, kind: 'text' }); });
const have = new Set(keys); const add = [...first.keys()].filter(k => !have.has(k)).sort((a, b) => first.get(a).line - first.get(b).line);
keys = keys.concat(add); fs.writeFileSync('keys.json', JSON.stringify(keys, null, 0));
const rows = keys.map((k, i) => { const u = first.get(k); return i + '\t' + (u ? u.line : 'gone') + (u && u.lazy ? ' Z' : '') + (u && u.kind !== 'text' ? ' @' : '') + '\t' + k.replace(/\n/g, '\\n'); });
fs.writeFileSync('keys.txt', rows.join('\n') + '\n'); console.log('keys', keys.length, 'new', add.length);
