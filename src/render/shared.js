// Shared rendering helpers every lane may import. Owned by the orchestrator: ask before changing.
//
// THE COLOUR PIPELINE (read this before writing any material):
// The world renders into a multisampled render target, then a "paper" post pass draws it to the screen.
// three.js r159 does NOT tone-map or sRGB-encode when rendering into a render target, so every material
// that draws into the scene must do that itself:
//   - chunk materials (render lane) inline memSRGB(memACES(...)) in their own shader;
//   - every other material (mobs, hand, particles, lines, sprites) MUST be wrapped with displayOut(mat, lit).
// A material that skips this looks too dark and too saturated.
import * as THREE from 'three';

export const GLSL_TONE = [
  'vec3 memRRT(vec3 v){ vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }',
  'vec3 memACES(vec3 c){',
  '  const mat3 mi = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));',
  '  const mat3 mo = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));',
  '  c *= uExposure / 0.6; c = mi * c; c = memRRT(c); c = mo * c; return clamp(c, 0.0, 1.0); }',
  'vec3 memSRGB(vec3 c){ c = max(c, vec3(0.0)); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }',
].join('\n');

export const GLSL_NOISE = [
  'float mHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
  'float mNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);',
  '  return mix(mix(mix(mHash(i), mHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(mHash(i + vec3(0.0, 1.0, 0.0)), mHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
  '             mix(mix(mHash(i + vec3(0.0, 0.0, 1.0)), mHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(mHash(i + vec3(0.0, 1.0, 1.0)), mHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }',
  'float mFbm(vec3 p){ float s = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { s += a * mNoise(p); p = p * 2.07 + 1.3; a *= 0.5; } return s / 0.875; }',
].join('\n');

// Live palette. The renderer writes it every frame from the time of day; everyone else reads it.
//   paper, ink: THREE.Vector3 in sRGB 0..1 (for shaders that work in display space)
//   inkColor:   THREE.Color, linear (for material.color on unlit ink lines)
//   exposure:   tone-mapping exposure; night: 0..1
export const palette = {
  paper: new THREE.Vector3(0.96, 0.92, 0.86),
  ink: new THREE.Vector3(0.31, 0.25, 0.21),
  inkColor: new THREE.Color(0x4f3f35),
  exposure: { value: 1 },
  night: 0,
};

// Wrap a built-in material so it tone-maps and sRGB-encodes itself. lit: true for Mesh*Material
// (applies ACES with the shared exposure), false for unlit Basic/Line/Points/Sprite materials.
export function displayOut(mat, lit = true) {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    sh.uniforms.uExposure = palette.exposure;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uExposure;\n' + GLSL_TONE)
      .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n' +
        (lit ? 'gl_FragColor.rgb = memSRGB(memACES(gl_FragColor.rgb));' : 'gl_FragColor.rgb = memSRGB(gl_FragColor.rgb);'));
  };
  const key = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : () => '';
  mat.customProgramCacheKey = () => key() + '|display-' + (lit ? 'lit' : 'flat');
  return mat;
}

// Ink outline material (inverted hull: render a slightly scaled copy with side BackSide). Its colour
// follows the palette's ink colour automatically (pale chalk at night, brown ink by day).
const outlineMats = new Set();
export function makeOutlineMaterial() {
  const m = displayOut(new THREE.MeshBasicMaterial({ color: palette.inkColor.clone(), side: THREE.BackSide }), false);
  outlineMats.add(m);
  return m;
}
export function syncOutlineMaterials() { for (const m of outlineMats) m.color.copy(palette.inkColor); }
