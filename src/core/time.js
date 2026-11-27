// The day/night cycle: 5 minutes of day, then 2.5 minutes of night (config.day.length = 450 s).
// t is the fraction of the current cycle in [0, 1): 0 = sunrise, 1/3 = noon, 2/3 = sunset, 2/3..1 = night.
// Pure JS. Never hard-code these fractions elsewhere: use phase(), isNight(), look(), sunDirection(), nightAmount().
//
// look() is the palette position the renderer interpolates (same keys as the memory-walk prototype):
//   0 bright afternoon, 0.4 golden hour, 0.7 dusk, 1 night.
export const PHASE = { DAY: 'day', DUSK: 'dusk', NIGHT: 'night', DAWN: 'dawn' };
export const SUNSET = 2 / 3;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createTime({ length = 450, start = 0.3 } = {}) {
  const time = {
    t: start, day: 1, length, speed: 1,

    update(dt) {
      const before = time.phase();
      time.t += (dt * time.speed) / time.length;
      if (time.t >= 1) { time.t -= 1; time.day += 1; }
      return before !== time.phase();     // true when the phase changed this frame
    },

    phase(t = time.t) {
      if (t < 0.62) return PHASE.DAY;      // includes golden hour (about 0.52..0.62)
      if (t < 0.70) return PHASE.DUSK;     // the sun goes down at 2/3
      if (t < 0.96) return PHASE.NIGHT;
      return PHASE.DAWN;
    },

    // Night monsters exist only while this is true (sunset to just before sunrise, about 2.4 minutes).
    isNight(t = time.t) { return t >= SUNSET && t < 0.99; },

    look(t = time.t) {
      if (t < 0.03) return 0.75 - 0.65 * smooth(0, 0.03, t);           // end of dawn
      if (t < 0.39) return 0.1 * smooth(0.03, 0.39, t);                 // morning to afternoon
      if (t < 0.61) return 0.1 + 0.3 * smooth(0.39, 0.61, t);          // towards golden hour
      if (t < 0.71) return 0.4 + 0.6 * smooth(0.61, 0.71, t);          // dusk into night
      if (t < 0.96) return 1;                                            // night
      return 1 - 0.25 * smooth(0.96, 1, t);                              // dawn begins
    },

    // Unit vector toward the sun by day and the moon by night. out: any {x,y,z}.
    sunDirection(out = { x: 0, y: 1, z: 0 }, t = time.t) {
      const a = t < SUNSET ? (t / SUNSET) * Math.PI : ((t - SUNSET) / (1 - SUNSET)) * Math.PI;
      const el = Math.sin(a), az = Math.cos(a);           // rises in +x, sets in -x; the moon follows the same arc
      out.x = az * 0.92; out.y = Math.max(0.08, el); out.z = -0.38;
      const l = Math.hypot(out.x, out.y, out.z); out.x /= l; out.y /= l; out.z /= l;
      return out;
    },

    // 0 by day, 1 deep at night; for music, ambience and spawning decisions.
    nightAmount(t = time.t) { return smooth(0.64, 0.72, t) * (1 - smooth(0.95, 0.995, t)); },
  };
  return time;
}
