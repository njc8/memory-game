# Lane report: errand, phase 5 (the printer and the shredder)

## Task

`docs/PHASE5.md` "Lane errand": make "Print the report." and "Shred the report." errands a player can actually do on foot.
Reproduce first, then fix to "The errand as it should feel", steps 1 to 8, behind the `src/office/errand.js` interface.
Added mid-lane by the orchestrator: an `office:stamp` one-shot for the stamp chore.

## Files touched

- `src/office/errand.js`: the room's half of the errand (rewritten from the minimal stand-in; every name kept, plus `label(thing)`, `hand`, `state`).
- `src/office/props.js`: `USE_TOP` (taller use boxes for the printer and the shredder), `JOB_LIGHT`, `JOB_GLOW`, `buildJobLight`, `PAGE`, `buildPrintout`, `trayPage(k)`, `shredPage(k)`, `SHRED_TOP`, `HAND`, `handPage(raise)`, materials `jobOn`, `jobOff`, `printout`, `type`, `typeHead`.
- `src/office/officeWorld.js`: `props.jobLight(on)` and `props.printout(where, k)`, the meshes for the light, its glow, the page in the room and the page in your hand.
- `src/office/desktop-tasks.js` (`makeErrand`), `src/office/desktop-words.js` (`PRINT`, `SHRED`), `src/office/desktop.js`, `styles/office.css`: the print dialog with a Print button, `desktop:print`, `ctx.tell`, `task.done` and `task.sent`, `debug.finish()` (the name PHASE5.md uses; `debug.finishTask()` stays).
- `src/audio/office-model.js`, `src/audio/audio.js`, `src/audio/office-sfx.js`: `office:job`, `office:whir`, `office:shred`, `office:stamp`, and the routing from the errand's events.
- `src/ui/hud.js`, `src/ui/hud-words.js` (`OFFICE_THINGS`, `officeUseLabel`), `styles/hud.css`: the use label under the crosshair.
- Tests: `tests/errand-flow.test.js` (new, 7), `tests/office-props.test.js` (+3), `tests/desktop-words.test.js`, `tests/audio-office.test.js` (+2), `tests/hud-words.test.js` (+1), `tests/audio-proof.eval.js` (four new one-shot renders), `tests/errand-repro.eval.js` (new: the "before"), `tests/errand.eval.js` (new: the proof).

## What was broken, and how each is fixed

Found by `tests/errand-repro.eval.js` with real input (screenshots `/private/tmp/claude-501/gallery-errand5/repro/`).

1. **The print window had no Print button and already said "Sent to printer".**
   It is a print dialog now: `Q3_report_FINAL.pdf, 1 page`, Printer `PRN-04-B, back wall`, Copies 1, Status, and a Print button.
   Print works only from the chair, says "Sent to PRN-04-B. Collect it from the printer.", greys out, and emits `desktop:print`.
2. **Nothing on the floor said a job was waiting.**
   A small grey light on the front of the printer's panel blinks (0.55 s on in every 1.2 s) with a soft glow you can see from across the room.
   It ticks very quietly each time it comes on, and holds steady while the page prints.
3. **The printer and the shredder were hard to aim at.**
   From where you stop in front of them, a level gaze missed both: you had to look 21 degrees down to touch the printer (24 at worst) and 33 for the shredder (36 at worst).
   Their use boxes now reach 1.3 m (`USE_TOP`), and the shredder's is 8 cm wider each side: the worst case is 14 degrees for the printer and 16 for the shredder.
   A node test checks every place a body can stand 0.9 to 1.5 m from each.
4. **The HUD never said what a click would do.**
   A small grey label under the crosshair says it: "Collect the printout", "Shred the report", "Sit down" for your chair, otherwise the thing's name ("Printer", "Water cooler").
5. **Using the printer finished the task at once, and nothing happened in the room.**
   Now it whirs for about a second (the haunted printer's own start, page and stop pieces, once), and a plain page with grey lines of type slides out into the tray.
   Then the page is in your hand, a sheet at the bottom right of your view; "Collected." shows on the computer.
6. **After collecting, the prompt still said "Collect", and "Shred the report." only came once you sat down.**
   So you crossed the room twice, and the shredder meanwhile said "Nothing to shred." though you had just taken the printout.
   The errand now asks the desktop for "Shred the report." the moment the page is in your hand, and the prompt says "Take the report to the shredder (by the filing cabinets).".
7. **"Shred the report." never had a page.**
   Using the shredder with the page stands it over the slot and draws it down into the cutting head, with a loaded grind.
   The empty shredder's grind is left out (the errand marks the use `taken`), and the task finishes with "Shredded.".
   The prompt then says "Sit back down: click your chair." until you are seated, where the next task is waiting.
8. **At stretch 2, "Paper jam. There is no paper in it." showed while arrival 2 started.**
   While `haunted`, using the printer only emits `errand:haunt` (the director shows no line).
   Arrival 2 ends the print task and calls `reset()`, so no page, light or prompt is left.
   Lane H's printed paintings play exactly as before (18 `office:page` in the proof run).

## Key decisions

- **The computer says what is open, the errand adds what only the room knows.**
  `desktop.task` now carries `done` and `sent`; the errand keeps only `hand`, the action running at a machine (collect, take, feed) and `back`.
  Its mode is worked out from both every time it is asked: dialog, waiting, collecting, carrying, feeding, tray, back, idle.
  So it cannot drift from the computer.
- **The work can never be stuck.**
  If the shred task is open with no page in your hand (a `reset()`, or `debug.finish()` on print), the page lies in the printer's tray.
  Using the printer then picks it up again.
  If the shredder is used before the desktop has opened "Shred the report.", the errand opens it and finishes it.
- **The errand starts "Shred the report." itself** (`nextTask('shred')`) when the page is in your hand, rather than changing the desktop's rule that nothing new starts while you are away.
  That rule also keeps arrival 2's own `finishTask('print')` from opening a shred task mid-arrival.
- **A use the errand takes but cannot act on gets its own line** through `game.officeUi.say`:
  - the printer before Print: "Nothing has been sent to it yet.";
  - the printer with the page already in your hand: "Nothing else is waiting.";
  - the shredder while the report is still at the printer: "The report is still at the printer.".
  Every other use is left to the director, so its flat lines are unchanged.
- **The page in your hand is drawn from the camera at render time** (`onBeforeRender`), so it never lags the view by a frame.
  It uses a second memory material made with `createMemoryMaterial(R.officeUniforms)` (shared uniforms, same program) with the depth test off, so it can never be seen cutting into a wall or desk.
  It is 0.38 of life size, about 26 cm from the eye, and reads as a page held low.
  It shows only on your feet in the office with the view yours (`cinema.drivesCamera` false) and the story at `office`.
  It drops out of view in 0.25 s when you sit, and in arrivals and the island.
- **The printout and the job light show their own grey tones** (emitting materials).
  A pencil-sketched sheet read as a grey slab the colour of the walls, and its type vanished.
  As a fresh bright sheet it reads at once; both hide in a blackout.
- **Use labels name things; they say an action only when the click does something** (the errands, your chair).
  Verbs like "Open the blinds" would promise what the room refuses.
- **`office:stamp`** sits on the `ui` bus like `office:click` (under your hand, not placed in the room), dry.
  `ctx.play('office:stamp')` and the desktop's `sound('office:stamp')` reach it through `game.audio.play` as they do for the click.
  `src/office/chores-a.js` is not touched; the orchestrator switches the stamp chore to it at integration.

## Dead ends

- Pencil-shaded page with ink edges: in hand it read as a thick-outlined grey board, and the lines of type (non-emitting, `edges: 0`) did not show at all.
- Page at 0.55 of life size: a quarter of the screen.
- Halo of 0.24 at 0.34: invisible from across the room. It is 0.4 at 0.5 now.

## Gotchas

- `office:use` is routed to sound in a microtask (`audio.js`), so the errand can mark the event `taken` first, whichever listener runs first.
  The printer's button click still plays when the errand takes it (it is the button you pressed).
- During the collect action the HUD label falls back to "Printer" (nothing more to collect); during the feed, to "Shredder".
- The director's work line is frozen in part A of the eval (the director is held still), so its screenshots show a stale "Work: Mark 12 emails as read.".
- Arrival 2 here starts on the walk (lane pace's reach), before any click.
  The eval clicks the haunted printer only if the walk has not started it.

## Proof

- Unit tests: `node --test 'tests/*.test.js'`: 1095 / 1095.
  Mine: `errand-flow` 7, `office-props` 23, `desktop-*` 43, `audio-*` 64, `hud-words` and `desktop-hud` 16.
- `tests/errand.eval.js` (port 8144): 37 / 37 PASS, no page errors, boot 700 to 790 ms, 61 fps.
  - Walking with the page in hand: 58 fps (worst frame 20.6 ms), page in view on all 527 frames of the walk.
  - `errand.update`: median 0.000 ms, worst 0.1 ms.
  - Printer aimed at 14.5 degrees down from 1.15 m, shredder at 14.5 degrees down from 1.06 m.
  - Collect takes 1.47 s from the click to the page in hand.
  - 6 blinks in 7.7 s.
- Offline renders (`src/audio/offline.js`, 4 renders each, 32 kHz), no NaN:

  | Sound | Peak | Audible |
  |---|---|---|
  | `office:job` | 0.011 to 0.018 | 0.01 s |
  | `office:whir` | 0.05 to 0.09 | 0.92 s |
  | `office:shred` | 0.14 to 0.17 | 1.14 s |
  | `office:stamp` | 0.10 to 0.13 | 0.04 s |
  | `office:click`, for comparison | 0.08 to 0.10 | |
  | the empty shredder, for comparison | 0.07 to 0.10 | |

  `tests/audio-proof.eval.js` lists the four as one-shot renders but was not run whole in this lane.
- Screenshots: `/private/tmp/claude-501/gallery-errand5/run3/`:
  - `e01-print-dialog.png`, `e02-print-sent.png`;
  - `e03-job-light-blinking.png`, `e04-use-label-collect.png`, `e05-printing-into-the-tray.png`, `e06-page-in-hand.png`;
  - `e07-carrying-to-the-shredder.png`, `e08-use-label-shred.png`, `e09-shredding.png`, `e10-shredded.png`;
  - `e11-back-at-the-desk.png`, `e12-nothing-sent-yet.png`, `e13-seated-with-the-page.png`;
  - `e14-stretch2-print.png`, `e15-arrival2-printing.png`, `e16-arrival2-pages.png`, `e17-arrival2-window.png`.
  The "before" is `/private/tmp/claude-501/gallery-errand5/repro/`.

## Useful for

Anything that carries a thing in the office view (`props.printout('hand')` is the pattern: a mesh placed from the camera at render time, its own depth-test-free memory material), more errands or machines in the room, the HUD's use label, the office's one-shot sounds.
