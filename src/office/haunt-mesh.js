// Lane H: what the haunt draws with. Everything that crosses over from the island is painted, never grey:
//   PaintBatch      quads in the mesher's vertex layout (render/mesher.js), drawn with the office's memory
//                   material and marked as emitting, which is how a thing is in colour in the grey office
//                   (paint = max(near, memory map, emit)); leaves, grass, flowers, threads of paint
//   SheetBatch      textured sheets with a dissolving edge (the printer's pages)
//   buildSheep()    the island's own sheep (entities/models.js) as painted boxes with an ink hull, its head
//                   and legs on pivots
//   materials       the screen that shows the live island, the wall lit from behind, the shafts of sunlight,
//                   the fireflies: small shaders that write finished display colours, like the island's
import * as THREE from 'three';
import { displayOut } from '../render/shared.js';
import { MODELS } from '../entities/models.js';

export const hex3 = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
// The island's pigments: paint (render/palette, props.js PAINT), leaves, grass, flowers.
export const PIGMENTS = ['#6f8fd6', '#7fb36a', '#f2cf5b', '#d96556', '#9c7cc9', '#6aa7c4', '#e3b24a'].map(hex3);
export const LEAVES = ['#7fb36a', '#a3c45a', '#e3b24a', '#d98a3a', '#9cc46c'].map(hex3);
export const GRASS = hex3('#79a957'), STEM = hex3('#5b8f45'), HEART = hex3('#f2c14e'), HEART_WARM = hex3('#d9893f');
export const PETALS = ['#e4675a', '#f6d55c', '#7f9be0', '#f4f0e4'].map(hex3);

// ---------------------------------------------------------------- painted quads
// Each quad is drawn from both sides (two quads, one wound each way), so it works with the single-sided
// memory material of either layer: nothing new to compile, and the same mesh can join the island.
const UV = [0, 0, 255, 0, 255, 255, 0, 255];
export class PaintBatch {
  constructor(material, parent, maxQuads, order = 0) {
    const nv = maxQuads * 4;
    this.max = maxQuads; this.count = 0;
    this.P = new Float32Array(nv * 3); this.N = new Int8Array(nv * 4); this.C = new Uint8Array(nv * 4);
    this.F = new Uint8Array(nv * 4); this.L = new Uint8Array(nv * 4);
    const g = new THREE.BufferGeometry(), A = (arr, size, norm, dyn) => { const a = new THREE.BufferAttribute(arr, size, norm); if (dyn) a.setUsage(THREE.DynamicDrawUsage); return a; };
    g.setAttribute('position', A(this.P, 3, false, true));
    g.setAttribute('normal', A(this.N, 4, true, true));
    g.setAttribute('acol', A(this.C, 4, true, true));
    g.setAttribute('aacc', A(this.C, 4, true, true));
    g.setAttribute('aface', A(this.F, 4, false, false));
    g.setAttribute('alight', A(this.L, 4, true, true));
    const I = nv > 65535 ? new Uint32Array(maxQuads * 6) : new Uint16Array(maxQuads * 6);
    for (let q = 0; q < maxQuads; q++) { const v = q * 4, i = q * 6; I[i] = v; I[i + 1] = v + 1; I[i + 2] = v + 2; I[i + 3] = v; I[i + 4] = v + 2; I[i + 5] = v + 3; }
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.setDrawRange(0, 0);
    for (let v = 0; v < nv; v++) { this.F[v * 4] = UV[(v % 4) * 2]; this.F[v * 4 + 1] = UV[(v % 4) * 2 + 1]; this.L[v * 4] = 255; this.L[v * 4 + 2] = 255; this.L[v * 4 + 3] = 255; this.C[v * 4 + 3] = 255; }
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
    this.geometry = g;
    parent.add(this.mesh);
  }
  // colour of quad q (bytes, sRGB); `top` (optional) for its two far corners (c and d)
  tint(q, rgb, top) {
    const C = this.C, t = top || rgb;
    for (let k = 0; k < 4; k++) { const o = (q * 4 + k) * 4, c = k < 2 ? rgb : t; C[o] = c[0]; C[o + 1] = c[1]; C[o + 2] = c[2]; }
  }
  // corners a, b, c, d counter-clockwise seen from its front
  put(q, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    const P = this.P, o = q * 12;
    P[o] = ax; P[o + 1] = ay; P[o + 2] = az; P[o + 3] = bx; P[o + 4] = by; P[o + 5] = bz;
    P[o + 6] = cx; P[o + 7] = cy; P[o + 8] = cz; P[o + 9] = dx; P[o + 10] = dy; P[o + 11] = dz;
    let nx = (by - ay) * (dz - az) - (bz - az) * (dy - ay), ny = (bz - az) * (dx - ax) - (bx - ax) * (dz - az), nz = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx = Math.round(nx / l * 127); ny = Math.round(ny / l * 127); nz = Math.round(nz / l * 127);
    const N = this.N;
    for (let k = 0; k < 4; k++) { const i = (q * 4 + k) * 4; N[i] = nx; N[i + 1] = ny; N[i + 2] = nz; }
  }
  // the same sheet from both sides: quads q and q + 1
  put2(q, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) {
    this.put(q, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz);
    this.put(q + 1, bx, by, bz, ax, ay, az, dx, dy, dz, cx, cy, cz);
  }
  hide(q, n = 1) { this.P.fill(0, q * 12, (q + n) * 12); }
  // how strongly every quad emits (1: painted and softly glowing, as in the office; 0: an ordinary surface
  // the island paints and lights itself)
  emit(v) { const e = Math.round(Math.min(1, Math.max(0, v)) * 255), L = this.L; for (let i = 3; i < L.length; i += 4) L[i] = e; this.geometry.attributes.alight.needsUpdate = true; }
  commit(count = this.count, colours = false) {
    this.count = Math.min(this.max, count);
    const at = this.geometry.attributes;
    at.position.needsUpdate = true; at.normal.needsUpdate = true;
    if (colours) { at.acol.needsUpdate = true; at.aacc.needsUpdate = true; }
    this.geometry.setDrawRange(0, this.count * 6);
    this.mesh.visible = this.count > 0;
  }
}

// ---------------------------------------------------------------- sheets (the printer's pages)
// One quad a sheet, seen from both sides: the painting on its front, blank paper (the painting just showing
// through) on its back. `fade` 1..0 dissolves it in blotches, the way paint soaks into paper.
export class SheetBatch {
  constructor(texture, cells, parent, max, order = 2) {
    this.max = max; this.cells = cells;
    this.P = new Float32Array(max * 12); this.U = new Float32Array(max * 8); this.A = new Float32Array(max * 8);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.U, 2).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSheet', new THREE.BufferAttribute(this.A, 2).setUsage(THREE.DynamicDrawUsage));
    const I = new Uint16Array(max * 6);
    for (let q = 0; q < max; q++) { const v = q * 4, i = q * 6; I[i] = v; I[i + 1] = v + 1; I[i + 2] = v + 2; I[i + 3] = v; I[i + 4] = v + 2; I[i + 5] = v + 3; }
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPics: { value: texture }, uPaper: { value: new THREE.Vector3(0.965, 0.945, 0.89) } },
      side: THREE.DoubleSide,
      vertexShader: 'attribute vec2 aSheet; varying vec2 vUv; varying vec2 vSheet;\nvoid main(){ vUv = uv; vSheet = aSheet; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform sampler2D uPics; uniform vec3 uPaper; varying vec2 vUv; varying vec2 vSheet;',
        'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
        'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
        'void main(){',
        '  float n = n2(vUv * vec2(46.0, 11.0) + vSheet.y * 17.0) * 0.6 + n2(vUv * vec2(170.0, 40.0)) * 0.4;',
        '  if (vSheet.x < 0.999 && n > vSheet.x * 1.15 - 0.05) discard;',
        '  vec3 c = texture2D(uPics, vUv).rgb;',
        '  if (!gl_FrontFacing) c = mix(uPaper, c, 0.14) * 0.97;',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'].join('\n'),
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order; this.mesh.visible = false;
    this.geometry = g;
    parent.add(this.mesh);
  }
  // sheet q: centre c, half-axes ex (its width) and ey (its height) as [x, y, z], picture `pic`, fade 1..0
  put(q, c, ex, ey, pic, fade, seed) {
    const P = this.P, o = q * 12, U = this.U, A = this.A, u0 = pic / this.cells, u1 = (pic + 1) / this.cells;
    P[o] = c.x - ex.x - ey.x; P[o + 1] = c.y - ex.y - ey.y; P[o + 2] = c.z - ex.z - ey.z;
    P[o + 3] = c.x + ex.x - ey.x; P[o + 4] = c.y + ex.y - ey.y; P[o + 5] = c.z + ex.z - ey.z;
    P[o + 6] = c.x + ex.x + ey.x; P[o + 7] = c.y + ex.y + ey.y; P[o + 8] = c.z + ex.z + ey.z;
    P[o + 9] = c.x - ex.x + ey.x; P[o + 10] = c.y - ex.y + ey.y; P[o + 11] = c.z - ex.z + ey.z;
    const uo = q * 8;
    U[uo] = u0; U[uo + 1] = 0; U[uo + 2] = u1; U[uo + 3] = 0; U[uo + 4] = u1; U[uo + 5] = 1; U[uo + 6] = u0; U[uo + 7] = 1;
    for (let k = 0; k < 4; k++) { A[uo + k * 2] = fade; A[uo + k * 2 + 1] = seed; }
  }
  commit(count) {
    const at = this.geometry.attributes;
    at.position.needsUpdate = true; at.uv.needsUpdate = true; at.aSheet.needsUpdate = true;
    this.geometry.setDrawRange(0, Math.min(this.max, count) * 6);
    this.mesh.visible = count > 0;
  }
}

// ---------------------------------------------------------------- the sheep
// The island's sheep model, part by part: the body and fleece fixed, the head and the four legs each in a
// group at its pivot (legs swing about x, the head turns and nods). Painted boxes in the mesher's layout
// with an ink hull behind them, as the island's creatures have.
const FACES = [
  { n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] }, { n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] }, { n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] }, { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];
const CORN = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
// boxes (models.js shape) -> a geometry the memory material reads, about `pivot`; grow: metres added to
// every half-size (the ink hull)
function boxGeometry(boxes, pivot, grow, tintFn) {
  const n = boxes.length * 24, P = new Float32Array(n * 3), N = new Int8Array(n * 4), C = new Uint8Array(n * 4), F = new Uint8Array(n * 4), L = new Uint8Array(n * 4), I = new Uint16Array(boxes.length * 36);
  const eul = new THREE.Euler(), off = new THREE.Vector3(), nrm = new THREE.Vector3();
  let v = 0, ii = 0;
  for (const b of boxes) {
    const hs = [b.s[0] / 2 + grow, b.s[1] / 2 + grow, b.s[2] / 2 + grow], col = tintFn(b);
    if (b.rot) eul.set(b.rot[0], b.rot[1], b.rot[2]);
    for (const f of FACES) {
      const hu = Math.abs(f.u[0] * hs[0] + f.u[1] * hs[1] + f.u[2] * hs[2]), hv = Math.abs(f.v[0] * hs[0] + f.v[1] * hs[1] + f.v[2] * hs[2]), hn = Math.abs(f.n[0] * hs[0] + f.n[1] * hs[1] + f.n[2] * hs[2]);
      const s = v;
      for (let k = 0; k < 4; k++) {
        const [su, sv] = CORN[k];
        off.set(f.n[0] * hn + su * f.u[0] * hu + sv * f.v[0] * hv, f.n[1] * hn + su * f.u[1] * hu + sv * f.v[1] * hv, f.n[2] * hn + su * f.u[2] * hu + sv * f.v[2] * hv);
        nrm.set(f.n[0], f.n[1], f.n[2]);
        if (b.rot) { off.applyEuler(eul); nrm.applyEuler(eul); }
        P[v * 3] = b.c[0] + off.x - pivot[0]; P[v * 3 + 1] = b.c[1] + off.y - pivot[1]; P[v * 3 + 2] = b.c[2] + off.z - pivot[2];
        N[v * 4] = Math.round(nrm.x * 127); N[v * 4 + 1] = Math.round(nrm.y * 127); N[v * 4 + 2] = Math.round(nrm.z * 127);
        C[v * 4] = col[0]; C[v * 4 + 1] = col[1]; C[v * 4 + 2] = col[2]; C[v * 4 + 3] = 255;
        F[v * 4] = UV[k * 2]; F[v * 4 + 1] = UV[k * 2 + 1];
        L[v * 4] = 255; L[v * 4 + 2] = 255; L[v * 4 + 3] = 255;
        v++;
      }
      I[ii++] = s; I[ii++] = s + 1; I[ii++] = s + 2; I[ii++] = s; I[ii++] = s + 2; I[ii++] = s + 3;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true));
  g.setAttribute('acol', new THREE.BufferAttribute(C, 4, true));
  g.setAttribute('aacc', new THREE.BufferAttribute(C, 4, true));
  g.setAttribute('aface', new THREE.BufferAttribute(F, 4, false));
  g.setAttribute('alight', new THREE.BufferAttribute(L, 4, true));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  return g;
}

export function inkMaterial() {
  return displayOut(new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4f3f35), side: THREE.BackSide }), false);
}

// -> { root, head, legs: [fl, fr, bl, br], body, ink } ; root's origin is the feet, it faces -z
export function buildSheep(material, fleece = '#f2eee6') {
  const model = MODELS.sheep, wool = hex3(fleece), ink = inkMaterial();
  const tint = b => { const c = hex3(b.col); return b.dye ? [c[0] * wool[0] / 255, c[1] * wool[1] / 255, c[2] * wool[2] / 255] : c; };
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const part = (ids, pivot, parent) => {
    const boxes = model.boxes.filter(b => ids.includes(b.p)), g = new THREE.Group();
    g.position.set(pivot[0], pivot[1], pivot[2]);
    const m = new THREE.Mesh(boxGeometry(boxes, pivot, 0, tint), material);
    const hull = new THREE.Mesh(boxGeometry(boxes.filter(b => b.ol), pivot, model.outline * 0.8, () => [0, 0, 0]), ink);
    for (const o of [m, hull]) { o.frustumCulled = false; g.add(o); }
    parent.add(g);
    return g;
  };
  part([0, 8], [0, 0, 0], body);
  const head = part([1], model.pivots[1], body);
  const legs = [2, 3, 4, 5].map(p => part([p], model.pivots[p], root));
  return { root, body, head, legs, ink };
}

// ---------------------------------------------------------------- small shaders
const NOISE2 = [
  'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
].join('\n');
const VERT_UV = 'varying vec2 vUv; varying vec3 vW;\nvoid main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';

// The screen as a window: the island view's texture as it is (finished display colours).
export function screenMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: texture } },
    vertexShader: VERT_UV,
    fragmentShader: 'uniform sampler2D uMap; varying vec2 vUv;\nvoid main(){ gl_FragColor = vec4(texture2D(uMap, vUv).rgb, 1.0); }',
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
}
// Your own screen as a window that opens the way watercolour soaks through paper. uReveal 0..1 spreads it
// from uOrigin (0..1 across the screen, v from the bottom) to uReach (screen heights) and beyond: an uneven
// wet edge in slow lobes with a finer fray, and just behind the edge a band where the pigment has gathered,
// richer and a little darker. Drawn broad enough to read from across the room. At 1 the whole screen
// shows, untouched. uAlpha fades it away.
export function windowMaterial(texture) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: texture }, uReveal: { value: 1 }, uOrigin: { value: new THREE.Vector2(0.5, 0.5) }, uAspect: { value: 1.6 }, uReach: { value: 1 }, uAlpha: { value: 1 } },
    vertexShader: VERT_UV,
    fragmentShader: [
      'uniform sampler2D uMap; uniform float uReveal; uniform vec2 uOrigin; uniform float uAspect; uniform float uReach; uniform float uAlpha; varying vec2 vUv;', NOISE2,
      'void main(){',
      '  vec3 c = texture2D(uMap, vUv).rgb;',
      '  float a = uAlpha;',
      '  if (uReveal < 1.0) {',
      '    vec2 q = vUv * vec2(uAspect, 1.0), p = q - uOrigin * vec2(uAspect, 1.0);',
      '    float d = length(p);',
      '    float n = n2(q * 2.6 + 1.7) * 0.6 + n2(q * 8.0 + 5.1) * 0.22 + 0.09 * (1.0 + sin(atan(p.y, p.x) * 3.0 + 1.3));',
      '    float edge = (uReveal * uReach * 1.5 + 0.02) * (0.7 + 0.5 * n) - d;',      // > 0 where the paper is wet
      '    if (edge <= 0.0) discard;',
      '    float rim = 1.0 - smoothstep(0.03, 0.2, edge);',
      '    float g = dot(c, vec3(0.2126, 0.7152, 0.0722));',
      '    vec3 rich = clamp(vec3(g) + (c - vec3(g)) * 2.4, 0.0, 1.0) * 0.7;',
      '    c = mix(c, rich, rim * 0.9);',
      '    a *= smoothstep(0.0, 0.015, edge);',
      '  }',
      '  gl_FragColor = vec4(c, a);',
      '}'].join('\n'),
    transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
}
// Light the screen throws on the desk in front of it: a soft additive pool.
export function poolMaterial(colour) {
  return new THREE.ShaderMaterial({
    uniforms: { uCol: { value: colour }, uV: { value: 0 } },
    vertexShader: VERT_UV,
    fragmentShader: 'uniform vec3 uCol; uniform float uV; varying vec2 vUv;\nvoid main(){ vec2 p = (vUv - vec2(0.5, 0.0)) * vec2(2.0, 1.0); float a = smoothstep(1.0, 0.0, length(p)); gl_FragColor = vec4(uCol * a * a * uV, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
// The far wall, lit from behind like paper: a soft glow of the island's night, brightest along the horizon,
// and the horizon itself (a canvas of thin lines: trees, the hill, a moon) drawn in chalk light.
export function wallMaterial(lines, time) {
  return new THREE.ShaderMaterial({
    uniforms: { uLines: { value: lines }, uV: { value: 0 }, uTime: time },
    vertexShader: VERT_UV,
    fragmentShader: [
      'uniform sampler2D uLines; uniform float uV; uniform float uTime; varying vec2 vUv; varying vec3 vW;', NOISE2,
      'void main(){',
      '  vec3 t = texture2D(uLines, vUv).rgb;',
      '  float grain = 0.8 + 0.4 * n2(vW.zy * 2.3 + vW.x) * (0.75 + 0.5 * n2(vW.zy * 0.6 + uTime * 0.02));',
      '  float band = exp(-pow((vUv.y - 0.34) * 2.6, 2.0));',                       // the horizon's own light
      '  vec2 e = min(vUv, 1.0 - vUv);',
      '  float edge = smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.16, e.y);',
      '  vec3 night = mix(vec3(0.10, 0.13, 0.26), vec3(0.34, 0.36, 0.5), band);',
      '  vec3 c = night * (0.55 + 0.45 * band) * grain + vec3(0.95, 0.9, 0.74) * t.g * 0.85 + vec3(0.9, 0.86, 0.7) * t.r * 0.5;',
      '  gl_FragColor = vec4(c * edge * uV, 1.0);',
      '}'].join('\n'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
// Sunlight through the blinds: long warm shafts across the floor, one for every gap between the slats,
// widening and softening as they run from the window.
export function sunMaterial(time) {
  return new THREE.ShaderMaterial({
    uniforms: { uV: { value: 0 }, uTime: time, uBars: { value: 7 } },
    vertexShader: VERT_UV,
    fragmentShader: [
      'uniform float uV; uniform float uTime; uniform float uBars; varying vec2 vUv; varying vec3 vW;', NOISE2,
      'void main(){',
      // u across the window, v from the wall out into the room; the shafts lean and fan a little
      '  float u = (vUv.x - 0.5) * (1.0 - 0.22 * vUv.y) + 0.5 + (vUv.y) * 0.1;',
      '  float f = fract(u * uBars + 0.5 * n2(vec2(vUv.y * 2.0, 3.0)) * 0.12);',
      '  float soft = mix(0.05, 0.2, vUv.y);',
      '  float bar = smoothstep(0.14, 0.14 + soft, f) * (1.0 - smoothstep(0.86 - soft, 0.86, f));',
      '  float along = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));',
      '  float side = smoothstep(0.0, 0.06, vUv.x) * (1.0 - smoothstep(0.94, 1.0, vUv.x));',
      '  float wc = 0.78 + 0.4 * n2(vW.xz * 1.6 + uTime * 0.02);',
      '  gl_FragColor = vec4(vec3(1.0, 0.8, 0.46) * bar * along * side * wc * uV * 0.6, 1.0);',
      '}'].join('\n'),
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
// Fireflies: small warm lights that pulse, each on its own beat.
export function fireflyMaterial(time) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uV: { value: 0 }, uPx: { value: 800 } },
    vertexShader: [
      'attribute vec2 aFly; uniform float uTime; uniform float uV; uniform float uPx; varying float vA;',
      'void main(){',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  float pulse = 0.55 + 0.45 * sin(uTime * (1.3 + aFly.x * 1.4) + aFly.x * 40.0);',
      '  vA = pulse * smoothstep(aFly.y, aFly.y + 0.12, uV);',
      '  gl_PointSize = max(2.5, (0.1 + 0.05 * aFly.x) * uPx / max(0.1, -mv.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}'].join('\n'),
    fragmentShader: 'varying float vA;\nvoid main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float core = smoothstep(0.32, 0.0, d); float halo = smoothstep(1.0, 0.0, d); gl_FragColor = vec4(vec3(1.0, 0.86, 0.42) * (core * 0.9 + halo * halo * 0.4) * vA, 1.0); }',
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}
