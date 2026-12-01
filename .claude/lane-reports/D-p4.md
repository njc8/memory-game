# Lane report: D-p4 (the grey computer, phase 4 part 1)

Task: `docs/PHASE4.md` "D: game.desktop".
The work made flatter (restore, print, shred, the movement break, the day counter, a grey cursor), the five arrivals as they look on your own screen (the page turns into a window on the live island), `dot`, `blackout`, `finishTask`, the colour drain before "Back to work.", a computer that ignores you while you stand, and the office controls panel for sitting and standing.
Added on the way by the orchestrator: the island's controls panel words for the new click rules (part 2), and three fixes lane S found in the real page.

## Files touched
- `src/office/desktop.js` - rewritten round a new structure: a cover (everything the grey computer draws) under the game's own few things (thin title bar, handwritten name, crayon Play) and the scripted cursor.
  New API: `showBreak()`, `hideBreak()`, `dot(on)`, `blackout(on)`, `finishTask(name?)`, and getters `breakOpen`, `away`, `dark`, `rect`.
  `showGameWindow` takes `'first' | 'pages' | 'spreadsheet' | 'drips' | 'final'` (`'blinds'` is an alias of `'pages'`).
  `gameWindow` is now `'hidden' | 'opening' | 'windowed' | 'full'`.
  New events: `desktop:break {open}`, `desktop:sync {below: true}`.
  Exports `ARRIVAL_SECONDS` (rough length of each arrival, for whoever sequences them).
- `src/office/desktop-soak.js` (new) - the soak: `soakField` (pure: when the paint reaches each pixel), `keepMatrix` / `stainMatrix` (pure), `createSoak(el, host, size)` (one SVG filter, two attributes rewritten per frame).
- `src/office/desktop-tasks.js` - `restore` (the files window the other way round, under the email that asks for it), `print` and `shred` (errand windows with nothing to click), a Sync bar that can run below zero, a spreadsheet that takes digits and signs only.
- `src/office/desktop-words.js` - `TASKS` (seven, with `restore` after `files`), `ERRANDS`, `taskAfter`, `RESTORE`, `PRINT`, `SHRED`, `BREAK`, `SAVED`, `MENU.day`.
- `src/office/desktop-art.js` - grey cursor, printer / shredder / walking figure / mouse icons, `paintPlay` (the crayon Play box, drawn with `src/ui/story-crayon.js`).
- `src/office/desktop-fit.js` - `projectPoint` returns `w` (depth in front of the eye's plane), `usable(q, view)` also wants the quad on screen, not flung out, not edge-on; `bounds`; `clearSpot` / `spotBox` / `overlaps` (where a panel can sit clear of the page).
- `src/ui/hud.js`, `src/ui/hud-words.js` - `OFFICE_CONTROLS {seated, standing, held}`, `officeControls(posture, canStand)`; the panel follows the walker; the crosshair shows while standing and opens over a usable thing; the panel docks clear of the page; `CONTROLS` says the new click rules.
- `styles/office.css` - the cover, the break, the errands, the dark screen and its dot, the painted page, the island window, the drain sheet.
  `styles/hud.css` - the office HUD rules moved here from office.css (lane D owns both now), panel 240 px wide, the dock rules.
- `tests/desktop-words.test.js`, `tests/desktop-hud.test.js`, `tests/desktop-fit.test.js`, `tests/desktop-soak.test.js` (new), `tests/hud-words.test.js`, `tests/desktop-smoke.eval.js`.

## Key decisions
- **The page becomes a hole, by filter.**
  A soak map (400 x 250, made once per variant in an idle moment) holds the time the paint reaches each pixel: distance from where the colour starts, bent by noise.
  One SVG filter on the cover thresholds it at a moving time: the cover's alpha is `K * (map - t)`, and a wash of pigment runs `LEAD` ahead of the front.
  Each frame rewrites two `feColorMatrix` attributes; the browser does the rest on the GPU.
  Three map kinds: `bloom` (from a point or a box: the dot, the page, the spreadsheet's grid), `streaks` (top down in runs, for the dark), `even` (soft patches, for the morning).
- **Errands are never part of the round.**
  `print` is asked for by name, `shred` follows it, then the round picks up where it stopped (`taskAfter`).
  A desktop nobody is directing can therefore never stall on a task only the room can finish.
- **Nothing new starts while you are away.**
  The next task waits until you are sitting, the break is closed and the screen is not dark, so the task after an errand is there when you get back, not flashed past while you stood at the printer.
- **`'drips'` is one call with the blackout in the middle.**
  It runs the bar to zero (2.4 s) and on below it, emits `desktop:sync {below: true}`, waits up to 5.2 s for `blackout(true)`, holds its own dark through and after the story's black, then runs the paint and soaks from the top down.
  If the blackout came just before the call, it skips the bar; if none comes, the screen goes dark by itself.
  `blackout(false)` fades over 0.35 s unless an arrival holds the dark, so the grey desktop never flashes between the two.
- **`desktop:opening` fires when colour first shows**: at the bloom's start for `'first'` (the dot is `dot()`'s, and silent), at the slap for `'pages'`, when the cells start painting for `'spreadsheet'`, when the paint starts running for `'drips'`.
- **The window's own things wait for you to sit.**
  An arrival plays the same on your feet, but the title bar, the name and Play appear only once you are in the chair (the name writes itself then).
  `docs/STORY.md` puts the title at "Sit down.", and from across the room those DOM things would be drawn over whatever stands between you and the monitor.
  The Promise still resolves when the screen is the island; `desktop:window {open: true}` follows it.
- **The colour drains from underneath.**
  `backdrop-filter: grayscale` on a sheet under the page (a child of the root, fitted to the same four corners) turns what shows through grey, while the cover soaks back from the edges in.
- **The walking keys are never the computer's.**
  W, A, S, D and Space are refused before any task sees them, and no element keeps focus after a click (`mousedown` is prevented on the page).
  Standing, the page and everything in it has `pointer-events: none`, so a press goes through to the canvas.
- **A quad that is not really in view hides the page**, in any state: a corner within 0.1 m of the eye's plane, off screen, further than 2.5 viewports outside, or edge-on.
- **The office panel docks clear of the page** (`left`, then `left-top`, `left-bottom`, `right`, ...), with a wider gap to come home than to stay away so it does not hop.
- **The island's panel** drops Q and the middle click to stay at twelve rows; both keys still work.

## Dead ends
- `backdrop-filter` on an element inside the fitted page does nothing: `overflow: hidden` with a perspective transform gives the page its own render surface, so the backdrop is empty.
  The sheet has to be outside the page.
- A stain at strength 1 over black reads as smoke, not paint; it needs a band of solid pigment (strength 2.4 on black, 1.4 on grey).
- `T0 = -1/K - LEAD` left a dead twentieth at the start of every soak; it is `-max(1/K, LEAD)`.
- Committing a commit's worth of one shared file with the index is not safe in a shared worktree (another lane's staged files would ride along); intermediate file versions were written to the working tree, committed by path, then replaced.

## Gotchas / non-obvious constraints
- `mask: url(#svg-mask)` on HTML also works in this Chrome (158) and holds 60 fps, but has no way to lay the stain; the filter was chosen for that.
- The soak map is an image the filter loads; `run()` waits two frames after applying the filter, and starts at a time where even an unloaded map (reads 0) leaves the cover whole.
- The soak runs on its own `requestAnimationFrame` with a timeout behind it, so its Promise settles in a hidden tab too.
- A flip to the office makes the cinema pull the view back 1.2 s later, and the panel fades while it does: evals that photograph the HUD wait for that.
- With the head turned more than about 60 degrees from the screen the page hides (the far corners are a few centimetres in front of the eye's plane).
  What shows then is the monitor's own mesh, so a quarter of the screen at the edge of the view changes from the page to lane H's or R's material.
- `.dk-game.is-writing` stays on after the name is written; `.dk-game .dk-play.is-breathing` is written to out-rank it.
- Cursors: one grey SVG arrow (`--dk-arrow`) for everything on the page; only Play has `cursor: pointer`.

## The room in front of the screen (decided across lanes D, R and H, after the first report)
- **The page is not drawn while you stand.**
  It is DOM over the canvas, so a chair back or another desk's monitor could never stand in front of it.
  On `office:posture` `'standing'` it fades out in 0.25 s and is hidden; on `'seated'` it fades back in.
  Unseen, everything carries on: tasks, arrivals, their Promises and events.
  `desktop.rect` is null while it is hidden; `desktop.monitorRect` still says where the screen is in the view (the HUD panel keeps clear of that).
- **The screen says what it is showing**, for the stand-in in the room: `desktop:screen {mode}` on every change and once at creation, and `desktop.screenMode`.
  `'work'` (lane R's mesh), `'dot'`, `'dark'` (the blackout and the dark an arrival holds after it), `'island'` (lane H's live quad) from the moment a soak starts until the window is hidden or the colour has drained.
  The rule is one pure function, `screenModeOf` in `src/office/desktop-screen.js`.
- **Each soak is announced** as its front starts to move: `desktop:soak {seconds, u, v, variant, kind}`, `u` from the left and `v` from the bottom.
  The mode is said first and the soak second, so a listener that shows the island on `'island'` then starts its reveal.
  Origins: the dot `0.5, 0.5`; the page `0.5, 0.48`; the spreadsheet's grid centre (about `0.57, 0.41`); the dark `0.5, 1` (paint runs down from the top edge); the morning `0.5, 0.5` (it comes everywhere at once).
  The drain at "Back to work." is not announced; the mode goes back to `'work'` when it has finished.
- Never show a child of the page with `visibility: visible`: it would be drawn while the page itself is hidden.
  The painted page of arrival 2 is shown with `display` for that reason.

## Proof
- `node --test tests/desktop-*.test.js tests/hud-words.test.js`: 52 pass.
- `tests/desktop-smoke.eval.js` (port 8403): 99 checks, no page errors, boot 659 ms, 61 fps.
  The soak: 60 fps, worst frame 16.8 ms, none over 20 ms (first bloom, page bloom, the drain over the live game).
  `desktop.update()`: median 0 ms, p95 0.1 ms, max 1.8 ms over 7,625 frames.
  It checks each arrival's mode sequence (`dot > island > work`, `dark > island > work`, ...), each announced soak, and that an arrival played on your feet is never drawn (0 of 92 samples).
- The story's own five arrivals in the real room (`story.debug.arrival(n)`): all reach an open window, no page errors.
- Standing at the cooler, 14.1 m from the monitor, through the story's first arrival: the page drawn in 0 of 337 samples; seated again it is drawn with its title and Play.
- Screenshots: `/private/tmp/claude-501/gallery-D4/occ/final/` (the eval), `/private/tmp/claude-501/gallery-D4/occ/cooler/` (from the cooler), `/private/tmp/claude-501/gallery-D4/room/` (the story's arrivals), `room2/` and `room3/` (lane S's three findings after the fixes).

## Useful for
- future work touching: `src/office/desktop*.js`, `styles/office.css`, the office HUD in `src/ui/hud.js`, anything that should dissolve along a noisy front (`desktop-soak.js` is generic: any element, any map), anything that must keep a DOM panel clear of a fitted quad (`clearSpot`).
