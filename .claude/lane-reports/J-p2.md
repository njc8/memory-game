# Lane report: J-p2 (story and menu UI, phase 2)

Task: the title mode picker and join form, the host/join first cards, the room code on pause, the story's grey work list and crayon notebook (doodles, ticks, strike-through, ending card), the creature name card and floating names.

## Files touched
- `src/ui/story-words.js` - every word the story UI says, plus `modeHref` (the `?mode=` URLs, keeping `relay` and `debug`), `readLaunch`, room/name cleaning, `clockText` for inbox stamps. Pure, tested in `tests/ui-story-words.test.js`.
- `src/ui/story-crayon.js` - seeded crayon drawing on canvas: wobbly strokes with a second thinner pass, zig-zag scribble fills over a faint wash, a punched-out paper grain, the 12 doodles (`DOODLES`), `paintBox`, `tickStroke`, and `crayonStroke(...).draw(g, progress)` for anything that draws itself in.
- `src/ui/story-ui.js` - `createStoryUi(game) -> { update(dt), el }`: the work list, the notebook, the ending card.
- `src/ui/menus.js` - `showTitle({canContinue, launch})`: picker (Story / Multiplayer -> Host a world / Join a world -> form) or, when `launch.mode` is host/join, the launch card with Begin. Pause card: room code when hosting; multiplayer pause cards lead back to the title instead of "Forget this world". New `menus.navigate(url)` (tests replace it).
- `src/ui/notes.js` - `openNameEditor(entityId)`, floating names, `close()` closes either card, `isOpen` covers both.
- `styles/story.css` (+ its `<link>` in `index.html`) - all lane J phase 2 styles.
- `tests/ui-story.eval.js` - the smoke proof (title flows, URLs, launch cards, pause, story pages from a fake `game.story`, naming, per-frame cost).

## Key decisions
- The state is the truth, events only wake things up. Each frame `update` compares `game.story.state` (phase, inbox, 12 flags) with what is drawn. If the engine has no state, a shadow built from `story:*` payloads stands in.
- Load versus live: whatever changed before the first frame in a visible mode is a load (or `fromJSON` with `restored`), drawn as it stands; afterwards changes animate. A change while the satchel or a menu is open waits and animates when play resumes.
- Visible modes: play, resuming, note, name. Hidden in inventory, pause, title, dead, like the HUD.
- Doodle outlines are a separate black canvas used as a CSS mask over `background: var(--ink)`, so they follow day ink and turn to chalk at night with no redraw. Crayon fills are fixed accents (like `--hurt`). At night the indigo page with chalk outlines reads like crayon on dark paper.
- The work list is the one place that does not use paper/ink: it keeps its own cool `--work-*` greys and a system font stack, because the design makes it the only digital thing in the game. It dims a little at night.
- Rows: four while the work list is alone, two once the notebook is in (trimmed only after the strike is drawn, so the strike never re-fits a collapsing panel), none at done. Pinned line per phase: "Process the papers on your desk", none, "Finish the last papers on your desk", "All caught up".
- Sounds reuse lane A's names: a tick plays `unlock` (the small bell chime), the strike plays `note:write` (pencil), the ending card plays `group`. No story-specific sound exists.
- The title picker keeps the old save flow behind "Story": with a save it asks Return to the memory / Start a new memory (confirm in card), so a gallery laptop's next visitor sees the choice.
- A link like `?mode=join&room=ABCD` that reaches the picker opens straight on the join form with the code filled; the last name typed is remembered in localStorage.
- The host's room code uses Figtree bold, letter-spaced, in a dashed box, not Caveat: it must be read from across a room, and handwriting blurs I/1 and O/0.
- Floating names skip `type === 'player'` and anything with `playerId` (remote players already carry a 3D name tag from `src/entities/view.js`). Pool of 8 nodes, 22 blocks, hidden behind opaque blocks, a small `--hurt` heart before the name.
- The name card shows the notebook's sheep-and-heart doodle, so naming a sheep visibly answers that doodle.
- Tall screens (height of 1000 px or more) scale the story column 1.15x; canvases are drawn at no less than 1.5x so that stays crisp on 1x monitors.

## Dead ends
- My join form first used the class `.lh-join`, which lane U's HUD already uses for the "/" between key chips: it broke the "1-9 / scroll" row and faded the Join button to 0.6 opacity. Renamed to `.lh-joinform`; the eval screenshots show both fixed. Grep `styles/hud.css` before naming an `lh-` class.
- A fist drawn as a sleeve plus a rounded block did not read; four stacked finger segments with a thumb line does. A diver with both arms together read as a stick with a racket; arms in a V and a thicker body read as diving.
- A crescent made of two right-side arcs came out as a thin ")". The fat C is the outer circle round the left plus a shallower inner arc through the same tips.
- A strike from 66% to 36% of the panel height looked like a wavy underline once the panel shrank. Corner to corner (84% to 14%) plus a lighter return stroke reads as crossed out.

## Gotchas / non-obvious constraints
- `clip-path` (the torn edge) clips a `filter: drop-shadow` on the same element: the shadow lives on an outer element (`.st-book`, `.st-end`), the clip on the inner one (`.st-page`, `.st-end-card`).
- `#ui > * { pointer-events: auto }` in base.css: full-screen or column layers need `#ui > .st-story { pointer-events: none }` (id specificity).
- The story world starts inside the cabin, so an eval that spawns a creature "in front" may put it on the roof. `tests/ui-story.eval.js` searches for a flat open patch first.
- `game.menus.navigate` must be replaced in evals, or a title button leaves the page and the smoke run dies.
- Per-frame cost (smoke, 1280x800): `storyUi.update` median 0 ms, p95 0.1 ms; `notes.update` (signs + names) p95 0.1-0.2 ms. Doodles are drawn once at creation (about 12 x 2 small canvases); ticks, the strike and the ending underline redraw only while they move.
- Smoke fps fell from 61 to 31 midway through this lane's runs. An alternating test (story pages hidden then shown, four times in one run) gave 31/31 every time, so it is not this lane: other lanes' headless Chrome shared the machine (the `gallery-smoke` slot was held 14+ min), or something else changed.

## For the orchestrator (outside lane J)
- Lane U's first-minute goal line ("Hold left click on a tree", `src/ui/hud-words.js` GOALS) shows during the story prologue at the desk, next to the work list's "Process the papers on your desk". It contradicts the prologue and the almost-wordless design. Suggest hiding the goal line in story mode.
- `hud.js` shows the HUD in mode `note` but not `name`, so the hotbar and hearts vanish while naming a sheep. Adding `'name'` to its SHOW set would match the sign card.
- 5 networking tests fail in the shared tree right now (`tests/net-game.test.js` and friends: "creative: everything remembered", respawn count). Not lane J.
- A dedicated story tick chime would need a sound in `src/audio/sfx.js` (no phase 2 owner); today ticks reuse `unlock`.

## Useful for
- future work touching: `src/ui/story-*.js`, `styles/story.css`, the title/pause cards in `src/ui/menus.js`, names and the name card in `src/ui/notes.js`, any new crayon art (reuse `pen`, `crayonStroke`, `grain`, and the ink-mask trick).
