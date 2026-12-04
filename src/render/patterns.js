// The hand-drawn surface patterns, one per PATTERN id in src/world/blocks.js (GLSL source).
//
// vec3 memPattern(int k, vec2 uv, vec3 wp, vec2 fw, vec3 cell, vec3 nrm, inout vec3 accCol) returns
//   x  ink:    lines and marks drawn in ink, in paint and in sketch
//   y  accent: coverage of the accent colour (accCol, linear albedo; a pattern may tint it per mark)
//   z  pencil: extra marks that only the sketch draws, so accent-coloured details stay readable in pencil
// uv is the 0..1 position on the face (u along the face, v up on side faces), fw = fwidth(uv),
// cell = the block's integer coordinates (per-block randomness), nrm = the face normal.
// Every mark is anti-aliased with fw like the prototype. Needs GLSL_NOISE (mHash, mNoise) before it.
// Ids 1..13 are the prototype's patterns unchanged (memory-walk.html kinds 1..13 map one to one).
export const GLSL_PATTERNS = /* glsl */`
float lineAt(float x, float c, float w, float f){ return 1.0 - smoothstep(w, w + f * 1.5 + 0.004, abs(x - c)); }
float stroke(float d, float w, float f){ return 1.0 - smoothstep(w, w + f * 1.5 + 0.004, d); }
float stipple(vec2 uv, float k, float thr, vec3 cell, float fwm){ vec2 g = uv * k; vec2 id = floor(g); vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 1.0)), mHash(cell + vec3(id, 2.0))) - 0.5) * 0.5; return (1.0 - smoothstep(0.07, 0.09 + fwm * k, length(c))) * step(thr, mHash(cell + vec3(id, 3.0))); }
float segDist(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// A stroke along a - b of half width w in the middle, tapering to a point at both ends (a brush lifted).
float memTaper(vec2 p, vec2 a, vec2 b, float w, float f){ vec2 pa = p - a; vec2 ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); float t = 2.0 * h - 1.0; return stroke(length(pa - ba * h), w * sqrt(1.0 - t * t), f); }
float boxSdf(vec2 p, vec2 lo, vec2 hi){ vec2 q = abs(p - (lo + hi) * 0.5) - (hi - lo) * 0.5; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float fillBox(vec2 p, vec2 lo, vec2 hi, float f){ return 1.0 - smoothstep(-f, f + 0.002, boxSdf(p, lo, hi)); }
float sat3(vec3 c){ return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)); }
// Cells of a jittered grid: x = distance to the nearest cell border (F2 - F1), yz = id of the nearest cell.
vec3 memVoronoi(vec2 g, vec3 cell){
  vec2 ip = floor(g); vec2 fp = fract(g); float d1 = 8.0; float d2 = 8.0; vec2 id1 = ip;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 h = vec2(mHash(cell + vec3(ip + o, 11.0)), mHash(cell + vec3(ip + o, 12.0)));
    vec2 r = o + 0.15 + h * 0.7 - fp; float dd = dot(r, r);
    if (dd < d1) { d2 = d1; d1 = dd; id1 = ip + o; } else if (dd < d2) { d2 = dd; }
  }
  return vec3(sqrt(d2) - sqrt(d1), id1);
}
// Rounded stones outlined in ink; some stones a shade darker. x = outline, y = darker stones.
vec2 memCobble(vec2 uv, vec3 cell, float fwm){
  vec3 vo = memVoronoi(uv * 2.6, cell);
  float line = 1.0 - smoothstep(0.08, 0.11 + fwm * 2.6 * 2.0, vo.x);
  return vec2(line, step(0.62, mHash(cell + vec3(vo.yz, 13.0))) * (1.0 - line));
}
float memStone(vec2 uv, vec3 wp, vec3 cell, float fwm){
  // Fine, broken hairlines: a noise contour at block scale, cut into short segments by a second noise,
  // with an anti-aliased width so cracks stay hairline-thin even with your face against the wall.
  float n = mNoise(wp * 3.1 + 11.0);
  float c = abs(n - 0.5), w = fwidth(n);
  float crack = 1.0 - smoothstep(0.004, 0.004 + w * 1.4 + 0.003, c);
  crack *= smoothstep(0.54, 0.64, mNoise(wp * 0.85 + 3.7));
  return crack * 0.6 + stipple(uv, 5.0, 0.8, cell, fwm) * 0.4;
}

vec3 memPattern(int k, vec2 uv, vec3 wp, vec2 fw, vec3 cell, vec3 nrm, inout vec3 accCol){
  float fwm = max(fw.x, fw.y);
  bool top = abs(nrm.y) > 0.5;
  if (k <= 0) return vec3(0.0);
  if (k == 1) {   // PLANKS: three boards, random end joints
    float row = floor(uv.y * 3.0); float P = max(lineAt(uv.y, 0.333, 0.012, fw.y), lineAt(uv.y, 0.667, 0.012, fw.y));
    P = max(P, lineAt(uv.x, 0.2 + 0.6 * mHash(cell + vec3(row, 7.0, 3.0)), 0.012, fw.x) * step(0.45, mHash(cell + vec3(row, 1.0, 9.0))));
    return vec3(P * 0.85, 0.0, 0.0);
  }
  if (k == 2) {   // BARK: vertical wavy strokes
    float x = uv.x * 4.0 + (mNoise(vec3(cell.x + cell.z, wp.y * 3.0, 1.0)) - 0.5) * 0.8;
    return vec3((1.0 - smoothstep(0.05, 0.07 + fw.x * 6.0, abs(fract(x) - 0.5))) * step(0.35, mNoise(vec3(floor(x) + cell.x, wp.y * 2.5, cell.z))) * 0.75, 0.0, 0.0);
  }
  if (k == 3) {   // BIRCH: short dark dashes
    float row = floor(uv.y * 5.0); float a = mHash(cell + vec3(row, 4.0, 1.0)) * 0.6;
    return vec3(step(0.55, mHash(cell + vec3(row, 2.0, 5.0))) * step(a, uv.x) * step(uv.x, a + 0.32) * (1.0 - smoothstep(0.1, 0.18 + fw.y * 7.0, abs(fract(uv.y * 5.0) - 0.5))) * 0.95, 0.0, 0.0);
  }
  if (k == 4) return vec3(memStone(uv, wp, cell, fwm), 0.0, 0.0);   // STONE: hairline cracks, speckles
  if (k == 5) {   // LEAVES: scalloped u marks
    vec2 g = uv * 3.0; vec2 c = fract(g); vec2 id = floor(g); float r = abs(length(c - vec2(0.5, 0.82)) - 0.34);
    return vec3((1.0 - smoothstep(0.025, 0.04 + fwm * 3.0, r)) * step(c.y, 0.8) * step(0.4, mHash(cell + vec3(id, 3.0))) * 0.6, 0.0, 0.0);
  }
  if (k == 6) {   // GRASS_TOP: short ticks
    vec2 g = uv * 4.0; vec2 id = floor(g); vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 1.0)), mHash(cell + vec3(id, 2.0))) - 0.5) * 0.5;
    float t = (1.0 - smoothstep(0.02, 0.035 + fwm * 4.0, abs(c.x + c.y * 0.35))) * step(-0.17, c.y) * step(c.y, 0.17);
    return vec3(t * step(0.4, mHash(cell + vec3(id, 5.0))) * 0.75, 0.0, 0.0);
  }
  if (k == 7) return vec3(lineAt(uv.y, 0.7 + sin(uv.x * 9.0 + cell.x * 1.7 + cell.z) * 0.05, 0.016, fw.y) * 0.8, 0.0, 0.0);   // GRASS_SIDE: turf line
  if (k == 8) {   // TILES: offset roof-tile rows
    float row = floor(uv.y * 3.0); float P = max(lineAt(uv.y, 0.333, 0.014, fw.y), lineAt(uv.y, 0.667, 0.014, fw.y));
    P = max(P, lineAt(fract(uv.x * 2.0 + row * 0.5), 0.5, 0.014, fw.x * 2.0)); return vec3(P * 0.7, 0.0, 0.0);
  }
  if (k == 9) return vec3(stipple(uv, 7.0, 0.62, cell, fwm) * 0.55, 0.0, 0.0);   // SAND: fine stipple
  if (k == 10) { float r = length(uv - 0.5) * 5.0; return vec3(lineAt(fract(r), 0.5, 0.06, fwm * 5.0) * step(r, 2.6) * 0.55, 0.0, 0.0); }   // RINGS
  if (k == 11) return vec3(stipple(uv, 5.0, 0.9, cell, fwm) * 0.28, 0.0, 0.0);   // SNOW: a few soft dots
  if (k == 12) return vec3(stipple(uv, 6.0, 0.78, cell, fwm) * 0.5, 0.0, 0.0);   // DIRT: sparse stipple
  if (k == 13) {   // PATH: denser stipple and a few pebbles
    vec2 g = uv * 2.0; vec2 id = floor(g); vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 21.0)), mHash(cell + vec3(id, 22.0))) - 0.5) * 0.5;
    float r = 0.08 + 0.06 * mHash(cell + vec3(id, 23.0));
    float peb = stroke(abs(length(c * vec2(1.0, 1.25)) - r), 0.016, fwm * 2.0) * step(0.55, mHash(cell + vec3(id, 24.0)));
    return vec3(max(stipple(uv, 6.0, 0.55, cell, fwm) * 0.55, peb * 0.6), 0.0, 0.0);
  }
  if (k == 14) {  // COBBLE: rounded stones in ink, some darker (accent)
    vec2 cb = memCobble(uv, cell, fwm);
    if (sat3(accCol) > sat3(vCol) + 0.2) accCol = vCol * 0.72;    // a bright accent (furnace glow) is not for stones
    return vec3(cb.x * 0.75, cb.y * 0.8, 0.0);
  }
  if (k == 15) {  // ORE: stone plus clustered flecks in the accent colour
    vec2 g = uv * 4.0; vec2 id = floor(g);
    vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 31.0)), mHash(cell + vec3(id, 32.0))) - 0.5) * 0.4;
    float cl = mNoise(vec3(uv * 1.7, cell.x * 1.3 + cell.y * 2.1 + cell.z * 0.7));
    float on = step(1.0 - cl * 0.85, mHash(cell + vec3(id, 33.0)));
    float a = mHash(cell + vec3(id, 34.0)) * 3.14159;
    vec2 rc = mat2(cos(a), -sin(a), sin(a), cos(a)) * c;
    float d = abs(rc.x) + abs(rc.y) * 1.45;
    float rad = 0.16 + 0.08 * mHash(cell + vec3(id, 35.0));
    float f4 = fwm * 4.0;
    float fleck = (1.0 - smoothstep(rad - f4, rad + f4 + 0.01, d)) * on;
    float rim = stroke(abs(d - rad), 0.018, f4) * on;
    return vec3(max(memStone(uv, wp, cell, fwm) * 0.55, rim * 0.5), fleck, fleck * 0.55);
  }
  if (k == 16) {  // BRICKS: small offset bricks, mortar in the accent colour
    float t = uv.y * 4.0; float row = floor(t);
    float bx = uv.x * 2.0 + mod(row, 2.0) * 0.5;
    float my = min(fract(t), 1.0 - fract(t)); float mx = min(fract(bx), 1.0 - fract(bx));
    float mortar = max(1.0 - smoothstep(0.05, 0.05 + fw.y * 6.0 + 0.01, my), 1.0 - smoothstep(0.03, 0.03 + fw.x * 3.0 + 0.01, mx));
    return vec3(stipple(uv, 8.0, 0.86, cell, fwm) * 0.25 * (1.0 - mortar), mortar * 0.8, mortar * 0.55);
  }
  if (k == 17) {  // STONE_BRICKS: two rows of large offset blocks
    float t = uv.y * 2.0; float row = floor(t);
    float jy = min(fract(t), 1.0 - fract(t)) * 0.5;
    float bx = uv.x + mod(row, 2.0) * 0.5; float jx = min(fract(bx), 1.0 - fract(bx));
    float J = max(1.0 - smoothstep(0.012, 0.012 + fw.y * 1.5 + 0.004, jy), 1.0 - smoothstep(0.012, 0.012 + fw.x * 1.5 + 0.004, jx));
    return vec3(max(J * 0.8, stipple(uv, 6.0, 0.86, cell, fwm) * 0.3), J * 0.35, 0.0);
  }
  if (k == 18) {  // GLASS: inset frame and two diagonal glints (glints come back as accent, tinted white)
    float d = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
    float frame = stroke(abs(d - 0.41), 0.013, fwm);
    float g = max(stroke(segDist(uv, vec2(0.2, 0.6), vec2(0.36, 0.78)), 0.016, fwm), stroke(segDist(uv, vec2(0.2, 0.44), vec2(0.5, 0.78)), 0.013, fwm) * 0.8);
    accCol = vec3(1.0);
    return vec3(frame * 0.8, g, 0.0);
  }
  if (k == 19) {  // WOOL: rows of knit v stitches in the accent colour
    vec2 g = vec2(uv.x * 6.0, uv.y * 7.0); vec2 c = fract(g);
    float d = abs(abs(c.x - 0.5) - (c.y - 0.16) * 0.5);
    float v = stroke(d, 0.055, max(fw.x * 6.0, fw.y * 7.0)) * step(0.1, c.y) * step(c.y, 0.94);
    return vec3(v * 0.08, v * 0.6, v * 0.4);
  }
  if (k == 20) {  // GRAVEL: pebble circles of varying size
    vec2 g = uv * 3.0; vec2 id = floor(g);
    vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 41.0)), mHash(cell + vec3(id, 42.0))) - 0.5) * 0.3;
    float r = 0.14 + 0.16 * mHash(cell + vec3(id, 43.0));
    float dd = length(c * vec2(1.0, 1.2));
    float ring = stroke(abs(dd - r), 0.028, fwm * 3.0);
    float fill = (1.0 - smoothstep(r - 0.04, r, dd)) * step(0.5, mHash(cell + vec3(id, 44.0)));
    return vec3(ring * 0.6, fill * 0.6, 0.0);
  }
  if (k == 21) {  // METAL: bevelled inset square, four rivets, an accent sheen stroke
    vec2 p = uv - 0.5; float d = max(abs(p.x), abs(p.y));
    float inset = stroke(abs(d - 0.34), 0.012, fwm);
    float bevel = smoothstep(0.34, 0.35 + fwm, d);
    float lowRight = smoothstep(-0.05, 0.05, p.x - p.y);
    float rivet = 1.0 - smoothstep(0.026, 0.026 + fwm * 1.5 + 0.004, length(abs(p) - vec2(0.42)));
    float sheen = stroke(segDist(uv, vec2(0.3, 0.62), vec2(0.6, 0.32)), 0.028, fwm) + stroke(segDist(uv, vec2(0.42, 0.66), vec2(0.64, 0.44)), 0.014, fwm) * 0.7;
    return vec3(max(inset * 0.7, rivet * 0.8), max(bevel * (0.3 + 0.6 * lowRight), min(sheen, 1.0) * 0.75), rivet * 0.3);
  }
  if (k == 22) {  // TABLE_TOP: 2 x 2 grid and a few tool marks
    float grid = max(lineAt(uv.x, 0.5, 0.012, fw.x), lineAt(uv.y, 0.5, 0.012, fw.y));
    float border = stroke(abs(max(abs(uv.x - 0.5), abs(uv.y - 0.5)) - 0.45), 0.012, fwm);
    vec2 qid = floor(uv * 2.0); vec2 qc = fract(uv * 2.0);
    vec2 a = vec2(0.3, 0.3) + 0.4 * vec2(mHash(cell + vec3(qid, 81.0)), mHash(cell + vec3(qid, 82.0)));
    float ang = mHash(cell + vec3(qid, 83.0)) * 3.14159; vec2 dir = vec2(cos(ang), sin(ang)) * 0.14;
    float mark = stroke(segDist(qc, a - dir, a + dir), 0.022, fwm * 2.0) * step(0.35, mHash(cell + vec3(qid, 84.0)));
    return vec3(max(max(grid, border) * 0.8, mark * 0.55), mark * 0.6, 0.0);
  }
  if (k == 23) {  // BOOKS: shelf lines and book spines in the accent colour and hashed hues
    float shelf = max(lineAt(uv.y, 0.5, 0.028, fw.y), max(lineAt(uv.y, 0.03, 0.03, fw.y), lineAt(uv.y, 0.97, 0.03, fw.y)));
    float band = step(0.5, uv.y); float by = fract(uv.y * 2.0);
    float sx = uv.x * 7.0; float sid = floor(sx); float lx = fract(sx);
    float h1 = mHash(cell + vec3(sid, band, 51.0)); float h2 = mHash(cell + vec3(sid, band, 52.0)); float h3 = mHash(cell + vec3(sid, band, 53.0));
    float present = step(0.12, h1);
    float topY = 0.88 - h2 * 0.24;
    float fy = fw.y * 2.0, fx = fw.x * 7.0;
    float inY = smoothstep(0.1 - fy, 0.1 + fy, by) * (1.0 - smoothstep(topY - fy, topY + fy, by));
    float book = present * inY * smoothstep(0.05, 0.08 + fx, lx) * (1.0 - smoothstep(0.92 - fx, 0.95, lx));
    float spine = present * inY * max(lineAt(lx, 0.06, 0.02, fx), lineAt(lx, 0.94, 0.02, fx));
    float title = present * lineAt(by, topY - 0.16, 0.025, fy) * step(0.2, lx) * step(lx, 0.8);
    vec3 hue = h3 < 0.3 ? vec3(1.0) : h3 < 0.5 ? vec3(0.45, 0.8, 0.55) : h3 < 0.72 ? vec3(0.5, 0.55, 1.1) : vec3(1.5, 1.15, 0.35);
    accCol = clamp(accCol * hue, 0.0, 1.0);
    return vec3(max(shelf * 0.7, max(spine * 0.55, title * 0.4)), book, book * 0.15);
  }
  if (k == 24) {  // HAY: straw strokes and a binding band in the accent colour
    float t = uv.y * 9.0; float row = floor(t);
    float seg = step(0.35, mNoise(vec3(uv.x * 7.0 + mHash(cell + vec3(row, 61.0, 0.0)) * 10.0, row, cell.x + cell.z)));
    float straw = (1.0 - smoothstep(0.08, 0.1 + fw.y * 13.5, abs(fract(t) - 0.5))) * seg;
    float bind = 1.0 - smoothstep(0.035, 0.035 + fw.y * 1.5 + 0.006, min(abs(uv.y - 0.3), abs(uv.y - 0.7)));
    return vec3(straw * 0.4 * (1.0 - bind), bind, bind * 0.5);
  }
  if (k == 25) {  // PUMPKIN: ribs in the accent colour (radial on top, around a stem)
    if (top) {
      vec2 p = uv - 0.5; float r = length(p); float a = atan(p.y, p.x) / 6.28318 * 8.0;
      float rib = stroke(abs(fract(a + 0.5) - 0.5) * 0.785 * r, 0.012, fwm) * step(0.09, r);
      float stem = 1.0 - smoothstep(0.065, 0.065 + fwm * 1.5 + 0.004, r);
      return vec3(max(rib * 0.35, stem * 0.85), rib, stem * 0.3);
    }
    float xr = uv.x + (uv.x - 0.5) * 0.12 * (1.0 - pow(uv.y * 2.0 - 1.0, 2.0));
    float d = min(fract(xr * 5.0), 1.0 - fract(xr * 5.0)) / 5.0;
    float rib = 1.0 - smoothstep(0.016, 0.016 + fw.x * 1.5 + 0.006, d);
    return vec3(rib * 0.3, rib, rib * 0.4);
  }
  if (k == 26) {  // FURNACE: cobble with a dark opening and an accent glow line
    vec2 cb = memCobble(uv, cell, fwm);
    vec2 lo = vec2(0.24, 0.14); vec2 hi = vec2(0.76, 0.52);
    float sd = boxSdf(uv, lo, hi);
    float open = 1.0 - smoothstep(-fwm, fwm + 0.002, sd);
    float rim = stroke(abs(sd), 0.016, fwm);
    float glow = fillBox(uv, vec2(0.29, 0.17), vec2(0.71, 0.24), fwm);
    return vec3(max(cb.x * 0.75 * (1.0 - open), max(rim * 0.9, open * 0.85 * (1.0 - glow))), glow, 0.0);
  }
  if (k == 27) {  // CHEST: lid seam and a latch in the accent colour
    float border = stroke(abs(max(abs(uv.x - 0.5), abs(uv.y - 0.5)) - 0.45), 0.013, fwm);
    float seam = lineAt(uv.y, 0.64, 0.014, fw.y) * step(0.05, uv.x) * step(uv.x, 0.95);
    vec2 lo = vec2(0.43, 0.48); vec2 hi = vec2(0.57, 0.72);
    float sd = boxSdf(uv, lo, hi);
    float latch = 1.0 - smoothstep(-fwm, fwm + 0.002, sd);
    float latchLine = stroke(abs(sd), 0.012, fwm);
    return vec3(max(max(border, seam * (1.0 - latch)) * 0.8, latchLine * 0.9), latch, 0.0);
  }
  if (k == 28) {  // SANDSTONE: horizontal strata (a soft stipple on top)
    if (top) return vec3(stipple(uv, 6.0, 0.72, cell, fwm) * 0.35, 0.0, 0.0);
    float w1 = sin(uv.x * 6.0 + cell.x + cell.z * 1.3) * 0.015;
    float L = max(lineAt(uv.y + w1, 0.24, 0.01, fw.y), max(lineAt(uv.y - w1, 0.52, 0.014, fw.y), lineAt(uv.y + w1 * 0.7, 0.8, 0.01, fw.y)));
    float band = smoothstep(0.24 - fw.y, 0.24 + fw.y, uv.y + w1) * (1.0 - smoothstep(0.33, 0.33 + fw.y * 2.0, uv.y + w1));
    return vec3(max(L * 0.6, stipple(uv, 7.0, 0.82, cell, fwm) * 0.22), band * 0.6, 0.0);
  }
  if (k == 29) return vec3(stipple(uv, 4.0, 0.8, cell, fwm) * 0.3, 0.0, 0.0);   // CLAY: smooth, a few soft dots
  if (k == 30) {  // NEEDLES: short diagonal strokes
    vec2 g = uv * 5.0; vec2 id = floor(g);
    vec2 c = fract(g) - 0.5 - (vec2(mHash(cell + vec3(id, 71.0)), mHash(cell + vec3(id, 73.0))) - 0.5) * 0.35;
    float s = mHash(cell + vec3(id, 74.0)) > 0.5 ? 1.0 : -1.0;
    float d = abs(c.x * s - c.y) * 0.7071; float len = abs(c.x + c.y * s) * 0.7071;
    return vec3(stroke(d, 0.022, fwm * 5.0) * step(len, 0.27) * step(0.22, mHash(cell + vec3(id, 72.0))) * 0.75, 0.0, 0.0);
  }
  if (k == 31) {  // COAL_BLOCK: dense charcoal scribble
    float l1 = lineAt(fract(uv.y * 7.0 + sin(uv.x * 11.0 + cell.x * 1.3) * 0.22), 0.5, 0.07, fw.y * 7.0);
    float l2 = lineAt(fract((uv.x + uv.y) * 5.0 + sin(uv.y * 9.0 + cell.z) * 0.3), 0.5, 0.06, (fw.x + fw.y) * 5.0);
    float sc = max(l1, l2 * 0.8) * step(0.3, mNoise(vec3(uv * 3.0, cell.x + cell.y)));
    return vec3(sc * 0.5, sc * 0.9, 0.0);
  }
  if (k == 32) {  // ICE: a soft sheen, tapered diagonal glints (accent, near white), milky deeper blue, a hairline crack
    vec3 fc = cell + nrm * 0.31;                                        // per face
    float h1 = mHash(fc + vec3(91.0)); float h2 = mHash(fc + vec3(92.0));
    vec2 dir = vec2(0.7071, 0.7071); vec2 perp = vec2(-0.7071, 0.7071);
    float c = (h1 - 0.5) * 0.5;                                         // across the face: where the glints run
    vec2 m1 = vec2(0.5) + perp * c + dir * (h2 - 0.5) * 0.25; float l1 = 0.26 + 0.12 * h2;
    vec2 m2 = m1 + perp * 0.09 + dir * 0.1; float l2 = l1 * 0.45;
    float on = step(0.3, mHash(fc + vec3(99.0)));                       // most faces catch the light
    float glint = max(memTaper(uv, m1 - dir * l1, m1 + dir * l1, 0.026, fwm), memTaper(uv, m2 - dir * l2, m2 + dir * l2, 0.014, fwm) * 0.85) * on;
    float halo = (1.0 - smoothstep(0.0, 0.12, segDist(uv, m1 - dir * l1, m1 + dir * l1))) * 0.25 * on;
    float sheen = (1.0 - smoothstep(0.05, 0.32, abs(dot(uv - 0.5, perp) - c))) * 0.16;
    float gl = max(glint, max(halo, sheen));
    float cloud = smoothstep(0.48, 0.78, mNoise(wp * 1.4 + 7.0)) * 0.4;  // milky depths, a deeper blue
    // on some faces one long hairline crack: a few straight pieces, each turning a little, and a short branch
    vec2 cp = vec2(0.08 + 0.3 * mHash(fc + vec3(93.0)), 0.15 + 0.7 * mHash(fc + vec3(94.0)));
    float ca = (mHash(fc + vec3(95.0)) - 0.5) * 1.4; float crack = 0.0; vec2 fork = cp;
    for (int i = 0; i < 4; i++) {
      float hi = mHash(fc + vec3(float(i), 96.0, 0.0));
      ca += (hi - 0.5) * 1.2;
      vec2 nx = cp + vec2(cos(ca), sin(ca)) * (0.14 + 0.12 * hi);
      crack = max(crack, stroke(segDist(uv, cp, nx), 0.003, fwm));
      if (i == 1) fork = nx;
      cp = nx;
    }
    float fa = ca + (mHash(fc + vec3(97.0)) > 0.5 ? 1.0 : -1.0);
    crack = max(crack, stroke(segDist(uv, fork, fork + vec2(cos(fa), sin(fa)) * 0.11), 0.0025, fwm) * 0.8);
    crack *= step(0.6, mHash(fc + vec3(98.0))) * (1.0 - glint);
    accCol = mix(vCol * vec3(0.74, 0.87, 1.0), accCol, gl / max(gl + cloud, 0.001));
    float pencil = max(stroke(segDist(uv, m1 - dir * l1 * 0.8, m1 + dir * l1 * 0.8), 0.005, fwm), stroke(segDist(uv, m2 - dir * l2 * 0.8, m2 + dir * l2 * 0.8), 0.004, fwm)) * 0.55 * on;
    return vec3(crack * 0.35, max(gl, cloud), pencil);   // the shine drawn as two thin strokes in pencil
  }
  if (k == 33) {  // BOUNCE: 2 x 2 puffy quilted cushions lit from the upper left, stitched, buttoned where they meet
    vec2 q = fract(uv * 2.0) - 0.5;                           // -0.5..0.5 across one cushion
    float sd = boxSdf(q, vec2(-0.16), vec2(0.16)) - 0.28;     // a rounded square, about 0 near the seams
    float rim = 1.0 - clamp(-sd / 0.34, 0.0, 1.0);            // 0 on the crown, 1 in the seam
    float hl = (1.0 - smoothstep(0.0, 0.26, length((q - vec2(-0.08, 0.1)) * vec2(1.0, 1.25)))) * 0.55;
    float dark = rim * rim * (0.45 + 0.55 * smoothstep(-0.45, 0.45, q.x - q.y)) * 0.8;
    float f2 = fwm * 2.0;                                     // q runs twice as fast as uv
    vec2 e = 0.5 - abs(q);                                    // to the seams, in cushion units
    float seam = 1.0 - smoothstep(0.012, 0.012 + f2 * 1.5 + 0.004, min(e.x, e.y));
    float run = abs(q.x) > abs(q.y) ? q.y : q.x;              // along the stitch line around the cushion
    float dash = 1.0 - smoothstep(0.2, 0.26 + f2 * 6.0, abs(fract(run * 6.0) - 0.5));
    float stitch = stroke(abs(sd + 0.08), 0.008, f2) * dash;
    float button = 1.0 - smoothstep(0.05, 0.05 + f2 * 1.5 + 0.004, length(e));
    accCol = mix(vCol * 0.7, accCol, hl / max(hl + dark, 0.001));
    return vec3(max(max(seam * 0.5, stitch * 0.45), button * 0.8), max(hl, dark), smoothstep(0.5, 1.0, rim) * 0.3);
  }
  return vec3(0.0);
}

// How much of a face the accent covers on average: far away the accent fades to this flat share
// instead of letting the anti-aliasing widen thin accent lines.
float memAccAvg(int k){
  if (k == 14) return 0.25; if (k == 15) return 0.1; if (k == 16) return 0.3; if (k == 17) return 0.04;
  if (k == 19) return 0.3; if (k == 20) return 0.12; if (k == 21) return 0.3; if (k == 22) return 0.03;
  if (k == 23) return 0.55; if (k == 24) return 0.1; if (k == 25) return 0.15; if (k == 26) return 0.05;
  if (k == 27) return 0.03; if (k == 28) return 0.05; if (k == 31) return 0.3;
  if (k == 32) return 0.15; if (k == 33) return 0.3;
  return 0.0;
}
`;
