// tr_parts/*.txt ("id: text") + keys.json -> tr.js ; validates placeholders and inline tags
const fs = require('fs'); const keys = JSON.parse(fs.readFileSync('keys.json', 'utf8'));
const TR = {}; const problems = [];
for (const f of fs.readdirSync('tr_parts').sort()) {
  for (const line of fs.readFileSync('tr_parts/' + f, 'utf8').split('\n')) {
    if (!line.trim()) continue; const m = line.match(/^(\d+): ?(.*)$/); if (!m) { problems.push('bad line in ' + f + ': ' + line.slice(0, 50)); continue; }
    const id = +m[1]; const key = keys[id]; if (key === undefined) { problems.push('no key ' + id); continue; } if (key in TR) problems.push('duplicate id ' + id);
    const tr = m[2].replace(/\\n/g, '\n'); TR[key] = tr;
    const ph = s => (s.match(/\{\d+\}/g) || []); const tags = s => (s.match(/<\/?[a-z]+\s*\/?>/gi) || []).sort().join('');
    for (const p of ph(tr)) if (!ph(key).includes(p)) problems.push(id + ': placeholder ' + p + ' not in key: ' + key.slice(0, 50));
    if (tags(tr) !== tags(key)) problems.push(id + ': inline tags differ: ' + key.slice(0, 60) + ' => ' + tr.slice(0, 60));
    if (/[{}]/.test(tr.replace(/\{\d+\}/g, ''))) problems.push(id + ': stray brace');
    const ent = s => (s.match(/&[a-z]+;/g) || []).sort().join(''); if (ent(tr) !== ent(key)) problems.push(id + ': entities differ: ' + key.slice(0, 50));
    const lead = s => /^\s/.test(s) || /\s$/.test(s); if (lead(tr)) problems.push(id + ': leading/trailing space');
  }
}
fs.writeFileSync('tr.js', 'module.exports = ' + JSON.stringify(TR, null, 1) + ';\n');
console.log('translations', Object.keys(TR).length, 'of', keys.length, '| problems', problems.length); problems.slice(0, 40).forEach(p => console.log('  ' + p));
