# Lane report: D-p3 (the grey computer, phase 3)

Task: `createDesktop(game)` per docs/PHASE3.md lane D: the grey desktop fitted over the office monitor, the six useless tasks, the Memory Game window and its five entrances, `autoClose` / `refuseClose`, `openFree` (orchestrator addition), and the office-mode HUD.

## Files touched
- `src/office/desktop.js` - `createDesktop(game)`: the DOM page, the per-frame fit, the task runner and "Today" list, the Memory Game window (five entrances, Play, maximise), the cursor that moves by itself, `autoClose`, `refuseClose`, `openFree`. Extras beyond the contract: `setStage(n)`, `setMonitor(rect|null)`, `setQuad(points|null)` (tests), `covering`, `task`, `gameWindow`, `frameMs`, `debug.{finishTask, pressPlay, current, screen, toLocal}`. Events: `desktop:task {name, done, message?}`, `desktop:play {variant}`, `desktop:window {variant, open, bloomed?}`, `desktop:closed {free}`.
- `src/office/desktop-tasks.js` - the six task factories (`inbox`, `sheet`, `files`, `approve`, `sync`, `captcha`) plus the hooks interruptions use: `inbox.arrive()`, `sheet.paint()` / `sheet.gridRect()`, `sync.rewind()`.
- `src/office/desktop-art.js` - grey line icons, captcha tiles, the cursor, the flower, the 12 x 12 pixel picture (`PIXEL_ART`, drawn for 2:1 cells), `paintIsland()` (the window's painting, drawn once on a canvas in an idle moment).
- `src/office/desktop-fit.js` - pure: `monitorCorners(m, eye)`, `projectPoint(view, proj, p, vw, vh)`, `homography`, `invert`, `apply`, `cssMatrix`, `usable`, `rectQuad`, `moved`.
- `src/office/desktop-words.js` - pure: every line the computer says, the task order, rounds, sync script, captcha deals.
- `styles/office.css` (+ `<link>` in `index.html`) - the OS (`--dk-*` greys, system type), the painted window, the effects, the free desktop, and the office HUD rules.
- `src/ui/hud.js`, `src/ui/hud-words.js` - `OFFICE_CONTROLS`; in `game.layer === 'office'` only that panel shows; `data-cover` hides the HUD while `game.desktop.covering`; the office panel fades while `game.cinema.active`; `hushed()` also true for a v2 story state (`'chapter' in state`, orchestrator decision).
- `tests/desktop-fit.test.js`, `tests/desktop-words.test.js`, `tests/desktop-hud.test.js` (node), `tests/desktop-smoke.eval.js` (headless proof).

## Key decisions
- One CSS `matrix3d` homography maps the W x H page (W = 800, H from the monitor's aspect: 500 for O's 0.96 x 0.6 screen) onto the four projected corners. The browser hit-tests the transformed page correctly, so tasks use ordinary click handlers; only dragging needs the inverse map (`toLocal`).
- Corners come from the contract fields (centre, w, h, normal), with the normal turned toward the camera. Lane O's `monitor.corners` are bottom-left first, so they are ignored on purpose (taking them as top-left first mirrored the quad; lane C's story e2e caught it).
- The page is 800 x 500, not 960 x 600: from the chair the monitor projects to about 616 x 381 px at 1280 x 800, so 960 put body text near 8.7 px on screen. At 800 it is near 11 px. Window sizes live only in office.css; spreadsheet values are at most four characters so 37 px cells never clip.
- Projection is done from `camera.matrixWorldInverse` / `projectionMatrix` with a viewport size cached on `resize`, not `renderer.project`: that reads `canvas.clientWidth`, which forced a full layout every frame once the renderer had written its CSS variables (4-6 ms per frame measured). Now `update()` is p95 0.1 ms.
- Shown = open and (layer is not 'game', or a close is covering the live game, or the free desktop). In the game layer the page maps onto the whole viewport (stretched to it, so the close button is never cut off). `autoClose` / `refuseClose` / `'final'` over the live game set a cover that clears itself when the layer goes back to 'office'.
- Over the live game the maximised window is a hole (`.is-live`: the page and window body transparent, only the title bar draws). On the close click the hole closes before the window fades, so the island never shows through the grey desktop.
- Play maximises the window (layout animation, 0.85 s) while lane C dives in, so the dive ends on the painting filling the screen. `desktop:play` fires at the click.
- Each entrance makes sure its own task is up first (`'first'` the inbox, `'spreadsheet'` the sheet, `'drips'` the sync), so the story does not have to line them up (it does anyway via `nextTask(want)`).
- `'final'` means two things: in the office (the story's chapter 5 interruption) the window opens by itself, unhurried; over the live game it is simply there, ready for `refuseClose`.
- The next task starts 1.3 s after one finishes, or 0.6 s after "Back to work." once the office is back and no camera move runs. `nextTask(name)` during that wait starts the waiting one, never two.
- Office sounds are only `ui:click` (keys, clicks), so the window's music stays the first sound that is not a keyboard. The dodging close button uses `ui:close`, the bloom `unlock`.
- `openFree()` uses main.js's overlay path: `openOverlay('desktop')` frees the pointer from play, and the close (inside the click or Esc) calls `closeOverlay()` so the game can lock the pointer again.
- Stage strangeness (from `setStage`, which the story calls): one strange email per office stage ("There is a sheep in the car park"), a pale green cell in the sheet from stage 2, a sheep tile in the captcha from stage 3.

## Dead ends
- `setAspect(null)` at boot never wrote the page height (H already equalled the default), so the page was 0 px tall and invisible. Height is now written once at creation, and the page starts `visibility: hidden` until its first usable fit (an unusable first quad used to leave it showing, untransformed, in the corner of the view).
- Class `.dk-bar` was both the menu bar and the sync progress bar: the menu bar shrank to 11 px. The progress bar is `.dk-progress` now. Grep office.css before naming a `dk-` class.
- Task windows passed 640 px inline and spilled over the desktop icons (CSS said 620).
- Drips as beads sliding off the bottom read as floating confetti; streaks that grow down the lower screen into a paint pool read as paint.
- Hard-edged stripes for the blinds light looked like a barber pole; soft bands, a blur and a warm wash read as light.

## Gotchas / non-obvious constraints
- `elementFromPoint` can return an SVG element, which has no `.click()`: evals dispatch a `MouseEvent`.
- The story director (lane S) drives the same desktop in any story-mode run; `tests/desktop-smoke.eval.js` calls `game.story.dispose()` and no-ops its update first.
- Setting `game.layer` to 'game' in headless Chrome makes main.js ask for a pointer lock it cannot get, and the "click to continue" card appears; evals call `game.debugPlay()` after each flip.
- WAAPI and CSS do the scripted motion (cursor glide, bloom, entrances) and the sequences wait on real time, so `autoClose` and `refuseClose` finish even if a caller stops calling `update()` in the game layer.
- Synthetic pointer events cannot take pointer capture; the drag code tolerates that (try/catch) and listens on the file element itself.

## Proof
- `node --test 'tests/*.test.js'`: 395 pass (lane D's 18 in `tests/desktop-*.test.js`).
- `tests/desktop-smoke.eval.js` (port 8302): every check passes, no page errors, boot 774 ms, 61 fps; `desktop.update()` median 0 ms, p95 0.1 ms, max 1.9 ms over about 4000 frames. Open-versus-closed fps on a loaded machine showed no consistent difference (35/35 open, 41/32 closed).
- Lane C's `tests/e2e-story2.eval.js` with everything landed: 46 PASS, 0 FAIL, no page errors (it first caught the mirrored corners: 45/1).

## Useful for
- future work touching: `src/office/desktop*.js`, `styles/office.css`, the office HUD in `src/ui/hud.js`, anything that pins DOM onto a 3D surface (desktop-fit.js is generic).
