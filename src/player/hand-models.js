// The first-person mitten and the little models it holds. Everything is soft, rounded and outlined in
// ink like the prototype's mitten; every material goes through displayOut (see src/render/shared.js).
//
// buildMitten() -> THREE.Group
// buildHeld(game, key) -> { group, pose: { pos: [x,y,z], rot: [x,y,z] }, light? } or null for an empty hand.
// Held models are built in "item space": the grip (or resting point) is the origin.
import * as THREE from 'three';
import { displayOut, makeOutlineMaterial } from '../render/shared.js';
import { BLOCKS } from '../world/blocks.js';
import { blockFaceCanvas } from './hand-blocktex.js';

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

// Knit stitches (ported from the prototype): v stitches on the mitten, ribbing on the cuff.
function knitTexture(base, stripe, cuff) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = base; g.fillRect(0, 0, 128, 128);
  if (stripe) { g.fillStyle = stripe; g.fillRect(0, 78, 128, 16); }
  g.lineWidth = 2; g.lineCap = 'round';
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 8) {
    g.strokeStyle = (x / 8 + y / 8) % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.16)';
    g.beginPath();
    if (cuff) { g.moveTo(x + 4, y); g.lineTo(x + 4, y + 8); } else { g.moveTo(x + 1, y + 1); g.lineTo(x + 4, y + 7); g.lineTo(x + 7, y + 1); }
    g.stroke();
  }
  return canvasTexture(c, true);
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

// ---------------------------------------------------------------- the mitten
export function buildMitten() {
  const g = new THREE.Group();
  const knit = displayOut(new THREE.MeshStandardMaterial({ map: knitTexture('#c4574a', '#efe3cf', false), roughness: 1 }), true);
  const cuff = displayOut(new THREE.MeshStandardMaterial({ map: knitTexture('#efe3cf', null, true), roughness: 1 }), true);
  part(g, roundedBox(0.15, 0.17, 0.08, 0.036, 5), knit);
  part(g, roundedBox(0.05, 0.09, 0.05, 0.022, 4), knit, [-0.078, 0.045, -0.012], [0, 0, 0.6]);
  part(g, roundedBox(0.16, 0.065, 0.095, 0.028, 4), cuff, [0, -0.11, 0.004]);
  return g;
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
  return { group: g, pose: { pos: [0.004, 0.112, -0.03], rot: [0.12, 0.62, 0] } };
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
  return { group: g, pose: { pos: [0.0, 0.07, -0.02], rot: [0.05, 0.5, -0.1] } };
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
  return { group: g, pose: { pos: [0.0, 0.07, -0.02], rot: [0.05, 0.5, -0.1] } };
}

function torch(block) {
  const g = new THREE.Group();
  part(g, roundedBox(0.022, 0.15, 0.022, 0.008, 3), paint(block.colors.side), [0, 0.04, 0]);
  part(g, roundedBox(0.03, 0.03, 0.03, 0.01, 3), paint(block.accent, { glow: 1.1 }), [0, 0.125, 0]);
  part(g, bakeScale(new THREE.SphereGeometry(0.013, 10, 8), 1, 1.6, 1), paint('#fff4c4', { glow: 2.2, glowColor: '#ffe08a' }), [0, 0.155, 0], [0, 0, 0], null);
  return { group: g, pose: { pos: [0.0, 0.06, -0.02], rot: [-0.35, 0.3, 0.25] }, light: { color: '#ffc46b', at: [0, 0.16, 0], power: 1 } };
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
  return { group: g, pose: { pos: [0.004, 0.09, -0.03], rot: [0.08, 0.55, 0] }, light: { color: '#ffcf7a', at: [0, 0.045, 0], power: 1.3 } };
}

// A little sign: a plank board on a post, painted with the sign's own plank pattern.
function sign(block) {
  const g = new THREE.Group();
  part(g, roundedBox(0.016, 0.085, 0.016, 0.006, 3), paint(block.accent || '#8c6a4c'), [0, 0.04, 0]);
  part(g, roundedBox(0.115, 0.072, 0.014, 0.006, 3), faceMaterial(block, 'side', 1), [0, 0.11, 0]);
  return { group: g, pose: { pos: [0.0, 0.06, -0.02], rot: [-0.08, 0.45, -0.06] } };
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
  part(g, roundedBox(0.024, 0.31, 0.024, 0.01, 3), wood, [0, 0.07, 0]);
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
      return { group: g, pose: { pos: [0.0, 0.05, -0.02], rot: [-0.3, 0.3, 0.25] } };
    case 'diamond': {
      const pts = [[0, -0.034], [0.04, 0.004], [0.028, 0.02], [0, 0.02]].map(([x, y]) => new THREE.Vector2(x, y));
      const geo = new THREE.LatheGeometry(pts, 8);
      geo.computeVertexNormals();
      add(new THREE.Mesh(geo, paint('#7fe3e6', { rough: 0.3, glow: 0.25, flat: true })), [0, 0.045, 0], [0.5, 0.4, 0.2], 1.09);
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
      add(new THREE.Mesh(geo, paint('#a86b42')), [0, 0.04, 0], [-1.1, 0.2, 0.1], 1.06);
      break;
    }
    default:
      return null;
  }
  g.scale.setScalar(1.25);
  return { group: g, pose: { pos: [0.004, 0.075, -0.03], rot: [0.12, 0.62, 0] } };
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
  return { group: g, pose: { pos: [0.0, 0.11, -0.03], rot: [0, 0.3, 0] } };
}

// Handle up, left and away from the eye, the broad side of the head turned towards the camera.
const TOOL_POSE = { pos: [0, -0.02, -0.012], rot: [-0.42, -0.08, 0.52] };

export function buildHeld(game, key) {
  if (!key) return null;
  const items = game.items;
  const blockId = items && items.blockOf ? items.blockOf(key) : null;
  if (blockId != null && BLOCKS[blockId]) return blockModel(BLOCKS[blockId]);
  const it = items && items.get ? items.get(key) : null;
  const m = TOOL_RE.exec(key);
  const t = it && it.tool ? { type: it.tool.type, material: it.tool.material } : m ? { type: m[2], material: m[1] } : null;
  if (t && TIER_COLORS[t.material]) return { group: tool(t.type, t.material).group, pose: TOOL_POSE, tool: t.type };
  return material(key) || iconCard(game, key);
}
