# Lane ghosts (phase 5): other climbers on the parkour course

## Task

Parkour is multiplayer too: everyone on the course at the same time sees the others climbing as see-through ghosts.
No collision, no hitting, no pushing; their names over their heads, a star once they reach the trophy, "3 others climbing" under the clock, and on the prize card who else made it while you were there.
Nothing about parkour's own rules, course, clock, checkpoints or prize changes.

## Files touched

- `src/net/presence.js` (new): `createPresence({url, room, name, now, connect, log})` over the relay's peer rooms (lane world's `transport.connect`, role `peer`).
  The wire state, `encodeState` / `decodeState` (well under 2 KB; about 120 bytes).
- `src/parkour/ghost-model.js` (new, pure): the player figure as vertex arrays from `MODELS.player`, one ghost's walk cycle and fades (`stepGhost`), name fade and scale, the words, and `createFinishers()` (who else made it).
- `src/parkour/ghosts.js` (new): `createGhosts(game, {ui, run})`: finds the relay, keeps the presence, draws the ghosts and their names, feeds the clock line and the prize card.
- `src/parkour/parkour.js`: makes the ghosts (guarded: a failure only warns), steps them every frame, `game.parkour.ghosts`.
- `src/parkour/ui.js`: `ghostLayer` (names, under the clock), `setOthers(n)`, `setFinishers(list)` and the list on the prize card, `othersText`.
- `styles/parkour.css`: the names (the friends' name look, a little fainter, a scarf-colour dot, a small crayon star), the "others climbing" line, the finishers list.
- Tests: `tests/presence-core.test.js` (10), `tests/presence-relay.test.js` (4, the real relay and the loopback), `tests/ghosts-model.test.js` (8), `tests/parkour-ghosts.eval.js` (39 checks with the relay, 8 alone).
- Not touched: relay, config, main.js, menus, other `src/net/*`, `src/entities/*`.

## Key decisions

- **Presence is a peer room, not a host.**
  Every page sends its own state at most 10 Hz while it changes, once more when it stops, and a keep-alive every 2 s; a peer silent for 5 s is dropped, a relay `close` notice drops it at once.
  It reconnects with a doubling backoff (1 s to 30 s, back to 1 s after a steady 10 s connection), forgets everyone while disconnected, never throws, and with `url` null opens nothing.
- **Smoothness comes from the sender's clock.**
  Each state carries the sender's `performance.now()`; the receiver maps it to its own clock with the smallest (arrival - sent) seen, creeping up 2 ms a second, and pushes samples on that timeline into a `puppet.js` track.
  Network jitter (20 to 90 ms in the test) leaves every frame's step within 35% of the true pace; with arrival times instead the same test fails.
- **One more state when you stop.**
  `puppet.js` coasts past its newest sample along the last step for up to 0.12 s; a sender that goes quiet the moment it stops made its ghost overshoot (half a metre after a run, 3.65 m after a 5 m hop, seen in the first browser run).
  The repeated resting state makes that last step zero; a node test reproduces the overshoot without it.
- **Our own renderer, not entities.**
  Multiplayer's players are `player` entities drawn by `view.js`: opaque, capacity 8, in the entity list (clicks, PvP).
  Ghosts are one instanced mesh of the same figure (`MODELS.player`, legs, arms and head animated in the vertex shader around the model's pivots), drawn twice: a depth-only pass, then colour where the depth matches, so each ghost shows only its nearest surface at one even 35% (no limbs through the body, no sort flicker).
  Both passes are transparent with render order 50 and 51, after the water (1), glass (2) and everything else, so a ghost never hides the course behind it.
  A ghost fades out as it comes within 2.2 m of your eye (gone at 0.7 m), so walking through one never fills the view.
  `raycast` is a no-op on both meshes and nothing in the entity list knows them.
- **Names**: DOM in the parkour HUD's own layer, nearest first; a name over a nearer one's place drops to a whisper.
  Full to 14 m, gone by 42 m, hidden behind the course (a voxel ray every sixth frame per ghost), scaled like a friend's name in `notes.js`.
- **Your name**: the URL's `&name=`, else Multiplayer's `memory-game-name` (menus.js), else "A climber".
- **The relay**: the URL's `&relay=` (lane world's config now keeps it for parkour; `loopback` works), else this server's own `/relay` when `hasOwnRelay()` says so, else `config.net.relay`, else alone with one `console.warn`.
- **Who else made it** counts a climber only when you see them go from not done to done (one already at the top when you came does not count); a second finish keeps the better time; fastest first, five rows and "and 3 more".
  The list updates live while the card is up.
- **Leaving**: `pagehide` closes the connection (the others drop you on the relay's notice, ~0.5 s in the eval); a page restored from the back-forward cache joins again.

## Dead ends

- Presence first spoke the relay framing over its own WebSocket; lane world's `transport.connect` landed with peer rooms and the loopback, so presence uses it and the framing lives in one place.
- Ghosts' per-frame cost read from `performance.now()` around each update: it is coarsened to 0.1 ms in a page, so medians and percentiles were noise.
  The eval times 300 updates in a loop instead; the in-game figure is a smoothed average.

## Gotchas

- `performance.now()` resolution in the page is 0.1 ms: never judge a sub-millisecond cost from one frame.
- The smoke harness counts `console.warn` as nothing (puppeteer calls it `warn`, the harness filters `warning`), so the quiet warning never shows in its output.
- Iframes of one origin share `localStorage`: give each test climber its own `&name=`.
- A debug placement under 6 m (puppet's `TELEPORT`) slides the ghost there over one update gap; over 6 m it jumps.
- A ghost's run clock starts when its page's player leaves the start pad: in the eval, place a climber off the pad before `parkour.finish()`.

## Open

- **With no relay on the server, one console error.**
  `hasOwnRelay()` fetches `/relay/health`; on a plain static server (the smoke harness without `--relay`, `npm start`, GitHub Pages) that is a 404, which the browser logs as an error.
  Everything else is quiet (no socket, no ghosts, one `console.warn`).
  Fixing it needs a marker that is not a 404, from `relay/server.js` / `transport.js` (lane world's): asked of the orchestrator.

## Proof

- Node: `presence-core` 10, `presence-relay` 4, `ghosts-model` 8, all pass; the full suite 1065 / 1065.
- `tests/parkour-ghosts.eval.js` through the relay, three parkour pages (this page and two iframes): 39 / 39 PASS, no page errors, on three runs in a row (one quiet, two under load: load average 8 to 35, page fps 61 to 31).
  Smooth: Sam's ghost at 4.3 m/s median against his 4.3 walk, 0 to 2 of 43 frames off by more than half, never a step back.
  Through: Ada walks through Kit's ghost at 4.5 m/s, sideways drift 0, Kit's page unmoved.
  Star, prize list with times (live while the card is up), leaving (gone in 0.5 to 0.7 s).
- Alone (static server, `expect=alone`): 8 / 8 PASS; the one console line is the 404 above.
- Cost: ten ghosts are 2 draw calls (134 against 132) and 2160 triangles; `ghosts.update` about 0.03 to 0.05 ms a frame smoothed in game, 0.04 to 0.25 ms timed in a loop under load (about 3 microseconds a ghost plus up to 15 for each name on screen); the page's fps with ten ghosts equals its fps with none (60.8 / 60.8 quiet, 31.6 / 30.8 loaded).
- Screenshots: `/private/tmp/claude-501/gallery-ghosts5/final/` (`ghosts-01-on-the-course.png`, `ghosts-02-star-over-kit.png`, `ghosts-03-prize-card.png`, `ghosts-04-ten-climbers.png`), alone: `/private/tmp/claude-501/gallery-ghosts5/alone1/ghosts-alone.png`.

## Useful for

- Any "see the others, touch nothing" feature: `createPresence` is room-agnostic (another peer room name, another state).
- Drawing many of one figure see-through: the depth-then-colour instanced pair in `ghosts.js`.
- Smooth remote movement from sparse updates: send the sender's clock, map it with the minimum offset, and send a resting state once when movement stops.
