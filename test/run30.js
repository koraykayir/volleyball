// The built files of build v31, as they would be published: the live page (real Firebase config, stand-in for the
// SDK), the demo page, the version files, the rules file and its port, and nothing private in the repository.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const fs = require('fs'); const path = require('path'); const { execSync } = require('child_process');
const REPO = '/home/claude/volleyball';
const FAKE = fs.readFileSync(path.join(__dirname, 'fakefirebase.js'), 'utf8'); const RULES = fs.readFileSync(path.join(__dirname, 'fakerules.js'), 'utf8');
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 800) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const live = fs.readFileSync(REPO + '/index.html', 'utf8'), demo = fs.readFileSync(REPO + '/demo/index.html', 'utf8'), src = fs.readFileSync('/home/claude/fbwork/v12/index.html', 'utf8');
  const ver = /const APP_VERSION = '(v\d+)'/.exec(src)[1];
  check('demo/index.html is the source as it is; index.html differs from it only in the config line', demo === src && live.split('\n').length === demo.split('\n').length && live.split('\n').filter((l, i) => l !== demo.split('\n')[i]).length === 1 && /<script id="vb-config" type="application\/json">\{"firebase":\{/.test(live) && /"projectId":"volleyball-5fd70"/.test(live) && demo.includes('<script id="vb-config" type="application/json">{}</script>'));
  check('build tag ' + ver + ' in the page, in version.txt and in demo/version.txt; label 2.2', ver === 'v31' && fs.readFileSync(REPO + '/version.txt', 'utf8').trim() === ver && fs.readFileSync(REPO + '/demo/version.txt', 'utf8').trim() === ver && /const APP_LABEL = '2\.2'/.test(src));
  const rules = fs.readFileSync(REPO + '/firestore.rules', 'utf8');
  check('firestore.rules: level-gated joining and organizer-only levels are in; braces balance', /function mayJoin\(id\)/.test(rules) && (rules.match(/mayJoin\(/g) || []).length === 3 && /affectedKeys\(\)\.hasOnly\(\['level', 'name', 'lvl'\]\)/.test(rules) && !/sessionOpen\(/.test(rules) && (rules.match(/\{/g) || []).length === (rules.match(/\}/g) || []).length && (rules.match(/\(/g) || []).length === (rules.match(/\)/g) || []).length);
  check('firestore.rules: a player may store the level from the questions once (lvl + surveyAt, own profile, server time), with its log line', /affectedKeys\(\)\.hasOnly\(\['lvl', 'surveyAt'\]\)/.test(rules) && /!\('lvl' in resource\.data\) && !\('surveyAt' in resource\.data\)/.test(rules) && /request\.resource\.data\.surveyAt == request\.time/.test(rules) && /e\.type == 'level-self'/.test(rules));
  check('the rules port in the repository is the one the suites ran with, default generation v28', fs.readFileSync(REPO + '/test/fakerules.js', 'utf8') === RULES && /: 'v28'\)/.test(RULES));
  // the suites and the translation tooling in the repository are the files that were run
  const WORK = '/home/claude/fbwork'; const same = (a, b) => fs.existsSync(a) && fs.existsSync(b) && fs.readFileSync(a, 'utf8') === fs.readFileSync(b, 'utf8');
  const tfiles = fs.readdirSync(REPO + '/test').filter(f => /\.(js|sh|py)$/.test(f)); const tdiff = tfiles.filter(f => !same(REPO + '/test/' + f, f === 'build.py' ? WORK + '/build.py' : WORK + '/test/' + f));
  check('test/: all ' + tfiles.length + ' files are the ones that were run (new in 2.2: run33, run34)', tdiff.length === 0 && ['run31.js', 'run32.js', 'run33.js', 'run34.js', 'sv.js'].every(f => tfiles.includes(f)), tdiff);
  const ifiles = fs.existsSync(REPO + '/test/i18n') ? fs.readdirSync(REPO + '/test/i18n').filter(f => /\.(js|json)$/.test(f)).concat(fs.readdirSync(REPO + '/test/i18n/tr_parts').map(f => 'tr_parts/' + f)) : []; const idiff = ifiles.filter(f => !same(REPO + '/test/i18n/' + f, WORK + '/i18n/' + f));
  check('test/i18n/: the translation tooling and the ' + ifiles.filter(f => /^tr_parts/.test(f)).length + ' translation files are the ones the page was built with', ifiles.length >= 12 && idiff.length === 0 && ['scan.js', 'collect.js', 'decisions.js', 'keys.js', 'keys.json', 'merge.js', 'embed.js', 'check.js', 'audit.js', 'lazy.js', 'tr.js'].every(f => ifiles.includes(f)), [ifiles.length, idiff]);
  const chk = require('child_process').spawnSync('node', [REPO + '/test/i18n/check.js', REPO + '/demo/index.html'], { encoding: 'utf8' });
  check('the published demo page passes the translation checks run from the repository copy of the tooling', chk.status === 0 && /every key has a Turkish text: \d+ keys, missing 0/.test(chk.stdout) && !/^FAIL/m.test(chk.stdout), (chk.stdout || '').split('\n').filter(l => /^FAIL/.test(l)).concat((chk.stderr || '').slice(0, 300)));
  const dict = t => { const m = /\/\*TR:begin\*\/const TR = (\{[\s\S]*?\});\/\*TR:end\*\//.exec(t); return m ? m[1] : ''; };
  check('both built pages carry the same Turkish dictionary (more than 700 texts)', dict(live).length > 30000 && dict(live) === dict(demo) && (dict(demo).match(/\n'/g) || []).length > 700, [(dict(demo).match(/\n'/g) || []).length, dict(demo).length]);
  const imgs = [...fs.readFileSync(REPO + '/guide/index.html', 'utf8').matchAll(/src="(img\/[^"]+)"/g)].map(m => m[1]);
  check('guide: all ' + imgs.length + ' referenced screenshots exist; no screenshot file is unused', imgs.every(f => fs.existsSync(REPO + '/guide/' + f)) && fs.readdirSync(REPO + '/guide/img').every(f => imgs.includes('img/' + f)), imgs.filter(f => !fs.existsSync(REPO + '/guide/' + f)).concat(fs.readdirSync(REPO + '/guide/img').filter(f => !imgs.includes('img/' + f))));
  // nothing private in the public repository: no bank details, no personal email, no key other than the public web config
  const tracked = execSync('git -C ' + REPO + ' ls-files -co --exclude-standard', { encoding: 'utf8' }).split('\n').filter(f => f && !/\.(png|pdf|bundle)$/.test(f) && f !== 'test/run30.js'); // (not this file: it spells out what it looks for)
  const hits = []; tracked.forEach(f => { const t = fs.readFileSync(REPO + '/' + f, 'utf8').replace(/you@gmail\.com/g, ''); // the demo page's placeholder account
    if (/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}\b/.test(t) || /@(gmail|googlemail|outlook|hotmail|yahoo|icloud|gmx|web)\.[a-z]+/i.test(t) || /private_key|BEGIN (RSA |EC )?PRIVATE/.test(t)) hits.push(f); });
  check('no bank details, personal email addresses or private keys in any file of the repository (' + tracked.length + ' text files)', hits.length === 0, hits);
  // the live build boots against the stand-in
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); await ctx.addInitScript(FAKE); await ctx.addInitScript(RULES);
  await ctx.addInitScript(() => { if (window.top !== window) return; const f = window.__fake; f.seed('config/app', { title: 'Volley', currentSessionId: 's1' }); f.seed('sessions/s1', { date: '2030-01-10', time: '19:00', place: 'X', capacity: 8, benchCap: 2, status: 'open', createdAt: new f.Timestamp(1), startsAtTs: new f.Timestamp(Date.parse('2030-01-10T19:00')), roster: null, summary: null, playedAt: null }); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); const reqs = []; p.on('request', r => { if (/^https?:/.test(r.url())) reqs.push(r.url()); });
  await p.route('**/*', r => (/^file:/.test(r.request().url()) ? r.continue() : r.abort()));
  await p.goto('file://' + REPO + '/index.html'); await sleep(500);
  check('live build: runs in Firebase mode against project volleyball-5fd70 and shows "Live · 2.2 (v31)"', (await p.evaluate(() => window.__vb.S.data.mode)) === 'firebase' && (await p.evaluate(() => window.__fbConfig.projectId)) === 'volleyball-5fd70' && /Live · 2\.2 \(v31\)/.test(await p.textContent('.status')), await p.textContent('.status'));
  check('live build: shows the session, Guide link would be guide/, no page errors', /Thursday 10 January/.test(await p.textContent('.band')) && errs.length === 0, errs);
  check('live build: only talks to Google Fonts, the Firebase SDK host and Google Maps (all blocked here)', reqs.every(u => /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|maps\.google\.com)\//.test(u)), [...new Set(reqs.map(u => u.split('/')[2]))]);
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all build checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
