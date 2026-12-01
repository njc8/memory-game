// The story director: the office, the game on its screen, five chapters and the ending.
// docs/STORY.md is the design, docs/PHASE4.md the contract ("S: the office director" for the office, "Part
// 2: the island" for the chapters); chapters.js has every number, arrivals.js the five arrivals,
// office-words.js the office's words, steps.js and fight.js (lane J) the step line's sentences and the
// fight's tally.
//
// createStory(game, places?) -> { state, update(dt), toJSON(), fromJSON(o), debug, dispose() }
//   state  {chapter 0..6, layer 'office' | 'game', step, done, goal, goalDone, thought, items, ticks,
//           stepLine, ring, satchelRing, tallies, nudge}
//          chapter 0 before the story starts (the opening), 1..5 the chapters, 6 after the ending (the whole
//          game, free). A chapter is its office stretch, the arrival that opens the window, the play and
//          the way back out.
//          step: the director's own phase word:
//            opening -> office -> window -> enter -> play -> thought -> leave (chapter 5: ending -> free).
//          While a chapter is played (step 'play'), the help that is always there, for the story UI to draw:
//            stepLine     {id, text, keys, n, of, index, total, instead?, done, pulse} the one thing to do now
//                         (steps.js currentStep(), from the `facts` gathered every frame); `pulse` once it
//                         has dragged on; `done` on the last step while the chapter waits to end (the sunrise)
//            ring         {x, y, z, kind: 'block' | 'cell' | 'point', r} the exact thing that step is about
//            satchelRing  an item key to circle on the satchel's or a chest's card
//            tallies      [{type, n, of}] the fight's four tallies (chapter 4, until the goal line goes)
//          All four are null otherwise. nudge is always '' (phase 3's nudges are gone).
//
// It sequences the office's lanes: the room and its props (game.office, lane R), what crosses over from the
// island (game.office.haunt, lane H), the computer (game.desktop, lane D), the camera (game.cinema) and you
// on your feet (game.walker, both lane C), and the office's words (game.officeUi). No lane starts anything
// by itself. Every call is guarded: a missing method, a throw or a Promise that never settles (each gets
// its own length plus STORY.slack seconds) never stalls the story. Waits run on the story's own clock,
// which stops with the game (title, pause, death), so a scene paused mid-way carries on where it was.
// The office waits on your work, never on a clock (phase 5): each stretch asks for a few finished tasks before
// its arrival can begin, and no amount of waiting replaces them. Once an arrival has begun nothing in it
// waits on you: it plays the same for someone who never left the chair, and Play pulls you in after
// STORY.autoPlay.
//
// In the island it sets, besides the state above: game.sketch (chapter 3's plan of your house, for lane P's
// clicks and the pencil outlines: see "your own house" below; null otherwise), the horde of the fight
// (game.entities.horde, lane E2) round your home (the house you built and lit in chapter 3), the time of day
// each chapter is played at, and the painted path to where each one leads.
//
// The story owns the layer flip (game.layer = l; renderer.setLayer(l)) and the player's place in the
// island: it remembers where you were in the game and puts you back there on each way in (the yard,
// facing a tree, the first time; by the desk in the meadow after the ending).
//
// Saves ({v: 3, chapter, done, items, track}; track.home is your house) resume at the start of the current
// chapter (its office stretch, seated, the room as the earlier arrivals left it), the fight with the strokes
// it had; after the ending, free play. Only a fresh story (or a save from inside the opening) plays the opening. A save of
// an older story (v 1 or 2) is not read: this one starts fresh.
// Events: story:chapter {chapter, restored}, story:step {chapter, step}, story:goal {chapter, text, done},
// story:thought {chapter, text}, story:layer {layer}, story:music {name, full}, story:done {},
// story:tick {id, ticks} (Things to do). It listens for desktop:task / play / opening, office:use,
// errand:haunt, block:placed / broken, chest:changed, entity:died and item:unlocked. Every office:use goes to
// game.office.errand first (the printer, the shredder, the page in your hand: src/office/errand.js); the
// director sets errand.haunted while stretch 2's print errand is up, and resets the errand with every scene.
// Debug hooks (story.debug, for the evals): office(), play(), goal(), skip(), hurry(k), goto(ch),
// arrival(n), and route / clock / facts / arrived to read.
import { CHAPTERS, LAST_CHAPTER, FREE, STORY } from './chapters.js';
import {
  ITEM_IDS, LOGS, itemForKey, itemsForHarvest, houseCluster, prettyRow, onTower, onMountain, dugDown, farFrom,
  naturalSurface, createSunsetWatch, createNightWatch, createDiveWatch, createDawnWatch,
  rememberedLog, holdsPickaxe, foundShine, placedLights, lightIds, emptyCells, insideBox,
} from './triggers.js';
import { BLOCK, BLOCKS } from '../world/blocks.js';
import { createRouteSearch, nearestBlock, nearestTree, nearestOnRoute, standable, footCell, joinWalk, clearSight } from './route.js';
import { ARRIVALS } from './arrivals.js';
import { currentStep, satchelRingFor, ringFor, trailFor } from './steps.js';
import { FIGHT, createTally } from './fight.js';
import { OPENING, lineFor, WORK, workLine } from './office-words.js';
import { todoLine } from '../office/desktop-words.js';

export { ITEM_IDS } from './triggers.js';
export { CHAPTERS, STORY } from './chapters.js';

// Modes where the game is not running (main.js `live()` covers the rest); the story waits with them.
const IDLE_MODES = new Set(['boot', 'title', 'paused', 'dead']);
const GAME_STEPS = new Set(['play', 'thought', 'free']);
const CANCEL = Object.freeze({ cancelled: true });
const SHINE_BLOCKS = ['iron_ore', 'diamond_ore'];
const CHEST_ID = BLOCK.chest ? BLOCK.chest.id : -1;

const freshItems = () => Object.fromEntries(ITEM_IDS.map(id => [id, { done: false, at: null }]));
const finite = (...v) => v.every(Number.isFinite);
const smooth = t => t * t * (3 - 2 * t);
const yawTo = (from, x, z) => Math.atan2(-(x - from.x), -(z - from.z));     // forward = (-sin yaw, 0, -cos yaw)
const isCell = c => !!c && finite(c.x, c.y, c.z);
const sameCell = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y && a.z === b.z;

export function createStory(game, places = game.places) {
  const { bus, world } = game;
  const P = places || {};
  const me = () => game.localPlayer;
  const isMe = id => !!me() && id === me().id;
  const office = () => game.office, desktop = () => game.desktop, cinema = () => game.cinema;
  const props = () => (game.office && game.office.props) || null;
  const haunt = () => (game.office && game.office.haunt) || null;
  const walker = () => game.walker || null;
  const errand = () => (game.office && game.office.errand) || null;     // the printer and the shredder (phase 5)
  const ui = () => game.officeUi || null;       // the office's words on screen (src/ui/office-ui.js)
  const entities = () => game.entities || null;
  const audio = () => game.audio;

  const state = {
    chapter: 0, layer: 'office', step: 'start', done: false,
    goal: '', goalDone: false, nudge: '', thought: '',
    // the help that is always there while a chapter is played (lane J draws it; all null outside `play`):
    // the step line under the goal, the crayon ring in the world, the ring on a satchel item, the fight's
    // tallies, and the crayon trail on the ground along the walk the step sends you on ({id, cells, end})
    stepLine: null, ring: null, satchelRing: null, tallies: null, trail: null,
    items: freshItems(), ticks: 0,
  };

  // ---------------------------------------------------------------- places
  const sp = world.spawn || { x: world.sx / 2, z: world.sz / 2 };
  const surface = game.surface || naturalSurface(world);
  const centred = v => (Number.isInteger(v) ? v + 0.5 : v);
  // The yard, where the island begins and where you wake: its point (else the generated spawn).
  const yardAt = P.yard && finite(P.yard.x, P.yard.y, P.yard.z) ? P.yard : sp;
  const yardCentre = { x: centred(yardAt.x), z: centred(yardAt.z) };
  const yardCell = () => ({ x: Math.floor(yardAt.x), y: Math.floor(Number.isFinite(yardAt.y) ? yardAt.y : 0), z: Math.floor(yardAt.z) });

  // Where the island begins: the yard (else the generated spawn), turned toward the nearest tree, because
  // the first goal is "Punch a tree."
  function firstSpot() {
    const y = P.yard && finite(P.yard.x, P.yard.y, P.yard.z) ? P.yard : world.spawn;
    const s = { x: centred(y.x), y: y.y, z: centred(y.z), yaw: Number.isFinite(y.yaw) ? y.yaw : 0, pitch: 0 };
    try {
      const tree = nearestTree(world, s, { radius: 32 });
      if (tree) s.yaw = yawTo(s, tree.x + 0.5, tree.z + 0.5);
    } catch (e) { /* keep the yard's own view */ }
    return s;
  }
  // After the ending: on your feet beside the desk in the meadow, looking the way the desk looks (at the
  // lake). The office (lane O) stands its desk on places.meadowDesk's cell and the chair one block behind it
  // (office.seat); the spot is out to the side of the chair, clear of the desk.
  function deskSpot() {
    const d = P.meadowDesk;
    if (!d || !finite(d.x, d.y, d.z)) return { ...gameSpawn };
    const yaw = Number.isFinite(d.yaw) ? d.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const cx = centred(d.x) - fx * STORY.chairBack + rx * STORY.aside, cz = centred(d.z) - fz * STORY.chairBack + rz * STORY.aside;
    const fx0 = Math.floor(cx), fz0 = Math.floor(cz);
    if (standable(world, fx0, d.y, fz0)) return { x: cx, y: d.y, z: cz, yaw, pitch: 0 };
    const near = fitNear(world, cx, d.y, cz);
    return { ...(near || { x: cx, y: d.y, z: cz }), yaw, pitch: 0 };
  }
  // Where the chair stands in the meadow (feet), facing the desk: one block behind the desk's cell, where the
  // office's seat is (lane O builds the room round places.meadowDesk the same way).
  function chairSpot() {
    const d = P.meadowDesk;
    if (!d || !finite(d.x, d.y, d.z)) return null;
    const yaw = Number.isFinite(d.yaw) ? d.yaw : 0;
    return { x: centred(d.x) + Math.sin(yaw) * STORY.chairBack, y: d.y, z: centred(d.z) + Math.cos(yaw) * STORY.chairBack, yaw };
  }
  const gameSpawn = firstSpot();
  world.spawn = { x: gameSpawn.x, y: gameSpawn.y, z: gameSpawn.z, yaw: gameSpawn.yaw, pitch: 0 };

  // ---------------------------------------------------------------- the story clock, waits and cues
  let clock = 0, token = 0, hurry = 1;
  const timers = [], tweens = [];
  let warned = 0;
  const warn = (what, e) => { if (warned++ < 12) console.warn('[story] ' + what, e); };

  // A scene often starts something and comes to wait for it later (the window opening while the sheep
  // walks). If the scene is cut off in between, that Promise rejects with nobody waiting: quiet() marks it
  // as looked after, so it is never an unhandled rejection. Whoever does await it still gets the CANCEL.
  const quiet = p => { p.catch(() => {}); return p; };
  // Resolves after `seconds` of story time, or as soon as pred() is true. Rejects with CANCEL when a new
  // scene takes over.
  function wait(seconds, pred = null) {
    const tok = token;
    return quiet(new Promise((resolve, reject) => timers.push({ at: clock + Math.max(0, seconds), pred, resolve, reject, tok })));
  }
  function tickTimers() {
    for (let i = timers.length - 1; i >= 0; i--) {
      const w = timers[i];
      if (w.tok !== token) { timers.splice(i, 1); w.reject(CANCEL); continue; }
      let met = clock >= w.at;
      if (!met && w.pred) { try { met = !!w.pred(); } catch (e) { met = true; } }
      if (met) { timers.splice(i, 1); w.resolve(); }
    }
  }
  // fn(value) every frame from `from` to `to` (smoothstep) over `seconds` of story time.
  function tween(fn, from, to, seconds) {
    const tok = token;
    try { fn(from); } catch (e) { warn('a tween failed', e); }
    return quiet(new Promise((resolve, reject) => tweens.push({ t: 0, dur: Math.max(1e-3, seconds), from, to, fn, resolve, reject, tok })));
  }
  function tickTweens(dt) {
    for (let i = tweens.length - 1; i >= 0; i--) {
      const w = tweens[i];
      if (w.tok !== token) { tweens.splice(i, 1); w.reject(CANCEL); continue; }
      w.t += dt;
      const k = Math.min(1, w.t / w.dur);
      try { w.fn(w.from + (w.to - w.from) * smooth(k)); } catch (e) { warn('a tween failed', e); }
      if (k >= 1) { tweens.splice(i, 1); w.resolve(); }
    }
  }
  const alive = tok => (tok !== token ? quiet(Promise.reject(CANCEL)) : Promise.resolve(false));
  // Calls get()[name](...args) and waits for it: a Promise it returns settles, or `seconds` + slack
  // pass, whichever comes first. Missing or throwing: goes straight on. Resolves true when it settled.
  function cue(get, name, args = [], seconds = 0) {
    const tok = token, o = get(), fn = o && typeof o[name] === 'function' ? o[name] : null;
    if (!fn) return alive(tok);
    let r;
    try { r = fn.apply(o, args); } catch (e) { warn(name + '() threw', e); return alive(tok); }
    if (!r || typeof r.then !== 'function') return quiet(alive(tok).then(() => true));
    const settled = Promise.resolve(r).then(() => true, e => { warn(name + '() failed', e); return true; });
    return quiet(Promise.race([settled, wait(seconds + STORY.slack).then(() => false)])
      .then(v => { if (tok !== token) throw CANCEL; return v; }));
  }
  // Calls it and carries on (a returned Promise is left to itself).
  function poke(get, name, ...args) {
    const o = get(), fn = o && typeof o[name] === 'function' ? o[name] : null;
    if (!fn) return undefined;
    try {
      const r = fn.apply(o, args);
      if (r && typeof r.catch === 'function') r.catch(e => warn(name + '() failed', e));
      return r;
    } catch (e) { warn(name + '() threw', e); return undefined; }
  }
  // What a scene has put up that is not part of a stage (a pop-up, a black screen, a lock on the chair, the
  // leaves): hold(key, undo) says how to put it away. The scene puts it away itself when its moment comes
  // (putAway) or hands it on (release); whatever is still held when a scene is cut off or breaks is put
  // away then, so nothing of it is left in the room.
  const held = new Map();
  const hold = (key, undo) => { held.set(key, undo); };
  const release = key => { held.delete(key); };
  function putAway(key) {
    const undo = held.get(key);
    if (!undo) return;
    held.delete(key);
    try { undo(); } catch (e) { warn('could not put away ' + key, e); }
  }
  const putAwayAll = () => { for (const key of [...held.keys()]) putAway(key); };
  // debug.arrival(n) is told how its arrival went: true when it has played, false if it was cut off.
  let arrivalAsked = null;
  const tellArrival = ok => { const tell = arrivalAsked; arrivalAsked = null; if (tell) tell(ok); };
  // One scene at a time: a new one cancels whatever was running (and one that is replaced before it has
  // begun never begins). onFail keeps the story moving if a scene breaks for a reason other than being
  // cancelled.
  function run(scene, onFail) {
    token++;
    for (const w of timers.splice(0)) w.reject(CANCEL);
    for (const w of tweens.splice(0)) w.reject(CANCEL);
    const tok = token;
    Promise.resolve().then(() => { if (tok !== token) throw CANCEL; return scene(); }).catch(e => {
      if (e === CANCEL || tok !== token) return;
      console.error('[story] a scene failed; moving on', e);
      putAwayAll();
      tellArrival(false);
      if (onFail) { try { onFail(); } catch (e2) { console.error('[story] could not move on', e2); } }
    });
  }
  function cancel() {
    token++;
    for (const w of timers.splice(0)) w.reject(CANCEL);
    for (const w of tweens.splice(0)) w.reject(CANCEL);
    putAwayAll();
    poke(errand, 'reset');                                // no page in your hand, no job at the printer
    tellArrival(false);
  }

  // ---------------------------------------------------------------- the office floor: you on it
  // On your feet (lane C's walker), and where; seated, or with no walker at all, there are no feet to find.
  const standing = () => { const w = walker(); return !!w && w.posture === 'standing'; };
  const feet = () => { const w = walker(), p = w && w.pos; return standing() && p && finite(p.x, p.z) ? p : null; };
  // Using a thing goes to the errands first (game.office.errand: the printer and the shredder, the page in
  // your hand); when the errand takes the click it has said or done its own thing, and the director adds no
  // line. Otherwise the thing gets its one flat line (lane R lists only the eleven other desks as things, so
  // "Same as mine." is never said of your own). Either way it counts as having reached the thing.
  function used(e) {
    if (!e || state.layer !== 'office') return;
    const took = poke(errand, 'use', e) === true;
    const text = took ? '' : lineFor(e.kind);
    if (text) poke(ui, 'say', text, STORY.sayHold);
    reachedBy(e.kind);
  }
  // Back into the chair if you are on your feet (the walker glides the view there).
  async function sitYou() {
    if (standing()) await cue(walker, 'sitDown', [], STORY.sit);
  }
  // The way back to the chair, painted across the carpet by lane H from the chair to your feet. Once it is
  // being followed it is kept: painted again when you have wandered from where it last led, taken away
  // when you sit down, and back if you get up again.
  let pathOn = false, pathEnd = null, pathAt = -1e9;
  function paintPath(seconds) {
    const f = feet();
    if (!f) return;
    pathEnd = { x: f.x, z: f.z };
    pathAt = clock;
    poke(haunt, 'pathTo', { x: f.x, z: f.z }, seconds);
  }
  function dropPath() {
    pathOn = false;
    if (pathEnd) { pathEnd = null; poke(haunt, 'clearPath'); }
  }
  function followPath(seconds = STORY.chairPath.grow) {
    if (pathOn) return;
    pathOn = true;
    hold('path', dropPath);
    paintPath(seconds);
  }
  function keepPath() {
    if (!pathOn) return;
    const f = feet(), C = STORY.chairPath;
    if (!f) { if (pathEnd) { pathEnd = null; poke(haunt, 'clearPath'); } return; }
    if (pathEnd && Math.hypot(f.x - pathEnd.x, f.z - pathEnd.z) <= C.wander) return;
    if (clock - pathAt >= C.every) paintPath(pathEnd ? C.again : C.grow);
  }
  // fn() once you are within r metres of your chair (at once if you never left it), while this scene lasts.
  function whenNearChair(r, fn) {
    const near = () => { const f = feet(), O = office(), c = O && O.seat; return !f || !c || !finite(c.x, c.z) || Math.hypot(f.x - c.x, f.z - c.z) <= r; };
    wait(Infinity, near).then(() => { try { fn(); } catch (e) { warn('a cue near the chair failed', e); } }, () => {});
  }

  // ---------------------------------------------------------------- state changes
  function setStep(step) {
    if (state.step === step) return;
    state.step = step;
    bus.emit('story:step', { chapter: state.chapter, step });
  }
  // main.js (lane C) turns game.layer into an accessor that reacts to the flip, renderer included; the
  // renderer is told here only if it has not heard (no accessor, as in node tests).
  function flip(layer) {
    if (state.layer === layer && game.layer === layer) return;
    state.layer = layer;
    try { game.layer = layer; } catch (e) { warn('the layer flip threw', e); }
    const r = game.renderer;
    if (r && typeof r.setLayer === 'function' && r.layer !== layer) poke(() => r, 'setLayer', layer);
    bus.emit('story:layer', { layer });
  }
  function music(full) {
    poke(audio, 'play', 'story:first-colour', { full });
    bus.emit('story:music', { name: 'first-colour', full });
  }
  // The window's music starts the moment it appears (lane D's desktop:opening): the first time its tune,
  // each later time the tune's first three notes. Once per window.
  let windowMusic = false;
  function windowAppears() {
    if (windowMusic || state.step !== 'window') return;
    windowMusic = true;
    if (state.chapter === 1) music(false);
    else {
      poke(audio, 'play', 'story:window');
      bus.emit('story:music', { name: 'window', full: false });
    }
  }
  function setGoal(text) {
    state.goal = text; state.goalDone = false;
    bus.emit('story:goal', { chapter: state.chapter, text, done: false });
  }

  // The player's place in the island, kept while you are in the office.
  let gamePos = null;
  function recordGamePos() {
    const p = me();
    if (!p || p.dead) return;
    const b = p.body.pos;
    gamePos = { x: b.x, y: b.y, z: b.z, yaw: p.yaw, pitch: p.pitch };
  }
  function place(at) {
    const p = me();
    if (!p || !at) return;
    const b = p.body;
    b.pos.x = at.x; b.pos.y = at.y; b.pos.z = at.z;
    if (b.vel) { b.vel.x = 0; b.vel.y = 0; b.vel.z = 0; }
    if (Number.isFinite(at.yaw)) p.yaw = at.yaw;
    p.pitch = Number.isFinite(at.pitch) ? at.pitch : 0;
  }
  const fits = at => !!at && finite(at.x, at.y, at.z) && world.inBounds(Math.floor(at.x), Math.floor(at.y), Math.floor(at.z))
    && standable(world, Math.floor(at.x), Math.floor(at.y + 0.01), Math.floor(at.z));
  // Into the island: where you left it, or the first spot; turned (under the paint, so never a visible snap)
  // toward where the chapter's painted way leads, when it leads somewhere.
  function placeInGame(ch) {
    const at = { ...(fits(gamePos) ? gamePos : gameSpawn) };
    const aim = chapterAim(ch, at);
    if (aim) { at.yaw = yawTo(at, aim.x + 0.5, aim.z + 0.5); at.pitch = STORY.aimPitch; }
    place(at);
  }
  function chapterAim(ch, at) {
    try {
      if (ch === 1 && gamePos) return nearestTree(world, at, { radius: 32 });
      // chapter 3: the plan of your house in the yard (else the old chest)
      if (ch === 3) return plan && plan.centre ? { x: plan.centre.x - 0.5, y: plan.centre.y, z: plan.centre.z - 0.5 } : isCell(P.oldChest) ? P.oldChest : null;
      if (ch === 5) {
        const walk = mineWalk();
        if (walk) return alongWalk(walk, at);
        const m = P.mine && (P.mine.mouth || P.mine.entrance);
        return m && finite(m.x, m.z) ? m : null;
      }
    } catch (e) { warn('could not turn toward the way', e); }
    return null;
  }

  // ---------------------------------------------------------------- time of day
  function chapterTime(ch) {
    const T = game.time, c = CHAPTERS[ch] && CHAPTERS[ch].time;
    if (!T || !c) return;
    T.speed = 1;
    if (ch === 1) T.t = c.t;
    else if (ch === 4) { T.t = c.t; T.speed = nightSpeed(); sunrise = 0; }
    else if (ch === 5) { if (c.nextDay && T.t > 0.5) T.day += 1; T.t = c.t; }
    else T.t = Math.min(c.max, Math.max(c.t, T.t));      // later that day, never past the chapter's hours
  }
  // chapter 4: dusk falls to deep night in `fall` seconds
  const nightSpeed = () => {
    const c = CHAPTERS[4].time, len = (game.time && game.time.length) || 450;
    return ((c.hold - c.t) * len) / c.fall;
  };
  let sunrise = 0;      // chapter 4: the speed the sky runs at once every tally is full
  function holdTime(ch) {
    const T = game.time;
    if (!T) return;
    if (ch === 3) {
      const c = CHAPTERS[3].time;
      if (T.t >= c.holdFrom && T.t < 0.9) T.speed = Math.max(0, Math.min(1, (c.holdAt - T.t) / (c.holdAt - c.holdFrom)));
    } else if (ch === 4) {
      // The night does not end by itself: the moon holds at its height until all four tallies are full.
      // Then the sun comes up fast, and keeps coming until it is morning, so whatever is left dissolves in
      // the light while the thought is on screen.
      const c = CHAPTERS[4].time, len = T.length || 450;
      if (T.t < 0.5) { if (T.speed !== 1) T.speed = 1; }
      else if (tally.done) {
        if (!sunrise) sunrise = Math.max(1, ((c.dawn - Math.min(T.t, c.hold)) * len) / c.rise);
        T.speed = sunrise;
      } else if (T.t >= c.hold) T.speed = 0;
      else T.speed = nightSpeed();
    }
  }

  // ---------------------------------------------------------------- the opening
  // A fresh story only: black, the two lines of exposition one after the other, then the strip lights
  // stutter on over the floor, the computer wakes and the first stretch begins. You are held in the chair
  // for it. It is chapter 0: a save from in here starts the story again, any later one skips it.
  // Under the black the room is dark too (lane R's blackout: the lights are off, and their hum with them),
  // so when the words have gone there is a dark floor for lightsOn to light, row by row; it ends the blackout.
  function startOpening() {
    cancel();
    state.chapter = 0;
    state.goal = ''; state.goalDone = false; state.thought = '';
    setStep('opening');
    flip('office');
    stage(0);
    poke(cinema, 'seat');
    run(async () => {
      poke(walker, 'lock', true);
      hold('chair', () => poke(walker, 'lock', false));
      poke(props, 'blackout', true);
      hold('dark', () => poke(props, 'blackout', false));
      hold('opening', () => poke(ui, 'showOpening', []));       // cut off: the black lifts at once
      await cue(ui, 'showOpening', [OPENING], STORY.opening.lines);
      release('opening');
      await wait(STORY.opening.dark);                           // the black lifts onto a dark floor
      await cue(props, 'lightsOn', [STORY.opening.lights], STORY.opening.lights);
      putAway('dark');                                          // (for a room whose lights did not answer)
      await wait(STORY.opening.after);
      begin(1, false);
    }, () => begin(1, false));
  }

  // ---------------------------------------------------------------- the office stretch
  // Each stretch is a few numbers in chapters.js (CHAPTERS[n].office, the fields explained in STORY). Memory
  // Game is an escape from the work, so the work comes first: nothing happens by the clock, and no amount of
  // waiting replaces it. Each stretch asks for `work` finished tasks (errands included); then comes its `then`
  // (the movement break, or a task asked for by name, with you in the chair); then its arrival, at a spot
  // (`reach`), `into` seconds into the task it happens in, or a `beat` after the last task.
  // Two lanes can be missing in a broken page, and the work would be impossible without them: with no real
  // desktop there is no work to do (it counts as done, and the staged task as on screen), with no walker you
  // cannot stand (a spot counts as reached once it is asked for). Neither is a clock.
  let officeTime = 0, task = null, forceOffice = false, played = false;
  let work = 0, workedAt = -1;                          // tasks finished in this stretch; when the work was done
  let firstAsked = false, thenAt = -1, intoT = 0;       // `first` lined up; `then` up since; seated seconds into it
  let reached = false;                                  // you used the thing at the spot (or it haunted you)
  // The office at rest, as arrivals 1 to n left it: the room (lane R), the computer (lane D) and what
  // crossed over from the island (lane H). Always at once and never while you are looking: the arrival was
  // the change. It is set when a part starts there, and once the dive has taken you out of the room (so
  // whatever an arrival raised stays up until you leave: the dark, the sheep looking at you, the glowing wall).
  function stage(n) {
    poke(office, 'setStage', n, { instant: true });
    poke(desktop, 'setStage', n);
    poke(haunt, 'setStage', n, { instant: true });
    // lane H's setStage clears the office's paint, and a path that should be showing goes with it
    if (pathOn && pathEnd) paintPath(STORY.chairPath.again);
  }
  function begin(ch, restored) {
    cancel();
    state.chapter = ch;
    state.step = 'office';
    state.done = false;
    state.goal = ''; state.goalDone = false; state.thought = '';
    leavePlay(); state.tallies = null;
    officeTime = 0; forceOffice = false; played = false; route = null; forceGoal = false;
    work = 0; workedAt = -1; firstAsked = false; thenAt = -1; intoT = 0; reached = false;
    workIdle = 0; workHeld = '';
    if (ch === 4 && !restored) { tally.fromJSON(null); strokes = 0; }      // (a save or a debug jump keeps its strokes)
    flip('office');
    stage(ch - 1);
    if (standing()) poke(walker, 'sitDown');
    poke(cinema, 'seat');
    poke(desktop, 'open');
    bus.emit('story:chapter', { chapter: ch, restored: !!restored });
    bus.emit('story:step', { chapter: ch, step: 'office' });
  }
  const officeOf = ch => (CHAPTERS[ch] && CHAPTERS[ch].office) || null;
  const stretch = () => (state.step === 'office' ? officeOf(state.chapter) : null);
  // A desktop that can give work (not main.js's stand-in), and a walker that can stand you up.
  const deskless = () => { const d = desktop(); return !d || d.isStub === true || typeof d.nextTask !== 'function'; };
  const footless = () => { const w = walker(); return !w || w.isStub === true; };
  // The task on the computer now: lane D's own word for it ({name, round} or null; it drops a task without a
  // word when a window opens over it), else the last desktop:task that started.
  function taskNow() {
    const d = desktop();
    if (!d || !('task' in d)) return task;
    const t = d.task, name = t && typeof t === 'object' ? t.name : t;
    return typeof name === 'string' ? name : null;
  }
  // A task was finished at the desk (or an errand in the room): it is work, if a stretch is asking for it.
  function finished() {
    if (!stretch()) return;
    work++;
    workIdle = 0;                                       // (the work line stops breathing)
  }
  const worked = o => work >= (o.work || 0) || deskless();
  // Once the work is done, what comes next is up: the break, or the task asked for by name.
  const thenUp = () => thenAt >= 0;
  // A place on the floor the stretch sends you to (lane R's office.spots): you are there within STORY.reach
  // of it on your feet, or once you have used the thing that stands there.
  const atSpot = name => {
    if (reached || footless()) return true;
    const f = feet(), O = office(), p = O && O.spots && O.spots[name];
    return !!f && !!p && finite(p.x, p.z) && Math.hypot(f.x - p.x, f.z - p.z) <= STORY.reach;
  };
  function reachedBy(kind) {
    const o = stretch();
    if (o && o.reach === kind && thenUp()) reached = true;
  }
  function arrivalDue(o, dt) {
    if (!worked(o)) return false;
    // 1 and 2: at the cooler on your break, at the printer on your errand
    if (o.reach) return thenUp() && atSpot(o.reach);
    // 3 and 4: `into` seconds into the task it happens in, at the desk
    if (o.into != null) {
      if (!thenUp()) return false;
      if (!standing() && (deskless() || taskNow() === o.then || intoT > 0)) intoT += dt;
      return intoT >= o.into;
    }
    // 5: a short beat after the last task
    return clock - workedAt >= (o.beat || 0);
  }
  // errand.haunted is the director's to set, and only while stretch 2's print errand is up.
  function haunted(on) {
    const E = errand();
    if (E && !E.isStub && E.haunted !== on) { try { E.haunted = on; } catch (e) { warn('could not tell the errand', e); } }
  }
  function updateOffice(dt) {
    officeTime += dt;
    const o = officeOf(state.chapter);
    // the task the stretch starts with (stretch 3: the print errand, which brings the shredding after it)
    if (o.first && !firstAsked) {
      firstAsked = true;
      if (taskNow() !== o.first) poke(desktop, 'nextTask', o.first);
    }
    if (workedAt < 0 && worked(o)) workedAt = clock;
    // what comes once the work is done, a moment after the last task (before the desktop's own next one)
    if (o.then && !thenUp() && workedAt >= 0 && clock - workedAt >= STORY.wantAfter) {
      if (o.then === 'break') {
        // the mandatory movement break: a pop-up nobody can dismiss, and how the game teaches walking
        thenAt = clock; reached = false;
        poke(desktop, 'showBreak');
        hold('break', () => poke(desktop, 'hideBreak'));
      } else if (!standing()) {
        // a task by name, at the desk (on your feet, the work line asks you to sit down first)
        thenAt = clock; reached = false;
        if (taskNow() !== o.then) poke(desktop, 'nextTask', o.then);
      }
    }
    // the printer is where arrival 2 happens: while its print errand is up, using it is the haunting
    haunted(o.reach === 'printer' && thenUp());
    if (forceOffice || arrivalDue(o, dt)) { haunted(false); startWindow(state.chapter); }
  }

  // ---------------------------------------------------------------- the work line
  // What the work is right now, decided every frame and handed to the office's words (officeUi.work) only when
  // it changes. Only while a stretch asks for work: never in the opening, an arrival, a dive or the island.
  //   the movement break is up       "Stand up (W A S D) and walk to the water cooler." / on your feet "Walk to ..."
  //   an errand needs the room       the errand's own prompt ("Collect the report from the printer (back wall).")
  //   on your feet otherwise         "Sit back down: click your chair." (a staged task waits for you there too)
  //   seated with a task             "Work: " and its line on the desktop's Today list
  //   seated between two tasks       the last task's line stays (no blink while the next one opens)
  // After STORY.workPulse seconds with no finished task while it shows, it breathes, until the next one.
  let workShown = '', workPulsed = false, workIdle = 0, workHeld = '', todoKey = '', todoText = '';
  function seatedLine() {
    const name = taskNow();
    if (!name) return workHeld;
    const d = desktop(), t = d && d.task;
    const round = t && typeof t === 'object' && t.name === name ? t.round | 0 : 0;
    const key = name + '#' + round;
    if (key !== todoKey) { todoKey = key; todoText = workLine(todoLine(name, round)); }
    if (todoText) workHeld = todoText;
    return workHeld;
  }
  function workText() {
    const o = stretch();
    if (!o || state.layer !== 'office') return '';
    if (o.then === 'break' && thenUp()) return standing() ? WORK.breakStanding : WORK.breakSeated;
    const E = errand(), prompt = E && typeof E.prompt === 'string' ? E.prompt.trim() : '';
    if (prompt) return prompt;
    if (standing()) return WORK.sitDown;
    return seatedLine();
  }
  function updateWork(dt) {
    const text = workText();
    if (text) workIdle += dt; else workIdle = 0;
    const pulse = !!text && workIdle >= STORY.workPulse;
    if (text === workShown && pulse === workPulsed) return;
    workShown = text; workPulsed = pulse;
    poke(ui, 'work', text, { pulse });
  }

  // ---------------------------------------------------------------- the five ways the window comes back
  let arrived = false;      // the arrival has played: the window is open and the story waits for Play
  function startWindow(ch) {
    played = false; windowMusic = false; arrived = false;
    task = null;                                        // (lane D puts its task away under the window)
    setStep('window');
    hold('window', () => poke(desktop, 'hideGameWindow'));
    run(async () => {
      await arrive(ch);
      await waitForPlay();
      await enterGame(ch);
    }, () => enterNow(ch));
  }
  // Each arrival is a function of arrivals.js, given the director's own helpers; then the window has its
  // music even if it came without its event (no lane D).
  const ctx = {
    STORY, state, bus, cue, poke, wait, tween, hold, release, putAway,
    office, desktop, cinema, props, haunt, walker, audio, ui, errand,
    standing, feet, followPath, whenNearChair,
  };
  async function arrive(ch) {
    await ARRIVALS[ch](ctx, CHAPTERS[ch].window);
    windowAppears();
    arrived = true;
    tellArrival(true);
  }
  // Play is yours to click, from the chair (the computer ignores you on your feet). While the window waits
  // and you are standing, the way back to the chair is painted; after STORY.autoPlay seconds the window
  // pulls you in anyway.
  async function waitForPlay() {
    // a stand-in desktop (lane D failed to load) has the method but nothing to click: do not wait on it
    const wantClick = !!desktop() && !desktop().isStub && typeof desktop().showGameWindow === 'function';
    followPath();
    await wait(wantClick ? STORY.autoPlay : STORY.autoPlayAlone, () => played);
  }
  // Into the monitor (from the chair: the story seats you if you are not in it), flip, paint in: the
  // chapter starts. What the arrival sent drifting through the room stops once the island is all you see.
  async function enterGame(ch) {
    setStep('enter');
    await sitYou();
    putAway('path');
    poke(audio, 'play', 'office:wind', { seconds: STORY.dolly });      // the dive is fast and windy
    await cue(cinema, 'dollyIntoMonitor', [STORY.dolly], STORY.dolly);
    flip('game');
    putAway('leaves'); putAway('live');
    stage(ch);
    placeInGame(ch);
    chapterTime(ch);
    await cue(cinema, 'wipe', ['paint', STORY.wipe], STORY.wipe);
    startPlay(ch);
  }
  function enterNow(ch) {
    if (standing()) poke(walker, 'sitDown');
    flip('game');
    stage(ch);
    placeInGame(ch);
    chapterTime(ch);
    startPlay(ch);
  }

  // ---------------------------------------------------------------- playing a chapter
  let playTime = 0, planned = false, forceGoal = false;
  const dawn = createDawnWatch();
  function startPlay(ch) {
    setStep('play');
    playTime = 0; planned = false; forceGoal = false; route = null;
    stepKey = ''; stepSince = 0; tree = null; nearTree = false; swordSeen = false;
    lookChests();
    if (ch === 3) { torchNet(); houseDirty = true; lookHouse(); leg3 = null; refusedAt = -Infinity; setSketch(!!plan); }
    if (ch === 4) dawn.fromJSON(null);
    if (ch === 5) { inMine = false; atChest = false; }
    setGoal(CHAPTERS[ch].goal);
  }
  function goalMet(ch, p) {
    if (forceGoal) return true;
    if (ch === 1) return rememberedLog(p);
    if (ch === 2) return holdsPickaxe(p);
    if (ch === 3) {                     // every outline filled, and a light of yours in the room: home
      const done = outlines().length === 0 && !!lit;
      if (done) home = { x: lit.x, y: lit.y, z: lit.z };
      return done;
    }
    if (ch === 4) { const T = game.time; return !!T && dawn.step({ t: T.t, phase: T.phase(), alive: !p.dead }); }
    if (ch === 5) return foundShine(p);
    return false;
  }
  function updatePlay(dt) {
    const ch = state.chapter, p = me();
    if (!p) return;
    playTime += dt;
    if (ch === 3 && houseDirty) lookHouse();
    holdTime(ch);
    if (!p.dead && goalMet(ch, p)) { finishChapter(ch); return; }
    if (!planned) { planned = true; planRoute(ch, p); }
    hint(ch, p);
    if (ch === 3 && leg3 !== legOf3()) planRoute(ch, p);   // the house, the old chest, the house again
    if (ch === 4) {
      // they come when you first hold the kid's sword, or after a while whether you made it or not
      if (!fightOn && (facts.swordHeld || playTime >= STORY.fightLate)) startFight();
      houseCall(p);
    }
    updatePath(dt, p);
  }
  // No longer playing (the goal is met, a new part begins, the story is over): the hints go, and a horde
  // that is still out is called off.
  function leavePlay() {
    clearHints();
    setSketch(false);
    endFight();
  }

  // ---------------------------------------------------------------- the step line, the ring, the satchel ring
  // "The next step is always on screen." Every frame of play the director gathers a plain `facts` object
  // (src/story/steps.js says what each field means), asks lane J's currentStep() which sentence is current,
  // and leaves the answer in state.stepLine for the story UI, with `pulse` once the same step has gone its
  // allowance without progress. The ring goes round the exact thing that step is about, in the world
  // (state.ring) or on the satchel's card (state.satchelRing).
  let facts = null, stepKey = '', stepSince = 0;
  let tree = null, nearTree = false;                    // chapter 1: the trunk the path leads to
  let swordSeen = false;                                // chapter 4: a sword has been in your hand
  const remembers = key => { const p = me(); return !!(p && p.unlocked && p.unlocked.has(key)); };
  function gather(ch, p) {
    const inv = p.inventory, held = (inv && typeof inv.held === 'function' && inv.held()) || null;
    const I = game.items, card = game.inventoryScreen;
    const f = {
      has: remembers,
      held,
      holdsBlock: !!held && !!I && typeof I.blockOf === 'function' && I.blockOf(held) != null,
      satchelOpen: !!card && !!card.isOpen && !card.isChestOpen,
    };
    if (ch === 1) {
      // by the tree, with some slack so the line does not flicker at the edge
      const d = tree ? Math.hypot(p.body.pos.x - tree.x - 0.5, p.body.pos.z - tree.z - 0.5) : Infinity;
      nearTree = d <= (nearTree ? STORY.treeFar : STORY.treeNear);
      f.nearTree = nearTree;
    } else if (ch === 3) {
      f.planLeft = outlines().length;
      f.planTotal = plan ? plan.cells.length : 0;
      f.chestOpen = chestOpenAt(P.oldChest);
      // the torch has left the kid's chest (taken, or handed over when the chest was broken). Not "a torch is
      // remembered": remembering comes in groups in this game, and says nothing about the chest
      f.torchTaken = !keeps[0];
      f.lit = !!lit;
    } else if (ch === 4) {
      f.swordHeld = !!held && held.endsWith('_sword');
      f.swordSeen = swordSeen || f.swordHeld;
      f.tallies = state.tallies || undefined;
      f.fightDone = tally.done;
    } else if (ch === 5) {
      rubble = rubbleCells();
      f.rubbleLeft = rubble.length;
      f.mineStage = mineStage(p, f.rubbleLeft);
      f.chestOpen = chestOpenAt(P.mine && P.mine.chest);
      f.diamondTaken = remembers('diamond');
    }
    return f;
  }
  // Chapter 5, how far the way has brought you (each stage, once reached, is kept): on the painted path to
  // the cave; at the kid's doorway, which has fallen in (while any of its rubble still stands); along the old
  // torches; by the chest. "At the doorway" is within STORY.mineNear of it and about level with it, so
  // walking the meadow over the mine does not count.
  let inMine = false, atChest = false, rubble = [];
  // the blocks of rubble still standing in the doorway, lowest first
  const rubbleCells = () => {
    const r = P.mine && P.mine.rubble;
    return Array.isArray(r) ? r.filter(c => isCell(c) && BLOCKS[world.get(c.x, c.y, c.z)].solid).sort((a, b) => a.y - b.y) : [];
  };
  function mineStage(p, rubbleLeft) {
    const m = P.mine, b = p.body.pos;
    const near = (c, r) => isCell(c) && Math.hypot(b.x - c.x - 0.5, b.y - c.y, b.z - c.z - 0.5) <= r;
    if (m && !atChest && near(m.chest, STORY.chestNear)) atChest = true;
    if (m && !inMine && (atChest || (near(m.entrance, STORY.mineNear) && Math.abs(b.y - m.entrance.y) <= STORY.mineLevel))) inMine = true;
    if (!inMine) return 'cave';
    if (rubbleLeft > 0) return 'rubble';
    return atChest ? 'chest' : 'torches';
  }
  // Lane K's card is showing this chest.
  const chestOpenAt = c => { const card = game.inventoryScreen; return isCell(c) && !!card && !!card.isChestOpen && sameCell(card.chestAt, c); };
  // Where the crayon ring goes for a step: a block or a cell by its whole-number corner, a point in metres.
  const cellRing = (c, kind) => (c && finite(c.x, c.y, c.z) ? { x: c.x, y: c.y, z: c.z, kind, r: 0 } : null);
  function ringOf(ch, step, p) {
    const id = step.instead || step.id;
    if (ch === 1) return cellRing(tree, 'block');
    // chapter 3: the nearest outline still empty (of the lowest layer that has any: the house goes up from
    // the ground), the kid's old chest, then the middle of the room's floor
    if (ch === 3) {
      if (id === 'build') return cellRing(nearestCell(lowest(outlines()), p), 'cell');
      if (id === 'chest' || id === 'take') return cellRing(P.oldChest, 'block');
      if (id === 'place' && plan) { const b = plan.inside; return { x: (b.x0 + b.x1 + 1) / 2, y: b.y0, z: (b.z0 + b.z1 + 1) / 2, kind: 'point', r: STORY.placeRing }; }
    }
    if (ch === 5) {
      // the mouth of the right cave (then its doorway) while the trail leads there; the lowest block of
      // rubble still in the doorway; then the kid's chest (nothing while the torches lead the way)
      if (id === 'cave') return caveRing(p);
      if (id === 'rubble') return cellRing(rubble[0], 'block');
      if (id === 'chest') return cellRing(P.mine && P.mine.chest, 'block');
    }
    return null;
  }
  // The cells of the lowest layer among some cells.
  const lowest = cells => { let y = Infinity; for (const c of cells) if (c.y < y) y = c.y; return cells.filter(c => c.y === y); };
  // The nearest of some cells to the player's eye.
  function nearestCell(cells, p) {
    const b = p.body.pos, ey = b.y + ((game.config && game.config.player && game.config.player.eye) || 1.62);
    let best = null, bd = Infinity;
    for (const c of cells) {
      const d = (c.x + 0.5 - b.x) ** 2 + (c.y + 0.5 - ey) ** 2 + (c.z + 0.5 - b.z) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function setRing(r) {
    const c = state.ring;
    if (!r) { if (c) state.ring = null; return; }
    if (!c || c.x !== r.x || c.y !== r.y || c.z !== r.z || c.kind !== r.kind || c.r !== r.r) state.ring = r;
  }
  // How long a step may be current before the line breathes and the ring grows (chapters.js).
  const allowance = (ch, id) => { const a = STORY.stepAllow[ch + ':' + id]; return Number.isFinite(a) ? a : STORY.stepAllow.default; };
  function hint(ch, p) {
    facts = gather(ch, p);
    const step = currentStep(ch, facts), cur = state.stepLine;
    if (ch === 4 && facts.swordHeld) swordSeen = true;
    if (!step) {
      // every step is behind you and the chapter is not over yet: the last one stays, ticked
      if (cur && !cur.done) state.stepLine = { ...cur, done: true, pulse: false };
      setRing(null);
      if (state.satchelRing) state.satchelRing = null;
      return;
    }
    // the same step, as far along as it was: its clock runs on; a new step or a new count starts it again
    const key = step.id + '|' + (step.n === null ? progress(ch) : step.n);
    if (key !== stepKey) { stepKey = key; stepSince = playTime; }
    // (and for a moment after a block was put down where it may not go: chapter 3's plan)
    const pulse = playTime - stepSince >= allowance(ch, step.instead || step.id) || playTime - refusedAt < STORY.refusePulse;
    if (!cur || cur.done || cur.id !== step.id || cur.index !== step.index || cur.text !== step.text || cur.n !== step.n || cur.of !== step.of || cur.pulse !== pulse) {
      state.stepLine = { ...step, done: false, pulse };
    }
    setRing(ringOf(ch, step, p));
    // On the satchel's card: lane J's helper says which thing a step is about. In chapter 4 it is the kid's
    // sword until it has been in your hand, whatever the sentence: the sword is remembered long before it
    // is held (planks bring back all of woodworking), so "remembered" cannot stand for "in hand".
    const want = ch === 4 ? (swordSeen ? null : 'wood_sword') : satchelRingFor(ch, step, facts);
    if (state.satchelRing !== want) state.satchelRing = want;
  }
  // What counts as getting somewhere on a step that has no count of its own: in the fight, another stroke.
  const progress = ch => (ch === 4 ? strokes : 0);
  function clearHints() {
    state.stepLine = null; state.ring = null; state.satchelRing = null; state.trail = null;
    facts = null; stepKey = '';
  }
  function finishChapter(ch) {
    setStep('thought');
    state.goalDone = true;
    leavePlay();                        // (the story UI ticks the last step off as the goal is met)
    route = null;
    bus.emit('story:goal', { chapter: ch, text: state.goal, done: true });
    run(async () => {
      await wait(STORY.thoughtDelay);
      const text = CHAPTERS[ch].thought;
      if (text) {
        state.thought = text;
        bus.emit('story:thought', { chapter: ch, text });
        await wait(STORY.thoughtHold);
        state.thought = '';
        await wait(STORY.thoughtGap);
      } else await wait(STORY.wonder);
      state.goal = ''; state.goalDone = false; state.tallies = null;
      if (ch >= LAST_CHAPTER) { await ending(); return; }
      // Back to work: first out of the game and away from the screen, then the window closes. The flip
      // lands with the screen filling the view and the game window still open on it, the island live there
      // (the island itself stops with the flip); you lean back into your chair as the monitor's frame, the
      // desk and the lamp come round it. Only then does the cursor go to the close button, the window close,
      // its colour drain and "Back to work." appear. The window stays held until it has closed, and the chair
      // until then too (getting up would hide the computer's screen, and the close with it).
      setStep('leave');
      recordGamePos();
      if (game.time) game.time.speed = 1;
      poke(haunt, 'live', true);
      hold('live', () => poke(haunt, 'live', false));
      poke(walker, 'lock', true);
      hold('chair', () => poke(walker, 'lock', false));
      flip('office');
      await cue(cinema, 'leanBack', [STORY.leanBack], STORY.leanBack);
      await cue(desktop, 'autoClose', [], 3);
      poke(desktop, 'hideGameWindow');
      release('window');
      putAway('live');
      putAway('chair');
      begin(ch + 1, false);
    }, () => {
      state.thought = ''; state.goal = ''; state.tallies = null;
      if (game.time) game.time.speed = 1;
      if (ch >= LAST_CHAPTER) freeNow(); else { flip('office'); begin(ch + 1, false); }
    });
  }

  // ---------------------------------------------------------------- your own house (chapter 3)
  // There is no house on the island: chapter 3 has you build a new one, block by block, on the plan drawn in
  // the yard (places.housePlan, gen-story.js placeHousePlan), and light it with the torch from the kid's old
  // chest (places.oldChest). While the chapter is played, game.sketch is the plan, for lane P's clicks
  // (src/player/interaction.js) and the pencil outlines (src/render/sketch.js):
  //   cells()               the outlines still empty, [{x, y, z, id}] in the plan's order (bottom up)
  //   has(x, y, z)          a cell of the plan that is still empty; constant time
  //   fill(x, y, z, pid)    build that cell with its own block from the plan, never what is in your hand
  //                         (remembered for you first if it is not yet), with a splash of paint
  //   only                  true: a held block goes nowhere but an outline...
  //   allows(x, y, z, key)  ...but for the torch: once every outline is filled, a torch or lantern may go in
  //                         the plan's room (and nowhere else)
  //   refused(x, y, z, key) a block put down where it may not go: the step line breathes its sentence
  // Breaking is as ever (break an outline's block and its outline comes back). The chapter ends when every
  // outline is filled and a light you placed stands in the room; that light's cell is your home from then
  // on, chapter 4's refuge (saved with the story). Filled outlines are ordinary placed blocks, kept in a save
  // with the world's edits; the empty ones sketch themselves in again when the chapter resumes. An island with
  // no plan sets no sketch: anything goes, and any light you place ends the chapter. The story looks again
  // only when a block has changed somewhere (houseDirty).
  const plan = (() => {
    const h = P.housePlan, b = h && h.inside;
    if (!h || !Array.isArray(h.cells) || !b || !finite(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1)) return null;
    const cells = h.cells.filter(c => isCell(c) && world.inBounds(c.x, c.y, c.z) && BLOCKS[c.id] && BLOCKS[c.id].solid).map(c => ({ x: c.x, y: c.y, z: c.z, id: c.id }));
    if (!cells.length) return null;
    return { cells, inside: { ...b }, door: isCell(h.door) ? { ...h.door } : null, centre: isCell(h.centre) ? { ...h.centre } : null };
  })();
  const planAt = new Map(plan ? plan.cells.map(c => [world.index(c.x, c.y, c.z), c]) : []);
  const LIGHTS = lightIds();
  let houseDirty = true, planLeft = [], lit = null, home = null, refusedAt = -Infinity, leg3 = null;
  function lookHouse() {
    houseDirty = false;
    planLeft = plan ? emptyCells(world, plan.cells) : [];
    const lights = placedLights(world);
    lit = (plan ? lights.find(L => insideBox(L, plan.inside)) : lights[0]) || null;
  }
  // the outlines still empty, as the world is now
  const outlines = () => { if (houseDirty) lookHouse(); return planLeft; };
  const sketch = {
    only: true,
    cells: () => outlines().slice(),
    has: (x, y, z) => world.inBounds(x, y, z) && planAt.has(world.index(x, y, z)) && world.get(x, y, z) === 0,
    fill(x, y, z, playerId) {
      if (!sketch.has(x, y, z)) return false;
      const c = planAt.get(world.index(x, y, z)), I = game.items;
      const p = (game.players && game.players.get(playerId)) || (isMe(playerId) ? me() : null);
      const key = I && typeof I.itemOfBlock === 'function' ? I.itemOfBlock(c.id) : null;
      if (!p || !key) return false;
      // (the plan's logs and planks are oak: someone who has only ever cut birch is given them)
      if (!(p.unlocked && p.unlocked.has(key))) give(key, p);
      let ok = false;
      try { ok = game.authority.placeBlock(playerId, x, y, z, key) === true; } catch (e) { warn('filling an outline failed', e); }
      if (!ok) return false;
      houseDirty = true;
      const fx = game.renderer && game.renderer.effects, mem = game.renderer && game.renderer.memory;
      try {
        if (mem && typeof mem.stamp === 'function') mem.stamp(x + 0.5, z + 0.5, STORY.fillSplash, 1, true);
        if (fx && typeof fx.popBlock === 'function') fx.popBlock(x, y, z, c.id, true);
        if (fx && typeof fx.burst === 'function') fx.burst(x, y, z, c.id, 6);
      } catch (e) { warn('the splash of a filled outline failed', e); }
      poke(audio, 'play', 'place', { block: c.id, y });
      return true;
    },
    allows(x, y, z, key) {
      const I = game.items, id = I && typeof I.blockOf === 'function' ? I.blockOf(key) : null;
      return !!plan && outlines().length === 0 && LIGHTS.includes(id) && insideBox({ x, y, z }, plan.inside);
    },
    refused() { refusedAt = playTime; },
  };
  function setSketch(on) {
    const want = on ? sketch : null;
    if (game.sketch !== want) game.sketch = want;
  }
  // On an island with no old chest at all, the torch it would have held, so the chapter can still end.
  function torchNet() {
    if (!isCell(P.oldChest) && !remembers('torch')) give('torch');
  }
  // Where chapter 3's painted path leads: the old chest once the house is built and the torch is still in it,
  // else the house (its doorway).
  const legOf3 = () => (outlines().length === 0 && keeps[0] && isCell(P.oldChest) ? 'chest' : 'house');
  function targets3() {
    leg3 = legOf3();
    if (leg3 === 'chest') return [P.oldChest];
    if (plan && plan.door) return [plan.door];
    return isCell(P.oldChest) ? [P.oldChest] : null;
  }
  // Chapter 4's refuge: your home (the lit light's cell), else the middle of your house's room, else the yard.
  const refuge = () => (home ? { x: home.x + 0.5, z: home.z + 0.5 } : plan && plan.centre ? { x: plan.centre.x, z: plan.centre.z } : yardCentre);
  const refugeCell = () => (home ? { ...home } : plan && plan.centre ? { x: Math.floor(plan.centre.x), y: plan.centre.y, z: Math.floor(plan.centre.z) } : yardCell());
  // The story hands a thing over itself (a safety net, never the usual way): it is remembered and carried.
  function give(key, p = me()) {
    if (!p || !game.memories || typeof game.memories.collect !== 'function') return;
    try { game.memories.collect(p, [key], { source: 'story' }); } catch (e) { warn('could not hand over ' + key, e); }
  }

  // ---------------------------------------------------------------- the kid's two chests
  // The old chest in the yard holds the kid's torch and the mine's the kid's diamond, each there once (lane
  // K's shelves, filled from places.chests). The usual way is to open the chest and take it. If someone
  // breaks the chest with the thing still in it, the thing is theirs anyway: without it the chapter could
  // not end. `keeps` is what each still held when the story last looked, because a broken chest's shelf is
  // gone before anyone hears of the break.
  const KEPT = [
    { key: 'torch', at: () => (isCell(P.oldChest) ? P.oldChest : null) },
    { key: 'diamond', at: () => (P.mine ? P.mine.chest : null) },
  ];
  const keeps = [false, false];
  function shelfHolds(i) {
    const c = KEPT[i].at(), key = KEPT[i].key;
    if (!isCell(c) || world.get(c.x, c.y, c.z) !== CHEST_ID) return false;
    const shelf = typeof world.chestAt === 'function' ? world.chestAt(c.x, c.y, c.z) : null;
    // a story chest nobody ever filled still owes its thing, until you have it
    return shelf ? Array.isArray(shelf.items) && shelf.items.includes(key) : !remembers(key);
  }
  function lookChests() { for (let i = 0; i < KEPT.length; i++) keeps[i] = shelfHolds(i); }
  // Something happened at a cell: if it is one of the two chests, look again; if the chest is gone with its
  // thing still in it, hand the thing over.
  function chestTouched(e) {
    if (!e) return;
    for (let i = 0; i < KEPT.length; i++) {
      const c = KEPT[i].at();
      if (!sameCell(c, e)) continue;
      const gone = world.get(c.x, c.y, c.z) !== CHEST_ID;
      if (gone && keeps[i]) give(KEPT[i].key);
      keeps[i] = gone ? false : shelfHolds(i);
    }
  }
  // ---------------------------------------------------------------- the fight (chapter 4)
  // Lots of monsters come in the night, and the night lasts until ten of each kind are beaten (the numbers
  // and the tally are lane J's fight.js; the horde is lane E2's game.entities.horde). The horde is kept to
  // the kinds whose tally is not full yet; when the last tally fills it is called off and the sun comes up
  // (holdTime). Only a monster you beat yourself counts. The tally is kept if you fall, and in a save.
  const tally = createTally();
  let fightOn = false, hordeOut = false, strokes = 0;
  function callHorde() {
    const left = tally.left(), c = refuge();
    if (!left.length) { if (hordeOut) { hordeOut = false; poke(entities, 'horde', null); } return; }
    hordeOut = true;
    poke(entities, 'horde', { types: left, alive: FIGHT.alive, around: { x: c.x, z: c.z }, ring: [FIGHT.ring[0], FIGHT.ring[1]], twoHits: true });
  }
  function startFight() {
    if (fightOn) return;
    fightOn = true;
    state.tallies = tally.list();
    callHorde();
  }
  function endFight() {
    fightOn = false;
    if (hordeOut) { hordeOut = false; poke(entities, 'horde', null); }
  }
  // entity:died {type, by}: a stroke when it was the player's own hit; a kind whose tally is full stops coming
  function monsterDown(e) {
    // every monster you beat yourself gives back exactly one heart (two health), in any chapter and after it
    const mine = me();
    if (e && mine && e.by === mine.id && FIGHT.kinds.includes(e.type)) poke(() => game.authority, 'heal', mine.id, STORY.heartPerKill);
    if (!e || !fightOn || state.chapter !== 4 || state.step !== 'play') return;
    const p = me(), kinds = tally.left().length;
    if (!p || !tally.count(e.type, e.by, p.id)) return;
    strokes++;
    state.tallies = tally.list();
    if (tally.left().length !== kinds) callHorde();
  }

  // chapter 4: wander far from your house and the path leads back to it (with no house, to the yard)
  function houseCall(p) {
    const c = refuge();
    const far = Math.hypot(p.body.pos.x - c.x, p.body.pos.z - c.z) > STORY.houseCall;
    const routed = !!route && route.key === 'house';
    if (far && !routed) startRoute('house', [refugeCell()], p);
    else if (!far && routed && route.ready) route = null;
  }

  // ---------------------------------------------------------------- the painted path
  let route = null;     // {key, targets, leg, search, path, tail, i, ready, at, off}
  let stampTimer = 0;
  function startRoute(key, targets, p) {
    if (!targets || !targets.length) { route = null; return; }
    const from = p.body.pos;
    route = { key, targets, leg: 0, search: createRouteSearch(world, from, targets[0]), path: [], tail: null, i: 0, ready: false, at: clock, off: 0 };
  }
  // Along a walk someone already found (lane W's way into the kid's mine): from its nearest cell when you
  // stand on it, else first a walk of your own to a step of it a little ahead (route.js joinWalk), past any
  // stretch of it a house of yours now stands across. (The rubble in the doorway is meant to shut it.)
  const shutByRubble = c => { const r = P.mine && P.mine.rubble; return Array.isArray(r) && r.some(b => b && b.x === c.x && b.z === c.z && (b.y === c.y || b.y === c.y + 1)); };
  const joinMine = (cells, pos) => joinWalk(world, cells, pos, { open: shutByRubble });
  function startRouteAlong(key, cells, p) {
    const j = joinMine(cells, p.body.pos);
    if (j.k < 0) { route = null; return; }
    const rest = cells.slice(j.k).map(c => ({ x: c.x, y: c.y, z: c.z }));
    const end = rest[rest.length - 1];
    if (j.on) { route = { key, targets: [end], leg: 1, search: null, path: rest, tail: null, i: 0, ready: true, at: clock, off: 0 }; return; }
    route = { key, targets: [rest[0], end], leg: 0, search: createRouteSearch(world, p.body.pos, rest[0], { near: 1, nearY: 2 }), path: [], tail: rest, i: 0, ready: false, at: clock, off: 0 };
  }
  // Coming back into the island for chapter 5: the step of the way ahead to face, the furthest of the next
  // few you can see from where you stand (from inside your house: its doorway, not the wall beside the old
  // walk). The join is found here and now (a short search, once, under the paint).
  function alongWalk(cells, at) {
    const j = joinMine(cells, at);
    if (j.k < 0) return null;
    let way = cells.slice(j.k);
    if (!j.on) {
      const search = createRouteSearch(world, at, cells[j.k], { near: 1, nearY: 2, maxNodes: STORY.path.aimNodes });
      search.step(Infinity);
      if (search.path && search.path.length) way = search.path.slice(1).concat(way);
    }
    const eye = { x: at.x, y: at.y + 1.6, z: at.z };
    let best = way[Math.min(way.length - 1, STORY.aimAhead)];
    for (let i = Math.min(way.length - 1, STORY.aimAhead); i >= 0; i--) {
      const c = way[i];
      if (clearSight(world, eye, { x: c.x + 0.5, y: c.y + 0.4, z: c.z + 0.5 })) { best = c; break; }
    }
    return best;
  }
  const mineWalk = () => {
    const r = P.mine && P.mine.route;
    return Array.isArray(r) && r.length > 1 && r.every(c => c && finite(c.x, c.y, c.z)) ? r : null;
  };
  // Waypoints still ahead: past the mine's entrance (closer to the chest than the entrance is), only the chest.
  function remaining(targets, p) {
    if (targets.length < 2) return targets;
    const last = targets[targets.length - 1], first = targets[0], b = p.body.pos;
    const d = (a, c) => Math.hypot(a.x - c.x, (a.y - c.y), a.z - c.z);
    return d(b, last) < d(first, last) ? [last] : targets;
  }
  function planRoute(ch, p) {
    const at = p.body.pos;
    let targets = null;
    try {
      if (ch === 1) { tree = nearestTree(world, at, { radius: 44 }) || nearestBlock(world, at, LOGS, { radius: 44, below: 4, above: 9 }); targets = tree && [tree]; }
      else if (ch === 3) targets = targets3();
      else if (ch === 5 && mineWalk()) { startRouteAlong('ch5', mineWalk(), p); return; }
      else if (ch === 5) {
        const m = P.mine;
        if (m && m.chest && finite(m.chest.x, m.chest.y, m.chest.z)) targets = m.entrance && finite(m.entrance.x, m.entrance.y, m.entrance.z) ? [m.entrance, m.chest] : [m.chest];
        else { const t = nearestBlock(world, at, SHINE_BLOCKS, { radius: 60, below: 40, above: 10, exposed: true }); targets = t && [t]; }
      }
    } catch (e) { warn('could not find the way', e); targets = null; }
    if (targets) startRoute('ch' + ch, remaining(targets, p), p); else route = null;
  }
  function stepRoute() {
    if (!route || route.ready) return;
    const st = route.search.step(STORY.path.budget);
    if (st === 'searching') return;
    const cells = route.search.path || [];
    route.path = route.path.length ? route.path.concat(cells.slice(1)) : cells;
    if (route.tail) { route.path = route.path.concat(route.tail); route.tail = null; route.leg = route.targets.length; route.ready = true; }
    else if (++route.leg < route.targets.length) {
      const last = route.path[route.path.length - 1] || footCell(world, me().body.pos);
      route.search = createRouteSearch(world, { x: last.x + 0.5, y: last.y, z: last.z + 0.5 }, route.targets[route.leg]);
    } else route.ready = true;
  }
  function updatePath(dt, p) {
    updateTrail(state.chapter);
    if (!route) return;
    stepRoute();
    if ((stampTimer -= dt) > 0) return;
    const S = STORY.path;
    stampTimer = S.every;
    const mem = game.renderer && game.renderer.memory;
    if (!mem || typeof mem.stamp !== 'function') return;
    const goal = route.targets[route.targets.length - 1];
    try {
      mem.stamp(goal.x + 0.5, goal.z + 0.5, S.goal.radius, S.goal.value, false);
      const path = route.path;
      if (!path.length) return;
      const n = nearestOnRoute(path, p.body.pos, route.i);
      route.i = Math.max(0, n.i);
      for (let j = route.i + S.from; j <= Math.min(path.length - 1, route.i + S.to); j++) {
        const k = (j - route.i - S.from) / Math.max(1, S.to - S.from);
        mem.stamp(path[j].x + 0.5, path[j].z + 0.5, S.radius, S.near - (S.near - S.far) * k, false);
      }
      // wandered off: find the way again from here (not too often)
      route.off = n.d > S.offRoute ? route.off + S.every : 0;
      if (route.ready && route.off >= S.offFor && clock - route.at >= S.rerouteEvery) {
        if (route.key === 'house') startRoute('house', route.targets, p); else planRoute(state.chapter, p);
      }
    } catch (e) { warn('painting the path failed', e); route = null; }
  }

  // ---------------------------------------------------------------- the crayon trail
  // While the step line sends you somewhere (steps.js trailFor: the tree, the old chest, the cave) or the
  // night calls you home (chapter 4's 'house' walk), the walk the painted path follows is drawn on the
  // ground as a crayon line too (src/ui/story-trail.js): state.trail = {id, cells, end}. A new walk takes
  // its place only once it is found, so the line never blinks while the way is being found again.
  // Chapter 5's line ends in front of the mine's doorway (from there the rubble, then the old torches).
  // Only cells a body can stand in are drawn: a walk that could not be found all the way (a partial search
  // runs on to its goal in a straight line, through a hill or over a drop) has that stretch left out.
  let trailId = 0, trailOf = null;
  function updateTrail(ch) {
    const line = state.stepLine;
    const want = !!route && (route.key === 'house' || (!!line && !line.done && trailFor(ch, line.instead || line.id)));
    if (!want) { if (state.trail) state.trail = null; trailOf = null; return; }
    if (!route.ready || (state.trail && trailOf === route.path)) return;
    trailOf = route.path;
    const cells = route.path.slice(0, trailEnd(ch, route.path) + 1).filter(c => standable(world, c.x, c.y, c.z));
    state.trail = cells.length > 1 ? { id: ++trailId, cells, end: cells.length - 1 } : null;
  }
  // the doorway's step on a walk (its rubble's lowest cell, or the nearest step to it), else -1
  function doorwayOn(path) {
    const e = P.mine && P.mine.entrance;
    if (!isCell(e) || !path.length) return -1;
    const k = path.findIndex(c => sameCell(c, e));
    return k >= 0 ? k : nearestOnRoute(path, { x: e.x + 0.5, y: e.y, z: e.z + 0.5 }, 0).i;
  }
  function trailEnd(ch, path) {
    if (ch === 5) { const k = doorwayOn(path); if (k > 0) return k - 1; }
    return path.length - 1;
  }
  // Chapter 5's ring while the step is to go to the cave: the mouth of the right cave (over the step of the
  // walk nearest lane W's mouth, before the doorway, and never lower than the ground at the mouth: a pit's
  // mouth is circled over the hole, where it shows from across the meadow), until you are nearly there
  // (close by, or that far along the walk: by then the trail on the ground leads in); then the doorway.
  let mouthOf = null;           // {path, k}: the mouth's step on the current walk
  function caveRing(p) {
    const m = P.mine;
    if (!m || !route || route.key !== 'ch5' || !route.ready) return null;
    const path = route.path;
    if (!mouthOf || mouthOf.path !== path) {
      const door = doorwayOn(path);
      let k = door;
      if (isCell(m.mouth) && door > 0) {
        let bd = Infinity;
        for (let i = 0; i < door; i++) { const d = Math.hypot(path[i].x - m.mouth.x, path[i].z - m.mouth.z); if (d < bd) { bd = d; k = i; } }
      }
      mouthOf = { path, k };
    }
    const k = mouthOf.k;
    const c = k >= 0 ? path[k] : null;
    const close = !!c && Math.hypot(p.body.pos.x - c.x - 0.5, p.body.pos.z - c.z - 0.5) <= STORY.path.mouthNear;
    if (c && !close && route.i < k - STORY.path.pastMouth) {
      const top = isCell(m.mouth) ? m.mouth.y + 1 : c.y;
      return ringFor(5, { id: 'cave' }, { cave: { x: c.x, y: Math.max(c.y, top), z: c.z } });
    }
    return cellRing(rubble[0] || m.entrance, 'block');
  }

  // ---------------------------------------------------------------- the ending
  async function ending() {
    setStep('ending');
    // the window will not close: the button slides away, and blooms when you catch it
    await cue(desktop, 'refuseClose', [], STORY.refuseWait);
    recordGamePos();
    flip('office');
    stage(5);
    // every monitor on the floor shows the island again while the walls go: lane H renders it live, and from
    // the chair's own eye (over the desk at the lake), not from where you stand in the kid's mine
    const seat = office() && office().seat;
    const eye = seat && finite(seat.x, seat.y, seat.z) ? { x: seat.x, y: seat.y, z: seat.z, yaw: Number.isFinite(seat.yaw) ? seat.yaw : 0, pitch: Number.isFinite(seat.pitch) ? seat.pitch : 0 } : undefined;
    poke(haunt, 'live', true, eye);
    hold('live', () => poke(haunt, 'live', false));
    await cue(cinema, 'pullOut', [STORY.pullOut], STORY.pullOut);
    // golden hour on the island behind the walls; the first colour's music, in full
    if (game.time) { game.time.t = STORY.golden; game.time.speed = 1; }
    music(true);
    // the walls peel away, and the island they reveal is painted all around the desk
    await tween(v => { poke(props, 'peel', v); paintMeadow(v); }, 0, 1, STORY.peel);
    paintMeadow(1);
    // the sheep walks out onto the grass; it has a head start before you get up
    const H = haunt();
    if (H && typeof H.sheep === 'function') { poke(haunt, 'sheep', 'leave'); await wait(STORY.sheepLeaves); }
    // in the chair at the desk in the meadow (the office stood on it all along), then up on your feet and
    // out from behind the desk, looking at the lake
    const spot = toDesk();
    await cue(cinema, 'stand', [STORY.standUp, spot], STORY.standUp);
    if (game.time) { goldenHold = true; game.time.speed = STORY.goldenSpeed; }
    free(false);
  }
  // The meadow comes back in colour as the walls go: a disc of paint from the desk out over the lake.
  function paintMeadow(k) {
    const d = P.meadowDesk, mem = game.renderer && game.renderer.memory;
    if (!d || !finite(d.x, d.z) || !mem || typeof mem.stamp !== 'function') return;
    const yaw = Number.isFinite(d.yaw) ? d.yaw : 0, M = STORY.meadow;
    const r = M.from + (M.to - M.from) * k, ahead = M.ahead * k;
    try { mem.stamp(d.x + 0.5 - Math.sin(yaw) * ahead, d.z + 0.5 - Math.cos(yaw) * ahead, r, 1, true); }
    catch (e) { warn('painting the meadow failed', e); }
  }
  // Into the island at the desk in the meadow: the player sits on the chair's spot (where the cinema rises
  // from if it has no chair of its own) and wakes from now on beside the desk. Returns that spot.
  function toDesk() {
    flip('game');
    poke(desktop, 'close');
    release('window');
    putAway('live');
    const spot = deskSpot();
    world.spawn = { x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, pitch: 0 };
    const chair = chairSpot();
    place(chair ? { ...chair, pitch: 0 } : spot);
    return spot;
  }
  function freeNow() {
    const spot = toDesk();
    poke(cinema, 'stand', 0, spot);
    free(false);
  }
  function free(restored) {
    state.chapter = FREE;
    state.step = 'free';
    state.done = true;
    state.goal = ''; state.goalDone = false; state.thought = '';
    leavePlay(); state.tallies = null;
    route = null;
    if (game.time && game.time.speed !== 1 && !goldenHold) game.time.speed = 1;
    bus.emit('story:chapter', { chapter: FREE, restored: !!restored });
    bus.emit('story:step', { chapter: FREE, step: 'free' });
    if (!restored) bus.emit('story:done', {});
  }

  // After the ending the golden hour lingers a while (time runs slower until the sun starts to set).
  let goldenHold = false;
  function holdGolden() {
    const T = game.time;
    if (!goldenHold || !T) return;
    if (T.t >= STORY.goldenUntil || T.t < STORY.golden - 0.05) { goldenHold = false; T.speed = 1; }
    else if (T.speed !== STORY.goldenSpeed) T.speed = STORY.goldenSpeed;
  }

  // ---------------------------------------------------------------- Things to do (the v1 notebook)
  const sunset = createSunsetWatch(), night = createNightWatch(), dive = createDiveWatch();
  function tick(id) {
    const it = state.items[id];
    if (!it || it.done) return false;
    it.done = true; it.at = Date.now();
    state.ticks = ITEM_IDS.filter(k => state.items[k].done).length;
    bus.emit('story:tick', { id, ticks: state.ticks });
    return true;
  }
  const open = id => !!state.items[id] && !state.items[id].done;
  function outdoors(p) {
    const L = game.light;
    if (!L || !L.getSky) return true;
    return L.getSky(Math.floor(p.body.pos.x), Math.floor(p.body.pos.y + 1.6), Math.floor(p.body.pos.z)) >= 10;
  }
  function notebookFrame(dt) {
    const p = me();
    if (!p) return;
    const b = p.body, alive = !p.dead, time = game.time;
    if (time) {
      const gdt = dt * (time.speed || 0);
      if (sunset.step(gdt, { t: time.t, outdoors: alive && outdoors(p), alive, x: b.pos.x, z: b.pos.z }) && open('sunset')) tick('sunset');
      if (night.step({ t: time.t, phase: time.phase(), alive }) && open('first_night')) tick('first_night');
    }
    if (!alive) { dive.reset(); return; }
    if (dive.step(b) && open('high_dive')) tick('high_dive');
    if (open('dig_down') && dugDown(world, surface, b)) tick('dig_down');
    if (open('tower') && onTower(world, b)) tick('tower');
    if (open('mountain_top') && onMountain(world, b)) tick('mountain_top');
    if (open('get_lost') && farFrom(b.pos, yardCentre)) tick('get_lost');
  }

  // ---------------------------------------------------------------- events
  const inGame = () => state.layer === 'game';
  const offs = [
    bus.on('desktop:task', e => {
      if (!e || typeof e.name !== 'string') return;
      if (!e.done) { task = e.name; return; }
      if (task === e.name) task = null;
      finished();
    }),
    bus.on('desktop:play', () => { if (state.step === 'window') played = true; }),
    bus.on('desktop:opening', () => windowAppears()),
    bus.on('office:use', used),
    bus.on('errand:haunt', () => reachedBy('printer')),   // the haunted printer was used: as good as being there
    bus.on('item:unlocked', e => { if (isMe(e.id)) { const id = itemForKey(e.key); if (id && open(id)) tick(id); } }),
    bus.on('block:broken', e => {
      houseDirty = true;
      chestTouched(e);                                     // a story chest broken with its thing still in it
      if (!isMe(e.by) || !inGame()) return;
      for (const id of itemsForHarvest(e.id, e.harvest)) if (open(id)) tick(id);
    }),
    bus.on('entity:died', monsterDown),
    bus.on('chest:changed', chestTouched),      // (a take from a story chest changes its shelf: lane K says so here)
    bus.on('block:placed', e => {
      houseDirty = true;
      if (!isMe(e.by) || !inGame()) return;
      if (open('bad_house') && houseCluster(world, e.x, e.y, e.z)) tick('bad_house');
      if (open('pretty_thing') && prettyRow(world, e.x, e.y, e.z)) tick('pretty_thing');
    }),
    bus.on('entity:named', e => { if (e.type === 'sheep' && isMe(e.by) && open('name_sheep')) tick('name_sheep'); }),
  ];

  // ---------------------------------------------------------------- boot
  // Story mode starts in the office (docs/PHASE3.md). A fresh story begins on the first frame of play;
  // a saved one (fromJSON) at the start of its chapter, or free after the ending.
  let pendingBegin = null, skipOpening = false, looked = false;
  // (the player keeps the place main.js gave it: a fresh story puts you in the yard on the first way in)
  state.layer = 'office';
  game.sketch = null;
  game.layer = 'office';
  if (game.renderer && typeof game.renderer.setLayer === 'function' && game.renderer.layer !== 'office') poke(() => game.renderer, 'setLayer', 'office');

  const story = {
    state,
    items: ITEM_IDS,
    chapters: CHAPTERS,
    get gameSpawn() { return { ...gameSpawn }; },
    get route() { return route ? route.path : null; },

    update(dt) {
      if (IDLE_MODES.has(game.mode)) return;
      dt *= hurry;
      clock += dt;
      if (!looked) { looked = true; lookChests(); }       // (main.js has filled the world's chests by now)
      if (pendingBegin) { const b = pendingBegin; pendingBegin = null; begin(b.chapter, b.restored); }
      else if (state.step === 'start') { if (skipOpening) begin(1, false); else startOpening(); }
      tickTimers();
      tickTweens(dt);
      if (state.step === 'office') updateOffice(dt);
      else if (state.step === 'window') keepPath();
      updateWork(dt);
      if (state.layer === 'game' && GAME_STEPS.has(state.step)) { recordGamePos(); notebookFrame(dt / hurry); }
      if (state.step === 'play') updatePlay(dt);
      else if (state.step === 'thought') holdTime(state.chapter);
      else if (state.step === 'free') holdGolden();
    },

    toJSON() {
      return {
        v: 3,
        chapter: state.chapter, done: state.done,
        items: JSON.parse(JSON.stringify(state.items)),
        track: {
          gamePos: gamePos ? { ...gamePos } : null,
          tally: tally.toJSON(),
          sunset: sunset.toJSON(), night: night.toJSON(),
          home: home ? { ...home } : null,
        },
      };
    },

    fromJSON(o) {
      if (!o || typeof o !== 'object' || o.v !== 3) return false;        // an older story's save starts this one fresh
      cancel();
      const ch = Math.max(0, Math.min(FREE, Number.isFinite(o.chapter) ? o.chapter | 0 : 0));
      state.items = freshItems();
      for (const id of ITEM_IDS) {
        const it = o.items && o.items[id];
        if (it && it.done) state.items[id] = { done: true, at: it.at ?? null };
      }
      state.ticks = ITEM_IDS.filter(k => state.items[k].done).length;
      const t = o.track || {};
      const g = t.gamePos;
      gamePos = g && finite(g.x, g.y, g.z) ? { x: g.x, y: g.y, z: g.z, yaw: Number.isFinite(g.yaw) ? g.yaw : 0, pitch: Number.isFinite(g.pitch) ? g.pitch : 0 } : null;
      tally.fromJSON(t.tally); strokes = 0;
      sunset.fromJSON(t.sunset); night.fromJSON(t.night); dive.reset();
      home = isCell(t.home) && [t.home.x, t.home.y, t.home.z].every(Number.isInteger) ? { x: t.home.x, y: t.home.y, z: t.home.z } : null;
      if (ch >= FREE) {
        const spot = deskSpot();
        world.spawn = { x: spot.x, y: spot.y, z: spot.z, yaw: spot.yaw, pitch: 0 };
        flip('game');
        pendingBegin = null;
        free(true);
        return true;
      }
      state.done = false;
      state.goal = ''; state.goalDone = false; state.thought = '';
      flip('office');
      // saved before the story began (during the opening): it begins as a fresh one does
      if (ch < 1) { state.chapter = 0; state.step = 'start'; pendingBegin = null; return true; }
      // the start of the chapter: its office stretch, with the office as the earlier arrivals left it
      state.chapter = ch; state.step = 'office';
      pendingBegin = { chapter: ch, restored: true };
      return true;
    },

    // Debug hooks (?debug, lane C's e2e): move the story along without playing it.
    debug: {
      // end the office stretch now (and the opening, if it is still playing)
      office() { if (state.step === 'opening') begin(1, false); forceOffice = true; },
      play() { if (state.step === 'window') played = true; },  // as if Play was clicked on the game window
      goal() { if (state.step === 'play') forceGoal = true; }, // the chapter's goal is met
      hurry(k = 1) { hurry = Number(k) > 0 ? Number(k) : 1; }, // the story's own clock runs k times faster
      // whatever the story is waiting for, now
      skip() {
        if (state.step === 'start') skipOpening = true;
        else if (state.step === 'opening') begin(1, false);
        else if (state.step === 'office') forceOffice = true;
        else if (state.step === 'window') played = true;
        else if (state.step === 'play') forceGoal = true;
        else for (const w of timers) w.at = clock;
      },
      // restart at the start of a chapter (1..5), or free play (6), as a save would
      goto(ch) {
        ch = Math.max(1, Math.min(FREE, ch | 0));
        if (ch >= FREE) { cancel(); freeNow(); return; }
        begin(ch, true);
      },
      // play arrival n (1..5) by itself, from the chair, in the room as the arrivals before it left it: for
      // proofs. The Promise resolves true when it has played (the window is open and the story waits for
      // Play as usual), false if something else took over first.
      arrival(n) {
        n = Math.max(1, Math.min(LAST_CHAPTER, n | 0));
        begin(n, true);
        return new Promise(resolve => { arrivalAsked = resolve; startWindow(n); });
      },
      get route() { return route ? { key: route.key, ready: route.ready, length: route.path.length, i: route.i, targets: route.targets } : null; },
      get clock() { return clock; },
      get facts() { return facts; },                            // what the step line was last decided from
      get home() { return home ? { ...home } : null; },          // your house's light (chapter 3 on), or null
      get plan() { return plan ? { total: plan.cells.length, left: outlines().length } : null; },   // chapter 3's outlines
      get arrived() { return state.step === 'window' && arrived; },   // the arrival has played; waiting for Play
      // the work line as last handed to the office's words, and the tasks finished in this stretch
      get work() { return { text: workShown, pulse: workPulsed, done: work, idle: workIdle }; },
    },

    dispose() { cancel(); leavePlay(); poke(ui, 'work', '', { pulse: false }); for (const off of offs) off(); },
  };
  return story;
}

// The nearest place around x,y,z (feet) where a body fits: same column first, then a growing ring.
function fitNear(world, x, y, z) {
  const fx = Math.floor(x), fz = Math.floor(z), fy = Math.floor(y);
  for (let r = 0; r <= 3; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    for (const dy of [0, 1, -1, 2, -2, 3]) {
      if (standable(world, fx + dx, fy + dy, fz + dz)) return { x: fx + dx + 0.5, y: fy + dy, z: fz + dz + 0.5 };
    }
  }
  return null;
}
