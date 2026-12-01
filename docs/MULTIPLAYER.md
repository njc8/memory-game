# Multiplayer plan

The goal for the gallery: one laptop hosts the world, classmates scan a QR code or type a short room code and join from their own laptops, everyone builds in the same remembered island, fights a little if they want (PvP with keep-inventory), and writes on signs for each other.
Single-player is built first, but its seams are already cut for this (see "What is already in place").

## Hosting on GitHub Pages

GitHub Pages serves static files only, so the game itself lives there and a tiny relay lives somewhere that can hold WebSockets.

| Option | How | Works on campus Wi-Fi | Cost | Verdict |
|---|---|---|---|---|
| **A. Cloudflare Worker + Durable Object relay** | One Durable Object per room forwards WebSocket messages between the host and clients. No game logic, about 150 lines. | Yes: plain WSS on port 443 gets through almost any network. | Free tier should cover a class-sized game (to verify on signup). | **Recommended.** |
| B. Peer-to-peer WebRTC with public signalling (Trystero over Nostr or BitTorrent trackers) | No server at all. | Often not: campus networks commonly isolate clients and block peer connections; needs a TURN relay to be reliable. | Free without TURN. | Worth a quick try, not something to bet the gallery on. |
| C. Small Node relay on Fly.io | Same relay protocol as A, on a VM. | Yes. | A few dollars a month while running. | Fallback if Cloudflare is a problem. |
| D. Local relay on the host laptop | `node relay/local.js` plus the static server; classmates open `http://<laptop-ip>:8000`. | Only when the Wi-Fi lets devices see each other, or on a phone hotspot. | Free. | Emergency plan for the day of the gallery if the internet is down. |

The relay is dumb on purpose: the host's browser runs the real game, so the relay never needs updating when the game changes, and options A, C and D share one protocol.

## Authority model

- **Host-authoritative.** The host's browser runs `world`, `time`, `authority` and `entities` (all mobs) exactly as single-player does today.
- **Clients send intents, the host sends results.** Every `game.authority.*` method becomes a message from client to host with the same arguments: `breakBlock`, `placeBlock`, `attackEntity`, `damagePlayer` (host-only), `respawn`, `craft`, `setSlot`, `selectSlot`, `writeNote`. On a client, `game.authority` is replaced by a proxy object with the same methods that sends the intent.
- **Movement is client-trusted with sanity checks.** Each client simulates its own body (no input lag) and streams its position; the host clamps impossible speeds and teleports.
- **Mining is timed on the client** (cracks and sounds stay instant); the host only checks reach and that the block is still there.
- **Per-player state lives on the host:** each player's `unlocked`, `inventory`, `health`. The host saves it by player name, so a classmate who reloads keeps their satchel.

## Protocol

JSON messages over the WebSocket, with binary frames for the big join snapshot.

Client to host:

| Message | Payload | Rate |
|---|---|---|
| `join` | `{name, colour}` | once |
| `intent` | `{method, args}` (an authority call) | on action |
| `state` | `{pos, vel, yaw, pitch, held, sprinting, sneaking}` | 15 Hz |

Host to clients:

| Message | Payload | Rate |
|---|---|---|
| `welcome` | `{playerId, seed, time, notes, players, entities}` + binary `{edits, memoryMap}` | once per join |
| `block` | `{x, y, z, id}` | on change |
| `you` | `{unlocked, inventory, health, dead}` (only to that player) | on change |
| `event` | forwarded bus events everyone should see: `block:broken`, `block:placed`, `player:damaged`, `player:died`, `player:respawned`, `note:changed`, `memory:group` | on change |
| `players` | `[{id, name, colour, pos, yaw, pitch, held, health}]` | 15 Hz |
| `entities` | `[{id, type, x, y, z, yaw, health, state}]` | 10 Hz |
| `time` | `{t, day}` | every 5 s |
| `paint` | changed rows of the memory map | every 2 s |

The world is small (256 x 256) and a class is at most ~20 people, so everything goes to everyone; no interest management.
A joining client regenerates the world from the seed and replays the edits, exactly like loading a save.

## PvP with keep-inventory

Remote players are entities of type `player` (lane E already builds the model with a name tag). Hitting one sends `attackEntity`; the host turns it into `damagePlayer` on that player. Dying never loses anything; the player wakes up at the cabin with 3 seconds of protection. The host can switch PvP off from the pause menu.

## The shared memory

Everyone's footsteps paint the same memory map, so by the end of the gallery the island shows where the class went. Words on signs from every player float above their signs with "written by <name>".

## Work to do (after single-player is solid)

1. `src/net/transport.js`: `WebSocketTransport` (relay) and `LoopbackTransport` (two tabs on one machine, for testing).
2. `src/net/host.js`: accept joins, run intents through the real authority, forward events, stream snapshots, save per-player state.
3. `src/net/client.js`: the authority proxy, applying `block` / `you` / `event` messages to the local world (through `world.set`, so lighting and meshing just work), feeding `players` and `entities` snapshots into the entity manager in "puppet" mode (interpolated, no AI).
4. Lane E addition: `entities.applySnapshot(list)` and a puppet flag that turns AI off on clients.
5. UI: "Open this memory to the class" on the host (room code + QR code), "Join a memory" on the title screen (code + name), a player list, chat (T).
6. `relay/worker.js` + `wrangler.toml` for Cloudflare, and `relay/local.js` for the offline plan.
7. Test plan: two tabs on one laptop through the loopback transport, then two laptops through the relay, then a load test with 16 simulated clients.

## What is already in place

- Every shared-state change already goes through `game.authority` with plain JSON-able arguments.
- The world regenerates deterministically from a seed plus an edit list (`world.serializeEdits` / `applyEdits`).
- Per-player `unlocked` and `inventory` live on the player object, not in globals.
- Mobs keep their state as plain data and are simulated in one place.
- The memory map serialises to bytes.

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
