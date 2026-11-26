const { units, skipped, undecided, ttKeys } = require('./collect.js');
let TR = {}; try { TR = require('./tr.js'); } catch (e) {}
const fs = require('fs');
const keys = new Map(); units.forEach(u => { if (!keys.has(u.key)) keys.set(u.key, []); keys.get(u.key).push(u); }); ttKeys.forEach(u => { if (!keys.has(u.key)) keys.set(u.key, []); keys.get(u.key).push({ line: u.line, kind: 'text' }); });
const missing = [...keys.keys()].filter(k => !(k in TR));
console.log('units to wrap', units.length, '| unique keys', keys.size, '| translated', keys.size - missing.length, '| missing', missing.length, '| skipped units', skipped.length, '| undecided plain', undecided.length, '| lazy', units.filter(u => u.lazy).length, '| brace', units.filter(u => u.brace).length);
const unused = Object.keys(TR).filter(k => !keys.has(k)); if (unused.length) console.log('unused dictionary keys', unused.length);
const arg = process.argv[2];
if (arg === 'skipped') skipped.forEach(u => console.log(u.line + ' | ' + u.sig.slice(0, 40) + ' @' + u.fn + ' | ' + u.key.slice(0, 120)));
if (arg === 'undecided') undecided.forEach(u => console.log(u.line + ' | ' + u.sig.slice(0, 40) + ' @' + u.fn + ' | ' + u.value.slice(0, 140)));
if (arg === 'missing') { const rows = missing.map(k => { const us = keys.get(k); return us.map(u => u.line).slice(0, 3).join(',') + ' | ' + (us[0].kind === 'text' ? '' : us[0].kind + ' ') + (us[0].lazy ? 'LAZY ' : '') + '| ' + k.replace(/\n/g, '\\n'); }); fs.writeFileSync('missing.txt', rows.join('\n') + '\n'); console.log('written missing.txt', rows.length); }
if (arg === 'unused') unused.forEach(k => console.log(k));
if (arg === 'brace') units.filter(u => u.brace).forEach(u => console.log(u.line, u.key));
