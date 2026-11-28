# Tests

Automated suites for the sign-up page. They run in Chromium (Playwright) against the page source with an in-memory
stand-in for the Firebase SDK (`fakefirebase.js`) that enforces a JavaScript port of `firestore.rules`
(`fakerules.js`: rule generations v19, v20, v21, v27, v28 and v32; 10 look-ups per write and 20 per batch, like Firestore).

Since build v33 the stand-in also refuses, at the call and in the SDK's words, the data the real SDK refuses: a list directly inside a list ("Nested arrays are not supported"), `undefined`, values that are not plain data, `serverTimestamp()` inside a list, `delete()` outside the top level of an update or a merge. That includes what a suite seeds. Before, the stand-in took any shape, and teams stored as a list of lists passed every suite while the real database refused them. The checks also cover the names of fields (not empty, not `__like_this__`) and the paths in `update()`. run36 compares the stand-in with the real SDK on 3,000 generated shapes of data, verdict by verdict and word by word, when the SDK is installed next to playwright (`cd /opt/npm-tools && npm install firebase@10.12.2`, the version the page loads; used offline: `set()` / `update()` check the data without sending anything). Without the SDK that comparison is skipped with a note. One thing is not modelled: a dotted path in `update()` ("a.b" as field b inside a). The stand-in refuses it with a message of its own instead of storing something Firestore would not.

These files are kept as they were run. They expect this layout (paths are written out in the suites):

| Path | What |
|---|---|
| `/home/claude/fbwork/v12/index.html` | the page source: `demo/index.html` of this repository (it carries the empty demo config) |
| `/home/claude/fbwork/v12/index.v26.html` | build v26, for the cross-version suites: `git show e83b2a0:demo/index.html` |
| `/home/claude/fbwork/v12/index.v27.html` | build v27 (version 2.0), the page that was live before 2.1: `git show 1f0629c:demo/index.html` |
| `/home/claude/fbwork/v12/index.v29.html` | build v29 (version 2.1), the page that was live before 2.2: `git show 5f5d73c:demo/index.html` |
| `/home/claude/fbwork/v12/index.v30.html` | build v30 (version 2.2), the page that was live before build v31: `git show a83eea3:demo/index.html` |
| `/home/claude/fbwork/v12/index.v31.html` | build v31 (version 2.2), the page that was live before 2.3: `git show be567d9:demo/index.html` |
| `/home/claude/fbwork/v12/index.v32.html` | build v32 (version 2.3), the page that was live when the save of teams was found broken: `git show eefdb8b:demo/index.html` |
| `/home/claude/fbwork/test/` | this folder, plus `v19-demo.html` (`git show 46d6263:demo/index.html`) and `v20-demo.html` (`git show 9eb0e8a:demo/index.html`) |
| `/home/claude/fbwork/i18n/` | the folder `i18n/` of this folder (translation tooling, see below) |
| `/home/claude/fbwork/build.py` | `build.py` of this folder |
| `/home/claude/volleyball/` | a checkout of this repository (guide, built files) |

`build.py` writes `index.html` (source + live config), `demo/index.html` and the two `version.txt` files.
`runall.sh [outdir] [suite…]` runs the suites three at a time and prints one line per suite.
`shots-guide.js` takes the screenshots of the organizer guide from the demo page.
`sv.js` answers the level questions in the suites (`SV(page)` after a sign-up or a first login; `PICKS_FOR[level]`).
`fakefirebase.js` can keep the sign-in and the data across a reload of a tab (`window.__fakePersist`, used by run31)
and can answer slowly (`window.__fakeFirstSnapMs`, used by run26 to look at the page while it is still loading).

| Suite | Covers |
|---|---|
| run2rules, run4rules … run13rules, run15rules | accounts, list order, unique names, opening time, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, 1.0 features, one full week |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs |
| run19, run20, run21, run22, run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link |
| run24, run25 | levels 1 to 10, Players page, conversion of the old 1 to 5 levels; level range per session |
| run26 | several open sessions: cards (tabs), states, per-session features, played, Previous sessions, reopen, v26 page on the same data; the card of a single session |
| run27, gen-check | rules between players: UI; generator against exhaustive search on random cases |
| run28 | going live on existing data (rehearsal for 2.1 on the data of 2.0): nothing lost, nothing rewritten; new page with the rules of 2.0; the 2.0 page after the new one was used |
| run29 | two organizers at once, failing writes, states by the clock, markup in names, narrow phone, dark mode, six sessions, full-size rosters |
| run30 | the built files: live config, version files, rules file, the suites and the translation tooling in the repository are the ones that ran, nothing private in the repository |
| run31 | the level questions: wording and table of the group's document, sign-up, existing players, once only, rules, organizers, double tap, reload, Turkish, page with the rules of 2.0, demo |
| run32 | Turkish: static checks on the source, language at the first visit, the EN / TR toggle, a walk through 58 screens in both languages (a text that reads the same in both is data or a leftover; the screens of cash face to face among them), stored log details, exports, narrow phone |
| run33 | drag and drop in the roster editor: mouse (swap, move to a team, take out, bring in, drops that do nothing, Esc, a missed mouse-up, the wheel, the page keeps its place), a finger through the browser's touch pipeline (press and hold, a swipe still scrolls, slow tap, a second finger, the system taking the touch), edges that scroll, Turkish, 320 px, changes that arrive during a drag, rules between players, saving, a v29 page next to it |
| run34 | organizers and the level range of a session: an organizer outside the range (or without a level) gets the usual join card and joins; players are held back as before, also by the rules; list, bench and opening time count for organizers like for everyone; rejoin at the back; Turkish; a v30 page next to it; the demo organizer |
| run35 | cash face to face: a player asks ("I will pay cash face to face") and takes it back; an organizer approves, declines, or sets and clears the mark with the box in the list; one box at a time in a row (cash hides paid and the other way round); what the rules refuse a player; "Generate roster" takes paid and approved cash, nobody else, also for a played session; adding by hand; reminders and Payments; "Mark everyone paid"; many requests approved in batches; leaving and joining again; the summary of a played session, Previous sessions and reopening; activity log; Turkish; 320 px; a v31 page next to it; the new page with the rules of 2.2; the demo page |
| run36 | saving teams on a database that is as strict as Firestore: the stand-in's own checks against the SDK's wording, and the comparison with the real SDK on 3,000 generated shapes; build v32 reproduces the refusal ("Nested arrays are not supported"); this build stores teams as a list of maps and reads them back: generate, save, a player's page, edit and save again, a device without the draft, a draft saved by "Mark as played", Previous sessions, teams of a played session, reopen; a save that fails does not say "Already saved"; a v32 page next to the new shape |
| monkey | random walks through the demo page as organizer and as player (the cash boxes and buttons are among what gets tapped; the marks stay well-formed); a third walk stays in the roster editor and drags players at random (mouse and finger; dropped, called off, left hanging) |
| run3final, run14final, explore | roster algorithm, organizer guide, layout and page weight |

Results: `docs/test-report-2.3.md` (`docs/test-report-2.2.md` for builds v30 and v31, `docs/test-report-2.1.md` for builds v28 and v29, `docs/test-report-2.0.md` for build v27, `docs/test-report-1.0.md` for builds v19 to v26).

## Texts and translations (`i18n/`)

The page is written in English. Every visible text goes through `tt('English text', args…)`; the English text is the
key, `{0}`, `{1}` stand for the arguments, and a suffix like `~rule` tells two uses of the same word apart
(`tt('kept~rule')` shows "kept"). `tn('…')` marks a text in a table that is translated where it is shown
(`tt(TABLE[x])`). The Turkish texts sit in the page itself, between `/*TR:begin*/` and `/*TR:end*/`.

Texts that are stored (the details of the activity log) are always written in English (`inEnglish(…)`) and shown in the
reader's language by `detailT()`. A message that stays on screen (an error under a form, the red banner) is stored as
`lazyText(() => …)` so that it follows the language toggle.

To add or change a text:

1. Write it in the page as `tt('…')` (or `tn('…')` in a table).
2. In `i18n/`: `SRC=<page> node keys.js` numbers the new text (`keys.json`, `keys.txt`).
3. Add the Turkish line `number: text` to a file in `tr_parts/` (same placeholders and inline tags as the English).
4. `node merge.js` (checks placeholders and tags, writes `tr.js`), then `node embed.js <page>` (writes the dictionary
   into the page; only texts that are used go in).
5. `node lazy.js <page>` if the text is a message that is kept on screen, then `node check.js <page>`.

| File | What |
|---|---|
| `scan.js`, `collect.js`, `decisions.js` | find every piece of visible text in the page script (string concatenations with HTML in them, text attributes) and decide what is text and what is code |
| `keys.js`, `keys.json`, `keys.txt` | the numbered list of texts (numbers never change; new texts are appended) |
| `tr_parts/*.txt`, `merge.js`, `tr.js` | the Turkish texts by number, and the dictionary made from them |
| `embed.js` | writes the dictionary into a page |
| `check.js` | the static checks run32 starts with: no text outside `tt()`, every text has a Turkish entry, no unused entry, placeholders and tags match, nothing is translated while the page loads |
| `audit.js` | lists every remaining string that reads like language and is not a key: a second net, read by a person |
| `lazy.js` | rewrites stored messages to `lazyText`; `--check` reports any that are still plain |
| `wrap.js`, `report.js` | the one-time rewrite of the 2.0 page to `tt()` calls, and the list of texts without a translation |

The glossary used for the Turkish texts: session = etkinlik, list = liste, bench = yedek listesi, spot = yer,
roster = kadro, court = saha, team = takım, organizer = organizatör, player = oyuncu, level = seviye,
sign-ups = kayıtlar, account = hesap, log in = giriş yap, activity log = işlem geçmişi, previous sessions = geçmiş
etkinlikler, rules = kurallar, announcement = duyuru, payments = ödemeler, settings = ayarlar, guide = kılavuz,
Unknown = Bilinmiyor, cash face to face = elden nakit. Informal "sen". The names of the level groups (Basics, Developing, Experienced, Advanced) are
not translated. A name or a number never gets a suffix: the sentence is built around it.
