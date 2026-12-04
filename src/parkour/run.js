// One climb of the parkour course, as plain state (no DOM, no three.js; tests/parkour-run.test.js).
// docs/PHASE5.md "Lane parkour": the clock, the checkpoints, falls, the trophy and your best time.
//
// createRun(course, rules, store) -> run
//   course  what gen-parkour.js built (checkpoints, ground, sea, trophy)
//   rules   config.parkour (fall, touch)
//   store   { load() -> best seconds or null, save(seconds) } (localStorage under rules.bestKey in the game)
//
// run.step(dt, body, {playing, flying}) -> events, every frame. body is the player's physics body (feet pos,
// onGround, inWater, hw, h). The events, in the order they happen:
//   {type: 'start'}                    you stepped off the start pad: the clock runs
//   {type: 'checkpoint', n, of}        you stood on checkpoint n (2..7) for the first time this climb
//   {type: 'fall', n}                  well below checkpoint n, or down on the island once past section 1:
//                                      the caller wipes and calls run.respawned() with you back on the pad
// run.back(body) -> event or null: you asked to go back (R). Standing anywhere but on your checkpoint's pad:
// {type: 'back', n}, back to checkpoint n. Standing on it: back to the one before (run.checkpoint goes down by
// one, so R again goes further back). Standing on the start pad: {type: 'reset'}, the caller restarts the climb
// and the clock. 'back' is the same wipe and the same way back as a fall, the clock running on. null when there
// is nothing to go back to (not climbing yet, done, or already on the way back).
//   {type: 'finish', time, best, newBest, assisted}   you touched the trophy: the clock stops, the best is kept
// run.assisted: something other than your own feet moved you this climb (a debug teleport, parkour.js); such a
// climb still counts here, but never goes on the leaderboard. restart() clears it.
// The clock only runs while `playing` (the pause card stops it). Once finished, nothing more happens until
// restart(): no falls (you may fly off anywhere with your wings), no second finish.
export const STATES = ['ready', 'running', 'done'];

// 1:42.3 (minutes, seconds, tenths), from seconds. Never rounds up past what the clock has shown.
export function formatTime(s) {
  const t = Math.max(0, Math.floor((Number(s) || 0) * 10 + 1e-6));
  const m = Math.floor(t / 600), sec = Math.floor((t % 600) / 10), tenth = t % 10;
  return m + ':' + String(sec).padStart(2, '0') + '.' + tenth;
}

export const on = (pad, pos, hw = 0.3) =>
  Math.abs(pos.y - pad.top) < 0.05 && pos.x + hw > pad.x0 && pos.x - hw < pad.x1 + 1 && pos.z + hw > pad.z0 && pos.z - hw < pad.z1 + 1;

// Does a body with feet at pos touch the box t ({x0, y0, z0, x1, y1, z1}), within `slack` metres?
export function touches(t, pos, hw = 0.3, h = 1.8, slack = 0.15) {
  return pos.x + hw + slack > t.x0 && pos.x - hw - slack < t.x1 && pos.z + hw + slack > t.z0 && pos.z - hw - slack < t.z1
    && pos.y + h + slack > t.y0 && pos.y - slack < t.y1;
}

// Where a ray from `o` along unit `d` first enters box t, or -1 (slab method).
export function rayBox(t, o, d) {
  let near = -Infinity, far = Infinity;
  for (const [a, lo, hi] of [['x', t.x0, t.x1], ['y', t.y0, t.y1], ['z', t.z0, t.z1]]) {
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return -1; continue; }
    let t0 = (lo - o[a]) / d[a], t1 = (hi - o[a]) / d[a];
    if (t0 > t1) [t0, t1] = [t1, t0];
    near = Math.max(near, t0); far = Math.min(far, t1);
    if (near > far) return -1;
  }
  return far < 0 ? -1 : Math.max(0, near);
}

export function createRun(course, rules = {}, store = { load: () => null, save() {} }) {
  const cps = course.checkpoints, fall = rules.fall ?? 4, slack = rules.touch ?? 0.15;
  const start = cps[0].pad;
  let best = null;
  try { const b = store.load(); best = Number.isFinite(b) && b > 0 ? b : null; } catch (e) { best = null; }

  const run = {
    state: 'ready', time: 0, checkpoint: 1, best, newBest: false, falling: false, assisted: false,
    finishes: 0,
    get of() { return cps.length; },
    get current() { return cps[run.checkpoint - 1]; },

    restart() {
      run.state = 'ready'; run.time = 0; run.checkpoint = 1; run.newBest = false; run.falling = false; run.assisted = false;
    },

    // The wipe has put the body back on the current checkpoint's pad.
    respawned() { run.falling = false; },

    back(body = null) {
      if (run.state !== 'running' || run.falling) return null;
      const here = !!body && body.onGround && on(cps[run.checkpoint - 1].pad, body.pos, body.hw);
      if (here && run.checkpoint === 1) return { type: 'reset' };
      if (here) run.checkpoint--;
      run.falling = true;
      return { type: 'back', n: run.checkpoint };
    },

    finish() {
      if (run.state === 'done') return null;
      run.state = 'done';
      run.finishes++;
      run.newBest = run.best == null || run.time < run.best;
      if (run.newBest) {
        run.best = run.time;
        try { store.save(run.time); } catch (e) { /* the best is kept for this page at least */ }
      }
      return { type: 'finish', time: run.time, best: run.best, newBest: run.newBest, assisted: run.assisted };
    },

    step(dt, body, { playing = true, flying = false } = {}) {
      const ev = [];
      if (run.state === 'done') return ev;
      const p = body.pos;
      if (run.state === 'ready') {
        if (on(start, p, body.hw) || run.falling) return ev;
        run.state = 'running';
        ev.push({ type: 'start' });
      }
      if (playing) run.time += dt;
      if (run.falling) return ev;
      // a new checkpoint: stood on, further along than the one you have
      if (body.onGround) {
        for (let n = cps.length; n > run.checkpoint; n--) {
          if (on(cps[n - 1].pad, p, body.hw)) { run.checkpoint = n; ev.push({ type: 'checkpoint', n, of: cps.length }); break; }
        }
      }
      if (touches(course.trophy, p, body.hw, body.h, slack)) { ev.push(run.finish()); return ev; }
      if (flying) return ev;
      const cp = run.current;
      const low = p.y < cp.y - fall;
      const bottom = run.checkpoint >= 2 && ((body.onGround && p.y <= course.ground + 0.01) || (body.inWater && p.y < course.sea + 1));
      if (low || bottom) { run.falling = true; ev.push({ type: 'fall', n: run.checkpoint }); }
      return ev;
    },
  };
  return run;
}
