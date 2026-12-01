// The office's sound as plain state: what the room should sound like right now, given what it has heard.
// No Web Audio here (office.js turns the mix into nodes), so it runs in node and is unit-tested there.
//
// The room's rules (docs/STORY.md "The office", "How Memory Game arrives"; docs/PHASE4.md "A: sound"):
//   - The strip lights hum, and the hum follows how many rows are lit: none at none.
//     Until the lights say anything the room is as its stage rests it (lit up to stage 3), except in the
//     story's opening, which is black until the rows stutter on.
//   - A hush cuts the whole room to silence at once. It stays silent until something brings it back:
//       the lights coming on again, coming back to the desk from the game, or a stage whose room does
//       not wait for the lights (stage 4 on). Lights going out never break a hush.
//     hush({seconds}) also holds the silence for at least that long, whatever else happens.
//     Every row dying in the same instant is not a switch but the power going (arrival 4's blackout): the
//     air and the fan go with it, so that is a hush too, asked for or not.
//   - Stages 0 to 3 are the building's: air, hiss, the computer's fan, the hum.
//     From stage 4 the lights never come back: no hum, almost no air, the fireflies' shimmer.
//     From stage 5 (and as the morning comes through the blinds) birds through the glass, and warmth.
//
// Time is whatever clock the caller passes (seconds); the model only compares and subtracts it.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const NONE = Object.freeze([]);

export const PAIR = 0.3;         // s: a clack and a lights event this close together are the same row
export const DARK_STAGE = 4;     // from here the strip lights stay off for good

// The things that make a sound when used (the others get a line of text and nothing else).
export const USE_KINDS = Object.freeze(['cooler', 'door', 'printer', 'shredder', 'cabinet']);

// The hum's level for a lit fraction 0..1. One row alone is already plainly there; five are not five times it.
export function humLevel(f) {
  return f > 0 ? Math.sqrt(clamp(f, 0, 1)) : 0;
}

// Seconds from one printed page to the next, `elapsed` seconds after the printer started: faster and faster.
export function printerPeriod(elapsed) {
  return 0.32 + 0.78 * Math.exp(-Math.max(0, elapsed) / 3.2);
}

// The sourceless wind's loudness over its length (x 0..1): rising for the first two fifths, then falling away.
export function windShape(x) {
  if (!(x > 0) || !(x < 1)) return 0;
  return Math.pow(Math.sin(Math.PI * Math.pow(x, 0.8)), 1.5);
}

// The events the office's sound follows (game.bus), and the named sound each one plays. `places` gives the
// spots a sound is heard from when its event carries none: {monitor, printer} as {x, y, z}.
// The errand's events (phase 5, src/office/errand.js) play at the machine: the job light's tick, one page
// printed (the printer runs it off), the page landing in the tray and taken up, the page going into the
// shredder. A use the errand takes (it marks the event `taken`) is not also the empty shredder's grind: the
// page going in has its own. audio.js asks about office:use only once every listener has heard it.
export const EVENTS = Object.freeze(['office:lights', 'office:clack', 'office:step', 'office:use', 'office:printer', 'office:page', 'office:sheep', 'desktop:task', 'desktop:break',
  'errand:blink', 'errand:whir', 'errand:printed', 'errand:feed']);
const at = p => (p && isFinite(p.x + p.y + p.z) ? { x: p.x, y: p.y, z: p.z } : {});
export function soundForEvent(type, e, places = {}) {
  if (!e) return null;
  switch (type) {
    case 'office:lights': case 'office:clack': case 'office:step': case 'office:page': return { name: type, opts: e };
    case 'office:use': return USE_KINDS.includes(e.kind) && !(e.taken && e.kind === 'shredder') ? { name: 'office:use', opts: e } : null;
    case 'errand:blink': return { name: 'office:job', opts: at(e) };
    case 'errand:whir': return { name: 'office:whir', opts: at(e) };
    case 'errand:printed': return { name: 'office:page', opts: { ...at(e), kind: 'print' } };
    case 'errand:feed': return { name: 'office:shred', opts: at(e) };
    case 'office:printer': return { name: 'office:printer', opts: e };
    case 'office:sheep': return e.kind === 'bleat' ? { name: 'mob:sheep', opts: e } : e.kind === 'step' ? { name: 'office:hoof', opts: e } : null;
    case 'desktop:task': return e.done === true ? { name: 'office:chime', opts: at(places.monitor) } : null;
    case 'desktop:break': return e.open === true ? { name: 'office:alert', opts: at(places.monitor) } : null;
    default: return null;
  }
}

export function createRoomModel() {
  const st = {
    stage: 0, glow: 0, dawn: 0,
    lit: null,                   // fraction of rows lit, or null: not told yet (then the stage's rest state)
    assumed: false,              // lit is the opening's dark, not something the lights said
    dir: 0, lightsAt: -1e9,      // which way the last lights event went (+1 on, -1 out) and when
    hushed: false, holdUntil: 0, waking: false, hushes: 0,
    clackAt: -1e9, clackPos: null,   // a clack still waiting to learn whether its row came on
    printer: false, printerPos: null,   // running, and where its event said it stands (else the office's spot)
  };
  // one object, rewritten by mix(): office.js reads it every frame
  const M = { hushed: false, hushes: 0, hum: 0, air: 1, hiss: 1, fan: 1, shimmer: 0, warm: 0, birds: 0, printer: false };

  const rest = () => (st.stage >= DARK_STAGE ? 0 : 1);

  // Something asks for the room back. Inside a hush's hold it waits for the hold to pass.
  function wake(now) {
    if (!st.hushed) return;
    if (now >= st.holdUntil) { st.hushed = false; st.waking = false; } else st.waking = true;
  }

  function hush(seconds, now) {
    const hold = Number(seconds);
    st.hushed = true; st.waking = false; st.hushes++;
    st.holdUntil = now + (hold > 0 && isFinite(hold) ? hold : 0);
  }

  function lights(o, now) {
    const of = Number(o.of), lit = Number(o.lit);
    if (!(of > 0) || !isFinite(lit)) return NONE;
    const f = clamp(lit / of, 0, 1);
    let dir;
    if (st.lit != null) dir = f > st.lit ? 1 : f < st.lit ? -1 : 0;
    else if (rest() === 0) dir = f > 0 ? 1 : 0;
    // First news of the lights, in a room that rests lit: rows go out one at a time, so a room more than one
    // row short of full was dark already and this is a row coming on.
    else dir = f >= 1 ? 1 : f > 0 && of - lit > 1.5 ? 1 : -1;
    // more than one row out at once, and none left: the power has gone, and the room's sound with it
    const was = st.lit == null ? rest() : st.lit;
    if (f <= 0 && was * of > 1.5 && !st.hushed) hush(0, now);
    st.lit = f; st.assumed = false;
    if (dir) { st.dir = dir; st.lightsAt = now; }
    if (dir > 0) {
      wake(now);
      if (st.clackPos && now - st.clackAt <= PAIR) { const pos = st.clackPos; st.clackPos = null; return [flicker(pos)]; }
    }
    return NONE;
  }

  const flicker = o => ({ name: 'office:flicker', opts: { x: o.x, y: o.y, z: o.z, delay: 0.03 } });

  // A relay clack. When its row is coming on, the tube's flicker follows it. The event may say so itself
  // (on: true or false); otherwise the lights' own events tell, whichever of the two arrives first.
  function clack(o, now) {
    const plays = [{ name: 'office:clack', opts: o }];
    let on = typeof o.on === 'boolean' ? o.on : null;
    if (on == null) {
      if (st.dir && now - st.lightsAt <= PAIR) on = st.dir > 0;         // its lights event came first
      else if (st.lit == null) on = null;                               // not told yet: wait for the lights
      else if (st.lit <= 0) on = true;                                  // nothing left to go out
      else if (st.lit >= 1) on = false;                                 // nothing left to come on
      else on = st.dir > 0;                                             // mid-way: the way the last row went
    }
    st.clackPos = null;
    if (on) plays.push(flicker(o));
    else if (on == null) { st.clackAt = now; st.clackPos = o; }
    return plays;
  }

  return {
    state: st,

    // A named sound asked of the audio module. Returns null when it is not the room's business, else the
    // one-shots to play for it (possibly none): the room's own state changes are kept either way.
    hear(name, opts, now) {
      const o = opts || {};
      if (name === 'office:hush') { hush(o.seconds, now); return NONE; }
      if (name === 'office:lights') return lights(o, now);
      if (name === 'office:printer') {
        st.printer = !!o.on;
        if (isFinite(o.x + o.y + o.z)) st.printerPos = { x: o.x, y: o.y, z: o.z };
        return NONE;
      }
      if (name === 'office:clack') return clack(o, now);
      return null;
    },

    // What the office says about itself (office.js polls game.office.state).
    observe(o, now) {
      if (!o) return;
      const stage = Number(o.stage) || 0;
      st.glow = clamp(Number(o.glow) || 0, 0, 1);
      st.dawn = clamp(Number(o.dawn) || 0, 0, 1);
      if (stage === st.stage) return;
      st.stage = stage;
      if (stage >= DARK_STAGE) wake(now);        // this room's sound does not wait for the lights
    },

    // Back at the desk from the game: the room is as its stage left it, lights included.
    enter() {
      st.lit = null; st.assumed = false; st.dir = 0; st.clackPos = null;
      st.hushed = false; st.waking = false;
    },

    // The story's opening (its step 'opening'): black, and the strip lights have not come on yet, though
    // nothing has said so. If it ends without a word from the lights (it was skipped), the room is as its
    // stage rests it again.
    opening(on) {
      if (on) { if (st.lit == null) { st.lit = 0; st.assumed = true; } }
      else if (st.assumed) { st.lit = null; st.assumed = false; }
    },

    // The room's mix right now. Every level is 0..1 of that part's full level.
    mix(now) {
      if (st.hushed && st.waking && now >= st.holdUntil) { st.hushed = false; st.waking = false; }
      const dark = st.stage >= DARK_STAGE;
      M.hushed = st.hushed; M.hushes = st.hushes;
      M.hum = dark ? 0 : humLevel(st.lit == null ? rest() : st.lit);
      M.air = dark ? 0.3 : 1;
      M.hiss = dark ? 0 : 1;
      M.fan = dark ? 0.45 : 1;
      M.shimmer = st.stage === DARK_STAGE ? 1 - st.dawn : 0;
      M.warm = st.stage > DARK_STAGE ? 1 : st.stage === DARK_STAGE ? st.dawn : 0;
      // birds outside: 2 the morning's (many), 1 one now and then (light at the blinds, stages 2 and 3), 0 none
      M.birds = st.stage > DARK_STAGE || st.dawn > 0.5 ? 2 : !dark && st.stage >= 2 && st.glow > 0.5 ? 1 : 0;
      M.printer = st.printer;
      return M;
    },
  };
}
