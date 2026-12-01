// The grey OS's building blocks, shared by every task window (desktop-tasks.js, and phase 5's new chores in
// chores-a.js and chores-b.js). Lane D. Each helper is a DOM factory with no state of its own.
//
//   osWindow(cls, title, w?, hgt?) -> {el, body}   an ordinary window: a title bar whose buttons do nothing, a body
//   chrome(closeEl?)                                the three title-bar buttons (a real close button can be passed in)
//   statusLine() -> {el, say(text, {keep, kind}), stop()}   a status line that says one thing at a time
//   shake(el)                                       the small refusing shake a wrong click gets
//   breakable(name)                                 a file name that may wrap only after "_" or before its extension
//   localRect(el, screen) -> {x, y, w, h}           el's layout rectangle in the page's own coordinates
//   wait(seconds) -> Promise
import { h } from '../ui/hud-dom.js';
import { CHROME_SVG } from './desktop-art.js';

// A file name that may wrap only after an underscore or before its extension (never mid-word).
export function breakable(name) {
  const f = document.createDocumentFragment();
  String(name).split(/(?<=_)|(?=\.[a-z]+$)/i).forEach((part, i) => { if (i) f.append(document.createElement('wbr')); f.append(part); });
  return f;
}

export const wait = s => new Promise(r => setTimeout(r, s * 1000));

// An ordinary window of the grey OS: a title bar (with buttons that do nothing) and a body. Sizes live in
// office.css (one place for the page's layout); w and hgt are optional overrides.
export function osWindow(cls, title, w, hgt) {
  const body = h('div.dk-win-body');
  const el = h('section.dk-win.' + cls, { role: 'dialog', 'aria-label': title },
    h('header.dk-win-bar', null, h('span.dk-win-title', null, title), chrome()), body);
  if (w) el.style.width = w + 'px';
  if (hgt) el.style.height = hgt + 'px';
  return { el, body };
}
export function chrome(closeEl) {
  return h('span.dk-chrome', { 'aria-hidden': closeEl ? null : 'true' },
    h('i.dk-cb', { html: CHROME_SVG.min }), h('i.dk-cb', { html: CHROME_SVG.max }), closeEl || h('i.dk-cb', { html: CHROME_SVG.close }));
}
export const shake = el => { try { el.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); } catch (e) { /* no shake */ } };
// A status line at the foot of a window that says one thing at a time.
export function statusLine() {
  const el = h('div.dk-status', { role: 'status', 'aria-live': 'polite' });
  let timer = 0;
  return {
    el,
    say(text, { keep = false, kind = '' } = {}) {
      clearTimeout(timer);
      el.textContent = text; el.dataset.kind = kind;
      if (!keep && text) timer = setTimeout(() => { el.textContent = ''; el.dataset.kind = ''; }, 2600);
    },
    stop() { clearTimeout(timer); },
  };
}

// The layout rectangle of `el` in page coordinates of `screen` (offsets ignore the fit transform).
export function localRect(el, screen) {
  let x = 0, y = 0, n = el;
  while (n && n !== screen) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
