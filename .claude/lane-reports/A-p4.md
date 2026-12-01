# Lane report: A (sound), phase 4

## Task
Part 1, the "A: sound" section of `docs/PHASE4.md`: the office's sound, heard from the events the other lanes emit on `game.bus` and from the two calls the story makes by name (`office:hush`, `office:wind`).
The room tone follows the lights, the hush is a true silence, the things you use and the computer have their own flat dry sounds, the arrivals have theirs (the printer running, pages, the sourceless wind, the sheep indoors), and stages 4 and 5 change what the room is.
Every new sound is rendered offline through the real engine to a WAV file for a person to listen to.

Part 2, asked for by the orchestrator while part 1 was finishing: two sounds for the island's new night creatures.
`mob:spider`, the spider's call, and a wet pop on `entity:burst` when a blot goes off.

## Files touched
- `src/audio/office-model.js` (new, pure): the room's sound as plain state.
  - `createRoomModel()`: `hear(name, opts, now)`, `observe({stage, glow, dawn}, now)`, `enter()`, `opening(on)`, `mix(now)`.
  - `soundForEvent(type, e, places)` and `EVENTS`: which sound each bus event plays.
  - `USE_KINDS`, `humLevel`, `printerPeriod`, `windShape`.
- `src/audio/office.js`: rebuilt round the model.
  The hum, the hush's gate, the stage mixes, the fireflies' shimmer, the morning's warm air, the birds, and the printer's pages on a schedule.
- `src/audio/office-sfx.js` (new): the office's one-shots (`OFFICE_SOUNDS`) and the printer's three pieces (`printerStart`, `printerCycle`, `printerStop`).
- `src/audio/audio.js`: `createPlayer` (one router for the game and the offline renders), the room model, and the bus wiring (`EVENTS`, `layer`, `story:step`).
- `src/audio/engine.js`: `begin()` moved here; `E.cutTails()`, `E.stopBus()`, `E.kill(v, fade)`, `Voice.delay()`, `E.out`.
- `src/audio/music.js`: `hush(fade)`.
- `src/audio/sfx.js`: takes `begin` from the engine and spreads `OFFICE_SOUNDS` into `SOUNDS`; `mob:spider` and `mob:burst` (43 names now).
- `src/audio/wav.js` (new, pure): `encodeWav`, `decodeWav`, `trimEnd`, base64 both ways.
- `src/audio/offline.js`: `keep: true` hands back samples, `peakBetween`, `renderOfficeScene(seconds, events, scene)`, `renderSound` takes a list.
- `tests/audio-office.test.js` (30 tests), `tests/audio-wav.test.js` (6 tests).
- `tests/audio-proof.eval.js`: the office's live checks and offline renders; the phase 1 to 3 sections are kept.
- `tests/audio-wav.mjs` (new): writes the WAV files from a smoke run's output.

## What is heard, and from what
| Event or call | Sound |
|---|---|
| `office:lights {lit, of}` | the hum's level (square root of the lit fraction, so one row alone is plainly there); 0 lit is no hum |
| `office:clack {row, x, y, z, on}` | `office:clack` at the row; when the row is coming on, `office:flicker` 30 ms after it |
| `audio.play('office:hush', {seconds})` | air, hiss, fan, hum, the morning's air: cut in 6 ms; reverb and echo returns shut; ambience calls and music stopped |
| `office:step` | `office:step`, left and right in turn |
| `office:use {kind}` | `office:use`: cooler, door, printer, shredder, cabinet; other kinds nothing |
| `desktop:task {done: true}` | `office:chime`, from your monitor |
| `desktop:break {open: true}` | `office:alert`, from your monitor |
| `office:printer {on, x, y, z}` | pages while on, one cycle each, 1.1 s apart at first and 0.38 s after 8 s; a wind-down when off |
| `office:page {kind}` | `office:page`: `print` flutters, `slap` smacks, `land` pats down |
| `office:sheep {kind}` | `bleat`: the island's own `mob:sheep`; `step`: `office:hoof` |
| `audio.play('office:wind', {seconds})` | `office:wind` |
| `layer {layer: 'office'}` | the room is back as its stage rests it, and any hush is over |
| `story:step {step: 'opening'}` | no row is lit until the rows say so themselves |
| `game.office.state` (polled 10 times a second) | the stage, the blinds' glow, the dawn |
| `entity:burst {x, y, z}` (part 2) | `mob:burst`, at the blot |
| `audio.play('mob:spider', {x, y, z})` (part 2, lane E plays it as it does every call) | `mob:spider` |

## Key decisions
- **What ends a hush.**
  The lights coming on again, coming back to the desk from the game, or a stage whose room does not wait for the lights (stage 4 on).
  Lights going out never end it, and time alone never ends it.
  `seconds` is a hold: the silence lasts at least that long, and whatever would have ended it inside the hold ends it when the hold is over.
  Lane S passes 14 for arrival 1.
  With these rules the room stays silent under the lullaby until the dive, and the hum is back at "Back to work.".
- **A blackout is a hush nobody has to ask for.**
  More than one row out in the same event, with none left, is the power going (lane R's `blackout(true)` reports `lit: 0` in one event).
  The air and the fan go with it.
  Arrival 4's two seconds of black are therefore silent without a call from the story, and stage 4 brings the fireflies.
- **The opening is black.**
  The story's own `story:step 'opening'` marks the lights as out until they speak, so the hum does not play under the two lines and then dip when the first row lights.
  The building's air is there in the black; it is not a hush.
  If the opening is skipped before the lights say anything, the room goes back to its stage's rest.
- **Before any lights event the room is as its stage rests it**: lit up to stage 3, dark from stage 4.
  From stage 4 the hum is 0 whatever the lights say.
- **A clack's flicker.**
  Lane R's clack says `on` itself.
  Without it the model works it out from the lights' events, whichever of the two arrives first (they are paired within 0.3 s).
- **The hum is one dead-steady note.**
  One 120 Hz source (60 Hz mains), most of its weight in the 240 to 480 Hz harmonics that small speakers carry, a 60 Hz sine under it, and a faint buzz round 2.9 kHz.
  60 Hz mains puts it a quarter tone flat of B: out of tune with the island's D major on purpose.
- **The computer's voice is not in the island's key.**
  The chime is E flat 5 then A flat 5, a fourth up, sample for sample the same every time, with no reverb and no timing jitter.
  The alert is E flat 5 with A5 (a tritone), twice.
  Both come from your monitor, so an errand finished at the printer chimes from your desk.
- **Stage 4 has no crickets.**
  Phase 3 played muffled crickets while the lamp was out.
  Phase 4 turns the lamp off in arrival 1 too, so that rule would have put crickets into the first silence.
  The night's sound is now the shimmer alone: single glassy notes from D6 to E7 in the island's pentatonic, 0.4 to 1.7 s apart.
- **Stage 5** is the birds (one every 1.4 to 4.5 s, a little brighter than phase 3's) and a warm low-passed air; the shimmer fades as `dawn` rises.
- **Dry and wet.**
  Everything that is the office's has no reverb send at all.
  What crosses over from the island keeps the island's air: the wind, the shimmer, the birds, the bleat.
  The clack carries two dull returns of its own (43 and 71 ms) so the room answers once, with no tail.
- **The room model lives outside the engine.**
  It hears every event even while sound is off or not yet unlocked, so turning sound on later finds the room as it is.
- **The printer is heard where its event says it stands** (lane H gives the tray's position), else at `game.office.spots.printer`.
  A printer nobody turns off stops by itself after 45 s.
- **One router.**
  `createPlayer` in `audio.js` is used by the game and by `offline.js`, so the proof renders go through the same routing as the live game.
- **The spider has no voice.**
  `mob:spider` is two runs of tiny dry clicks (6 to 9, a pause, 3 to 5), each run slowing a little as it ends, all of it above 3 kHz.
  It is higher, faster and quieter than the skeleton's rattle, so the two are not confused in the dark.
- **A blot's burst is wet, not a bang.**
  `mob:burst` is a pop that opens upward (band-passed noise sweeping 520 to 1500 Hz under a rising sine), a short smear, then 7 to 11 drops landing over half a second.
  Everything goes through a highpass at 220 Hz: 1.5% of its energy lies under 120 Hz.
  The blot is silent as it walks and as it swells; nothing was added for either.

## Dead ends
- **Two ballasts a hair apart.**
  Two saws 0.17 Hz apart beat so hard that each harmonic nearly vanished every few seconds.
  Real ballasts are locked to the same mains and do not drift, and the office is meant to be flat.
- **Low-passed noise for thumps.**
  Pink noise below a few hundred hertz is close to a random walk: a 60 ms burst of it made the door's thump peak anywhere from 0.055 to 0.21 between runs.
  The office's thumps are now band-passed noise under a tone.
- **Tapping the engine before its compressor.**
  The live reading was about half the offline one, because Chrome's DynamicsCompressorNode adds makeup gain (about 1.9 times at these settings).
  The proof now taps `E.out`, the last node before the speakers.
- **Holding the story still by replacing `story.update`.**
  It does not stop the opening: the lines run on the office UI's own clock and `lightsOn` is called straight from that Promise.
  The eval now lets the real opening play (and checks what the sound did during it), then holds the story.
- **Comparing one carpet step with one grass step.**
  Both are dice.
  The proof renders each noisy office sound nine times and each island reference five times, and compares the office's loudest with the island's quietest.

## Gotchas
- `BiquadFilterNode` `Q` is in decibels for `lowpass` and `highpass` (a resonance), and a plain Q only for `bandpass`.
- Every offline number in this lane's reports, in every phase, is after the compressor's makeup gain.
- The noise buffers are made sample by sample, so their spectrum depends on the context's sample rate (the brown noise's corner moves with it).
  Compare renders only at the same rate; the live context here runs at 48 kHz.
- After a hush the reverb return stays shut for 3.85 s (the tail's length), so a wet sound played in that time is dry.
  Arrival 1's lullaby starts about 10 s after its hush.
- `office:hush`, `office:lights` and `office:printer` are not in `SOUNDS`: they are the room model's (`room.hear`), and `audio.names()` does not list them.
- `git commit -- <paths>` commits whole files.
  To check that each commit imports on its own without a checkout: `git archive <commit> src tests | tar -x -C <dir>`, then import and run the tests there.
- `tests/smoke.mjs` prints its JSON between other lines; `tests/audio-wav.mjs` finds it by the first line that is `{` and the last that is `}`.

## Proof
Run: `node tests/smoke.mjs --lane A4 --port 8406 --out /private/tmp/claude-501/gallery-A4/proof --query wav --eval tests/audio-proof.eval.js | node tests/audio-wav.mjs /private/tmp/claude-501/gallery-A4/wav`.
`--query 'proof=office&wav'` runs only the office's part (about a minute).

The last run of the whole proof (every section) was on commit `f4cf649`; the two part 2 sounds and the carpet step's fix came after it and were proved with the office's part alone, on commit `7d1bbc7`.

Smoke, headless Chrome, story mode, 1280 x 800:
- Boot 540 to 850 ms over eleven runs (573 ms on the last), 61 fps every time, no page errors, no `[boot]` lines.
- `audio.update` in the office: 0.6 to 1.6 microseconds over those runs, on a Mac other lanes were using too (phase 3's figure was 1.4).
  It is two clock comparisons, the room model's mix and a look at the office's state ten times a second.

The office, live (the real game, a tap on the engine's last node):
- The story's own opening, as lanes S and R play it: no hum in the black, lights reported 0/5 then 1/5 to 5/5, five clacks each with its flicker (10 voices), the hum full after.
- The room lit: RMS 0.017 to 0.020.
  After `audio.play('office:hush')`: peak 0, RMS 0, not one sample.
- Five rows going out during the hush: 5 voices, and the silence between them is still exactly 0.
- Five rows coming on: 10 voices, the hush over, the hum back.
- A hush with a 1.2 s hold and the lights coming on inside it: still silent at 0.5 s, back after the hold.
- One voice each for a step, a page, a bleat, a hoof, the break opening, the wind, each of the five things you can use, a task done, and a blot's burst.
  None for a sheep's other kinds, the break closing, a task starting, or the plant.
- The printer: 4 pages in its first 3.2 s, and it stops when told.
- Most voices at once: 10 (the opening's five rows).
  The 200-play flood of every name still stops at the cap of 24, and after it the node count is back at the baseline exactly (90).

The office, offline, at the game's default volume (each noisy sound rendered nine times; lowest to highest peak):
| Sound | Peak | Island relative (quietest of five) |
|---|---|---|
| clack at 3.6 m | 0.080 to 0.116 | breaking stone 0.257 |
| flicker | 0.049 to 0.063 | its own clack |
| carpet step (six) | 0.034 to 0.049 | grass step (six) 0.111 |
| cooler | 0.123 to 0.157 | placing a block 0.225 |
| door | 0.079 to 0.102 | placing a block |
| printer button | 0.042 to 0.070 | placing a block |
| shredder | 0.086 to 0.104 | placing a block |
| cabinet | 0.068 to 0.120 | placing a block |
| chime, alert | 0.070, 0.076 (the same every time: two renders differ by 1e-7) | the "you remember" chime 0.145 |
| page (flutter, slap, land) | 0.028 to 0.098 | placing a block |
| hooves | 0.025 to 0.041 | grass step |
| wind | 0.126 (RMS 0.014) | breaking stone |
| printer running, with the room | 0.121 | breaking stone |
| room tone | RMS 0.0195 | the island by day, RMS 0.031 |
| stage 4 | RMS 0.0044 | the room tone |
| stage 5 | RMS 0.011 | the island by day |
| spider (part 2) | 0.037 to 0.072 | the skeleton's rattle 0.132 |
| blot bursting (part 2) | 0.122 to 0.171 | breaking stone |

- `hush.wav`: 0.087 before the cut, exactly 0 from 100 ms after it to the end.
- `arrival-1.wav`: exactly 0 after the hush, between the clacks and before the tune; the clacks rise 0.045, 0.074, 0.089, 0.132, 0.170 as the rows come toward you; the tune peaks at 0.135 (A4, D5, F sharp 5 are there in the spectrum).
- `printer-running.wav`: 14 pages in 8 s, the motor's pitch stepping up from 97 Hz to 118 Hz in the first five.
- No NaN and no clipping anywhere; the loudest render of all is the stress test at 0.75.
- Phase 1 to 3's sections: every sound, every ambience scene, the music and the story's pieces still pass.

Unit tests: `tests/audio-*.test.js` 62 of 62 (30 for the room model, 6 for the WAV writer, 26 from before).
Every one of this lane's commits was checked to import and pass those tests by itself.

## For a person to listen to
All under `/private/tmp/claude-501/gallery-A4/wav/`, 44.1 kHz stereo, at the game's default volume (so they are quiet: turn up, and compare with the reference file).
- `arrival-1.wav`: the room with its hum, the cooler's glug, the hush, five clacks a second apart coming toward you, silence, the lullaby's opening.
- `room-tone.wav`, `hush.wav`, `lights-on.wav` (the opening), `lights-out.wav` (rows out with no hush: the hum goes, the air stays).
- `clack.wav`, `flicker.wav`, `step.wav` (six steps).
- `use-cooler.wav`, `use-door.wav`, `use-printer.wav`, `use-shredder.wav`, `use-cabinet.wav`.
- `chime.wav`, `alert.wav`.
- `printer-running.wav` (8 s on, then off), `page-flutter.wav`, `page-slap.wav`, `page-land.wav`.
- `wind.wav` (6 s), `wind-dive.wav` (1.8 s).
- `sheep-bleat.wav`, `sheep-hooves.wav`.
- `stage-4-fireflies.wav`, `stage-5-morning.wav`.
- `spider.wav` (three calls), `blot-burst.wav` (two bursts): part 2.
- `reference-island-step-place-break.wav`: two grass steps, a block placed, stone broken, for level.

Least sure, since nobody has heard any of it:
- whether the hum reads as strip lights or as a drone (its level, and the 240 to 480 Hz weight);
- the chime's "pleased with itself" (two beeps a fourth apart may be too plain, or too sweet);
- the cooler's bubble (a rising sine with a wobble: it may sound like a cartoon);
- the shredder (a chopped drone) and the door's badge reader (two square beeps);
- the wind's whistle layer;
- whether the shimmer is faint enough to be "near-silence" and present enough to be heard at all;
- whether the blot's pop reads as wet (it may read as a cork), and whether the spider's skitter is heard at all under the night's crickets.

## For the orchestrator and the other lanes
- **Lane S.**
  `office:hush {seconds: 14}` is honoured as "at least 14 s"; the silence then lasts until the lights come back or you are back from the game.
  Nothing more is needed for arrival 4 or for the opening.
  A hush at any other moment works the same way.
- **Lane R.**
  The sound depends on `office:lights` being emitted whenever the rows change, as `tellLights` does now, `blackout` included.
- **Lane H.**
  `office:page {kind}` and the position on `office:printer` are both used.
  The printer's running sound keeps its own pace (it does not wait for `kind: 'print'`), so a page's flutter and the machine's clunk are close but not locked.
- **The island's own thumps** (`land`, `hurt`, `attack-hit`, `mob:hurt`) use the low-passed noise that made the door unsteady, so their level varies from one play to the next in the same way.
  They are phase 1's approved sounds and were left alone.
- **Lanes E1 and E2.**
  A blot's burst also brings `mob:die` (lane E plays it) and, for whoever it hurt, `hurt`; the pop was made soft with those two sounding beside it in mind.
- Unit tests that failed in the shared worktree while this lane worked were always in other lanes' files, mid-edit; none were in `tests/audio-*`.

## Useful for
Future work on the office's sound (`office-model.js` first: it is the rules, and it is testable in node), any lane adding an office event (add it to `EVENTS` and `soundForEvent`), anyone who needs to hear what headless Chrome renders (`wav.js`, `tests/audio-wav.mjs`, `renderScene(..., {keep: true})`), and anyone measuring loudness (the compressor's makeup gain, the sample-rate dependence of the noise, the variance of short noise bursts).
