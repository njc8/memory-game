// Lane R entry point: createRenderer(game, canvas). The look is prototypes/memory-walk.html: the world is
// painted in watercolour where you are and where you have been, a pencil sketch farther out, blank paper at
// the edges. This file owns the scene, cameras, lights and shadows, the time-of-day palette, and the frame:
// world into a multisampled target, the hand on top, then the paper post pass to the screen.
// Story mode adds the colour level (setColorLevel, colour.js): at 0 even your surroundings are a pencil
// sketch and the sky a grey wash, while memory-map stamps still paint; at 1 the normal look.
// Story mode also has layers (setLayer): 'game' draws the island as above; 'office' draws only officeScene
// (lane O fills it) with the office's own copy of the memory material: no paint, no sky, a grey paper that
// turns charcoal away from the lamp and the monitor, emitting things (the lamp, the screen, the props of the
// interruptions) painted and glowing. setReveal(v) draws the island around the office as its walls peel
// away (the ending); the paper post pass applies to both layers.
// The office can be haunted (lane H, src/office/haunt.js): setOfficePaint(map) gives its materials a memory
// map of their own (render/officePaint.js), so colour stamped onto the room paints its carpet, desks and
// walls; islandView draws the island, live, from where the island player stands into a small texture for
// the office's screens.
import * as THREE from 'three';
import { BLOCKS } from '../world/blocks.js';
import { palette, syncOutlineMaterials } from './shared.js';
import { createMemoryUniforms, createMemoryMaterial } from './materials.js';
import { createChunks } from './chunks.js';
import { createSky } from './sky.js';
import { createPost } from './post.js';
import { createPaletteState, samplePalette, createPage, DARK_PAPER, CHALK } from './palette.js';
import { createMemoryMap } from './memoryMap.js';
import { createEffects } from './effects.js';
import { createSketch } from './sketch.js';
import { createGlow } from './glow.js';
import { createColourLevel, paintAround } from './colour.js';
import { createMsaa } from './msaa.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WARM = new THREE.Color('#ffb45e');
const SHADOW_HALF = 42, SHADOW_MAP = 2048;
const MEM_TOP_OFF = [1e9, 2e9];      // materials.js's own default for uMemTop: no top to the map's paint
const srgbVec = h => new THREE.Vector3(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);
// The office's look (sRGB): lamp-lit sketch paper and graphite, charcoal paper and chalk where the light
// does not reach, a soft neutral daylight only for painted things, and the strength of their glow.
export const OFFICE_LOOK = {
  paper: srgbVec('#c4c1b9'), ink: srgbVec('#2c2b29'), darkPaper: srgbVec('#202022'), chalk: srgbVec('#8b8984'),
  // block light is the room's only light, so it counts several times over: only the far side of the room
  // falls into shade (hatching), the lamp's pool stays clean paper
  blockLight: new THREE.Color(0.96, 0.94, 0.9).multiplyScalar(6), hemiSky: new THREE.Color('#f4f1ea'), hemiGround: new THREE.Color('#9a968e'), hemiI: 1.5,
  emitI: 0.25, shadowTint: new THREE.Vector3(0.8, 0.8, 0.82),
  // what the haunt has painted onto the room keeps its colour when the lights are gone (materials.js uMemLit)
  memLit: 1,
};

export function createRenderer(game, canvas) {
  const tCreate = performance.now();
  const { config, world } = game;
  const R = config.render;
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  if (!gl.capabilities.isWebGL2) { gl.dispose(); throw new Error('the memory renderer needs WebGL 2'); }
  let dpr = Math.min(window.devicePixelRatio || 1, R.pixelRatioMax);
  gl.setPixelRatio(dpr);
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(R.fov, 1, 0.05, 600);
  camera.rotation.order = 'YXZ';
  const handScene = new THREE.Scene();
  const handCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
  // the world and the hand are drawn into one multisampled target, resolved once a frame (msaa.js)
  const msaa = createMsaa(gl, 4);

  // ---------------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 220 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);

  // ---------------------------------------------------------------- materials, memory map, sky, post
  const memU = createMemoryUniforms(config);
  memU.uDarkPaper.value.copy(DARK_PAPER);
  memU.uChalk.value.copy(CHALK);
  const mats = { solid: createMemoryMaterial(memU, 'solid'), water: createMemoryMaterial(memU, 'water'), glass: createMemoryMaterial(memU, 'glass') };
  const memory = createMemoryMap(world);
  const memTex = new THREE.DataTexture(memory.bytes, memory.width, memory.depth, THREE.RedFormat, THREE.UnsignedByteType);
  memTex.magFilter = memTex.minFilter = THREE.LinearFilter;
  memTex.needsUpdate = true;
  memU.uMem.value = memTex;
  const sky = createSky(palette.paper, memU.uTime);
  scene.add(sky.mesh);
  const post = createPost(msaa.texture, memU.uTime, reduceMotion);

  // ---------------------------------------------------------------- the office layer (story mode)
  // Its own uniforms (the same shader code as the island's materials): no paint around the camera, no
  // memory map, the office's paper and ink, the dark rule always on (the room has no sky).
  const officeScene = new THREE.Scene();
  const officeU = createMemoryUniforms(config);
  const L0 = OFFICE_LOOK;
  Object.assign(officeU, {
    uPaper: { value: L0.paper.clone() }, uInk: { value: L0.ink.clone() }, uDarkPaper: { value: L0.darkPaper.clone() }, uChalk: { value: L0.chalk.clone() },
    uExposure: { value: 1 }, uTime: memU.uTime, uColour: { value: new THREE.Vector2(0, 1) }, uCamDark: { value: 1 }, uNight: { value: 0 },
    uShadowK: { value: 0 }, uLamp: { value: 1 }, uEmitI: { value: L0.emitI }, uBlockLight: { value: L0.blockLight.clone() }, uShadowTint: { value: L0.shadowTint.clone() },
    uMemLit: { value: L0.memLit },
  });
  const blank = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  blank.needsUpdate = true;
  officeU.uMem = { value: blank };
  const officeMats = { solid: createMemoryMaterial(officeU, 'solid'), water: createMemoryMaterial(officeU, 'water'), glass: createMemoryMaterial(officeU, 'glass') };
  officeScene.add(new THREE.HemisphereLight(L0.hemiSky, L0.hemiGround, L0.hemiI));
  // what shows where nothing is drawn (never, in a closed room): the charcoal paper, as stored in the target
  const officeClear = new THREE.Color().setRGB(L0.darkPaper.x, L0.darkPaper.y, L0.darkPaper.z, THREE.LinearSRGBColorSpace);
  officeScene.background = officeClear;
  let layer = 'game', reveal = 0, islandWarm = false;
  const revealK = () => smooth(0.02, 0.6, reveal);

  // The office's own memory map (render/officePaint.js). The shader looks a map up at vWorld.xz / uWorld
  // with no origin, so the office's is a torus: it repeats every `period` blocks, and the room with its
  // margin fits inside one period. Returns the texture (set needsUpdate when map.update() says so).
  // opts.top: [y0, y1], the island heights between which the map's paint fades out on the way up (the
  // carpet, the desks and the lower walls take paint; the upper walls and the ceiling never do).
  function setOfficePaint(map, opts = {}) {
    if (officeU.uMem.value !== blank) officeU.uMem.value.dispose();
    const top = Array.isArray(opts.top) && Number.isFinite(opts.top[0]) && opts.top[1] > opts.top[0] ? opts.top : MEM_TOP_OFF;
    officeU.uMemTop.value.set(top[0], top[1]);
    if (!map || !map.bytes || !map.period) { officeU.uMem.value = blank; return null; }
    const t = new THREE.DataTexture(map.bytes, map.width, map.depth, THREE.RedFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    officeU.uMem.value = t;
    officeU.uWorld.value.set(map.period.x, map.period.z);
    return t;
  }

  // The island, live, for the office's screens: what the game layer draws (the world, the sky, creatures),
  // from the island player's eye (or an eye it is given), into a small target every other frame while it
  // is switched on and the office is what you see. Its texture holds finished display colours (tone-mapped and sRGB-encoded by the
  // island's own materials), so whoever shows it draws it as it is: unlit, no displayOut().
  const VIEW = { w: 640, h: 400 };
  const viewRT = new THREE.WebGLRenderTarget(VIEW.w, VIEW.h, { samples: 4 });
  viewRT.texture.generateMipmaps = true;                 // the far monitors show it small
  viewRT.texture.minFilter = THREE.LinearMipmapLinearFilter;
  viewRT.texture.name = 'island-view';
  gl.properties.get(viewRT).__ignoreDepthValues = true;   // three resolves its colour only: its depth is never read
  const viewCam = new THREE.PerspectiveCamera(R.fov, VIEW.w / VIEW.h, 0.05, 600);
  viewCam.rotation.order = 'YXZ';
  const viewStats = { ms: 0, maxMs: 0, calls: 0, triangles: 0, frames: 0 };
  let viewOn = false, viewTick = 0, viewShadowAt = -9, viewBuilt = -1, viewDark = 0, viewPose = null;

  // ---------------------------------------------------------------- light at a point
  let cs = 0, cb = 0, cb16 = 0;
  function sample(x, y, z) {
    const L = game.light, ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    let s = L.getSky(ix, iy, iz), b = L.getBlock(ix, iy, iz);
    const blk = BLOCKS[world.get(ix, iy, iz)];
    if (blk && blk.lightBlock) { s = Math.max(s, L.getSky(ix, iy + 1, iz)); b = Math.max(b, L.getBlock(ix, iy + 1, iz)); }
    cs = Math.pow(s / 15, 1.4); cb = Math.pow(b / 15, 1.5); cb16 = Math.pow(b / 15, 1.6);
  }
  const light = {
    // how dark a spot is regardless of the hour: 1 = beyond the reach of sky and lamps (the shader's rule)
    darkAt(x, y, z) { sample(x, y, z); return 1 - smooth(0.03, 0.5, Math.max(cs, cb16)); },
    // how far the sky is from a spot: 1 = no sky light at all (lamps there glow as at night)
    skyDarkAt(x, y, z) { sample(x, y, z); return 1 - smooth(0.03, 0.5, cs); },
    // how lit a spot is regardless of the hour, never below a dim floor
    caveAt(x, y, z) { sample(x, y, z); return Math.max(0.15, Math.max(cs, cb)); },
  };
  function lightAt(x, y, z) {
    sample(x, y, z);
    const day = 1 - 0.45 * palette.night;
    return Math.min(1, Math.max(0.12, Math.max(cs * day, cb)));
  }

  // ---------------------------------------------------------------- chunks, effects, glow
  // ---------------------------------------------------------------- colour level
  const colour = createColourLevel(1);
  const around = paintAround(1);
  // How painted a spot looks right now (0 sketch, 1 watercolour): the paint around the camera at the current
  // colour level, or the memory map. The shader's rule without its noise, for effects and creatures.
  function paintAt(x, y, z) {
    const d = Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);
    const near = around.strength * (1 - smooth(R.paint[0] * around.radius, R.paint[1] * around.radius, d));
    return Math.max(near, memory.at(x, z));
  }

  const chunks = createChunks(game, scene, mats);
  const effects = createEffects(game, scene, mats, chunks, light, paintAt);
  // the old house's missing blocks, sketched in pencil where they belong (story mode's chapter 3: game.sketch)
  const sketch = createSketch(THREE, game, scene, light, { ink: palette.ink, paper: palette.paper, chalk: CHALK, res: post.uniforms.uRes.value, night: () => palette.night, reduceMotion });
  const glow = createGlow(scene, chunks, light);

  // ---------------------------------------------------------------- time-of-day palette
  const P = createPaletteState();
  const page = createPage();
  const sunDir = new THREE.Vector3(0, 1, 0);
  let shadowK = 1, cssKey = '';
  const rootStyle = typeof document !== 'undefined' ? document.documentElement.style : null;
  function applyPalette(dt) {
    const look = game.time.look();
    samplePalette(look, P);
    game.time.sunDirection(sunDir);
    sunDir.normalize();
    palette.paper.copy(P.paper);
    palette.ink.copy(P.ink);
    palette.inkColor.setRGB(P.ink.x, P.ink.y, P.ink.z, THREE.SRGBColorSpace);
    palette.exposure.value = P.exp;
    palette.night = P.night;
    syncOutlineMaterials();
    memU.uShadowTint.value.copy(P.tint);
    memU.uNight.value = P.night;
    // below full colour the sky's watercolour greys out with the world: flat office light
    const grey = (1 - colour.value) * 0.85;
    if (grey > 0) { greyOut(P.wash, grey); greyOut(P.sunWash, grey); }
    sky.uniforms.uWash.value.copy(P.wash);
    sky.uniforms.uSunWash.value.copy(P.sunWash);
    sky.uniforms.uDisk.value.copy(P.disk);
    sky.uniforms.uSunDir.value.copy(sunDir);
    sky.uniforms.uNight.value = P.night;
    // the sun (or moon) fades out as it reaches the horizon, and its shadow a little before, so the
    // hand-over from sun to moon never streaks or flips the shadows
    sun.color.copy(P.sun);
    sun.intensity = P.sunI * smooth(0.085, 0.2, sunDir.y);
    shadowK = smooth(0.1, 0.22, sunDir.y);
    memU.uShadowK.value = shadowK;
    hemi.color.copy(P.hs); hemi.groundColor.copy(P.hg); hemi.intensity = P.hI;
    memU.uBlockLight.value.copy(WARM);
    memU.uLamp.value = P.lamp;
    memU.uEmitI.value = 0.6 + 2.6 * P.lamp;
    if (rootStyle) {
      // the page's paper and ink follow the world's, except that they never pass through dusk's shared grey
      // (palette.js createPage); in the office they are the office's (grey paper, graphite), back to the
      // island's as its walls peel away
      const { paper: pp, ink: pk } = page.update(look, dt);
      const ok = layer === 'office' ? 1 - revealK() : 0;
      const mixK = (a, b) => Math.round((a + (b - a) * ok) * 255);
      const pr = [mixK(pp.x, L0.paper.x), mixK(pp.y, L0.paper.y), mixK(pp.z, L0.paper.z)];
      const kr = [mixK(pk.x, L0.ink.x), mixK(pk.y, L0.ink.y), mixK(pk.z, L0.ink.z)];
      const key = pr.join() + '|' + kr.join();
      if (key !== cssKey) {
        cssKey = key;
        rootStyle.setProperty('--paper', 'rgb(' + pr.join(', ') + ')');
        rootStyle.setProperty('--ink', 'rgb(' + kr.join(', ') + ')');
        rootStyle.setProperty('--paper-rgb', pr.join(', '));
        rootStyle.setProperty('--ink-rgb', kr.join(', '));
      }
    }
  }

  function greyOut(v, k) { const l = 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z; v.x += (l - v.x) * k; v.y += (l - v.y) * k; v.z += (l - v.z) * k; }

  // ---------------------------------------------------------------- shadows follow the player
  // The shadow camera moves in whole shadow-map texels (in the light's own frame) so edges never shimmer.
  const UP = new THREE.Vector3(0, 1, 0), lx = new THREE.Vector3(), ly = new THREE.Vector3(), centre = new THREE.Vector3();
  const texel = (2 * SHADOW_HALF) / SHADOW_MAP;
  function placeShadow(p) {
    lx.crossVectors(UP, sunDir).normalize();
    ly.crossVectors(sunDir, lx);
    const a = Math.round(p.dot(lx) / texel) * texel, b = Math.round(p.dot(ly) / texel) * texel, c = p.dot(sunDir);
    centre.copy(lx).multiplyScalar(a).addScaledVector(ly, b).addScaledVector(sunDir, c);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDir, 100);
    sun.target.updateMatrixWorld();
  }

  // ---------------------------------------------------------------- boot: first view and first memories
  const me = game.localPlayer, eye = config.player.eye;
  if (me) {
    camera.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z);
    camera.rotation.set(me.pitch || 0, me.yaw || 0, 0);
  } else camera.position.set(world.spawn.x, world.spawn.y + eye, world.spawn.z);
  camera.updateMatrixWorld();
  for (const key of world.notes.keys()) {
    const [x, , z] = key.split(',').map(Number);
    memory.stamp(x + 0.5, z + 0.5, 4.5, 0.7, true);
  }
  // the first thing the spawn looks at (the cabin from the first night) starts out remembered, when the spawn
  // stands under open sky. A spawn under a roof (the story's desk inside the cabin) starts as a sketch: the
  // flat map would paint straight through the walls, and the story paints its own way out.
  {
    const s = world.spawn, yaw = s.yaw || 0;
    const roofed = world.topY(Math.floor(s.x), Math.floor(s.z)) > Math.floor(s.y) + 1;
    if (!roofed) memory.stamp(s.x - Math.sin(yaw) * 8, s.z - Math.cos(yaw) * 8, 9.5, 0.9, true);
  }
  applyPalette();
  chunks.warm(camera.position.x, camera.position.z, 2);

  if (game.bus) {
    game.bus.on('block:placed', e => memory.stamp(e.x + 0.5, e.z + 0.5, 2.6, 1, true));
    game.bus.on('note:changed', e => { if (e.text) memory.stamp(e.x + 0.5, e.z + 0.5, 4.5, 0.7, true); });
  }

  // ---------------------------------------------------------------- GPU timing (debug only, when available)
  const ctx = gl.getContext();
  const timer = config.debug ? ctx.getExtension('EXT_disjoint_timer_query_webgl2') : null;
  let query = null, queryOpen = false;

  // ---------------------------------------------------------------- frame
  const stats = { createMs: 0, firstRenderMs: 0, updateMs: 0, gpuMs: 0, gpuLast: 0, gpuFrames: 0, calls: 0, triangles: 0, chunks: chunks.stats, view: viewStats, sketch: sketch.stats };
  let clock = 0, camDark = 0;
  const tmpP = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    gl.setSize(w, h, false);
    const pw = Math.max(1, Math.floor(w * dpr)), ph = Math.max(1, Math.floor(h * dpr));
    msaa.setSize(pw, ph);
    post.setSize(gl, pw, ph);
    camera.aspect = handCamera.aspect = w / h;
    camera.updateProjectionMatrix();
    handCamera.updateProjectionMatrix();
  }

  function update(dt) {
    const t0 = performance.now();
    clock += dt;
    memU.uTime.value = clock;
    paintAround(colour.update(dt), around);
    memU.uColour.value.set(around.strength, around.radius);
    applyPalette(dt);
    // the office layer draws the island only while the walls peel away (setReveal); the island's trail
    // is painted only while you play in it
    const office = layer === 'office', island = !office || reveal > 0;
    if (!office) {
      const outdoors = !me || game.light.getSky(Math.floor(me.body.pos.x), Math.floor(me.body.pos.y + 1.6), Math.floor(me.body.pos.z)) >= 10;
      if (memory.update(dt, me && !me.dead ? me.body.pos : null, outdoors, around.strength, around.radius)) memTex.needsUpdate = true;
    }
    // At the desk the island is seen (if at all) on the screens, from where the island player stands: the
    // columns round them are kept built there (a little each frame, so the first live view and the first
    // dive find the island already drawn), and while the view is on, the shadows follow them. As the walls
    // peel the island is drawn round the office too; then its columns and shadows follow your own eyes.
    const atDesk = office && !island && !!me, viewing = office && viewOn && !!me;
    if (atDesk || viewing) {
      // from the island player's eye, or from the eye the view was given (islandView.set(on, pose))
      if (viewPose) { viewCam.position.set(viewPose.x, viewPose.y, viewPose.z); viewCam.rotation.set(viewPose.pitch, viewPose.yaw, 0); }
      else { viewCam.position.set(me.body.pos.x, me.body.pos.y + eye, me.body.pos.z); viewCam.rotation.set(me.pitch || 0, me.yaw || 0, 0); }
      viewCam.updateMatrixWorld();
    }
    if (island || islandWarm) chunks.update(camera, game.mode === 'play' ? 6 : 10);
    else if (atDesk) chunks.update(viewCam, viewing ? 4 : 2);
    if (island) {
      effects.update(dt);
      sketch.update(clock);
      glow.update(dt, camera.position, P.lamp);
    }
    sky.mesh.position.copy(camera.position);
    placeShadow(viewing && atDesk && viewPose ? viewCam.position : me && (!office || (viewing && atDesk)) ? tmpP.set(me.body.pos.x, me.body.pos.y, me.body.pos.z) : camera.position);
    gl.shadowMap.autoUpdate = island && shadowK > 0.001;
    // the island stands still while you are at the desk, so its shadows are drawn again only when more of
    // it has been built, and once a second besides
    if (viewing && atDesk && shadowK > 0.001 && (chunks.stats.built !== viewBuilt || clock - viewShadowAt > 1)) {
      viewBuilt = chunks.stats.built; viewShadowAt = clock;
      gl.shadowMap.needsUpdate = true;
    }
    // underground (out of the sky's reach, torch or not) the paper itself is indigo: the edges of vision
    // and the far, unlit parts of the cave fade to it instead of to daylight paper
    if (island) {
      const dk = light.skyDarkAt(camera.position.x, camera.position.y, camera.position.z);
      camDark += (dk - camDark) * Math.min(1, dt * 3);
    }
    // ... and the same for the eye the screens look through, which may stand in a cave while you sit in
    // the open (its pass swaps this in)
    if (viewing) viewDark += (light.skyDarkAt(viewCam.position.x, viewCam.position.y, viewCam.position.z) - viewDark) * Math.min(1, dt * 3);
    post.uniforms.uPaper.value.copy(palette.paper).lerp(DARK_PAPER, camDark);
    memU.uCamDark.value = camDark;
    if (office) post.uniforms.uPaper.value.lerpVectors(L0.darkPaper, post.uniforms.uPaper.value, revealK());
    stats.updateMs = performance.now() - t0;
  }

  let rendered = false;
  function render() {
    const tFirst = rendered ? 0 : performance.now();
    if (timer && !queryOpen) {
      if (query) {
        const ready = ctx.getQueryParameter(query, ctx.QUERY_RESULT_AVAILABLE), disjoint = ctx.getParameter(timer.GPU_DISJOINT_EXT);
        if (ready) {
          if (!disjoint) { stats.gpuLast = ctx.getQueryParameter(query, ctx.QUERY_RESULT) / 1e6; stats.gpuMs = stats.gpuMs * 0.9 + stats.gpuLast * 0.1; stats.gpuFrames++; }
          ctx.deleteQuery(query); query = null;
        }
      }
      if (!query) { query = ctx.createQuery(); ctx.beginQuery(timer.TIME_ELAPSED_EXT, query); queryOpen = true; }
    }
    if (layer === 'office' && viewOn && me && (viewTick++ & 1) === 0) renderView();
    gl.setRenderTarget(msaa.target);
    if (layer === 'office') {
      // the island first when it shows around the peeling office, then the office over it, depth kept
      // (a Color background would clear the target even with autoClear off)
      let calls = 0, tris = 0;
      if (reveal > 0) {
        gl.render(scene, camera);
        calls = gl.info.render.calls; tris = gl.info.render.triangles;
        officeScene.background = null;
        gl.autoClear = false;
      }
      gl.render(officeScene, camera);
      gl.autoClear = true;
      officeScene.background = officeClear;
      stats.calls = calls + gl.info.render.calls;
      stats.triangles = tris + gl.info.render.triangles;
    } else {
      gl.render(scene, camera);
      stats.calls = gl.info.render.calls;
      stats.triangles = gl.info.render.triangles;
      gl.autoClear = false;
      gl.clearDepth();
      gl.render(handScene, handCamera);
      gl.autoClear = true;
    }
    msaa.resolve();
    gl.setRenderTarget(null);
    gl.render(post.scene, post.camera);
    if (queryOpen) { ctx.endQuery(timer.TIME_ELAPSED_EXT); queryOpen = false; }
    if (!rendered) { rendered = true; stats.firstRenderMs = performance.now() - tFirst; }
  }

  // The island from the island player's eye into the view target (see islandView above). For this pass the
  // sky dome moves to that eye and the "dark" the island's materials read is that eye's; the shadow map is
  // drawn only when update() asked for it (never a second time in a frame that draws the island itself).
  function renderView() {
    const t0 = performance.now(), auto = gl.shadowMap.autoUpdate, dark = memU.uCamDark.value;
    sky.mesh.position.copy(viewCam.position);
    memU.uCamDark.value = viewDark;
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(viewRT);
    gl.render(scene, viewCam);
    gl.shadowMap.autoUpdate = auto;
    memU.uCamDark.value = dark;
    sky.mesh.position.copy(camera.position);
    const ms = performance.now() - t0;
    viewStats.calls = gl.info.render.calls; viewStats.triangles = gl.info.render.triangles;
    viewStats.ms = viewStats.frames ? viewStats.ms * 0.9 + ms * 0.1 : ms;
    if (viewStats.frames > 2 && ms > viewStats.maxMs) viewStats.maxMs = ms;     // the first frames compile and upload
    viewStats.frames++;
  }
  const islandView = {
    texture: viewRT.texture, camera: viewCam, stats: viewStats, width: VIEW.w, height: VIEW.h,
    get on() { return viewOn; },
    get pose() { return viewPose; },
    // on: draw it; pose (optional) {x, y, z, yaw, pitch}: an eye in island coordinates to draw it from
    // instead of the island player's (yaw and pitch as the camera's; pitch 0 when left out)
    set(on, pose) {
      const was = viewOn, had = viewPose;
      viewOn = !!on;
      viewPose = pose && [pose.x, pose.y, pose.z, pose.yaw].every(Number.isFinite) ? { x: pose.x, y: pose.y, z: pose.z, yaw: pose.yaw, pitch: Number.isFinite(pose.pitch) ? pose.pitch : 0 } : null;
      const moved = !had !== !viewPose || (!!had && !!viewPose && (had.x !== viewPose.x || had.y !== viewPose.y || had.z !== viewPose.z));
      if (viewOn && (!was || moved)) { viewShadowAt = -9; viewTick = 0; }               // a new eye: shadows for it now
      return viewOn;
    },
  };

  // Render resolution as a multiple of CSS pixels (a quality setting; tests use it to emulate a Retina screen).
  function setPixelRatio(r) { dpr = r; gl.setPixelRatio(r); resize(); }

  function onBlockChanged(x, y, z, lightChunkKeys) { chunks.markDirty(x, y, z, lightChunkKeys); }

  // Story mode: how much of the world you see in colour, 0..1 (default 1). Eases over 2 s; jumps when
  // opts.instant is set or when nothing has been drawn yet (boot, loading a save), so the title never
  // shows colour draining away.
  function setColorLevel(v, opts) {
    const ok = colour.set(v, !!(opts && opts.instant) || !rendered);
    if (ok && colour.value === colour.target) { paintAround(colour.value, around); memU.uColour.value.set(around.strength, around.radius); }
    return ok;
  }

  function project(v) {
    tmpP.copy(v).project(camera);
    return { x: (tmpP.x * 0.5 + 0.5) * canvas.clientWidth, y: (-tmpP.y * 0.5 + 0.5) * canvas.clientHeight, visible: tmpP.z > -1 && tmpP.z < 1 };
  }

  // start compiling the world's shaders now, in parallel where the browser allows, so the first frame
  // (the title screen) does not wait on them
  // (the sketch's own small program with them: three compiles only what is shown, so it is shown for the call)
  sketch.mesh.visible = true;
  if (gl.compileAsync) gl.compileAsync(scene, camera).catch(() => {});
  sketch.mesh.visible = false;
  stats.createMs = performance.now() - tCreate;

  // Story mode's layers: 'office' draws only officeScene in the office's look; 'game' the island.
  function setLayer(l) {
    if (l !== 'office' && l !== 'game') return false;
    layer = l;
    return true;
  }
  // 0..1: the island drawn around the office as its walls peel away (lane O's props.peel). The first
  // reveal builds any of the island's nearest columns still missing at once, so nothing pops in behind the
  // first wall to go; prepareReveal() (the ending is coming) builds them a few per frame beforehand.
  function setReveal(v) {
    const r = Math.min(1, Math.max(0, Number(v) || 0));
    if (r > 0 && reveal === 0) {
      const cs = world.chunk, pcx = Math.floor(camera.position.x / cs), pcz = Math.floor(camera.position.z / cs);
      let missing = false;
      for (let dz = -2; dz <= 2 && !missing; dz++) for (let dx = -2; dx <= 2; dx++) {
        const cx = pcx + dx, cz = pcz + dz;
        if (dx * dx + dz * dz > 6.25 || cx < 0 || cz < 0 || cx >= world.cx || cz >= world.cz) continue;
        const e = chunks.entries.get(world.chunkKey(cx, cz));
        if (!e || e.dirty) { missing = true; break; }
      }
      if (missing) chunks.warm(camera.position.x, camera.position.z, 2);
    }
    reveal = r;
  }
  function prepareReveal(on = true) { islandWarm = !!on; }

  return {
    scene, camera, handScene, handCamera, gl, stats, chunks,
    resize, update, render, onBlockChanged, project, lightAt, setPixelRatio, setColorLevel, paintAt,
    setLayer, setReveal, prepareReveal, officeScene, officeMaterials: officeMats, officeUniforms: officeU, materials: mats, officeLook: OFFICE_LOOK,
    setOfficePaint, islandView,
    get layer() { return layer; },
    get reveal() { return reveal; },
    get colorLevel() { return colour.value; },
    // the highlight box round the targeted block; a sketched cell under it is drawn firmer, so the box reads on top
    effects: { burst: effects.burst, setBreaking: effects.setBreaking, popBlock: effects.popBlock, setHighlight: t => { sketch.mark(t); effects.setHighlight(t); } },
    sketch,
    memory: {
      stamp: memory.stamp, toBytes: memory.toBytes, fromBytes: b => { memory.fromBytes(b); memTex.needsUpdate = true; }, at: memory.at,
      // back to pencil in a soft-edged disc, permanent stamps included (a blot bursting); true if anything went
      erase: (x, z, r) => { const any = memory.erase(x, z, r); if (any) memTex.needsUpdate = true; return any; },
    },
    sunDirection: sunDir,
  };
}
