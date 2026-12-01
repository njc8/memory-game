# Lane report: chores-a (phase 5, set A of the new chores)

Task: `docs/PHASE5.md` "Lanes chores-a and chores-b", Set A.
Four new chores on the grey computer, replacing the placeholders: `stamp` (Stamp 8 invoices APPROVED), `calendar` (Accept 6 meeting invites), `policy` (Read and accept the updated policy), `timesheet` (Fill in your timesheet).
Each is real, mouse-only work that takes 10 to 20 seconds and is clearly for nothing.

## Files touched
- `src/office/chores-a.js` - the four factories `makeStamp`, `makeCalendar`, `makePolicy`, `makeTimesheet`, exported as `CHORES_A` (re-exports `TODO_A`, `CHORES_A_NAMES`).
  Each is `(ctx) -> { el, update?, cancel?, destroy? }` plus a few read-only getters the eval uses (`stamped`, `top`, `left`, `reached`, `ticked`, `total`, `shown`, and the key elements).
- `src/office/chores-a-words.js` - every word, and one pure `...Round(round)` per chore: `stampRound`, `calendarRound`, `policyRound`, `timesheetRound`, plus `overlaps`, `money`, `hours`.
- `styles/office-chores-a.css` - every class is `dk-a-`; sizes live here.
- `tests/chores-a-words.test.js` (7 tests), `tests/chores-a.eval.js` (the smoke proof).

## What each chore is
- **stamp**: a stack of 8 invoices (number, supplier, item, amount, due date) and an Approved tray.
  Click the top invoice: a grey APPROVED stamp lands at 3 to 13 degrees (more often anticlockwise), a little off centre, scaling down onto the paper while the sheet dips.
  The invoice then slides onto the pile, a little askew, and the tray brightens.
  A stamped invoice stops taking the pointer at once, so the next click is already on the next invoice and nothing waits.
  The count reads "3 of 8", the tray "3 invoices", and the status line "INV-20438 approved.".
- **calendar**: six invites on the left (title, when, organiser, Accept) and a Mon to Fri, 9 to 17 week on the right, already about 36% grey with meetings accepted long ago.
  Pending invites wait on the week as dashed, faintly hatched outlines, and pointing at a row lights its block.
  Accept fills the block grey from the top down, and the row's last line says "Accepted".
  Weekly weekly overlaps Sync and is drawn over its right part; whichever of the two is accepted second says "Conflicts with: Sync. Accepted." in its row (the last one, for anyone working down the list).
  The week ends about 62% grey.
- **policy**: 25 short numbered clauses (two general, six specific to the round's policy, seventeen general) in a scrolling pane, with "Read n%" at the top right.
  The pane's native scrollbar is hidden and a grey track and thumb are drawn: drag the thumb (`trackPress`) or click the track to page; the wheel scrolls natively.
  The tick box ("I have read and understood this policy") refuses until the end is reached, with "Scroll to the end of the policy first." and a shake; once ticked, Accept turns dark and finishes it.
- **timesheet**: Mon to Fri, two rows (ADMIN-000 General admin, MEET-000 Meetings), row totals, day totals and the week's total.
  An empty cell shows a faint 4.0 under the pointer; a click fills it grey with a small pop, and the row and day totals bump.
  The week total ticks up frame by frame (in `update(dt)`, 16 hours a second) to 40.0.
  Submit refuses before 40.0 ("Your timesheet must total 40.0 hours.") and then says "Submitted for approval.".

## Rounds
`ctx.round` changes the details, never the length:
- stamp: other invoice numbers, suppliers and due dates (a stride through 16 suppliers);
- calendar: the same week turned round by a day per round, other organisers, other dates (the overlap pair is unchanged, so there is never another overlap);
- policy: another of four policies (shared spaces, clean desk, email and calendar, kitchen), version 14 + round, its own date;
- timesheet: another week and period.

## Key decisions
- Clicks play `office:click` only; no new sounds (see the open question below).
- One commit per chore; the words for all four went in first, with their test.
- The stamp's next invoice is clickable at once (`pointer-events: none` on a stamped one) rather than gated on the animation: the rhythm is the player's.
- Calendar names wrap only between words and fade out at the block's right edge (a mask), as desktop calendars do.
  Headless Chrome's `hyphens: auto` hyphenated some words and not others, and `overflow-wrap: anywhere` gave "Plannin g".
- No Decline button in the calendar: it would be a decoy, and the row is cleaner without it.
- After Accept, a calendar row drops its button, and its third line (organiser) becomes "Accepted" or the conflict line, across the whole row.
  A wrapping conflict line in the right-hand column made every row taller (the list rows are `1fr`) and pushed the last row under the status line.
- The policy's tick box keeps its ticked look after Accept (an early version greyed it as if unticked).

## Proof
- `node --test 'tests/*.test.js'`: 1085 pass (7 of them in `tests/chores-a-words.test.js`: no em dash, the four Today lines and how they end, the done lines, and round variation for rounds 0 to 3 of each chore, including that only Sync and Weekly weekly overlap and that the week ends more than 55% grey).
- `tests/chores-a.eval.js` with real input (`__input` presses at the centre of each element's client rect), the director frozen:

| Chore | Clicks | First-timer estimate | Bot | done events |
|---|---|---|---|---|
| stamp | 8 | 10.5 s | 3.3 s | 1 |
| calendar | 6 | 10.4 to 12.1 s (pointer travel differs run to run) | 3.0 s | 1 |
| policy | 3 (thumb drag, tick, Accept) | 10.2 s | 3.5 s | 1 |
| timesheet | 11 | 11.8 s | 4.5 s | 1 |

  The estimate model is in the eval: 2.5 s to look the window over; per click 0.45 s if the pointer stays put, 0.8 s within 150 px, 1.05 s further.
  Then per chore: watching each stamp land (0.5 s an invoice); reading each invite and seeing its block fill (0.8 s); for the policy, wheel scrolling (100 px a notch, a notch every 0.2 s) plus 3 s skimming.
  It also checks the refusals (the tick box before the end, Submit before 40.0), the track click paging down, and that clicks after a chore is done never emit a second `desktop:task {done: true}`.
- Final run: every check passes, no page errors, boot 789 ms, 61 fps.
- Screenshots: `/private/tmp/claude-501/gallery-chores-a5/final/` (the final run, on the monitor in the real room), `run3/`, and `run4/` (the page drawn flat, larger, while lane errand's `officeWorld.js` was half-written and the room fell back to its stub).

## Dead ends
- A first estimate model treated clicks on the same spot as 0.45 s with no watching time, which gave 8.5 s for the stamp; a first-timer watches each stamp land.
- `hyphens: auto` for calendar block names (inconsistent in headless Chrome).

## Gotchas
- `ctx.play(name)` passes only a name, so a sound's options (such as `office:page`'s `kind`) cannot be chosen from a chore.
- The screen stops `wheel` from propagating but does not prevent it, so a scrollable element on the page scrolls natively; there is no `__input` wheel action, so the eval proves scrolling with the thumb drag and the track click.
- Committing one chore at a time from a shared file: the intermediate versions were written out, committed by path, then the final files restored.
- Another lane's half-written file can make the boot fall back to a stub (`[boot] lane O`), which flattens the page onto the whole view; that is not this lane's error.

## Open question
The spec gives the stamp "a dull thunk", but there is no such sound, and `docs/STORY.md` says the only office sounds are the hum, the keys, the mouse and the chime.
The stamp plays `office:click` for now; if a thunk is wanted, it needs a new `office:stamp` one-shot in `src/audio/office-sfx.js` (lane errand's file now), and then one line here.

## Useful for
- future work touching: `src/office/chores-a*.js`, any new task window on the grey computer (a scrollable pane with a drawn scrollbar, a grid of clickable cells, a stack that moves onto a pile), and evals that drive the desktop with real input (`tests/chores-a.eval.js`'s `chore()` runner and estimate model).
