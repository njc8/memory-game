// The memory material: the prototype's watercolour-and-pencil shader (memory-walk.html MEM_PARS / MEM_MAIN)
// on top of MeshStandardMaterial, ported to the packed chunk vertices (see mesher.js) and extended with
//   - the pattern library (patterns.js) with accent colours,
//   - sky light and block light from the light grid (caves dark and torch-lit, never pure black: a pitch-dark
//     spot becomes a deep indigo wash drawn in chalk, the same language as night),
//   - emissive vertices (lantern bodies, torch flames) that stay painted and glow,
//   - a shadow strength uniform (shadows fade out as the sun or moon reaches the horizon),
//   - the colour level (uColour = strength, radius of the paint around you; colour.js),
//   - a top to the memory map's paint (uMemTop; out of reach by default, so the island's map paints at any
//     height; the office's map stops at about desk height on its walls),
//   - a soft self-light for what the memory map paints (uMemLit; 0 by default, so on the island the dark
//     takes a painted place like any other; in the office painted things still read with the lights out),
//   - ink lines that belong to the sketch only: once a place is painted it is pure watercolour, its patterns
//     a deeper shade of the same pigment (pitch-dark spots keep their chalk lines, the language of darkness).
// Variants: solid, water (IS_WATER, transparent) and glass (IS_GLASS, transparent).
import * as THREE from 'three';
import { GLSL_TONE, GLSL_NOISE, palette } from './shared.js';
import { GLSL_PATTERNS } from './patterns.js';

export function createMemoryUniforms(config) {
  const r = config.render;
  return {
    uPaper: { value: palette.paper }, uInk: { value: palette.ink },
    uDarkPaper: { value: new THREE.Vector3() }, uChalk: { value: new THREE.Vector3() },
    uMem: { value: null }, uWorld: { value: new THREE.Vector2(config.world.sx, config.world.sz) },
    uPaint: { value: new THREE.Vector2(r.paint[0], r.paint[1]) }, uSketch: { value: new THREE.Vector2(r.sketch[0], r.sketch[1]) },
    uExposure: palette.exposure, uTime: { value: 0 }, uNight: { value: 0 }, uShadowTint: { value: new THREE.Vector3(0.8, 0.82, 0.95) },
    uBlockLight: { value: new THREE.Color(1, 0.6, 0.25) }, uEmitI: { value: 1 }, uShadowK: { value: 1 },
    uLamp: { value: 0 }, uCamDark: { value: 0 }, uColour: { value: new THREE.Vector2(1, 1) },
    // how high the memory map paints: full below x, gone by y (world height). So far up that the island's
    // map paints at any height, exactly as before; the office sets it so its map stops below the ceiling.
    uMemTop: { value: new THREE.Vector2(1e9, 2e9) },
    // how much of its colour a surface the memory map paints keeps out of every light's reach, 0..1.
    // 0 on the island (the dark takes a painted place like any other, exactly as before); the office sets
    // it, so what its haunt has painted still reads when the room's lights are gone.
    uMemLit: { value: 0 },
  };
}

const VERT_PARS = /* glsl */`
attribute vec4 acol; attribute vec4 aacc; attribute vec4 aface; attribute vec4 alight;
varying vec3 vCol; varying vec3 vAcc; varying float vAo; varying vec2 vUvf; varying vec4 vEdges; varying float vKind;
varying vec3 vWorld; varying vec3 vWN; varying vec3 vLit;
vec3 memLin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
`;
const VERT_MAIN = /* glsl */`
vCol = memLin(acol.rgb); vAcc = memLin(aacc.rgb); vAo = alight.z; vLit = alight.xyw;
vUvf = aface.xy / 255.0; vKind = aface.z;
float eb = aface.w;
vEdges = vec4(mod(eb, 2.0), mod(floor(eb / 2.0), 2.0), mod(floor(eb / 4.0), 2.0), floor(eb / 8.0));
vWN = normalize(mat3(modelMatrix) * normal);
vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;

const FRAG_PARS = /* glsl */`
uniform vec3 uPaper; uniform vec3 uInk; uniform vec3 uDarkPaper; uniform vec3 uChalk;
uniform sampler2D uMem; uniform vec2 uWorld; uniform vec2 uPaint; uniform vec2 uSketch;
uniform float uExposure; uniform float uTime; uniform float uNight; uniform vec3 uShadowTint;
uniform vec3 uBlockLight; uniform float uEmitI; uniform float uShadowK; uniform float uLamp; uniform float uCamDark;
uniform vec2 uColour;
uniform vec2 uMemTop;
uniform float uMemLit;
varying vec3 vCol; varying vec3 vAcc; varying float vAo; varying vec2 vUvf; varying vec4 vEdges; varying float vKind;
varying vec3 vWorld; varying vec3 vWN; varying vec3 vLit;
${GLSL_TONE}
${GLSL_NOISE}
float memLum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
#ifndef MEM_NEED
#define MEM_NEED(c) (c)
#endif
${GLSL_PATTERNS}
float gDist; vec3 gPat; float gDark; float gBlk;
`;

// After the shadow helpers: let uShadowK fade every directional shadow toward none. Once it has faded to
// none (the night, the sun at the horizon) mix(1.0, shadow, 0.0) is exactly 1.0, so the soft shadow's 16
// taps are not read at all (MEM_NEED: tests read them anyway).
const SHADOW_FADE = /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float memGetShadow(sampler2D sm, vec2 size, float bias, float radius, vec4 coord){
  if (!MEM_NEED(uShadowK > 0.0)) return 1.0;
  return mix(1.0, getShadow(sm, size, bias, radius, coord), uShadowK);
}
#define getShadow memGetShadow
#endif
`;

// Albedo: base colour, accent where the pattern puts it, ambient occlusion. Emissive vertices glow.
const COLOR_STAGE = /* glsl */`
gDist = distance(vWorld, cameraPosition);
vec2 fw = fwidth(vUvf);
vec3 cell = floor(vWorld - vWN * 0.5);
vec3 accCol = vAcc;
gPat = vec3(0.0);
#ifndef IS_WATER
int kind = int(vKind + 0.5);
if (gDist < 64.0) gPat = memPattern(kind, vUvf, vWorld, fw, cell, vWN, accCol);
float pf = 1.0 - smoothstep(16.0, 38.0, gDist);
gPat.y = mix(gPat.y, memAccAvg(kind), smoothstep(26.0, 60.0, gDist));
gPat.x *= pf; gPat.z *= pf;
#endif
vec3 albedo = vCol;
#ifndef IS_GLASS
albedo = mix(albedo, accCol, gPat.y);
#endif
diffuseColor.rgb = albedo * vAo;
// flames and lantern bodies glow at full strength wherever the sky does not reach them
totalEmissiveRadiance += albedo * vLit.z * mix(uEmitI, 2.4, 1.0 - pow(vLit.x, 1.6));
`;

// Light from the grid: sun and sky scaled by a curve of the sky light that reaches this spot, warm block light
// added. Block light falls off like the prototype's lantern point lights (about 1 / distance squared, the
// distance read back from the light level) and counts in full wherever the sky does not reach (a torch in a
// cave at noon is as bright as at night); under open daylight it is only a warm tint.
const LIGHT_STAGE = /* glsl */`
float skyK = pow(vLit.x, 1.6);
reflectedLight.directDiffuse *= skyK; reflectedLight.indirectDiffuse *= skyK;
reflectedLight.directSpecular *= skyK; reflectedLight.indirectSpecular *= skyK;
float dB = 15.0 * (1.0 - vLit.y);
gBlk = vLit.y > 0.004 ? min(1.6, 6.0 / ((dB + 1.0) * (dB + 1.0))) * (1.0 - smoothstep(10.0, 14.5, dB)) : 0.0;
gBlk *= mix(0.25, 1.0, max(uLamp, 1.0 - skyK));
reflectedLight.indirectDiffuse += diffuseColor.rgb * uBlockLight * gBlk;
gDark = (1.0 - smoothstep(0.03, 0.5, max(pow(vLit.x, 1.4), pow(vLit.y, 1.6)))) * (1.0 - vLit.z);
`;

// Paint where you are and where you have been; pencil sketch farther out; blank paper beyond.
// The paint around you follows the colour level (uColour.x strength, uColour.y radius); the memory map
// (where you have been, stamps) paints whatever the level. Ink lines, hatching and ink patterns are the
// sketch's: they fade out as the paint rises, so a remembered place shows only watercolour.
// The watercolour (col, painted) and the pencil (the ink lines L and the hatching) are each worked out only
// where they show: the paint where pow(paint, 0.8) > 0, the lines where the sketch is not wholly painted
// over (paint < 1) or the dark draws them in chalk, and within that the ink only near an inked edge and the
// hatching only in shade. Where a part is skipped its value or its weight below is exactly 0
// (mix(sketchC, painted, 0), mix(sketchC, painted, 1), mix(paperL, memC, 0)), so every pixel is what the
// full sum gives; derivatives are taken before any branch. Water's ripples are its paint and glass's lines
// make its alpha, so both always draw their lines. Tests define MEM_NEED(c) as true to work out everything.
const MEM_MAIN = /* glsl */`
{
  vec3 lin = gl_FragColor.rgb;
  float d = gDist;
  float glow = vLit.z;
  float n = mFbm(vWorld * 0.13);
  float mem = texture2D(uMem, vWorld.xz / uWorld).r * (1.0 - smoothstep(uMemTop.x, uMemTop.y, vWorld.y + (n - 0.5) * 0.8));
  float paintNear = uColour.x * (1.0 - smoothstep(uPaint.x * uColour.y, uPaint.y * uColour.y, d + (n - 0.5) * 10.0 * uColour.y));
  float paint = clamp(max(max(paintNear, mem), glow), 0.0, 1.0);
  float sketch = 1.0 - smoothstep(uSketch.x, uSketch.y, d + (n - 0.5) * 20.0);
  sketch = max(max(sketch, smoothstep(0.02, 0.2, mem)), glow);
  float lightF = max(memLum(totalDiffuse) / max(memLum(diffuseColor.rgb), 0.02), gBlk * 1.5);
  float shade = clamp(1.0 - smoothstep(0.25, 0.9, lightF), 0.0, 1.0) * (1.0 - glow);
  float shadeAo = clamp(max(shade, (1.0 - vAo) * 1.2), 0.0, 1.0);
  // what the memory map paints may light itself (uMemLit; the office): out of the light's reach it keeps
  // its own pigment, a little muted, a surface's colour and never a glow. On the island memLit is 0.
  float memLit = uMemLit * mem;
  // darkness: away from sky and lamps the paint turns to a deep indigo wash drawn in chalk. The paper itself
  // turns indigo only while you stand in the dark too; seen from the daylight, a far cave stays a pencil
  // sketch on paper (hatched), never a dark fill.
  float dark = gDark * (1.0 - memLit);
  float darkP = dark * uCamDark;
  vec3 paperL = mix(uPaper, uDarkPaper, darkP);
  vec3 inkL = mix(uInk, uChalk, darkP);
  vec3 inkP = mix(uInk, uChalk, dark);
  float pk = pow(paint, 0.8);
  bool needPaint = MEM_NEED(sketch > 0.0 && pk > 0.0);
#if defined(IS_WATER) || defined(IS_GLASS)
  bool needLines = true;
#else
  bool needLines = MEM_NEED(sketch > 0.0 && (paint < 1.0 || dark > 0.0));
#endif
  vec3 col = vec3(0.0);
  if (needPaint) {
    vec3 pig = memSRGB(clamp(diffuseColor.rgb, 0.0, 1.0));
    col = memSRGB(memACES(lin));
    col = mix(col, pig * uShadowTint, shadeAo * 0.6);
    col = mix(col, pig * 0.85, memLit * gDark);
    col *= 0.87 + 0.26 * mFbm(vWorld * 0.32 + 5.0);
    col *= 0.94 + 0.12 * mNoise(vWorld * 5.3);
    col = mix(col, mix(uDarkPaper, pig, 0.2) * (0.9 + 0.2 * n), dark);
    col = mix(col, mix(uPaper, uDarkPaper, dark), 0.1);
    // where a wash ends the pigment pools a little (soft and wide, never a drawn line)
    float rim = smoothstep(0.1, 0.4, paint) * (1.0 - smoothstep(0.4, 0.8, paint));
    col *= 1.0 - 0.12 * rim;
#ifdef IS_WATER
    col *= 0.93 + 0.12 * smoothstep(0.45, 0.62, mNoise(vec3(vWorld.x * 0.25, 0.0, vWorld.z * 1.6 + uTime * 0.15)));
#endif
  }
  float L = 0.0; float hatch = 0.0;
#ifdef IS_WATER
  float rows = vWorld.z * 0.9 + sin(vWorld.x * 0.45) * 0.35;
  float rr = abs(fract(rows) - 0.5);
  float seg = step(0.5, mNoise(vec3(vWorld.x * 0.5, floor(rows), 3.0)));
  L = smoothstep(0.43, 0.48, rr) * seg * 0.85;
#else
  vec2 fw2v = fwidth(vUvf);
  float fw2 = (fw2v.x + fw2v.y) * 4.0;
  if (needLines) {
    // an ink line reaches at most lw + fw * 1.5 + 0.004 into the face from an inked edge (lw is at most
    // 0.0475): farther in from every inked edge, or past 88 blocks, L is exactly 0
    vec4 inkReach = step(vec4(vUvf.x, 1.0 - vUvf.x, vUvf.y, 1.0 - vUvf.y), vec4(fw2v.xx, fw2v.yy) * 1.5 + 0.052);
    if (MEM_NEED(dot(vEdges, inkReach) > 0.0 && d < 89.0)) {
      float lw = 0.03 + (mNoise(vWorld * 2.3) - 0.5) * 0.035;
      L = max(L, vEdges.x * (1.0 - smoothstep(lw, lw + fw2v.x * 1.5 + 0.004, vUvf.x)));
      L = max(L, vEdges.y * (1.0 - smoothstep(lw, lw + fw2v.x * 1.5 + 0.004, 1.0 - vUvf.x)));
      L = max(L, vEdges.z * (1.0 - smoothstep(lw, lw + fw2v.y * 1.5 + 0.004, vUvf.y)));
      L = max(L, vEdges.w * (1.0 - smoothstep(lw, lw + fw2v.y * 1.5 + 0.004, 1.0 - vUvf.y)));
      L *= 0.6 + 0.4 * smoothstep(0.3, 0.6, mNoise(vWorld * 1.9 + 4.0));
    }
    // the hatching is exactly 0 in the light (max(shade, dark) <= 0.45) and past 45 blocks
    if (MEM_NEED(max(shade, dark) > 0.45 && d < 46.0)) {
      float hs = (vUvf.x + vUvf.y) * 4.0 + (mNoise(vWorld * 3.0) - 0.5) * 0.5;
      float hl = abs(fract(hs) - 0.5);
      hatch = smoothstep(0.43 - fw2, 0.465, hl) * step(0.4, mNoise(vWorld * 1.3 + floor(hs) * 3.1)) * smoothstep(0.45, 0.85, max(shade, dark));
      hatch *= 1.0 - smoothstep(20.0, 45.0, d);
    }
  }
#endif
  L *= 1.0 - smoothstep(55.0, 88.0, d);
  float soft = 1.0 - 0.45 * max(uNight, dark);
  float patP = gPat.x * (1.0 - 0.65 * dark);
  // ink only where the world is still a sketch (and in the pitch dark, drawn in chalk)
  float inkK = max(1.0 - smoothstep(0.1, 0.5, paint), dark);
#ifdef IS_WATER
  float pigK = L * 0.5;                         // ripples: a deeper stroke of the same wash
#else
  float pigK = patP;                            // plank seams, ore flecks: deeper pigment, not ink
#endif
  vec3 painted = col * (1.0 - 0.15 * pigK * soft * (1.0 - dark));
  painted = mix(painted, inkP, max(L * 0.55, patP * 0.38) * soft * dark);
  vec3 sketchC = mix(paperL, inkL, 0.025 + max(shade, dark * 0.6) * 0.045);
  sketchC = mix(sketchC, inkL, hatch * 0.22 * inkK);
  sketchC = mix(sketchC, inkL, max(L * 0.75, max(patP, gPat.z) * 0.42) * inkK);
  vec3 memC = mix(sketchC, painted, pk);
  gl_FragColor.rgb = mix(paperL, memC, sketch);
#ifdef IS_WATER
  gl_FragColor.a = mix(0.96, 0.84, paint);
#endif
#ifdef IS_GLASS
  float glint = gPat.y * (1.0 - 0.5 * dark);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(vec3(1.0, 0.99, 0.96), paperL, 0.25), glint * 0.85);
  gl_FragColor.a = clamp(mix(0.16, 0.28, sketch) + max(L, gPat.x) * 0.7 + glint * 0.65, 0.0, 0.95);
#endif
}
`;

// variant: 'solid' | 'water' | 'glass'
export function createMemoryMaterial(uniforms, variant = 'solid') {
  const water = variant === 'water', glass = variant === 'glass';
  const m = new THREE.MeshStandardMaterial({
    roughness: water ? 0.4 : glass ? 0.3 : 0.95, metalness: 0,
    transparent: water || glass, depthWrite: !(water || glass),
  });
  if (water) m.defines = { IS_WATER: '' };
  if (glass) m.defines = { IS_GLASS: '' };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + VERT_PARS)
      .replace('#include <project_vertex>', '#include <project_vertex>\n' + VERT_MAIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SHADOW_FADE)
      .replace('#include <color_fragment>', COLOR_STAGE)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + LIGHT_STAGE)
      .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n' + MEM_MAIN);
  };
  m.customProgramCacheKey = () => 'lantern-memory-' + variant;
  return m;
}

// Buffers from mesher.js -> a BufferGeometry with the attribute names the memory material reads.
// The CPU copies are dropped once uploaded (the mesher keeps its own scratch), and the bounds are set
// from the chunk extents so nothing walks the vertices again.
function dropArray() { this.array = null; }
export function geometryFromMesh(m, bounds) {
  const g = new THREE.BufferGeometry();
  const attr = (arr, size, normalized) => new THREE.BufferAttribute(arr, size, normalized).onUpload(dropArray);
  g.setAttribute('position', attr(m.position, 3, false));
  g.setAttribute('normal', attr(m.normal, 4, true));
  g.setAttribute('acol', attr(m.color, 4, true));
  g.setAttribute('aacc', attr(m.accent, 4, true));
  g.setAttribute('aface', attr(m.face, 4, false));
  g.setAttribute('alight', attr(m.light, 4, true));
  g.setIndex(attr(m.index, 1, false));
  if (bounds) {
    g.boundingBox = new THREE.Box3(new THREE.Vector3(bounds.x0, m.minY, bounds.z0), new THREE.Vector3(bounds.x1, m.maxY, bounds.z1));
    g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  } else {
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  return g;
}
