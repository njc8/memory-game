# Memory Game

A first-person block-building survival game that looks and feels like a memory.
The world is painted in watercolour where you are and where you have been, a pencil sketch farther out, and blank paper at the edges.
Punch trees, remember what you find, craft with one click, mine for coal, iron, gold and diamonds, and get through gentle nights.

## Play

The game is plain HTML and JavaScript with no build step.

```sh
npm start            # serves the folder at http://127.0.0.1:8000
```

Any static file server works (GitHub Pages too). Add `?debug` to the URL for test hooks.

## Controls

| Key | Action |
|---|---|
| W A S D | walk (double tap W to sprint) |
| Mouse | look |
| Space | jump, swim up |
| Shift | crouch (you will not walk off a ledge) |
| Left click (hold) | break a block, hit |
| Right click | place a block, write on a sign |
| Middle click | pick the block you are looking at |
| 1-9, scroll | choose a hotbar slot |
| Q | empty the slot |
| E | satchel and the Remembered tab (crafting) |
| Esc | pause |

## Develop

```sh
npm install          # puppeteer-core, for the headless tests only
npm test             # unit tests (node)
npm run smoke        # boot the game in headless Chrome
npm run e2e          # play the first minutes: tree, planks, pickaxe, stone, coal, torch, sign, night
```

Set `CHROME_PATH` if Chrome is not at the default macOS location.

- `docs/ARCHITECTURE.md` explains how the code fits together.
- `docs/MULTIPLAYER.md` is the plan for hosting a shared world.
- `prototypes/` holds the two look-and-feel demos the game grew from.
