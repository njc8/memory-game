// Every parkour level's builder, by key (src/parkour/levels.js says what each one is). gen.js builds
// generate(world, seed, {mode: 'parkour', level}) with the level's module:
//   SEA                 the level's water level (world.sea)
//   SECTIONS            [{n, key, name}] its sections in order, one checkpoint each
//   build(ctx, phase)   shapes the land and lays the course (src/world/parkour-kit.js), -> { spawn, course }
// The course's shape is the same for every level (gen-parkour.js, buildParkour, says what it holds), so the
// climb, the clock, the checkpoints and the trophy work the same everywhere.
import * as island from './gen-parkour.js';
import * as peak from './gen-parkour-peak.js';
import * as fair from './gen-parkour-fair.js';
import { DEFAULT_LEVEL } from '../parkour/levels.js';

export const PARKOUR_BUILDERS = { island, peak, fair };

export function parkourBuilder(level = DEFAULT_LEVEL) {
  const key = level == null ? DEFAULT_LEVEL : String(level);
  const b = Object.prototype.hasOwnProperty.call(PARKOUR_BUILDERS, key) ? PARKOUR_BUILDERS[key] : null;
  if (!b) throw new Error('generate: unknown parkour level ' + key);
  return b;
}
