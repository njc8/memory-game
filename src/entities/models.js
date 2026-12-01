// Box models for every entity type. Pure data: built into instanced geometry by view.js.
// Model space: feet at y = 0, centred on x = z = 0, facing -Z (the creature's left is -X).
// Every creature here is this game's own drawing: blocky, painted, ink-outlined.
//
// Parts (animated in the vertex shader around their pivot):
//   0 body (static)        1 head (yaw, pitch, graze dip)
//   2 front-left leg       3 front-right leg     4 back-left leg     5 back-right leg
//   6 left arm / wing      7 right arm / wing    8 fleece (shrinks when shorn; the blot's body, which swells)
// Biped legs use parts 2 (left) and 3 (right).
// Arm modes: 0 swing with the walk, 1 sleepwalker arms reaching forward, 2 wings flap,
//            3 archer (the bow arm, part 6, is held half raised and lifts to aim; the other swings), 4 none.
// Tiles in the texture atlas: 0 paper grain, 1 fleece curls, 2 charcoal hatching, 3 knit stitches,
//                             4 ink wash (pooled dark pigment; give the box a lighter colour than you want).
// Box: { p: part, s: [w, h, d], c: [x, y, z] centre, col: '#hex', tile, dye (multiplied by the
//        instance's dye colour: fleece, scarf), ol: false for no ink outline, olw: outline weight (1 is the
//        model's own thickness; thin things like ribs take less), rot: [rx, ry, rz], dens }
// Model: { armMode, outline (m), charcoal (1: the outline stays charcoal at night, 0: it follows the
//          world's ink, which is pale chalk at night), pivots, boxes } plus, where a creature needs them:
//   limp    0..1: the right leg swings that much less (the zombie's dragged leg)
//   lurch   radians: the body rocks from side to side with each step
//   wobble  0..1: the body squashes and stretches as it walks and breathes (the blot)
//   swell   how many times its size part 8 grows as e.swell goes to 1 (the blot before it bursts)
//   gait    the spider: legs on parts 2 to 7 step in two alternating sets (2, 5, 7 against 3, 4, 6) by
//           sliding their feet, not by turning about a pivot. { hip, knee, foot: distance from the body's
//           middle line (m), hipY, stride, lift (m), drop (m the body sinks as e.leap rises), fling (m the
//           feet trail back at the jump) }

export const TILES = 5;

const box = (p, s, c, col, o = {}) => ({ p, s, c, col, tile: 0, dye: 0, ol: true, olw: 1, rot: null, dens: 2, ...o });
const pair = (fn) => [fn(-1), fn(1)];

const FLEECE = { tile: 1, dye: 1, dens: 2.6 };
const HATCH = { tile: 2, dens: 2.2 };
const KNIT = { tile: 3, dye: 1, dens: 5 };
const WASH = { tile: 4, dens: 1.3 };
const DOT = { ol: false };

// ---- rotations: Euler XYZ, the order view.js applies a box's rot in (three.js's default)
function matOf(r) {
  const a = Math.cos(r[0]), b = Math.sin(r[0]), c = Math.cos(r[1]), d = Math.sin(r[1]), e = Math.cos(r[2]), f = Math.sin(r[2]);
  return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
}
const mulV = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
function mulM(A, B) {
  const o = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]);
  return o;
}
function eulerOf(m) {
  const y = Math.asin(Math.max(-1, Math.min(1, m[2])));
  return Math.abs(m[2]) < 0.9999999 ? [Math.atan2(-m[5], m[8]), y, Math.atan2(-m[1], m[0])] : [Math.atan2(m[7], m[4]), y, 0];
}

// The eight corners of a box in model space (bounds, tests).
export function cornersOf(b) {
  const M = b.rot ? matOf(b.rot) : null, out = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    let v = [sx * b.s[0] / 2, sy * b.s[1] / 2, sz * b.s[2] / 2];
    if (M) v = mulV(M, v);
    out.push([b.c[0] + v[0], b.c[1] + v[1], b.c[2] + v[2]]);
  }
  return out;
}

// Turn a point, or a group of boxes, about a pivot: how a slumped back and a tilted head are drawn.
function turnPoint(pt, pivot, M) {
  const d = mulV(M, [pt[0] - pivot[0], pt[1] - pivot[1], pt[2] - pivot[2]]);
  return [pivot[0] + d[0], pivot[1] + d[1], pivot[2] + d[2]];
}
function turn(boxes, pivot, rot) {
  const M = matOf(rot);
  return boxes.map(b => ({ ...b, c: turnPoint(b.c, pivot, M), rot: eulerOf(mulM(M, matOf(b.rot || [0, 0, 0]))) }));
}

// A bar from a to b, w thick: a bone, a spider's leg, a limb of the bow.
function bar(p, a, b, w, col, o = {}) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], flat = Math.hypot(dx, dz);
  return box(p, [Math.hypot(flat, dy), w, w], [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], col,
    { rot: [0, Math.atan2(-dz, dx), Math.atan2(dy, flat)], ...o });
}

function quadLegs(w, h, x, z, col, hoof) {
  const out = [];
  [[2, -1, -1], [3, 1, -1], [4, -1, 1], [5, 1, 1]].forEach(([p, sx, sz]) => {
    out.push(box(p, [w, h, w], [sx * x, h / 2, sz * z], col));
    if (hoof) out.push(box(p, [w + 0.01, 0.09, w + 0.01], [sx * x, 0.045, sz * z], hoof, DOT));
  });
  return out;
}
const quadPivots = (x, z, h) => ({ 2: [-x, h, -z], 3: [x, h, -z], 4: [-x, h, z], 5: [x, h, z] });

// ------------------------------------------------------------------ the creatures of the night

// The zombie: grey-green skin in torn dark clothes, slumped, its head hanging to one side, both arms held
// out in front with the hands limp, one leg bare below the knee and dragged.
function zombie() {
  const C = { skin: '#869b78', skinDk: '#71866a', shirt: '#56607c', shirtDk: '#434a62', cloth: '#51443c', clothDk: '#3f342e', hair: '#2a2522', dark: '#15110f' };
  const RAG = { ...HATCH, olw: 0.4 }, BARE = { olw: 0.4 };
  const hip = [0, 0.9, 0], lean = [-0.2, 0, -0.06], leanM = matOf(lean);
  const at = pt => turnPoint(pt, hip, leanM);
  const shL = at([-0.325, 1.37, 0]), shR = at([0.325, 1.37, 0]), n = at([0, 1.47, -0.02]);
  const arm = (part, sh, sleeve) => [
    box(part, [0.15, sleeve, 0.16], [sh[0], sh[1] + 0.02 - sleeve / 2, sh[2]], C.shirt, HATCH),
    box(part, [0.115, 0.6 - sleeve, 0.12], [sh[0], sh[1] + 0.02 - sleeve - (0.6 - sleeve) / 2, sh[2]], C.skin),
    // in the rest pose the hand points back, so it hangs limp once the arm is raised
    box(part, [0.12, 0.085, 0.21], [sh[0], sh[1] - 0.61, sh[2] + 0.055], C.skinDk),
  ];
  // the shirt ends in strips of different lengths, front and back, with the belly showing between them
  const hem = (z, strips) => strips.map(([x, w, len]) => box(0, [w, len, 0.04], [x, 1.05 - len / 2, z], C.shirtDk, RAG));
  return {
    armMode: 1, outline: 0.04, charcoal: 1, limp: 0.5, lurch: 0.08,
    pivots: { 1: n, 2: [-0.12, 0.8, 0], 3: [0.12, 0.8, 0], 6: shL, 7: shR },
    boxes: [
      // the left leg: a trouser leg ending in rags, and a bare foot
      box(2, [0.2, 0.62, 0.22], [-0.12, 0.5, 0], C.cloth),
      box(2, [0.08, 0.14, 0.23], [-0.18, 0.13, 0], C.clothDk, RAG),
      box(2, [0.07, 0.08, 0.23], [-0.09, 0.16, 0], C.clothDk, RAG),
      box(2, [0.13, 0.2, 0.14], [-0.12, 0.14, 0], C.skin, BARE),
      box(2, [0.16, 0.1, 0.27], [-0.12, 0.05, -0.035], C.skinDk),
      // the right leg: torn off at the knee, the shin bare, turned out and trailing
      ...turn([
        box(3, [0.2, 0.4, 0.22], [0.12, 0.61, 0], C.cloth),
        box(3, [0.09, 0.12, 0.04], [0.07, 0.37, -0.1], C.clothDk, RAG),
        box(3, [0.07, 0.08, 0.04], [0.18, 0.385, 0.1], C.clothDk, RAG),
        box(3, [0.14, 0.34, 0.15], [0.12, 0.25, 0], C.skin),
        box(3, [0.16, 0.1, 0.27], [0.12, 0.05, -0.035], C.skinDk),
      ], [0.12, 0.8, 0], [-0.1, -0.3, 0]),
      box(0, [0.46, 0.17, 0.26], [0, 0.86, 0], C.cloth),
      // the back: leaning forward, one shoulder lower than the other, a hump behind the neck
      ...turn([
        box(0, [0.44, 0.12, 0.23], [0, 0.99, 0], C.skinDk, BARE),
        box(0, [0.5, 0.38, 0.27], [0, 1.23, 0], C.shirt, HATCH),
        box(0, [0.58, 0.13, 0.3], [0, 1.4, 0.01], C.shirt, HATCH),
        box(0, [0.36, 0.16, 0.12], [0, 1.37, 0.17], C.shirtDk, HATCH),
        ...hem(-0.125, [[-0.19, 0.12, 0.2], [-0.06, 0.1, 0.09], [0.05, 0.09, 0.26], [0.19, 0.12, 0.13]]),
        ...hem(0.125, [[-0.18, 0.13, 0.12], [-0.03, 0.12, 0.22], [0.16, 0.16, 0.07]]),
        // a rip across the chest
        box(0, [0.24, 0.055, 0.02], [0.07, 1.2, -0.137], C.skin, { ...DOT, rot: [0, 0, 0.55] }),
        box(0, [0.1, 0.045, 0.02], [-0.13, 1.3, -0.137], C.skin, { ...DOT, rot: [0, 0, -0.4] }),
      ], hip, lean),
      ...arm(6, shL, 0.34),
      box(6, [0.07, 0.1, 0.04], [shL[0] - 0.03, shL[1] - 0.36, shL[2] - 0.07], C.shirtDk, RAG),
      box(6, [0.06, 0.07, 0.04], [shL[0] + 0.04, shL[1] - 0.34, shL[2] + 0.07], C.shirtDk, RAG),
      // the right sleeve is gone at the shoulder, and that arm reaches lower
      ...turn(arm(7, shR, 0.15), shR, [-0.3, 0, 0]),
      // the head: hanging forward and tilted, dark sockets, a slack mouth, a last patch of hair
      ...turn([
        box(1, [0.4, 0.4, 0.38], [n[0], n[1] + 0.2, n[2] - 0.03], C.skin),
        box(1, [0.22, 0.06, 0.3], [n[0] - 0.1, n[1] + 0.405, n[2] + 0.02], C.hair, { ...HATCH, olw: 0.6 }),
        box(1, [0.1, 0.05, 0.14], [n[0] + 0.12, n[1] + 0.4, n[2] + 0.08], C.hair, { ...HATCH, olw: 0.6 }),
        box(1, [0.13, 0.12, 0.03], [n[0] - 0.095, n[1] + 0.235, n[2] - 0.222], C.dark, DOT),
        box(1, [0.11, 0.1, 0.03], [n[0] + 0.1, n[1] + 0.215, n[2] - 0.222], C.dark, DOT),
        box(1, [0.17, 0.065, 0.03], [n[0] + 0.01, n[1] + 0.085, n[2] - 0.222], C.dark, { ...DOT, rot: [0, 0, 0.12] }),
      ], n, [-0.24, 0, 0.3]),
    ],
  };
}

// The skeleton: bone white and thin. Limbs like bones, a ribcage you can see through (hoops of rib round a
// spine), a narrow waist that is only spine, a skull with dark sockets and a jaw, a bow held at the ready.
function skeleton() {
  const C = { bone: '#f1ebdb', shade: '#d6cdb8', dark: '#191513', wood: '#3d2f28', string: '#e9e2d0' };
  const THIN = { olw: 0.3 };
  const leg = s => {
    const p = s < 0 ? 2 : 3;
    return [
      bar(p, [s * 0.1, 0.9, 0], [s * 0.115, 0.5, -0.01], 0.085, C.bone),
      box(p, [0.12, 0.085, 0.12], [s * 0.115, 0.475, -0.01], C.bone),
      bar(p, [s * 0.115, 0.44, -0.01], [s * 0.11, 0.07, 0.01], 0.07, C.bone),
      box(p, [0.1, 0.065, 0.25], [s * 0.11, 0.033, -0.06], C.bone),
    ];
  };
  const arm = s => {
    const p = s < 0 ? 6 : 7, x = s * 0.29;
    return [
      box(p, [0.1, 0.1, 0.1], [x, 1.53, 0], C.bone),
      bar(p, [x, 1.5, 0], [x, 1.2, 0], 0.07, C.bone),
      box(p, [0.095, 0.075, 0.095], [x, 1.18, 0], C.bone),
      bar(p, [x, 1.15, 0], [x, 0.9, 0], 0.06, C.bone),
      box(p, [0.085, 0.11, 0.075], [x, 0.85, 0], C.bone),
    ];
  };
  // each rib is a hoop: a bar in front, one behind against the spine, and two sides, with air between hoops.
  // Only the front bar is inked, so what shows through the gaps is the spine and whatever stands behind.
  const ribs = [[1.15, 0.34], [1.29, 0.4], [1.43, 0.42]].flatMap(([y, w]) => [
    box(0, [w, 0.05, 0.04], [0, y, -0.12], C.bone, THIN),
    box(0, [w, 0.05, 0.04], [0, y, 0.1], C.shade, { ...HATCH, ...DOT }),
    ...pair(s => box(0, [0.04, 0.05, 0.18], [s * (w / 2 - 0.02), y, -0.01], C.shade, DOT)),
  ]);
  // the bow, in the left hand. In the arm's rest pose it lies along the arm's forward axis, so it stands
  // upright when the arm lifts to aim; the string is on the archer's side.
  const bx = -0.365, gy = 0.85;
  const bow = [
    box(6, [0.06, 0.07, 0.18], [bx, gy, 0], C.wood),
    ...[-1, 1].flatMap(d => [
      bar(6, [bx, gy + 0.005, d * 0.08], [bx, gy + 0.06, d * 0.34], 0.048, C.wood),
      bar(6, [bx, gy + 0.06, d * 0.33], [bx, gy + 0.16, d * 0.57], 0.036, C.wood),
    ]),
    bar(6, [bx, gy + 0.16, -0.57], [bx, gy + 0.16, 0.57], 0.014, C.string, DOT),
  ];
  return {
    armMode: 3, outline: 0.03, charcoal: 1,
    pivots: { 1: [0, 1.6, 0.03], 2: [-0.1, 0.9, 0], 3: [0.1, 0.9, 0], 6: [-0.29, 1.53, 0], 7: [0.29, 1.53, 0] },
    boxes: [
      ...leg(-1), ...leg(1),
      // two hip bones and the base of the spine
      ...pair(s => box(0, [0.15, 0.16, 0.15], [s * 0.105, 0.95, 0.01], C.bone)),
      box(0, [0.1, 0.1, 0.1], [0, 0.93, 0.04], C.shade, HATCH),
      box(0, [0.07, 0.58, 0.07], [0, 1.27, 0.07], C.shade, HATCH),
      ...ribs,
      box(0, [0.05, 0.2, 0.03], [0, 1.4, -0.135], C.bone, THIN),
      box(0, [0.5, 0.065, 0.1], [0, 1.545, 0], C.bone),
      // the skull: a neck bone, a narrow jaw under a wide cranium, sockets, a nose, a row of teeth
      box(1, [0.075, 0.1, 0.075], [0, 1.6, 0.05], C.shade, HATCH),
      box(1, [0.27, 0.09, 0.27], [0, 1.655, -0.04], C.bone),
      box(1, [0.38, 0.26, 0.38], [0, 1.825, 0], C.bone),
      ...pair(s => box(1, [0.125, 0.125, 0.03], [s * 0.09, 1.815, -0.192], C.dark, DOT)),
      box(1, [0.05, 0.06, 0.03], [0, 1.735, -0.192], C.dark, DOT),
      box(1, [0.2, 0.022, 0.03], [0, 1.698, -0.178], C.dark, DOT),
      ...[-0.07, 0, 0.07].map(x => box(1, [0.016, 0.05, 0.02], [x, 1.668, -0.172], C.dark, DOT)),
      ...arm(-1), ...arm(1),
      ...bow,
    ],
  };
}

// The spider: low and wide. A big dark abdomen behind a smaller front half, a cluster of small pale eyes,
// and eight legs that go up from the body to a knee and down to the ground.
function spider() {
  const C = { body: '#5d5672', front: '#4f4862', leg: '#2c2834', eye: '#efe8d4', mark: '#cfc6b2', fang: '#6a3f38' };
  const G = { hip: 0.18, knee: 0.42, foot: 0.95, hipY: 0.34, stride: 0.2, lift: 0.13, drop: 0.12, fling: 0.55 };
  // front to back on each side: where the leg leaves the body, how far it points forward, how far it reaches.
  // Parts are shared so that neighbours on a side, and partners across the body, step in opposite sets.
  const hipZ = [-0.31, -0.19, -0.07, 0.05], fwd = [0.85, 0.35, -0.3, -0.9], reach = [0.88, 0.8, 0.8, 0.88];
  const PART = { '-1': [2, 6, 7, 4], 1: [3, 7, 6, 5] }, LEG = { olw: 0.55 };
  const legs = [-1, 1].flatMap(s => hipZ.flatMap((hz, i) => {
    const p = PART[s][i], dx = s * Math.cos(fwd[i]), dz = -Math.sin(fwd[i]);
    const hip = [s * G.hip, G.hipY, hz], knee = [hip[0] + dx * 0.38, 0.62, hz + dz * 0.38], foot = [hip[0] + dx * reach[i], 0.03, hz + dz * reach[i]];
    return [bar(p, hip, knee, 0.08, C.leg, LEG), box(p, [0.095, 0.095, 0.095], knee, C.leg, LEG), bar(p, knee, foot, 0.058, C.leg, LEG)];
  }));
  return {
    armMode: 4, outline: 0.034, charcoal: 0, jitter: 1.5, gait: G,
    pivots: { 1: [0, 0.35, -0.37] },
    boxes: [
      ...legs,
      box(0, [0.58, 0.36, 0.6], [0, 0.41, 0.33], C.body, WASH),
      box(0, [0.42, 0.07, 0.44], [0, 0.625, 0.33], C.body, WASH),
      box(0, [0.4, 0.24, 0.09], [0, 0.41, 0.675], C.body, WASH),
      // two rows of chalk marks down its back
      ...[0.19, 0.32, 0.45].flatMap(z => pair(s => box(0, [0.09, 0.012, 0.065], [s * 0.09, 0.661, z], C.mark, DOT))),
      box(0, [0.42, 0.26, 0.4], [0, 0.35, -0.18], C.front, WASH),
      box(1, [0.33, 0.23, 0.13], [0, 0.35, -0.435], C.front, WASH),
      // eight eyes: two larger in the middle, the rest scattered round them
      ...pair(s => box(1, [0.07, 0.07, 0.02], [s * 0.054, 0.385, -0.496], C.eye, DOT)),
      ...pair(s => box(1, [0.042, 0.042, 0.02], [s * 0.13, 0.41, -0.496], C.eye, DOT)),
      ...pair(s => box(1, [0.042, 0.042, 0.02], [s * 0.115, 0.335, -0.496], C.eye, DOT)),
      ...pair(s => box(1, [0.032, 0.032, 0.02], [s * 0.037, 0.445, -0.496], C.eye, DOT)),
      ...pair(s => box(1, [0.065, 0.12, 0.065], [s * 0.075, 0.215, -0.465], C.fang, { olw: 0.5 })),
    ],
  };
}

// The blot: a walking ink blot. A dark, rounded-blocky body on four short legs, lopsided like a splash, with
// drips hanging off it, no face, two pale dots. The whole body is part 8, so it swells before it bursts.
function blot() {
  const C = { ink: '#6a6388', deep: '#4f4966', leg: '#25212e', eye: '#efe8d4', wet: '#a59ec4' };
  const DRIP = { ...WASH, olw: 0.6 };
  return {
    armMode: 4, outline: 0.034, charcoal: 0, jitter: 1.5, wobble: 0.07, swell: 1.5,
    pivots: { ...quadPivots(0.17, 0.17, 0.26), 8: [0, 0.4, 0] },
    boxes: [
      ...quadLegs(0.15, 0.26, 0.17, 0.17, C.leg),
      // a narrow base, the bulk, and two caps: rounded the way blocks can be
      box(8, [0.5, 0.1, 0.5], [0, 0.3, 0], C.deep, WASH),
      box(8, [0.64, 0.4, 0.64], [0, 0.54, 0], C.ink, WASH),
      box(8, [0.46, 0.1, 0.46], [-0.02, 0.79, 0.01], C.ink, WASH),
      box(8, [0.26, 0.07, 0.26], [-0.06, 0.875, 0.03], C.ink, WASH),
      box(8, [0.1, 0.07, 0.1], [0.11, 0.87, -0.07], C.deep, DRIP),
      // lopsided bulges at the sides and the back
      box(8, [0.14, 0.24, 0.34], [-0.37, 0.5, 0.02], C.ink, WASH),
      box(8, [0.1, 0.16, 0.26], [0.36, 0.6, -0.03], C.ink, WASH),
      box(8, [0.36, 0.2, 0.12], [0.04, 0.52, 0.37], C.ink, WASH),
      // drips hanging off its underside
      box(8, [0.09, 0.2, 0.09], [-0.27, 0.27, 0.2], C.deep, DRIP),
      box(8, [0.08, 0.12, 0.08], [0.28, 0.3, -0.16], C.deep, DRIP),
      box(8, [0.08, 0.16, 0.08], [0.2, 0.29, 0.27], C.deep, DRIP),
      box(8, [0.07, 0.1, 0.07], [-0.3, 0.33, -0.2], C.deep, DRIP),
      // where the wet ink catches the light, and its two eyes
      box(8, [0.15, 0.012, 0.045], [-0.1, 0.841, -0.12], C.wet, DOT),
      box(8, [0.05, 0.012, 0.045], [0.04, 0.841, -0.12], C.wet, DOT),
      box(8, [0.07, 0.075, 0.02], [-0.12, 0.63, -0.316], C.eye, DOT),
      box(8, [0.06, 0.065, 0.02], [0.13, 0.62, -0.316], C.eye, DOT),
    ],
  };
}

export const MODELS = {
  sheep: {
    armMode: 4, outline: 0.03, charcoal: 0,
    pivots: { 1: [0, 0.96, -0.38], ...quadPivots(0.2, 0.3, 0.5), 8: [0, 0.77, 0.02] },
    boxes: [
      ...quadLegs(0.17, 0.5, 0.2, 0.3, '#d8c2aa', '#6b5a4c'),
      box(0, [0.6, 0.46, 0.9], [0, 0.74, 0], '#e8bfa9'),
      box(8, [0.84, 0.64, 1.06], [0, 0.77, 0.02], '#ffffff', FLEECE),
      box(8, [0.24, 0.22, 0.14], [0, 0.86, 0.6], '#ffffff', FLEECE),
      box(1, [0.34, 0.36, 0.34], [0, 1.02, -0.62], '#e6cdb4'),
      box(1, [0.4, 0.14, 0.3], [0, 1.21, -0.58], '#ffffff', FLEECE),
      ...pair(s => box(1, [0.16, 0.07, 0.09], [s * 0.25, 1.1, -0.57], '#dcc0a6', { rot: [0, 0, s * -0.35] })),
      ...pair(s => box(1, [0.06, 0.07, 0.02], [s * 0.085, 1.04, -0.795], '#3b302a', DOT)),
      box(1, [0.1, 0.04, 0.02], [0, 0.92, -0.795], '#b98d79', DOT),
    ],
  },

  pig: {
    armMode: 4, outline: 0.03, charcoal: 0,
    pivots: { 1: [0, 0.62, -0.4], ...quadPivots(0.19, 0.28, 0.3) },
    boxes: [
      ...quadLegs(0.18, 0.3, 0.19, 0.28, '#e9a999', '#b98170'),
      box(0, [0.62, 0.5, 0.88], [0, 0.55, 0.02], '#eeb3a3'),
      box(0, [0.07, 0.13, 0.07], [0, 0.7, 0.49], '#e3968a', { rot: [0.5, 0, 0] }),
      box(1, [0.46, 0.42, 0.38], [0, 0.63, -0.6], '#efb6a6'),
      box(1, [0.24, 0.16, 0.08], [0, 0.57, -0.82], '#e3968a'),
      ...pair(s => box(1, [0.04, 0.05, 0.02], [s * 0.05, 0.57, -0.865], '#7a4a3a', DOT)),
      ...pair(s => box(1, [0.15, 0.05, 0.13], [s * 0.17, 0.87, -0.56], '#e3968a', { rot: [0.55, 0, s * -0.3] })),
      ...pair(s => box(1, [0.06, 0.06, 0.02], [s * 0.12, 0.69, -0.795], '#3b302a', DOT)),
    ],
  },

  cow: {
    armMode: 4, outline: 0.032, charcoal: 0,
    pivots: { 1: [0, 1.1, -0.6], ...quadPivots(0.22, 0.4, 0.62) },
    boxes: [
      ...quadLegs(0.2, 0.62, 0.22, 0.4, '#9a6a48', '#4f3f35'),
      box(0, [0.72, 0.6, 1.16], [0, 0.92, 0.02], '#a8744f'),
      box(0, [0.74, 0.3, 0.42], [0, 0.95, 0.2], '#efe3cf', DOT),
      box(0, [0.06, 0.42, 0.06], [0, 0.95, 0.62], '#8c5f40'),
      box(0, [0.1, 0.1, 0.1], [0, 0.72, 0.63], '#4f3f35', DOT),
      box(1, [0.46, 0.44, 0.4], [0, 1.2, -0.8], '#a8744f'),
      box(1, [0.2, 0.28, 0.02], [0, 1.24, -1.005], '#efe3cf', DOT),
      box(1, [0.38, 0.2, 0.12], [0, 1.06, -1.02], '#efd9c4'),
      ...pair(s => box(1, [0.07, 0.15, 0.07], [s * 0.18, 1.48, -0.76], '#efe3cf', { rot: [0, 0, s * -0.3] })),
      ...pair(s => box(1, [0.17, 0.06, 0.09], [s * 0.3, 1.33, -0.74], '#8c5f40')),
      ...pair(s => box(1, [0.06, 0.07, 0.02], [s * 0.14, 1.28, -1.005], '#2b2624', DOT)),
    ],
  },

  chicken: {
    armMode: 2, outline: 0.022, charcoal: 0,
    pivots: { 1: [0, 0.5, -0.1], 2: [-0.07, 0.22, 0.02], 3: [0.07, 0.22, 0.02], 6: [-0.17, 0.49, 0.04], 7: [0.17, 0.49, 0.04] },
    boxes: [
      ...pair(s => box(s < 0 ? 2 : 3, [0.05, 0.22, 0.05], [s * 0.07, 0.11, 0.02], '#e8a54a')),
      ...pair(s => box(s < 0 ? 2 : 3, [0.11, 0.03, 0.13], [s * 0.07, 0.015, -0.02], '#e8a54a', DOT)),
      box(0, [0.34, 0.3, 0.44], [0, 0.37, 0.03], '#f6f0e2'),
      box(0, [0.22, 0.2, 0.1], [0, 0.5, 0.28], '#efe6d2', { rot: [-0.35, 0, 0] }),
      ...pair(s => box(s < 0 ? 6 : 7, [0.06, 0.2, 0.3], [s * 0.2, 0.39, 0.04], '#ece2cc')),
      box(1, [0.2, 0.24, 0.2], [0, 0.63, -0.15], '#f8f3e8'),
      box(1, [0.1, 0.06, 0.1], [0, 0.61, -0.29], '#f2b04c'),
      box(1, [0.04, 0.09, 0.12], [0, 0.79, -0.16], '#d9574a'),
      box(1, [0.05, 0.07, 0.04], [0, 0.53, -0.26], '#d9574a', DOT),
      ...pair(s => box(1, [0.02, 0.04, 0.04], [s * 0.1, 0.67, -0.19], '#2b2624', DOT)),
    ],
  },

  zombie: zombie(),
  skeleton: skeleton(),
  spider: spider(),
  blot: blot(),

  // A remote player: a painted figure in a blue coat with a knitted scarf (dye colour) and bare, blocky
  // fists. The fists are the skin of the first-person arm (SKIN in src/player/hand-blocktex.js; a test holds
  // the two together), so what you see of yourself and what others see of you agree.
  player: {
    armMode: 0, outline: 0.03, charcoal: 0,
    pivots: { 1: [0, 1.42, 0], 2: [-0.11, 0.78, 0], 3: [0.11, 0.78, 0], 6: [-0.33, 1.38, 0], 7: [0.33, 1.38, 0] },
    boxes: [
      ...pair(s => box(s < 0 ? 2 : 3, [0.2, 0.78, 0.22], [s * 0.11, 0.39, 0], '#5d5148')),
      ...pair(s => box(s < 0 ? 2 : 3, [0.22, 0.12, 0.25], [s * 0.11, 0.06, -0.015], '#4a4038', DOT)),
      box(0, [0.5, 0.62, 0.28], [0, 1.09, 0], '#7d8fb0'),
      box(0, [0.56, 0.13, 0.34], [0, 1.38, 0], '#ffffff', KNIT),
      box(0, [0.13, 0.38, 0.06], [0.13, 1.16, 0.18], '#ffffff', KNIT),
      box(1, [0.4, 0.4, 0.4], [0, 1.63, 0], '#efd0b2'),
      box(1, [0.43, 0.13, 0.43], [0, 1.8, 0.01], '#6b4f3a'),
      box(1, [0.43, 0.24, 0.1], [0, 1.66, 0.17], '#6b4f3a'),
      ...pair(s => box(1, [0.05, 0.06, 0.02], [s * 0.09, 1.64, -0.205], '#3b302a', DOT)),
      ...pair(s => box(1, [0.07, 0.04, 0.02], [s * 0.135, 1.57, -0.205], '#e8a49a', DOT)),
      ...pair(s => box(s < 0 ? 6 : 7, [0.15, 0.6, 0.16], [s * 0.33, 1.1, 0], '#7d8fb0')),
      ...pair(s => box(s < 0 ? 6 : 7, [0.17, 0.15, 0.18], [s * 0.33, 0.78, 0], '#f1bc9b')),
    ],
  },

  // A charcoal arrow, centred on its middle and pointing down -Z.
  arrow: {
    armMode: 4, outline: 0.012, charcoal: 1,
    pivots: {},
    boxes: [
      box(0, [0.035, 0.035, 0.7], [0, 0, 0], '#4a4038', HATCH),
      box(0, [0.07, 0.07, 0.1], [0, 0, -0.38], '#2b2624'),
      box(0, [0.012, 0.13, 0.16], [0, 0, 0.3], '#e7e0cf', DOT),
      box(0, [0.13, 0.012, 0.16], [0, 0, 0.3], '#e7e0cf', DOT),
    ],
  },
};
