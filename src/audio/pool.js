// Voice-pool policy: which voice to drop when too many are sounding. Pure JS (unit-tested in node).
//
// A voice here is any object with {start, end, peak, prio}: start/end in AudioContext seconds, peak the
// loudest gain it reaches, prio a weight (>1 protects it, e.g. a "you remember" chime).

// Estimated loudness right now. Our envelopes decay roughly exponentially, so weight the early part.
export function loudness(v, now) {
  const w = v.prio || 1;
  if (now <= v.start) return v.peak * w;
  if (now >= v.end) return 0;
  const f = 1 - (now - v.start) / Math.max(1e-3, v.end - v.start);
  return v.peak * w * f * f;
}

// live: voices currently sounding. Returns null when the candidate fits, otherwise the quietest voice
// among the live ones and the candidate (which may be the candidate itself: then do not play it).
export function chooseVictim(live, candidate, now, cap) {
  if (live.length < cap) return null;
  let victim = candidate, quiet = loudness(candidate, now);
  for (let i = 0; i < live.length; i++) {
    const l = loudness(live[i], now);
    if (l < quiet) { quiet = l; victim = live[i]; }
  }
  return victim;
}
