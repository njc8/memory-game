# Phase 4: Story mode v3

Design: `docs/STORY.md` (v3; read it twice, it is the spec).
Rules: `docs/lanes/README.md` (git protocol, testing, quality bar) and `docs/ARCHITECTURE.md`, with these differences:

- The shared worktree is `.claude/worktrees/phase4` (branch `phase4`), not `game-v1`.
- Lane reports go to `.claude/lane-reports/<lane>-p4.md`.
- Screenshots and scratch output go under `/private/tmp/claude-501/gallery-<lane>4/`.
- Headless Chrome only through `node tests/smoke.mjs` (it takes a heavy slot itself), one run at a time per lane, and no more runs than you need: a person is using this Mac while you work.
- Multiplayer must keep working exactly as now; story v3 only changes `?mode=story`.

Phase 4 is built in two parts.
**Part 1 (this page): the office.**
Part 2 (the island's chapters, the step line, the crayon ring, the old house) is specified after Nolan's gameplay notes; until then nobody changes chapter goals, steps, world generation or `src/ui/story-ui.js`.

## Part 1 lanes and files

Six lanes at once.
Edit only your files.
If you need a change in a file you do not own, stop and ask the orchestrator.

| Lane | Owns | Builds |
|---|---|---|
| R room | `src/office/props.js`, `src/office/officeWorld.js`, `tests/office-props.test.js`, `tests/office-stages.eval.js` | the office floor: the bigger room, twelve desks, the fixtures, the strip lights and the other monitors (and their switchable states), collision, the list of usable things, the peel scaled to the new room |
| H haunt | new `src/office/haunt.js` and `src/office/haunt-*.js`, `src/render/renderer.js` (office layer only), new `src/render/officePaint.js`, `tests/haunt-*` | everything that crosses over from the island: paint spreading on the office's surfaces, the live island on the screen, leaves, the printer's pages, grass, the sheep, fireflies, the glowing wall, sunlight |
| D desktop | `src/office/desktop*.js`, `styles/office.css`, `src/ui/hud.js`, `src/ui/hud-words.js`, `styles/hud.css`, `tests/desktop-*` | the flatter work (restore, print, shred, the movement break, the day counter), the five arrivals as they look on your own screen, the handwritten game window, the office controls panel for sitting and standing |
| C camera | `src/office/cinema.js`, new `src/office/walker.js`, `src/main.js`, `src/player/input.js`, `src/player/controller.js`, `tests/cinema-*`, new `tests/walker-*`, `tests/e2e-modes.eval.js`, `tests/smoke.mjs` | standing up, walking the floor, using things, sitting down, pointer lock while standing, the windier dive, all wiring of the new modules in `main.js` |
| S director | `src/story/story.js`, `src/story/chapters.js` (office and arrival numbers only), new `src/story/arrivals.js`, new `src/story/office-words.js`, new `src/ui/office-ui.js`, `styles/office-story.css` (already linked in `index.html`), `tests/story-engine.test.js`, new `tests/story-arrivals.test.js` | the opening lines, the office stretches with their errands, the five arrivals' choreography across R, H, D, C and A, the flat lines for using things |
| A sound | `src/audio/*`, `tests/audio-*` | the lights' hum and their dying, the silence, the cooler, the printer and its pages, the shredder, the locked door, footsteps on carpet, the flat chime, the sourceless wind, the sheep indoors, the dive |

## Decisions already made (do not reopen)

- **Coordinates.** As in phase 3, everything other lanes read from `game.office` is in island coordinates. The room is axis-aligned there (a quarter-turn yaw and a whole-block offset), so a box in the room is a box in the island.
- **The room.** Interior about 20 blocks wide, 14 deep and 3 high. Three rows of four desks, every desk facing the front wall. Your desk is in the front row, second from the left as you sit, so nothing stands between it and the lake when the walls peel. The clock is on the front wall. The window with its blinds is on the back wall, behind you. The door is on the east wall. The water cooler is in the back west corner (the walk there turns your back on your desk). The printer is against the back wall on the east side. The shredder is on the west wall near the front. The filing cabinets run along the west wall with a one-block gap behind them (the sheep comes out of it). The plant and the noticeboard are by the door. Five rows of strip lights run across the room, parallel to the desk rows.
- **Posture.** In the office you are `'seated'` (the mouse is the computer's cursor, as in phase 3) or `'standing'` (pointer locked, W A S D walks, the mouse looks, left click uses the thing under the crosshair).
  - Stand up: a W, A, S, D or Space keydown while seated, when no text field of the desktop has focus, no cinema move is running and the story has not locked the chair.
  - Sit down: left click your own chair from within 2.5 m. The story can also seat you.
  - Standing walks at an office pace (about 2.2 m/s), with no sprint and no jump.
- **You cannot leave.** The room's walls are solid and the door is a thing you use, never a way through.
- **Your screen is DOM, the other eleven are meshes.** Lane D draws your screen (the page fitted to the monitor, as in phase 3). Lane R draws the other monitors. Lane H renders the live island into a texture; it shows on your monitor's screen quad, which is visible wherever lane D's page is transparent.
- **Paint in the office is a memory map.** The office materials already paint wherever their memory map says so. Lane H gives the office its own map (room-sized, about 4 texels a block) instead of the blank 1 x 1 one, so colour can spread over the carpet, the desks and the walls with the island's own watercolour look.
- **Sound follows events.** Lanes emit the events below on `game.bus`; lane A turns them into sound. Nobody else plays office sounds directly, except the story's `audio.play('office:hush', ...)` and the music calls it already makes.
- **The story sequences, the lanes perform.** Lane S calls the methods below in order and waits on their Promises with its own guards (`cue`, `poke`). No lane starts an arrival by itself.
- **Timings** come from `docs/STORY.md` "Pacing": the first office stretch about 75 seconds to *Play* including the opening lines, later ones 15 to 40 seconds, *Play* pulls you in after 15 seconds.

## Contracts

Every method that takes time returns a Promise that always settles.
Every method is safe to call in any state and at any stage (a no-op if there is nothing to do).

### R: `game.office` (additions to phase 3's `createOffice(game)`)

Everything phase 3 exposed stays (`world`, `seat`, `monitor`, `blinds`, `spots`, `setStage`, `props.blindsGlow / cupFlower / drips / lamp / dawn / peel`, `playEnding`, `placeMeadowDesk`, `meadowDesk`, `hitMeadowDesk`, `update`).
`seat` and `monitor` are your own desk's.
New:

| Field | Shape | Meaning |
|---|---|---|
| `bounds` | `{x0, z0, x1, z1, floorY, ceilY}` | the interior, island coordinates |
| `desks` | `[{i, row, col, mine, seat: {x, y, z, yaw}, monitor: {x, y, z, w, h, normal, right, up}, top}]` | all twelve; `mine` is true for yours; `top` is the desk top's y |
| `spots` | adds `cooler, printer, tray, shredder, cabinets, gap, plant, board, door, clock, farWall, aisle` | points `{x, y, z}`; `tray` is where the printer's pages come out; `gap` is where the sheep steps out from behind the cabinets; `farWall` is the middle of the wall that glows in arrival 4 (the west wall); `aisle` is an array of floor points from the printer to your chair |
| `things` | `[{id, kind, x0, y0, z0, x1, y1, z1}]` | usable things as boxes; kinds `door, clock, blinds, cooler, printer, shredder, desk, cabinet, plant, board, chair`; `chair` is only your own; ids are unique (`desk-3`, `cabinet-2`) |
| `ground` | `{get(x, y, z), boxes}` | what `src/player/physics.js` needs to walk a body in island coordinates: `get` returns a solid block id for the shell and 0 inside; `boxes` are the furniture as `{x0, y0, z0, x1, y1, z1}` (desks, cabinets, cooler, printer, shredder, plant). Chairs are not solid. |
| `stand` | `{x, y, z, yaw}` | where your feet are when you stand up from your chair, clear of every box |
| `props.lightsOut(seconds)` | Promise | the strip-light rows go out one at a time, from the row farthest from your desk to the nearest, then your lamp; emits `office:clack {row, x, y, z}` per row and `office:lights {lit, of}` |
| `props.lightsOn(seconds)` | Promise | the opening: the rows stutter on, back to front; same events |
| `props.blackout(on)` |  | every light and every glow in the room off at once, your monitor's included (arrival 4); `false` restores what the stage has |
| `props.monitors(mode, opts)` | Promise | the other eleven screens: `'inbox'` (the rest state: the same grey inbox, unread), `'off'`, `'dot'` (one small dot of colour on black), `'island'` (lane H's texture, see `haunt.texture`); `opts.seconds` changes them one by one over that long, `opts.order` `'random'` or `'far'` (farthest from your desk first) |

- `setStage(n)` rests the room as arrivals 1 to n left it: from stage 4 the strip lights stay off; from stage 5 the other monitors show `'island'`.
- The peel takes the whole room: walls and ceiling roll up, the floor sinks, and the other desks and every fixture go down with the floor. Only your desk, chair, computer, lamp and cup are left in the meadow.
- The room's own look stays phase 3's pencil grey. Nothing lane R builds is in colour.
- Land `bounds`, `desks`, `spots`, `things`, `ground` and `stand` first (your first commits), with plain boxes if need be, because lanes H, C and S build against them; then make the room good.

### H: `game.office.haunt` from `createHaunt(game, office)`

`main.js` (lane C) creates it after the office and calls `haunt.update(dt)` every frame after `office.update(dt)`.

| Method | Meaning |
|---|---|
| `paint.stamp(x, z, r, v, keep)` | paint the office's surfaces around island point x, z: radius r blocks, strength v 0..1; `keep` true stays for good, false fades over a few seconds |
| `paint.clear()` | back to grey (a fresh story) |
| `bleed(seconds)` | colour runs out of your screen: over the desk top, down the legs, a pool on the carpet under the desk. Stays. |
| `pathTo({x, z}, seconds)` | a painted path across the carpet from your chair to that point, growing from the chair outward and avoiding furniture. Fades once you have sat down (`clearPath()`). |
| `live(on)` | render the island, live, into `haunt.texture` and show it on your monitor's screen quad: the view from where the island player stands (`game.localPlayer`), at about 30 frames a second, with grass, creatures and sky moving |
| `texture` | the THREE.Texture of that view (lane R shows it on the other monitors in `'island'` mode) |
| `leaves(rate)` | painted leaves drifting out of your screen into the room; 0 stops |
| `pages(seconds)` | arrival 2: the printer prints small paintings (a tree, the lake, a sheep), faster and faster; they spill from `spots.tray`, blow along `spots.aisle` toward your desk in a wind with no source, slap flat onto the other monitors as they pass, and the last lands on your screen. Resolves when that page lands. Emits `office:printer {on}` and `office:page {x, y, z}`. Some pages stay on the carpet and the walls for good. |
| `grass(seconds)` | arrival 3: painted grass and small flowers push up through the carpet round your chair and spread down the aisle. Stays. |
| `sheep(action)` | `'walk'`: a sheep in full colour steps out of `spots.gap`, crosses between the desks, stops near your chair and looks at you (resolves then); `'idle'`: it lives on the floor from now on, wandering slowly; `'sleep'`: asleep beside your chair; `'leave'`: it walks out onto the meadow (the ending). Emits `office:sheep {kind: 'bleat' | 'step', x, y, z}`. |
| `fireflies(v)` | 0..1: fireflies rising out of the grass and drifting through the room |
| `wallGlow(v)` | 0..1: the far wall glows like paper lit from behind and the island's night horizon shows through it in thin lines: trees, the hill, a moon |
| `sunlight(v)` | 0..1: real, warm sunlight through the blinds and across the floor |
| `rush(seconds)` | the dive: leaves and pages rush past the camera |
| `setStage(n, {instant})` | the room as arrivals 1 to n left it (the desk stain; the pages and warm blinds; the grass and the idle sheep; the fireflies; the sunlight and the sleeping sheep) |
| `update(dt)` | every frame, cheap |

- Never horror: nothing with a face, nothing that chases, no flashes.
- Everything H draws is in the island's painted look (use the island's materials and palette); that contrast with lane R's grey room is the whole effect.
- During the peel (`props.peel` rising) the grass and flowers stay, the pages blow away, the fireflies fade.

### D: `game.desktop` (additions to phase 3's `createDesktop(game)`)

| Method | Meaning |
|---|---|
| `showGameWindow(variant)` | variants `'first' \| 'pages' \| 'spreadsheet' \| 'drips' \| 'final'`, as it looks on your own screen (below). Emits `desktop:opening` when colour first shows. Resolves when *Play* can be clicked. |
| `dot(on)` | your screen black with one small dot of colour in the middle (before `'first'`) |
| `blackout(on)` | your screen fully dark, cursor included (arrival 4) |
| `showBreak()`, `hideBreak()` | the mandatory movement break: a pop-up that cannot be dismissed, "You have been seated for 4 hours. Walk to the water cooler and back.", with the keys drawn (W A S D, mouse). Emits `desktop:break {open}`. |
| `nextTask(name)` | adds tasks `'restore'` (drag the FINAL files back out of Archive; follows `'files'`), `'print'` ("Print the report.") and `'shred'` ("Shred the report."). Print and shred are errands: their window says where to go and they finish only when the story calls `finishTask`. |
| `finishTask(name)` | completes the current task from outside (an errand done in the room) |

- The five arrivals on your screen:
  - `'first'`: from the dot, watercolour soaks outward with a wet, uneven edge until the whole screen is the live island (the page turns transparent there, lane H's texture shows through). Then *Memory Game* in handwriting and a crayon *Play*.
  - `'pages'`: a painted page slaps flat onto the screen (lane H's last page lands at the same moment), and its paint soaks out into the live island.
  - `'spreadsheet'`: phase 3's cells painting themselves into the tree and the sheep, then the live island grows out of the grid.
  - `'drips'`: the Sync bar runs backwards to zero and keeps going below it; later paint drips and the window opens (the story calls `blackout` in between).
  - `'final'`: it opens by itself, as in phase 3; over the live game it is simply there for `refuseClose()`.
- The game window keeps a title bar with its close button (the ending needs it).
- The work feels flatter: a flat chime and "Saved." (`desktop:task {name, done: true}` is what lane A hears), every finished task adds two to the list, the menu bar's corner reads `Tue 11:56` and `Day 4,015`, the cursor is grey, no colour anywhere until an arrival.
- The computer ignores the mouse and keys while you are standing (`game.walker.posture`).
- "Back to work.": the colour drains from the screen in about a second.
- The office controls panel (`hud.js`): seated it shows "Mouse: use the computer" and "W A S D: stand up"; standing it shows "W A S D: walk", "Mouse: look", "Click: use" and "Click your chair: sit down". Standing also shows the island's crosshair.

### C: `game.walker` from `createWalker(game)`, and the wiring

| Field | Meaning |
|---|---|
| `posture` | `'seated'` or `'standing'` |
| `standUp()`, `sitDown()` | Promises; the view rises out of the chair to `office.stand`, or settles back into `office.seat`, in about 0.7 s |
| `lock(on)` | the story holds you in the chair (or on your feet) during a scripted moment |
| `pos`, `eye`, `yaw`, `pitch` | where you are while standing (feet, eye, view), island coordinates |
| `target` | the thing under the crosshair within 2.5 m (`office.things` entry) or null |
| `update(dt)` | every frame in the office layer |

- Events: `office:posture {posture}`, `office:use {id, kind, x, y, z}` (a left click on a thing; the chair sits you down instead), `office:step {x, y, z}` (each footstep while walking), `office:target {id, kind}` or `{id: null}` when it changes.
- Standing uses `src/player/physics.js` `moveBody` against `office.ground`, eye height 1.62, and can never pass `office.bounds`.
- Standing locks the pointer through `game.input` (the keydown that stands you up is the gesture); sitting releases it. Losing the lock while standing (Esc) pauses, as in the island.
- `cinema.look` and `cinema.lookAt` turn the standing view too; while `cinema.active` you do not walk.
- `dollyIntoMonitor` is faster and windier: a short field-of-view kick, and it calls `office.haunt.rush(seconds)`.
- `main.js` wiring, each with a no-op fallback like the phase 3 modules:
  - `./office/walker.js` `createWalker(game)` as `game.walker`, updated after the cinema in the office layer;
  - `./office/haunt.js` `createHaunt(game, game.office)` as `game.office.haunt`, updated right after `game.office`;
  - `./ui/office-ui.js` `createOfficeUi(game)` as `game.officeUi`, updated with `game.storyUi`;
  - the no-op office (`noOffice`) gains the new fields and `haunt`.
- `tests/smoke.mjs` removes `requestPointerLock` from its pages (a hidden Chrome that gets the lock grabs the real cursor). Keep that; make the evals you own pass with it.

### S: the office director

- **The opening** (a fresh story only): black, the two lines of `docs/STORY.md` one after the other (about 3 s each) in `src/ui/office-ui.js`, then `props.lightsOn`, then the first stretch. A restored save skips the lines.
- **Office stretch 1** (about 75 s with the opening): seated at the inbox; about 20 s in, `desktop.showBreak()`; when you reach the cooler (within 2 m of `spots.cooler`, or `office:use` on it) arrival 1 starts. If you have not stood up 25 s after the break appeared, arrival 1 starts with you in the chair.
- **Arrival 1, the first colour:** `audio.play('office:hush')`, `props.lightsOut(4)`, `props.monitors('dot')` and `desktop.dot(true)`, the other monitors off one by one (`props.monitors('off', {seconds: 2.5})`), then `desktop.showGameWindow('first')` with `haunt.live(true)` and `haunt.bleed(3)`; if you are standing, `haunt.pathTo(your feet, 3)` and wait for you to sit (`office:posture`), with `haunt.leaves(1)` once you are within 4 m. The lullaby starts on `desktop:opening`, as in phase 3.
- **Stretch 2 and arrival 2, the printer:** one short task, then `'print'`; when you reach the printer (or after 20 s), `haunt.pages(8)` with `props.blindsGlow` rising and `story:birds`; when it resolves, `desktop.showGameWindow('pages')`. You walk back and sit.
- **Stretch 3 and arrival 3, the sheep:** the spreadsheet; phase 3's cells, bleat and cup flower, plus `haunt.grass(5)` and `haunt.sheep('walk')`, then the window grows out of the grid.
- **Stretch 4 and arrival 4, the dark:** Sync; the bar goes below zero; `props.blackout(true)` and `desktop.blackout(true)` for two seconds; then `haunt.fireflies(1)`, `haunt.wallGlow(1)`, phase 3's drips, and `desktop.showGameWindow('drips')`.
- **Stretch 5 and arrival 5, the morning:** `haunt.sunlight(1)` rising with `props.dawn`, birds, `haunt.sheep('sleep')`, `props.monitors('island', {seconds: 3})`, then `desktop.showGameWindow('final')`.
- **Stages.** `stage(n)` also calls `haunt.setStage(n)`. A restored chapter starts with the room as its earlier arrivals left it.
- **Using things.** On `office:use`, show the thing's flat line (the table in `docs/STORY.md`) in grey type at the bottom of the view for about 2.5 s (`office-ui.js`, words in `office-words.js`). The door also rattles (lane A hears the same event).
- **Errands.** `'print'` finishes when you use the printer or arrival 2 starts; `'shred'` (offered in later stretches) when you use the shredder. The office never waits on you: every stretch has a longest time after which its arrival starts anyway.
- **Chapters are untouched in part 1**: goals, thoughts, nudges, end conditions and the painted path stay as they are. Only `STORY.autoPlay` drops to 15 and the ending's `refuseWait` to 10.
- Keep the debug hooks (`debug.office()`, `play()`, `goal()`, `skip()`, `goto()`, `hurry()`) working: the evals drive the story with them.

### A: sound

One-shots and loops in the office's own flat, dry sound, placed in space when the event carries a position.

| Hears | Plays |
|---|---|
| `office:lights {lit, of}` | the strip lights' hum, its level following how many rows are lit; none at 0 |
| `office:clack {row, x, y, z}` | a heavy relay clack at that row |
| `audio.play('office:hush', {seconds})` | the room tone and the computer's fan cut to true silence at once |
| `office:step {x, y, z}` | a footstep on carpet |
| `office:use {kind, x, y, z}` | cooler: one glug; door: a rattle and a refusing beep; printer: a dry click; shredder: a short grind; cabinet: a hollow drawer; the others: nothing |
| `desktop:task {done: true}` | a flat, slightly cheap chime |
| `desktop:break {open: true}` | a system alert |
| `office:printer {on}`, `office:page {x, y, z}` | the printer running; one page slapping or fluttering |
| `office:sheep {kind, x, y, z}` | a bleat, or hooves on carpet |
| `audio.play('office:wind', {seconds})` | the wind with no source (arrival 2 and the dive) |
| `desktop:opening` | unchanged: the story starts the music |

- From stage 4 the hum never returns; the room tone is the fireflies' quiet and, from stage 5, birds through the glass.
- The first sound that is not the office is still the lullaby's first notes.
- Offline renders of each new sound for someone to listen to (as phase 3's `tests/audio-proof.eval.js` did), and say where they are.

## Done (part 1)

Unit tests green, `node tests/smoke.mjs` clean in story mode (no `[boot]` stub lines, no page errors, 60 fps at 1280 x 800), proof screenshots of your lane's work, and a lane report at `.claude/lane-reports/<lane>-p4.md`.
An integration pass follows once part 2 is in.
