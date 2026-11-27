// Lane R entry point: createRenderer(game, canvas). The look is prototypes/memory-walk.html: the world is
// painted in watercolour where you are and where you have been, a pencil sketch farther out, blank paper at
// the edges. This file owns the scene, cameras, lights and shadows, the time-of-day palette, and the frame:
// world into a multisampled target, the hand on top, then the paper post pass to the screen.
// Story mode adds the colour level (setColorLevel, colour.js): at 0 even your surroundings are a pencil
// sketch and the sky a grey wash, while memory-map stamps still paint; at 1 the normal look.
import * as THREE from 'three';
import { BLOCKS } from '../world/blocks.js';
import { palette, syncOutlineMaterials } from './shared.js';
import { createMemoryUniforms, createMemoryMaterial } from './materials.js';
import { createChunks } from './chunks.js';
import { createSky } from './sky.js';
import { createPost } from './post.js';
import { createPaletteState, samplePalette, DARK_PAPER, CHALK } from './palette.js';
import { createMemoryMap } from './memoryMap.js';
import { createEffects } from './effects.js';
import { createGlow } from './glow.js';
import { createColourLevel, paintAround } from './colour.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WARM = new THREE.Color('#ffb45e');
const SHADOW_HALF = 42, SHADOW_MAP = 2048;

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
  const rt = new THREE.WebGLRenderTarget(4, 4, { samples: 4 });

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
  const post = createPost(rt.texture, memU.uTime, reduceMotion);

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
  const glow = createGlow(scene, chunks, light);

  // ---------------------------------------------------------------- time-of-day palette
  const P = createPaletteState();
  const sunDir = new THREE.Vector3(0, 1, 0);
  let shadowK = 1, cssKey = '';
  const rootStyle = typeof document !== 'undefined' ? document.documentElement.style : null;
  function applyPalette() {
    samplePalette(game.time.look(), P);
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
      const pr = [P.paper.x, P.paper.y, P.paper.z].map(v => Math.round(v * 255)), kr = [P.ink.x, P.ink.y, P.ink.z].map(v => Math.round(v * 255));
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
  const stats = { createMs: 0, firstRenderMs: 0, updateMs: 0, gpuMs: 0, gpuLast: 0, gpuFrames: 0, calls: 0, triangles: 0, chunks: chunks.stats };
  let clock = 0, camDark = 0;
  const tmpP = new THREE.Vector3();

  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    gl.setSize(w, h, false);
    const pw = Math.max(1, Math.floor(w * dpr)), ph = Math.max(1, Math.floor(h * dpr));
    rt.setSize(pw, ph);
    post.uniforms.uRes.value.set(pw, ph);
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
    applyPalette();
    const outdoors = !me || game.light.getSky(Math.floor(me.body.pos.x), Math.floor(me.body.pos.y + 1.6), Math.floor(me.body.pos.z)) >= 10;
    if (memory.update(dt, me && !me.dead ? me.body.pos : null, outdoors, around.strength, around.radius)) memTex.needsUpdate = true;
    chunks.update(camera, game.mode === 'play' ? 6 : 10);
    effects.update(dt);
    sky.mesh.position.copy(camera.position);
    placeShadow(me ? tmpP.set(me.body.pos.x, me.body.pos.y, me.body.pos.z) : camera.position);
    gl.shadowMap.autoUpdate = shadowK > 0.001;
    glow.update(dt, camera.position, P.lamp);
    // underground (out of the sky's reach, torch or not) the paper itself is indigo: the edges of vision
    // and the far, unlit parts of the cave fade to it instead of to daylight paper
    const dk = light.skyDarkAt(camera.position.x, camera.position.y, camera.position.z);
    camDark += (dk - camDark) * Math.min(1, dt * 3);
    post.uniforms.uPaper.value.copy(palette.paper).lerp(DARK_PAPER, camDark);
    memU.uCamDark.value = camDark;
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
    gl.setRenderTarget(rt);
    gl.render(scene, camera);
    stats.calls = gl.info.render.calls;
    stats.triangles = gl.info.render.triangles;
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(handScene, handCamera);
    gl.autoClear = true;
    gl.setRenderTarget(null);
    gl.render(post.scene, post.camera);
    if (queryOpen) { ctx.endQuery(timer.TIME_ELAPSED_EXT); queryOpen = false; }
    if (!rendered) { rendered = true; stats.firstRenderMs = performance.now() - tFirst; }
  }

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
  if (gl.compileAsync) gl.compileAsync(scene, camera).catch(() => {});
  stats.createMs = performance.now() - tCreate;

  return {
    scene, camera, handScene, handCamera, gl, stats, chunks,
    resize, update, render, onBlockChanged, project, lightAt, setPixelRatio, setColorLevel, paintAt,
    get colorLevel() { return colour.value; },
    effects: { burst: effects.burst, setBreaking: effects.setBreaking, popBlock: effects.popBlock, setHighlight: effects.setHighlight },
    memory: { stamp: memory.stamp, toBytes: memory.toBytes, fromBytes: b => { memory.fromBytes(b); memTex.needsUpdate = true; }, at: memory.at },
    sunDirection: sunDir,
  };
}
