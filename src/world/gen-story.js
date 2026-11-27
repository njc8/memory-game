// The story prologue (docs/STORY.md, "Clocked in"): you wake at a desk inside the cabin.
// The desk runs along the west wall, under the window: a crafting table with paper stacked to the
// ceiling, a table with a clear top so the window above it stays in view, and a chest with a torch on it
// for a lamp. The door stands open behind you, and one red flower grows just outside it, in view through
// the doorway; the story paints it in colour, so no other flower grows near it.
// Runs after the places phase (the cabin shell exists) and before plants (which respect the flower's
// clearing). The spawn is placed after the column tops are known.

// No other flower within this many blocks of the story flower (the story stamps colour around it).
export const FLOWER_CLEAR = 8;
// reserved[] bit: no flowers here (bit 1 keeps everything out, bit 2 keeps trees out).
export const NO_FLOWERS = 4;

const set = (ctx, x, y, z, id) => ctx.world.setRaw(x, y, z, id);

export function furnishPrologue(ctx) {
  const { B, sx, sz } = ctx, c = ctx.info.cabin, X = c.x, Z = c.z, y = c.y + 1, wx = X - 1;
  // the desk, north to south: the paper table, the window table, the lamp on the chest
  set(ctx, wx, y, Z - 1, B.crafting_table);
  const papers = [];
  for (let k = 1; k <= 2; k++) { set(ctx, wx, y + k, Z - 1, B.paper); papers.push({ x: wx, y: y + k, z: Z - 1 }); }
  set(ctx, wx, y, Z, B.crafting_table);
  set(ctx, wx, y, Z + 1, B.chest);
  set(ctx, wx, y + 1, Z + 1, B.torch);

  // the flower, beside the worn path just outside the door (the path leaves the door straight east for
  // four steps): far enough out to be framed by the doorway when you turn around at the desk
  const d = c.door, flower = { x: d.x + 3, y: d.y, z: d.z - 1 };
  if (ctx.world.get(flower.x, c.y - 1, flower.z) === 0) set(ctx, flower.x, c.y - 1, flower.z, B.dirt);
  set(ctx, flower.x, c.y, flower.z, B.grass);
  set(ctx, flower.x, flower.y, flower.z, B.flower_red);
  const r = FLOWER_CLEAR;
  for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    const xx = flower.x + dx, zz = flower.z + dz;
    if (dx * dx + dz * dz <= r * r && xx >= 0 && zz >= 0 && xx < sx && zz < sz) ctx.reserved[zz * sx + xx] |= NO_FLOWERS;
  }

  // the cabin footprint, walls included, as inclusive block coordinates: you are inside while
  // x0 <= floor(x) <= x1 and z0 <= floor(z) <= z1
  const cabin = { x0: c.x - 2, z0: c.z - 2, x1: c.x + 2, z1: c.z + 2 };
  const desk = { x: wx, y, z: Z - 1 };
  ctx.info.story = { desk, papers, flower, cabin };
  Object.assign(c, { torch: { x: wx, y: y + 1, z: Z + 1 }, table: desk, chest: { x: wx, y, z: Z + 1 } });
}

// A gentle look down from the spawn: the desk top and the paper sit in the frame with the window above.
// At pitch 0 the desk is at the bottom edge of the view, behind the hotbar.
export const STORY_SPAWN_PITCH = -0.22;

// The spawn: the middle of the east column, between the desk and the open door, facing the desk with
// the window straight ahead, the lamp to the left and the paper to the right.
export function placeStorySpawn(ctx) {
  const c = ctx.info.cabin, x = c.x + 1, z = c.z, y = c.y + 1;
  set(ctx, x, y, z, 0);
  set(ctx, x, y + 1, z, 0);
  const px = x + 0.5, pz = z + 0.5, ax = c.x - 0.5, az = c.z + 0.5;
  // forward = (-sin yaw, 0, -cos yaw) points at the middle of the desk
  const yaw = Math.atan2(-(ax - px), -(az - pz));
  return { x: px, y, z: pz, yaw, pitch: STORY_SPAWN_PITCH };
}
