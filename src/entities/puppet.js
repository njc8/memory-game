// Puppets: entities moved by someone else (the host's creatures on a client, every remote player). Each keeps a
// short track of timed samples and is drawn a little in the past, between the two samples around that moment,
// so 10-15 Hz snapshots move smoothly. Plus the small pure helpers that naming and player models share.
// Pure JS (node-tested); times are in seconds on any clock, as long as push and sample use the same one.

export const MAX_SAMPLES = 8;
export const TELEPORT = 6;            // blocks between two samples: jump instead of sliding across the land
export const MAX_EXTRAPOLATE = 0.12;  // seconds a late puppet keeps coasting before it holds still

const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
export function lerpAngle(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  else if (d < -Math.PI) d += TAU;
  return a + d * t;
}

export function createTrack() { return { s: [], gap: 0.1 }; }

// Record where the puppet was at time t. A sample at the same moment (or earlier) replaces the newest one.
export function pushSample(track, t, x, y, z, yaw = 0, pitch = 0) {
  const s = track.s, last = s[s.length - 1];
  if (last && t <= last.t) { last.x = x; last.y = y; last.z = z; last.yaw = yaw; last.pitch = pitch; return; }
  if (last) track.gap += (Math.min(0.5, t - last.t) - track.gap) * 0.2;
  s.push({ t, x, y, z, yaw, pitch });
  if (s.length > MAX_SAMPLES) s.shift();
}

// How far in the past to draw: about one and a half gaps between samples, so one late or lost snapshot
// rarely leaves nothing to move toward.
export const delayOf = track => Math.min(0.35, Math.max(0.06, track.gap * 1.5 + 0.02));

// Where the puppet is drawn at time `now` -> out {x, y, z, yaw, pitch}. False while the track is empty.
export function sampleTrack(track, now, out) {
  const s = track.s, n = s.length;
  if (!n) return false;
  const t = now - delayOf(track);
  while (s.length > 2 && s[1].t <= t) s.shift();       // keep one sample before t
  const a = s[0], b = s[1];
  if (!b || t <= a.t) return put(out, a);
  if (t <= b.t) {
    const jump = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > TELEPORT;
    const f = jump ? (t - a.t < (b.t - a.t) * 0.5 ? 0 : 1) : (t - a.t) / (b.t - a.t);
    out.x = lerp(a.x, b.x, f); out.y = lerp(a.y, b.y, f); out.z = lerp(a.z, b.z, f);
    out.yaw = lerpAngle(a.yaw, b.yaw, f); out.pitch = lerp(a.pitch, b.pitch, f);
    return true;
  }
  // past the newest sample: coast along the last step a little, then hold
  const dt = b.t - a.t, over = Math.min(t - b.t, MAX_EXTRAPOLATE);
  if (dt <= 1e-6 || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > TELEPORT) return put(out, b);
  const k = over / dt;
  out.x = b.x + (b.x - a.x) * k; out.y = b.y + (b.y - a.y) * k; out.z = b.z + (b.z - a.z) * k;
  out.yaw = b.yaw; out.pitch = b.pitch;
  return true;
}
function put(out, p) { out.x = p.x; out.y = p.y; out.z = p.z; out.yaw = p.yaw; out.pitch = p.pitch; return true; }

// A name someone typed: no control characters, single spaces, at most NAME_MAX characters (not UTF-16
// units, so an emoji is never cut in half). '' when nothing is left.
export const NAME_MAX = 24;
export function cleanName(raw) {
  if (raw == null) return '';
  const s = String(raw).replace(/\s+/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/g, '').trim();
  return Array.from(s).slice(0, NAME_MAX).join('').trim();
}

// A friend's scarf colour when the network sends none: stable for a key (sync.js passes the player's name).
export const SCARVES = ['#c4574a', '#5b7fc4', '#e0a73a', '#5c9e6a', '#9a6bb5', '#d97a9b', '#3f8f8f', '#c98a4b'];
export function scarfFor(id) {
  const s = String(id);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return SCARVES[(h >>> 0) % SCARVES.length];
}
