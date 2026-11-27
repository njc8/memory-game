# Lane U - HUD, controls panel, menus, lantern memories

Port: 8106. Files you own: `src/ui/hud.js`, `src/ui/menus.js`, `src/ui/notes.js`, `styles/hud.css` (and `src/ui/hud-*.js` helpers).
Contracts: `docs/ARCHITECTURE.md`, Lane U. Mount everything inside `#ui`. Icons come from `game.iconFor(key)` (lane I; the stub draws squares until it lands). Change state only through `game.authority` and the `game.*` mode functions.
Style reference: the cards, chips, hotbar and floating handwritten notes in `prototypes/memory-walk.html`.

## HUD (`hud.js`)

- Crosshair: a small hand-drawn ink cross (prototype).
- Hotbar: 9 slots bottom centre, icons, selected slot raised and tilted (prototype), slot numbers in Caveat, the held item's name fades in above the hotbar for 1.5 s when the selection or the item changes.
- Health: 10 painted hearts (20 HP, half hearts) above the hotbar; hearts shake on `player:damaged`, a soft glow pulse on `player:healed`.
- Controls panel, always visible, at the left edge, vertically centred, compact (about 210 px wide), semi-transparent paper with an ink border, never covering the crosshair or hotbar. A handwritten heading "How to play", then key chips and actions, exactly these rows:
  W A S D walk · W W (double tap) sprint · Mouse look · Space jump / swim · Shift crouch · Left click (hold) break / hit · Right click place · Middle click pick block · 1-9 / scroll choose · Q empty slot · E satchel and crafting · Esc pause.
  Below them one context line that follows `game.interaction.target`: looking at a lantern "Right click: write a memory"; at a block the held tool cannot harvest "Needs a wooden/stone/iron pickaxe to remember"; at an animal "Left click: gently tap"; at a night monster "Left click: fight back". The panel is never hidden during play (the player asked for the controls to be on screen at all times).
- Toasts, top centre, handwritten, stacked, 3 s: `item:unlocked` "You remember: Oak Log" with its icon (one toast per item, merge bursts); `memory:group` "You remember woodworking" with a subline "Open your satchel (E) to take them."; `hint` messages (e.g. `needs-tool`: "Too hard to remember with bare hands. Try a wooden pickaxe."); dawn on `time:phase` day: "Day 3"; dusk: "The light is going. Night things wake up after dark."
- First-minute guidance: a gentle goal line under the toasts until done: "Hold left click on a tree" until oak/birch/pine log is remembered, then "Press E and craft planks" until any planks, then "Make a wooden pickaxe and mine some stone" until cobblestone, then nothing.
- Damage: a red-ink wash at the screen edges on `player:damaged` (fades in 0.6 s). Under 4 HP the edges stay faintly washed.
- A small time dial top right: a hand-drawn sun or moon moving along an arc with `game.time.t`, and "Day N" beneath. The cycle is 5 minutes of day then 2.5 of night (sunset at t = 2/3); use `game.time.isNight()` / `phase()` / `SUNSET` from `src/core/time.js`, never hard-coded fractions.
- Hide all HUD on the title screen and in menus (listen to `mode`); show it in `play`, `inventory`, `note`, `resuming`.

## Menus (`menus.js`)

Paper cards like the prototype's start card. Buttons are real buttons with visible focus.
- Title (`showTitle({canContinue})`): big "Lantern Hour" in Caveat, subtitle "a memory you can play". Buttons: "Return to the memory" (only if `canContinue`) and "Start a new memory". When a save exists, starting a new one asks in the card itself: "This forgets the old memory. Start over?" with "Start over" / "Keep it". Calls `game.start({fresh})`. A short line: "Best with headphones. Click to begin, Esc to pause." The world renders behind the card (the controller drifts the view).
- Pause (`showPause()`): "Paused", Resume (`game.resume()`), sound on/off and a volume slider (`game.setSetting('sound', bool)`, `game.setSetting('volume', 0..1)`), mouse sensitivity slider 0.3-2.5 (`game.setSetting('sensitivity', v)`), "Forget this world" with an in-card confirm then `game.forgetWorld()`. Saved automatically, say so: "Your memory is saved as you play."
- Death (`showDeath()`): "You lost the thread." / "Nothing was lost. Your satchel is still yours." / button "Wake up" (`game.wake()`).
- Resume (`showResume()`): a small centred "Click to continue" card (the click is the gesture pointer lock needs; call `game.resume()`).
- `hideAll()`.

## Lantern memories (`notes.js`)

- Floating notes: every entry in `game.world.notes` within 10 blocks and in view shows its text in Caveat above the lantern (prototype: size and opacity fade with distance, a soft paper halo, small "example memory" label when `note.example`, "written by <name>" otherwise). Use `game.renderer.project(vec3)`. Update on `note:changed`. Keep it cheap: at most 12 DOM nodes, reuse them.
- Editor: `openEditor(x, y, z)` shows a paper card "Write a memory on this lantern" with a textarea (140 characters, counter), "Write it" and "Leave it" buttons, Enter saves, Shift+Enter is a newline. Saving calls `game.authority.writeNote(game.localPlayer.id, x, y, z, text)`, plays `'note:write'`, then `game.closeOverlay()`. Prefill the existing text. `close()` hides it. `isOpen`.

## Proof

Smoke eval screenshots: title (new and with a save), play HUD with hearts and a few hotbar items (add them through `game.memories.collect`), the controls panel, a toast, damage wash (`game.authority.damagePlayer`), pause card, death card, a floating note, the note editor. Check 1280 x 720 and 1920 x 1080.
