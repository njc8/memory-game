# Phase 4: Story mode v3

Design: `docs/STORY.md` (v3; read it twice, it is the spec).
Rules: `docs/lanes/README.md` (git protocol, testing, quality bar) and `docs/ARCHITECTURE.md`, with these differences:

- The shared worktree is `.claude/worktrees/phase4` (branch `phase4`), not `game-v1`.
- Lane reports go to `.claude/lane-reports/<lane>-p4.md`.
- Screenshots and scratch output go under `/private/tmp/claude-501/gallery-<lane>4/`.
- Headless Chrome only through `node tests/smoke.mjs` (it takes a heavy slot itself), one run at a time per lane, and no more runs than you need: a person is using this Mac while you work.
- Multiplayer must keep working exactly as now; story v3 only changes `?mode=story`.

Phase 4 is built in two parts, running at the same time on disjoint files.
**Part 1: the office** (six lanes: R, H, D, C, S, A).
**Part 2: the island** (seven lanes: P, N, E1, E2, K, W, J), at the end of this page.
Lane S wires part 2 into the story director after its part 1 work is done.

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

# Part 2: the island

Design: `docs/STORY.md` sections "The chapters", "Creatures of the night", "Clicks, the satchel and chests" and "The hand".
Same rules as part 1.
These changes apply to multiplayer too, except where a contract says story only.

## Part 2 lanes and files

| Lane | Owns | Builds |
|---|---|---|
| P clicks | `src/player/interaction.js`, `tests/player-interaction.test.js`, `tests/player-helpers.mjs` | left click places a held block, breaking needs a tool or an empty hand, a click opens a chest, sketched cells can be clicked |
| N hand | `src/player/hand.js`, `src/player/hand-models.js`, `src/player/hand-blocktex.js`, new `tests/hand-*` | the squared-off arm that replaces the mitten |
| E1 creature looks | `src/entities/models.js`, `src/entities/view.js`, `src/entities/particles.js`, new `tests/entities-models.test.js`, new `tests/entities-looks.eval.js` | the zombie and the skeleton redrawn, the spider and the blot drawn and animated, the blot's burst |
| E2 creature behaviour | `src/entities/types.js`, `src/entities/ai.js`, `src/entities/spawner.js`, `src/entities/entities.js`, `src/entities/sync.js`, `src/config.js`, `tests/entities-ai.test.js`, `tests/entities-spawner.test.js`, `tests/entities-sync.test.js`, `tests/entities-sync.eval.js` | the spider's and the blot's behaviour, the horde the fight chapter asks for, two-hit monsters during the fight, the new story save key |
| K chests | `src/world/world.js`, `src/core/authority.js`, `src/core/save.js`, `src/net/*`, `src/ui/inventoryScreen.js`, `styles/inventory.css`, `tests/net-*`, new `tests/chests-*`, `tests/items.test.js` | what a chest holds, taking and leaving, the chest screen, saving and multiplayer sync, the crayon ring on a satchel item |
| W world | `src/world/gen.js`, `src/world/gen-places.js`, `src/world/gen-story.js`, `src/world/gen-mine.js`, `src/world/gen-plants.js`, `tests/gen*` | the kid's ruined house and its sketched cells, what the two story chests hold, the rubble in the mine's doorway |
| J steps and hints | `src/ui/story-ui.js`, `src/ui/story-crayon.js`, `styles/story.css`, new `src/story/steps.js`, new `src/story/fight.js`, `src/story/triggers.js`, new `tests/story-steps.test.js`, new `tests/story-fight.test.js`, `tests/story-triggers.test.js`, `tests/story-ui.eval.js` | the step line, the crayon ring and the edge arrow, the four tallies, and the pure rules behind them |

Part 1 lanes also get small part 2 jobs in their own files: C (`main.js`: Esc in the satchel, the chest overlay, loading generated chests), D (`hud-words.js`: the controls panel's words), H (`renderer.js`: `memory.erase`), and S (the story director: wiring the steps, the fight and the sketch, after its part 1 work).

## Decisions already made (do not reopen)

- **The hand and the creatures are this game's own drawings.** A squared-off arm in our paper grain and ink line; a zombie, a skeleton and a spider as anyone would draw them in this style; and the blot, which is our own creature. Nothing is copied from another game's art.
- **Clicks.** Exactly the rules in `docs/STORY.md` "Clicks, the satchel and chests".
- **Nothing runs out,** so a chest is a shelf of item keys: taking copies a key into your satchel and remembers it; leaving copies a key from your satchel into the chest.
- **The fight.** Chapter 4 only. Ten of each of the four kinds (one table of numbers in `src/story/fight.js`), a horde of up to 14 alive at once around the house, every monster down in two hits of the wooden sword while the fight is on.
- **The blot never breaks blocks.**
- **The story save key becomes `memory-game-save-v3`** (the island changes: the ruin, the rubble, the chests), so phase 3 saves are left alone.

## Contracts

### P: clicks (`src/player/interaction.js`)

- Holding a placeable block: a left press places it exactly as a right press does today (same repeat while held). Holding anything else or nothing: left hold breaks, as today.
- A creature under the crosshair (`chooseTarget` says `'entity'`): a left click always hits it, whatever is held.
- A chest block under the crosshair: a press of either button calls `game.openChest(x, y, z)` (lane C adds it; guard for its absence) instead of breaking or placing; with Shift held, the press places against it as on any block. A left hold on a chest with a tool or an empty hand still breaks it after the usual time, but only if the press lasts longer than 0.3 s (a click opens, a hold breaks).
- **Sketched cells** (story only). `game.sketch` is null or `{ has(x, y, z), fill(x, y, z, playerId) }` (lane S provides it). While it is set, the view ray stops at the first sketched cell within reach that it passes through before any solid block, that cell is the target (highlight it like a block), and a press of either button calls `game.sketch.fill(x, y, z, playerId)`.
- `interaction.target` keeps reporting what is under the crosshair, with `kind: 'sketch'` for a sketched cell.
- The meadow desk rule and everything else in the file stay as they are.

### N: the hand

- `buildMitten()` is replaced by `buildArm()`: a squared-off forearm and a blocky fist (boxes, straight edges, a slight bevel at most), skin in this game's paper grain with the ink outline every other model has, sized and posed so it sits where the mitten sat and never covers more of the view than the mitten did.
- Every held model, pose, swing, mining and placing animation keeps working; retune poses where the new fist changes the grip.
- Not a copy of any other game's arm: no borrowed texture or pixel pattern.

### E1: creature looks

- `MODELS.zombie`, `MODELS.skeleton` redrawn and `MODELS.spider`, `MODELS.blot` new, per the table in `docs/STORY.md` "Creatures of the night". Each must read at a glance from twenty blocks away, by day and at night.
- The spider has eight legs moving in two alternating sets; the blot wobbles as it walks.
- `view.js` reads two presentation numbers that lane E2 sets on the entity: `e.leap` (0..1: the spider crouching, 1 at the jump) and `e.swell` (0..1: the blot swelling and trembling before it bursts). With neither set, they draw at rest.
- The blot's burst: on `entity:burst {x, y, z}` (lane E2 emits it) an ink splash in `particles.js`: dark drops flying out and falling, no flash.
- `CAPACITY` in `view.js`: zombie, skeleton, spider and blot at least 24 each (the fight has many at once).
- `tests/entities-looks.eval.js`: every creature posed side by side by day and at night, the spider mid-leap, the blot swollen, a burst.

### E2: creature behaviour

- `TYPES.spider` (kind `monster`; fast, about 3.4 m/s chasing; from 3 to 6 blocks away it crouches for half a second, `e.leap` rising, then leaps at the player; a hit on landing; 10 hp) and `TYPES.blot` (kind `monster`; quiet, about 2.2 m/s; within 2.5 blocks it stops and swells for 1.5 s, `e.swell` rising, then bursts: `entity:burst {x, y, z}` on the bus, 6 damage falling off to 0 at 4 blocks through `game.authority.damagePlayer`, a strong knockback, `game.renderer.memory.erase(x, z, 5)` if that method exists, and it is gone with `entity:died {by: null}`; hitting it while it swells knocks it back and resets the swell; 8 hp).
- Both join the ordinary night's `MONSTER_WEIGHTS` and the snapshot format (`sync.js`), like the zombie and the skeleton.
- `game.entities.horde(opts)`: `opts` `{types: ['zombie', ...], alive: 14, around: {x, z}, ring: [9, 20], twoHits: true}` or `null` to stop. While set, the spawner keeps `alive` monsters of those types alive around that point, spawning in the ring out of the player's view when it can, ignoring the time of day, the first-night half cap and the safe radius round the spawn, but never inside a lit room (block light above 6, as today). `types` can change while it runs (a full tally drops a kind): call `horde` again. With `twoHits`, a monster's health is set so two hits of the wooden sword (`game.items.damageOf('wood_sword')`) beat it.
- `entity:died {id, type, by, x, y, z}` stays as it is; `by` is the player's id only when a player's hit beat it.
- `src/config.js`: the story save key becomes `memory-game-save-v3` (update its comment), and any `mobs` number you need.

### K: chests

- `world.chests`: a `Map` from `'x,y,z'` to `{items: [keys], once}` (at most 27 keys, no duplicates). `world.chestAt(x, y, z)` gives that entry or null (a chest block with no entry is an empty chest); `world.setChest(x, y, z, items, once)` and `world.applyChests(saved)` fill them. Breaking a chest block removes its entry.
- `game.authority.chestTake(playerId, x, y, z, key)`: the key must be in that chest; the player remembers it and it lands in their satchel (through `game.memories.collect(player, [key], {source: 'chest'})`, which is the only way items are remembered); the chest keeps it unless the chest was filled by the world (see `once`).
- `game.authority.chestPut(playerId, x, y, z, key)`: the player must hold the key in a slot; the chest gains it (if it has room and lacks it).
- Chests the world filled (lane W's `chests` list, loaded by `main.js`) are marked so that a taken thing leaves the chest: the kid's torch and the kid's diamond are there once.
- Events: `chest:changed {x, y, z}` and `chest:taken {x, y, z, key, by}`.
- Saved with the world (`src/core/save.js`) and synced in multiplayer like signs' notes are (the welcome carries every chest; changes go through the host).
- The chest screen opens in the satchel's own mode (`'inventory'`), not a mode of its own: `game.openChest(x, y, z)` in `main.js` opens that overlay and calls `openChest`.
- `game.inventoryScreen.openChest(x, y, z)` (true when it opened, false when there is no chest block there): the chest's shelf above, your satchel and hotbar below, in the satchel card's own paper style; click to take, click a satchel thing to leave a copy; `close()` as today. `isChestOpen`, `chestAt`.
- `game.inventoryScreen.highlight(key)` (null clears): a crayon ring round that item wherever the open screen shows it (the Remembered tab's craft tile, a chest's shelf). Lane J's `story-crayon.js` draws crayon; you may import from it, not edit it.

### W: world (story mode's island)

- **The ruin.** The cabin is the kid's old house after eleven years: part of the roof fallen in, one corner collapsed, a little rubble and tall grass on the floor, no torch in or near it (the door torch and the corner torch go). It must still read as a house from the yard. What is missing is 11 to 14 cells, each reachable from the ground outside or the floor inside (within 4.5 blocks of where a player can stand, in line of sight), the same for a given seed.
- `places.house`: `{x0, z0, x1, z1, floorY, door: {x, y, z}, chest: {x, y, z}, sketch: [{x, y, z, id}], inside: {x0, y0, z0, x1, y1, z1}}`: the footprint, the doorway's lower cell, the chest, the missing cells with the block each one had (planks, logs, roof bricks), and the box that counts as inside the walls.
- `places.chests`: `[{x, y, z, items: [keys], once: true}]`: the house chest holds `['torch']`, the mine's chest `['diamond']`.
- `mine.rubble`: `[{x, y, z}]`: two blocks of cobblestone filling the mine's doorway (a wooden pickaxe breaks them). `mine.route` keeps passing through those cells; its walkable test treats them as open.
- The crafting table stays in the house. The yard point, the path, the garden, the boulders, the meadow desk and the mine otherwise stay as they are.
- Generation stays deterministic per seed and inside its time budget; multiplayer's flat world is untouched.

### J: steps and hints

- `src/story/steps.js` (pure): for each chapter, its ordered steps as data (`id`, `text`, `keys` for keycaps, optional `count`), and `currentStep(chapter, facts)` that picks the first step whose condition is not met from a plain `facts` object (what is remembered, what is held and whether it is a block, sketched cells left and total, whether the chest is open, whether the torch is taken or placed, tallies, where the player is on the way to the mine, whether the rubble is gone). Texts exactly as the chapter table in `docs/STORY.md`, plus "Scroll to something that is not a block." when a breaking step finds a block in hand.
- `src/story/fight.js` (pure): the fight's numbers (`FIGHT = {each: 10, kinds: ['zombie', 'skeleton', 'spider', 'blot'], alive: 14, ring: [9, 20]}`) and a tally: `createTally()` with `count(type, by, playerId)`, `left()` (kinds still wanted), `done`, `toJSON` / `fromJSON`.
- `src/ui/story-ui.js` draws from `game.story.state`, which lane S will fill: `state.step` `{text, keys, n, of, done, pulse}` or null (the step line under the goal: a crayon tick and a slide to the next when it changes); `state.ring` `{x, y, z, kind: 'block' | 'cell' | 'point', r}` or null (a wobbly crayon ring drawn round that place in the world, and a crayon arrow at the edge of the view pointing the way to turn when it is off screen or behind you); `state.tallies` `[{type, n, of}]` or null (four crayon tallies under the goal, each with a tiny crayon drawing of its creature); `state.satchelRing` a key or null (passed to `game.inventoryScreen.highlight`). Everything phase 3 drew stays (the goal line, the nudge until lane S removes nudges, the thought, Things to do).
- Until lane S fills those fields, prove the UI with a smoke eval that sets them by hand.
