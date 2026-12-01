// The parkour mode (docs/PHASE5.md "Lane parkour"): game.parkour, made by main.js for ?mode=parkour after the
// renderer, the HUD and the menus. The course comes from gen-parkour.js through game.places.course.
//
// What it does each frame (update(dt), every frame, cheap: a few comparisons and the clock's text):
//   - runs the climb (run.js): the clock while you play, a checkpoint note and a splash of paint on each new
//     pad, a paper wipe and back to the last pad after a fall, the trophy when you touch or click it;
//   - at the trophy: paint fireworks over the island, a few happy bars of the game's own tune, wings (flying
//     with the multiplayer numbers: config.creative becomes config.js flyRules() until the next climb) and the
//     prize card a moment later, with Climb again and Fly around.
// R restarts the climb from the start pad (while playing); the pause card has Restart the climb too (menus.js).
// The whole island is painted from the first frame (the memory map, stamped once, for good), and the time of
// day is held at config.parkour.time.
//
// Everyone else on the course at the same time shows as a see-through ghost, with "3 others climbing" under the
// clock and who else made it on the prize card (ghosts.js, over the relay's PARKOUR peer room; with no relay
// the course is climbed alone, exactly as before). Ghosts never touch the climb: no collision, no rules.
//
// API: { run, course, update(dt), restart(), finish(), teleport(n), wings, ui, fireworks, ghosts }.
import { flyRules } from '../config.js';
import { createRun, rayBox } from './run.js';
import { createParkourUi } from './ui.js';
import { createFireworks } from './fireworks.js';
import { createGhosts } from './ghosts.js';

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
  const run = createRun(course, rules, bestStore(rules.bestKey || 'memory-game-parkour-v1'));
  const ui = createParkourUi(game);
  const fireworks = createFireworks(game, ui.fireworksCanvas);
  let ghosts = null;
  try { ghosts = createGhosts(game, { ui, run }); } catch (e) { console.warn('[parkour] no ghosts this time', e); }
  const sound = (name, opts) => { try { if (game.audio && game.audio.play) game.audio.play(name, opts); } catch (e) { /* optional */ } };
  let wings = false, backIn = -1, cardIn = -1, finished = null;

  // the whole island in colour, for good, and the afternoon held where it is
  try { game.renderer.memory.stamp(game.world.sx / 2, game.world.sz / 2, Math.max(game.world.sx, game.world.sz) * 1.6, 1, true); }
  catch (e) { console.warn('[parkour] could not paint the island', e); }
  if (game.time) { game.time.t = rules.time ?? game.time.t; game.time.speed = 0; }

  const me = () => game.localPlayer;
  function setWings(on) {
    wings = on;
    game.config.creative = on ? flyRules() : null;
    ui.setWings(on);
  }

  // Stand on checkpoint n's pad (1..7), facing on along the course.
  function teleport(n) {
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
    teleport(1);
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
    ui.showPrize(finished, {
      again: () => { restart(); game.closeOverlay(); },
      fly: () => { ui.hidePrize(); game.closeOverlay(); },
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
      } else if (e.type === 'fall') {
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

  function update(dt) {
    const mode = game.mode, p = me();
    if (p && mode !== 'title' && mode !== 'boot') {
      const playing = mode === 'play';
      if (playing && run.state !== 'done' && clickedTrophy()) finish();
      onEvents(run.step(dt, p.body, { playing, flying: !!p.flying }));
    }
    if (backIn >= 0) { backIn -= dt; if (backIn < 0) { teleport(run.checkpoint); run.respawned(); } }
    if (cardIn >= 0) { cardIn -= dt; if (cardIn < 0 && !openCard()) cardIn = 0.2; }   // behind the pause card: try again
    fireworks.update(dt);
    if (ghosts) { try { ghosts.update(dt); } catch (e) { console.warn('[parkour] the ghosts stopped', e); ghosts.close(); ghosts = null; } }
    ui.update(dt, run, mode);
  }

  document.addEventListener('keydown', e => {
    if (e.code !== 'KeyR' || e.repeat || game.mode !== 'play' || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    restart();
  });

  return {
    run, course, ui, fireworks, update, restart, finish, teleport,
    get ghosts() { return ghosts; },
    get wings() { return wings; },
  };
}
