# Lane report: integration, phase 3

Task: fix every item on the orchestrator's phase 3 integration list (story mode v2: the office, the five interruptions, the chapters, the ending).
Then play the whole story as a first-time gallery visitor would, fix what is confusing, broken or ugly, keep multiplayer and the survival e2e passing, get `npm test` green three times in a row, and merge `phase3` into `main`.

## Files touched
- Audio:
  - `src/audio/theory.js` (`firstColourScore`, `windowHook`, `FIRST_*`) and `src/audio/music.js` (`playStory`, the office keeps the island's music silent).
  - `src/audio/audio.js` (story pieces, `story:music`, `S.island` / `S.office`).
  - `src/audio/ambience.js` (gated to the island, heard from the camera when you are not in it).
  - `src/audio/office.js` (new: room tone, the outside through the blinds).
  - `src/audio/sfx.js` (`office:key`, `office:click`, `story:birds`).
  - `src/audio/offline.js` (`renderStory`, `renderOffice`), `tests/audio-theory.test.js`, `tests/audio-proof.eval.js`.
- Desktop: `src/office/desktop.js` (office key and click sounds, `desktop:opening`), `src/office/desktop-tasks.js`, `styles/office.css` ("Back to work." under the task windows).
- Office: `src/office/officeWorld.js` (`props.dawn`, the meadow desk's solid box), `src/main.js` (stub prop).
- Physics: `src/world/world.js` (`boxes`), `src/player/physics.js` (`hitBox`, landing on a box top), `tests/player-controller.test.js`.
- Camera: `src/office/cinema.js` (`stand(seconds, to)`, `screenView(fill)`), `tests/cinema-moves.test.js`.
- Story: `src/story/story.js`, `src/story/chapters.js`, `tests/story-engine.test.js`; `src/ui/story-ui.js` (the stale strike).
- World:
  - `src/world/gen-story.js` (`furnishCabin` replaces the prologue), `src/world/gen.js`, `src/world/gen-plants.js`.
  - `tests/gen-story.test.js`, `tests/gen.test.js`, `tests/gen-smoke.js`.
- Saves: `src/config.js` (story save key v2), `tests/player-modes.test.js`, `tests/net-save.test.js`.
- Evals: `tests/smoke.mjs` (protocol timeout), `tests/e2e-story2.eval.js`, `tests/e2e.eval.js`, `tests/e2e-modes.eval.js`.

## The integration list, item by item
- **The first colour's music.** `story:first-colour` is a 3/4 lullaby in D major at 83 bpm, played like a music box (soft piano, bells an octave up).
  - Its hook is the rising A4 D5 F#5, "the window opening".
  - Soft (when the window first appears, about 13 s): one bar of swell, then a four-bar question that stops on A4 over G, unanswered.
  - Full (the ending, about 50 s): intro, question and answer, a turn to G and B minor, question and answer at their fullest slowing into D, then the hook alone an octave up.
  - The office only asks; the ending answers.
    The answer's last bar is the first time the tune comes home to D.
  - It starts on the new `desktop:opening` event, the moment the window appears.
    It used to be asked for about 4 s before (the email and the dim come first).
  - Each later window plays the hook alone (`story:window`, three bells), once a window.
  - music.js never cuts a story piece short (a dusk or dawn piece falling due is let go) and plays nothing of the island's while you are in the office.
  - The story calls `audio.play` and also emits `story:music`; audio.js listens to both and music.js plays a piece asked for twice at once only once.
- **`story:birds`.** Muffled birds behind you at the blinds: one, then a few, then more, over about 8 s (lowpassed through the glass).
- **The office sounds like an office.**
  - `S.island` is 1 in the game layer, 0 in the office, and rises with the peel at the ending; `S.office` is the opposite.
  - The island's wind, birds, water, cave hum, echo and reverb boost follow `S.island`, and go quiet within about a second when you are pulled back to work.
  - office.js plays the building's air (brown noise under 210 Hz), a faint hiss and the computer's fan.
  - Outside the closed window it follows lane O's state: a bird now and then once light has come through the blinds, crickets while the lamp is out, birds again at chapter 5's dawn.
  - Every key you press at the desk clicks a keyboard key (even W, when you try to walk).
    Clicks are the mouse's, and so are the self-moving cursor's.
  - There is no clock tick: STORY.md's clock never moves.
- **Drips "blank page".** Not reproducible:
  - a real-speed pass, 14 frames every 0.5 s through the interruption: the page is up in every frame;
  - the e2e at 1.5x: sampled every frame.
  - Lane S's screenshot (19:42) predates lane D's corner-order fix (19:52), which had left the page unfitted and hidden.
  - The story e2e now checks the page stays on the monitor in every frame of the drips.
- **Chapter 5's opener.** It felt flat: the dark office of the night before, and the window just opened.
  - Now the morning comes through the blinds while the lamp stays out (`props.dawn`, the night's 40% back to full glow), the birds start, and then the window opens by itself.
- **Respawn after the ending.** `world.spawn` is a spot 1.6 m to the side of the chair, clear of the (now solid) desk, facing the lake.
- **smoke.mjs.** `protocolTimeout` 600 s (`--protocol-timeout` overrides).
- **Chapter 5 leads to the chest.** Three parts with their own nudges:
  - "Follow the colour down." (45 s) on the way;
  - "Follow the old torches." (12 s) within 9 blocks of the mine's doorway;
  - "Hold left click on the old chest." (6 s) within 4.5 of the chest.
  - The goal line keeps STORY.md's words.
- **Save key.** The story save is `memory-game-save-v2`; phase 2 saves are left untouched.
  The host key is unchanged.
- **The phase 2 prologue.** Removed.
  - The cabin is furnished as before phase 2: a torch in the corner, a chest under the west window, a crafting table.
  - No paper anywhere, no lone red flower.
  - The island's spawn is the yard point, where the story first puts you anyway.
- **cinema.js at the ending.** C's code already kept the chair across the flip; the remaining cut was the story calling `cinema.seat(null, 0)` on a spot of its own.
  - The story now puts the player on the chair's spot and calls `stand(3.4, spot)`.
  - The cinema rises out of the chair, then steps out to the side of the desk.
    Standing straight up put the monitor across the lake.
- **interaction.js desk click.** Already on `office.hitMeadowDesk`; verified (the e2e opens the meadow computer by a real click).
- **Meadow desk collision.**
  - New `world.boxes`: physics collides with them, lands on a box's own top, and refuses a step up.
  - The office adds one box round the desk and the computer (1.55 m, above a 1.42 m jump) when the desk is left in the meadow.
  - The chair stays free, so standing up never traps you.

## Found playing it, and fixed
- **Stale crayon strike.** Each chapter's new goal line came back crossed out (chapter 1's strike over chapter 2's goal, and so on): the canvas was never cleared while the line was hidden.
- **"Back to work." clipped at the cut.** It was cut off at all four edges: the flip back placed the camera with the dive's 6% overfill.
  The cut back is now exact, edge for edge with D's full-screen page.
- **"Back to work." over the next task.** It was printed across the next task's window (the captcha at the start of chapter 5's office stretch).
  The words now sit under the task windows.
- **A pencil island at the ending.** The peel revealed a mostly sketched island: the meadow desk is somewhere you have not walked.
  The walls now peel back on colour: a permanent paint stamp grows from the desk out toward the lake (radius 3 to 30) with the peel.
- **The monitor hid the lake.** Standing up behind the monitor hid the lake the spot was chosen for.
  You now step out beside the desk.
- **Golden hour.** The ending starts at t 0.57 (was 0.55), and time runs at half speed until 0.62: about 45 s of golden hour before dusk instead of 30.
- **Coming back facing a trunk.** Coming back into the island you faced wherever you last looked, often a trunk with the painted way behind you.
  Under the paint cover:
  - chapter 3 turns you to the nearest coal showing until you have some;
  - chapter 5 to 8 steps along W's walk into the mine;
  - a resumed chapter 1 to the nearest tree.
- **Flaky evals** (random island per run):
  - the survival e2e mined whatever block was nearest the crosshair, not the coal (4 FAILs on one island);
  - the modes e2e did not wrap the drag angle (a desk facing pi read 0.96 rad as 5.32).
  - Mining steps now stand where the game's own crosshair target is the block.
    The story e2e punches the story's tree, not the cabin's corner post.

## Verification (numbers)
- `npm test`: 404 / 404, three runs in a row.
- Every commit also passed the unit suite on its own: a checkout of the staged index, before committing.
- `tests/e2e-story2.eval.js`: 57 / 57 PASS (46 before, plus the new sound, music, paint, desk and never-blank checks), no page errors, 113 s, boot 719 ms, 61 fps.
- `tests/e2e-modes.eval.js` (story boot, host, join, multiplayer): 41 / 41, no page errors.
- `tests/e2e.eval.js` (survival in free play): 24 / 24, no page errors.
- `tests/audio-proof.eval.js`: all ambience, music and story renders ok, no NaN, no clipping.
  - First colour soft: peak 0.13, 12 audible seconds.
  - Full: peak 0.21, 50 audible seconds, at most 18 of 20 music voices, none dropped.
  - Office room tone: RMS 0.015 (island day wind is 0.038), silent at level 0.
  - `audio.update`: 1.4 µs.
- Real-speed visual pass (twice; screenshots in `/private/tmp/claude-501/gallery-INT/pass1/` and `pass2/`): 244 s and 189 s, no page errors.
  - At the desk: island 0, office 1, no day music.
  - The tune 3.6 s into the first interruption.
  - The hook at windows 2 to 5.
  - The office's outside goes birds, then crickets, then birds at the dawn.
  - The peel brings the island in step for step (0.25 at peel 0.25, 0.82 at 0.82).
  - Walking into the desk slides along it.

## Decisions I made that you may want to revisit
- The hook on every later window.
- Chapter 5's dawn opener.
- The lingering golden hour.
- Turning the player toward the painted way at chapter starts.
- Muffled birds and crickets outside the office as its stages pass.

All are in the spirit of STORY.md ("office tasks (now stranger)", "the ending feels earned"), but none is spelled out there.

## Still not right
- **Golden hour is subtle.** The sky at t 0.57 to 0.6 reads as pale afternoon in this palette; a warmer ending would mean changing the renderer's look curve.
- **The far island stays pencil.** Beyond about 23 blocks the renderer's paint range (`config.render.paint`) keeps it sketched even after the ending's stamp.
  That is the art style, but "the painted island all around" is only true near you.
- **Not played for real in headless.**
  - Chapter 3 (building a shelter) goes through the debug goal; the shelter rule is lane S's unit tests.
  - Chapter 4's night is jumped to its last moments.
  - A first-time player's 12 to 18 minutes has not been timed.
- **No one has listened to the music.** Headless Chrome is muted.
  Offline renders through the real engine, to listen to: `/private/tmp/claude-501/gallery-INT/wav/first-colour-soft.wav`, `first-colour-full.wav`, `window-hook.wav`, `office.wav` (room tone, typing, a click, then the birds starting).
- **The kid's sign overlaps the goal line.** In the mine room its floating words can overlap the goal line's start (both DOM labels, one anchored in 3D).

## Gotchas
- Staging single hunks:
  `git apply --unidiff-zero` places zero-context hunks by line number.
  A skipped hunk before one shifts it to the wrong place (it put the step-out code after a `return` once).
  Stage with context hunks, or build the staged blob in memory (`git hash-object -w` and `git update-index --cacheinfo`).
- e2e evals read `game.audio.state.island` / `.office` only after `game.audio.unlock()`.
  smoke.mjs launches Chrome muted with autoplay allowed, so the context runs.
- The office stands in island coordinates on `places.meadowDesk`, so anything the ending places (spawn, chair spot) is derived from that cell: chair 1 block behind it, spawn 1.6 to the chair's right.

## Useful for
Future work on story mode's sound (`src/audio/office.js`, `playStory`), the ending's choreography (`story.js` ending, `cinema.stand(seconds, to)`), solid non-block things (`world.boxes`), and anything that stages partial commits in a shared worktree.
