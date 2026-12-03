// The page's paper and ink (src/render/palette.js createPage): the HUD and menus draw with them, so at every
// time of day, and while the clock is held behind the title and pause cards, words on the page stay readable.
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeModule from 'node:module';
import { createTime } from '../src/core/time.js';

// palette.js imports three.js by its bare name, which only the browser's import map knows, so this file
// points that name at the vendored copy before importing it (module.registerHooks, node 22.15+).
const canHook = typeof nodeModule.registerHooks === 'function';
let palette = null;
if (canHook) {
  const three = new URL('../vendor/three.module.js', import.meta.url).href;
  nodeModule.registerHooks({ resolve: (spec, ctx, next) => (spec === 'three' ? { url: three, shortCircuit: true } : next(spec, ctx)) });
  palette = await import('../src/render/palette.js');
}
const needsHook = { skip: canHook ? false : 'this node cannot map the bare "three" import (needs module.registerHooks)' };

// WCAG contrast ratio of two sRGB 0..1 colours, as the page rounds them (whole 0..255 channels).
const linear = c => { c = Math.round(c * 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = v => 0.2126 * linear(v.x) + 0.7152 * linear(v.y) + 0.0722 * linear(v.z);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const READABLE = 4.5;                    // WCAG AA for body text

test('the world itself passes through a grey where its paper and ink match (why the page has its own)', needsHook, () => {
  const P = palette.createPaletteState();
  palette.samplePalette(0.85, P);        // halfway from dusk into night
  assert.ok(contrast(P.paper, P.ink) < 1.2, 'the world at 0.85: ' + contrast(P.paper, P.ink).toFixed(2));
});

test('a held clock leaves the page readable at every moment of the day', needsHook, () => {
  const time = createTime();
  let worst = Infinity, at = 0;
  for (let i = 0; i <= 2000; i++) {
    const t = i / 2000, look = time.look(t);
    const page = palette.createPage().update(look, 0);
    for (let s = 0; s < 120; s++) page.update(look, 1 / 60);      // two seconds behind a title card
    const c = contrast(page.paper, page.ink);
    if (c < worst) { worst = c; at = t; }
  }
  assert.ok(worst >= READABLE, 'worst contrast ' + worst.toFixed(2) + ' at clock ' + at.toFixed(4));
});

test('the page keeps dusk until halfway to night, then takes night', needsHook, () => {
  assert.equal(palette.pageLook(0.4), 0.4, 'golden hour is the world\'s own');
  assert.equal(palette.pageLook(0.7), 0.7);
  assert.equal(palette.pageLook(0.84), 0.7, 'dusk side');
  assert.equal(palette.pageLook(0.86), 1, 'night side');
  assert.equal(palette.pageLook(1), 1);
});

test('the first update takes the pair at once: a page never fades in from the default cream', needsHook, () => {
  const night = palette.createPaletteState();
  palette.samplePalette(1, night);
  const page = palette.createPage().update(1, 0);
  assert.ok(page.paper.distanceTo(night.paper) < 1e-9 && page.ink.distanceTo(night.ink) < 1e-9);
});

test('crossing into night is a quick crossfade, unreadable only for a blink', needsHook, () => {
  const page = palette.createPage().update(0.8, 0);         // dusk side
  const dusk = page.paper.clone();
  page.update(0.9, 1 / 60);                                   // the clock crosses the midpoint
  assert.ok(page.paper.distanceTo(dusk) < 0.1, 'nothing jumps in one frame');
  let blink = 0;
  for (let s = 0; s < 90; s++) {
    page.update(0.9, 1 / 60);
    if (contrast(page.paper, page.ink) < 3) blink += 1 / 60;
  }
  assert.ok(blink < 0.25, 'under 3:1 for ' + blink.toFixed(2) + ' s');
  assert.ok(contrast(page.paper, page.ink) >= READABLE, 'settled at night in a second and a half');
});
