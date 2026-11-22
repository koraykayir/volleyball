# Test report · Version 2.0 (build v27) · 22 November 2026

Version 2.0 brings four things: levels from 1 to 10 that only organizers set, a level range per session, several
open sessions at the same time (tabs), and rules between players for the team generator. It was built and tested
while a session was running on the live page; nothing was published during that time.

All suites run in Chromium (Playwright) against the page source, with the in-memory stand-in for Firebase
(Firestore + Auth) that enforces a JavaScript port of `firestore.rules`, including Firestore's limits of 10 rule
look-ups per write and 20 per batch.

## Result

**32 suites, 975 checks, 0 failures.** On top of that: 7,500 extra random rosters checked against exhaustive
search (3 seeds) and about 17,000 random taps through the demo page (10 runs), all without a failure.

| Suite | Covers | Checks |
|---|---|---|
| run2rules, run4rules … run13rules, run15rules | everything of version 1.0 with the rules enforced: accounts, list order, unique names, opening time and countdown, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, "I've paid", record, announcement, one full week | 348 |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs | 171 |
| run19 … run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link | 93 |
| run3final, run14final, explore | roster algorithm (17), organizer guide (12), layout and page weight (7) | 36 |
| **run24** (new) | levels: sign-up without a level, "Your level" on the main page, a player cannot set the own level (rules), Players page (list, search, filters, set, back to Unknown), live update on a second device, one-time conversion 1→1, 2→3, 3→5, 4→7, 5→9 with the old value kept, levels in the roster panel, people added by hand; new page with today's rules; live page with the new rules | 58 |
| **run25** (new) | level range per session: form, shortcuts, from/to keeping each other valid, saving on a running session, who is outside the range (form and list), the player's warning (level outside, level not set), refusal by the rules for sign-up and rejoin, unknown levels allowed or not, level changed by the organizer while the player looks at the page, "Add to list" not limited, announcement line, back to all levels; the live page (v26) against a limited session; demo mode | 52 |
| **run26** (new) | several open sessions: data from v26 (one id) picked up, "+ New session" form (taken-over fields, Cancel with unsaved edits), config list, tabs appearing live, colours and texts by state, own position per tab, level lock, switching (band, list, address, remembered), joining two sessions, notices from behind another tab, per-session payments, announcement links, countdown in a tab and the moment it opens, rename across lists, account deletion blocked, "Mark as played" (tab gone for everyone, config, summary, "Start next week's"), ticks in Previous sessions (also where a sign-up is gone), Reopen, Delete one of several; an organizer still on v26 creating a session; a v26 "current" session that is already played; demo: deep link, remembered tab | 74 |
| **run27** (new) | rules between players, the UI: Rules tab, four kinds, validation (unknown name, same player, duplicate, contradiction), accounts and people added by hand, remove with Undo, old pair fields turned into rules, players cannot read rules; a roster where all rules hold; breaking one by hand (box, marks, hint, preview, export text clean); rules that cannot all be kept (always the minimum, toast, box, marks); saved teams on a player's phone carry no trace; log lines; demo | 45 |
| **gen-check** (new) | the generator against exhaustive search: 1,500 random cases (1 to 3 courts of 2v2 to 4v4, with and without shared past, with fewer paid players than places, 1 to 8 rules of all four kinds): complete teams, right sizes, and the number of broken rules equal to the true minimum in every case | 6 |
| **run28** (new) | going live on existing data, see below | 42 |
| **run29** (new) | two organizers at the same moment (create + create, create + mark as played, delete + delete), failing writes (create, mark as played, reopen, tick), "Playing now" and "Ended" by the clock, markup in place and player names and in rules shown as text, 320 px wide with four tabs, dark mode, keyboard, six open sessions with a rename across all, stale deep link, the generator at full size | 33 |
| **run30** (new) | the built files: live page = source + config line, version files, rules file, guide images, nothing private in the repository, the live build booting against the stand-in | 9 |
| **monkey** (new) | random walks through the demo page as organizer and as player (2 seeds each, about 430 actions each): no error, never blank, data well-formed afterwards | 8 |

## Going live on existing data (run28)

The stand-in is filled like the real database after build v26: a running session with 8 playing and 2 on the
bench, payments, an "I've paid" claim, a leave request, someone who left and someone who was removed, a person
added by hand with an email; three older sessions (one never marked as played); 14 accounts with self-chosen 1–5
levels, Turkish names with stored name keys, an account without a name claim; the old pair fields; old log lines.

| Step | What changes in the data |
|---|---|
| A visitor opens the new page | nothing at all |
| A player logs in | only the own clock document |
| The organizer logs in | only the own clock document |
| "Convert the old levels" | `lvl` added to the 14 profiles, `levelsConverted` in the config, one log line |
| "Turn into rules" | two rule documents, one log line, the old pair text emptied |
| "+ New session" | the new session, one log line, the list of open sessions in the config; the running session and every sign-up untouched |
| Let go, confirm a claim, tick paid, roster | exactly the fields those actions are about |
| "Mark as played" with a no-show | status, time and summary on the session, `noshow` on one sign-up, the config list; no sign-up deleted |
| Ticks in Previous sessions, Reopen | the summary (and the sign-up where it exists) |

At the end no document of the original data is gone; names, emails, old levels, name claims, contacts and old log
lines are byte for byte what they were; the order and times of the sign-ups are as stored.

## Old and new together

| Page | Rules | Result |
|---|---|---|
| 2.0 (v27) | new (November 2026) | everything above |
| live build (v26) | new | sign-up with a self-chosen level, joining, organizer changes: all work; a sign-up outside a level range is refused by the rules (the old page cannot say why) (run24, run25, run26, run28) |
| 2.0 (v27) | the rules live today (v21) | existing players log in, join, leave, rename; organizers tick payments, edit and even open a second session. Refused, with a message that says to publish the rules: new sign-ups, setting levels, the conversion. Nothing half-written (run17, run24, run28) |
| v20 | new | registration, joining, renaming (run17) |

So the order for the release is as before: **rules first, then the page.**

## The generator

- With rules, the generator first tries its usual arrangement. If that breaks a rule, it searches all placements of
  the players that have rules (branch and bound; players without rules fit anywhere) and takes the one with the
  fewest broken rules, then improves shared past and balance again without giving up a rule.
- Checked against plain exhaustive search on 1,500 random cases in the suite and 7,500 more on three other seeds:
  the count of broken rules was the true minimum every time, teams were complete and the right size every time.
- A knot of 12 contradicting rules among ten players (60 players, six 5v5 courts): 3 broken, proven minimal, 0.15 s.
- Time to generate a roster with a shared past, measured on the test machine (a phone is several times slower):

  | Players | build v26 | 2.0 |
  |---|---|---|
  | 14 | 0.03 s | under 0.02 s |
  | 24 | 0.3 s | 0.03 to 0.06 s |
  | 38 | 3.7 s | 0.1 to 0.4 s |
  | 60 | 18 s | 0.3 s |

  On a slow device the search for the best grouping additionally stops after about a second.

## Found and fixed on the way

1. **A team could end up one player too big (in the live build too).** A keep-together pair that was placed last
   could push a court over its size: with two 3v3 courts and one pair, 28 of 300 rosters of build v26 had a team
   of the wrong size. Pairs are now placed first, and a pair no court has room for is split up. 0 of 300 after the fix.
2. **The generator was slow for big rosters (in the live build too):** 38 players with a shared past took 3.7
   seconds on the test machine and 60 players 18 seconds, because every candidate swap rescored all courts. Swaps are
   now scored by what they change: 0.1 to 0.4 s and 0.3 s.
3. **Creating a session is guarded against double taps now.** In v26 the button for the very first session was
   not (no duplicate was ever seen).
4. **The "marked as played" notice for players depended on the order in which two updates arrive** (the list of
   open sessions and the session itself). It now waits until it is clear what happened.
5. Tests: two suites reloaded the demo page right after writing to web storage; in this browser the reload
   sometimes came up with stale storage (also with the v26 page, so not a page bug). They now hand the data to the
   page the way another tab would. One check matched a new banner instead of the delete confirmation.

## Changed in the older suites, and why

- Registration no longer has a level picker: the suites no longer tap it; the checks for "level required" became
  checks that there is none; the activity log line for a registration has no level.
- "New session (resets the list)" is gone: suites that used it now use "+ New session", "Mark as played" plus the
  note's "Start next week's", or Previous sessions (Reopen, Delete).
- The scenario "current page with the rules of before 7 November" in run16 is retired: profiles no longer carry a
  self-chosen level, so the current page needs the current rules to create one. run17 and run24 cover the page
  against the rules that are live today instead.
- The page-weight limit is now on what a phone downloads: 86 KB compressed (was 66 KB), 300 KB as a file.

## Not covered by automation

- Firebase security rules run only on Google's servers. The new parts (`mayJoin`, the `lvl` field) were ported to
  the stand-in by hand and exercised there; publishing them in the console also validates their syntax.
- The stand-in has no single server order for writes from two devices. For two organizers at the same moment it
  checks which sessions are open on every device, not the raw stored list. Known edge: on data that was never
  touched by 2.0, an organizer who creates a session in the very moment another one marks the only open session as
  played can leave the new one out of the list; it then shows under Previous sessions as "not marked as played" and
  "Reopen" puts it right.
- The bench limit is enforced by the page, not by the rules (unchanged).
- Real phones (iOS Safari in particular: the sideways scroll of the tab row), real Google sign-in and the QR
  library from the CDN are outside the sandbox. The demo page is the place to try the tabs on a phone.
