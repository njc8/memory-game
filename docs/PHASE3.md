# Phase 3: Story mode v2 (the office and the game on the screen)

Design: `docs/STORY.md` (read it twice; it is the spec). Rules: `docs/lanes/README.md` (git protocol, testing, quality bar) and `docs/ARCHITECTURE.md`.
Shared worktree: `.claude/worktrees/phase3` (branch `phase3`). Five lanes at once; edit only your files. Ask the orchestrator instead of guessing.
Multiplayer must keep working exactly as now; story v2 only changes `?mode=story`.

## Lanes and files

| Lane | Owns | Builds |
|---|---|---|
| O office | `src/office/officeWorld.js`, `src/office/props.js`, `src/render/renderer.js` (layer support only), `tests/office-*` | the office room as a tiny voxel world, its dark look, the supernatural props, `renderer.setLayer` |
| D desktop | `src/office/desktop*.js`, `styles/office.css` (+ link in `index.html`), `src/ui/hud.js`, `src/ui/hud-*.js`, `tests/desktop-*` | the fake grey computer, the six useless tasks, the Memory Game window and its five ways of appearing, the close-button moments, office-mode HUD |
| C camera | `src/office/cinema.js`, `src/player/controller.js`, `src/player/interaction.js`, `src/main.js`, `tests/cinema-*`, `tests/e2e*.js` | seated mode, scripted camera moves, the dolly into the monitor and the pull-out, wipes between layers, layer gating in main |
| S story director | `src/story/*`, `src/ui/story-*.js`, `styles/story.css`, `tests/story-*` | the chapter machine, objectives, the painted path, thoughts, the ending, the v1 notebook as "Things to do" after the ending |
| W world | `src/world/gen*.js`, `tests/gen*` | the kid's old mine in a cave reachable from the meadow, the chest with one diamond, the sign; returned positions |

## Contracts

**Layers.** `game.layer` is `'office'` or `'game'` (story mode starts in `'office'`; multiplayer is always `'game'`).

**O:** `createOffice(game) -> office` with `world` (a small `World`, about 12 x 8 x 12, meshed with the existing mesher and memory material), `seat {x, y, z, yaw, pitch}`, `monitor {x, y, z, w, h, normal}` (the screen rectangle in office space), `blinds {x, y, z}`, `setStage(n)` (0 to 5, applies the props of each interruption in `docs/STORY.md`), `props.blindsGlow(v)`, `props.cupFlower(on)`, `props.drips(v)`, `props.lamp(on)`, `props.peel(t)` (0..1, the walls peeling away to reveal the island), `update(dt)`.
`renderer.setLayer(layer)`: `'office'` draws only the office meshes in a dark pencil look (colour level 0, no sky, lamp and monitor glow); `'game'` draws the island as today. The paper post pass applies to both.

**D:** `createDesktop(game) -> desktop` with `open()`, `close()`, `isOpen`, `nextTask()`, `showGameWindow(variant)` (`'first' | 'blinds' | 'spreadsheet' | 'drips' | 'final'`), `hideGameWindow()`, `autoClose()` (the cursor glides to the close button by itself and "Back to work." appears; returns a Promise), `refuseClose()` (ending: the close button slides away, then blooms into a flower; Promise), `update(dt)`.
Emits `desktop:task {name, done}`, `desktop:play` (player clicked Play on the game window).
The desktop is a DOM layer fitted over the monitor rectangle (`renderer.project` of the corners) while seated and looking at the screen; the cursor is the real mouse (pointer lock off in the office).
In the office the HUD shows only an office controls panel ("Mouse: use the computer", "Drag: look around"); hotbar, hearts and goal line are hidden.

**C:** `createCinema(game) -> cinema` with `seat()`, `stand()`, `look(yaw, pitch, seconds)`, `lookAt({x, y, z}, seconds)`, `dollyIntoMonitor(seconds)`, `pullOut(seconds)`, `wipe('paint' | 'paper', seconds)`, all returning Promises, and `active` while a move runs.
Seated: no walking; drag (or pointer-locked mouse) looks around within about 110 degrees of the desk.
`main.js`: create `game.office`, `game.desktop`, `game.cinema` in story mode (defensive load like everything else), run interaction, entities and game time only in the `'game'` layer, keep both layers' player positions separately.

**S:** `createStory(game, places)` (same name, new machine) with `state {chapter 0..6, layer, step, done}`, `update(dt)`, `toJSON()`, `fromJSON()`. It sequences everything in `docs/STORY.md` using O, D and C, shows one goal line per chapter, paints the path toward the goal (`renderer.memory.stamp` along the route, a few blocks ahead of the player), shows each chapter's thought once, shortens chapter 4's night to about a minute (`time.speed`), and after the ending shows the v1 notebook as "Things to do".
A save made mid-story resumes at the start of the current chapter.

**W:** `generate(world, seed, {mode: 'story'})` additionally returns `mine {entrance, chest, sign}`: a cramped hand-dug tunnel off a cave mouth within about 40 blocks of the meadow, a wobbly line of torches, a chest, and a `sign` block whose text (`world.notes`) is `DONT TELL ANYONE`. Also return `meadowDesk {x, y, z, yaw}`, a flat spot in the meadow with a view of the lake for the ending.

## Done

Unit tests green, `npm run smoke` and `npm run e2e` clean, a new `tests/e2e-story2.eval.js` (lane C) that plays the whole story through debug hooks to the ending, proof screenshots of each interruption and chapter, lane report `.claude/lane-reports/<lane>-p3.md`. An integration agent follows.
