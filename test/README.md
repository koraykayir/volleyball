# Tests

Automated suites for the sign-up page. They run in Chromium (Playwright) against the page source with an in-memory
stand-in for the Firebase SDK (`fakefirebase.js`) that enforces a JavaScript port of `firestore.rules`
(`fakerules.js`: rule generations v19, v20, v21 and v27; 10 look-ups per write and 20 per batch, like Firestore).

These files are kept as they were run. They expect this layout (paths are written out in the suites):

| Path | What |
|---|---|
| `/home/claude/fbwork/v12/index.html` | the page source: `demo/index.html` of this repository (it carries the empty demo config) |
| `/home/claude/fbwork/v12/index.v26.html` | build v26, for the cross-version suites: `git show e83b2a0:demo/index.html` |
| `/home/claude/fbwork/test/` | this folder, plus `v19-demo.html` (`git show 46d6263:demo/index.html`) and `v20-demo.html` (`git show 9eb0e8a:demo/index.html`) |
| `/home/claude/volleyball/` | a checkout of this repository (guide, built files) |

`build.py` writes `index.html` (source + live config), `demo/index.html` and the two `version.txt` files.
`runall.sh [outdir] [suite…]` runs the suites three at a time and prints one line per suite.
`shots-guide.js` takes the screenshots of the organizer guide from the demo page.

| Suite | Covers |
|---|---|
| run2rules, run4rules … run13rules, run15rules | accounts, list order, unique names, opening time, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, 1.0 features, one full week |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs |
| run19, run20, run21, run22, run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link |
| run24, run25 | levels 1 to 10 set by organizers, Players page, conversion; level range per session |
| run26 | several open sessions: tabs, states, per-session features, played, Previous sessions, reopen, v26 page on the same data |
| run27, gen-check | rules between players: UI; generator against exhaustive search on random cases |
| run28 | going live on existing data: nothing lost, nothing rewritten; new page with old rules; old page with new data |
| run29 | two organizers at once, failing writes, states by the clock, markup in names, narrow phone, dark mode, six sessions, full-size rosters |
| run30 | the built files: live config, version files, rules file, nothing private in the repository |
| monkey | random walks through the demo page as organizer and as player |
| run3final, run14final, explore | roster algorithm, organizer guide, layout and page weight |

Results: `docs/test-report-2.0.md` (and `docs/test-report-1.0.md` for builds v19 to v26).
