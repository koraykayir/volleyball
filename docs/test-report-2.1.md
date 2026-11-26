# Test report · Version 2.1 (build v28) · 26 November 2026

Version 2.1 brings three things: the **level questions** (ten questions give every player without a level a
starting level from 1 to 10, once), **Turkish** next to English with a toggle in the top right corner, and the
**session card** at the top also when only one session is open. It was built and tested while version 2.0 was
live; nothing was published during that time.

All suites run in Chromium (Playwright) against the page source, with the in-memory stand-in for Firebase
(Firestore + Auth) that enforces a JavaScript port of `firestore.rules`, including Firestore's limits of 10 rule
look-ups per write and 20 per batch.

## Result

**34 suites, 1,138 checks, 0 failures.** On top of that: about 8,200 more random taps through the demo page on ten other seeds (20 walks, half of them starting on the Turkish page), all without an error and with well-formed data afterwards.

| Suite | Covers | Checks |
|---|---|---|
| run2rules, run4rules … run13rules, run15rules | everything of version 1.0 with the rules enforced: accounts, list order, unique names, opening time and countdown, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, "I've paid", record, announcement, one full week | 348 |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs; pages and rules of different versions together | 173 |
| run19 … run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link | 93 |
| run24, run25 | levels 1 to 10 on the Players page, conversion of the old 1 to 5 picks; level range per session, warnings, refusal by the rules | 114 |
| run26 | several open sessions: cards as tabs, states, per-session features, played, Previous sessions, reopen; **the card of a single session** (shown, selected, full width, nothing happens on a tap; an empty card holds its place while the page loads, so the band does not jump) | 79 |
| run27, gen-check | rules between players; the generator against exhaustive search on 1,500 random cases | 51 |
| run28 | going live on the data of today, see below | 54 |
| run29 | two organizers at the same moment, failing writes, states by the clock, markup in names, 320 px, dark mode, six sessions, full-size rosters | 33 |
| run30 | the built files: live page = source + config line, version files, rules file, guide pictures, the suites and the translation tooling in the repository are the ones that ran, the same Turkish dictionary in both pages, nothing private in the repository, the live build booting against the stand-in | 14 |
| **run31** (new) | the level questions, see below | 84 |
| **run32** (new) | Turkish, see below | 47 |
| monkey | random walks through the demo page as organizer and as player (2 seeds each, about 430 actions each, the language toggle among them): no error, never blank, data well-formed afterwards | 8 |
| run3final, run14final, explore | roster algorithm (17), organizer guide (16), layout and page weight (7) | 40 |

## The level questions (run31)

- **Wording and table.** The ten questions, the four answers of each and the separate fourth answer of question 5
  are compared with the group's document (Turkish source text) character by character; all 31 totals from 0 to 30
  give the level and the group of the document's table.
- **A new player:** the questions come right after signing up; nothing else is reachable (no list, no Join, no
  session cards, no way to skip); the intro says that only the level is saved, not the answers; no points anywhere
  on screen; Back keeps the earlier answer, an unanswered
  question has no Next; a reload in the middle starts again at question 1 with nothing stored; a double tap does not
  answer the next question unseen; after the tenth answer one step to confirm; then "Your suggested starting level ·
  4 — Developing"; the profile holds the level and the time of the answer and nothing else; one line in the
  activity log with the level only; after a reload the questions do not come back.
- **The rules:** refused are a second answer, a changed level, level 0, level 11, a level as text, a level without
  the time, the time without a level, a made-up time, anything else riding along (old level field, name), somebody
  else's profile, and a log line without the answer in the same write.
- **Players who are already in the group:** with a level: never asked. With only the old 1 to 5 pick: asked at this
  visit, the old pick stays stored. Answered once and set back to Unknown by an organizer: not asked again, and the
  rules refuse a second answer. Level set by an organizer while the player is in the middle of the questions: the
  questions go away, the organizer's level stands.
- **Organizers:** get the questions with "Not now", are asked again at the next visit, can open them from "Your
  level", and get their level like everyone when they answer. The demo organizer is never asked.
- **Players page and log:** the six filters and the menu labels follow the four groups; "answered the level
  questions" marks where a level came from; the organizer changes such a level and sets it back to Unknown.
- **In Turkish:** switching the language in the middle keeps the place and the answers; the result line reads as in
  the document; the stored log detail stays English.

## Turkish (run32)

- **Static checks on the source:** no visible text outside the translation function, each of the 733 texts has a
  Turkish entry and no entry is unused, placeholders and inline tags are the same in both languages, nothing is
  translated while the page loads.
- **Which language:** Turkish at the first visit when the browser is set to Turkish (tr, tr-TR), English otherwise
  (de-DE, en-GB); nothing is stored until the toggle is used; a choice survives a reload and beats the browser.
- **The toggle:** in the top right corner of the band on every screen, each side at least 40 × 32 px, the current
  language marked for screen readers, works with the keyboard, switches in place (no reload, the scroll position
  stays), the group name does not run under it.
- **The walk:** 54 screens of the demo page (logged out, sign-up with errors, every step of the questions, on the
  list, leaving, level warning, account page with its messages, organizer panel, session forms, confirmations,
  roster steps, Previous sessions, Players, rules with errors, activity log, a session that is not open yet, right
  after "Mark as played", nothing scheduled) are read in English and in Turkish: 6,168 texts. A text that reads the
  same in both must be data (a name, a place, a note). Result: none left over.
- **Stored texts:** the details of the activity log are stored in English whatever the organizer's language; all
  24 shapes of them (session lines, changes, rules, levels, no-shows, moves from the bench) read Turkish in the
  Turkish log and are untouched for an English reader. Announcement, list text and CSV header come out in the
  language of the page.
- **Narrow phone (320 px), Turkish:** no screen is wider than the phone; the longest question and its four answers
  fit on a 320 × 640 screen without scrolling.

## Going live on the data of today (run28)

The stand-in is filled like the real database under version 2.0: a running session with 8 playing and 2 on the
bench, payments, an "I've paid" claim, a leave request, someone who left and someone who was removed, a person
added by hand with an email; three older sessions (one never marked as played); 16 accounts: 14 with only the old
1 to 5 pick, one whose level an organizer set under 2.0, one without any level; Turkish names with stored name
keys; the old pair fields; a rule between players; old log lines.

| Step | What changes in the data |
|---|---|
| A visitor opens the new page | nothing at all |
| A player logs in | only the own clock document; she has no level, so the questions are on screen |
| She answers the questions | `lvl` and `surveyAt` on her own profile, one log line |
| She joins | her sign-up, one log line |
| The organizer logs in and taps "Not now" | only the own clock document |
| "Convert the old levels" | `lvl` added to the 13 profiles that have just an old pick, `levelsConverted` in the config, one log line; the level from her answers and the level set under 2.0 stay as they are |
| "Turn into rules" | two rule documents, one log line, the old pair text emptied |
| "+ New session" | the new session, one log line, the list of open sessions in the config; the running session and every sign-up untouched |
| Let go, confirm a claim, tick paid, roster | exactly the fields those actions are about |
| "Mark as played" with a no-show | status, time and summary on the session, `noshow` on one sign-up, the config list; no sign-up deleted |
| Ticks in Previous sessions, Reopen | the summary (and the sign-up where it exists) |

At the end no document of the original data is gone; names, emails, old levels, name claims, contacts and old log
lines are byte for byte what they were; the order and times of the sign-ups are as stored. A phone that has not
reloaded yet (the 2.0 page) shows the same lists throughout.

## Old and new together

| Page | Rules | Result |
|---|---|---|
| 2.1 (v28) | new (26 November 2026) | everything above |
| 2.0 (v27), live today | new | works as today: logging in, joining, level ranges and warnings, sign-up (a profile without a level), organizer changes of levels. A level given by the questions on another device shows there too; the new kind of log line is listed in plain form. No questions on that page (run17, run28) |
| 2.1 (v28) | the rules live today (v27) | the only thing refused is saving the answer to the questions: the page says so, nothing is half-written, the player taps "Continue without a level" and joins. Payments, session edits, a second session, levels set by organizers and the conversion work (run17, run24, run28, run31) |

So the order for the release is as before: **rules first, then the page.**

## Found and fixed on the way

1. **Texts the automatic rewrite did not reach.** The walk in both languages and a second audit of every remaining
   string found five places that were still English in Turkish: the "All levels" shortcut, the tooltip of a player
   in a broken rule, the message when the QR code cannot be drawn, the state of a rule in the roster editor (kept,
   broken, not both in the roster) and two messages of the demo.
2. **A message that was on screen stayed in the old language** after switching (an error under a form, the red
   banner, the status line). Such messages are now kept as "how to say it" and put into words whenever the page is
   drawn (38 places).
3. **A double tap could answer two questions.** An answer moves on at once and the next answers sit where the last
   ones were. An answer now only counts once its question has been on screen for 0.4 seconds.
4. **The band would have jumped on every load.** The card of a single session can only be drawn once the data is
   there, which would push the band down by the height of the card each time the page opens. While the page is
   loading, an empty card of the same shape now holds the place (run26 measures that the band does not move).
5. **The result of the questions did not show** in a first version: the profile with the new level arrived before
   the write returned, and the page concluded that there was nothing to ask.
6. **The demo's example log** used a made-up form for its session lines ("Thu 2026-12-03 19:00 …"), which also
   stayed half English in Turkish. It now uses the wording of real log lines.
7. **Guide screenshots:** the bar that sticks to the top ("← Back to the list") covered the heading of the cards
   below it (since build v26). The pictures are taken without that overlap now, and with the pointer out of the way.
8. Tests: the stand-in forgot the sign-in on a reload. It can now keep sign-in and data across a reload of a tab,
   like the real thing (opt-in, used by run31). Keeping that state in the browser's session storage came back
   empty in about one of six reloads of a local file in this headless browser, so it travels with the tab instead.

## Changed in the older suites, and why

- After a sign-up or a first login the helper `SV(page)` answers the level questions when they come up (20 points,
  level 5, unless a test wants another level). Accounts in the test data that are meant to have no level were
  given the time of an earlier answer, or their organizer taps "Not now".
- The groups are Basics 1–2, Developing 3–4, Experienced 5–6, Advanced 7–10: expected labels, filters and
  shortcuts were renamed; a test that used the shortcut "Experienced 4–6" sets the range 4 to 6 by hand.
- With a single open session the suites now expect its card (run26, run28, run29) where they expected no tab bar.
- "Current rules" in the cross-version suites are the rules of 26 November; the scenarios with the rules of before
  2.0 became scenarios with the rules of 2.0, which are the ones live today.
- One check read a stored message directly; it now reads it the way the page does.
- The page-weight limit is 125 KB on the wire: 2.1 weighs 111 KB compressed (2.0: 85 KB) and 381 KB as a file
  (2.0: 300 KB). Of the 26 KB more on the wire, 19 KB are the Turkish texts.

## Not covered by automation

- Firebase security rules run only on Google's servers. The new part (a player may store `lvl` and `surveyAt`
  once; the log line `level-self`) was ported to the stand-in by hand and exercised there; publishing the rules in
  the console also validates their syntax.
- The Turkish wording of the ten questions and their answers is the document's own. The other texts (about 700)
  were translated for this version and checked for completeness, placeholders and consistency by the suites, not for
  style by a second reader.
- Real phones (iOS Safari in particular), real Google sign-in and the QR library from the CDN are outside the
  sandbox. The demo page is the place to try the questions and the Turkish page on a phone.
- In the PDF export the letters ş, ğ, ı and İ are written as s, g, i and I (its built-in font lacks them), as
  before for names.

## Build v29 (26 November 2026, a few hours after 2.1 went live)

Two changes to the card of a session that is not open to the player, made after looking at that warning on the
live page:

- The card was headed "Join this session" with "8 spots left. First come, first served." right above "You can't
  join this session". It is now headed **"Not for your level"** (level outside the range) or **"Your level is not
  set yet"** (no level), without the count of free spots, and without "Not open yet" and the countdown while
  sign-ups are still closed.
- Someone without a level who can still answer the level questions (an organizer who tapped "Not now") was told
  that an organizer has to set the level. The warning now points to the ten questions and has a button that opens
  them. A player who answered before and was set back to Unknown keeps the old text, because for them an organizer
  does have to set it.

Nothing changes in the rules or in the data; the page that was live (v28) and this one read and write the same
things.

New checks: run25 +3 (the heading for a level outside the range; the same before sign-ups open, without a
countdown; heading and text for a player who was set back to Unknown) and run31 +4 (heading, text and button for an
organizer after "Not now", in English and in Turkish; the button opens the questions; the Join button is back once
the session is open to all levels). The two new texts are in the Turkish dictionary (735 texts).

Full run on build v29: **34 suites, 1,145 checks, 0 failures.**
