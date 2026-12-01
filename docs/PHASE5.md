# Phase 5: the weight of the work, your own house, and parkour

Direction from Nolan after playing phase 4, decided in detail by the orchestrator.
`docs/STORY.md` is updated to match (the opening, the work, chapter 3, pacing); read it as the spec, then this page for who builds what.
Rules: `docs/lanes/README.md` (git protocol, testing, quality bar) and `docs/ARCHITECTURE.md`, with the differences below.

## What changes, and why

1. **The office is a metaphor, not a job.**
   It stands for working hard and never playing at all.
   Nothing in the game says how long you have been there: the opening lines are now "There is always one more thing to finish first." and "I can't remember the last time I played.", and the menu bar has no day counter.
   (Both are already done on `phase5`.)
2. **Memory Game is an escape from the work, so the work has to weigh something.**
   Today every office stretch has a longest time after which its arrival starts anyway, so a player can do no work at all and still be pulled into the game.
   From now on **nothing progresses until you do the work**: each stretch asks for a number of finished tasks, and only then does Memory Game arrive.
   A plain grey line on screen always says what the work is right now.
3. **More work, and more kinds of it.**
   Eight new chores join the round (stamping invoices, accepting meetings, a policy to scroll through, a timesheet, a survey, compressing an attachment, clearing notifications, mandatory training).
   Each is clearly work and clearly meaningless, and takes 10 to 20 seconds.
4. **The printer and the shredder work as errands you can actually do.**
   Today the printer says "Paper jam" while it is the errand, there is never a page to shred, and an arrival can cut an errand off half way.
5. **No old house.**
   The ruined cabin and its sketched blocks are gone.
   Chapter 3 asks you to build a little house of your own and light it, with light help if you get lost.
6. **A third mode: Parkour.**
   A timed climb to the top of a painted course, with checkpoints and a prize at the summit.

## Worktrees and lanes

Three branches off `phase5`, one worktree each, under `.claude/worktrees/`:

| Worktree / branch | Lanes (agents) | Feature |
|---|---|---|
| `phase5-office` | pace, chores-a, chores-b, errand | the office stretches, the work line, the new chores, the errands |
| `phase5-house` | house | chapter 3 without the old house |
| `phase5-parkour` | parkour | the parkour mode |

The four office lanes share one worktree: edit only your own files and commit only your own paths (`git commit -m "..." -- <your paths>`), as in `docs/lanes/README.md`.
The house and parkour lanes are alone in their worktrees.
`phase5-office` and `phase5-house` both change `src/story/story.js`, `src/story/chapters.js` and `tests/story-engine.test.js`, in different parts (listed per lane below); stay inside your part so the orchestrator's merge is clean.

Differences from `docs/lanes/README.md`:

- Lane reports go to `.claude/lane-reports/<lane>-p5.md` (lanes: `pace`, `chores-a`, `chores-b`, `errand`, `house`, `parkour`).
- Screenshots and scratch output go under `/private/tmp/claude-501/gallery-<lane>5/`.
- Ports for `node tests/smoke.mjs --lane <lane>5 --port <port>`: pace 8141, chores-a 8142, chores-b 8143, errand 8144, house 8145, parkour 8146.
- Headless Chrome only through `node tests/smoke.mjs`, one run at a time per lane, and no more runs than you need: a person is using this Mac.
  On battery, Low Power Mode caps Chrome at about 30 fps; a reading near 30 is that cap, not your code.
- Commit messages: an imperative subject that says why, no "WIP", and no co-author, agent-name or "Generated with" lines of any kind.
- Never use the em dash in code, comments, words or docs.
- Multiplayer must keep working exactly as now.
- `tests/e2e-story2.eval.js` (the whole story) belongs to the integration pass that follows, not to any lane: prove your own work with your own new eval files.

## Lane pace: the office stretches and the work line

**Owns:** `src/story/story.js` (only the office part: the office floor section with `used()`, the opening, the office stretch, the five ways the window comes back, `waitForPlay`, the `desktop:task` and `office:use` listeners, and the resets in `begin()`), `src/story/chapters.js` (only each chapter's `office` field and the office numbers in `STORY`: `reach`, `opening`, `sayHold`, `sit`, `chairPath`, `wantAfter`, `autoPlay`, and new ones of yours), `src/story/arrivals.js`, `src/story/office-words.js`, `src/ui/office-ui.js`, `styles/office-story.css`, `tests/story-engine.test.js` (office tests only), `tests/story-arrivals.test.js`, `tests/office-words.test.js`, `tests/story-chapters.test.js` (office fields only), new `tests/pace-*`.

**Work gates every arrival.** Each stretch's `office` config gets `work`: the number of tasks you must finish in this stretch (a `desktop:task {name, done: true}`, errands included) before its arrival can begin.
Remove every timeout that starts an arrival without the work (`max`, `seated`, `wait`, `wantAt`, `errandBy`, and the like).
Once the work is done the arrival plays by itself as now; inside an arrival nothing waits on the player except Play, which still pulls you in after `STORY.autoPlay` seconds.

| Stretch | Work first | Then | The arrival starts |
|---|---|---|---|
| 1 | 3 tasks | the movement break (`desktop.showBreak()`) | when you reach the water cooler or use it (no "comes for you in the chair" fallback) |
| 2 | 2 tasks | `'print'`, with `errand.haunted = true` | when you reach the printer or use it (`errand:haunt`); the work line asks you to click Print first, but the walk is what counts |
| 3 | 3 tasks, the first two the ordinary print and shred errand (line up `'print'` at the start of the stretch) | `'sheet'` | `into` seconds after the spreadsheet is on screen with you seated |
| 4 | 3 tasks | `'sync'` | `into` seconds after the Sync bar is on screen with you seated |
| 5 | 2 tasks | nothing | a short beat after the last task (the morning) |

- These numbers live in `chapters.js` and are meant to be tuned; keep them in one place.
- The round of ordinary tasks is the desktop's own (`desktop-words.js` `TASKS`); after a task finishes the desktop brings the next one by itself.
  `'sheet'` and `'sync'` are no longer in the round: ask for them by name (`desktop.nextTask('sheet')`), and the round carries on where it was afterwards.
- A staged task (`sheet`, `sync`) is lined up only once the work is done and you are seated; if you are on your feet the work line asks you to sit down.
- A save resumes at the start of the current chapter's stretch with its work count at zero.
- Keep the debug hooks (`debug.office()` ends the stretch at once, work or not; `play()`, `goal()`, `skip()`, `goto()`, `hurry()`): the evals drive the story with them.

**The work line.** A new method on the office UI, `officeUi.work(text, {pulse})` (`text` '' hides it), shown at the top centre of the view in the office's grey system type, only in the office layer, never during the opening, an arrival, a dive or the island.
The director decides the text every frame (cheap: only touch the DOM on a change):

| Situation | The line |
|---|---|
| seated, a task on the computer | `Work: ` and that task's line from the desktop's Today list (`desktop-words.js` `todoLine(name, round)`), e.g. "Work: Stamp 8 invoices APPROVED." |
| an errand needs the room | `game.office.errand.prompt` (see lane errand), e.g. "Collect the report from the printer (back wall)." |
| the movement break is up | seated: "Stand up (W A S D) and walk to the water cooler."; standing: "Walk to the water cooler." |
| on your feet with nothing to do in the room | "Sit back down: click your chair." |
| a staged task is due and you are standing | "Sit back down: click your chair." |

- When no work has been finished for 25 seconds while the line shows, it pulses gently (like the island's step line), and stops when a task is done.
- No count and no progress bar: the work line says what to do now, and the work never visibly ends.
- Words in `office-words.js` (a node test checks them: no em dash, plain, first-person or flat system voice).

**Errands through the errand module.** `used(e)` first asks `game.office.errand.use(e)`; when it returns true the errand took the click and the director shows no flat line (and still counts a reach for arrivals).
Remove the director's own `finishTask('print' | 'shred')` calls from `used()`.
Arrival 2 (`arrivals.js` `printer`) calls `errand.reset()` as it starts; `begin()` and `cancel()` call `errand.reset()`; set `errand.haunted` only while stretch 2's print errand is up.
Wire this in your first commit, so lane errand can test the real path.

**Done:** unit tests green (`node --test 'tests/*.test.js'`), a new `tests/pace.eval.js` that plays stretches 1 and 2 with real input (the work done through each task's own clicks or `desktop.debug.finish()`, the walk to the cooler, Print clicked, the walk to the printer) and proves no arrival starts before its work is done, even after 3 minutes of idling, screenshots of the work line in each situation, and the lane report.

## Lanes chores-a and chores-b: eight new chores

**chores-a owns:** `src/office/chores-a.js`, `src/office/chores-a-words.js`, `styles/office-chores-a.css`, new `tests/chores-a*`.
**chores-b owns:** the same with `b`.
They plug in already: `desktop-tasks.js` `makeTask()` finds `CHORES_A[name]` and `CHORES_B[name]`, `todoLine()` falls back to `TODO_A` / `TODO_B`, both stylesheets are linked, and the round in `desktop-words.js` `TASKS` already holds the eight names.
Replace the placeholders; do not edit any other file (ask the orchestrator if you must).

Rules for every chore:

- A factory `(ctx) -> { el, update?(dt), key?(e), cancel?(), destroy?() }`, exactly like `desktop-tasks.js`'s tasks.
  `ctx` is `{ round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }`.
- Build windows with `src/office/desktop-kit.js` (`osWindow`, `statusLine`, `shake`, `localRect`, `wait`) and the existing `dk-` classes in `styles/office.css`; new classes get a `dk-a-` or `dk-b-` prefix.
- Every input handler checks `ctx.inputOK()` first.
  Clicks play `ctx.play('office:click')`; typed digits `ctx.play('office:key')` (the desktop already clicks a key for every keydown at the desk).
- **Mouse only**, or digit keys through `key(e)`.
  W, A, S, D and Space always stand you up at the desk, so no chore may need letters or Space; a text field would not get them.
- Any press that follows the pointer (a drag, a scrollbar) uses `trackPress` from `src/ui/press.js` (it ends exactly once however the press ends).
- Call `ctx.done(message)` exactly once, when the chore is finished; the message is the flat word the desktop shows ("Saved." comes from the desktop itself).
- 10 to 20 seconds for a first-time player, never more; nothing clever, nothing that can go wrong for long.
- `ctx.round` (0, 1, 2 ...) changes the details the next time the chore comes round (other invoice numbers, other meetings), never the length.
- Grey only: no colour anywhere until an arrival puts it there. The cursor is grey.
- The voice of `desktop-words.js`: dry, specific, slightly too real, the software very sure it matters, no punchlines, no em dashes.
- It must fit the desktop's app area at the page's fixed size (look at `.dk-win` and the existing task sizes in `styles/office.css`, and at a screenshot of the computer).

**Set A (chores-a):**

| Name | Today line | What you do |
|---|---|---|
| `stamp` | Stamp 8 invoices APPROVED | A stack of invoices (number, supplier, amount, due date). Click the invoice on top: a grey APPROVED stamp lands at a slightly different angle each time with a dull thunk, and the invoice slides onto the Approved pile. A count "3 of 8". |
| `calendar` | Accept 6 meeting invites | A week view, Monday to Friday, and a list of six invites ("Sync", "Pre-sync", "Sync about the sync", "Quick catch-up", "Alignment", "Weekly weekly", with organisers and times). Accept each: its block fills in grey on the week. The last one overlaps another meeting: "Conflicts with: Sync. Accepted." By the end the week is mostly grey. |
| `policy` | Read and accept the updated policy | A long policy (about 25 short numbered clauses, flat and procedural) in a scrolling pane. The tick box "I have read and understood this policy" stays disabled until you have scrolled to the bottom (wheel or the scrollbar); tick it, then Accept. |
| `timesheet` | Fill in your timesheet | Monday to Friday, two rows ("ADMIN-000 General admin", "MEET-000 Meetings"). Click each empty cell to fill it with 4.0; the Total row counts up to 40.0; Submit becomes active at 40.0: "Submitted for approval." |

**Set B (chores-b):**

| Name | Today line | What you do |
|---|---|---|
| `survey` | Answer the satisfaction survey | Page 1 of 2: five statements, each with a 1 to 5 scale ("I feel informed about changes to how changes are communicated."). Any answers do. Next, page 2 with three more, Submit: "Thank you. Your responses have been recorded." |
| `compress` | Get the attachment under 2 MB | An email with Q3_report_FINAL.pdf at 4.82 MB; Send refuses ("Attachments must be under 2 MB."). Each click on Compress runs a short grey progress bar and saves less than the last (4.82, 3.91, 3.20, 2.64, 2.27, 2.06, 2.01, 2.00, 1.99); the attachment's thumbnail grows blurrier each time. Then Send: "Sent." |
| `notifications` | Clear your notifications | Ten notifications stacked in a corner ("Reminder: you have 1 reminder", "Your password expires in 89 days", "3 people viewed your calendar", "Tip: you can turn off tips" ...). Click the x on each. When the last is gone one more arrives, "You have cleared all notifications.", and it needs clearing too. |
| `training` | Finish mandatory training, module 7 | "Module 7 of 31: Email etiquette (refresher)". Five slides, each a heading and two plain bullet points; Next is greyed out for 1.5 s on each slide with a small countdown ring. Then one question with three answers; a wrong one shakes ("Incorrect. Try again."). "Module complete. Module 8 is now available." |

**Done:** unit tests for your words (`tests/chores-a-words.test.js`: no em dash, every Today line, round variation), a smoke eval (`tests/chores-a.eval.js`) that opens each chore with `game.desktop.nextTask(name)` in the office, finishes it with real clicks, checks `desktop:task {done: true}` and how long it took, and screenshots each chore half done and done, then the lane report.

## Lane errand: the printer and the shredder

**Owns:** `src/office/errand.js`, `src/office/desktop-tasks.js` (`makeErrand` only), `src/office/desktop-words.js` (`PRINT`, `SHRED`, `ERRAND_STATUS` only), `src/office/desktop.js`, `src/office/walker.js`, `src/office/props.js`, `src/office/officeWorld.js`, `src/audio/*`, `src/ui/hud.js`, `src/ui/hud-words.js`, `styles/office.css`, `styles/hud.css`, new `tests/errand-*`, and the existing tests of those files (`tests/walker-*`, `tests/office-props.test.js`, `tests/audio-*`, `tests/desktop-*`, `tests/hud-*`).

**First, reproduce.** Play the current errands in a real page (smoke harness with real input: stand up, walk to the printer, use it, walk to the shredder, use it, sit down) in stretch 2 and in a later stretch, and write down every way they fail or confuse.
Known from reading the code: using the printer during the print errand also says "Paper jam. There is no paper in it."; "Shred the report." never had a page to shred; an arrival could cut an errand off half way (lane pace removes that); nothing tells you on the floor where to go or whether a job is waiting.
Check targeting too: can a person standing in front of the printer or the shredder get the crosshair on it easily, and does the HUD say what a click will do?

**The errand as it should feel** (dull, short, clear):

1. "Print the report." opens a print dialog on the computer: the document (`Q3_report_FINAL.pdf, 1 page`), the printer (`PRN-04-B, back wall`), Copies 1, and a Print button.
   Clicking Print says "Sent to PRN-04-B. Collect it from the printer." and the job waits at the printer.
2. A small grey light blinks on the printer while a job waits there.
3. On your feet, looking at the printer within reach, the HUD's use label says what a click does ("Collect the printout").
4. Using the printer with a job waiting (and `haunted` false): it whirs for about a second, a plain grey page slides into the tray, and the page is in your hand: a sheet you can see at the bottom right of your view while you stand.
   The print errand is finished (`desktop.finishTask('print')`: "Collected."), and the desktop brings "Shred the report." by itself.
5. Using the shredder with the page in your hand: the page feeds down into the slot, a short grind, and it is gone.
   The shred errand is finished ("Shredded.").
6. The way back: the prompt says to sit down; at the desk the next task is waiting.
7. Every other use gets its flat line from the director, unchanged: the printer with no job, "Paper jam. There is no paper in it."; the shredder with nothing in your hand, "Nothing to shred."
   A use the errand takes but cannot act on says its own short line through `game.officeUi.say(text)` (the printer before Print was clicked: "Nothing has been sent to it yet.").
8. Sitting down with the page still in your hand keeps it (the shred task stays open and the prompt keeps asking).

**The interface** (`src/office/errand.js`, already wired in `main.js` as `game.office.errand`, with a minimal stand-in in place; keep every name):

| Field | Meaning |
|---|---|
| `use(e) -> boolean` | the director passes every `office:use {id, kind, x, y, z}` here first; true means the errand took it |
| `prompt` | the work line's text for the errand right now, or '' when the errand needs nothing in the room (e.g. before Print is clicked, the task's own line shows instead) |
| `busy` | a print or shred task is open, or a page is in your hand |
| `haunted` | set by the director while stretch 2's print errand is up: using the printer then emits `errand:haunt {x, y, z}` and nothing else happens here |
| `reset()` | drop everything: no page in your hand, no job, no blinking light |
| `update(dt)` | every frame, cheap |
| events | `errand:haunt {x, y, z}`, `errand:sent`, `errand:printed`, `errand:shredded` |

Lane pace wires `used()` to call `use(e)` in its first commit; until then test `use()` directly.
Sounds: the printer whir and page, the shredder grind and the job light's tick are lane A's kind of thing and yours now (`src/audio/*`): play them from events, in the office's flat, dry sound, placed at the machine.

**Done:** unit tests green, `tests/errand.eval.js` that does the whole errand with real input on its feet (stand, walk, aim, click, carry, shred, sit) and proves each step, screenshots of every step (the dialog, the blinking light, the use label, the page in hand, the shredding), a list in the lane report of what was broken before and how each is fixed.

## Lane house: chapter 3 builds your own house

**Owns:** `src/world/gen.js`, `src/world/gen-story.js`, `src/world/gen-places.js`, `src/world/gen-plants.js`, `src/world/gen-mine.js` (only if the yard's change needs it), `src/story/story.js` (only the island part: playing a chapter, the old house section and everything that reads `places.house` or `cabin`, the chests, routes, the chapter 4 refuge, saves), `src/story/steps.js`, `src/story/triggers.js`, `src/story/fight.js`, `src/story/route.js`, `src/story/chapters.js` (only chapter 3 and 4's `time`, and the island numbers in `STORY`: `fillSplash`, `placeRing`, `houseCall`, `stepAllow`, `aim*`), `src/entities/ai.js` (only house references), `src/ui/story-ui.js`, `src/ui/story-crayon.js`, `src/ui/story-words.js`, and the tests of those files (`tests/gen*`, `tests/story-steps.test.js`, `tests/story-triggers.test.js`, `tests/story-fight.test.js`, `tests/story-route.test.js`, `tests/story-engine.test.js` island tests only, `tests/story-ui*`).

**The island.** In story mode there is no cabin at all: no walls, no ruin, no sketched cells (`ruinHouse`, `furnishCabin`'s room and the cabin build in `buildPlaces` go; `places.house` and `places.cabin` go).
The yard stays where you arrive: open, fairly flat grass with room to build within a few blocks, the path, the garden and the boulders as they are.
The kid's old chest stands in the yard on the grass (beside the crafting table, if the crafting table is still needed anywhere), and still holds `['torch']` (`once: true`); return it as `places.oldChest {x, y, z}` and keep it in `places.chests`.
The spawn and the yard point look out over the yard toward the chest.
Generation stays deterministic per seed and inside its time budget; the mine, the meadow desk and multiplayer's flat world are untouched.

**Chapter 3.** The goal line is already "Build a little house of your own before dark, and light it." (`chapters.js`).
The steps (`steps.js`), shown one at a time as now:

| Step | Line | Behind you when |
|---|---|---|
| `hold` | Press E, then click the planks. (only when no block is in your hand; ring the planks in the satchel) | a placeable block is in your hand |
| `build` | Hold left click to place blocks: four walls and a roof. | a house-sized build of yours stands (`houseCluster`: 15 placed blocks inside one 7 x 7 x 7 box) |
| `chest` | The old chest in the yard has a torch: click it. | the chest is open or the torch is yours |
| `take` | Take the torch. | the torch is yours |
| `place` | Put the torch inside your house. | a torch you placed is `sheltered()` |

- The chapter ends when any light you placed is `sheltered()` (walls round it and a roof of yours over it), whatever order you did things in.
- If a torch you placed is not sheltered, the `place` step reads "Close it in: walls all round the torch, and a roof over it."
- The crayon ring: the old chest for `chest` and `take`; the middle of your build for `place`; nothing for `build` (it is your house and your spot).
- The painted path leads to the old chest when the chapter starts.
- `STORY.stepAllow['3:build']` is generous (about 75 s) before the step line pulses: building takes a while and that is fine.
- `game.sketch` is never set any more. Lane P's generic sketched-cell support in `src/player/interaction.js` and `src/render/sketch.js` stays as it is (not yours).

**Chapter 4.** The refuge is the house you built: when chapter 3 ends remember `home {x, y, z}` (the sheltered light's cell), save it with the story, and use it wherever the old house was used (the horde's `around`, the painted way back when you wander off, `houseCall`).
With no home (a debug skip), use the yard point.
Dying still wakes you in the yard.

**Done:** unit tests green (rewrite the ruin's tests into tests of the clear yard and the chest; steps; the shelter rule on a few hand-built houses including one with a doorway; the home in the fight and in a save), a smoke eval `tests/house.eval.js` that builds a small house with real clicks in chapter 3, takes the torch, places it inside and sees the chapter end, screenshots of the yard at the start of chapter 1 and of a finished lit house, and the lane report.

## Lane parkour: the third mode

**Owns:** `src/config.js`, `src/main.js` (the errand wiring already there stays), `src/ui/menus.js`, `src/world/gen-parkour.js` (already called by `gen.js` for `{mode: 'parkour'}`), new `src/parkour/*.js`, new `styles/parkour.css` (link it in `index.html`), `README.md` (a Parkour section), `tests/player-modes.test.js`, new `tests/parkour-*`.

**Launch.** `?mode=parkour`, and a third button on the title card after Story and Multiplayer: "Parkour".
`config.js`: add it to `MODES`; `parseLaunch` reads a room and a relay only for host and join (today it treats every mode that is not story as multiplayer); a `parkour` block of numbers.
`main.js`: a parkour launch builds the parkour world, no story, no office, no net, no world save, and its own module `game.parkour`.

**The rules.** One player.
No breaking or placing, no satchel, no crafting, no damage of any kind (falling never hurts), no monsters (a few sheep on the ground for life).
The hearts and the hotbar are hidden.
The time of day stays at a warm afternoon.
The whole course and the island under it are painted in full colour from the first frame (stamp the memory map).

**The course** (`gen-parkour.js`, a fixed seed in `config.js` so every run is the same course and times compare):

- A small painted island with water round it and, in the middle, a climb from the ground to near the top of the world (it is 80 blocks high; the summit about 45 blocks above the start).
- Seven sections and the summit, each with its own look and one idea, built only from blocks the game already has:
  1. garden stepping stones (one-block gaps, small rises);
  2. a spiral round the trunk of a huge tree, on leaves and branches;
  3. narrow plank beams (crouch keeps you on);
  4. a column of water you swim up (Space), if swimming up a column works in this engine (prove it; if it does not, a staircase of small jumps instead);
  5. pillars, one block wide, at changing heights;
  6. longer gaps that need a sprint jump (double tap W);
  7. cloud steps up to the summit.
- **Every jump must be makeable with the game's real movement** (`config.player`: walk 4.3, sprint 6.2, jump 8.6, gravity 26, and `src/player/physics.js`), with a comfortable margin; a node test proves each one by simulating it with the real physics code.
- About three minutes for a first climb, under a minute and a half for a practised one.

**Checkpoints.** The first block of each section is a checkpoint pad with a lantern on a post.
Stepping on it: a crayon note "Checkpoint 3 of 7", a splash of paint, a soft sound from the existing set.
Falling well below the current checkpoint (or into the water and ground at the bottom once past the first section): a quick paper wipe and you are back on the last checkpoint's pad, facing on along the course.

**The clock.** It starts when you step off the start pad and stops at the trophy.
Top centre in the handwriting: the time (`1:42.3`), and under it the checkpoint and your best time.
R restarts the climb from the start pad with the clock reset; the pause card stops the clock and has Resume, Restart the climb, the sound switch and Back to the title.
The best time is kept in `localStorage` under `memory-game-parkour-v1`.

**The prize.** At the summit, a small sunlit garden above the clouds with a golden trophy on a pedestal (gold blocks).
Touch it (walk into it or click it): the clock stops, paint fireworks burst over the island in crayon colours, a happy few bars play (from the existing music engine), and a crayon card says "You made it to the top!" with your time and best (a crayon gold star when it is a new best) and the prize: "Your prize: wings. Double tap Space to fly."
From then on you can fly (the multiplayer flight, `config.creative` fly numbers) for the rest of this climb; the card has "Climb again" and "Fly around".

**Done:** unit tests (the course is deterministic, every jump is makeable with the real physics, the checkpoints are in order and each section's start is reachable from the last, `parseLaunch` and `configFor` for parkour, story, host and join), `tests/parkour.eval.js` (boot `?mode=parkour` from the title card's button, walk off the pad and see the clock start, a real fall and the respawn, the checkpoints through a debug teleport, a real walk into the trophy, the card, flying), proof that Story and Multiplayer still boot (`tests/e2e-modes.eval.js`), screenshots of each section and the summit, 60 fps at 1280 x 800, and the lane report.

## Integration

The orchestrator merges `phase5-office`, `phase5-house` and `phase5-parkour` into `phase5`, then an integration pass brings `tests/e2e-story2.eval.js` and `tests/e2e.eval.js` up to phase 5, plays the whole story, and times it.
