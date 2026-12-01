# Memory Game

A first-person block-building survival game that looks and feels like a memory.
The world is painted in watercolour where you are and where you have been, a pencil sketch farther out, and blank paper at the edges.
Punch trees, remember what you find, craft with one click, mine for coal, iron, gold and diamonds, and get through gentle nights.

It has three modes: a wordless **Story** for one player, **Multiplayer**, where classmates join one shared world from their own laptops, and **Parkour**, a timed climb to the top of a painted island.

## Play

The game is plain HTML and JavaScript with no build step.

```sh
npm install          # once: the relay's WebSocket library (and puppeteer-core for the headless tests)
npm run serve        # the game and the multiplayer relay at http://localhost:8080
```

Open `http://localhost:8080/` and choose **Story**, **Multiplayer** or **Parkour** on the title card.
Story and Parkour also run from any static file server (`npm start` serves the folder at `http://127.0.0.1:8000`, GitHub Pages works too); Multiplayer needs `npm run serve` (or a relay elsewhere, below).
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

One laptop hosts the world; everyone else joins it from their own browser on the same network.

1. On the host laptop run `npm run serve`.
   It prints where the game is, including this laptop's address on the network:

   ```
   Memory Game on http://localhost:8080/  (relay at /relay)
     on this network: http://192.168.1.20:8080/
   ```

   (On a Mac, `ipconfig getifaddr en0` also prints the address.)
2. The host opens `http://localhost:8080/`, chooses **Multiplayer**, then **Host a world** (or goes straight to `http://localhost:8080/?mode=host`).
   The card shows a four-letter room code, large enough to read across a room, and the address friends should open.
3. Friends open that address (for example `http://192.168.1.20:8080/`), choose **Multiplayer**, then **Join a world**, and type the room code and their name.
   A direct link works too: `http://192.168.1.20:8080/?mode=join&room=ABCD&name=Sam`.

Everyone shares one flat world where everything is already remembered: breaking is near-instant, a double tap of Space flies, there are animals and day and night but no night monsters, and nobody ever loses their satchel.
Players can hurt each other; the host turns that off with **Fighting** on the pause card, which also shows the room code.
The host saves the world and each player's satchel by name, so a classmate who reloads comes back as they were.
The host's tab can sit in the background and the world keeps running, but the laptop must not go to sleep.

If the network keeps laptops from seeing each other (some campus Wi-Fi does), use a phone hotspot, or run the relay somewhere everyone can reach:

- On a small server: `npm ci --omit=dev && PORT=8080 node relay/server.js`, then add `&relay=wss://<server>` to the URLs.
- For a copy of the game on GitHub Pages (which has no relay of its own), set `net.relay` in `src/config.js` to that server's `wss://` address.
- Two tabs on one computer with no server at all (for testing): add `&relay=loopback`.

The plan and the protocol are in `docs/MULTIPLAYER.md`.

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
npm test             # unit tests (node), including a host and clients through the real relay
npm run smoke        # boot the game in headless Chrome
npm run e2e          # play the first minutes of the story: tree, planks, pickaxe, stone, coal, torch, sign, night
node tests/smoke.mjs --lane local --port 8130 --eval tests/e2e-modes.eval.js
                     # boot story, host and join (two pages over the loopback)
node tests/smoke.mjs --lane local --port 8130 --relay --query 'mode=host&name=Ada' --eval tests/net-two-pages.eval.js
                     # two players through relay/server.js: building, signs, naming, PvP, rejoining
```

Set `CHROME_PATH` if Chrome is not at the default macOS location.

- `docs/ARCHITECTURE.md` explains how the code fits together.
- `docs/PHASE2.md` covers the story and multiplayer modules and how the URL picks a mode.
- `prototypes/` holds the two look-and-feel demos the game grew from.
