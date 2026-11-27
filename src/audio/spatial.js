// Positional sound: where a world point sits relative to the listener (the camera). Pure JS, no Web Audio,
// so it can be unit-tested in node.
//
// The camera looks along (-sin yaw, 0, -cos yaw) (rotation order 'YXZ'), so its right hand points along
// (cos yaw, 0, -sin yaw). A sound is heard up to HEAR_RANGE blocks away, falls off smoothly, and is
// muffled with a lowpass beyond MUFFLE_FROM blocks (and a little more when it is behind you).

export const HEAR_RANGE = 24;
export const MUFFLE_FROM = 12;
const NEAR = 1.5;            // closer than this a sound plays at full level
const FAR_CUTOFF = 700;      // lowpass cutoff (Hz) at the edge of hearing
const OPEN = 20000;          // "no filter"

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// listener: {x, y, z, yaw}. Returns null when the point is out of earshot, else
// {dist, pan -0.8..0.8, gain 0..1, cutoff Hz (OPEN when unfiltered), front -1..1}.
export function spatialize(listener, x, y, z) {
  const dx = x - listener.x, dy = y - listener.y, dz = z - listener.z;
  const dist = Math.hypot(dx, dy, dz);
  if (!(dist < HEAR_RANGE)) return null;
  const h = Math.hypot(dx, dz);
  let side = 0, front = 1;
  if (h > 1e-4) {
    const s = Math.sin(listener.yaw), c = Math.cos(listener.yaw);
    side = (dx * c - dz * s) / h;
    front = (-dx * s - dz * c) / h;
  }
  // Very close sounds are "around" you, so they pan less.
  const pan = clamp(side * 0.8 * Math.min(1, h / 3), -0.8, 0.8);
  const gain = dist <= NEAR ? 1 : Math.pow(1 - (dist - NEAR) / (HEAR_RANGE - NEAR), 1.7);
  let cutoff = OPEN;
  if (dist > MUFFLE_FROM) cutoff = OPEN * Math.pow(FAR_CUTOFF / OPEN, (dist - MUFFLE_FROM) / (HEAR_RANGE - MUFFLE_FROM));
  if (front < 0) cutoff = Math.min(cutoff, OPEN * 0.6) * (1 + 0.35 * front);   // a touch duller behind you
  return { dist, pan, gain, cutoff, front };
}

// Pan and a proximity weight for a direction vector (used for spread sources like water).
export function bearingPan(listener, dx, dz) {
  const h = Math.hypot(dx, dz);
  if (h < 1e-4) return 0;
  const s = Math.sin(listener.yaw), c = Math.cos(listener.yaw);
  return clamp(((dx * c - dz * s) / h) * 0.7, -0.7, 0.7);
}
