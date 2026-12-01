# Lane report: P phase 4 (clicks)

## Task

The "P: clicks" contract of `docs/PHASE4.md`, for story mode and multiplayer alike:
a held block is placed by a left press, breaking needs a tool or an empty hand, a click opens a chest, and story mode's sketched cells can be pointed at and filled.

## Files touched

- `src/player/interaction.js`: the new click rules, `chooseTarget` with a fourth argument, the new pure helper `raycastSketch`, and the header comment restated.
- `tests/player-interaction.test.js`: 37 tests (17 before), every rule driven through the real authority and world.
- `tests/player-helpers.mjs`: `fakeInput.release(button)`.

Commits: `bc0433f` (left press places), `b85f459` (chests), `f444d8e` (sketched cells).

## Key decisions

- **One placing path.**
  `use()` now takes the left button as well as the right one when the hand holds a block (`game.items.blockOf(held) != null`): the same timer, the same `authority.placeBlock`, the same pop, chips, sound and swing.
  A test runs the same scene with each button and compares the whole trace of effects, sounds and swings.
- **A left press keeps the job it went down with** (not in the contract, needed to make it playable).
  A new memory lands in the first empty hotbar slot, which is the hand when you break with an empty hand.
  Without a latch, the hold that broke your first log would put it straight back into the hole on the next frame.
  So a left press is a placing press or a breaking press, decided by what the hand holds when the button goes down; if the hand changes between a block and not a block mid-hold, that press does nothing more.
- **Signs.**
  Writing stays on the right button only (STORY.md), so a left press with a block in hand places against a sign, as Shift + right does.
- **Chests: a click opens, a hold breaks.**
  The right button, and the left button with a block in hand (which can never break), call `game.openChest(x, y, z)` on the press.
  With a tool or an empty hand the left button means two things, so there the chest opens when the button is let go within 0.3 s, on the chest the press began on; a press longer than 0.3 s starts breaking from zero at that moment (0.3 s plus the usual time).
  The wait matters most in multiplayer, where every block breaks in 0.12 s.
  Shift, or a game with no `game.openChest`, makes a chest an ordinary block (no wait either).
- **Sketched cells.**
  `raycastSketch` reuses `raycastVoxels` on a view of the world in which a sketched cell reads as a marker id, with a test that stops on the marker or on a solid block: no second ray walker, and `raycast.js` is untouched.
  Three choices the contract left open: a cell that already holds a solid block is not sketched any more (the block wins, so a `has` that still says yes after a fill cannot trap the player); grass, flowers and torches neither hide a cell nor stop the ray; and the cell the eye is in never counts, so standing in a gap in the wall does not hide the cells beyond it (the cell at your feet does count).
  A creature in front of the cell is the target instead; one behind it is not in the way.
- **A press on a sketched cell is spent.**
  It calls `game.sketch.fill` at most once (and never within 0.15 s of the last fill), and the rest of that hold does nothing, even though the cell has become a block under the crosshair: no breaking with an empty hand, no building onto it with a block.
  The hand swings on a fill; no sound, pop or chips come from here (the story owns the fill's splash and sound).
- **Other lanes' code cannot stop the player.**
  `openChest` and `sketch.fill` are called inside try/catch; a throwing `sketch.has` is reported once and the cells are ignored.
  `game.openChest` may leave play in the middle of the call (the overlay clears the interaction): tested.

## Dead ends

- Opening a chest on the left press with a tool in hand: the overlay opens at once, so a hold could never break a chest again.
  The click has to be told from a hold, which only the release (or 0.3 s) can do.
- Letting the state alone decide what a held left button does (place whenever a block is in the hand): this is what re-placed the block just broken.

## Gotchas

- In story mode the first block of each kind you break lands in your hand, and from then on a left click places it.
  That is the design ("Scroll to something that is not a block."), but any eval that holds left to break must have a tool or an empty slot selected at that moment.
- `tests/e2e.eval.js` and `tests/e2e-story2.eval.js` set `input.buttons.left = true` with no click edge.
  The interaction treats the first frame it sees the button down as the press, so they keep working; on a chest such a hold waits 0.3 s first and never opens it.
- A sketch target has no `id`, `face` or `px`: code reading `interaction.target` must check `kind` (`hud-words.js` `contextText` already returns '' for it).
- A held placing button keeps placing toward you: in my first proof run the hold stacked a plank in front of my own view.
- In the smoke page `debugPlay()` never asks for the pointer, so the input is in neither lock nor drag mode and mouse events on the canvas are plain buttons.

## Useful for

Future work on `src/player/interaction.js`: touch controls (the press latch and the click-or-hold timer are the pieces a tap needs), anything else that opens on a click (a furnace, a door), lane S's `game.sketch`, lane C's `game.openChest`, lane J's "is the hand holding a block" fact.

## Proof

- Unit: `node --test tests/player-interaction.test.js` 37 / 37.
  The whole suite at the time of writing: 683 tests, 664 pass; the 19 failures are in `tests/gen-mine.test.js`, `tests/gen-story.test.js`, `tests/gen.test.js` (lane W mid-change) and, in one run only, `tests/hand-arm.test.js` and `tests/story-engine.test.js` (lanes N and S mid-change). None touches the interaction.
- Browser (flat multiplayer world, real input module, authority and renderer): 17 / 17 checks, boot 1197 ms, 61 fps at 1280 x 800, no page errors.
  `interaction.update` costs 0.024 ms a frame with a sketch set.
  The eval is a scratch file, `/private/tmp/claude-501/gallery-P4/clicks.eval.js`; screenshots in `/private/tmp/claude-501/gallery-P4/clicks/` (`p4-clicks-02-sketch-target.png`: an empty cell outlined like a block; `p4-clicks-03-filled.png`).
- Not run: a story mode smoke (the interaction does not run in the office) and the long e2e evals.
