// The creature table: health, body size, speeds and calls for every entity type. Pure data.
// kind: 'animal' (passive, daytime spawner), 'monster' (night only, dissolves at dawn),
// 'player' (remote-player model, no AI), 'projectile' (arrows).
// A new creature also needs a model, a capacity and a stride in models.js and view.js, and a line in sync.js
// for anything a client must draw.

export const TYPES = {
  sheep: {
    kind: 'animal', hp: 8, hw: 0.42, h: 1.25, speed: 1.5, flee: 4.2, turn: 5,
    call: 'mob:sheep', callEvery: [8, 20], idle: 'graze', scraps: ['#f2eee6', '#e3c9b0'],
  },
  pig: {
    kind: 'animal', hp: 10, hw: 0.42, h: 0.95, speed: 1.4, flee: 4.4, turn: 5,
    call: 'mob:pig', callEvery: [9, 22], idle: 'root', scraps: ['#eeb3a3', '#e3968a'],
  },
  cow: {
    kind: 'animal', hp: 10, hw: 0.46, h: 1.4, speed: 1.0, flee: 3.6, turn: 3.5,
    call: 'mob:cow', callEvery: [10, 24], idle: 'graze', scraps: ['#a8744f', '#efe3cf'], loot: ['leather'],
  },
  chicken: {
    kind: 'animal', hp: 4, hw: 0.22, h: 0.75, speed: 1.3, flee: 4.0, turn: 7,
    call: 'mob:chicken', callEvery: [6, 16], idle: 'peck', flutter: true, scraps: ['#f6f0e2', '#d9574a'],
  },
  zombie: {
    kind: 'monster', hp: 14, hw: 0.3, h: 1.85, speed: 0.9, chase: 2.6, turn: 4,
    sense: 20, reach: 1.2, hit: 2, hitEvery: 1.2,
    call: 'mob:zombie', callEvery: [6, 14], scraps: ['#2b2624', '#e4ddcc'],
  },
  skeleton: {
    kind: 'monster', hp: 12, hw: 0.3, h: 1.9, speed: 1.0, chase: 2.0, turn: 6,
    sense: 24, keep: [6, 12], shootEvery: 2.2, arrowSpeed: 19,
    call: 'mob:skeleton', callEvery: [7, 15], scraps: ['#2b2624', '#ece6d6'],
  },
  // Low, wide and fast. It keeps a few blocks off (leapFrom), crouches for `crouch` seconds with a clear line to
  // you, then leaps: an arc flown at about leapSpeed that lands where you stood, and a hit if you are still
  // within reach when it lands. Its leap is its only attack.
  spider: {
    kind: 'monster', hp: 10, hw: 0.45, h: 0.6, speed: 1.3, chase: 3.4, turn: 9,
    sense: 22, leapFrom: [3, 6], crouch: 0.5, leapSpeed: 9, leapEvery: 1.2, reach: 1.25, hit: 2,
    call: 'mob:spider', callEvery: [7, 15], scraps: ['#1f1b1d', '#3a3136'],
  },
  // A walking ink blot, and quiet: it has no call. Within `fuse` blocks, with a clear line to you, it stops and
  // swells for `swellFor` seconds, then bursts: `burst` damage at the centre falling to nothing at burstRadius,
  // a shove (burstPush times an ordinary hit's at the centre), and the colour blotted out of the ground for
  // `blotOut` blocks around. Get more than `calm` blocks away, or behind a wall, and the swell sinks back over
  // sinkFor seconds; a hit resets it. The blow does not pass through walls, and it never breaks or changes a block.
  blot: {
    kind: 'monster', hp: 8, hw: 0.35, h: 0.9, speed: 0.8, chase: 2.2, turn: 5,
    sense: 18, fuse: 2.5, calm: 5, swellFor: 1.5, sinkFor: 0.6,
    burst: 6, burstRadius: 4, burstPush: 2.4, blotOut: 5,
    scraps: ['#16131a', '#2a2530'],
  },
  player: {
    kind: 'player', hp: 20, hw: 0.3, h: 1.8, speed: 4.3, turn: 10, scraps: ['#7d8fb0', '#c4574a'],
  },
  arrow: {
    kind: 'projectile', hp: 1, hw: 0.05, h: 0.1, life: 5, damage: 2, gravity: 12,
  },
};

// Coloured sheep: about 1 in 6 sheep wears one of these and gives that wool as well as white.
export const SHEEP_COLOURS = ['wool_red', 'wool_yellow', 'wool_blue', 'wool_pink', 'wool_charcoal'];
export const WOOL_HEX = {
  wool_white: '#f2eee6', wool_red: '#d96556', wool_yellow: '#f2cf5b', wool_blue: '#6f8fd6',
  wool_pink: '#f0a3b8', wool_charcoal: '#4d4a4a',
};
export const SHEAR_SECONDS = 90;

// Relative weights for the daytime herds and the night spawner.
export const ANIMAL_WEIGHTS = [['sheep', 4], ['pig', 2.5], ['cow', 2], ['chicken', 1.5]];
export const MONSTER_WEIGHTS = [['zombie', 6], ['skeleton', 4], ['spider', 3], ['blot', 2]];

export const isMob = type => { const k = TYPES[type] && TYPES[type].kind; return k === 'animal' || k === 'monster'; };
