# Lane report: cave (phase 5)

## Task

Nolan played the whole story and got lost in chapter 5: the step line said "Follow the colour to the cave.", there are several caves, nothing laid out a way in front of him.
Build an unmistakable way to the right cave in the existing crayon look: a crayon trail on the ground along the walk to the mine's doorway, the right cave's mouth ringed, the edge arrow pointing at the trail's next stretch, and the same trail wherever the director walks you somewhere.

## What was wrong (reproduced first, in a real page)

Chapter 5 loaded as a save with you inside a house built in the yard (where chapter 4 leaves you), screenshots in `/private/tmp/claude-501/gallery-cave5/before/`:

- **You came back in facing a wall.** The arrival aimed at a step of lane W's old walk eight on from its nearest one, straight through the house's wall (`before-01`).
  Facing away showed a wall too (`before-02`): nothing on screen said where to go.
- **Nothing was circled for the cave step.** `ringOf` in the director returned null for `cave` (only `ringFor` in steps.js had a cave ring, and nothing called it), so there was no ring and no edge arrow either.
- **The painted path could not be told from the meadow.** By chapter 5 the ground near home is already in colour (`before-03`, `before-04`).
- **The nearest cave was not the mine.** On one seed an open pit 17 blocks from the yard was nearer than the mine's mouth (29 blocks), and nothing told them apart.
- **The mine's walk ran through the house.** The director joined lane W's walk at its nearest cell whenever you were within 3 blocks of it, walls or not.

## What I built

- **`src/ui/story-trail.js` (new).** The crayon trail, pure half tested in node, three.js half handed THREE by story-ui (as `render/sketch.js` does):
  - `trailLine(cells, end)`: a point on the floor of each cell's middle; where the walk steps up or down two more on the face of the step (a climb); `gap` where the walk does not run on (a stretch left out).
  - `trailStrokes(line, seed)`: a dash every metre (0.6 m), every fourth an arrowhead (two arms meeting ahead) on flat ground only; a seeded hand wobble and a little skew per dash; no stroke across a gap.
  - `trailBuffers(strokes)`: each stroke twice, the paper edge first (0.4 m wide) and the crayon over it (0.18 m), quads run on past the ends for rounded wax ends.
  - `nearestAlong`, `pointAt`, `trailWindow`.
  - `createTrail(THREE, game, look)`: one mesh in the island's scene, a small ShaderMaterial (unlit red crayon with streaks, the paper's tooth, pressure, rough edges; a soft paper halo), depth-tested, no depth write, polygon offset. Built once per walk; per frame only where you are along it and one uniform (the window of what shows: from just behind you to 20 m ahead, fading in and out), plus the three points the edge arrow looks at.
- **`src/ui/story-ui.js`.** Draws `state.trail`; the trail fades in and out over a quarter second; hidden outside play, with a card open, during a thought, and in the office (that scene is not drawn there).
  The edge arrow: with a trail showing and the ring out of view, nothing while any of the trail 2.5, 5 or 7.5 m ahead is in view, else an arrow toward the 5 m point (never at a far place behind a hill).
  Rings can carry `min` (the least radius in px) and `sight` (only while nothing opaque but leaves stands between the eye and it, with a quarter second of hold either way).
  The arrow sits 340 px in from the sides (was 300, the tip touched the controls panel).
- **`src/story/story.js` (routes and island hints only).**
  - `state.trail = {id, cells, end}` (`updateTrail`): while the step line sends you somewhere (`steps.js trailFor`: chapter 1 `walk`, chapter 3 `chest`, chapter 5 `cave`) or the night calls you home (chapter 4's `house` walk). A new walk replaces the old only when it is found, so the line never blinks. Only cells a body can stand in are drawn (a partial search runs on in a straight line through hills).
    Chapter 5's line ends in front of the mine's doorway. Cleared in `clearHints`, so it is gone when the chapter ends.
  - The cave ring (`caveRing`): over the walk's step nearest lane W's mouth, at head height over the ground at the mouth (a pit's mouth is ringed over the hole, so it shows from the meadow), r 2.2 m, never under 34 px, `sight`; once you are within 7 blocks of it or 3 steps short of it along the walk, the doorway's rubble instead.
  - Joining the mine's walk (`startRouteAlong`, `route.js joinWalk`): on the walk with the way clear, from where you stand; otherwise a search of your own to a step two ahead of the nearest, past any stretch a body no longer fits through (the rubble in the doorway is meant to be shut and does not count).
  - Coming back in (`chapterAim` -> `alongWalk`): the join is found at once (at most 20000 cells, under the paint) and you face the furthest of the next eight steps you can see from your eye: from inside your house, its doorway.
- **`src/story/route.js`:** `joinWalk`, `clearSight`.
- **`src/story/steps.js`:** `TRAIL_STEPS` / `trailFor`, `CAVE_RING`; the cave step reads "Follow the red line to the cave."; `ringFor`'s cave ring is the big one with `min` and `sight`.
- **`src/story/chapters.js` (`STORY.path`):** `offRoute` 8 -> 4, `offFor` 2 -> 1, `rerouteEvery` 4 -> 2 (stray a few blocks and it is found again from your feet), new `aimNodes`, `pastMouth`, `mouthNear`.
- **`docs/STORY.md`:** chapter 5's row, "Help that is always there" (the ring in chapter 5, the arrow along a trail, the crayon trail).
- **Tests:** new `tests/trail-line.test.js` (11), `tests/story-steps.test.js` (+1, cave ring), `tests/story-engine.test.js` (+5: chapter 5's line and ring, straying, a house across the walk, chapter 1 and chapter 4 at night and never in the office, a walk cut by a wall; chapter 5's step test updated), 1042 unit tests in all, new `tests/cave.eval.js`.

## Decisions

- **The trail is a mesh in the world, not an SVG over it.** Only depth testing keeps it from showing through a wall or a hill; the ring stays an overlay as lane J made it.
- **Red crayon over a soft paper edge, unlit.** Red is the ring's colour and reads on green grass; the paper halo lifts it off dark dirt and stone and glows a little at night. The first version (crisp rectangles, white edge) read as road paint; rounded wax ends, streaks and a skew per dash made it a crayon line.
- **"Follow the red line to the cave."** "the colour" means nothing once everything near home is in colour; "red line" names what is on screen.
- **The trail is the general way a walk is shown:** the steps that send you somewhere, and chapter 4's way home (whatever the step, as the painted path does). Not while you build or fight near home, not past the doorway (the old torches lead), never in the office.
- **The cave ring hides while land is in front of it.** At the start, inside the house, it circled the wall; a ring over a hill points at the wrong thing. The trail and the arrow lead until you can see the mouth.
- **The mouth ring hands over by distance as well as by steps.** Close by, a 2.2 m ring capped at 44% of the view filled the screen.
- **The arrow looks at three points along the trail.** With one point 7 m on, a sharp bend put it off screen while the near trail was plainly in view.
- **Cost per frame:** the trail's update is a look along the few segments near you, one uniform and three points projected; the mesh is one draw call of a few hundred quads, rebuilt only when the walk changes (0.3 to 3 ms, once).

## Dead ends

- `half` as a GLSL name: a reserved word, the shader did not compile (the smoke run's page-error check caught it).
- The mouth ring at head height over the walk's step: on a pit the step is down in the pit, so the sight test hid the ring from the whole meadow.
- In the eval: steering 2.4 m ahead cut the corner of the house's doorway; a drag whose first step was under the 5 px drag threshold turned into a held click under a slow round trip and broke grass and dirt; straying with W still held walked 5 m past where the way was found again.

## Gotchas

- `game.storyUi.trail` is the trail object (`line`, `shown`, `ahead`, `stats`, `mesh`), for evals.
- The director's `route.path` is the painted path's walk; `state.trail.cells` is that walk cut at the doorway and with unwalkable cells left out, so compare contents, not identity.
- Seeds are random per boot: the mine can be 17 or 30 blocks from the yard, in a pit or a hill, and another cave can be nearer. `tests/cave.eval.js` works on any seed and says which in `where`.
- Chrome on this Mac ran capped at about 30 fps for every run (the title read 31 before anything of mine). The eval measures the page's own rate first and judges against it.

## Proof

- Unit: `node --test 'tests/*.test.js'` 1042 of 1042 pass (trail-line 11, story-steps 15, story-engine 71).
- Smoke: `node tests/smoke.mjs --lane cave5 --port 8147 --out /private/tmp/claude-501/gallery-cave5/after --eval tests/cave.eval.js`: 17 of 17 checks, no page errors (seed 987878625).
  Walked from inside the house to the mine's doorway with a held W and real drags in 18 s, no jumps; the trail on screen in 79% of samples (the rest mid-turn or over the lip of the pit), no arrow while it was in view, never through a wall; strayed 5.5 blocks off it and it was found again from 0.34 m of your feet after 2 s; the mouth ring on screen, then the rubble; at night the way home drawn and on screen.
- Cost: `storyUi.update` median 0.1 ms, p95 0.2 ms, max 1 ms with the trail showing; the trail's build 0.3 to 3 ms once per walk, a few hundred quads, one draw call.
  Frame rate: Chrome on this Mac held about 30 fps for every run (the title read 31 before anything of mine ran: the battery cap); 30.3 standing with the trail and the ring, 30.0 walking. 61 fps on the first runs of the day, before the cap.
- Screenshots, before: `/private/tmp/claude-501/gallery-cave5/before/before-01-start-facing-the-way.png`, `before-02-start-facing-away.png`, `before-03-half-way.png`, `before-04-near-the-cave.png`, `before-05-at-the-cave-mouth.png`.
  After: `/private/tmp/claude-501/gallery-cave5/after/cave5-01-start-facing-the-way.png`, `cave5-02-start-facing-away.png`, `cave5-03-half-way.png`, `cave5-04-at-the-cave-mouth.png`, `cave5-05-at-the-doorway.png`, `cave5-06-night-the-way-home.png`.

## Useful for

Anything that shows the player a way: a new chapter's walk (add its step to `TRAIL_STEPS`, or a key like chapter 4's `house`), anything drawn on the island's ground that must hide behind walls (`createTrail` is a template), rings that should only show in sight (`sight`, `min`), and evals that walk with real input (`tests/cave.eval.js`: drag-steering along a line, looking where you walk, recovering from corners).
