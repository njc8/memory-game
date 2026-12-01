// How entities look. Every type is ONE instanced body mesh plus ONE instanced ink-outline hull, so 40
// creatures cost about 16 draw calls. Legs, heads, arms, wings and the sheep's fleece are animated in the
// vertex shader from per-instance attributes; the fragment shader adds the painted texture, the light
// tint, the red-ink hurt flash and the dawn dissolve. Soft blob shadows are one more instanced mesh.
//
// Per-instance attributes (all vec4):
//   iTint  rgb light tint, a hurt flash 0..1
//   iAnim  walk phase, walk swing (rad), head yaw, head pitch (relative to the body)
//   iMisc  dissolve 0..1, fleece 0..1, outline jitter seed, paint (1 near, 0 sketched far away)
//   iDye   rgb dye colour (fleece, scarf, mittens), w noise seed
//   iArm   arm/wing amount (lunge, flap, aim; the spider's crouch), sway phase, graze dip 0..1,
//          the spider's legs flung back 0..1
//
// Two presentation numbers come from the behaviour code (lane E2 sets them on the entity):
//   e.leap   0..1  the spider crouching before it jumps; at 1 it is in the air with its legs flung back
//   e.swell  0..1  the blot swelling and trembling before it bursts
// Unset, both creatures draw at rest. 'entity:burst' {x, y, z} on the bus throws the blot's ink splash.
import * as THREE from 'three';
import { displayOut, makeOutlineMaterial, palette, GLSL_NOISE } from '../render/shared.js';
import { MODELS } from './models.js';
import { TYPES, WOOL_HEX } from './types.js';
import { BLOCKS } from '../world/blocks.js';
import { createParticles } from './particles.js';
import { paintAround } from '../render/colour.js';

// ------------------------------------------------------------------ textures
function atlasTexture() {
  // four tiles across, two down: tile t sits at column t % 4, row floor(t / 4)
  const S = 128, c = document.createElement('canvas');
  c.width = S * 4; c.height = S * 2;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, S * 4, S * 2);
  let seed = 7;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // Draw fn(x, y) at every wrapped copy inside tile (tx, ty) so the tile repeats seamlessly.
  const tiled = (tx, ty, fn) => {
    g.save(); g.beginPath(); g.rect(tx * S, ty * S, S, S); g.clip();
    g.translate(tx * S, ty * S);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.save(); g.translate(ox, oy); fn(); g.restore(); }
    g.restore();
  };
  // 0: paper grain and soft pigment blooms
  const grain = [];
  for (let i = 0; i < 26; i++) grain.push([R() * S, R() * S, 8 + R() * 22, R() * 0.05]);
  tiled(0, 0, () => {
    for (const [x, y, r, a] of grain) { g.fillStyle = 'rgba(90,70,50,' + a.toFixed(3) + ')'; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); }
  });
  for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(80,60,40,' + (R() * 0.07).toFixed(3) + ')'; g.fillRect(R() * S, R() * S, 1, 1); }
  // 1: fleece curls
  const curls = [];
  for (let i = 0; i < 70; i++) curls.push([R() * S, R() * S, 4 + R() * 5, R() * 6.28]);
  tiled(1, 0, () => {
    g.lineWidth = 2; g.lineCap = 'round';
    for (const [x, y, r, a] of curls) {
      g.strokeStyle = 'rgba(112,90,70,0.4)';
      g.beginPath(); g.arc(x, y, r, a, a + 4.6); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.45, 0, 6.283); g.fill();
    }
  });
  // 2: charcoal hatching and scribbles
  const hatches = [];
  for (let i = 0; i < 46; i++) hatches.push([R() * S, R() * S, R() < 0.5 ? 0.75 : -0.6 + R() * 0.3, 4 + Math.floor(R() * 5), 10 + R() * 18, 0.34 + R() * 0.36]);
  tiled(2, 0, () => {
    g.lineCap = 'round';
    for (const [x, y, ang, n, len, a] of hatches) {
      g.strokeStyle = 'rgba(38,32,28,' + a.toFixed(2) + ')';
      g.lineWidth = 1.7;
      const dx = Math.cos(ang) * len, dy = Math.sin(ang) * len, px = -Math.sin(ang) * 3, py = Math.cos(ang) * 3;
      for (let k = 0; k < n; k++) {
        g.beginPath(); g.moveTo(x + px * k - dx / 2, y + py * k - dy / 2); g.lineTo(x + px * k + dx / 2 + (k % 2), y + py * k + dy / 2); g.stroke();
      }
    }
  });
  // 3: knit stitches
  tiled(3, 0, () => {
    g.lineWidth = 2;
    for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) {
      g.strokeStyle = (x / 8 + y / 8) % 2 ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.2)';
      g.beginPath(); g.moveTo(x + 1, y + 1); g.lineTo(x + 4, y + 7); g.lineTo(x + 7, y + 1); g.stroke();
    }
  });
  // 4: an ink wash: dark pigment pooled on the paper, paler where it ran thin, a wet edge here and there
  const pools = [], thin = [], edges = [];
  for (let i = 0; i < 14; i++) pools.push([R() * S, R() * S, 14 + R() * 24, 0.22 + R() * 0.26]);
  for (let i = 0; i < 9; i++) thin.push([R() * S, R() * S, 9 + R() * 17, 0.3 + R() * 0.3]);
  for (let i = 0; i < 7; i++) edges.push([R() * S, R() * S, 10 + R() * 16, R() * 6.28]);
  const blotch = (x, y, r, rgb, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(' + rgb + ',' + a.toFixed(3) + ')'); gr.addColorStop(0.55, 'rgba(' + rgb + ',' + (a * 0.7).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
  };
  g.fillStyle = 'rgba(30,26,40,0.5)'; g.fillRect(0, S, S, S);
  tiled(0, 1, () => {
    for (const [x, y, r, a] of pools) blotch(x, y, r, '18,15,26', a);
    for (const [x, y, r, a] of thin) blotch(x, y, r, '255,250,240', a);
    g.lineWidth = 1.4;
    for (const [x, y, r, a] of edges) { g.strokeStyle = 'rgba(12,10,18,0.3)'; g.beginPath(); g.arc(x, y, r, a, a + 2.4); g.stroke(); }
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

// ------------------------------------------------------------------ geometry
const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const axisOf = a => (a[0] ? 0 : a[1] ? 1 : 2);
const CORNERS = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

function buildModel(model) {
  const B = { pos: [], nrm: [], uv: [], col: [], part: [], tile: [], dye: [], idx: [] };
  const O = { pos: [], nrm: [], off: [], part: [], idx: [] };
  const col = new THREE.Color(), off = new THREE.Vector3(), sgn = new THREE.Vector3(), nrm = new THREE.Vector3(), eul = new THREE.Euler();
  let k = 0;
  for (const b of model.boxes) {
    const hs = [b.s[0] / 2, b.s[1] / 2, b.s[2] / 2], olw = b.olw ?? 1;
    if (b.rot) eul.set(b.rot[0], b.rot[1], b.rot[2]);
    col.set(b.col);
    const su0 = (k * 0.37) % 1, sv0 = (k * 0.61) % 1;
    k++;
    for (const f of FACES) {
      const ai = axisOf(f.n), ui = axisOf(f.u), vi = axisOf(f.v);
      const bb = B.pos.length / 3, ob = O.pos.length / 3;
      for (const [su, sv] of CORNERS) {
        off.set(0, 0, 0); sgn.set(0, 0, 0);
        for (let a = 0; a < 3; a++) {
          off.setComponent(a, f.n[a] * hs[ai] + su * f.u[a] * hs[ui] + sv * f.v[a] * hs[vi]);
          sgn.setComponent(a, f.n[a] + su * f.u[a] + sv * f.v[a]);
        }
        nrm.set(f.n[0], f.n[1], f.n[2]);
        if (b.rot) { off.applyEuler(eul); sgn.applyEuler(eul); nrm.applyEuler(eul); }
        const px = b.c[0] + off.x, py = b.c[1] + off.y, pz = b.c[2] + off.z;
        B.pos.push(px, py, pz); B.nrm.push(nrm.x, nrm.y, nrm.z);
        B.uv.push(su0 + (su + 1) * hs[ui] * b.dens, sv0 + (sv + 1) * hs[vi] * b.dens);
        B.col.push(col.r, col.g, col.b); B.part.push(b.p); B.tile.push(b.tile); B.dye.push(b.dye);
        if (b.ol) { O.pos.push(px, py, pz); O.nrm.push(nrm.x, nrm.y, nrm.z); O.off.push(sgn.x * olw, sgn.y * olw, sgn.z * olw); O.part.push(b.p); }
      }
      B.idx.push(bb, bb + 1, bb + 2, bb, bb + 2, bb + 3);
      if (b.ol) O.idx.push(ob, ob + 1, ob + 2, ob, ob + 2, ob + 3);
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
  body.setAttribute('normal', new THREE.Float32BufferAttribute(B.nrm, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
  body.setAttribute('color', new THREE.Float32BufferAttribute(B.col, 3));
  body.setAttribute('aPart', new THREE.Float32BufferAttribute(B.part, 1));
  body.setAttribute('aTile', new THREE.Float32BufferAttribute(B.tile, 1));
  body.setAttribute('aDye', new THREE.Float32BufferAttribute(B.dye, 1));
  body.setIndex(B.idx);
  const outline = new THREE.BufferGeometry();
  outline.setAttribute('position', new THREE.Float32BufferAttribute(O.pos, 3));
  outline.setAttribute('normal', new THREE.Float32BufferAttribute(O.nrm, 3));
  outline.setAttribute('aOff', new THREE.Float32BufferAttribute(O.off, 3));
  outline.setAttribute('aPart', new THREE.Float32BufferAttribute(O.part, 1));
  outline.setIndex(O.idx);
  return { body, outline };
}

// ------------------------------------------------------------------ shaders
const VERT_PARS = `
attribute float aPart;
attribute float aTile;
attribute float aDye;
attribute vec4 iTint;
attribute vec4 iAnim;
attribute vec4 iMisc;
attribute vec4 iDye;
attribute vec4 iArm;
#ifdef ENT_OUTLINE
attribute vec3 aOff;
uniform float uThick;
uniform float uJitter;
#endif
uniform vec3 uPivot[9];
uniform float uArmMode;
uniform float uLimp;
uniform vec4 uGait;   // the spider: hip, foot (m from the middle line), stride, lift (m); stride 0 for everyone else
uniform vec4 uLeap;   // the spider: body drop (m), knee (m from the middle line), hip height, fling (m)
uniform vec3 uSun;
varying vec4 vTint;
varying vec4 vMisc;
varying vec3 vObj;
varying vec3 vDyeC;
varying vec2 vUv2;
varying float vTile;
varying float vDyeOn;
varying float vShade;
mat3 eRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 eRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 eRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
float eHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
`;

const VERT_MAIN = `
vec3 transformed = position;
vec3 eN = normal;
#ifdef ENT_OUTLINE
  float jit = 1.0 + uJitter * (eHash(floor(position * 31.0) + iMisc.z) - 0.5);
  transformed += aOff * uThick * jit;
#endif
int part = int(aPart + 0.5);
mat3 R = mat3(1.0);
bool turned = false;
bool scuttles = uGait.z > 0.0;
if (part == 1) {
  R = eRotY(iAnim.z) * eRotX(iAnim.w); turned = true;
} else if (scuttles) {
  // set below: a spider's legs slide their feet, they do not turn about a pivot
} else if (part >= 2 && part <= 5) {
  float legOff = (part == 3 || part == 4) ? 3.14159 : 0.0;
  R = eRotX(sin(iAnim.x + legOff) * iAnim.y * (part == 3 ? 1.0 - uLimp : 1.0)); turned = true;
} else if (part == 6 || part == 7) {
  float side = part == 6 ? 1.0 : -1.0;
  float swing = sin(iAnim.x + (part == 6 ? 3.14159 : 0.0)) * iAnim.y * 0.85;
  if (uArmMode < 0.5) R = eRotX(swing);
  else if (uArmMode < 1.5) R = eRotX(1.36 + iArm.x * 0.45 + sin(iArm.y + side) * 0.08) * eRotZ(side * 0.07);
  else if (uArmMode < 2.5) R = eRotZ(-side * iArm.x);
  // the archer holds its bow arm half raised, so the bow shows from every side, and lifts it level to aim
  else if (uArmMode < 3.5) R = eRotX(part == 6 ? mix(0.85 + swing * 0.2, 1.52, iArm.x) : mix(swing * 0.7, 1.2, iArm.x));
  turned = uArmMode < 3.5;
}
if (turned) {
  vec3 pv = uPivot[part];
  transformed = R * (transformed - pv) + pv;
  eN = R * eN;
}
if (scuttles) {
  // iArm.x: the crouch before a leap (the body sinks between knees that stay up); iArm.w: the jump itself
  // (the legs flatten and trail behind). Legs weigh by how far along they are from hip (0) to foot (1).
  if (part >= 2 && part <= 7) {
    float along = abs(position.x) - uGait.x;
    float reach = clamp(along / (uGait.y - uGait.x), 0.0, 1.0);
    float ph = iAnim.x + ((part == 3 || part == 4 || part == 6) ? 3.14159 : 0.0);
    float pace = iAnim.y * (1.0 - iArm.w) * reach;
    transformed.z -= sin(ph) * uGait.z * pace;
    transformed.y += max(0.0, cos(ph)) * uGait.w * pace;
    float knee = clamp(along / (uLeap.y - uGait.x), 0.0, 1.0);
    transformed.y -= uLeap.x * iArm.x * (1.0 - knee - 0.4 * knee * (1.0 - reach));
    transformed.y = mix(transformed.y, uLeap.z + (transformed.y - uLeap.z) * 0.38, iArm.w);
    transformed.z += uLeap.w * iArm.w * reach;
  } else {
    transformed.y -= uLeap.x * iArm.x;
  }
}
if (part == 1) transformed += vec3(0.0, -0.34, -0.06) * iArm.z;
if (part == 8) { float fl = mix(0.66, 1.0, iMisc.y); transformed = (transformed - uPivot[8]) * fl + uPivot[8]; }
vObj = transformed + iDye.w * 13.7;
vec3 wn = normalize(mat3(instanceMatrix) * eN);
vShade = 0.76 + 0.24 * max(dot(wn, uSun), 0.0) + 0.08 * wn.y;
vTint = iTint; vMisc = iMisc; vDyeC = iDye.rgb; vUv2 = uv; vTile = aTile; vDyeOn = aDye;
`;

const FRAG_PARS = `
uniform sampler2D uAtlas;
uniform vec3 uHurt;
uniform vec3 uPaperLin;
uniform vec3 uCharcoalCol;
uniform vec3 uChalk;
uniform float uCharcoal;
uniform float uGrey;
varying vec4 vTint;
varying vec4 vMisc;
varying vec3 vObj;
varying vec3 vDyeC;
varying vec2 vUv2;
varying float vTile;
varying float vDyeOn;
varying float vShade;
${GLSL_NOISE}
`;

const FRAG_MAIN = `
#ifndef ENT_OUTLINE
  if (vDyeOn > 0.5) diffuseColor.rgb *= vDyeC;
  // canvas textures upload flipped (flipY), so tile row 0 of the canvas is the upper half in v
  vec2 tuv = (vec2(mod(vTile, 4.0), 1.0 - floor(vTile * 0.25 + 0.01)) + 0.02 + fract(vUv2) * 0.96) * vec2(0.25, 0.5);
  diffuseColor.rgb *= texture2D(uAtlas, tuv).rgb;
  diffuseColor.rgb *= 0.9 + 0.16 * mNoise(vObj * 3.7);
  diffuseColor.rgb *= vShade;
  // below full colour (story mode) an unpainted creature is a pencil-grey sketch like the land around it
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), uGrey * (1.0 - vMisc.w));
  diffuseColor.rgb = mix(uPaperLin, diffuseColor.rgb, 0.3 + 0.7 * vMisc.w);
  diffuseColor.rgb *= vTint.rgb;
  diffuseColor.rgb = mix(diffuseColor.rgb, uHurt, vTint.a * 0.75);
#else
  // in the dark (caves, night) the world is drawn in chalk; animals follow, nightmares keep their charcoal
  diffuseColor.rgb = mix(diffuseColor.rgb, uChalk, smoothstep(0.42, 0.26, vTint.g) * (1.0 - uCharcoal));
  diffuseColor.rgb = mix(diffuseColor.rgb, uCharcoalCol, uCharcoal);
  diffuseColor.rgb = mix(diffuseColor.rgb, uHurt * 0.55, vTint.a * 0.6);
#endif
if (vMisc.x > 0.001) {
  float dn = mFbm(vObj * 3.1);
  float th = vMisc.x * 1.25 - 0.12;
  if (dn < th) discard;
  diffuseColor.rgb = mix(uCharcoalCol, diffuseColor.rgb, smoothstep(th, th + 0.12, dn));
}
`;

// The shadow pass sees the same animated pose and the same dissolve.
const DEPTH_FRAG_PARS = `
varying vec4 vMisc;
varying vec3 vObj;
${GLSL_NOISE}
`;
const DEPTH_FRAG_MAIN = `
if (vMisc.x > 0.001 && mFbm(vObj * 3.1) < vMisc.x * 1.25 - 0.12) discard;
`;

// ------------------------------------------------------------------ the view
// The fight has many monsters at once, so each kind starts with room for 24 (a batch doubles when it fills).
const CAPACITY = { sheep: 32, pig: 24, cow: 24, chicken: 24, zombie: 24, skeleton: 24, spider: 24, blot: 24, player: 8, arrow: 48 };
// STRIDE: metres walked per turn of the walk cycle. SWING: how far the legs swing at full pace (radians;
// for the spider, the share of its gait's stride and lift).
const STRIDE = { sheep: 1.5, pig: 1.2, cow: 1.9, chicken: 0.55, zombie: 1.5, skeleton: 1.7, spider: 0.9, blot: 0.8, player: 2.1 };
const SWING = { sheep: 0.6, pig: 0.6, cow: 0.5, chicken: 0.9, zombie: 0.45, skeleton: 0.6, spider: 1, blot: 0.7, player: 0.7 };
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const INST = ['iTint', 'iAnim', 'iMisc', 'iDye', 'iArm'];

export function createView(game) {
  const scene = game.renderer.scene, camera = game.renderer.camera;
  const shared = {
    uSun: { value: new THREE.Vector3(0.5, 0.8, -0.3).normalize() },
    uAtlas: { value: atlasTexture() },
    uHurt: { value: new THREE.Color('#c4574a') },
    uPaperLin: { value: new THREE.Color('#f5ebdb') },
    uCharcoalCol: { value: new THREE.Color('#231e1c') },
    uChalk: { value: new THREE.Color('#d9d1bf') },
    uGrey: { value: 0 },
  };

  function uniformsFor(model, outline) {
    const piv = [];
    for (let i = 0; i < 9; i++) { const p = model.pivots[i] || [0, 0, 0]; piv.push(new THREE.Vector3(p[0], p[1], p[2])); }
    const g = model.gait;
    return {
      ...shared,
      uPivot: { value: piv }, uArmMode: { value: model.armMode }, uLimp: { value: model.limp || 0 },
      uGait: { value: g ? new THREE.Vector4(g.hip, g.foot, g.stride, g.lift) : new THREE.Vector4(0, 1, 0, 0) },
      uLeap: { value: g ? new THREE.Vector4(g.drop, g.knee, g.hipY, g.fling) : new THREE.Vector4(0, 1, 0, 0) },
      uCharcoal: { value: outline ? model.charcoal * 0.9 : 0 },
      uThick: { value: model.outline }, uJitter: { value: model.jitter ?? (model.charcoal ? 1.5 : 0.6) },
    };
  }
  function inject(sh, U, outline) {
    Object.assign(sh.uniforms, U);
    const def = outline ? '#define ENT_OUTLINE\n' : '';
    sh.vertexShader = def + sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <begin_vertex>', VERT_MAIN);
    sh.fragmentShader = def + sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + FRAG_MAIN);
  }
  function bodyMaterial(model) {
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: false });
    const U = uniformsFor(model, false);
    m.onBeforeCompile = sh => inject(sh, U, false);
    m.customProgramCacheKey = () => 'lantern-entity-body';
    return displayOut(m, true);
  }
  function depthMaterial(model) {
    const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    const U = uniformsFor(model, false);
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + VERT_PARS)
        .replace('#include <begin_vertex>', VERT_MAIN);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + DEPTH_FRAG_PARS)
        .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n' + DEPTH_FRAG_MAIN);
    };
    m.customProgramCacheKey = () => 'lantern-entity-depth';
    return m;
  }
  function outlineMaterial(model) {
    const m = makeOutlineMaterial();
    m.fog = false;
    const U = uniformsFor(model, true), prev = m.onBeforeCompile, key = m.customProgramCacheKey;
    m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); inject(sh, U, true); };
    m.customProgramCacheKey = () => key() + '|lantern-entity-outline';
    return m;
  }

  // One batch per type: an instanced body and an instanced outline sharing the per-instance attributes.
  const batches = {};
  for (const type of Object.keys(MODELS)) {
    const model = MODELS[type];
    batches[type] = {
      type, model, geo: buildModel(model), bodyMat: bodyMaterial(model), outlineMat: outlineMaterial(model), depthMat: depthMaterial(model),
      cap: 0, n: 0, body: null, outline: null, attrs: null,
    };
    alloc(batches[type], CAPACITY[type] || 16);
  }
  function alloc(b, cap) {
    const old = b.body ? { attrs: b.attrs, matrix: b.body.instanceMatrix.array } : null;
    if (b.body) { scene.remove(b.body); scene.remove(b.outline); b.body.dispose(); }
    b.cap = cap;
    b.attrs = {};
    for (const name of INST) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      if (old) a.array.set(old.attrs[name].array);
      b.attrs[name] = a;
      b.geo.body.setAttribute(name, a);
      b.geo.outline.setAttribute(name, a);
    }
    b.body = new THREE.InstancedMesh(b.geo.body, b.bodyMat, cap);
    if (old) b.body.instanceMatrix.array.set(old.matrix);
    b.body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    b.outline = new THREE.InstancedMesh(b.geo.outline, b.outlineMat, cap);
    b.outline.instanceMatrix = b.body.instanceMatrix;
    for (const m of [b.body, b.outline]) { m.frustumCulled = false; m.count = 0; m.visible = false; m.name = 'entities:' + b.type; scene.add(m); }
    b.body.castShadow = true;
    b.body.customDepthMaterial = b.depthMat;
  }

  // Blob shadows: a soft cool wash under every creature.
  const shadowCap = 96;
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#4a4560'), transparent: true, opacity: 0.24, depthWrite: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  shadowMat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBlob;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlob = uv - 0.5;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBlob;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= smoothstep(0.5, 0.1, length(vBlob)) * (0.85 + 0.15 * smoothstep(0.32, 0.0, length(vBlob)));');
  };
  shadowMat.customProgramCacheKey = () => 'lantern-entity-blob';
  displayOut(shadowMat, false);
  const shadows = new THREE.InstancedMesh(shadowGeo, shadowMat, shadowCap);
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.frustumCulled = false; shadows.count = 0; shadows.renderOrder = 1; shadows.name = 'entities:shadows';
  scene.add(shadows);

  const solidAt = (x, y, z) => { const bl = BLOCKS[game.world.get(Math.floor(x), Math.floor(y), Math.floor(z))]; return !!(bl && bl.solid); };
  const particles = createParticles(scene, camera, { solidAt });
  // the blot bursting (lane E2 emits it): ink thrown outward, no light
  game.bus.on('entity:burst', ev => { if (ev && Number.isFinite(ev.x) && Number.isFinite(ev.y) && Number.isFinite(ev.z)) particles.burst(ev.x, ev.y, ev.z); });

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const around = paintAround(1);
  const v3 = new THREE.Vector3(), sc = new THREE.Vector3(), dye = new THREE.Color(), sunTmp = { x: 0, y: 1, z: 0 };
  const dyeCache = new Map();
  const dyeOf = hex => { let c = dyeCache.get(hex); if (!c) { c = new THREE.Color(hex); dyeCache.set(hex, c); } return c; };

  // Advance the presentation state of one entity (walk cycle, head, idle poses). Plain numbers on e.look.
  function animate(e, dt, now) {
    const L = e.look, T = TYPES[e.type], b = e.body;
    const mx = b.pos.x - L.lastX, mz = b.pos.z - L.lastZ;
    L.lastX = b.pos.x; L.lastZ = b.pos.z;
    const sp = dt > 0 ? Math.min(8, Math.hypot(mx, mz) / dt) : 0;
    const k = 1 - Math.exp(-dt * 10);
    L.speed += (sp - L.speed) * k;
    const onFoot = b.onGround || b.inWater || T.kind === 'player';
    L.phase = (L.phase + L.speed * dt * (Math.PI * 2) / (STRIDE[e.type] || 1.5)) % (Math.PI * 200);
    const swing = onFoot ? Math.min(1, L.speed / 2.2) * (SWING[e.type] || 0.6) : 0.15;
    L.amp += (swing - L.amp) * k;

    // head: look at a nearby player, or the idle pose
    let hy = 0, hp = 0, dip = 0;
    const t = now + L.seed * 10;
    if (e.state === 'graze') {
      if (T.idle === 'peck') { const pk = Math.pow(Math.max(0, Math.sin(t * 8)), 6); hp = -0.25 - 0.95 * pk; dip = 0.3 * pk; }
      else if (T.idle === 'root') { hp = -0.55 + 0.12 * Math.sin(t * 7); dip = 0.45; hy = 0.15 * Math.sin(t * 2.3); }
      else { hp = -0.95; dip = 1; hy = 0.12 * Math.sin(t * 1.7); }
    } else if (e.type === 'player' && e.puppet) {
      hp = Math.max(-0.9, Math.min(0.9, e.pitch || 0));         // a friend's head follows where they look
    } else if (e.lookAt) {
      const dx = e.lookAt.x - b.pos.x, dz = e.lookAt.z - b.pos.z, headY = b.pos.y + b.h * 0.85;
      const want = Math.atan2(-dx, -dz) - e.yaw;
      hy = Math.max(-1, Math.min(1, Math.atan2(Math.sin(want), Math.cos(want))));
      hp = Math.max(-0.6, Math.min(0.6, Math.atan2((e.lookAt.eyeY ?? e.lookAt.y + 1.6) - headY, Math.hypot(dx, dz))));
    } else {
      hy = 0.25 * Math.sin(t * 0.37) * Math.sin(t * 0.11);
    }
    const kh = 1 - Math.exp(-dt * 6);
    L.headYaw += (hy - L.headYaw) * kh; L.headPitch += (hp - L.headPitch) * kh; L.dip += (dip - L.dip) * kh;

    // arms and wings
    if (e.type === 'zombie') { e.lunge = Math.max(0, (e.lunge || 0) - dt * 3); L.arm = e.lunge; L.sway = t * 1.7; }
    else if (e.type === 'skeleton') { L.arm += ((e.aim || 0) - L.arm) * (1 - Math.exp(-dt * 8)); }
    else if (e.type === 'chicken') {
      const flutter = !b.onGround && !b.inWater;
      const want = flutter ? 0.9 + 0.5 * Math.sin(t * 34) : e.state === 'flee' ? 0.35 + 0.3 * Math.sin(t * 22) : 0.04;
      L.arm += (want - L.arm) * (1 - Math.exp(-dt * 20));
    }
    if (e.type === 'sheep') {
      const want = e.shorn > 0 ? 0 : 1;
      L.fleece += (want - L.fleece) * (1 - Math.exp(-dt * (want < L.fleece ? 12 : 0.8)));
    }
    const M = MODELS[e.type];
    if (M.gait) {
      // the spider: it sinks as e.leap rises, and from the jump on (or whenever it is in the air) its legs trail
      const leap = clamp01(e.leap || 0), jump = smooth(0.88, 1, leap);
      const kl = 1 - Math.exp(-dt * 22);
      L.arm += (smooth(0, 0.75, leap) * (1 - jump) - L.arm) * kl;
      L.fling += (Math.max(jump, onFoot ? 0 : 0.8) - L.fling) * kl;
    }
    if (M.swell) {
      // the blot: it trembles faster and faster as e.swell nears 1
      L.swell += (clamp01(e.swell || 0) - L.swell) * (1 - Math.exp(-dt * 18));
      L.tremble = (L.tremble + dt * (8 + 60 * L.swell * L.swell)) % 6283.19;
    }
    if (T.kind === 'monster') {
      L.jitT -= dt;
      if (L.jitT <= 0) { L.jitT = 0.09 + Math.random() * 0.08; L.jit = Math.random() * 50; }
    }
  }

  return {
    particles,
    batches,

    // Called on spawn: the presentation state lives on the entity as plain numbers.
    attach(e) {
      e.look = {
        phase: Math.random() * 6, speed: 0, amp: 0, headYaw: 0, headPitch: 0, dip: 0, arm: 0, sway: 0,
        fleece: 1, jit: Math.random() * 50, jitT: 0, seed: Math.random(), lastX: e.body.pos.x, lastZ: e.body.pos.z,
        light: [1, 1, 1], ground: e.body.pos.y, paint: 1, fling: 0, swell: 0, tremble: Math.random() * 6,
      };
    },

    sync(list, dt, now, animateOn = true) {
      game.time.sunDirection(sunTmp);
      shared.uSun.value.set(sunTmp.x, sunTmp.y, sunTmp.z);
      shared.uPaperLin.value.setRGB(palette.paper.x, palette.paper.y, palette.paper.z, THREE.SRGBColorSpace);
      shadowMat.opacity = 0.2 + 0.1 * palette.night;
      const cam = camera.position;
      // paint: near the camera at the colour level (story mode), or wherever the memory map is painted
      const R = game.renderer, level = R && typeof R.colorLevel === 'number' ? R.colorLevel : 1;
      const memAt = R && R.memory && R.memory.at;
      paintAround(level, around);
      shared.uGrey.value = 1 - level;
      for (const type in batches) batches[type].n = 0;
      let ns = 0;
      for (let idx = 0; idx < list.length; idx++) {
        const e = list[idx], b = batches[e.type];
        if (!b || !e.look) continue;
        if (e.hidden) continue;   // a friend who is down
        if (animateOn && !e.frozen) animate(e, dt, now);
        if (b.n >= b.cap) { alloc(b, b.cap * 2); }
        const i = b.n++, L = e.look, p = e.body.pos;

        // matrix: position (+ tremble while dissolving), yaw, tilt, breathing, death shrink
        const M = b.model, walk = Math.min(1, L.amp / (SWING[e.type] || 0.6));
        let x = p.x, y = p.y, z = p.z, s = 1, sy = 1, sw = 1, roll = 0, step = L.phase, fleece = L.fleece;
        let pitch = e.type === 'arrow' ? e.pitch || 0 : -0.12 * L.dip;
        const diss = e.dissolve || 0;
        if (diss > 0) { const j = 0.03 + diss * 0.05; x += (Math.random() - 0.5) * j; z += (Math.random() - 0.5) * j; y += (Math.random() - 0.5) * j * 0.5; s = 1 - diss * 0.25; }
        if (e.dying) { const f = Math.min(1, e.dieT / 0.22); s = 1 - f * 0.9; sy = 1 + f * 0.25; }
        if (e.type !== 'arrow') sy *= 1 + 0.015 * Math.sin(now * 2.2 + L.seed * 9);
        if (M.limp) {
          // an uneven shuffle: one half of the step is quick and the other slow, and the body rocks over the good leg
          step = L.phase + 0.45 * Math.sin(L.phase);
          roll = (M.lurch || 0) * walk * Math.sin(step);
          pitch += 0.04 * walk * Math.sin(step * 2);
        }
        if (M.wobble) {
          const wob = M.wobble * (walk * Math.sin(L.phase * 2) + 0.35 * Math.sin(now * 2.6 + L.seed * 9));
          sy *= 1 + wob; sw = 1 - wob * 0.6;
          roll = 1.3 * M.wobble * walk * Math.sin(L.phase);
        }
        if (M.swell) {
          const sv = L.swell;
          if (sv > 0.01) { const a = 0.008 + 0.03 * sv; x += a * Math.sin(L.tremble); z += a * Math.cos(L.tremble * 1.31); }
          // part 8 scales as mix(0.66, 1, iMisc.y), so a value above 1 swells it
          fleece = 1 + ((M.swell - 1) * sv + 0.045 * sv * Math.sin(L.tremble * 2.3)) / 0.34;
        }
        if (M.gait) pitch += 0.26 * L.fling - 0.07 * L.arm;
        eu.set(pitch, e.yaw, roll);
        q.setFromEuler(eu);
        v3.set(x, y, z); sc.set(s * sw, s * sy, s * sw);
        m4.compose(v3, q, sc);
        b.body.setMatrixAt(i, m4);

        const A = b.attrs, o = i * 4;
        const flash = Math.max(0, 1 - (now - (e.hurtTime ?? -9)) / 0.3);
        A.iTint.array[o] = L.light[0]; A.iTint.array[o + 1] = L.light[1]; A.iTint.array[o + 2] = L.light[2]; A.iTint.array[o + 3] = flash;
        A.iAnim.array[o] = step; A.iAnim.array[o + 1] = L.amp; A.iAnim.array[o + 2] = L.headYaw; A.iAnim.array[o + 3] = L.headPitch;
        const dist = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z), rk = around.radius;
        let paint = around.strength * (1 - Math.min(1, Math.max(0, (dist - 34 * rk) / (30 * rk))));
        if (memAt && paint < 1) paint = Math.max(paint, memAt(p.x, p.z));
        A.iMisc.array[o] = diss; A.iMisc.array[o + 1] = fleece; A.iMisc.array[o + 2] = L.jit; A.iMisc.array[o + 3] = paint;
        dye.copy(dyeOf(e.type === 'sheep' ? WOOL_HEX[e.wool] || '#ffffff' : e.type === 'player' ? e.scarf || '#c4574a' : '#ffffff'));
        A.iDye.array[o] = dye.r; A.iDye.array[o + 1] = dye.g; A.iDye.array[o + 2] = dye.b; A.iDye.array[o + 3] = L.seed;
        A.iArm.array[o] = L.arm; A.iArm.array[o + 1] = L.sway; A.iArm.array[o + 2] = L.dip; A.iArm.array[o + 3] = L.fling;

        // blob shadow
        if (e.type !== 'arrow' && ns < shadowCap) {
          const above = Math.max(0, p.y - L.ground);
          const r = (e.body.hw * 3.1 + 0.15) * Math.max(0.25, 1 - above / 4) * s * (1 - diss * 0.6) * (M.swell ? 1 + (M.swell - 1) * L.swell : 1);
          v3.set(p.x, L.ground + 0.03, p.z); q.identity(); sc.set(r, 1, r * (e.type === 'chicken' ? 1 : 1.25));
          eu.set(0, e.yaw, 0); q.setFromEuler(eu);
          m4.compose(v3, q, sc);
          shadows.setMatrixAt(ns++, m4);
        }

      }

      for (const type in batches) {
        const b = batches[type];
        b.body.count = b.outline.count = b.n;
        b.body.visible = b.outline.visible = b.n > 0;
        if (b.n) { b.body.instanceMatrix.needsUpdate = true; for (const name of INST) b.attrs[name].needsUpdate = true; }
      }
      shadows.count = ns;
      shadows.visible = ns > 0;
      if (ns) shadows.instanceMatrix.needsUpdate = true;
      const canvas = game.renderer.domElement || document.getElementById('game');
      particles.update(animateOn ? dt : 0, canvas ? canvas.height : 800);
    },
  };
}
