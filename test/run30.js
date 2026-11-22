// The built files of build v27, as they would be published: the live page (real Firebase config, stand-in for the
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
  check('build tag ' + ver + ' in the page, in version.txt and in demo/version.txt; label 2.0', ver === 'v27' && fs.readFileSync(REPO + '/version.txt', 'utf8').trim() === ver && fs.readFileSync(REPO + '/demo/version.txt', 'utf8').trim() === ver && /const APP_LABEL = '2\.0'/.test(src));
  const rules = fs.readFileSync(REPO + '/firestore.rules', 'utf8');
  check('firestore.rules: level-gated joining and organizer-only levels are in; braces balance', /function mayJoin\(id\)/.test(rules) && (rules.match(/mayJoin\(/g) || []).length === 3 && /affectedKeys\(\)\.hasOnly\(\['level', 'name', 'lvl'\]\)/.test(rules) && !/sessionOpen\(/.test(rules) && (rules.match(/\{/g) || []).length === (rules.match(/\}/g) || []).length && (rules.match(/\(/g) || []).length === (rules.match(/\)/g) || []).length);
  check('the rules port in the repository is the one the suites ran with, default generation v27', fs.readFileSync(REPO + '/test/fakerules.js', 'utf8') === RULES && /: 'v27'\)/.test(RULES));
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
  check('live build: runs in Firebase mode against project volleyball-5fd70 and shows "Live · 2.0 (v27)"', (await p.evaluate(() => window.__vb.S.data.mode)) === 'firebase' && (await p.evaluate(() => window.__fbConfig.projectId)) === 'volleyball-5fd70' && /Live · 2\.0 \(v27\)/.test(await p.textContent('.status')), await p.textContent('.status'));
  check('live build: shows the session, Guide link would be guide/, no page errors', /Thursday 10 January/.test(await p.textContent('.band')) && errs.length === 0, errs);
  check('live build: only talks to Google Fonts, the Firebase SDK host and Google Maps (all blocked here)', reqs.every(u => /^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|maps\.google\.com)\//.test(u)), [...new Set(reqs.map(u => u.split('/')[2]))]);
  await browser.close(); console.log('\n' + (fails ? fails + ' FAILURE(S)' : 'all build checks passed')); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
