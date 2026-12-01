# Lane report: pace (phase 5, the office stretches and the work line)

Task: `docs/PHASE5.md` "Lane pace".
Make the work weigh something: every office stretch asks for finished tasks before its arrival, every timeout that started an arrival without the work is gone, and a grey work line at the top of the office always says what the work is right now.
Wire every office use through lane errand's module first.

## Files touched

- `src/story/story.js` (office part only): `used()` goes to `game.office.errand.use(e)` first; `cancel()` (and so `begin()`) resets the errand; `errand:haunt` counts as reaching the printer; `errand.haunted` is set only while stretch 2's print errand is up; the office stretch rewritten round the work count; the work line chosen every frame (`updateWork`); `debug.work` to read it.
- `src/story/chapters.js`: each chapter's `office` is now `{work, first?, then?, reach? | into? | beat?}`; `STORY.wantAfter` (kept, re-explained) and `STORY.workPulse` (25); the field meanings in one comment above them.
- `src/story/arrivals.js`: arrival 2 finishes the print task, then `errand.reset()`; `c.errand` in the context.
- `src/story/office-words.js`: `WORK` (label, prefix, the break and sit-down lines) and `workLine(todo)`.
- `src/ui/office-ui.js`: `work(text, {pulse})`, `workText`, `workPulse`, `el.work`.
- `styles/office-story.css`: `.os-work`, its label, the change fade and the gentle breathe.
- Tests: `tests/story-engine.test.js` (office tests rewritten for the work gate, the errand wiring and the work line), `tests/story-arrivals.test.js`, `tests/story-chapters.test.js` (office fields), `tests/office-words.test.js`, new `tests/pace.eval.js`.

## Key decisions

- **One rule per stretch, in data.**
  `work` tasks first (any `desktop:task {done: true}` while the stretch is the story's step, errands included); then `then` a `STORY.wantAfter` (1.0 s) after the last task, before lane D's own 1.3 s next task; then the arrival by `reach` (a spot within `STORY.reach`, or using the thing there, or `errand:haunt`), `into` (seconds into the `then` task, counted only while seated), or `beat` (seconds after the last task).
  Stretch 1 `{work: 3, then: 'break', reach: 'cooler'}`, 2 `{work: 2, then: 'print', reach: 'printer'}`, 3 `{first: 'print', work: 3, then: 'sheet', into: 4}`, 4 `{work: 3, then: 'sync', into: 3}`, 5 `{work: 2, beat: 1.5}`.
- **A task by name is lined up only with you in the chair** (`print`, `sheet`, `sync`); the break is shown either way (it is the thing that sends you out of the chair).
- **`into` keeps counting once it has started**, even if the staged task is finished first (the desktop moves on to the round); it only pauses while you stand.
  Otherwise a fast player who finished the spreadsheet in under 4 s would never get arrival 3.
- **The task on screen is lane D's `desktop.task` getter when it has one.**
  Lane D drops its task without an event when a window opens over it (`clearTask(false)`), so an event-tracked task goes stale across an arrival (it stalled stretch 4 on a leftover `sheet` in the engine test). The director also forgets its tracked task when a window starts.
- **Two broken-lane fallbacks, neither a clock.**
  With no real desktop (missing or `isStub`) there is no work to do: the work counts as done and the staged task as on screen.
  With no walker (missing or `isStub`) nobody can stand: a spot counts as reached once the break or the errand is up.
  "One broken lane never breaks the game" still holds, and a real game never takes these paths.
- **The work line's text** (priority order): the break (seated / standing words); else `errand.prompt` when it is not ''; else on your feet "Sit back down: click your chair." (this also covers a staged task due while standing); else seated, `workLine(todoLine(name, round))`; seated between two tasks the last task line stays, so the plate does not blink every 1.3 s.
- **The label.** The plate always carries a quiet uppercase "Work" label; a leading "Work: " in the text is rendered as that label, so the task lines read "WORK  Mark 12 emails as read." and the others "WORK  Walk to the water cooler.".
  `officeUi.workText` keeps the director's text as given (with its "Work: "), for evals.
- **The pulse** counts story time with the line showing since the last finished task (reset at each stretch); it is not reset by the line changing, as the contract says.
- **The DOM is touched only on a change**, twice over: the director calls `work()` only when the text or the pulse changes, and `work()` itself compares again.

## Proof

- Unit: the whole suite 1095 of 1095 (`node --test 'tests/*.test.js'`); my files: engine 64, arrivals 13, chapters 21, office words 7.
  The engine tests now prove, per stretch, that three idle minutes (and a minute standing at the right machine before the work) start nothing, that one task short starts nothing, the exact moment the `then` and the arrival come once the work is done, a restored save starting its work at zero, the work line in every situation of the table, the pulse and its stop, and that `debug.office()` still ends any stretch at once.
- Smoke: `node tests/smoke.mjs --lane pace5 --port 8141 --out /private/tmp/claude-501/gallery-pace5/run3 --eval tests/pace.eval.js`: 39 of 39 PASS, no page errors, boot 738 ms, 61 fps.
  Stretch 1: the inbox clicked email by email, two chores by `desktop.debug.finishTask()`, three idle minutes (`debug.hurry(20)`) before any work, after two tasks, and with the break up in the chair: nothing; up with a real W, a 7.05 s real walk to the cooler starts arrival 1; back to the chair on foot, a real click on it, a real click on Play.
  Stretch 2: three idle minutes, a real walk to the printer and a real click on it before the work ("Paper jam."), a minute more there: nothing; back in the chair, two tasks, "Print the report." haunted, the real Print button clicked, the line becomes the errand's prompt, a 6.38 s real walk to the printer starts arrival 2, haunted cleared.
  Stretch 4 (by `debug.goto`): two tasks then two idle minutes, no Sync; the third task then up on your feet: no Sync for a minute and the line says to sit down; back in the chair by clicking it: "Work: Wait for Sync.", arrival 4 3 s in.
  Stretch 5: the line over the dark room, seated and standing; the morning 1.5 s after the second task.
  `story.update` over 10,325 frames: median 0 ms, p95 0.1, p99 0.1, worst 11 ms (a frame where a stretch begins or a jump lands: `begin()` sets three lanes' stages at once; not the work line).
- Screenshots in `/private/tmp/claude-501/gallery-pace5/run3/`: `pace-01-opening-no-line`, `pace-02-seated-work-inbox`, `pace-03-seated-pulse`, `pace-04-seated-work-next`, `pace-05-break-seated`, `pace-06-break-standing`, `pace-07-arrival-1-no-line`, `pace-10-standing-sit-back-down`, `pace-11-at-the-printer-before-the-work`, `pace-12-print-the-report`, `pace-13-errand-prompt`, `pace-14-errand-standing`, `pace-15-arrival-2-pages`, `pace-20-stretch-4-seated`, `pace-21-staged-task-due-standing`, `pace-22-wait-for-sync`, `pace-30-dark-room-seated`, `pace-31-dark-room-standing`.

## Dead ends

- Reading the task on screen from `desktop:task` events alone (stale after every arrival, see Key decisions).
- A first eval that waited for "the next task" by `desktop.task`: a finished task stays the desktop's `task` until the next starts, so the eval took the finished inbox for a new one. It now follows the start and done events.
- The eval's first runs met lane errand's `officeWorld.js` mid-edit (a syntax error: the room fell back to its stand-in); waited for it to parse.

## Gotchas

- `taskNow()` must not fall back to the event-tracked task when lane D's getter says null (see above).
- `debug.hurry(k)` runs the story's clock, the pulse included; the desktop's own timers are real time.
- Arrival 2 calls `desktop.finishTask('print')` before `errand.reset()`, so whatever the errand does on a finished print is undone straight away.
- `O.bounds` is null until play has begun: evals that walk must build their floor grid lazily.
- A `debug.goto(n)` jump lands on whatever the desktop had: straight after arrival 2 that is "Shred the report." (lane D's task after the print the arrival finished), and mid arrival 4 it is the Sync bar; either is then done as work of the stretch jumped to.
  Real play never sees it: stretch 3 begins by asking for `print`, the window clears its task before the next stretch, and a restored save starts on a fresh desktop.

## For the orchestrator

- **`src/main.js` `noOfficeUi` needs `work() {}`** (and, to match, `workText: ''`, `workPulse: false`). The director calls it through `poke`, so a missing method is skipped safely; this only keeps the stand-in true to the contract.
- `tests/e2e-story2.eval.js` will break wherever it waited for a stretch's timeout; it should use `story.debug.office()` or do the work (`game.desktop.debug.finishTask()` the right number of times, see `CHAPTERS[n].office.work`).
- The brief named `game.desktop.debug.finish()`; lane D's hook is `debug.finishTask()`.
