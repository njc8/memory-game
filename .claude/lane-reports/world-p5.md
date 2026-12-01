# Lane world (phase 5): one shared world on the server

Branch `phase5-net`, worktree `.claude/worktrees/phase5-net`, shared with lane ghosts.

## What it does now

- Everybody who chooses **Multiplayer** is in the same world.
  There is no hosting, no room code and no share card; old `?mode=host` and `?mode=join&room=...` links land in the shared world too.
- The world lives on the server.
  `node relay/server.js` (and `npm run serve`) starts `server/world.js` in its own process: the game's own generation, light, time, authority, items, memories, creatures (with a stand-in view) and `src/net/host.js`, hosting room `WORLD` with no player of its own.
  Browsers are always clients; nobody's tab has to stay open.
  The world simulates only while someone is in it.
- The world is saved to the server's disk (`DATA_DIR`, default `<root>/.data/`) every 30 s while anyone plays, when the last player leaves, and on SIGTERM / SIGINT, with an atomic rename.
  Each player's satchel is kept by name.
- The title card: Story, Multiplayer, Parkour.
  Multiplayer asks only for a name (remembered in `localStorage` `memory-game-name`), then opens `?mode=multiplayer`.
  A multiplayer page with no name asks once in-page.
- While the server is not reachable, after 1.5 s the page shows "Waking the shared world..." and keeps trying for as long as it is open (`createNet({keepTrying: true})`).
  A drop while playing shows a quiet note at the top and comes back by itself; only a refusal (version, replaced, full) ends it.
- The first card says "The shared world", "You are Ada.", who else is here (live), Begin, Change name, Back to the title.
  The pause card keeps Resume, the sound, volume, mouse sensitivity and Back to the title.
- PvP is off by default (`creativeRules().pvp = false`); the server turns it on with `--pvp` or `PVP=on`, and the rule reaches every page in the welcome (`rules.pvp`).
- Where the relay is: the URL's `&relay=`, else the page's own server's `/relay`, else `config.net.relay` = `wss://memory-game-world.onrender.com/relay`.
  Parkour now reads `&relay=` too (lane ghosts uses `game.launch.relay`).
- Orchestrator's addition: `hasOwnRelay()` sends a HEAD for the page's own address and reads `X-Memory-Relay`, which `relay/server.js` puts on every response; nothing 404s on Pages, `npm start` or Render.
  Lane ghosts' `findRelay` goes through it unchanged (no edit needed in `src/parkour/ghosts.js`).
- Peer rooms (`/relay?role=peer&room=PARKOUR`) for lane ghosts: documented in `docs/MULTIPLAYER.md` "Peer rooms", 64 peers, 2 KB frames, 30 frames a second (60 burst), text only.
- WebSockets are accepted only from the relay's own pages, localhost, `https://njc8.github.io` and `ALLOWED_ORIGINS`; other sites get a 403.
- Deploy: `render.yaml` (Blueprint, free web service `memory-game-world`, `npm ci --omit=dev`, `node relay/server.js`, health check `/relay/health`, `HOST`, `NODE_VERSION` 24, `PVP`, `ALLOWED_ORIGINS`) and `.github/workflows/pages.yml` (publishes `index.html`, `src/`, `styles/`, `vendor/` from `main`; leaves out tests, docs, prototypes, dotfiles, `relay/`, `server/`, package files and Markdown).
  `package.json` gains `"engines": {"node": ">=22"}` only.

## Seams outside the obvious files

- `src/core/authority.js`, one line: the wake ring's rule reads `config.server` instead of `launch.mode === 'join'` (a page's own player is a joiner; only a host with a player of its own keeps the spawn).
- `src/entities/*`, `src/world/*`: no change.
  The headless world uses `createEntities(game, {view})`, whose comment still says the second argument is for tests only.
- `tests/player-creative.test.js` (lane P's), one line: the PvP interaction test now sets `config.creative.pvp` to the value it checks, since the default is off.
- `tests/net-two-pages.eval.js` is removed: it drove a browser host, which no longer exists; `tests/world-three-pages.eval.js` covers the same ground through the server.

## Proofs

- Unit tests: `node --test 'tests/*.test.js'` 1065 tests, 1064 pass; the one failure is `tests/parkour-course.test.js`'s generation timing on a loaded Mac, which passes alone (9 of 9).
  New: `tests/world-host.test.js` (3), `tests/world-server.test.js` (6: boots in node, joins, builds, creatures, stands still when empty, autosave and save on leaving, restore from disk with satchels, PvP flag, the CLI with SIGTERM, a page that keeps trying until the server wakes and survives a restart); peer rooms, the in-process host, origins and the quiet probe in `tests/net-relay.test.js` (14); modes and old links in `tests/player-modes.test.js`.
- `tests/e2e-modes.eval.js`: 49 of 49 PASS, no page errors (story; then the shared world on the page over the loopback, the waking card first, two pages by URL and old link, building, held-mouse breaking, flying).
- `tests/world-three-pages.eval.js` against `relay/server.js` started 25 s late: 22 of 22 PASS.
  The only console lines are the waking page's refused WebSocket attempts while the server was deliberately down (Chrome logs every refused socket; on Render a sleeping service holds the connection instead).

Screenshots (`/private/tmp/claude-501/gallery-world5/`):
`three/three-00-name.png` (the name on the title card), `three/three-01-waking.png`, `three/three-02-ada-card.png`, `three/three-03-building.png` (three pages), `three/three-04-after-reload.png`, `three/three-05-alone-later.png`, `modes/modes-03-waking.png`, `modes/modes-04-shared-card.png`, `modes/modes-05-shared-world.png`, `modes/modes-06-flying.png`.

## What does not work, or needs a decision

- **A sleeping or redeployed free Render service starts the world over.** The free tier keeps no disk; the save only survives a crash or restart on the same instance. A lasting world needs a persistent disk (paid) or another host. README and `docs/MULTIPLAYER.md` say so plainly.
- `npm run serve` now writes `.data/` in the repository folder; `.gitignore` (not mine) should get a `.data/` line.
- `tests/smoke.mjs --relay` (not mine) starts the relay without the world, so the three-page eval starts `relay/server.js` itself (command in its header and in README "Develop").
- Names are not accounts: anyone who types a name gets that name's satchel, and a second "Sam" at the same time becomes "Sam 2". Fine for a gallery, worth knowing.
- The server caps the world at 40 players (the relay's `maxClients`).
- Render's free CPU is small; here the world boots in 0.4 to 2 s and 30 s of play costs about 0.3 s of CPU, so it should fit, but it is unmeasured on Render.

## What Nolan clicks

Render:
1. Sign up at render.com (GitHub sign-in).
2. New > Blueprint, choose the repository, Apply. It creates `memory-game-world` on the free plan from `render.yaml`.
3. When it is Live, open `https://memory-game-world.onrender.com/relay/health`; it should answer `{"ok":true,...,"world":{...}}`.
   If Render gives another address, change `net.relay` in `src/config.js` and the `name` in `render.yaml` (a unit test checks they agree).

GitHub:
1. Make the repository public (free Pages).
2. Settings > Pages > Build and deployment > Source: GitHub Actions.
3. Push `main` (or Actions > "Deploy the game to GitHub Pages" > Run workflow). The game is at `https://njc8.github.io/memory-game/`.
