# Lane A - sound and music

Port: 8108. Files you own: everything in `src/audio/`, plus `tests/audio-*.test.js`.
Contract: `createAudio(game)` returning `{ unlock(), play(name, opts), update(dt), setEnabled(bool), setVolume(v) }` (see `docs/ARCHITECTURE.md`, Lane A).
Everything is synthesized with the Web Audio API. No audio files, no external libraries.
Reference: the audio section of `prototypes/memory-walk.html` (block thocks with pitch variation, notes in a pentatonic scale, wind, birds, crickets, generative piano and pad, convolution reverb). Port it and grow it.

## Rules

- `unlock()` is called from a user gesture (Begin / Resume); create or resume the AudioContext there, fading in over 1 s.
- Respect `game.settings.sound` and `game.settings.volume`, and follow `settings:changed`. Never change the computer's system volume.
- `play(name, opts)`: unknown names are ignored silently. `opts.block` is a block id (use `BLOCKS[id].sound` for the material family: soft sand wood stone clay leaf glass wool metal snow). `opts.x, y, z` makes the sound positional relative to `game.renderer.camera` (stereo pan by bearing, gain falls off over ~24 blocks, muffled with a lowpass beyond ~12).
- Every repeated sound varies: random pitch +-5%, several noise offsets, slight timing jitter, so nothing sounds mechanical.
- Cap simultaneous voices (about 24); drop the quietest when over.

## Sound list

| Name | Opts | Character |
|---|---|---|
| `break` | block | satisfying material thock plus crumble, longer than place |
| `hit` | block | the quiet tick while mining, every 0.22 s |
| `place` | block, y | material thock plus a soft piano note in the pentatonic scale that rises with height (prototype `noteForY`) |
| `step` | block | soft footstep by material, alternating slight pan |
| `land` | speed | thud scaled by speed |
| `splash` | | water entry |
| `swing` | | small whoosh |
| `attack-hit` | x,y,z | muffled thump |
| `unlock` | | a small three-note rising bell: you remembered something |
| `group` | | a fuller chord arpeggio: you remembered a whole craft |
| `craft` | | paper rustle and a bell |
| `hurt` | | player hurt: soft low thud and a short minor dyad |
| `death` | | slow descending notes, everything dims |
| `wake` | | a warm morning chord |
| `mob:sheep` `mob:pig` `mob:cow` `mob:chicken` | x,y,z | gentle, slightly stylized animal calls (formant-filtered noise and oscillators), never harsh |
| `mob:zombie` `mob:skeleton` | x,y,z | eerie but soft: a breathy low groan, a dry rattle |
| `mob:hurt`, `mob:die` | x,y,z | a soft thump; a paper-scrap rustle poof |
| `arrow`, `arrow-hit` | x,y,z | bow twang; wooden tock |
| `ui:click`, `ui:open`, `ui:close` | | quiet paper and pencil sounds |
| `note:write` | | pencil scratching |

## Ambience and music (`update(dt)`)

- Wind always (filtered noise with slow movement), birds by day, crickets at night (`game.time.nightAmount()`), water lapping when water blocks are within ~8 blocks of the player, a cave feel (more reverb, distant drips) when `game.light.getSky` at the player's head is below 4.
- Music: generative piano and pad from the prototype, sparse with real silence between phrases. Structure it around the day: sparse light phrases by day; at dusk (`time:phase` 'dusk') a longer, fuller piece built on a recurring motif ("the music always seemed to start right as the sun went down"); quieter and lower at night; a bright arpeggio at dawn with a burst of birds.
- Duck the music slightly while a toast-worthy `unlock`/`group` chime plays.

## Proof

There is no listening in headless Chrome, so prove it structurally: a smoke eval that unlocks audio, plays every sound name once and reports node counts staying bounded (no leaks after 200 plays), and an `OfflineAudioContext` render of a few sounds checked for non-silence and no clipping (peak < 1.0). Tell the orchestrator which sounds you are least sure about so a human can listen.
