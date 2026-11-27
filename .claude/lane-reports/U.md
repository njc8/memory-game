# Lane report: U (HUD, controls panel, menus, words on signs)

Task: everything the player reads on screen in Memory Game: the title, pause, death and resume cards, the always-on controls panel, hotbar, hearts, toasts, first-minute goals, damage wash, time dial, and the words written on signs (floating text and the editor).
Follow-up (commit 856cdeb): the game was renamed from Lantern Hour, and writing moved from lanterns to the ordinary `sign` block (id 54); a lantern is only a light now.

## Files touched
- `src/ui/menus.js` - `createMenus(game)`: one overlay inside `#ui` that swaps paper cards (title, pause, death, resume). Buttons call only `game.start/resume/wake/forgetWorld` and `game.setSetting`.
- `src/ui/hud.js` - `createHud(game)`: crosshair, controls panel with its context tag, hotbar, hearts, held-item name, toasts with burst merging, goal line, red-ink damage wash, time dial. Public `toast(text, iconKey)`.
- `src/ui/notes.js` - `createNotes(game)`: floating words from `world.notes` (pool of 12 nodes), shown only where the block is a sign, and the "Write on this sign" editor that saves through `authority.writeNote`.
- `src/ui/hud-words.js` - every sentence the HUD says, pure (no DOM), so node can test it: controls rows, context line, needs-tool hints, goals, toast wording, note labels.
- `src/ui/hud-art.js` - drawn SVG strings (crosshair, hearts, dial, the title's sun-over-a-hill emblem) and the wash painter.
- `src/ui/hud-dom.js` - tiny `h()` element builder, `uiRoot()`, safe `play()`, `drawIcon()` (copies the shared icon canvas).
- `styles/hud.css` - all lane U styles, tokens only (`--paper`, `--ink`, `--paper-rgb`, `--ink-rgb`, `--hurt`, `--glow`).
- `tests/hud-words.test.js` - 8 tests: exact controls rows, context lines per target and tool tier (gold tools harvest like wood; signs get the write line, lanterns get none), needs-tool hints, goal steps, toast merging, note labels, no em dash and no lantern wording.

## Key decisions
- Stacking inside `#ui`: HUD 0, floating notes 1, toasts and goal 4, note editor 6, menus 10. Lane I's satchel overlay is also 6, so it covers the HUD.
- `#ui > * { pointer-events: auto }` in base.css would make full-screen HUD layers eat clicks, so the HUD and notes layers are declared as `#ui > .lh-hud` etc. with `pointer-events: none` (the id selector is needed to win specificity).
- In inventory mode the hotbar, hearts, held name, panel, toasts and floating notes are hidden. The satchel card has its own hotbar and shows remembered things in its header; without this the HUD hotbar peeked out under the card and toasts ghosted through its translucent header. Only the time dial and hurt wash stay. The orchestrator accepted this.
- The context line hangs under the panel as its own tag, so the panel never changes height (it is vertically centred, and a growing panel would jump).
- Toasts stack upward from a fixed goal-line position (`clamp(150px, 21vh, 230px)`), so the goal never jumps when toasts come and go. A toast is never dropped: one that does not fit (height or the 3-toast cap) waits in a queue, and while anything waits the oldest toast fades out once it has been up 1.5 s. (The first version dropped the oldest toast, which lost "You remember: Cobblestone" behind the stoneworking toast.)
- Unlock bursts: `item:unlocked` events within 0.15 s merge into one toast (up to three names, then "and N more"). Items with `source: 'group'` are skipped because the `memory:group` toast speaks for them. A group event flushes the pending burst first, so the trigger item's toast comes before the group toast.
- Time dial uses only `SUNSET` from `core/time.js`: the sun crosses the arc from t=0 to SUNSET, the moon from SUNSET to 1 (the same split as `sunDirection()`).
- Damage wash is a canvas painted once per resize at a quarter of the screen size; per frame only its opacity changes (rise 0.08 s, fade 0.6 s, holds at 0.3 under 4 HP).
- Floating words move with `translate3d(...) translate(-50%,-100%) scale(s)` and `transform-origin: 50% 100%`, so distance sizing never triggers layout. Their bottom edge sits 1.15 blocks above the sign's base, just clear of the board. They show only where `world.get` is the sign block (a stale key over anything else stays silent), hide behind opaque blocks (voxel ray from the camera), and rest while the satchel or the editor is open. The "example memory" label is gone, since generated notes no longer exist; the label is always "written by <name>" ("written by you" for the local player).
- The title card does not autofocus: a dashed focus ring on first load reads as noise. Pause, death and resume cards focus their main button. "Keep it" returns focus to the button that asked.
- The editor keeps the brief's wording ("Write on this sign", "Write it", "Leave it") whether or not the sign already has words. Enter writes; Shift+Enter makes a new line; main.js handles Esc.

## Dead ends
- `scrollHeight` cannot detect a toast stack overflowing upward (`justify-content: flex-end` overflow above the box is not scrollable), so the overflow check sums the toasts' `offsetHeight`.
- Faking `game.interaction.target` in an eval stops working once lane P lands, because `interaction.update` rewrites it every frame. Pin it with `Object.defineProperty(game.interaction, 'target', { get: () => t, set() {}, configurable: true })`.

## Gotchas / non-obvious constraints
- With many lanes' modules in the tree, the smoke harness's `python3 -m http.server` sometimes answers module requests with `ERR_CONNECTION_RESET`, and main.js then boots that lane on its stub (seen for U, R, A and P across runs with unchanged code). If a lane suddenly shows its stub, rerun before debugging the lane.
- `game.iconFor(key)` returns a shared cached canvas: always draw it into your own canvas (`drawIcon`), never append it.
- The smoke harness enters play with `debugPlay()`. To screenshot a real title with the HUD hidden from an eval, set `game.mode = 'title'` and emit `mode` yourself.
- `--paper`/`--ink` are rewritten by lane R at night (indigo paper, chalk ink). Fixed accents: `--hurt` and `--glow`, the moon's `#f4efd8`, the title emblem's grass greens (`#8fbf6a`, `#5f9a55`, the grass block's colours), and the warn button's `#fff8ee` text on `--hurt`.
- Per-frame cost (smoke at 1280x720 and 1920x1080): `hud.update` median under 0.1 ms, p95 0.1 ms; `notes.update` p95 0.2-0.3 ms. The rare 3 ms maximum is the frame that builds a toast (DOM creation and one layout read).

## Useful for
- future work touching: `src/ui/*` other than `inventoryScreen.js`, `styles/hud.css`, the wording of any player-facing HUD text (`hud-words.js`), the mode-to-visibility rules for overlays, and sign text.
