// The colour level (story mode): how much of the world you see in colour.
//   0  even your surroundings are a pencil sketch; only memory-map stamps (the flower by the door, blocks you
//      placed, notes) are painted
//   1  the normal look: watercolour around you and wherever you have been
// Changes ease over EASE_SECONDS with a smoothstep, so a tick on the play list washes colour back in gently.
// Pure JS (node-tested); the renderer turns the level into shader uniforms and the memory-map trail.

export const EASE_SECONDS = 2;
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth01 = t => t * t * (3 - 2 * t);

export function createColourLevel(initial = 1) {
  const v0 = clamp01(Number.isFinite(initial) ? initial : 1);
  const s = { value: v0, target: v0, from: v0, t: EASE_SECONDS };
  return {
    get value() { return s.value; },
    get target() { return s.target; },
    // instant: jump there (boot, loading a save) instead of easing
    set(v, instant = false) {
      v = Number(v);
      if (!Number.isFinite(v)) return false;
      v = clamp01(v);
      if (instant) { s.value = s.from = s.target = v; s.t = EASE_SECONDS; return true; }
      if (v === s.target) return true;
      s.from = s.value; s.target = v; s.t = 0;     // a new target mid-ease starts from where the eye is now
      return true;
    },
    update(dt) {
      if (s.t < EASE_SECONDS) {
        s.t = Math.min(EASE_SECONDS, s.t + Math.max(0, dt));
        s.value = s.from + (s.target - s.from) * smooth01(s.t / EASE_SECONDS);
      }
      return s.value;
    },
  };
}

// What a level does to the paint around you (and to the trail you leave on the memory map):
//   strength  how much of the watercolour shows through the sketch (0..1), i.e. its saturation
//   radius    a multiple of the normal paint radius (config.render.paint, the memory map's 7 blocks)
// Early ticks matter most, so strength rises faster than the level.
export function paintAround(level, out = {}) {
  const c = clamp01(Number.isFinite(level) ? level : 1);
  out.strength = Math.pow(c, 0.75);
  out.radius = 0.3 + 0.7 * c;
  return out;
}
