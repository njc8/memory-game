// The parkour course (phase 5, lane parkour): its own world for ?mode=parkour. docs/PHASE5.md "Parkour".
// gen.js generate(world, seed, {mode: 'parkour'}) calls buildParkour(ctx, phase) with the same generation
// context every phase gets (ctx.world, ctx.data, ctx.B block ids, ctx.noise(salt), ctx.rand(salt), ...) and
// its phase timer, then recomputes the tops and finishes. buildParkour returns at least {spawn: {x, y, z, yaw,
// pitch}} and whatever else the parkour mode needs (the course: start, checkpoints, the trophy); gen.js passes
// it all through.
//
// PLACEHOLDER until lane parkour lands: the multiplayer lawn, with no course on it.
import { FLAT, fillFlat, digPond, plantFlat, placeFlatSpawn } from './gen-flat.js';

export const PARKOUR = { sea: FLAT.ground };

export function buildParkour(ctx, phase) {
  phase('layers', fillFlat);
  phase('pond', digPond);
  phase('plants', plantFlat);
  return { spawn: placeFlatSpawn(ctx), course: null };
}
