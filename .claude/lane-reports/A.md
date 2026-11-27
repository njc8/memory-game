# Lane report: A (sound and music)

Task: all sound and music for Lantern Hour, synthesized in the browser with the Web Audio API (`createAudio(game)`), no audio files.

## Files touched
- `src/audio/audio.js` - `createAudio(game)`: unlock with a 1 s fade, settings (`sound`, `volume` via `settings:changed`), visibility (fade and suspend when hidden), per-frame `update`, and the bus wiring for the sounds no other lane plays (`item:unlocked` -> unlock chime, `memory:group` -> group arpeggio, `player:damaged` -> hurt, `player:died` -> death and dim, `player:respawned` -> wake and undim).
  Extras for proofs: `stats()`, `names()`, getters `engine`, `ambience`, `music`, `state`.
- `src/audio/engine.js` - the graph, voice pools, and DSP building blocks (`tone`, `burst`, `piano`, `bell`, `pad`, `env`, `envAHR`).
- `src/audio/sfx.js` - `SOUNDS` (all 28 names in the brief) and `MAT`, the ten material families.
- `src/audio/ambience.js` - wind, birds, dawn chorus, crickets, owl, water lapping, caves (hum, drips, echo, more reverb).
- `src/audio/music.js` - the day-shaped scheduler.
- `src/audio/theory.js` - pure pitch and composition: `noteForY`, chord sets, the lantern motif, `dayPhrase`, `nightPhrase`, `dawnArpeggio`, `duskScore`.
- `src/audio/spatial.js`, `src/audio/pool.js` - pure positional math and the drop-the-quietest policy.
- `src/audio/offline.js` - OfflineAudioContext renders through the real engine (`renderSound`, `renderScene`, `renderAmbience`, `renderMusic`) and `analyse` (peak, RMS, NaN).
- `tests/audio-spatial.test.js`, `tests/audio-pool.test.js`, `tests/audio-theory.test.js` - 22 node tests.
- `tests/audio-proof.eval.js` - the smoke eval (structural proof), run with `node tests/smoke.mjs --lane A --port 8108 --out <dir> --eval tests/audio-proof.eval.js`.

## Key decisions
- Graph: voice -> [distance lowpass] -> panner -> bus dry + reverb send.
  World buses (sfx, amb, music) and the reverb return go through a `dim` lowpass (death 650 Hz, underwater 750 Hz); the ui bus (chimes, paper) skips it, so the death notes stay clear while the world dims.
  mix -> master (volume squared) -> compressor -> WaveShaper soft clipper (linear to 0.6, then eases to 0.98), so the output cannot clip by construction.
- Voices are whole sound events, not nodes. Two pools: fx (sfx, ui and ambience calls) capped at 24, music capped at 20.
  Over the cap, the quietest voice by estimated current loudness (peak x positional gain x prio, decaying quadratically) fades out in 20 ms, or the new voice is not played if it is the quietest.
  Chimes carry prio 4 to 5 so footsteps never push them out.
- Cleanup is a sweep in `update()` (disconnect voices 60 ms after their last source stops), not a setTimeout per voice; the node accounting (`stats().live`) returns exactly to the baseline when idle.
- The music schedules exact AudioContext times from score events 0.3 s ahead, so the one-minute dusk piece never builds hundreds of nodes up front, and stale events (tab was hidden) are skipped.
- Phase changes come from `game.time.phase()` polled in `update()` (the same source `time:phase` is emitted from); the dusk piece starts on the change to dusk and runs about 63 s, carrying into the first part of the 450 s cycle's night as the orchestrator asked.
  A piece clears any pending queue, so a debug time skip never stacks the dusk piece under the dawn.
- The lantern motif (F#5 E5 D5 A4 | B4 D5 E5, answered F#5 E5 D5 B4 | A4 B4 D5) is the dusk piece's theme and is quoted by 20% of day phrases and 25% of night phrases (an octave down).
  Everything is D major; build notes and chimes use the D pentatonic so they never clash with the music.
- `noteForY` is the prototype's mapping relative to `world.sea`, extended five steps below the sea (caves go down to D2).
- `opts.volume` scales any sound (entities pass 0.5 for some calls, the controller passes it for sneaking); a step with `opts.side` uses it instead of alternating on its own.
- The audio module plays `unlock`, `group`, `hurt`, `death`, `wake` itself from bus events because no other lane's brief asks for them; those names are de-duplicated (0.2 to 3 s) so a lane calling them directly never doubles them.
  The dim state is set by the death and respawn events themselves, not inside the sounds, so it holds even with sound off or a de-duplicated repeat.

## Dead ends
- Rendering every sound into one OfflineAudioContext: before rendering starts `currentTime` is 0, so the pool sees every scheduled voice as live at once and drops all but 24.
  Each sound now renders in its own context, and schedulers (music, ambience) run inside `ctx.suspend(t)` callbacks every 0.25 s, which exercises the real update loop.
- Modulating a level gain directly with an LFO (the prototype's wind): the LFO adds an absolute amount, so when the level automates toward zero the noise swings negative and stays audible.
  Every tremolo is now a separate gain stage in series.
- Splitting a commit by staging hunks does not work under the shared-worktree protocol: `git commit -- <paths>` commits the whole working-tree file regardless of the index.
  Write intermediate versions of your own files instead, commit, then restore.

## Gotchas / non-obvious constraints
- Any `*RampToValueAtTime` without a `setValueAtTime` at the note's start begins its ramp when it was scheduled, not when the note starts, so later notes in a call arrive already swept.
  `tone()` and `burst()` anchor their glides; anything hand-built must too.
- `E.duck()` has its own gain stage on the music bus (`bus.ducks`) so it never fights `setBus` level automation.
- `E.voice()` returns null when the sound is out of earshot (24 blocks), inaudible, rejected by the pool, or the context is not running; every sound must handle a null voice.
- In zsh, `$P` holding several paths is not word-split; the lane used a small bash helper for `git add` / `git commit -- paths` with index.lock retries.
- Every smoke run currently exits 1 because of two bare 404s with no failed module (most likely `/favicon.ico`), not because of lane A.

## Proof (smoke, headless Chrome, 1280 x 800)
- Boot 900 to 1000 ms, 61 fps, no `[boot] lane A` line, no audio warnings.
- 28 names, each played once live, then a 200-play flood: fx voices peaked at 24 (cap), 67 dropped, 101 rejected; after 8 s idle, live nodes = baseline (55) and 0 voices.
  Music voices peaked at 19 (cap 20) in the live dusk and dawn run.
- Cost: `update()` 0.0007 ms per call; `play('break')` 0.26 ms (about 70 nodes); `play('step')` 0.015 ms.
- Offline, every sound alone: all non-silent, peaks 0.025 to 0.31, no NaN.
  Ambience scenes (day, night, cave, shore, heights, dawn chorus): all non-silent, peaks 0.10 to 0.30.
  Dusk piece through a scripted sunset: 58 s audible, peak 0.13, at most 17 music voices, nothing dropped.
  150 s of day: 8 phrases, 49 s audible (real silence between sections).
  Stress at full volume (dusk piece, ambience, and break + place + step every 0.25 s plus a group chime every 2 s): peak 0.73 to 0.76, unclipped.
- Live events: a real `collect()` chimes and ducks the music to 0.55; damage plays hurt; death dims (cutoff falling toward 650 Hz) and clears the music queue; `wake()` restores (cutoff back near 20 kHz).
- Sound off suspends the context; sound on resumes it; volume 0.5 gives master gain 0.25 (volume squared).

## For a human to listen to (least sure)
- The four animals (formant synthesis): `mob:sheep` (tremolo bleat), `mob:pig` (square-wave grunts, may be buzzy), `mob:cow` (lowpass-swept moo), `mob:chicken` (square clucks, may sound toy-like).
- `mob:zombie` (breathy low groan) and `mob:skeleton` (dry click rattle): eerie enough but still soft?
- The dusk piece as music: tempo (75 bpm), the motif, the B section's C# over F#m, the slowing last bar.
- `note:write`, `ui:open`, `ui:close` (paper and pencil from filtered noise).
- `arrow` (sawtooth twang through a closing lowpass).
- The three new families beyond the prototype: metal (inharmonic ring), snow (crunch grains), wool (muffled).
- The wind whistle layer up high (narrow bandpassed noise) and the cave hum level.

## Useful for
- future work touching: `src/audio/*`, any lane adding sounds (add a name to `SOUNDS` in `sfx.js`; use `begin()` so position, `opts.volume`, `opts.at` and the pools come for free), the day cycle's musical structure, mix levels (measure with `offline.renderSound` and compare to the prototype-derived block sounds, place peaking about 0.2).
