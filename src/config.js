// Tunables shared by every module. Change values here, not inside module code.
const hasLocation = typeof location !== 'undefined';

export const CONFIG = {
  world: { sx: 256, sy: 80, sz: 256, chunk: 16, sea: 26 },
  player: {
    eye: 1.62, height: 1.8, halfWidth: 0.3,
    walk: 4.3, sprint: 6.2, sneak: 1.7, jump: 8.6, gravity: 26, sprintTapMs: 300,
    reach: 5.5, maxHealth: 20, regenDelay: 5, regenEvery: 3,
  },
  day: { length: 450, start: 0.3 },      // 5 min of day + 2.5 min of night; start = time-of-day fraction at a new world
  render: { pixelRatioMax: 1.25, viewChunks: 7, paint: [9, 23], sketch: [40, 88], fov: 70 },
  mobs: { hostileCap: 10, passiveCap: 24, despawnDistance: 80 },
  combat: { attackCooldown: 0.4, reach: 3.5, knockback: 6 },
  save: { key: 'lantern-hour-save-v1', autosaveSeconds: 30 },
  debug: hasLocation && (new URLSearchParams(location.search).has('debug') || location.hash === '#debug'),
};
