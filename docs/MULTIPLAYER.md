# Multiplayer

There is one multiplayer world, the shared world, and everybody who chooses **Multiplayer** plays in it.
This page says where it lives, how a page reaches it, what travels between them, and how the relay's rooms work.
README.md "Multiplayer" has the short version and the deploy steps.

## The shape of it

| Part | Where | What it does |
|---|---|---|
| The game | GitHub Pages (`.github/workflows/pages.yml`), or any static server | static files; a page is always a client |
| The relay | `relay/server.js`, on Render (`render.yaml`) or `npm run serve` | serves the files and a WebSocket at `/relay`, routes frames between rooms' members |
| The shared world | `server/world.js`, in the relay's own process | the world's host: world, time, authority, creatures, saves |

- **The world lives on the server.** `relay/server.js` starts `server/world.js` (through `server/node.js`) in its own process.
  It runs the game's own modules, exactly as a page would: generation, light, time, `src/core/authority.js`, items, memories, `src/entities/*` with a stand-in for drawing, and the save format of `src/core/save.js`.
  It hosts with the game's own `src/net/host.js`, which has no player of its own here (`game.localPlayer` is null).
- **Browsers are always clients.** Nobody's tab has to stay open, and no page can host.
- **It runs only while someone is there.** With nobody connected the world stands still and costs nothing.
- **Fighting is on** unless the server says otherwise (`--no-pvp`, `PVP=off`); the rule reaches every page in the welcome (`rules.pvp`).

## Keeping the world

- The world is kept in memory and written to the server's disk (`DATA_DIR`, default `<root>/.data/memory-game-world-v1.json`): every 30 s while anyone plays, when the last player leaves, and on SIGTERM or SIGINT.
  A write goes to a temporary file first and is renamed over the old one, so a crash never leaves half a save.
- A save holds the edits to the generated flat world, signs, chests, the time of day, and every player's state by name (satchel, what they remember, health, where they stood).
  Coming back under the same name brings your satchel back.
- **Render's free tier sleeps after 15 minutes without traffic and keeps no disk.**
  The save survives a crash or a restart on the same instance, but not a sleep or a new deploy: then the world starts over from the flat world.
  A world that must last needs a persistent disk (a paid Render plan, `DATA_DIR` on it) or another host.

## Reaching the world

A page in `?mode=multiplayer` (old `?mode=host` and `?mode=join&room=...` links land there too) does this (`src/main.js`):

1. Builds the flat world from the fixed creative seed (`config.creative.seed`), the same one the server grew, before connecting.
2. Takes a name: the URL's `&name=`, else the one this browser remembers (`localStorage` `memory-game-name`, set by the title card's Multiplayer), else asks once (`menus.askName`).
3. Picks the relay: the URL's `&relay=` first; else this page's own server's `/relay` when it has one; else `config.net.relay` (`wss://memory-game-world.onrender.com/relay`).
   A page knows its own server has a relay by a HEAD of its own address: `relay/server.js` marks everything it serves with the header `X-Memory-Relay: /relay` (`hasOwnRelay` in `src/net/transport.js`).
   Nothing is ever asked of a static host that it does not have, so no request 404s on GitHub Pages or `npm start`.
4. Connects as a client of room `WORLD` with `keepTrying`: it never gives up on a connection that does not come or that drops.
   After 1.5 s without the world the menus show "Waking the shared world..." (a cold start on Render takes 30 to 60 s); once in, the first card says who you are and who else is here, and Begin.
   A drop while playing shows a quiet note and the page comes back by itself; only a refusal ends it (`version`, `replaced` by the same player in another tab, `full`).
5. On the welcome it bulk-loads the server's edits, signs, chests, time and its own satchel, and from then on plays as before: intents up, results down.

Only pages from allowed sites may open a socket: the relay's own pages, any page on localhost, `https://njc8.github.io`, and `ALLOWED_ORIGINS`; any other site's page is refused with 403.
Clients that are not browsers send no `Origin` and are let in.

## Authority

- **Server-authoritative.** The server runs `world`, `time`, `authority` and `entities` (all creatures).
- **Pages send intents, the server sends results.** On a page, `game.authority` is a proxy with the authority's methods (`src/net/client.js`): `breakBlock`, `placeBlock`, `attackEntity`, `respawn`, `craft`, `setSlot`, `selectSlot`, `writeNote`, `nameEntity`, `chestTake`, `chestPut`.
  Breaking, placing, crafting, satchel moves, waking up and naming also run at once on the page, so the game feels instant; the server's answer corrects anything it refused.
- **Movement is client-trusted with sanity checks.** Each page simulates its own body and streams it; the server keeps it inside the world and sends back a jump no one could make.
- **Per-player state lives on the server**, by name: `unlocked`, `inventory`, `health`, position.

## Protocol

JSON arrays of messages in text frames, and one binary frame for the welcome (`src/net/protocol.js`, `PROTOCOL` 2).

Page to world:

| Message | Payload | Rate |
|---|---|---|
| `join` | `{v, name, token}` | once per connection |
| `intent` | `{seq, m, a}`: an authority method and its arguments | on action |
| `state` | `{tp, p, v, yaw, pitch, sn, sp}`: its own body | 15 Hz while moving, 1 Hz still |

World to pages:

| Message | Payload | Rate |
|---|---|---|
| welcome (binary) | `{playerId, name, room, seed, rules, time, notes, chests, players, entities, you}` + the edits | once per join |
| `reject` | `{reason: 'version'}` | instead of a welcome |
| `block` | `{x, y, z, id}` | on change |
| `ev` | a bus event to replay: blocks, signs, chests, hurt and waking, creatures, players coming and going | on change |
| `you` | `{ack, tp, health, maxHealth, dead, inventory, unlocked?, pos?}` (only to that player) | on change |
| `players` | `[{id, name, x, y, z, yaw, pitch, held, health, dead, sneaking}]` | 15 Hz |
| `entities` | `[{id, type, x, y, z, yaw, health, state, ...}]` | 10 Hz |
| `time` | `{t, day, speed}` | every 5 s |

The world is small (256 x 256), so everything goes to everyone; no interest management.

## The relay's rooms

The wire format is the relay's own (`relay/server.js`, its header): a text frame is `"<route>\n<body>"`, a binary frame `[route length][route][body]`.
It has three kinds of room, all on `/relay`:

- **The shared world**, room `WORLD`: hosted in the relay's own process (`relay.local.connect`, the same interface as `src/net/transport.js`), joined with `/relay?role=client&room=WORLD`.
  `WORLD` is not a four-letter code, so no browser that hosts can ever be given it.
- **Host rooms** (`/relay?role=host`, `/relay?role=client&room=ABCD`): a host on a socket and its clients, from before the shared world.
  The game no longer opens them; the node tests still play through them.
- **Peer rooms** (below): everyone equal, for parkour's ghosts.

`/relay/health` answers `{ok, rooms, peers, peerRooms, inPeerRooms, board: {<level>: times}, world: {players, creatures, day, t}}` (Render's health check).
The same server keeps the parkour leaderboard at `/relay/board` (plain HTTP, not a room: `server/board.js`, and README "The leaderboard").

## Peer rooms

A peer room is the relay's second kind of room: every member is equal, nobody is host, and the relay runs no logic for it beyond passing frames on.
Parkour uses one, `PARKOUR`, to show the other climbers as see-through ghosts (`src/net/presence.js`).

**Connecting.** Open a WebSocket to `/relay?role=peer&room=<NAME>`.
The name is 1 to 24 characters of `A-Z`, `0-9`, `_` and `-`, and is not case sensitive (`parkour` is `PARKOUR`).
Peer rooms have their own namespace: a peer room named `NEST` and a host room with the code `NEST` are different rooms.
A peer room opens with its first peer and is gone with its last.

**Frames.** The wire format is the relay's own (`relay/server.js`, its header): a text frame is `"<route>\n<body>"`.

| Direction | Route | Meaning |
|---|---|---|
| peer to relay | any (send `*`) | the body goes to every other peer in the room |
| relay to peer | `p3` | the body came from peer `p3` |
| relay to peer | `@` | a relay notice (JSON) |

Notices on `@`:

| Notice | When |
|---|---|
| `{t:'joined', room, peer, peers}` | to a new peer: its own id, and the ids of the peers already there |
| `{t:'open', peer}` | to everyone else when a peer arrives |
| `{t:'close', peer}` | to everyone else when a peer leaves |
| `{t:'error', reason}` | `'full'` (close code 4003) or `'bad-request'` (close code 4400), then the socket closes |

**Limits.** At most 64 peers in a room; the 65th is refused as full.
Only text frames travel: a binary frame is dropped.
A frame over 2 KB (2048 bytes, route included) is dropped.
Each peer may send 30 frames a second on average and 60 at once; frames past that are dropped.
Nothing is ever answered for a dropped frame, so send small, regular messages and treat every one as possibly lost.

**From a page.** `src/net/transport.js` speaks it: `connect({relay, role: 'peer', room: 'PARKOUR'}, on)`.
`on` hears `'joined' {peer, room, peers}`, `'open' {peer}`, `'close' {peer}`, `'message' {from, data}` and `'closed' {reason, code}`; `send('*', text)` sends.
With `relay: 'loopback'` the same calls work between pages of one origin over a `BroadcastChannel`, for same-page tests.
A peer whose connection drops is not put back by the transport: connect again.
