// The first-person arm and the little models it holds. The arm is squared off: a forearm and a blocky fist
// made of boxes with the slightest bevel. What it holds is soft and rounded, as in the prototype. Everything
// is outlined in ink, and every material goes through displayOut (see src/render/shared.js).
//
// buildArm() -> { group, forearm }: the fist (and thumb) and, inside the group, the forearm on its wrist.
// buildHeld(game, key) -> { group, pose: { pos: [x,y,z], rot: [x,y,z] }, light? } or null for an empty hand.
// Held models are built in "item space": the grip (or resting point) is the origin.
import * as THREE from 'three';
import { displayOut, makeOutlineMaterial } from '../render/shared.js';
import { BLOCKS } from '../world/blocks.js';
import { blockFaceCanvas, armSkinCanvas, ARM_TILES } from './hand-blocktex.js';

export const TIER_COLORS = { wood: '#b88a58', stone: '#9d9e98', iron: '#dcdad4', gold: '#e8c24a', diamond: '#7fe3e6' };
const HANDLE = '#8d6a4a';
const TOOL_RE = /^(wood|stone|iron|gold|diamond)_(pickaxe|axe|shovel|sword)$/;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// A box with rounded edges and smooth normals (ported from the prototype).
export function roundedBox(w, h, d, r, s = 4) {
  const g = new THREE.BoxGeometry(w, h, d, s, s, s), p = g.attributes.position, nr = g.attributes.normal;
  const v = new THREE.Vector3(), c = new THREE.Vector3(), dv = new THREE.Vector3();
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(clamp(v.x, -ix, ix), clamp(v.y, -iy, iy), clamp(v.z, -iz, iz));
    dv.copy(v).sub(c);
    if (dv.lengthSq() > 1e-10) { dv.normalize(); nr.setXYZ(i, dv.x, dv.y, dv.z); v.copy(c).addScaledVector(dv, r); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function canvasTexture(canvas, repeat) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- materials and ink
const mats = new Map();
function paint(color, { rough = 0.95, glow = 0, glowColor = null, flat = false, opacity = 1, map = null } = {}) {
  const key = [color, rough, glow, glowColor, flat, opacity, map ? map.uuid : ''].join('|');
  let m = mats.get(key);
  if (!m) {
    m = displayOut(new THREE.MeshStandardMaterial({
      color, roughness: rough, metalness: 0, flatShading: flat, map,
      emissive: glow ? (glowColor || color) : 0x000000, emissiveIntensity: glow,
      transparent: opacity < 1, opacity, depthWrite: opacity >= 1,
    }), true);
    mats.set(key, m);
  }
  return m;
}

// Rounded parts get a hull pushed out along their smooth normals, so the ink line has the same width
// everywhere (a scaled copy draws thick lines at the ends of long thin parts). Faceted convex parts
// use the scaled copy. Both follow the palette's ink colour through makeOutlineMaterial().
const INK = 0.0034;
let hullMat = null, copyMat = null;
function hullMaterial() {
  if (hullMat) return hullMat;
  hullMat = makeOutlineMaterial();
  const prev = hullMat.onBeforeCompile, key = hullMat.customProgramCacheKey.bind(hullMat);
  hullMat.onBeforeCompile = (sh, r) => {
    prev(sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * ' + INK.toFixed(4) + ';');
  };
  hullMat.customProgramCacheKey = () => key() + '|hull';
  return hullMat;
}
function copyMaterial() { return copyMat || (copyMat = makeOutlineMaterial()); }

function ink(mesh, how) {
  if (!how) return mesh;
  const o = new THREE.Mesh(mesh.geometry, how === 'hull' ? hullMaterial() : copyMaterial());
  if (how !== 'hull') o.scale.setScalar(how);
  mesh.add(o);
  return mesh;
}

function part(parent, geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], how = 'hull') {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  parent.add(m);
  return ink(m, how);
}

// ---------------------------------------------------------------- the arm
// The six faces of a box: n the outward normal, u and v the face's own axes (u x v = n). On the top face v
// runs away from the eye, so a drawing's lower edge is the edge nearest the player.
const FACES = [
  { name: 'right', n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { name: 'left', n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { name: 'top', n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { name: 'bottom', n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { name: 'front', n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { name: 'back', n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const axisOf = a => (a[0] ? 0 : a[1] ? 1 : 2);

// A box with flat faces, straight edges and a bevel of `bevel` along every edge, as plain arrays (no
// three.js, so node can test it). Every face is a 3 x 3 grid whose outer ring folds over the edge; the
// normals there lean out over the edge, so a hull pushed along them is an even ink line all the way round.
// `tiles` gives each face its rectangle of the texture ({ u0, v0, u1, v1 } by face name, or `all`).
// `at` is the box's centre.
export function bevelBoxArrays(w, h, d, bevel, tiles = {}, at = [0, 0, 0]) {
  const half = [w / 2, h / 2, d / 2];
  const b = Math.max(1e-5, Math.min(bevel, half[0] / 2, half[1] / 2, half[2] / 2));
  const position = [], normal = [], uv = [], index = [];
  const p = [0, 0, 0], c = [0, 0, 0];
  for (const f of FACES) {
    const ni = axisOf(f.n), ui = axisOf(f.u), vi = axisOf(f.v), hu = half[ui], hv = half[vi];
    const t = tiles[f.name] || tiles.all || { u0: 0, v0: 0, u1: 1, v1: 1 };
    const base = position.length / 3;
    for (const sv of [-hv, -hv + b, hv - b, hv]) for (const su of [-hu, -hu + b, hu - b, hu]) {
      // the point on the sharp box, pulled back onto the box that is smaller by the bevel, then pushed out again
      for (let a = 0; a < 3; a++) { p[a] = f.n[a] * half[ni] + f.u[a] * su + f.v[a] * sv; c[a] = clamp(p[a], b - half[a], half[a] - b); }
      const dx = p[0] - c[0], dy = p[1] - c[1], dz = p[2] - c[2], len = Math.hypot(dx, dy, dz);
      normal.push(dx / len, dy / len, dz / len);
      position.push(c[0] + dx / len * b + at[0], c[1] + dy / len * b + at[1], c[2] + dz / len * b + at[2]);
      uv.push(t.u0 + (su + hu) / (2 * hu) * (t.u1 - t.u0), t.v0 + (sv + hv) / (2 * hv) * (t.v1 - t.v0));
    }
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const a = base + j * 4 + i; index.push(a, a + 1, a + 5, a, a + 5, a + 4); }
  }
  return { position, normal, uv, index };
}

// Several sets of arrays as one (one mesh, one draw call).
export function joinArrays(parts) {
  const out = { position: [], normal: [], uv: [], index: [] };
  for (const a of parts) {
    const base = out.position.length / 3;
    out.position.push(...a.position); out.normal.push(...a.normal); out.uv.push(...a.uv);
    for (const i of a.index) out.index.push(base + i);
  }
  return out;
}

function arraysGeometry(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
  g.setIndex(a.index);
  return g;
}

// The arm's measurements, in the hand's own space (the origin is where the hand turns when it swings).
// The fist and thumb turn with the hand. The forearm hangs from `wrist`, low inside the fist, in a space
// of its own: it rests at `lean` (its far end down, right and towards the eye, where an elbow would be)
// and takes only `follow` of the hand's turn (bendForearm), so the wrist bends in a swing and the elbow
// stays off screen. The fist overhangs the forearm on every side, which gives the wrist its ink line, and
// the forearm's upper end stays buried in the fist however far the wrist bends (tests/hand-arm.test.js).
export const ARM = {
  bevel: 0.006,
  fist: { size: [0.13, 0.105, 0.095], at: [0, 0.016, -0.006] },
  thumb: { size: [0.034, 0.066, 0.048], at: [-0.078, 0.006, 0.008] },
  wrist: [0, -0.022, -0.006],
  forearm: { size: [0.094, 0.34, 0.072], at: [0, -0.158, 0] },
  lean: [-0.22, 0, 0.2],
  follow: 0.4,
};

// The forearm's turn in the hand's space, written into `out`. `rig` is the hand's turn and `part` is the
// turn of a hand that took only ARM.follow of the swing (both quaternions, in the camera's space). The
// forearm bends at the wrist without twisting: its long axis goes where that slower hand's forearm would
// point, and nothing else about it moves. A twist would swing the corners of its square end out through
// the fist's faces.
const LEAN_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...ARM.lean));
const LEAN_AXIS = new THREE.Vector3(0, -1, 0).applyQuaternion(LEAN_Q);
const bendQ = new THREE.Quaternion(), bendV = new THREE.Vector3();
export function bendForearm(out, rig, part) {
  bendV.copy(LEAN_AXIS).applyQuaternion(part).applyQuaternion(bendQ.copy(rig).invert());
  return out.setFromUnitVectors(LEAN_AXIS, bendV).multiply(LEAN_Q);
}

let skinMap = null;
export function buildArm() {
  if (!skinMap) skinMap = canvasTexture(armSkinCanvas(), false);
  const skin = paint('#ffffff', { map: skinMap });
  const T = ARM_TILES, group = new THREE.Group(), forearm = new THREE.Group();
  part(group, arraysGeometry(joinArrays([
    bevelBoxArrays(...ARM.fist.size, ARM.bevel, { all: T.skin, top: T.knuckles, front: T.back }, ARM.fist.at),
    bevelBoxArrays(...ARM.thumb.size, ARM.bevel, { all: T.skin }, ARM.thumb.at),
  ])), skin);
  part(forearm, arraysGeometry(bevelBoxArrays(...ARM.forearm.size, ARM.bevel, { all: T.forearm }, ARM.forearm.at)), skin);
  forearm.position.set(...ARM.wrist);
  forearm.rotation.set(...ARM.lean);
  group.add(forearm);
  return { group, forearm };
}

// ---------------------------------------------------------------- blocks
const faceTex = new Map();
function faceMaterial(block, face, opacity) {
  const key = block.id + face;
  if (!faceTex.has(key)) faceTex.set(key, canvasTexture(blockFaceCanvas(block, face), false));
  return paint('#ffffff', { map: faceTex.get(key), opacity, rough: block.render === 'glass' ? 0.4 : 0.95 });
}

function cube(block) {
  const g = new THREE.Group();
  const opacity = block.render === 'glass' ? 0.55 : 1;
  const side = faceMaterial(block, 'side', opacity);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.105, 0.105), [side, side, faceMaterial(block, 'top', opacity), faceMaterial(block, 'bottom', opacity), side, side]);
  g.add(ink(box, 1.08));
  return { group: g, pose: { pos: [0.004, 0.108, -0.052], rot: [0.12, 0.62, 0] } };
}

function bakeScale(geo, x, y, z) { geo.scale(x, y, z); return geo; }

function flower(block) {
  const g = new THREE.Group();
  const stem = paint(block.accent || '#5b8f45');
  part(g, roundedBox(0.011, 0.11, 0.011, 0.005, 2), stem, [0, 0.055, 0]);
  part(g, bakeScale(new THREE.SphereGeometry(0.02, 10, 6), 1, 0.3, 0.55), stem, [0.016, 0.04, 0], [0, 0, 0.5]);
  part(g, bakeScale(new THREE.SphereGeometry(0.018, 10, 6), 1, 0.3, 0.55), stem, [-0.015, 0.06, 0], [0, 0, -0.5]);
  const bloom = new THREE.Group(); bloom.position.set(0, 0.115, 0); bloom.rotation.set(0.5, 0, 0); g.add(bloom);
  const petal = paint(block.colors.side), petalGeo = bakeScale(new THREE.SphereGeometry(0.017, 12, 8), 1, 0.42, 0.7);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    part(bloom, petalGeo, petal, [Math.cos(a) * 0.017, 0, Math.sin(a) * 0.017], [0, -a, 0]);
  }
  const heart = block.key === 'flower_yellow' ? '#b8742f' : '#f2c94c';
  part(bloom, new THREE.SphereGeometry(0.01, 10, 8), paint(heart), [0, 0.006, 0]);
  return { group: g, pose: { pos: [0.0, 0.048, -0.034], rot: [0.05, 0.5, -0.1] } };
}

function tallGrass(block) {
  const g = new THREE.Group();
  const base = new THREE.Color(block.colors.side);
  for (let i = 0; i < 6; i++) {
    const geo = new THREE.BoxGeometry(0.012, 0.13 + (i % 3) * 0.02, 0.005);
    const pos = geo.attributes.position;
    for (let v = 0; v < pos.count; v++) if (pos.getY(v) > 0) pos.setX(v, pos.getX(v) * 0.15);   // taper to a point
    geo.translate(0, geo.parameters.height / 2, 0);
    geo.computeVertexNormals();
    const c = base.clone().offsetHSL(0, 0, (i % 3 - 1) * 0.05);
    const a = (i / 6) * Math.PI * 2;
    part(g, geo, paint('#' + c.getHexString()), [Math.cos(a) * 0.012, 0, Math.sin(a) * 0.012], [Math.sin(a) * 0.35, -a, Math.cos(a) * 0.35], 1.12);
  }
  return { group: g, pose: { pos: [0.0, 0.048, -0.034], rot: [0.05, 0.5, -0.1] } };
}

function torch(block) {
  const g = new THREE.Group();
  part(g, roundedBox(0.022, 0.15, 0.022, 0.008, 3), paint(block.colors.side), [0, 0.04, 0]);
  part(g, roundedBox(0.03, 0.03, 0.03, 0.01, 3), paint(block.accent, { glow: 1.1 }), [0, 0.125, 0]);
  part(g, bakeScale(new THREE.SphereGeometry(0.013, 10, 8), 1, 1.6, 1), paint('#fff4c4', { glow: 2.2, glowColor: '#ffe08a' }), [0, 0.155, 0], [0, 0, 0], null);
  return { group: g, pose: { pos: [0.0, 0.058, -0.034], rot: [-0.35, 0.3, 0.25] }, light: { color: '#ffc46b', at: [0, 0.16, 0], power: 1 } };
}

function lantern(block) {
  const g = new THREE.Group();
  const frame = paint(block.accent || '#4a3323', { rough: 0.8 });
  part(g, roundedBox(0.07, 0.014, 0.07, 0.005, 2), frame, [0, 0.007, 0]);
  part(g, roundedBox(0.054, 0.06, 0.054, 0.01, 3), paint(block.colors.side, { glow: 1.6 }), [0, 0.045, 0], [0, 0, 0], null);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) part(g, roundedBox(0.009, 0.064, 0.009, 0.004, 2), frame, [x * 0.029, 0.045, z * 0.029]);
  part(g, roundedBox(0.066, 0.014, 0.066, 0.005, 2), frame, [0, 0.083, 0]);
  part(g, roundedBox(0.028, 0.012, 0.028, 0.005, 2), frame, [0, 0.095, 0]);
  part(g, new THREE.TorusGeometry(0.017, 0.0035, 6, 18, Math.PI), frame, [0, 0.1, 0]);
  return { group: g, pose: { pos: [0.004, 0.064, -0.03], rot: [0.08, 0.55, 0] }, light: { color: '#ffcf7a', at: [0, 0.045, 0], power: 1.3 } };
}

// A little sign: a plank board on a post, painted with the sign's own plank pattern.
function sign(block) {
  const g = new THREE.Group();
  part(g, roundedBox(0.016, 0.085, 0.016, 0.006, 3), paint(block.accent || '#8c6a4c'), [0, 0.04, 0]);
  part(g, roundedBox(0.115, 0.072, 0.014, 0.006, 3), faceMaterial(block, 'side', 1), [0, 0.11, 0]);
  return { group: g, pose: { pos: [0.0, 0.046, -0.034], rot: [-0.08, 0.45, -0.06] } };
}

function blockModel(block) {
  if (block.render === 'sign') return sign(block);
  if (block.render === 'cross') return block.key === 'tall_grass' ? tallGrass(block) : flower(block);
  if (block.render === 'torch') return torch(block);
  if (block.render === 'lantern') return lantern(block);
  return cube(block);
}

// ---------------------------------------------------------------- tools
// Item space: the grip is the origin, the handle runs along +y, the head lies in the xy plane.
function tool(type, material) {
  const g = new THREE.Group();
  const head = paint(TIER_COLORS[material], material === 'wood' ? {} : { rough: material === 'stone' ? 0.95 : 0.55, glow: material === 'diamond' ? 0.12 : 0 });
  const edge = paint('#' + new THREE.Color(TIER_COLORS[material]).offsetHSL(0, 0, 0.08).getHexString(), { rough: 0.5, glow: material === 'diamond' ? 0.2 : 0 });
  const dark = paint('#' + new THREE.Color(TIER_COLORS[material]).offsetHSL(0, 0, -0.16).getHexString());
  const wood = paint(HANDLE);
  if (type === 'sword') {
    part(g, roundedBox(0.022, 0.08, 0.022, 0.009, 3), wood, [0, 0, 0]);
    part(g, roundedBox(0.03, 0.03, 0.03, 0.012, 3), head, [0, -0.05, 0]);
    part(g, roundedBox(0.095, 0.02, 0.03, 0.008, 3), material === 'wood' ? wood : dark, [0, 0.047, 0]);
    part(g, roundedBox(0.036, 0.22, 0.012, 0.005, 3), head, [0, 0.166, 0]);
    part(g, roundedBox(0.0255, 0.0255, 0.012, 0.004, 2), head, [0, 0.276, 0], [0, 0, Math.PI / 4]);
    part(g, roundedBox(0.007, 0.17, 0.0135, 0.003, 2), dark, [0, 0.155, 0], [0, 0, 0], null);
    return { group: g, grip: 0 };
  }
  part(g, roundedBox(0.024, 0.245, 0.024, 0.01, 3), wood, [0, 0.1025, 0]);
  if (type === 'pickaxe') {
    part(g, roundedBox(0.046, 0.046, 0.036, 0.012, 3), head, [0, 0.205, 0]);
    for (const s of [-1, 1]) {
      part(g, roundedBox(0.1, 0.03, 0.029, 0.011, 3), head, [s * 0.062, 0.197, 0], [0, 0, s * -0.26]);
      part(g, roundedBox(0.045, 0.02, 0.022, 0.008, 3), edge, [s * 0.122, 0.174, 0], [0, 0, s * -0.55]);
    }
  } else if (type === 'axe') {
    part(g, roundedBox(0.04, 0.052, 0.034, 0.012, 3), head, [0, 0.2, 0]);
    part(g, roundedBox(0.068, 0.088, 0.016, 0.01, 3), head, [0.048, 0.19, 0]);
    part(g, roundedBox(0.016, 0.104, 0.018, 0.007, 3), edge, [0.084, 0.19, 0]);
    part(g, roundedBox(0.024, 0.034, 0.028, 0.009, 3), dark, [-0.03, 0.2, 0]);
  } else {
    part(g, roundedBox(0.032, 0.026, 0.03, 0.01, 3), dark, [0, 0.222, 0]);
    part(g, roundedBox(0.072, 0.092, 0.014, 0.016, 4), head, [0, 0.278, 0]);
  }
  return { group: g, grip: 0 };
}

// ---------------------------------------------------------------- materials
function lump(color, r, detail = 0) {
  return new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), paint(color, { flat: true }));
}

function material(key) {
  const g = new THREE.Group();
  const add = (m, pos, rot = [0, 0, 0], how = 1.1) => { m.position.set(...pos); m.rotation.set(...rot); g.add(ink(m, how)); return m; };
  switch (key) {
    case 'coal':
      add(lump('#3e3b39', 0.038), [0, 0.03, 0], [0.4, 0.2, 0]).scale.set(1, 0.85, 0.9);
      add(lump('#4a4643', 0.022), [0.03, 0.018, 0.01], [0.9, 0.4, 0]);
      break;
    case 'raw_iron': case 'raw_gold': {
      const c = key === 'raw_iron' ? '#cfa48a' : '#e9c25a', s = key === 'raw_iron' ? '#b39a86' : '#c9a24a';
      add(lump(c, 0.034), [0, 0.03, 0], [0.3, 0.5, 0]);
      add(lump(s, 0.024), [0.032, 0.02, 0.006], [0.8, 0.1, 0.4]);
      add(lump(c, 0.018), [-0.026, 0.022, 0.014], [0.2, 0.9, 0.1]);
      break;
    }
    case 'iron_ingot': case 'gold_ingot': {
      const geo = new THREE.BoxGeometry(0.1, 0.034, 0.05);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.78); p.setZ(i, p.getZ(i) * 0.7); }
      geo.computeVertexNormals();
      add(new THREE.Mesh(geo, paint(key === 'iron_ingot' ? '#dcdad4' : '#f2cd5c', { rough: 0.5, flat: true })), [0, 0.02, 0], [0, 0.3, 0], 1.08);
      break;
    }
    case 'stick':
      part(g, roundedBox(0.018, 0.2, 0.018, 0.007, 3), paint(HANDLE), [0, 0.06, 0], [0, 0, 0.2]);
      part(g, roundedBox(0.011, 0.05, 0.011, 0.005, 2), paint(HANDLE), [0.012, 0.08, 0], [0, 0, -0.6]);
      return { group: g, pose: { pos: [0.0, 0.05, -0.034], rot: [-0.3, 0.3, 0.25] } };
    case 'diamond': {
      const pts = [[0, -0.034], [0.04, 0.004], [0.028, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
      const geo = new THREE.LatheGeometry(pts, 8);
      geo.computeVertexNormals();
      add(new THREE.Mesh(geo, paint('#7fe3e6', { rough: 0.3, glow: 0.25, flat: true })), [0, 0.034, 0], [0.5, 0.4, 0.2], 1.09);
      break;
    }
    case 'leather': {
      const s = new THREE.Shape();
      s.moveTo(-0.05, -0.03); s.quadraticCurveTo(-0.062, 0, -0.048, 0.032); s.quadraticCurveTo(-0.02, 0.026, 0, 0.04);
      s.quadraticCurveTo(0.024, 0.028, 0.05, 0.034); s.quadraticCurveTo(0.064, 0, 0.05, -0.032);
      s.quadraticCurveTo(0.022, -0.024, 0, -0.04); s.quadraticCurveTo(-0.024, -0.024, -0.05, -0.03);
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 1, curveSegments: 6 });
      const p = geo.attributes.position, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {            // fold the right half over a little, like a hide
        v.fromBufferAttribute(p, i);
        if (v.x > 0) { const a = Math.min(1, v.x / 0.05) * 0.7; p.setXYZ(i, v.x * Math.cos(a), v.y, v.z + v.x * Math.sin(a)); }
      }
      geo.computeVertexNormals(); geo.center();
      add(new THREE.Mesh(geo, paint('#a86b42')), [0, 0.024, 0], [-1.1, 0.2, 0.1], 1.06);
      break;
    }
    default:
      return null;
  }
  g.scale.setScalar(1.25);
  return { group: g, pose: { pos: [0.004, 0.06, -0.03], rot: [0.12, 0.62, 0] } };
}

// Anything else (a new item no model knows yet): its satchel icon on a little card.
function iconCard(game, key) {
  if (!game.iconFor) return null;
  let canvas = null;
  try { canvas = game.iconFor(key); } catch (e) { return null; }
  if (!canvas) return null;
  const g = new THREE.Group();
  const mat = displayOut(new THREE.MeshBasicMaterial({ map: canvasTexture(canvas, false), transparent: true, side: THREE.DoubleSide, depthWrite: false }), false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), mat);
  g.add(m);
  return { group: g, pose: { pos: [0.0, 0.1, -0.034], rot: [0, 0.3, 0] } };
}

// Handle up, left and away from the eye, the broad side of the head turned towards the camera. The fist
// closes round the handle, which comes out behind its knuckles.
const TOOL_POSE = { pos: [0, -0.02, -0.012], rot: [-0.42, -0.08, 0.52] };
// A sword is held higher, so its guard rests on the fist instead of hiding inside it, and leans further
// away, so its point is no nearer the middle of the view than it ever was.
const SWORD_POSE = { pos: [-0.015, 0.04, -0.035], rot: [-0.85, -0.1, 0.45] };

export function buildHeld(game, key) {
  if (!key) return null;
  const items = game.items;
  const blockId = items && items.blockOf ? items.blockOf(key) : null;
  if (blockId != null && BLOCKS[blockId]) return blockModel(BLOCKS[blockId]);
  const it = items && items.get ? items.get(key) : null;
  const m = TOOL_RE.exec(key);
  const t = it && it.tool ? { type: it.tool.type, material: it.tool.material } : m ? { type: m[2], material: m[1] } : null;
  if (t && TIER_COLORS[t.material]) return { group: tool(t.type, t.material).group, pose: t.type === 'sword' ? SWORD_POSE : TOOL_POSE, tool: t.type };
  return material(key) || iconCard(game, key);
}
