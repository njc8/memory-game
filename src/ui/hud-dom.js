// Small DOM helpers shared by the HUD, menus and lantern notes. Lane U.

// h('button.lh-go', {type: 'button', onclick}, 'Text', childNode, ...)
export function h(spec, attrs, ...children) {
  const [tag, ...classes] = spec.split('.');
  const el = document.createElement(tag || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k in el && typeof v !== 'string') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

// The #ui layer from index.html (a fixed full-screen layer) or the body as a fallback.
export function uiRoot() {
  return document.getElementById('ui') || document.body;
}

export function play(game, name, opts) {
  try { if (game.audio && game.audio.play) game.audio.play(name, opts); } catch (e) { /* sound is optional */ }
}

// A copy of an item icon. game.iconFor returns a shared, cached canvas, so it is drawn into our own.
export function drawIcon(game, key, canvas) {
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!key || !game.iconFor) return;
  try {
    const src = game.iconFor(key);
    if (src && src.width) {
      g.imageSmoothingEnabled = true;
      g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, canvas.width, canvas.height);
    }
  } catch (e) { /* a missing icon leaves the slot blank */ }
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
