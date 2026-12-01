// The shared world in node (relay/server.js starts it): what a browser gives the game for free and node does
// not. The game's modules import three.js by the bare name 'three', which a page's import map resolves; here a
// resolve hook points it at the vendored copy (the creatures' module imports it, though nothing is drawn).
// host.js keeps a room code in localStorage, which node has only behind a flag, so a small in-memory one
// stands in. The world's save goes to a file (fileStorage).
//
//   const { startWorld } = await import('../server/node.js');
//   const world = await startWorld({ relay, dir, pvp, log })      // relay: createRelay's result
import * as nodeModule from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const THREE_URL = new URL('../vendor/three.module.js', import.meta.url).href;
if (typeof nodeModule.registerHooks === 'function') {
  nodeModule.registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: THREE_URL, shortCircuit: true } : next(spec, ctx)) });
} else {
  nodeModule.register('data:text/javascript,' + encodeURIComponent(
    `export const resolve = (s, c, n) => (s === 'three' ? { url: ${JSON.stringify(THREE_URL)}, shortCircuit: true } : n(s, c));`));
}

// (Node's own is a getter that only warns without --localstorage-file: look at it without calling it.)
const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
if (!had || had.get || had.value == null) {
  const m = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, writable: true,
    value: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear() },
  });
}

// localStorage's three methods over files in `dir`, one file per key (<key>.json). A write goes to a
// temporary file first and is renamed over the old one, so a crash mid-write never leaves half a save.
export function fileStorage(dir) {
  const file = key => path.join(dir, String(key).replace(/[^\w.-]/g, '_') + '.json');
  return {
    dir,
    getItem(key) { try { return fs.readFileSync(file(key), 'utf8'); } catch (e) { return null; } },
    setItem(key, value) {
      fs.mkdirSync(dir, { recursive: true });
      const to = file(key), tmp = to + '.' + process.pid + '.tmp';
      fs.writeFileSync(tmp, String(value));
      fs.renameSync(tmp, to);
    },
    removeItem(key) { try { fs.unlinkSync(file(key)); } catch (e) { /* not there */ } },
  };
}

export async function loadWorld() { return import('./world.js'); }

export async function startWorld({ relay, dir, pvp = false, log = console.log, saveEvery = 30 } = {}) {
  const { createWorld } = await loadWorld();
  const world = createWorld({ relay: relay.local, storage: dir ? fileStorage(dir) : null, pvp, log, saveEvery });
  await world.ready;
  return world;
}
