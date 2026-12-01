# Lane report: chores-b (phase 5, the new chores set B)

Task: `docs/PHASE5.md` "Lanes chores-a and chores-b", Set B.
Replace the four placeholders in `src/office/chores-b.js` with real chores: `survey`, `compress`, `notifications`, `training`.

## Files touched
- `src/office/chores-b.js` - the four factories (`makeSurvey`, `makeCompress`, `makeNotifications`, `makeTraining`), exported as `CHORES_B`; re-exports `TODO_B` and `CHORES_B_NAMES`.
  Each returns `{el, update?, destroy}` plus a few read-only getters the eval uses (`page`, `rows`, `go`; `size`, `busy`, `buttons`; `left`, `cards`; `slide`, `ready`, `answers`, `right`, `next`).
- `src/office/chores-b-words.js` - every word, pure: `surveyRound(r)`, `compressRound(r)`, `notesRound(r)`, `trainRound(r)` and the flat lines.
- `styles/office-chores-b.css` - every class `dk-b-`, built on office.css's `--dk-*` greys and `dk-` classes.
- `tests/chores-b-words.test.js` (6 tests), `tests/chores-b.eval.js` (59 checks in the real office).

## What each chore is
- **survey** (480 x 440): "Staff satisfaction survey", page 1 of 2 with five statements and a 1 to 5 scale each, Next; page 2 with three, Submit; "Thank you. Your responses have been recorded."
  Next with a statement unanswered stays put, shades the missing rows and says "Please answer every statement to continue.".
  10 clicks.
- **compress** (480 x 295): a New Message to Finance with `Q3_report_FINAL.pdf`.
  Send refuses ("Attachments must be under 2 MB.", the card shakes), also at exactly 2.00 MB.
  Each Compress runs a 0.7 s bar along the foot of the attachment card while the size counts down, then says "Compressed. Saved 0.37 MB." (less every time); the thumbnail gets blurrier and flatter each pass.
  4.82, 3.91, 3.20, 2.64, 2.27, 2.06, 2.01, 2.00, 1.99, then "Under 2 MB. Ready to send.", Send: "Sent.". 10 clicks.
- **notifications** (296 wide, top right of the app area, beside the desktop icons): five toasts shown, the rest as a stack under the fifth and "+ 5 more" under it.
  The x clears a toast (it slides off right, the ones under close up, the next comes out of the stack).
  A click on the toast body clears nothing: it nudges and its x pulses.
  After the tenth, a 0.6 s beat, then "You have cleared all notifications." arrives and needs clearing too; done: "No new notifications." in the corner. 11 clicks.
- **training** (490 x 360): "Learning Hub", "Module 7 of 31: Email etiquette (refresher)", five slides (heading, two bullets, a faint mail picture in the corner) with a six-step progress track.
  Next is greyed out for 1.5 s with a countdown ring beside it; clicking it early shakes the ring.
  Then one question with three answers (the foot says "Choose one answer."); a wrong one shakes, strikes through and says "Incorrect. Try again."; the right one: "Module complete. Module 8 is now available." and "Module 7 will be assigned again next quarter.". 6 clicks.

Rounds (`ctx.round`) change statements, recipient and file name (`_v2`, `_v3`, `_v4_USE_THIS`), the starting size (the tail is always 2.06, 2.01, 2.00, 1.99), which ten notifications, which five slides and which question (the right answer moves); never the number of clicks.

## Key decisions
- **Timers run on `update(dt)`**: the compress bar, the training's 1.5 s, the toast slide-out and the beat before the last toast.
  They stop with the game.
  Only the status line's own 2.6 s clear (desktop-kit's `statusLine`) is a `setTimeout`, and it is cosmetic.
- **The notification x acts on `pointerdown`**, and the cards under a cleared one close up at once (the leaving card is taken out of the flow and FLIP-animated).
  With `click` and a close-up after the slide-out, 9 of 20 quick clicks were lost in the first run: the card moved between press and release, so the click landed on the list.
  A real player clicking the same top-right x again and again would have hit the same thing.
- **The notifications are not a window**: an element placed with `justify-self: end; align-self: start` in `.dk-apps`, so they sit in the screen's corner like toasts.
  The desktop's `is-opening` pop is `.dk-win` only, so the toasts slide in themselves; `.dk-b-notes.is-leaving` has its own fade for when the task goes.
- **Next in training is never really `disabled`**: it is `.is-off` with `aria-disabled`, so an early click still gets a sound and the ring's shake.
- **Done states drop what is dead**: the survey's legend and Submit, the training's foot.
- No key handling at all (no `key(e)`): every chore is mouse only. Nothing follows the pointer, so nothing needs `trackPress`.

## Dead ends
- The survey at 420 px clipped its fifth statement by 24 px; it is 440 with 48 px rows.
- The training's slide picture positioned itself against the slide, not the stage: the slide's entrance animation is a transform, which makes the slide the containing block. The slide fills the stage now.
- A hidden progress bar inside the attachment card left an empty band; it is absolutely placed along the card's foot.
- Striking through "Limit 2 MB" once under it read as "no limit any more"; removed.
- Long training bullets (about 20 words a slide) put a reader near 25 s; they are about 7 words each now.

## Gotchas
- The grey check in the eval allows a channel spread of 18: the OS's own greys are cool ones (`--dk-accent` #4d535b, its hover #5b616a has a spread of 15).
- Read a filter that has a CSS transition from the inline style, not `getComputedStyle` (it reports the in-between value).
- With the director frozen (as the eval does), lane pace's work line still shows the task that was up when it froze; that is the freeze, not a bug.
- In a zsh shell `$P` with several paths is one word: spell commit paths out.

## Proof
- `node --test 'tests/*.test.js'`: 1085 pass, 0 fail (6 of them `tests/chores-b-words.test.js`: no em dash in any string over rounds 0 to 7, every Today line through `todoLine`, compress sizes strictly falling with shrinking savings and only the last under 2 MB, round variation for rounds 0 to 3).
- `node tests/smoke.mjs --lane chores-b5 --port 8143 --eval tests/chores-b.eval.js`: 59 PASS, 0 FAIL, no page errors, boot 702 ms, 61 fps.
  Each chore done with real clicks at the centre of each element on the monitor; `desktop:task {done: true}` exactly once each; grey only, nothing clipped, fits the 510 x 476 app area (before and after done); every click landed on what it aimed at.

| Chore | Clicks needed | Chore's own waits | Bot's time | First-timer estimate |
|---|---|---|---|---|
| survey | 10 | 0 s | 2.5 s | 13 s |
| compress | 10 | 8 x 0.7 s | 7.0 s | 13.8 s |
| notifications | 11 | 0.6 s | 6.4 s | 14 s |
| training | 6 | 5 x 1.5 s (about 6.5 s left after the clicks) | 8.9 s | 17.5 s |

The estimate: 3 s to take in the window, then about 1 s per click, or the chore's own wait plus 0.4 s when that is longer; training adds 4 s to read the question.
- Screenshots: `/private/tmp/claude-501/gallery-chores-b5/final/` (`<chore>-1-half`, `-2-...`, `-3-done`, each at the real size on the monitor and `-close`).

## Useful for
- future work touching: `src/office/chores-b*.js`, `styles/office-chores-b.css`, any desktop task with a timer (do it on `update(dt)`), toasts or anything else on the desktop that is not a window, and evals that click DOM on the fitted page (`tests/chores-b.eval.js` has `click`, `colours`, `clipped`, `fits` and the close-up `shots`).
