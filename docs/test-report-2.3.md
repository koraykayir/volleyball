# Test report · Version 2.3 (build v32) · 27 November 2026

Version 2.3 brings one thing: **cash face to face** as a second way to settle the fee.

- Organizers have a **cash** box next to the **paid** box in the list ("will be paid cash face to face").
- Players can tick **"I will pay cash face to face"** on their own card. That is a request: an organizer approves
  or declines it, in the list or in Payments.
- **"Generate roster" takes who has paid and who is down for cash with an organizer's okay.** A request that
  nobody approved counts as little as "I've paid" without the organizer's tick. Everyone can still be put in by
  hand.
- A row shows **one answer**: with "cash" ticked the "paid" box is hidden, with "paid" ticked the "cash" box is
  hidden, and taking the tick off brings both back.

It was built and tested while version 2.2 (build v31) was live; nothing was published during that time.

**The database rules get one addition** (rules of 27 November 2026): a player may set, and take back, the
request on the own sign-up, with a line in the activity log. The approval, the "no" and the organizer's own tick
are written by organizers, which the rules have always allowed. Existing data is not touched: opening the new
page writes nothing, and a sign-up without the new fields simply shows both boxes empty.

All suites run in Chromium (Playwright) against the page source, with the in-memory stand-in for Firebase
(Firestore + Auth) that enforces a JavaScript port of `firestore.rules`, including Firestore's limits of 10 rule
look-ups per write and 20 per batch.

## Result

**37 suites, 1,370 checks, 0 failures.**

| Suite | Covers | Checks |
|---|---|---|
| run2rules, run4rules … run13rules, run15rules | everything of version 1.0 with the rules enforced: accounts, list order, unique names, opening time and countdown, account page, leave requests and activity log, bench, roster counts and courts, organizer-only data, feedback, "I've paid", record, announcement, one full week | 348 |
| run16, run17, run18 | registration flow, names with Turkish letters, edge inputs; pages and rules of different versions together | 173 |
| run19 … run23 | update check and two devices, bulk actions, typing in the session form, deleting a session, Google Maps link | 93 |
| run24, run25 | levels 1 to 10 on the Players page, conversion of the old 1 to 5 picks; level range per session, warnings, refusal by the rules | 117 |
| run26 | several open sessions: cards as tabs, states, per-session features, played, Previous sessions, reopen; the card of a single session | 79 |
| run27, gen-check | rules between players; the generator against exhaustive search on 1,500 random cases | 51 |
| run28 | going live on existing data: nothing lost, nothing rewritten | 54 |
| run29 | two organizers at the same moment, failing writes, states by the clock, markup in names, 320 px, dark mode, six sessions, full-size rosters | 33 |
| run30 | the built files: live page = source + config line, version files (v32, 2.3), the rules file (the new part is the "I've paid" part letter for letter with another field name; the approval appears nowhere in the rules), guide pictures, the suites and the translation tooling in the repository are the ones that ran, the same Turkish dictionary in both pages, nothing private in the repository, the live build booting against the stand-in | 16 |
| run31 | the level questions | 90 |
| run32 | Turkish: static checks, the toggle, a walk through 58 screens in both languages (the screens of cash face to face among them) | 53 |
| run33 | drag and drop in the roster editor | 91 |
| run34 | organizers and the level range of a session | 36 |
| **run35** (new) | cash face to face, see below | 79 |
| monkey | random walks through the demo page as organizer and as player, and a walk that stays in the roster editor (2 seeds each): no error, never blank, data and teams well-formed afterwards. The cash boxes and buttons are among what gets tapped; afterwards every cash mark is a yes or a no and nobody is down for cash with a request still open | 14 |
| run3final, run14final, explore | roster algorithm (17), organizer guide (19), layout and page weight (7) | 43 |

## Rules first: the live page on the new rules

The rules are published before the page. In between, the page that is live (2.2, build v31) runs on the new
rules. That state was rehearsed: the suites of build v31 as they are in the repository, pointed at the page of
that commit, with the new rules as the default of the port.

**29 suites, 1,159 checks, 0 failures.** (Left out: the suites that only use the demo page, where no rules are
involved, and the checks of the built files.) The addition to the rules can only allow more, never less: one more
alternative in what a player may change on the own sign-up, two more kinds of log line.

## Cash face to face (run35)

One organizer and ten players on the stand-in, with the rules of this build. Nine players are on the list of a
session for 12 (fee 8 €): four have paid, five have not.

**Existing data.** The nine sign-ups carry none of the new fields. Opening the new page as organizer and as
players changes none of them and writes no log line.

**The player's card**

- Not paid: "Pay 8 € to Gürkan" and two ticks, "I've paid" and "I will pay cash face to face".
- Ticking "I will pay cash face to face" stores the request with the server's time and nothing else (not
  approved, not paid), logs it as the player's, and says "Noted. An organizer has to approve it." The card then
  reads "Cash face to face? waiting for an organizer to approve" and offers one thing: "No cash after all, take
  it back". Taking it back removes the request, logs that, and brings both ticks back.
- Approved: the player is told at once ("Cash face to face is approved. Bring the money to the session.") and the
  card says "Cash face to face · approved". "I've paid" stays possible, for someone who transfers after all.
- Declined: "Cash face to face was not approved. Please pay ahead.", as a message and as a line that stays on
  the card. The player can ask again (the line goes) or tick "I've paid" (the line is not shown next to "Paid?
  waiting…").
- The mark taken away again by an organizer: "Your cash mark was removed. Please pay ahead.", and the card is
  back at "Pay 8 € to Gürkan" with both ticks. An older "no" does not come back.

**The organizer's list and Payments**

- A request shows under the name, "Wants to pay cash face to face." with Approve and Decline, and as a banner in
  Payments with "Approve it" / "Approve all N". Until it is answered the person counts as unpaid everywhere.
- Approve sets the cash mark and clears the request; logged as "Gürkan approved cash face to face for Eve".
  Decline clears the request and keeps the time of the "no"; logged. The organizer's own tick without a request
  is logged as "marked … as paying cash face to face", its removal as "removed the cash mark". A tick on someone
  who asked is the approval.
- **One answer per row.** Cash set: only the "cash" box, ticked. Paid set: only the "paid" box, ticked. Neither:
  both, empty. Cash turns into paid by taking the cash tick off and ticking paid; unticking paid shows both
  again.
- Someone down for cash who ticks "I've paid": the row shows "says paid" next to the cash box, and "Confirm" in
  Payments marks paid. Paid counts from then on; the cash mark stays underneath, so unticking paid later brings
  the person back to "cash".
- **"Mark everyone paid"** takes the people down for cash along. Unticking paid for one of them afterwards shows
  the cash box again, ticked.
- Payments: "· cash face to face: 1" in the totals, "Cash face to face: Eve" as a line of its own, and the
  reminder for WhatsApp names only those who still have to pay ahead.
- Someone the organizer added by hand gets the cash box like everyone else.
- **Many requests at once:** seven people ask, "Approve all 7" approves and logs all seven. They are written in
  two batches (five and two), like "Mark everyone paid", so the look-up limits of the rules are kept.
- **Leaving and joining again:** someone down for cash who is let go disappears from Payments; after joining
  again (at the back of the queue) the organizer's okay is still there, the way a paid mark stays.

**What the rules refuse a player** (written past the page): approving oneself; a request together with the
approval or with "paid"; a request with a time of one's own; an organizer's "no"; a request on somebody else's
sign-up; a log line "wants to pay cash" without the request. The plain request and taking it back are accepted.

**The roster**

- Before generating: "4 paid and 4 cash face to face of 10 signed up · not paid yet: Hal, Ida." and, while
  choosing the courts, "(8 paid or cash so far)".
- "Generate teams" takes the four who paid and the four an organizer approved for cash, nobody else. Hal ("says
  paid", not confirmed) and Ida (asked for cash, not approved) stay under "Not in the roster", dashed, "· not
  paid". In the teams the cash people carry "· cash" and are not dashed; the hint explains it.
- By hand the organizer still puts anyone in (dashed, "Not paid"). "Regenerate" is automatic again and leaves
  that player out.
- The preview and the saved roster show plain names: players read nothing about money in the roster.
- Teams of a played session ("Edit teams", "Regenerate" under Previous sessions) are made the same way.

**After the game.** "Mark as played" keeps who was down for cash and had not paid in the session's summary. Under
Previous sessions organizers see "cash" next to those names; ticking "paid" there marks paid and the label goes.
"Reopen this session" brings the list back with the same marks: cash alone, paid alone, or both boxes with a
request that is still to decide.

**Also**

- The activity log names every step in words, in English and in Turkish.
- Turkish for all new texts ("Elden nakit ödeyeceğim", "nakit" above "ödedi", "Onayla" / "Reddet").
- 320 px wide: the list is not wider than the phone, every box and button stays inside its row, and the long
  waiting text on the player's card wraps inside the card.
- **A phone that is still on build v31** next to all this works as before. It knows nothing of cash: a person
  down for cash reads "Pay 8 € to Gürkan" there, and "I've paid" from that page is accepted by the new rules and
  leaves the cash mark alone.
- **The new page with the rules that are live today** (in case the page were published before the rules): a
  player's request is refused with "Firebase refused this. The security rules may be out of date; tell the
  organizer.", nothing is written, the tick is empty again. "I've paid" works as before, and the organizer's
  cash box works already.
- **The demo page:** the demo organizer ticks cash and the generated teams grow by that player; a new demo player
  asks for cash and, as demo organizer, approves the own request.

## Found and fixed on the way

1. **The waiting text ran out of the card on a 320 px phone** ("Cash face to face? waiting for an organizer to
   approve" is longer than any status text before it). The two cash texts on the card may now wrap. A check for
   it was added first and failed before the fix.
2. **"Not approved" stood next to "Paid? waiting…"** when a player ticked "I've paid" after a declined request.
   The line is only shown while neither is open.
3. **An old "no" could come back.** Declined, asked again, approved, mark taken away later: the card showed "was
   not approved" from the first round. An approval now clears the earlier "no".
4. **The "cash" label under Previous sessions pushed the paid and no-show boxes to a second line.** It now sits
   next to the name, and the boxes stay in their column.
5. **One box at a time** came in during the build (Koray, 27 Nov 19:00): the first version showed the "paid" box
   next to a ticked "cash" box. The checks on what a row shows were rewritten for it.
6. The message for a request that the rules refuse first claimed to know why ("the page is newer than the
   database rules"). The same refusal can have other causes, so the page now uses the existing, more careful
   wording ("may be out of date").

## Changed in the older suites, and why

- run30 expects build v32 and the label 2.3 ("Live · 2.3 (v32)"), run35 among the files in the repository and
  rules generation v32 as the default of the port. Two new checks read the rules file: the new part is the "I've
  paid" part with another field name and nothing else, its log lines are there, and neither the approval nor the
  "no" appears anywhere in the rules.
- run14final expects the guide of 2.3: 36 pictures (three new ones), the section "Cash face to face" under
  Payments, who the roster takes, the two entries in Troubleshooting, the table "Version 2.3" in section 18, the
  changelog line, status line and footer.
- run32 walks four more screens (58): the player's card while waiting, declined and approved, and the request as
  an organizer sees it; one player stays marked for cash, so Payments, the roster editor and Previous sessions
  are read with their cash texts in both languages. Six more checks.
- monkey checks the cash marks after every walk.
- Every other suite ran unchanged, on a page whose list rows gained a second box. Rows of people who have paid
  look as before; rows of people who have not are 2 px wider on the right and keep their height.
- Guide pictures: the ones that show the organizer's list, Payments, the roster editor, the player's card,
  Previous sessions and the activity log were taken again; three are new.
- The page weighs 119 KB compressed (2.2: 116 KB) and 411 KB as a file (2.2: 399 KB); the limit of 125 KB on
  the wire stands.

## Not covered by automation

- **Firebase security rules run only on Google's servers.** The port used here mirrors them by hand. For this
  version the new part of the real file is the "I've paid" part, which has been live since 1.0, with another
  field name (run30 compares the two letter for letter). The proof on the real system is a player ticking "I
  will pay cash face to face" after the rules are published: it has to be stored, and an organizer has to see
  the request.
- **Real phones.** How the two boxes sit under a thumb can only be judged on a phone. A preview of this build is
  there for that before anything goes live.
- Real Google sign-in and the QR library from the CDN are outside the sandbox, as before.

---

# Build v33 (28 November 2026): saving teams

**What happened.** On the day of a session Koray tapped "Save teams" and the page answered "Function
WriteBatch.update() called with invalid data. Nested arrays are not supported (found in document
sessions/2026-11-28)". Nothing was written.

**Why.** The page keeps teams as a list of lists of names and sent that to the database as it was. Firestore
stores no list directly inside a list, and the SDK refuses such data at the call, before anything is sent. That
has been so in every build since the page moved to Firebase. Generating, editing, sharing and exporting all work
from the draft on the organizer's device, which is why nothing looked wrong until the saved result was needed.

**Why no suite saw it.** Every suite runs against a stand-in for Firebase. The stand-in enforced the security
rules but took data of any shape. The earlier reports name the security rules as the part only Google's servers
can prove. The SDK's own checks on the data were not on that list, and they should have been tested here.

## What changed

- **The page.** At the edge of the Firebase backend, teams are stored as a list of maps, each with its players
  (`{ teams: [{ p: [names] }, …], b, c }`), and read back into the form the page works with. How teams are made,
  edited, shown and exported is untouched. A save that fails no longer shows "Already saved" next to the error.
- **The stand-in.** It now refuses, at the call and in the SDK's words, what the SDK refuses: a list inside a
  list, `undefined`, values that are not plain data, `serverTimestamp()` inside a list, `delete()` in the wrong
  place. What a suite seeds is checked the same way, so a suite cannot start from data the database could not hold.
- **Compared with the real SDK.** `firebase` 10.12.2 from npm, the version the page loads, used offline (a batch
  checks its data without sending anything). It refuses the old form with the exact message from the live page and
  accepts the new one. Before build v33 went live this was compared by hand on 22 kinds of data. Since then the
  comparison is part of run36: 3,000 generated shapes (lists, maps, odd field names, undefined, functions, the
  special values; set, merge and update), and the stand-in and the SDK give the same verdict and the same words
  every time. Getting there took three corrections of the stand-in, all in refusals this page never triggers: the
  wording for `delete()` inside a list, `delete()` deeper down in a merge (the SDK accepts it), and the rules for
  field names and for paths in `update()`. One thing the stand-in does not model, a dotted path in `update()`; it
  refuses that with a message of its own.

## What the stricter stand-in found

All suites were run again on it. **Apart from the save of teams, no write of the page was refused.** Three suites
had to change, because they seeded or expected stored teams in the old form, which the database could never have
held:

- run26 and run28 seed their played sessions with teams in the stored form.
- run33 reads what is stored in the new form. Its check that a page of an older build shows the saved teams was
  turned around: such a page keeps working and shows no teams until it has reloaded.

## Result

**38 suites, 1,399 checks, 0 failures** when build v33 went live (run36 was new with 26 checks; run30 had two
more, run14final one more). With the comparison against the real SDK added to run36 afterwards (three more checks,
no change to the page): **38 suites, 1,402 checks, 0 failures.**

In that second complete run one check of run30 failed on its own expectation (it looks for a line of the stand-in's
source, in which a name had changed). It was corrected and run30 was run again.

In the complete run one check of run14final failed on its own expectation: it still looked for the heading "Version 2.3
(build v32)" in the guide, which now reads "builds v32 and v33". The expectation was corrected, and run14final and
run30 were run again on the same page.

## run36: saving teams on a database as strict as Firestore

- **The stand-in's own checks** (7): the old form is refused in the words Koray saw; the new form and deeper
  mixes of maps and lists are accepted; the other refusals carry the SDK's wording; seeds are checked; the checks
  can be switched off on purpose.
- **The real SDK** (3, added after going live): it refuses the teams as build v32 sent them and accepts them as
  this build sends them; on 3,000 generated shapes it and the stand-in agree in every verdict, and in every word
  of every refusal.
- **Build v32, reproduced** (2): "Generate teams" works, "Save teams" is refused with the message from the live
  page, nothing is written, players see no teams, and the draft is still there to share.
- **This build** (14): generate, preview, save: no red box, "Teams saved", the button reads "Saved". The session
  holds the teams as a list of maps in the order of the editor, with bench and courts, and no list inside a list
  anywhere in the document. The save is logged. A player sees the final roster. Two players swapped by hand and
  saved again: stored teams and the player's page follow. A device of the organizer without the draft opens the
  saved teams from the database, and they count as saved there. A draft that was not saved yet is saved by "Mark
  as played". Previous sessions shows the teams, for the organizer and for a player, also those of a session
  seeded in the stored form. "Edit teams" of a played session saves in the same form. "Reopen this session"
  brings the teams back as the final roster. At the end no document of the database holds a list inside a list.
- **A save that fails for another reason** (2): a red box says so, nothing claims "Already saved" or "Teams
  saved", nothing is stored, and the next tap saves.
- **A phone still on build v32** (1) while teams are saved the new way: keeps working, shows no teams until it
  reloads, no error.

## Not covered by automation

The real database is still only reached by the live page. The proof on the real system is "Save teams" there:
"Teams saved", and the final roster on a player's phone.
