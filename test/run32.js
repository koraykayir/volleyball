// Turkish (build v28): the EN | TR toggle in the top right corner, the choice of language, and that every text of the
// page has a Turkish version. The page is walked through screen by screen; on each screen the visible texts are read
// in English and in Turkish, and a text that reads the same in both is either data (a name, a place) or a leftover.
const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const { SV, PICKS_FOR, pickFast } = require('./sv.js');
const fs = require('fs'); const path = require('path'); const cp = require('child_process');
const SRC = process.env.SRC || '/home/claude/fbwork/v12/index.html';
const I18N = fs.existsSync(path.join(__dirname, 'i18n', 'check.js')) ? path.join(__dirname, 'i18n') : '/home/claude/fbwork/i18n';
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MONTHS = /(Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)/; const DAYS = /(Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi|Pazar)/;
// texts that are meant to read the same in both languages
const SAME_OK = new Set(['EN', 'TR', 'PDF', 'Basics', 'Developing', 'Experienced', 'Advanced', 'demo organizer', 'Organizer', 'Volleyball', 'English', 'Türkçe', 'Language / Dil', 'Google', 'https://maps.app.goo.gl/…', 'https://…']);
const mkPage = async (ctx) => { const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message)); await page.route('**/cdn.jsdelivr.net/**', r => r.abort()); await page.route('**/cdnjs.cloudflare.com/**', r => r.abort()); await page.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await page.route('**/fonts.googleapis.com/**', r => r.abort()); page.__errs = errs; return page; };
// every visible text of the page: text nodes line by line, the text attributes, and the content of text boxes
const snap = page => page.evaluate(() => {
  const out = new Set(); const add = s => String(s || '').split('\n').forEach(l => { l = l.replace(/\s+/g, ' ').trim(); if (l && /\p{L}{2}/u.test(l)) out.add(l); });
  for (const root of [document.querySelector('#app'), document.querySelector('#vb-toast')]) {
    if (!root) continue; const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const el = n.parentElement; if (!el || el.closest('script,style') || el.closest('.lang')) continue; add(n.nodeValue); }
    root.querySelectorAll('[title],[aria-label],[placeholder],[alt]').forEach(el => { if (el.closest('.lang')) return; ['title', 'aria-label', 'placeholder', 'alt'].forEach(a => add(el.getAttribute(a))); });
    root.querySelectorAll('textarea').forEach(el => add(el.value));
  }
  return [...out];
});
// strings that are data: everything stored in the demo database, and lists made of such strings
const dataStrings = page => page.evaluate(() => { const out = new Set(); (function w(v) { if (typeof v === 'string') { out.add(v.trim()); v.split(/[,;·]| and /).forEach(x => out.add(x.trim())); } else if (v && typeof v === 'object') Object.values(v).forEach(w); })(JSON.parse(localStorage.getItem('vb.localdb') || '{}')); return [...out].filter(Boolean); });
const setLang = async (page, l) => { await page.click('.lang .lg[data-l="' + l + '"]'); await sleep(120); };
// a date n days from today, as the session form takes it and as the page writes it in both languages
const EN_D = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], EN_M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const TR_D = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'], TR_M = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const dayPlus = n => { const d = new Date(); d.setDate(d.getDate() + n); const p2 = x => String(x).padStart(2, '0'); return { form: p2(d.getDate()) + '-' + p2(d.getMonth() + 1) + '-' + d.getFullYear(), en: EN_D[d.getDay()] + ' ' + d.getDate() + ' ' + EN_M[d.getMonth()], tr: d.getDate() + ' ' + TR_M[d.getMonth()] + ' ' + TR_D[d.getDay()] }; };
const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
(async () => {
  // ---- 1. static checks on the source
  const r = cp.spawnSync('node', [path.join(I18N, 'check.js'), SRC], { encoding: 'utf8' });
  const lines = (r.stdout || '').split('\n').filter(l => /^(ok|FAIL)/.test(l));
  check('source: no visible text outside the translation function', /^ok\s+no visible text outside tt\(\): 0/m.test(r.stdout), lines[0]);
  check('source: every text has a Turkish entry, and no entry is unused', /^ok\s+every key has a Turkish text: \d+ keys, missing 0/m.test(r.stdout) && /^ok\s+no dictionary entry without a use: 0/m.test(r.stdout), lines.slice(1, 3));
  check('source: placeholders and inline tags are the same in both languages', /^ok\s+placeholders and inline tags match/m.test(r.stdout), lines[3]);
  check('source: nothing is translated while the page loads (tables are translated where they are used)', /^ok\s+tt\(\) never runs while the page loads: 0/m.test(r.stdout), lines[5]);
  const nKeys = +((r.stdout.match(/every key has a Turkish text: (\d+) keys/) || [])[1] || 0);
  check('source: more than 700 texts are covered', nKeys > 700 && r.status === 0, [nKeys, r.status, (r.stderr || '').slice(0, 200)]);

  const browser = await chromium.launch();
  // ---- 2. which language at the first visit, and the toggle
  for (const [locale, want] of [['tr-TR', 'tr'], ['tr', 'tr'], ['de-DE', 'en'], ['en-GB', 'en']]) {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale }); const pg = await mkPage(c); await pg.goto('file://' + SRC); await sleep(350);
    const got = await pg.evaluate(() => ({ lang: document.documentElement.lang, on: (document.querySelector('.lang .lg.on') || {}).textContent, stored: localStorage.getItem('vb.lang'), nav: navigator.language }));
    check('first visit with the browser set to ' + locale + ': ' + (want === 'tr' ? 'Turkish' : 'English') + ', nothing stored yet', got.lang === want && got.on === want.toUpperCase() && got.stored === null, got);
    if (locale === 'tr-TR') {
      check('Turkish page: date with Turkish day and month, "Giriş yap", Turkish tab title', MONTHS.test(await pg.textContent('.band .ev-title')) && DAYS.test(await pg.textContent('.band .ev-title')) && /Giriş yap/.test(await pg.textContent('.status')) && !/Thursday|December|Log in/.test(await pg.textContent('#app')), await pg.textContent('.band .ev-title'));
      await setLang(pg, 'en');
      check('choosing English on a Turkish phone: English, remembered', (await pg.evaluate(() => document.documentElement.lang + '|' + localStorage.getItem('vb.lang'))) === 'en|"en"' && /Log in/.test(await pg.textContent('.status')));
      await pg.reload(); await sleep(350);
      check('… and still English after a reload (the choice beats the phone\'s language)', (await pg.evaluate(() => document.documentElement.lang)) === 'en' && /Log in/.test(await pg.textContent('.status')));
    }
    if (locale === 'de-DE') {
      await setLang(pg, 'tr'); await pg.reload(); await sleep(350);
      check('choosing Turkish on a German phone: Turkish, also after a reload', (await pg.evaluate(() => document.documentElement.lang + '|' + localStorage.getItem('vb.lang'))) === 'tr|"tr"' && /Giriş yap/.test(await pg.textContent('.status')));
    }
    check('no page errors (' + locale + ')', pg.__errs.length === 0, pg.__errs);
    await c.close();
  }

  // ---- 3. the toggle itself
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB' }); const page = await mkPage(ctx); await page.goto('file://' + SRC); await sleep(400);
  const tg = await page.evaluate(() => { const box = document.querySelector('.lang'); const r = box.getBoundingClientRect(); const band = document.querySelector('.band').getBoundingClientRect(); const b = [...box.querySelectorAll('.lg')]; return { right: Math.round(band.right - r.right), top: Math.round(r.top - band.top), h: Math.round(b[0].getBoundingClientRect().height), w: Math.round(b[0].getBoundingClientRect().width), labels: b.map(x => x.textContent).join('|'), pressed: b.map(x => x.getAttribute('aria-pressed')).join('|'), role: box.getAttribute('role'), title: b.map(x => x.title).join('|') }; });
  check('toggle "EN | TR" sits in the top right corner of the band', tg.labels === 'EN|TR' && tg.right >= 12 && tg.right <= 24 && tg.top >= 4 && tg.top <= 16, tg);
  check('each side is at least 32 px high and 40 px wide; the current language is marked for screen readers', tg.h >= 32 && tg.w >= 40 && tg.pressed === 'true|false' && tg.role === 'group' && tg.title === 'English|Türkçe', tg);
  const kick = await page.evaluate(() => { const k = document.querySelector('.band .kicker').getBoundingClientRect(); const l = document.querySelector('.lang').getBoundingClientRect(); const t = document.createRange(); t.selectNodeContents(document.querySelector('.band .kicker')); const tr = t.getBoundingClientRect(); return { textRight: Math.round(tr.right), langLeft: Math.round(l.left) }; });
  check('the group name does not run under the toggle', kick.textRight <= kick.langLeft, kick);
  await page.focus('.lang .lg[data-l="tr"]'); await page.keyboard.press('Enter'); await sleep(150);
  check('keyboard: Enter on TR switches', (await page.evaluate(() => document.documentElement.lang)) === 'tr' && (await page.$eval('.lang .lg[data-l="tr"]', b => b.getAttribute('aria-pressed'))) === 'true');
  const y0 = await page.evaluate(() => { window.scrollTo(0, 500); return window.scrollY; }); await sleep(80);
  await page.evaluate(() => document.querySelector('.lang .lg[data-l="en"]').click()); await sleep(150);
  check('switching re-draws in place: no reload, the scroll position stays', (await page.evaluate(() => window.scrollY)) === y0 && (await page.evaluate(() => performance.getEntriesByType('navigation').length)) === 1, [y0, await page.evaluate(() => window.scrollY)]);
  await page.evaluate(() => window.scrollTo(0, 0));

  // ---- 4. the walk: every screen in both languages
  const leftovers = new Map(); let stops = 0, texts = 0;
  const stop = async (name) => {
    await page.evaluate(() => { const t = document.querySelector('#vb-toast'); if (t) t.remove(); });
    const en = await snap(page); await setLang(page, 'tr'); const tr = await snap(page); await setLang(page, 'en');
    const data = new Set(await dataStrings(page)); const trSet = new Set(tr); stops++; texts += en.length;
    // data: a stored string (name, place, title, note), possibly after an emoji and with separators around it, or a list of such
    const bare = s => s.replace(/^[^\p{L}\p{N}]+/u, '').replace(/[\s·,:;]+$/u, '').trim();
    const isData1 = s => SAME_OK.has(s) || data.has(s) || /^[\w.+-]+@[\w.-]+$/.test(s) || /^https?:\/\//.test(s) || /^\d+ · (Basics|Developing|Experienced|Advanced)$/.test(s) || /^(Basics|Developing|Experienced|Advanced) \d+–\d+$/.test(s) || !/\p{L}{2}/u.test(s);
    const isData = s0 => { const s = bare(s0); return isData1(s0) || isData1(s) || s.split(/, | · | and /).every(x => isData1(x.trim()) || isData1(bare(x))); };
    en.filter(s => trSet.has(s) && !isData(s)).forEach(s => { if (!leftovers.has(s)) leftovers.set(s, name); });
    if (en.length < 5 || tr.length < 5) leftovers.set('(screen "' + name + '" is almost empty: ' + en.length + ' / ' + tr.length + ')', name);
    return { en, tr };
  };
  const click = async (sel, wait) => { await page.click(sel); await sleep(wait || 150); };
  // -- logged out
  let s = await stop('main page, logged out');
  check('logged out: the Turkish page talks about "etkinlik", "yedek", "Giriş yap"', s.tr.some(x => /Katılmak için giriş yap/.test(x)) && s.tr.some(x => /yedek/i.test(x)) && s.en.some(x => /Log in to join/.test(x)));
  await click('.tab:nth-child(2)'); await stop('second tab, logged out'); await click('.tab:nth-child(1)');
  await click('.card button[data-act="auth-open"]'); await stop('log in');
  await click('[data-act="auth-mode"][data-mode="register"]'); await stop('create account');
  await click('[data-act="auth-register"]'); await stop('create account, with errors');
  await click('[data-act="auth-mode"][data-mode="login"]').catch(() => {}); if (await page.$('[data-act="auth-mode"][data-mode="reset"]')) { await click('[data-act="auth-mode"][data-mode="reset"]'); await stop('reset password'); }
  await click('[data-act="auth-mode"][data-mode="register"]').catch(() => {});
  if (!(await page.$('#auName'))) { await click('.backbar button').catch(() => {}); await click('.card button[data-act="auth-open"]'); await click('[data-act="auth-mode"][data-mode="register"]'); }
  // -- sign up, questionnaire
  await page.fill('#auName', 'Koray'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'secret12'); await click('[data-act="auth-register"]', 350);
  s = await stop('questionnaire, question 1');
  check('questionnaire: English and Turkish titles', s.en.includes('Find your playing level') && s.tr.includes('Oyun Seviyeni Belirle'));
  for (let i = 0; i < 4; i++) await pickFast(page, 2); await stop('questionnaire, question 5');
  for (let i = 0; i < 6; i++) await pickFast(page, 2); await stop('questionnaire, last step');
  await click('[data-act="survey-save"]', 400); s = await stop('questionnaire, result');
  check('result line in both languages', s.en.some(x => /^Your suggested starting level · 5 — Experienced$/.test(x)) && s.tr.some(x => /^Önerilen başlangıç seviyen · 5 — Experienced$/.test(x)), [s.en[0], s.tr[0]]);
  await click('[data-act="survey-continue"]', 250);
  // -- player
  await stop('main page, logged in, before joining');
  await click('button[data-act="join"]', 300); await stop('on the list');
  await click('input[data-act="paid-claim"]'); await stop('says paid');
  await click('[data-act="leave-ask"]'); await stop('leave: confirm'); await click('[data-act="leave-yes"]', 250); await stop('leave requested');
  await click('.tab:nth-child(2)'); s = await stop('second tab: level does not fit');
  check('level warning in both languages', s.en.some(x => /You can't join this session/.test(x)) && s.tr.some(x => /Bu etkinliğe katılamazsın/.test(x)), s.tr.filter(x => /katıl/i.test(x)).slice(0, 3));
  await click('.tab:nth-child(1)');
  await click('.status button[data-act="account-open"]', 300); await stop('account');
  if (await page.$('[data-act="account-delete-ask"]')) { await click('[data-act="account-delete-ask"]'); await stop('account: delete?'); }
  await click('[data-act="account-close"]');
  // -- cash face to face (build v32). The player takes "I've paid" back and asks for cash; for a moment the same person is the
  //    demo organizer too, to answer the own request: declined, asked again, approved. One other player stays marked for cash,
  //    so the screens that follow (Payments, the roster editor, Previous sessions) show their cash texts as well.
  await click('[data-act="paid-unclaim"]', 250);
  await click('input[data-act="cash-ask"]', 250); s = await stop('cash: asked, waiting for an organizer');
  check('cash, waiting: the card in both languages', s.en.includes('Cash face to face? waiting for an organizer to approve') && s.en.includes('No cash after all, take it back') && s.tr.includes('Elden nakit mi? Bir organizatörün onayı bekleniyor') && s.tr.includes('Nakit olmayacak, geri al'), s.tr.filter(x => /nakit/i.test(x)));
  await click('[data-act="org-open"]'); await click('[data-act="org-demo"]', 300); s = await stop('cash: the request as an organizer sees it');
  check('cash, the request for the organizer: the line in the row with Approve / Decline, the banner in Payments, the two boxes', s.en.includes('Wants to pay cash face to face.') && s.en.includes('Approve') && s.en.includes('Decline') && s.en.includes('Approve it') && s.en.includes('Will be paid cash face to face') && s.tr.includes('Elden nakit ödemek istiyor.') && s.tr.includes('Onayla') && s.tr.includes('Reddet') && s.tr.includes('Elden nakit ödenecek') && s.tr.includes('nakit') && s.tr.includes('ödedi') && s.tr.some(x => /^Elden nakit ödemek istiyor:$/.test(x)), s.tr.filter(x => /nakit/i.test(x)));
  const cashKey = await page.evaluate(() => window.__vb.S.vm.myKey);
  await click('[data-act="cash-decline"][data-key="' + cashKey + '"]', 250); s = await stop('cash: not approved');
  check('cash, declined: the line on the card in both languages', s.en.includes('Cash face to face was not approved. Please pay ahead.') && s.tr.includes('Elden nakit ödeme onaylanmadı. Lütfen önceden öde.'), s.tr.filter(x => /nakit/i.test(x)));
  await click('input[data-act="cash-ask"]', 250); await click('[data-act="cash-approve-all"]', 250); s = await stop('cash: approved');
  check('cash, approved: the card and the count over the roster in both languages (the player is on the bench, so Payments does not list him)', s.en.includes('Cash face to face · approved') && s.en.some(x => /8 paid and 1 cash face to face of 16 signed up/.test(x)) && s.tr.includes('Elden nakit · onaylandı') && s.tr.some(x => /16 kayıttan 8 kişi ödedi, 1 kişi elden nakit ödeyecek/.test(x)), s.tr.filter(x => /nakit/i.test(x)));
  // back to where the walk was (no cash mark, "I've paid" ticked); another player is marked for cash from here on
  await click('input[data-act="cash-toggle"][data-key="' + cashKey + '"]', 250); await click('input[data-act="paid-claim"]', 250);
  const cashOther = await page.evaluate(() => { const v = window.__vb.S.vm; const p = v.playing.find(p => !p.paid && p.key !== v.myKey); return p ? p.key : ''; });
  await click('input[data-act="cash-toggle"][data-key="' + cashOther + '"]', 250);
  await click('.status [data-act="logout"]', 200);
  // -- organizer
  await click('[data-act="org-open"]'); await stop('organizer tools, closed (demo)'); await click('[data-act="org-demo"]', 300);
  s = await stop('organizer panel');
  check('organizer panel, one playing person down for cash: Payments name the count and the person in both languages', s.en.some(x => /^· cash face to face:/.test(x)) && s.en.some(x => /^Cash face to face: \p{L}+$/u.test(x)) && s.tr.some(x => /^· elden nakit:/.test(x)) && s.tr.some(x => /^Elden nakit: \p{L}+$/u.test(x)), s.tr.filter(x => /nakit/i.test(x)));
  check('organizer panel: session form labels in Turkish', s.tr.includes('Tarih') && s.tr.includes('Saat') && s.tr.includes('Yer') && s.tr.some(x => /Kimler katılabilir/.test(x)), s.tr.filter(x => /Tarih|Saat|Kimler/.test(x)));
  await click('[data-act="setup-toggle"]'); await stop('settings'); await click('[data-act="setup-toggle"]');
  await click('[data-act="ev-new-open"]'); await page.fill('#evDate', dayPlus(9).form).catch(() => {}); await sleep(100); await stop('new session form'); await click('[data-act="ev-new-cancel"]');
  await page.selectOption('#evLvMin', '3').catch(() => {}); await sleep(120); await stop('session form with a level range (unsaved)');
  await page.fill('#evDate', '99-99-2026').catch(() => {}); await page.keyboard.press('Tab'); await sleep(120); await stop('session form with a wrong date');
  await page.reload(); await sleep(400); await click('[data-act="org-open"]').catch(() => {}); if (await page.$('[data-act="org-demo"]')) await click('[data-act="org-demo"]', 300);
  await click('[data-act="ev-delete-ask"]'); await stop('delete session?'); await click('[data-act="ev-delete-no"]').catch(() => page.click('.note.warn [data-act="ev-delete-no"]').catch(() => {}));
  await click('[data-act="done-ask"]'); await stop('mark as played?'); await click('[data-act="done-no"]').catch(() => {});
  if (await page.$('[data-act="allpaid-ask"]')) { await click('[data-act="allpaid-ask"]'); await stop('mark everyone paid?'); await click('[data-act="allpaid-no"]').catch(() => {}); }
  await click('[data-act="roster-open"]'); await stop('roster: courts'); await click('[data-act="roster-generate"]', 300); s = await stop('roster: editor');
  check('roster editor with someone down for cash: "· cash" on the chip and the sentence that explains it, in both languages', s.en.includes('· cash') && s.en.includes('Pays cash face to face') && s.en.some(x => /"· cash" pays cash face to face\.$/.test(x)) && s.tr.includes('· nakit') && s.tr.includes('Elden nakit ödeyecek') && s.tr.some(x => /"· nakit" olanlar elden nakit ödeyecek\.$/.test(x)), s.tr.filter(x => /nakit/i.test(x)));
  await click('[data-act="ratings-toggle"]'); await stop('roster: levels and rules of this list'); await click('[data-act="ratings-toggle"]');
  await click('[data-act="roster-preview"]'); await stop('roster: preview'); await click('[data-act="roster-save"]', 200); await stop('roster: saved'); await click('[data-act="roster-close"]');
  await stop('main page with final roster (organizer)');
  await click('[data-act="hist-toggle"]'); const first = await page.$('details.hist[data-id] summary'); if (first) { await first.click(); await sleep(150); } await stop('previous sessions, one open');
  if (await page.$('[data-act="hist-delete-ask"]')) { await click('[data-act="hist-delete-ask"]'); await stop('previous session: delete?'); await click('[data-act="hist-delete-no"]').catch(() => {}); }
  await click('.orgbtns [data-act="players-open"]', 250); await stop('players: levels');
  await page.fill('#plQ', 'zzzz'); await sleep(150); await stop('players: nobody matches'); await page.fill('#plQ', ''); await sleep(100);
  await click('[data-act="players-tab"][data-t="rules"]'); await stop('players: rules');
  await page.fill('#ruA', 'Nobody'); await page.fill('#ruB', 'Else'); await click('[data-act="rule-add"]', 200); await stop('rules: unknown name');
  await page.fill('#ruA', 'Ana'); await page.selectOption('#ruT', 'diffTeam'); await page.fill('#ruB', 'Jonas'); await click('[data-act="rule-add"]', 250); s = await stop('rules: contradiction');
  await click('.backbar [data-act="players-close"]');
  await click('[data-act="log-open"]', 300); s = await stop('activity log');
  check('activity log in Turkish: lines, filters, and the stored English details shown in Turkish', s.tr.some(x => /hesap oluşturdu/.test(x)) && s.tr.some(x => /seviye sorularını yanıtladı/.test(x)) && s.tr.includes('Katılmalar') && s.tr.some(x => /kişilik/.test(x)) && !s.tr.some(x => /\bspots\b/.test(x)), s.tr.filter(x => /spots|kişilik/.test(x)).slice(0, 4));
  await click('.chip[data-act="log-type"][data-t="org"]'); await stop('activity log: organizer changes'); await click('[data-act="log-close"]');
  // -- more organizer states: a player added by hand, removing someone, a session that is not open yet, a played session
  await page.fill('#addName', 'Deniz'); await click('[data-act="add-player"]', 300); await stop('organizer: a player added by hand');
  if (await page.$('[data-act="remove-ask"]')) { await page.click('[data-act="remove-ask"] >> nth=0'); await sleep(150); await stop('remove a player?'); await click('[data-act="remove-no"]'); }
  await click('[data-act="ev-new-open"]'); await page.fill('#evDate', dayPlus(20).form); await sleep(100); await click('[data-act="ev-open-preset"][data-p="d3"]'); await stop('new session form with an opening time');
  await click('[data-act="ev-new-ask"]', 500); if (await page.$('[data-act="ev-new-yes"]')) await click('[data-act="ev-new-yes"]', 500);
  s = await stop('organizer: a session that is not open yet');
  check('a session that is not open yet: "Opens in" on its card and a countdown, in both languages', s.en.some(x => /^Opens in/.test(x)) && s.tr.some(x => /açılıyor|açılır|Açılışa/.test(x)), s.tr.filter(x => /açıl/i.test(x)).slice(0, 4));
  await click('.status [data-act="logout"]', 250); await stop('visitor: a session that is not open yet');
  await click('.tab:nth-child(1)'); await click('[data-act="org-open"]'); await click('[data-act="org-demo"]', 300);
  await click('[data-act="done-ask"]'); await click('[data-act="done-yes"]', 500); await stop('organizer: right after "Mark as played"');
  if (!(await page.$('details.hist[data-id]'))) await click('[data-act="hist-toggle"]');
  { const hs = await page.$('details.hist[data-id]:not([open]) summary'); if (hs) { await hs.click(); await sleep(200); } } await stop('previous sessions: the one just played (organizer)');
  // -- the account page of a player with a password: messages under the forms (they must follow the language too)
  await click('.status [data-act="logout"]', 250); await click('.status [data-act="auth-open"]:not([data-mode])'); await page.fill('#auEmail', 'koray@example.com'); await page.fill('#auPass', 'wrong-one'); await click('[data-act="auth-login"]', 300);
  s = await stop('log in: wrong password');
  check('a message that is on screen follows the language: "Wrong email or password." / Turkish', s.en.includes('Wrong email or password.') && !s.tr.includes('Wrong email or password.') && s.tr.some(x => /şifre/i.test(x)), s.tr.filter(x => /şifre|password/i.test(x)));
  await page.fill('#auPass', 'secret12'); await click('[data-act="auth-login"]', 350);
  await click('.status button[data-act="account-open"]', 300);
  if (await page.$('[data-act="account-password"]')) { await click('[data-act="account-password"]'); s = await stop('account: password form, nothing entered'); check('account: the error under the password form is Turkish on the Turkish page', s.en.includes('Enter your current password.') && !s.tr.includes('Enter your current password.')); }
  await click('[data-act="account-rename"]'); await stop('account: same name again');
  await click('[data-act="account-close"]'); await click('.status [data-act="logout"]', 250);
  // -- nothing scheduled: both remaining sessions are deleted
  await click('[data-act="org-open"]'); await click('[data-act="org-demo"]', 300);
  for (let i = 0; i < 3 && await page.$('[data-act="ev-delete-ask"]'); i++) { await click('[data-act="ev-delete-ask"]'); await click('[data-act="ev-delete-yes"]', 500); }
  s = await stop('organizer: no session scheduled');
  check('no session scheduled: the band says so in both languages', s.en.includes('No session scheduled yet') && !s.tr.includes('No session scheduled yet'));
  await click('.status [data-act="logout"]', 250); await stop('visitor: no session scheduled');
  await click('[data-act="org-open"]'); await click('[data-act="org-demo"]', 300);
  // -- mark as played, then the page without an open session
  await page.evaluate(() => window.scrollTo(0, 0));
  check('walk: ' + stops + ' screens, ' + texts + ' texts read in English', stops >= 50 && texts > 2500, [stops, texts]);
  check('no text reads the same in both languages unless it is data', leftovers.size === 0, [...leftovers].slice(0, 25));
  check('no page errors during the walk', page.__errs.length === 0, page.__errs);

  // ---- 5. what is stored stays English, whatever the organizer's language
  await setLang(page, 'tr');
  await click('.orgbtns [data-act="players-open"]', 250); await click('[data-act="players-tab"][data-t="levels"]');
  const before = await page.$eval('.prow select', el => el.value);
  await page.selectOption('.prow select', before === '9' ? '8' : '9'); await sleep(300);
  await click('[data-act="players-tab"][data-t="rules"]'); await page.fill('#ruA', 'Mia'); await page.selectOption('#ruT', 'sameCourt'); await page.fill('#ruB', 'Tom'); await click('[data-act="rule-add"]', 300);
  const toast = await page.textContent('#vb-toast').catch(() => '');
  check('Turkish toast after adding a rule', /Kural eklendi: Mia ile Tom aynı sahada olmalı/.test(toast), toast);
  await click('.backbar [data-act="players-close"]');
  const D16 = dayPlus(16);
  if (await page.$('[data-act="ev-new-open"]')) await click('[data-act="ev-new-open"]'); await page.fill('#evDate', D16.form); await page.fill('#evTime', '18:00'); await sleep(150); await click((await page.$('[data-act="ev-new-ask"]')) ? '[data-act="ev-new-ask"]' : '[data-act="ev-new-yes"]', 500); if (await page.$('[data-act="ev-new-yes"]')) await click('[data-act="ev-new-yes"]', 400);
  const stored = await page.evaluate(() => { const db = JSON.parse(localStorage.getItem('vb.localdb')); const L = Object.values(db.log).sort((a, b) => b.at - a.at); return { level: (L.find(e => e.type === 'level') || {}).detail, rule: (L.find(e => e.type === 'rule-add') || {}).detail, session: (L.find(e => e.type === 'session-create') || {}).detail }; });
  check('stored log details are English although the organizer works in Turkish', /^(Unknown|\d+ · \w+) → \d+ · (Basics|Developing|Experienced|Advanced)$/.test(stored.level || '') && stored.rule === 'Mia and Tom must be on the same court' && new RegExp('^' + reEsc(D16.en) + ' · 18:00 · .*\\d+ spots').test(stored.session || ''), stored);
  await click('[data-act="log-open"]', 300); let lt = (await page.textContent('.card')).replace(/\s+/g, ' ');
  check('the log shows them in Turkish: rule, session, level', /Mia ile Tom aynı sahada olmalı/.test(lt) && lt.includes(D16.tr + ' · 18:00') && /kişilik/.test(lt) && !/must be on the same court|spots/.test(lt), lt.slice(0, 400));
  const csvTr = await page.evaluate(() => window.__vb.logCSV(window.__vb.logRows()).split('\n')[0]);
  await setLang(page, 'en'); lt = (await page.textContent('.card')).replace(/\s+/g, ' ');
  const csvEn = await page.evaluate(() => window.__vb.logCSV(window.__vb.logRows()).split('\n')[0]);
  check('… and in English for an organizer who reads English', /Mia and Tom must be on the same court/.test(lt) && lt.includes(D16.en + ' · 18:00') && /spots/.test(lt));
  check('CSV header in both languages', /^"?Time"?,"?Session"?,"?What happened"?/.test(csvEn) && /^"?Zaman"?,"?Etkinlik"?,"?Ne oldu"?,"?Tür"?,"?Kişi"?,"?Yapan"?,"?Ayrıntı"?/.test(csvTr), [csvEn, csvTr]);
  await click('[data-act="log-close"]');
  // every shape of stored detail the page writes (always English), as the Turkish log shows it
  const SHAPES = [
    ['Thu 26 Nov · 19:00 · Halle · 14 spots · bench 4', '26 Kas Per · 19:00 · Halle · 14 kişilik · yedek 4'],
    ['Sat 28 Nov · 11:00 · Sahil · 8 spots · bench 2 · levels 1–2 + unknown', '28 Kas Cmt · 11:00 · Sahil · 8 kişilik · yedek 2 · seviye 1–2 + bilinmeyen'],
    ['Mon 4 Jan · 20:00 · Halle · 2 courts · 2× 4v4 · opens 2027-01-01 20:00 · levels 5–6', '4 Oca Pzt · 20:00 · Halle · 2 saha · 2× 4v4 · açılış 2027-01-01 20:00 · seviye 5–6'],
    ['Sat 28 Nov · 11:00 · Sahil · 8 spots · 3 sign-ups', '28 Kas Cmt · 11:00 · Sahil · 8 kişilik · 3 kayıt'],
    ['Sat 28 Nov · 11:00 · Sahil · 8 spots · 1 sign-up', '28 Kas Cmt · 11:00 · Sahil · 8 kişilik · 1 kayıt'],
    ['no-show: Ana, Ben', 'gelmeyenler: Ana, Ben'], ['no no-shows', 'gelmeyen yok'], ['no visible change', 'görünür değişiklik yok'],
    ['2 courts · 6v6 + 4v4', '2 saha · 6v6 + 4v4'], ['1 court · 4v4', '1 saha · 4v4'],
    ['4 · Developing', '4 · Developing'], ['Unknown → 6 · Experienced', 'Bilinmiyor → 6 · Experienced'], ['9 · Advanced → Unknown', '9 · Advanced → Bilinmiyor'],
    ['Ana and Ben must be in the same team', 'Ana ile Ben aynı takımda olmalı'], ['Ana and Ben must not be on the same court', 'Ana ile Ben aynı sahada olmamalı'],
    ['3 rules from the old pair fields', 'eski ikili alanlardan 3 kural'], ['1 rule from the old pair fields', 'eski ikili alanlardan 1 kural'],
    ['14 players · 1→1, 2→3, 3→5, 4→7, 5→9', '14 oyuncu · 1→1, 2→3, 3→5, 4→7, 5→9'], ['1 player · 1→1, 2→3, 3→5, 4→7, 5→9', '1 oyuncu · 1→1, 2→3, 3→5, 4→7, 5→9'],
    ['Tom moves up from the bench', 'Tom yedek listesinden öne geçiyor'],
    ['time 19:00 → 20:00; place Halle → Sahil; map link – → https://x.example/y; roster 14 → 16; bench 4 → unlimited; price 5 € → 6 €; opens – → 2026-11-27 20:00; duration 120 → 90; note – → su getir; venue indoor → outdoor; games 4v4 → 3v3; levels all → 5–6 + unknown',
      'saat 19:00 → 20:00; yer Halle → Sahil; harita bağlantısı – → https://x.example/y; kadro 14 → 16; yedek 4 → sınırsız; ücret 5 € → 6 €; açılış – → 2026-11-27 20:00; süre 120 → 90; not – → su getir; alan kapalı alan → açık alan; maçlar 4v4 → 3v3; seviyeler hepsi → 5–6 + bilinmeyen'],
    ['date 2026-11-26 → 2026-11-27', 'tarih 2026-11-26 → 2026-11-27'], ['Old Name', 'Old Name'], ['', '']
  ];
  const shown = await page.evaluate(list => { const v = window.__vb; v.setLang('tr'); const tr = list.map(x => v.detailT(x)); v.setLang('en'); const en = list.map(x => v.detailT(x)); return { tr, en }; }, SHAPES.map(x => x[0]));
  const offShape = SHAPES.map((x, i) => [x[0], shown.tr[i], x[1]]).filter(x => x[1] !== x[2]);
  check('all ' + SHAPES.length + ' shapes of stored details read Turkish in the Turkish log', offShape.length === 0, offShape.slice(0, 6));
  check('… and are left exactly as stored for an English reader', shown.en.every((x, i) => x === SHAPES[i][0]));
  // announcement and list text
  const ann = await page.evaluate(() => { const v = window.__vb; const vm = v.S.vm; v.setLang('tr'); const tr = v.announceText(vm), ltr = v.listText(vm); v.setLang('en'); return { en: v.announceText(vm), tr, len: v.listText(vm), ltr }; });
  check('announcement in Turkish: date, spots, sign-up order', MONTHS.test(ann.tr) && /👥 \d+ kişilik/.test(ann.tr) && /Yerler kayıt sırasına göre dolar/.test(ann.tr) && !/spots|Sign up|Sign-ups/.test(ann.tr) && /👥 \d+ spots/.test(ann.en), ann.tr);
  check('list text in Turkish', /Oynayanlar \(\d+\/\d+\):/.test(ann.ltr) && /Playing \(\d+\/\d+\):/.test(ann.len), ann.ltr.slice(0, 120));

  // ---- 6. narrow phone, Turkish: nothing runs off the screen, the toggle is reachable on every screen
  const c4 = await browser.newContext({ viewport: { width: 320, height: 640 }, locale: 'tr-TR', hasTouch: true, isMobile: true }); const pn = await mkPage(c4); await pn.goto('file://' + SRC); await sleep(400);
  const fits = async name => { const m = await pn.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth, lang: !!document.querySelector('.lang .lg'), top: Math.round(document.querySelector('.lang').getBoundingClientRect().top + window.scrollY) })); return m.sw <= m.iw && m.lang ? '' : name + ' ' + JSON.stringify(m); };
  const bad = [];
  const at = async name => { await sleep(150); const x = await fits(name); if (x) bad.push(x); };
  await at('main');
  await pn.click('.card button[data-act="auth-open"]'); await at('login'); await pn.click('[data-act="auth-mode"][data-mode="register"]'); await at('register');
  await pn.fill('#auName', 'Dar Ekran'); await pn.fill('#auEmail', 'dar@example.com'); await pn.fill('#auPass', 'secret12'); await pn.click('[data-act="auth-register"]'); await sleep(350); await at('questionnaire 1');
  for (let i = 0; i < 9; i++) await pickFast(pn, 3); await at('questionnaire 10');
  const q10 = await pn.evaluate(() => { const c = document.querySelector('.svcard').getBoundingClientRect(); const last = [...document.querySelectorAll('.svopt')].pop().getBoundingClientRect(); return { cardTop: Math.round(c.top), lastBottom: Math.round(last.bottom), h: window.innerHeight }; });
  check('320 × 640, Turkish: the longest question and its four answers fit on the screen without scrolling', q10.cardTop >= 0 && q10.cardTop <= 12 && q10.lastBottom <= q10.h, q10);
  await pickFast(pn, 3, 80); await pn.click('[data-act="survey-save"]'); await sleep(400); await at('result'); await pn.click('[data-act="survey-continue"]'); await sleep(200); await at('main logged in');
  await pn.click('button[data-act="join"]').catch(() => {}); await sleep(250); await at('joined');
  await pn.click('.status button[data-act="account-open"]'); await sleep(250); await at('account'); await pn.click('[data-act="account-close"]'); await pn.click('.status [data-act="logout"]'); await sleep(200);
  await pn.click('[data-act="org-open"]'); await pn.click('[data-act="org-demo"]'); await sleep(300); await at('organizer');
  await pn.click('[data-act="roster-open"]'); await sleep(100); await pn.click('[data-act="roster-generate"]'); await sleep(300); await at('roster editor'); await pn.click('[data-act="roster-close"]').catch(() => {});
  await pn.click('.orgbtns [data-act="players-open"]'); await sleep(250); await at('players'); await pn.click('[data-act="players-tab"][data-t="rules"]'); await at('rules'); await pn.click('.backbar [data-act="players-close"]');
  await pn.click('[data-act="log-open"]'); await sleep(300); await at('log');
  check('320 px wide, Turkish: no screen is wider than the phone, and the toggle is on every screen', bad.length === 0, bad);
  check('no page errors on the narrow phone', pn.__errs.length === 0, pn.__errs);
  await c4.close(); await ctx.close();
  await browser.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
