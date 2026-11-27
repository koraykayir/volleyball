# Test report · Version 2.2 (build v30) · 27 November 2026

Version 2.2 brings one thing: **drag and drop in the roster editor**, next to tapping. A player dragged onto another
player swaps with that player; dragged onto a team, the player moves there; dragged onto "Take out of the roster",
the player is out. A player from "Not in the roster" can be dragged onto a team, or onto a player to take that
place. With a mouse the drag starts at once; with a finger after a short press and hold, so that a swipe still
scrolls the page. It was built and tested while version 2.1 (build v29) was live; nothing was published during
that time.

Nothing changes in the database rules or in the data: dragging changes the same draft on the organizer's device
that tapping changes, and saved teams have the same form as before.

All suites run in Chromium (Playwright) against the page source, with the in-memory stand-in for Firebase
(Firestore + Auth) that enforces a JavaScript port of `firestore.rules`, including Firestore's limits of 10 rule
look-ups per write and 20 per batch. The finger is simulated through the browser's own touch pipeline (the one a
touch screen feeds), so scrolling, holding and cancelling behave as they do in Chrome on a phone.

## Result

**35 suites, 1,243 checks, 0 failures.** On top of that: 16 more random walks through the roster editor (eight
other seeds, each on the English and on the Turkish page), 4,160 random actions, 2,888 of them drags, without an
error, with well-formed teams afterwards and no drag left hanging.

| Suite | Covers | Checks |
|---|---|---|
| run2rules, run4rules … run13rules, run15rules | everything of version 1.0 with the rules enforced: accounts, list order, unique names, opening time and countdown, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, "I've paid", record, announcement, one full week | 348 |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs; pages and rules of different versions together | 173 |
| run19 … run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link | 93 |
| run24, run25 | levels 1 to 10 on the Players page, conversion of the old 1 to 5 picks; level range per session, warnings, refusal by the rules | 117 |
| run26 | several open sessions: cards as tabs, states, per-session features, played, Previous sessions, reopen; the card of a single session | 79 |
| run27, gen-check | rules between players (the editor is used by tapping there); the generator against exhaustive search on 1,500 random cases | 51 |
| run28 | going live on existing data: nothing lost, nothing rewritten | 54 |
| run29 | two organizers at the same moment, failing writes, states by the clock, markup in names, 320 px, dark mode, six sessions, full-size rosters | 33 |
| run30 | the built files: live page = source + config line, version files (v30, 2.2), rules file, guide pictures, the suites and the translation tooling in the repository are the ones that ran, the same Turkish dictionary in both pages, nothing private in the repository, the live build booting against the stand-in | 14 |
| run31 | the level questions | 88 |
| run32 | Turkish: static checks, the toggle, a walk through 54 screens in both languages (the new hint of the editor among them) | 47 |
| **run33** (new) | drag and drop, see below | 91 |
| monkey | random walks through the demo page as organizer and as player, and **a new walk that stays in the roster editor** (2 seeds each): no error, never blank, data and teams well-formed afterwards, no drag left on | 14 |
| run3final, run14final, explore | roster algorithm (17), organizer guide (17), layout and page weight (7) | 41 |

## Drag and drop (run33)

**With a mouse, on the demo page**

- A press that moves less than 6 px is a click, as before. Beyond that the player is picked up: a copy of the chip
  floats just below the pointer (so the name it would be dropped on stays readable), the chip itself is dimmed,
  and the spot under the pointer is marked.
- **Nothing moves when a drag starts.** Every team, chip and label in the courts is measured before and during the
  drag and sits where it was (the free spots keep reading "+ add"); only colours change. "Not in the roster" gets
  one extra spot, "Take out of the roster", below the courts.
- **What a drop does:** on another player, the two swap (also inside the own team); on a team (its free spot, its
  heading, anywhere in its box), the player moves to the end of that team and the counts follow; on "Take out of
  the roster" or the heading "Not in the roster", the player is out; a player from "Not in the roster" on a player
  takes that place and the other one goes out, on a team joins it; a placed player on a player under "Not in the
  roster" swaps with that one. On the own team, inside "Not in the roster" for someone who is already there, or
  anywhere else: nothing is marked and nothing changes.
- **Calling a drag off:** Esc, the window losing the focus, the page going to the background. Each leaves the teams
  as they were, and letting go of the button afterwards does nothing.
- **A drag can never stick.** The button is let go where the page cannot see it and the mouse comes back with no
  button held: called off (also before the drag has started). A new press while a drag is still on: called off.
  Another button activated while a drag is on (keyboard, a second pointer): ignored.
- **The page keeps its place.** After the drop the scroll position is what it was, also when another chip has the
  keyboard focus at that moment (see "Found and fixed" below). The page is not redrawn while a player is held; a
  redraw that is asked for in that moment happens right after the drop, which still lands.
- **Scrolling during a drag:** near the top or bottom edge the page scrolls until a team further away is in reach
  and stands still away from the edge; a player picked up right at an edge does not set the page off until the
  pointer moves towards that edge; turning the wheel moves the page under the pointer, the mark follows, and the
  drop lands on what is under the pointer then.
- No drag with the right button or with Ctrl held; a pen that reports as a pointer only (Windows) drags like a
  mouse. A stray click right after a drop is ignored for a quarter of a second.
- **Tapping does everything it did:** two taps swap, "Move here", "Remove from roster", a player from "Not in the
  roster" onto a placed one, Enter on the keyboard. In the preview nothing can be dragged; saving stores the teams
  as they were dragged.

**With a finger, on a phone screen (390 px) and a narrow one (320 px)**

- A tap is a tap. **A swipe that starts on a player scrolls the page** and drags nobody.
- **Press and hold** (about a third of a second, without moving) picks the player up; the copy floats above the
  fingertip. Dragged onto a player: swap. The page does not scroll while the finger moves, and no tap follows the
  drop.
- **Hold and let go without moving is a slow tap:** the player is selected as by a tap, a second slow tap on
  another player swaps the two. Nobody loses a tap by pressing slowly.
- A press that is too short picks nobody up. A finger that trembles a few pixels while holding still does.
- Take out, bring in, swap with a player under "Not in the roster", join a team: as with the mouse.
- **Called off:** a second finger on the screen; the system taking the touch away (a call, a gesture); a new touch
  while a drag is still on; the browser taking the gesture over for scrolling. A pen that also reports as a touch
  (iPad, Android) is handled like a finger.
- The bottom edge scrolls with a finger too. At the edges of a 320 px screen the floating chip stays inside the
  window, and the page is never wider than the phone.
- **Turkish:** the hint, "+ ekle" and "Kadrodan çıkar" while dragging.

**On the Firebase stand-in, with the rules enforced**

- **Rules between players:** dragging one of two players who must share a team into another team marks the rule
  as broken and both players at once; dragging back mends it.
- **Changes that arrive during a drag:** a player joins while the organizer holds someone: the page knows, the
  chips under the pointer are left alone, and after the drop both are there, the swap and the new player. A placed
  player who leaves while being dragged: no error, the drop is carried out on the draft as a tap would. A player
  from "Not in the roster" who leaves while being dragged onto a team is not put into it.
- **Saving** writes the teams as dragged and the rules accept it. **A page of build v29, open next to it, shows
  exactly these teams.**

## Random drags (monkey)

The new walk opens the roster editor and, 260 times per seed, either drags a random player onto a random thing
(another player, a team, a free spot, "Not in the roster", the hint) with a mouse or a finger, or taps something
in the editor. About three of four drags are dropped; the rest are called off, too short, or left hanging without
an end. Per seed 85 to 90 drags change the teams. Afterwards every entry of the teams being edited is a player,
nobody is in twice, and no drag is on.

The sixteen extra walks gave the same result: 2,888 drags (1,958 dropped, 396 called off, 196 left hanging, 188
too short to count, 150 slow taps), 1,387 of which changed the teams.

## Old and new together

| Page | Rules | Result |
|---|---|---|
| 2.2 (v30) | the rules live today (26 November 2026) | everything above; no new rules are needed |
| 2.1 (v29), live today | the same | unchanged. Its roster editor has tapping only; teams saved from either page look the same on both (run33) |

There is no order to keep for this release: only the page changes.

## Found and fixed on the way

1. **The page jumped up by the height of the map after a drop** (190 px in the test window). When the redraw after
   a drop removes the chip that is pressed and has the keyboard focus, Chrome lays the page out half-way through
   that redraw, at a moment when the map's frame is already gone and the new one is not there yet; its scroll
   anchoring then moves the page. The dragged chip now lets go of the focus when it is picked up, and the page
   puts itself back where it was after the redraw, whatever the browser did in between. Both are tested.
2. **The teams shifted when a drag started.** A first version relabelled the free spots from "+ add" to "Move
   here" while dragging; the wider label wrapped in narrow teams and moved the chips under the finger. The labels
   now stay as they are; only colours show where a player can go.
3. **The floating chip covered the name it was about to be dropped on.** It now hangs just below the pointer, and
   above the fingertip on a phone.
4. **A marked target could be unreadable:** a dashed "not paid" chip kept its pale background and got white text.
   The mark now wins over every other colouring of a chip.
5. **A player who had left could be dragged into a team** if the drag started before the sign-up was gone. A drop
   now checks that the player is still signed up.
6. **A slow tap did nothing.** Pressing a player for a third of a second and letting go started and ended a drag.
   It counts as a tap now.
7. **A player picked up at the top of the screen set the page scrolling at once.** The edges only scroll once the
   pointer has moved towards them, or has been away from them.
8. Tests: the check "before opening: countdown, no join button" (run15rules) gave sign-ups two seconds until they
   open. Since 2.1 signing up includes the level questions, which alone can take that long on a busy machine. It
   now gives six seconds and waits for the button instead of a fixed time.

## Changed in the older suites, and why

- run30 expects build v30 and the label 2.2 ("Live · 2.2 (v30)"), and run33 among the files in the repository.
- run14final expects the guide of 2.2: 33 pictures (the new one shows a drag), the section "Dragging players",
  the entry in Troubleshooting, the table "Version 2.2" in section 18, the changelog line and the footer.
- monkey got the walk through the roster editor and checks the teams being edited, not only the saved ones.
- run15rules: the wider time window described above.
- The page weighs 116 KB compressed (2.1: 111 KB) and 399 KB as a file (2.1: 382 KB); the limit of 125 KB on the
  wire stands.

## Not covered by automation

- **Real fingers on real phones.** The finger in these tests goes through Chrome's touch pipeline, which is what
  Chrome on Android uses. iOS Safari, in-app browsers and the feel of it (is a third of a second the right hold,
  does the phone's own long-press menu stay away, does the page scroll when it should) can only be judged on a
  phone. A preview of this build is there for that before anything goes live.
- Firebase security rules run only on Google's servers. This version does not touch them.
- Real Google sign-in and the QR library from the CDN are outside the sandbox, as before.

## Build v31 · 27 November 2026

**Organizers can join any session, whatever its level range.** The range of a session is for players. Before, an
organizer whose level was outside it (or not set) read "Not for your level" like everyone else. The sizes of the
list and the bench and the opening time count for organizers as before.

Nothing changes in the database rules or in the data. The rules have always let an organizer write any sign-up
(the level check sits in the part for players), so the block for organizers was in the page only.

**36 suites, 1,282 checks, 0 failures.** New suite run34 (36 checks), on the stand-in with the rules that are live:

- **What they see.** An organizer with a level outside the range and one without a level get the usual join card
  ("Join this session", the free spots, the Join button) with one more line: "As an organizer you can join
  anyway." The session cards at the top name the range and do not say "Not for your level". A player outside the
  range, a player without a level and a player inside it see what they saw before.
- **Players are held back as before**, also by the rules when they write past the page.
- **Joining.** The organizer's own entry, written by himself, accepted by the rules and logged as a join. The
  list marks him for organizers as outside the range, like anyone who is on it and outside.
- **Slots count.** With two spots and one bench place: the second organizer is offered the bench and lands on it,
  no spot is made for him. The third finds list and bench full: the button is off, and asking the page anyway
  writes nothing. When someone is taken off the list, people move up in the order they joined, organizer or not.
  An organizer who is off the list and joins again goes to the back of the queue.
- **The opening time counts.** A session that opens in an hour shows an organizer "Not open yet" and the button
  that waits.
- **The session form** says "Organizers can always join" where the range is set, and still lists who is on the
  list but outside the range.
- **Turkish** for both new texts. **A phone on build v30** shows the organizer the old block until it reloads, and
  shows an entry made from the new page like any other. **The demo organizer**, who has no level, joins a demo
  session limited to levels 7 to 10 and lands on the bench because the list is full.

Changed in the older suites, and why:

- run25 and run31 used an organizer without a level to show the warning of a session that is limited to levels.
  That organizer now gets the Join button, which both suites check instead. The warning with the button to the
  level questions (build v29) is shown with a player who went on without a level (run31, two more checks).
- run30 expects v31 and run34 among the files; run14final expects the guide of v31 (one more check).
- The pictures of the guide are unchanged.
