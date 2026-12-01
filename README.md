# Memory Game

A first-person block-building survival game that looks and feels like a memory.
The world is painted in watercolour where you are and where you have been, a pencil sketch farther out, and blank paper at the edges.
Punch trees, remember what you find, craft with one click, mine for coal, iron, gold and diamonds, and get through gentle nights.

It has three modes: a wordless **Story** for one player, **Multiplayer**, one shared world for everybody who chooses it, and **Parkour**, a timed climb to the top of a painted island.

## Play

The game is plain HTML and JavaScript with no build step.

```sh
npm install          # once: the relay's WebSocket library (and puppeteer-core for the headless tests)
npm run serve        # the game, the relay and a shared world of your own at http://localhost:8080
```

Open `http://localhost:8080/` and choose **Story**, **Multiplayer** or **Parkour** on the title card.
Every mode also runs from any static file server (`npm start` serves the folder at `http://127.0.0.1:8000`, GitHub Pages works too); there, Multiplayer reaches the shared world on Render (below).
Add `?debug` to the URL for test hooks.

## Story mode

You wake at a desk in the cabin with a grey work list in the corner: `Inbox (12)`, "Process the papers on your desk".
Everything is a pencil sketch and the sun does not move.
Break the paper on the desk and the inbox only grows; after a little while a sheep calls from the open door, where one red flower is in colour.

Step outside and a pencil line strikes the work list through.
A torn notebook page slides in with twelve crayon doodles and no words: punch a tree, build a bad first house, name a sheep (right click it), watch a whole sunset, get through the first night, dig straight down, build a tower to the clouds, dive into water from high up, get properly lost, find diamonds, stand on a mountain top, and make a row of something pretty.
You find out what a doodle means by doing it; each one gets a crayon tick and brings back a little more colour, and time starts moving once you are outside.

After eight ticks the inbox stops refilling.
Walk back to the desk, finish the last papers, and the day is done: `Inbox (0)`, a "Done for today." card, and the game carries on.
Progress saves as you play; the pause card can forget the world and start a new memory.
The full design is in `docs/STORY.md`.

## Multiplayer

One world for everybody: whoever chooses **Multiplayer** on the title card, in any browser, lands in the same world as everyone else who did.
There is nothing to host and no room code.
Type your name once (this browser remembers it) and you are in; old links (`?mode=host`, `?mode=join&room=ABCD`) land there too.

It is one flat world where everything is already remembered: breaking is near-instant, a double tap of Space flies, there are animals and day and night but no night monsters, and nobody ever loses their satchel.
What anyone builds stays for everyone, and each player's satchel is kept by name, so coming back under the same name brings it back.
Players can fight each other; nobody ever loses their satchel (the server can turn fighting off: `PVP=off`).

### Where the world lives

- The game itself is static files on GitHub Pages (`https://njc8.github.io/memory-game/`, published from `main` by `.github/workflows/pages.yml`).
- The world lives on a small always-on Node server on Render's free tier (`render.yaml`, service `memory-game-world`).
  `relay/server.js` serves the relay at `/relay` and runs the world's host itself, headless, with the game's own host code (`server/world.js`).
  Every browser is a client of it, so nobody's tab has to stay open.
- Render's free tier **sleeps after 15 minutes with nobody connected, and keeps no disk**.
  The server keeps the world in memory and writes it to its own disk every 30 seconds, when the last player leaves, and when it is stopped.
  That brings the world back after a crash or a restart on the same instance, **but not after it has slept or been deployed again: then the world starts over, empty**.
- Waking up takes 30 to 60 seconds.
  Meanwhile the page says "Waking the shared world..." and keeps trying by itself; there is no error to click away.
  If the connection drops while you play, a quiet note says so and the page finds the world again by itself.

### Putting it online (once)

On Render:

1. Sign up at render.com (signing in with GitHub is simplest).
2. **New > Blueprint**, pick this repository, and **Apply**: Render reads `render.yaml` and creates the free web service `memory-game-world`.
3. When it shows **Live**, open `https://memory-game-world.onrender.com/relay/health`: it answers `{"ok":true, ... "world":{...}}`.
   If Render gave the service another address, put it in `net.relay` in `src/config.js` (`wss://<address>/relay`) and the service's name in `render.yaml`.

On GitHub (the repository must be public for free Pages):

1. **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. Push to `main`, or run **Actions > Deploy the game to GitHub Pages > Run workflow**.
   The game appears at `https://njc8.github.io/memory-game/`.

Pages on other sites cannot connect to the server; to allow one, add it to `ALLOWED_ORIGINS` on Render (comma separated).

### A world of your own

`npm run serve` runs the same server on your computer, with its own shared world: open `http://localhost:8080/` and choose **Multiplayer**.
Pages it serves use its own relay; it prints its address on the network too, so others on the same Wi-Fi can open it (`http://192.168.1.20:8080/`).
The world is saved in `.data/` next to the game (`--data <dir>` to put it elsewhere); `--no-pvp` stops players fighting, `--no-world` runs the relay alone.
`&relay=wss://<server>` points any page at another server, and `&relay=loopback` connects pages of one browser with no server at all (for tests).

How it works, the protocol and the relay's rooms are in `docs/MULTIPLAYER.md`.

## Parkour

A climb against the clock, for one player, at `?mode=parkour` (or **Parkour** on the title card).
A small island holds a course from the grass to a garden above the clouds, 45 blocks up, in seven sections: stepping stones across a garden pond, a spiral round the trunk of a huge oak, narrow plank beams, a water tower you swim up (hold Space), one-block sandstone pillars, wool platforms with gaps that want a sprint jump (double tap W and keep it held), and cloud steps to the summit.
The course never changes, so times compare; every jump in it is proven makeable with the game's real movement by `tests/parkour-course.test.js`.

- The clock starts when you step off the start pad and stops at the golden trophy at the top.
- The first block of each section is a checkpoint pad with a lantern on a post. Fall well below it and a paper wipe puts you back on it.
- R restarts the climb. Esc pauses the clock (the pause card can restart the climb too).
- There is no building, no hurt and no monsters, and the afternoon stays warm.
- Touch the trophy for paint fireworks and your prize: wings. Double tap Space to fly for the rest of that climb.
- Your best time is kept in this browser (`localStorage`, `memory-game-parkour-v1`).

A first climb takes about three minutes; someone who knows the course gets under a minute and a half.

## Controls

| Key | Action |
|---|---|
| W A S D | walk (double tap W to sprint) |
| Mouse | look |
| Space | jump, swim up |
| Space, double tap | fly (Multiplayer); then Space rises and Shift sinks, and touching the ground ends the flight |
| Shift | crouch (you will not walk off a ledge) |
| Left click (hold) | break a block, hit |
| Right click | place a block, write on a sign, name a sheep |
| Middle click | pick the block you are looking at |
| 1-9, scroll | choose a hotbar slot |
| Q | empty the slot |
| E | satchel and the Remembered tab (crafting) |
| Esc | pause |

## Develop

```sh
npm install          # puppeteer-core for the headless tests, ws for the relay
npm test             # unit tests (node), including the shared world and clients through the real relay
npm run smoke        # boot the game in headless Chrome
npm run e2e          # play the first minutes of the story: tree, planks, pickaxe, stone, coal, torch, sign, night
node tests/smoke.mjs --lane local --port 8130 --eval tests/e2e-modes.eval.js
                     # boot story, and the shared world on the page with two players (over the loopback)
(sleep 25; node relay/server.js --port 8150 --host 127.0.0.1 --data /tmp/world) &
node tests/smoke.mjs --lane local --port 8130 --eval tests/world-three-pages.eval.js
                     # three players in relay/server.js's world: waking, names, building, a reload, leaving
```

Set `CHROME_PATH` if Chrome is not at the default macOS location.

- `docs/ARCHITECTURE.md` explains how the code fits together.
- `docs/PHASE2.md` covers the story and multiplayer modules and how the URL picks a mode.
- `prototypes/` holds the two look-and-feel demos the game grew from.
