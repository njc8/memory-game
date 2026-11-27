// Box models for every entity type. Pure data: built into instanced geometry by view.js.
// Model space: feet at y = 0, centred on x = z = 0, facing -Z (the creature's left is -X).
//
// Parts (animated in the vertex shader around their pivot):
//   0 body (static)        1 head (yaw, pitch, graze dip)
//   2 front-left leg       3 front-right leg     4 back-left leg     5 back-right leg
//   6 left arm / wing      7 right arm / wing    8 fleece (shrinks when shorn)
// Biped legs use parts 2 (left) and 3 (right).
// Arm modes: 0 swing with the walk, 1 sleepwalker arms reaching forward, 2 wings flap,
//            3 archer (blend from swinging to aiming forward), 4 none.
// Tiles in the texture atlas: 0 paper grain, 1 fleece curls, 2 charcoal hatching, 3 knit stitches.
// Box: { p: part, s: [w, h, d], c: [x, y, z] centre, col: '#hex', tile, dye (multiplied by the
//        instance's dye colour: fleece, scarf), ol: false for no ink outline, rot: [rx, ry, rz], dens }

const box = (p, s, c, col, o = {}) => ({ p, s, c, col, tile: 0, dye: 0, ol: true, rot: null, dens: 2, ...o });
const pair = (fn) => [fn(-1), fn(1)];

const FLEECE = { tile: 1, dye: 1, dens: 2.6 };
const HATCH = { tile: 2, dens: 2.2 };
const KNIT = { tile: 3, dye: 1, dens: 5 };
const DOT = { ol: false };

function quadLegs(w, h, x, z, col, hoof) {
  const out = [];
  [[2, -1, -1], [3, 1, -1], [4, -1, 1], [5, 1, 1]].forEach(([p, sx, sz]) => {
    out.push(box(p, [w, h, w], [sx * x, h / 2, sz * z], col));
    if (hoof) out.push(box(p, [w + 0.01, 0.09, w + 0.01], [sx * x, 0.045, sz * z], hoof, DOT));
  });
  return out;
}
const quadPivots = (x, z, h) => ({ 2: [-x, h, -z], 3: [x, h, -z], 4: [-x, h, z], 5: [x, h, z] });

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

  // The sleepwalker: a pale charcoal sketch in a ragged gown, arms reaching forward.
  zombie: {
    armMode: 1, outline: 0.05, charcoal: 1,
    pivots: { 1: [0, 1.5, 0], 2: [-0.12, 0.82, 0], 3: [0.12, 0.82, 0], 6: [-0.35, 1.44, 0], 7: [0.35, 1.44, 0] },
    boxes: [
      ...pair(s => box(s < 0 ? 2 : 3, [0.2, 0.82, 0.22], [s * 0.12, 0.41, 0], '#d4ccba', HATCH)),
      box(0, [0.52, 0.66, 0.28], [0, 1.15, 0], '#e2dbc9', HATCH),
      box(0, [0.6, 0.16, 0.34], [0, 0.86, 0], '#cfc6b2', HATCH),
      box(1, [0.42, 0.44, 0.4], [0, 1.71, -0.02], '#ebe5d6', HATCH),
      box(1, [0.46, 0.1, 0.44], [0, 1.95, 0], '#3a3330', HATCH),
      ...pair(s => box(1, [0.12, 0.11, 0.03], [s * 0.1, 1.74, -0.225], '#1c1816', DOT)),
      box(1, [0.17, 0.05, 0.03], [0, 1.58, -0.225], '#1c1816', DOT),
      ...pair(s => box(s < 0 ? 6 : 7, [0.15, 0.64, 0.15], [s * 0.35, 1.16, 0], '#ddd5c2', HATCH)),
    ],
  },

  // The archer: a gaunt figure of pale bones with a dark bow in its left hand.
  skeleton: {
    armMode: 3, outline: 0.045, charcoal: 1,
    pivots: { 1: [0, 1.55, 0], 2: [-0.1, 0.86, 0], 3: [0.1, 0.86, 0], 6: [-0.27, 1.5, 0], 7: [0.27, 1.5, 0] },
    boxes: [
      ...pair(s => box(s < 0 ? 2 : 3, [0.1, 0.86, 0.1], [s * 0.1, 0.43, 0], '#ece6d6', HATCH)),
      box(0, [0.34, 0.12, 0.16], [0, 0.9, 0], '#e4dccb', HATCH),
      box(0, [0.08, 0.52, 0.08], [0, 1.2, 0.05], '#e4dccb', HATCH),
      ...[1.16, 1.28, 1.4].map(y => box(0, [0.42, 0.06, 0.24], [0, y, 0], '#ece6d6', HATCH)),
      box(0, [0.54, 0.07, 0.12], [0, 1.5, 0], '#ece6d6', HATCH),
      box(1, [0.38, 0.38, 0.38], [0, 1.74, 0], '#f1ece0', HATCH),
      ...pair(s => box(1, [0.11, 0.11, 0.03], [s * 0.09, 1.77, -0.195], '#1c1816', DOT)),
      box(1, [0.05, 0.06, 0.03], [0, 1.67, -0.195], '#1c1816', DOT),
      box(1, [0.22, 0.03, 0.03], [0, 1.6, -0.195], '#1c1816', DOT),
      ...pair(s => box(s < 0 ? 6 : 7, [0.08, 0.66, 0.08], [s * 0.27, 1.2, 0], '#ece6d6', HATCH)),
      // the bow, held in the left hand; in the rest pose it lies along the arm's forward axis so it
      // stands upright when the arm swings up to aim
      box(6, [0.05, 0.05, 0.14], [-0.27, 0.86, 0], '#3a3330'),
      box(6, [0.035, 0.035, 0.34], [-0.27, 0.9, -0.2], '#4a4038', { rot: [0.4, 0, 0] }),
      box(6, [0.035, 0.035, 0.34], [-0.27, 0.9, 0.2], '#4a4038', { rot: [-0.4, 0, 0] }),
      box(6, [0.012, 0.012, 0.66], [-0.27, 0.99, 0], '#e7e0cf', DOT),
    ],
  },

  // A remote player: a painted figure in a blue coat with a knitted scarf and mittens (dye colour).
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
      ...pair(s => box(s < 0 ? 6 : 7, [0.17, 0.15, 0.18], [s * 0.33, 0.78, 0], '#ffffff', KNIT)),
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
