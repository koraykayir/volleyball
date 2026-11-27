const { chromium } = require('/opt/npm-tools/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (n, c, x) => { if (c) console.log('ok   ' + n); else { fails++; console.log('FAIL ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
(async () => {
  const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage(); await p.route('**/cdn.jsdelivr.net/**', r => r.abort()); await p.route('**/maps.google.com/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>map</title>' })); await p.route('**/fonts.googleapis.com/**', r => r.abort());
  // the built demo page links to ../guide/, the live page to guide/
  await p.goto('file:///home/claude/volleyball/demo/index.html'); await sleep(250);
  check('visitor: no guide link', !(await p.$('a[href$="guide/"]')));
  await p.click('[data-act="org-open"]'); await p.click('[data-act="org-demo"]'); await sleep(200);
  const hrefs = await p.$$eval('a[href$="guide/"]', as => as.map(a => a.getAttribute('href') + '|' + a.getAttribute('target')));
  check('demo organizer: Guide links (panel header + settings) point one level up, open in a new tab', hrefs.length === 2 && hrefs.every(h => h === '../guide/|_blank'), hrefs);
  // (a file:// directory URL has no index.html; GitHub Pages serves guide/index.html for guide/)
  const guidePage = await ctx.newPage(); await guidePage.route('**/fonts.googleapis.com/**', r => r.abort());
  await guidePage.goto('file:///home/claude/volleyball/guide/index.html'); await sleep(300);
  check('guide opens from the demo and renders with all images', (await guidePage.title()).includes('Organizer guide') && (await guidePage.$$eval('img', imgs => imgs.every(i => i.complete && i.naturalWidth > 0))) && (await guidePage.$$('section.s')).length === 19);
  check('guide: back link returns to the page', (await guidePage.$eval('a.back', a => a.getAttribute('href'))) === '../');
  check('guide: 19 contents entries, each pointing at an existing section with a heading', (await guidePage.$$eval('nav.toc a', as => as.map(a => a.getAttribute('href')))).length === 19 && (await guidePage.evaluate(() => [...document.querySelectorAll('nav.toc a')].every(a => { const s = document.querySelector(a.getAttribute('href')); return s && s.querySelector('h2'); }))));
  check('guide: 33 screenshots, all with alt text and captions', (await guidePage.$$eval('figure', fs => fs.length)) === 33 && (await guidePage.$$eval('figure', fs => fs.every(f => f.querySelector('img').getAttribute('alt') && f.querySelector('figcaption').textContent.trim().length > 0))));
  check('guide: no horizontal overflow on a phone', !(await guidePage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  check('guide: covers the key topics', (await guidePage.textContent('body')).includes('3 hours') && (await guidePage.textContent('body')).includes('admins') && (await guidePage.textContent('body')).includes('Mark as played') && (await guidePage.textContent('body')).includes('Download CSV') && (await guidePage.textContent('body')).includes('#countdown'));
  check('guide: covers version 2.0 (session cards, levels, who can join, Players page, rules between players, publishing the rules, changelog entry)', await guidePage.evaluate(() => { const t = document.body.textContent; return ['The session cards at the top', 'Who can join', 'The Players page', 'Rules between players', 'no arrangement keeps more', 'Publish the rules first', 'v27', 'Previous sessions', 'Unknown', '1→1, 2→3, 3→5, 4→7, 5→9'].every(x => t.includes(x)); }));
  const missing21 = await guidePage.evaluate(() => { const t = document.body.textContent.replace(/\s+/g, ' '); return ['The level questions', 'Not now', 'Basics 1–2', 'Developing 3–4', 'Experienced 5–6', 'Advanced 7–10', 'Your suggested starting level · 4 — Developing', 'Once per player', 'the level and the time of the answer', 'Language: English and Turkish', 'EN | TR', 'A single open session has its card too', 'Version 2.1 (from build v28)', 'The rules of 26 November 2026', 'v28 · 2.1', 'v29 · 2.1', 'Your level is not set yet', 'Continue without a level'].filter(x => !t.includes(x)); });
  check('guide: covers version 2.1 (level questions and their table, the four groups, Turkish, the card of a single session, rules and changelog of 2.1)', missing21.length === 0, missing21);
  const missing22 = await guidePage.evaluate(() => { const t = document.body.textContent.replace(/\s+/g, ' '); return ['Dragging players', 'Drag a player onto another player and the two swap', 'press and hold the player for a moment until the chip lifts', 'a quick swipe still scrolls the page', 'Take out of the roster', 'a player under "Not in the roster"', 'counts as a tap', 'Rules between players are checked after every drop', 'On the phone a player does not come along when I drag', 'Version 2.2 (build v30)', 'No new rules: the rules of 26 November 2026 stay as they are', 'v30 · 2.2', 'Live · 2.2 (v30)', 'Tapping works as before', 'Organizer guide for version 2.2 · updated 27 Nov 2026 (build v30)'].filter(x => !t.includes(x)); });
  check('guide: covers version 2.2 (dragging players: what a drop does, mouse and phone, the picture, troubleshooting, no new rules, changelog and footer)', missing22.length === 0 && (await guidePage.$$('figure img[src="img/org-roster-drag.png"]')).length === 1 && !/Live · 2\.1 \(v29\)/.test(await guidePage.textContent('body')), missing22);
  check('guide: the table of the level questions is the one of the document (0–4 … 30 → 1 … 10)', await guidePage.evaluate(() => { const t = document.body.textContent.replace(/\s+/g, ' '); return ['0–4 · 5–9', '10–13 · 14–16', '17–20 · 21–23', '24–25 · 26–27 · 28–29 · 30'].every(x => t.includes(x)); }));
  check('guide: no leftover of the old wording (three bands, "no tabs")', await guidePage.evaluate(() => { const t = document.body.textContent; return !/three bands/.test(t) && !/there are no tabs/.test(t) && !/They are not asked for a level/.test(t) && !/Only organizers set levels/.test(t); }));
  check('guide: a line in Turkish at the top says the page can be used in Turkish', (await guidePage.$eval('.band .trnote', e => e.getAttribute('lang') + '|' + e.textContent)).startsWith('tr|Sayfanın kendisi Türkçe'));
  check('guide: section numbers run from 1 to 19 in order', (await guidePage.$$eval('section.s > h2', hs => hs.map(h => parseInt(h.textContent, 10)).join(','))) === Array.from({ length: 19 }, (_, i) => i + 1).join(','));
  await guidePage.emulateMedia({ colorScheme: 'dark' }); await sleep(100);
  check('guide: dark mode renders (dark background)', (await guidePage.evaluate(() => getComputedStyle(document.body).backgroundColor)) !== 'rgb(242, 244, 248)');
  await guidePage.close();
  await p.goto('file:///home/claude/fbwork/v12/index.html'); await sleep(250);
  if (await p.$('[data-act="org-open"]')) { await p.click('[data-act="org-open"]'); await p.click('[data-act="org-demo"]'); await sleep(200); }
  check('source page (not under /demo/): Guide link is guide/', (await p.$eval('.orghead a[href$="guide/"]', a => a.getAttribute('href'))) === 'guide/');
  await browser.close(); console.log(fails ? '\n' + fails + ' FAILED' : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
