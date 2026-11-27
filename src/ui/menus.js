// Title, pause, death and "click to continue" cards. Lane U.
// One overlay inside #ui holds whichever paper card is showing; the world keeps rendering behind it.
// Every button calls a game.* mode function (start, resume, wake, forgetWorld) or game.setSetting;
// nothing here changes shared state directly.
import { h, uiRoot, play } from './hud-dom.js';
import { LANTERN_SVG } from './hud-art.js';

export function createMenus(game) {
  const root = h('section.lh-menu', { hidden: true, role: 'dialog', 'aria-modal': 'true' });
  uiRoot().appendChild(root);
  let current = null;

  // Clicks inside the menu never fall through to the canvas.
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('contextmenu', e => e.preventDefault());

  function show(kind, card, label, focus) {
    root.replaceChildren(card);
    root.dataset.kind = kind;
    root.setAttribute('aria-label', label);
    root.hidden = false;
    current = kind;
    if (focus) requestAnimationFrame(() => { if (current === kind && focus.isConnected) focus.focus({ preventScroll: true }); });
  }

  const button = (cls, text, onClick) => h('button.' + cls, {
    type: 'button',
    onclick: e => { e.stopPropagation(); play(game, 'ui:click'); onClick(e); },
  }, text);

  // A pair of buttons that swaps itself for an in-card question; `onYes` runs only after a second click.
  function confirmRow(question, yesText, noText, onYes, restore) {
    const no = button('lh-ghost', noText, () => restore());
    const row = h('div.lh-confirm', { role: 'group', 'aria-label': question },
      h('p.lh-ask', null, question),
      h('div.lh-btns', null, button('lh-go.lh-go--warn', yesText, onYes), no));
    return { row, focus: no };
  }

  // ---------------------------------------------------------------- title
  function showTitle({ canContinue = false } = {}) {
    const actions = h('div.lh-actions');
    const fill = () => {
      const fresh = button(canContinue ? 'lh-ghost.lh-ghost--wide' : 'lh-go', 'Start a new memory', () => {
        if (!canContinue) { game.start({ fresh: true }); return; }
        const { row, focus } = confirmRow('This forgets the old memory. Start over?', 'Start over', 'Keep it',
          () => game.start({ fresh: true }), () => fill().focus({ preventScroll: true }));
        actions.replaceChildren(row);
        focus.focus({ preventScroll: true });
      });
      const cont = canContinue ? button('lh-go', 'Return to the memory', () => game.start({ fresh: false })) : null;
      actions.replaceChildren(h('div.lh-stack', null, cont, fresh));
      return fresh;
    };
    fill();
    const card = h('div.lh-card.lh-card--title', null,
      h('div.lh-lantern', { html: LANTERN_SVG }),
      h('h1.lh-title', { id: 'lh-title' }, 'Lantern Hour'),
      h('p.lh-lede', null, 'a memory you can play'),
      actions,
      h('p.lh-fine', null, 'Best with headphones. Click to begin, Esc to pause.'));
    // No autofocus on the first screen: a focus ring before anyone has pressed a key reads as noise.
    // Tab still reaches the buttons, and the card's own confirm moves focus when it opens.
    show('title', card, 'Lantern Hour', null);
  }

  // ---------------------------------------------------------------- pause
  function slider({ label, min, max, step, value, format, onInput }) {
    const id = 'lh-s-' + label.replace(/\W+/g, '-').toLowerCase();
    const out = h('output.lh-val', { for: id });
    const input = h('input.lh-range', { type: 'range', id, min: String(min), max: String(max), step: String(step) });
    input.value = String(value);
    const paint = () => {
      const v = Number(input.value);
      out.textContent = format(v);
      input.style.setProperty('--fill', (((v - min) / (max - min)) * 100).toFixed(1) + '%');
    };
    input.addEventListener('input', () => { paint(); onInput(Number(input.value)); });
    paint();
    return { el: h('div.lh-field', null, h('label.lh-label', { for: id }, h('span', null, label), out), input), input };
  }

  function showPause() {
    const s = game.settings || { sensitivity: 1, volume: 0.8, sound: true };
    const set = (k, v) => { if (game.setSetting) game.setSetting(k, v); };
    const resume = button('lh-go', 'Resume', () => game.resume());

    const volume = slider({
      label: 'Volume', min: 0, max: 1, step: 0.05, value: s.volume ?? 0.8,
      format: v => Math.round(v * 100) + '%', onInput: v => set('volume', v),
    });
    const sound = h('button.lh-toggle', { type: 'button' });
    const paintSound = on => {
      sound.setAttribute('aria-pressed', String(on));
      sound.textContent = on ? 'Sound on' : 'Sound off';
      volume.el.classList.toggle('is-muted', !on);
    };
    sound.addEventListener('click', e => {
      e.stopPropagation();
      const on = sound.getAttribute('aria-pressed') !== 'true';
      set('sound', on); paintSound(on);
      if (on) play(game, 'ui:click');
    });
    paintSound(s.sound !== false);

    const sens = slider({
      label: 'Mouse sensitivity', min: 0.3, max: 2.5, step: 0.05, value: s.sensitivity ?? 1,
      format: v => v.toFixed(2).replace(/0$/, '') + 'x', onInput: v => set('sensitivity', v),
    });

    const forgetSlot = h('div.lh-forget');
    const fillForget = () => {
      const btn = button('lh-quiet', 'Forget this world', () => {
        const { row, focus } = confirmRow('Forget this world for good? It cannot be remembered again.', 'Forget it', 'Keep it',
          () => game.forgetWorld(), () => fillForget().focus({ preventScroll: true }));
        forgetSlot.replaceChildren(row);
        focus.focus({ preventScroll: true });
      });
      forgetSlot.replaceChildren(btn);
      return btn;
    };
    fillForget();

    const card = h('div.lh-card.lh-card--pause', null,
      h('h2.lh-heading', null, 'Paused'),
      resume,
      h('div.lh-settings', null, h('div.lh-row', null, h('span.lh-label-text', null, 'Sound'), sound), volume.el, sens.el),
      h('p.lh-fine', null, 'Your memory is saved as you play.'),
      forgetSlot);
    show('pause', card, 'Paused', resume);
  }

  // ---------------------------------------------------------------- death
  function showDeath() {
    const wake = button('lh-go', 'Wake up', () => game.wake());
    const card = h('div.lh-card.lh-card--death', null,
      h('h2.lh-heading', null, 'You lost the thread.'),
      h('p.lh-lede', null, h('span', null, 'Nothing was lost.'), ' ', h('span', null, 'Your satchel is still yours.')),
      wake);
    show('death', card, 'You lost the thread', wake);
  }

  // ---------------------------------------------------------------- click to continue
  // The click is the user gesture pointer lock needs, so anywhere on the overlay counts.
  function showResume() {
    const btn = h('button.lh-go.lh-go--small', { type: 'button' }, 'Click to continue');
    const card = h('div.lh-card.lh-card--resume', null, btn);
    show('resume', card, 'Click to continue', btn);
  }
  root.addEventListener('click', () => { if (current === 'resume') { play(game, 'ui:click'); game.resume(); } });

  function hideAll() {
    current = null;
    root.hidden = true;
    root.replaceChildren();
    delete root.dataset.kind;
  }

  return { showTitle, showPause, showDeath, showResume, hideAll, get current() { return current; } };
}
