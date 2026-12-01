// The paper post pass: hand-drawn wobble, pigment pooling at colour edges, paper grain, and the edges of
// vision fading to paper. Ported from memory-walk.html. Reads the world render target, draws to the screen.
//
// The grain and how far a pixel lies toward the edge of vision depend only on the pixel and the screen's
// size, so they are worked out once per size (setSize) into a 32-bit float target and read back per pixel,
// the same numbers by the same expressions. Where float targets cannot be drawn into (no
// EXT_color_buffer_float) the pass works them out inline every frame as before (define PAPER_INLINE).
import * as THREE from 'three';

const VERT = 'varying vec2 vUv;\nvoid main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const NOISE = [
  'float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }',
  'float n2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
].join('\n');
// x: the grain's factor on the colour, y: how much of the paper's colour the edge of vision mixes in
const PAPER = [
  'vec2 paperAt(vec2 fc, vec2 uv, vec2 res){',
  '  float g = n2(fc * 0.9) * 0.5 + n2(fc * 0.21 + 7.0) * 0.32 + n2(fc * 0.045 + 3.0) * 0.18;',
  '  float r = length((uv - 0.5) * vec2(res.x / res.y, 1.0));',
  '  return vec2(0.955 + 0.075 * g, smoothstep(0.55, 1.05, r) * 0.5);',
  '}',
].join('\n');

export function createPost(texture, time, reduceMotion) {
  const paperRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.FloatType, format: THREE.RGFormat, depthBuffer: false,
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
  });
  const uniforms = {
    tCol: { value: texture }, uRes: { value: new THREE.Vector2(1, 1) }, uTime: time,
    uPaper: { value: new THREE.Vector3(0.96, 0.92, 0.86) }, uWobble: { value: reduceMotion ? 0.0 : 1.0 },
    tPaperK: { value: paperRT.texture },
  };
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: VERT,
    fragmentShader: [
      'uniform sampler2D tCol; uniform vec2 uRes; uniform float uTime; uniform vec3 uPaper; uniform float uWobble;',
      'uniform sampler2D tPaperK;',
      'varying vec2 vUv;',
      NOISE,
      '#ifdef PAPER_INLINE',
      PAPER,
      '#endif',
      'void main(){',
      '  float boil = floor(uTime * 2.0);',
      '  vec2 w = vec2(n2(vUv * vec2(13.0, 9.0) + boil * 1.7), n2(vUv * vec2(9.0, 13.0) + 31.0 + boil * 2.3)) - 0.5;',
      '  vec2 uv = vUv + w * uWobble * 2.4 / uRes;',
      '  vec3 c = texture2D(tCol, uv).rgb;',
      '  vec2 px = 1.6 / uRes;',
      '  vec3 b = (texture2D(tCol, uv + vec2(px.x, 0.0)).rgb + texture2D(tCol, uv - vec2(px.x, 0.0)).rgb + texture2D(tCol, uv + vec2(0.0, px.y)).rgb + texture2D(tCol, uv - vec2(0.0, px.y)).rgb) * 0.25;',
      '  float e = clamp(length(c - b) * 1.7, 0.0, 1.0);',
      '  c = mix(c, c * c * 1.05, e * 0.45);',
      '#ifdef PAPER_INLINE',
      '  vec2 k = paperAt(gl_FragCoord.xy, vUv, uRes);',
      '#else',
      '  vec2 k = texelFetch(tPaperK, ivec2(gl_FragCoord.xy), 0).xy;',
      '#endif',
      '  c *= k.x;',
      '  c = mix(c, uPaper, k.y);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}'].join('\n'),
  });
  const quad = new THREE.Mesh(g, material);
  quad.frustumCulled = false;
  scene.add(quad);

  // the paper's numbers for one size, drawn by the same triangle over the same pixels
  const paperScene = new THREE.Scene();
  const paperQuad = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uRes: uniforms.uRes }, depthTest: false, depthWrite: false,
    vertexShader: VERT,
    fragmentShader: ['uniform vec2 uRes;', 'varying vec2 vUv;', NOISE, PAPER,
      'void main(){ gl_FragColor = vec4(paperAt(gl_FragCoord.xy, vUv, uRes), 0.0, 1.0); }'].join('\n'),
  }));
  paperQuad.frustumCulled = false;
  paperScene.add(paperQuad);

  let inline = null;
  // the drawing size in pixels (the target the pass draws to); call before the first frame and on resize
  function setSize(renderer, w, h) {
    uniforms.uRes.value.set(w, h);
    if (inline === null) {
      inline = !renderer.extensions.has('EXT_color_buffer_float');
      if (inline) { material.defines = { PAPER_INLINE: '' }; material.needsUpdate = true; }
    }
    if (inline) return;
    paperRT.setSize(w, h);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(paperRT);
    renderer.render(paperScene, camera);
    renderer.setRenderTarget(was);
  }

  return { scene, camera, uniforms, material, setSize, get inline() { return inline; } };
}
