// The day/night cycle. t is the fraction of the current day in [0, 1): 0 = sunrise, 0.3 = noon,
// 0.6 = sunset, 0.6..0.97 = night, 0.97..1 = dawn. Pure JS.
//
// look() is the palette position the renderer interpolates (same keys as the memory-walk prototype):
//   0 bright afternoon, 0.4 golden hour, 0.7 dusk, 1 night.
export const PHASE = { DAY: 'day', DUSK: 'dusk', NIGHT: 'night', DAWN: 'dawn' };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createTime({ length = 720, start = 0.3 } = {}) {
  const time = {
    t: start, day: 1, length, speed: 1,

    update(dt) {
      const before = time.phase();
      time.t += (dt * time.speed) / time.length;
      if (time.t >= 1) { time.t -= 1; time.day += 1; }
      return before !== time.phase();     // true when the phase changed this frame
    },

    phase(t = time.t) {
      if (t < 0.55) return PHASE.DAY;
      if (t < 0.64) return PHASE.DUSK;
      if (t < 0.95) return PHASE.NIGHT;
      return PHASE.DAWN;
    },

    // Hostile mobs exist only while this is true.
    isNight(t = time.t) { return t >= 0.6 && t < 0.97; },

    look(t = time.t) {
      if (t < 0.04) return 0.75 - 0.65 * smooth(0, 0.04, t);           // end of dawn
      if (t < 0.35) return 0.1 * smooth(0.04, 0.35, t);                 // morning to afternoon
      if (t < 0.55) return 0.1 + 0.3 * smooth(0.35, 0.55, t);          // towards golden hour
      if (t < 0.65) return 0.4 + 0.6 * smooth(0.55, 0.65, t);          // dusk into night
      if (t < 0.95) return 1;                                            // night
      return 1 - 0.25 * smooth(0.95, 1, t);                              // dawn begins
    },

    // Unit vector toward the sun by day and the moon by night. out: any {x,y,z}.
    sunDirection(out = { x: 0, y: 1, z: 0 }, t = time.t) {
      let a;
      if (t < 0.6) a = (t / 0.6) * Math.PI;                 // sun: rises in +x, sets in -x
      else a = ((t - 0.6) / 0.4) * Math.PI;                 // moon follows the same arc
      const el = Math.sin(a), az = Math.cos(a);
      out.x = az * 0.92; out.y = Math.max(0.08, el); out.z = -0.38;
      const l = Math.hypot(out.x, out.y, out.z); out.x /= l; out.y /= l; out.z /= l;
      return out;
    },

    // 0 by day, 1 deep at night; for music, ambience and spawning decisions.
    nightAmount(t = time.t) { return smooth(0.58, 0.66, t) * (1 - smooth(0.94, 0.99, t)); },
  };
  return time;
}
