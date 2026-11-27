# Lane report: integration, phase 2

Task: fix every seam on the orchestrator's integration list after the six phase 2 lanes (S, J, V1, V2, M1, M2), make `npm test` reliably green, verify both modes end to end in headless Chrome (story, and two players through the real relay), update the README, and merge `phase2` into `main`.

## Files touched
- `src/story/story.js`, `tests/story-engine.test.js` - desk stamp; the last papers lift off the desk at `done` (and on loading a done save).
- `src/world/gen-story.js`, `src/world/gen.js`, `src/core/authority.js`, `tests/gen-story.test.js`, `tests/net-authority.test.js` - the story spawn's downward pitch, honoured by `respawn`.
- `src/player/controller.js`, `tests/player-controller.test.js` - the title drift eases back after Begin.
- `src/player/interaction.js`, `tests/player-interaction.test.js` - grass and flowers never hide a creature from the aim.
- `tests/e2e.eval.js`, `tests/e2e-modes.eval.js` - the sign and sheep steps hold on any random world.
- `src/ui/hud.js`, `src/ui/hud-words.js`, `tests/hud-words.test.js` - `controlsFor({creative})` (fly row), dusk words in multiplayer, the goal line hushed, HUD shown in `name` mode.
- `src/ui/story-ui.js` - `ending` getter; ticks play `story:tick`.
- `src/audio/sfx.js` - the `story:tick` crayon sound.
- `src/entities/entities.js`, `src/entities/sync.js`, `src/entities/puppet.js`, `src/entities/view.js`, `tests/entities-sync.test.js`, `tests/net-two-pages.eval.js` - one `entity:named` per name on a client, scarf from the name, sprite name tags removed.
- `src/ui/notes.js`, `styles/story.css` - players float in the same name labels as creatures (scarf dot), the strike fades at `done`, `.lh-share`, `.lh-name-dot`.
- `src/main.js` - `simulate(dt)` split out of `frame`, the hidden-host worker heartbeat, the host's `pvp` setting, relay choice.
- `src/ui/menus.js`, `src/ui/story-words.js`, `tests/ui-story-words.test.js` - the Fighting switch, `shareAddress` and the address line on the host's cards.
- `src/net/transport.js`, `src/net/net.js`, `src/config.js`, `relay/server.js`, `tests/net-protocol.test.js`, `tests/net-relay.test.js` - `config.net.relay`, `chooseRelay` / `hasOwnRelay`, `lanAddresses` in the health check.
- `tests/gen-flat.test.js`, `tests/gen.test.js` - timing on warm runs.
- `README.md`.

## The integration list, item by item
- Goal line in the prologue: hushed in the prologue, under the ending card (it overlapped "Done for today.") and in multiplayer. Outside the prologue it still teaches crafting ("Press E and craft planks"), which the wordless notebook cannot.
- Papers left at `done`: cleared with a pop and chips; a done save loads with a clear desk.
- `ReferenceError: naming is not defined` (notes.js): not reproducible; no page errors in any of the 14 headless runs.
- Prologue unreadable at colour 0: a permanent memory stamp on the desk column only (r 1.6, v 0.55). Painted cells drop their ink, so the white stack reads as clean, tidy work while the cabin stays a sketch. A global colour floor was rejected because colour would drop again on stepping outside, against the story.
- No ink in painted places: verified (`st-05`, `st2-02`: painted cabin and ground carry no lines; creatures keep V2's outlines by design).
- Title drift: it was baked into the heading at Begin (up to about 12 degrees), skewing the composed desk view. Play now starts on the drifted heading and eases back over about a second.
- Multiplayer respawn ring: already in from M1 (1533d88, 1d90fc3); the host keeps the spawn.
- Story spawn pitch: `STORY_SPAWN_PITCH = -0.22`. -0.45 showed mostly floor, while 0 put the desk behind the hotbar.
- Fly row: one Space chip plus the "double tap" tag. Two chips widened the key column until most actions wrapped onto three lines. "crouch / fly down" uses a non-breaking space.
- Flaky timing: under three parallel suites only gen-flat's cold first generation failed (2.3 s against 600 ms). Both generation budgets now take the best of warm runs.
- HUD in `name` mode: shown, like `note`.
- Tick sound: `story:tick` (two waxy crayon strokes plus one small bell). Before, ticks reused `unlock`, which the audio module already plays and deduplicates for every remembered item, so a log tick was silent.
- M1's failing net tests: all green.
- `entity:named` twice on a client: reproduced in the two-page eval (`by: "host"`, then `by: null`); `fx.named` is now a no-op.
- Scarf from the name: `scarfFor(name || id)`.
- Hidden host tab: a Worker's 50 ms timer drives `simulate` plus `net.update` while `document.hidden`. Before the fix nothing advanced (clock 0, 0 of 25 creatures moved); after it, 3 s were simulated in 3 s.
- Fighting switch on the host's pause card: the setting `pvp`, applied only by a host, read live by the authority.
- Static-hosting relay: `config.net.relay` (null by default). A page whose server answers `/relay/health` keeps its own `/relay`.
- Two name-tag styles: unified on the notes layer's screen labels. Friends show a dot in their scarf colour instead of the heart, a 48-block range, and are hidden while down.
- README: story mode, hosting and joining (`npm run serve`, the network address), controls including flying, test commands.

## Extra seams found and fixed
- In multiplayer the dusk toast said "Night things wake up after dark" (no monsters there); it now says "The light is going."
- The host's card said "Friends open the game" while the host's page is localhost. The relay's health check now reports its network addresses to a browser on the same computer only, and the host's cards say "Friends open 192.168.1.20:8080, ...".
- At `done` the prologue's pencil strike crossed out "All caught up"; it fades at `done`.
- A tuft of tall grass or a flower in front of a grazing sheep took the aim, so the sheep could not be right clicked (named) in a meadow. `chooseTarget` now lets a creature win over plants with no collision (cross-rendered); solid blocks still hide it. This was the real cause of the modes e2e's "right click on a sheep" flake (3 of 4 runs failing at one point). Repro: `/private/tmp/claude-501/gallery-INT/evals/grass-diag.js`.
- e2e steadiness: the story e2e's sign step steps over to a flat strip when mining leaves the player on a slope (it failed 1 run in 3), and the modes e2e right clicks whichever sheep of a herd is under the crosshair.

## Dead ends
- Driving a "hidden tab" in headless Chrome: a second tab is not possible inside `smoke.mjs`. The eval overrides `document.hidden`, dispatches `visibilitychange` and holds `requestAnimationFrame` callbacks, which reproduces the stall faithfully.
- The address line cannot show through `smoke.mjs --relay` (it binds 127.0.0.1, so `lan` is empty). The eval fakes the health answer and builds a second `createMenus` to check the real code path.

## Gotchas
- `smoke.mjs` calls `debugPlay()` before the eval, so the title card is gone by then; judge it from `00-title.png`.
- A scripted `stand()` that uses `world.topY` puts you on the cabin roof when aimed at the desk spawn; place the body at `places.spawn` itself.
- The Worker timer fires a little late, so a step is occasionally split in two (about 31 steps a second); the simulation stays exact.
- Main was merged early by the orchestrator (a765534) and Nolan's QA server runs from the main checkout on port 8080: do not use that port.

## Proof
- `npm test`: 302 / 302 three times in a row at the final commit (about 8 s each), and 300 / 300 in each of three suites run at once.
- Story e2e (`tests/e2e.eval.js`): 22 / 22 in each of the last 5 runs (after the sign-step fix), no page errors, boot 850 to 1170 ms, 61 fps.
- Modes e2e (`tests/e2e-modes.eval.js`): 33 / 33 in 4 of 4 runs after the grass fix (before it, 31 / 33 in 3 of 4), no page errors, boot 851 to 1168 ms, 61 fps.
- Two pages through the real relay (`tests/net-two-pages.eval.js`, M1's command): 37 / 37, no page errors, join 617 ms, break lag 0 ms, `net.update` 0.028 ms (host) and 0.003 ms (client) per frame.
- Visual passes: story 14 / 14, story 2 4 / 4, naming 4 / 4, multiplayer 12 / 12 (plus one check of mine that ran after the harness hid the card), hidden host and the Fighting switch as above.
- Screenshots in `/private/tmp/claude-501/gallery-INT/`: `vstory/st-01-desk.png`, `vstory/st-02-strike.png`, `vstory/st-03-notebook.png`, `vstory/st-04-tick.png`, `vstory2/st2-01-flower-and-door.png`, `vstory2/st2-02-flower-in-colour.png`, `vstory3/st2-04-ending-at-desk.png`, `vstory/00-title.png`, `vstory/st-09-join-form.png`, `vmulti/00-title.png`, `vmulti/mp-00-host-card-address.png`, `vmulti/mp-02-facing.png`, `vmulti/mp-03-pvp-host-hit.png`, `vmulti/mp-04-pvp-sam-hit.png`, `vmulti/mp-05-flying.png`, `pvp/pause-host-fighting-off.png`, `vname/nm-01-name-card.png`, `vname/nm-02-named.png`.

## Still open (not fixed here)
- With Fighting off, clients are not told: a client's hit on a friend still swings and plays the swipe, and the host refuses it. A rules field in the welcome and time messages would let clients swipe at air instead.
- Product veto points: the goal line still shows outside the prologue in story mode (crafting help), and the strike fading at `done` changes J's ending slightly.
- The Cloudflare Worker relay and the shared memory-map `paint` message (MULTIPLAYER.md) are still not built.
- At a 600 x 375 window the How to play panel overlaps the hotbar (M2); real screens are fine.

## Useful for
- Future work touching the boot loop (`simulate`, background ticking), the host's cards and pause card, name labels, the story ending, the relay choice, or headless proofs of either mode (the evals in this report are a good template).
