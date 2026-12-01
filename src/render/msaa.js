// The frame's multisampled target, resolved once a frame, colour only.
//
// three.js r159 resolves a multisampled render target at the end of every render() into it, and resolves its
// depth too (a blit of the 4x depth buffer that nothing reads). The frame draws the world and then the hand
// into the same target, so it paid for two resolves, and the hand's pass had to load the 4x colour back from
// memory that the first resolve had just stored. Here the renderer keeps the multisampled colour and depth
// in a framebuffer of its own; `target` is a plain render target that three binds to it (so three never
// resolves it), and resolve() copies the colour once into `texture` (what the post pass reads) and lets the
// GPU drop the multisampled depth and colour. Same formats as three's own (RGBA8, DEPTH_COMPONENT24, the
// same sample count), so every pixel is the same.
//
// createMsaa(renderer, samples) -> { target, texture, setSize(w, h), resolve(), dispose() }
//   target    bind it with renderer.setRenderTarget(target) and draw as usual (depth kept between renders)
//   texture   the resolved colour, after resolve()
import * as THREE from 'three';

export function createMsaa(renderer, samples = 4) {
  const ctx = renderer.getContext(), state = renderer.state;
  const n = Math.max(1, Math.min(samples, ctx.getParameter(ctx.MAX_SAMPLES)));
  // the resolved colour: a single-sample target with no depth of its own
  const out = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  // what three binds: never set up by three (setRenderTargetFramebuffer), so it is never resolved by it
  const target = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: true });
  const fbo = ctx.createFramebuffer(), color = ctx.createRenderbuffer(), depth = ctx.createRenderbuffer();
  renderer.setRenderTargetFramebuffer(target, fbo);
  let w = 0, h = 0;

  function setSize(width, height) {
    width = Math.max(1, width | 0); height = Math.max(1, height | 0);
    if (width === w && height === h) return;
    w = width; h = height;
    ctx.bindRenderbuffer(ctx.RENDERBUFFER, color);
    ctx.renderbufferStorageMultisample(ctx.RENDERBUFFER, n, ctx.RGBA8, w, h);
    ctx.bindRenderbuffer(ctx.RENDERBUFFER, depth);
    ctx.renderbufferStorageMultisample(ctx.RENDERBUFFER, n, ctx.DEPTH_COMPONENT24, w, h);
    ctx.bindRenderbuffer(ctx.RENDERBUFFER, null);
    state.bindFramebuffer(ctx.FRAMEBUFFER, fbo);
    ctx.framebufferRenderbuffer(ctx.FRAMEBUFFER, ctx.COLOR_ATTACHMENT0, ctx.RENDERBUFFER, color);
    ctx.framebufferRenderbuffer(ctx.FRAMEBUFFER, ctx.DEPTH_ATTACHMENT, ctx.RENDERBUFFER, depth);
    state.bindFramebuffer(ctx.FRAMEBUFFER, null);
    target.setSize(w, h);       // only its size and viewport: three holds nothing of it to dispose
    out.setSize(w, h);
  }

  function resolve() {
    let props = renderer.properties.get(out);
    if (props.__webglFramebuffer === undefined) {      // three allocates the texture's framebuffer on first bind
      const was = renderer.getRenderTarget();
      renderer.setRenderTarget(out);
      renderer.setRenderTarget(was);
      props = renderer.properties.get(out);
    }
    state.bindFramebuffer(ctx.READ_FRAMEBUFFER, fbo);
    state.bindFramebuffer(ctx.DRAW_FRAMEBUFFER, props.__webglFramebuffer);
    ctx.invalidateFramebuffer(ctx.READ_FRAMEBUFFER, [ctx.DEPTH_ATTACHMENT]);
    ctx.blitFramebuffer(0, 0, w, h, 0, 0, w, h, ctx.COLOR_BUFFER_BIT, ctx.NEAREST);
    ctx.invalidateFramebuffer(ctx.READ_FRAMEBUFFER, [ctx.COLOR_ATTACHMENT0]);
    state.bindFramebuffer(ctx.READ_FRAMEBUFFER, null);
    state.bindFramebuffer(ctx.DRAW_FRAMEBUFFER, null);
  }

  function dispose() {
    ctx.deleteFramebuffer(fbo); ctx.deleteRenderbuffer(color); ctx.deleteRenderbuffer(depth);
    out.dispose();
  }

  setSize(1, 1);           // complete from the start; the renderer sizes it on its first resize()
  return { target, texture: out.texture, setSize, resolve, dispose, samples: n };
}
