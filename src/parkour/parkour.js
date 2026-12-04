// The parkour mode (docs/PHASE5.md "Lane parkour"): game.parkour, made by main.js for ?mode=parkour after the
// renderer, the HUD and the menus. The course comes from gen-parkour.js through game.places.course.
//
// What it does each frame (update(dt), every frame, cheap: a few comparisons and the clock's text):
//   - runs the climb (run.js): the clock while you play, a checkpoint note and a splash of paint on each new
//     pad, a paper wipe and back to the last pad after a fall, the trophy when you touch or click it;
//   - at the trophy: paint fireworks over the island, a few happy bars of the game's own tune, wings (flying
//     with the multiplayer numbers: config.creative becomes config.js flyRules() until the next climb) and the
//     prize card a moment later, with Climb again and Fly around.
// R takes you back to your last checkpoint (the same paper wipe as a fall, the clock running on); pressed while
// you stand on that checkpoint, to the one before it, and so on back; on the start pad it restarts the climb
// and its clock, and once you are at the top it starts a new climb. The pause card's Restart the climb
// (menus.js) starts again from the start pad too.
// The whole island is painted from the first frame (the memory map, stamped once, for good), and the time of
// day is held at config.parkour.time.
//
// Everyone else on the course at the same time shows as a see-through ghost, with "3 others climbing" under the
// clock and who else made it on the prize card (ghosts.js, over the relay's PARKOUR peer room; with no relay
// the course is climbed alone, exactly as before). Ghosts never touch the climb: no collision, no rules.
//
// The leaderboard (board.js, on the same server as the relay): the prize card asks for your name and puts your
// time on this level's board, then shows it; the first card (menus.js) shows it before you climb. A climb a
// debug teleport helped (teleport(n)) never goes on it.
//
// The moving parts (movers.js, drawn by movers-view.js): platforms, piston heads, the big wheel's cars and thin
// posts, solid boxes in world.boxes moved on the course's own clock. beforeMove(dt) runs them every frame
// before the player moves (main.js), so you ride a platform without the view lagging behind it; the clock
// stops while the game is paused.
//
// API: { run, course, level, board, movers, update(dt), beforeMove(dt), restart(), backKey(), finish(), teleport(n), wings,
//        ui, fireworks, ghosts }.
import { flyRules } from '../config.js';
import { createRun, rayBox } from './run.js';
import { createParkourUi } from './ui.js';
import { createFireworks } from './fireworks.js';
import { createGhosts, findRelay, climberName, NO_NAME } from './ghosts.js';
import { createBoardClient, boardUrl } from './board.js';
import { levelOf } from './levels.js';
import { rememberName } from '../ui/menus.js';
import { createMoverSet } from './movers.js';
import { createMoverView } from './movers-view.js';

const CARD_DELAY = 2.6;       // seconds of fireworks before the prize card comes up
const SPLASH = ['wool_red', 'wool_yellow', 'wool_blue', 'wool_green', 'wool_purple', 'wool_pink'];

// Your best time in localStorage under config.parkour.bestKey: {best: seconds, at: ms}.
export function bestStore(key, storage = (typeof localStorage !== 'undefined' ? localStorage : null)) {
  return {
    load() {
      const o = JSON.parse(storage.getItem(key) || 'null');
      return o && Number.isFinite(o.best) && o.best > 0 ? o.best : null;
    },
    save(best) { storage.setItem(key, JSON.stringify({ best, at: Date.now() })); },
  };
}

export function createParkour(game) {
  const course = game.places && game.places.course;
  if (!course || !course.checkpoints) throw new Error('parkour: the world has no course (generate with mode parkour)');
  const rules = game.config.parkour || {};
  const level = levelOf(rules.level);
  const run = createRun(course, rules, bestStore(rules.bestKey || level.bestKey));
  const ui = createParkourUi(game);
  const fireworks = createFireworks(game, ui.fireworksCanvas);
  // the moving parts: solid boxes the physics collides with, on the course's own clock
  const movers = createMoverSet(course.movers || [], { world: game.world });
  game.world.boxes = movers.solids;
  let moverView = null;
  try { moverView = createMoverView(game, movers); } catch (e) { console.warn('[parkour] the moving parts are not drawn', e); }
  // the relay, found once (a quiet HEAD of this page's own server): the ghosts meet there, and the leaderboard
  // lives on the same server
  const relay = findRelay(game);
  const board = createBoardClient({ url: relay.then(boardUrl) });
  let ghosts = null;
  try { ghosts = createGhosts(game, { ui, run, relay }); } catch (e) { console.warn('[parkour] no ghosts this time', e); }
  const sound = (name, opts) => { try { if (game.audio && game.audio.play) game.audio.play(name, opts); } catch (e) { /* optional */ } };
  let wings = false, backIn = -1, cardIn = -1, finished = null;

  // the whole island in colour, for good, and the afternoon held where it is
  try { game.renderer.memory.stamp(game.world.sx / 2, game.world.sz / 2, Math.max(game.world.sx, game.world.sz) * 1.6, 1, true); }
  catch (e) { console.warn('[parkour] could not paint the island', e); }
  if (game.time) { game.time.t = rules.time ?? game.time.t; game.time.speed = 0; }

  const me = () => game.localPlayer;
  // the name the prize card offers for the board: the one you used last (or Multiplayer's), or none yet
  const yourName = () => { const n = climberName(game); return n === NO_NAME ? '' : n; };
  function setWings(on) {
    wings = on;
    game.config.creative = on ? flyRules() : null;
    ui.setWings(on);
  }

  // Stand on checkpoint n's pad (1..7), facing on along the course. The climb's own moves (a restart, the way
  // back after a fall) use place(); teleport(n) is the debug hook, and a climb it helped stays off the board.
  function teleport(n) {
    const ok = place(n);
    if (ok && run.state !== 'done') run.assisted = true;
    return ok;
  }
  function place(n) {
    const cp = course.checkpoints[Math.max(1, Math.min(course.checkpoints.length, n)) - 1], p = me();
    if (!cp || !p) return false;
    const b = p.body;
    b.pos.x = cp.x; b.pos.y = cp.y; b.pos.z = cp.z;
    b.vel.x = b.vel.y = b.vel.z = 0;
    b.onGround = true;
    p.yaw = cp.yaw; p.pitch = -0.12; p.flying = false;
    return true;
  }

  function restart() {
    run.restart();
    setWings(false);
    fireworks.stop();
    ui.hidePrize();
    backIn = -1; cardIn = -1; finished = null;
    place(1);
    sound('ui:close');
  }

  function finish() {
    const ev = run.finish();
    if (ev) onFinish(ev);
    return ev;
  }

  function onFinish(ev) {
    finished = ev;
    const p = me(), s = course.summit;
    fireworks.show({ x: s.x, y: s.y + game.config.player.eye, z: s.z }, p ? p.yaw : 0);
    sound('story:first-colour');
    setWings(true);
    cardIn = CARD_DELAY;
  }

  // the card: an overlay of its own, so the pointer is free to click it
  function openCard() {
    if (!finished || !game.openOverlay || !game.openOverlay('prize')) return false;
    const ev = finished;
    ui.showPrize(finished, {
      again: () => { restart(); game.closeOverlay(); },
      fly: () => { ui.hidePrize(); game.closeOverlay(); },
      board: {
        level, name: yourName(), open: !ev.assisted,
        seen: name => board.seen(level.key, name),
        view: name => board.view(level.key, { name }),
        submit: name => { rememberName(name); return board.submit({ level: level.key, name, time: ev.time }); },
      },
    });
    return true;
  }
  // Esc on the card (main.js closes the overlay) takes the card with it
  if (game.bus) game.bus.on('mode', ({ mode, prev }) => { if (prev === 'prize' && mode !== 'prize') ui.hidePrize(); });

  function onEvents(events) {
    for (const e of events) {
      if (e.type === 'checkpoint') {
        ui.showNote(e.n, e.of, rules.note ?? 2.4);
        sound('unlock');
        const cp = course.checkpoints[e.n - 1], fx = game.renderer && game.renderer.effects;
        if (fx && fx.burst) {
          for (let k = 0; k < 3; k++) {
            const key = SPLASH[(e.n + k * 2) % SPLASH.length], id = blockId(key);
            if (id != null) fx.burst(Math.floor(cp.x - 0.5 + (k - 1) * 0.6), cp.y - 1, Math.floor(cp.z - 0.5), id, 14);
          }
        }
      } else if (e.type === 'fall' || e.type === 'back') {
        ui.startWipe(rules.wipe ?? 0.5);
        backIn = (rules.wipe ?? 0.5) * 0.5;
        sound('ui:close');
      } else if (e.type === 'finish') onFinish(e);
    }
  }
  const ids = {};
  function blockId(key) {
    if (key in ids) return ids[key];
    let id = null;
    try { id = game.items && game.items.blockOf ? game.items.blockOf(key) : null; } catch (e) { id = null; }
    ids[key] = id;
    return id;
  }

  // A click on the trophy, from within reach, counts as touching it.
  function clickedTrophy() {
    const inp = game.input, p = me();
    if (!inp || !p || !inp.clicked || !inp.clicked('left')) return false;
    const eye = { x: p.body.pos.x, y: p.body.pos.y + game.config.player.eye, z: p.body.pos.z };
    const cp = Math.cos(p.pitch);
    const d = { x: -Math.sin(p.yaw) * cp, y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * cp };
    const hit = rayBox(course.trophy, eye, d);
    return hit >= 0 && hit <= game.config.player.reach;
  }

  // Before the player moves: the machine turns, and carries or pushes you.
  function beforeMove(dt) {
    if (!movers.movers.length || game.mode === 'paused' || game.mode === 'boot') return;
    const p = me();
    movers.step(dt, p && p.body && !p.flying ? [p.body] : []);
    if (moverView) moverView.update();
  }

  function update(dt) {
    const mode = game.mode, p = me();
    if (p && mode !== 'title' && mode !== 'boot') {
      const playing = mode === 'play';
      if (playing && run.state !== 'done' && clickedTrophy()) finish();
      onEvents(run.step(dt, p.body, { playing, flying: !!p.flying }));
    }
    if (backIn >= 0) { backIn -= dt; if (backIn < 0) { place(run.checkpoint); run.respawned(); } }
    if (cardIn >= 0) { cardIn -= dt; if (cardIn < 0 && !openCard()) cardIn = 0.2; }   // behind the pause card: try again
    fireworks.update(dt);
    if (ghosts) { try { ghosts.update(dt); } catch (e) { console.warn('[parkour] the ghosts stopped', e); ghosts.close(); ghosts = null; } }
    ui.update(dt, run, mode);
  }

  // R: back to your last checkpoint while you climb, or the one before when you stand on it; on the start pad
  // (or before the clock starts) a fresh climb with the clock at nought; at the top, a new climb.
  function backKey() {
    if (run.state === 'done' || run.state === 'ready') { if (!run.falling) restart(); return; }
    const p = me(), ev = run.back(p && p.body);
    if (ev && ev.type === 'reset') restart();
    else if (ev) onEvents([ev]);
  }
  document.addEventListener('keydown', e => {
    if (e.code !== 'KeyR' || e.repeat || game.mode !== 'play' || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    backKey();
  });

  return {
    run, course, level, board, movers, ui, fireworks, update, beforeMove, restart, finish, teleport, backKey,
    get ghosts() { return ghosts; },
    get wings() { return wings; },
  };
}
