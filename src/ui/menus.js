// Title, pause, death and "click to continue" cards. Lane U, extended by lane J for phase 2.
// One overlay inside #ui holds whichever paper card is showing; the world keeps rendering behind it.
// Every button calls a game.* mode function (start, resume, wake, forgetWorld), game.setSetting, or
// navigates to another launch mode; nothing here changes shared state directly.
//
// The title is the mode picker: Story, Multiplayer or Parkour. Modes are chosen by URL (src/config.js), so
// those buttons load ?mode=multiplayer or ?mode=parkour. Multiplayer asks only for your name (kept in this
// browser) and then opens the shared world: one world for everybody who chooses Multiplayer, kept on the
// server. A ?mode=multiplayer page shows its own cards: "Waking the shared world..." while the server wakes
// (showWaking), your name if this browser has none yet (askName), then "The shared world" with Begin. Its
// pause card keeps what a player in a shared world can change: the sound, the mouse, and the way back.
// Parkour has levels (src/parkour/levels.js): the title's Parkour button lists them (each with its difficulty
// and your best), and each loads ?mode=parkour&level=<key>. A parkour page has its own first card (the level,
// your best, its leaderboard, Begin, and the other climbs) and its own pause card (Resume, Restart the climb,
// the sound, Back to the title). game.parkour runs it.
import { h, uiRoot, play } from './hud-dom.js';
import { formatTime } from '../parkour/run.js';
import { LEVELS, levelOf } from '../parkour/levels.js';
import { createBoardView } from '../parkour/board-ui.js';
import { EMBLEM_SVG } from './hud-art.js';
import { cleanName, modeHref, NAME_MAX } from './story-words.js';

const NAME_KEY = 'memory-game-name';
const COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const countWord = n => COUNTS[n] || String(n);
// Your best on a parkour level, as parkour.js keeps it in this browser ({best, at} under the level's bestKey).
const bestOn = level => { try { const o = JSON.parse(localStorage.getItem(level.bestKey) || 'null'); return o && Number.isFinite(o.best) && o.best > 0 ? o.best : null; } catch (e) { return null; } };
// The name this browser plays the shared world under ('' when it has none yet). main.js reads it too.
export const rememberedName = () => { try { return cleanName(localStorage.getItem(NAME_KEY) || ''); } catch (e) { return ''; } };
export const rememberName = name => { try { localStorage.setItem(NAME_KEY, cleanName(name)); } catch (e) { /* a convenience only */ } };
const remembered = rememberedName;
const remember = rememberName;

export function createMenus(game) {
  const root = h('section.lh-menu', { hidden: true, role: 'dialog', 'aria-modal': 'true' });
  uiRoot().appendChild(root);
  let current = null, roomTimer = 0;
  const api = {};
  const go = url => api.navigate(url);
  const titleUrl = () => modeHref(location.href, { mode: 'story' });
  const launchMode = () => (game.launch && game.launch.mode) || 'story';
  const sharedUrl = () => modeHref(location.href, { mode: 'multiplayer' });
  const parkourUrl = key => modeHref(location.href, { mode: 'parkour', level: key });
  // A level as a button: its name, its difficulty and your best on it.
  const levelButton = (lv, cls = 'lh-ghost.lh-ghost--wide.lh-level') => h('button.' + cls, {
    type: 'button', dataset: { level: lv.key },
    onclick: e => { e.stopPropagation(); play(game, 'ui:click'); go(parkourUrl(lv.key)); },
  }, h('span.lh-level-name', null, lv.name),
  h('span.lh-level-meta', null, h('span.lh-level-tag', { dataset: { difficulty: lv.difficulty.toLowerCase() } }, lv.difficulty),
    bestOn(lv) != null ? h('span.lh-level-best', null, 'best ' + formatTime(bestOn(lv))) : null));

  // Clicks inside the menu never fall through to the canvas.
  root.addEventListener('mousedown', e => e.stopPropagation());
  root.addEventListener('contextmenu', e => e.preventDefault());

  function show(kind, card, label, focus) {
    clearInterval(roomTimer);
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
  function showTitle({ canContinue = false, launch = null } = {}) {
    if (launch && launch.mode === 'multiplayer') { showShared(launch); return; }
    if (launch && launch.mode === 'parkour') { showParkour(); return; }
    const actions = h('div.lh-actions');
    const note = h('p.lh-fine', null, 'Best with headphones. Click to begin, Esc to pause.');
    const say = text => { note.textContent = text; };

    // Story, Multiplayer or Parkour.
    const pick = () => {
      const story = button('lh-go', 'Story', () => (canContinue ? storyChoice() : game.start({ fresh: true })));
      const multi = button('lh-ghost.lh-ghost--wide', 'Multiplayer', () => sharedForm().focus({ preventScroll: true }));
      const parkour = button('lh-ghost.lh-ghost--wide.lh-parkour', 'Parkour', () => parkourPick().focus({ preventScroll: true }));
      actions.replaceChildren(h('div.lh-stack', null, story, multi, parkour));
      say('Best with headphones. Click to begin, Esc to pause.');
      return story;
    };
    const back = to => button('lh-quiet', 'Back', () => to().focus({ preventScroll: true }));

    // A saved story: carry on, or start again (asked in the card itself).
    const storyChoice = () => {
      const cont = button('lh-go', 'Return to the memory', () => game.start({ fresh: false }));
      const fresh = button('lh-ghost.lh-ghost--wide', 'Start a new memory', () => {
        const { row, focus } = confirmRow('This forgets the old memory. Start over?', 'Start over', 'Keep it',
          () => game.start({ fresh: true }), () => storyChoice());
        actions.replaceChildren(row);
        focus.focus({ preventScroll: true });
      });
      actions.replaceChildren(h('div.lh-stack', null, cont, fresh, h('div.lh-back', null, back(pick))));
      cont.focus({ preventScroll: true });
      return cont;
    };

    // Parkour: which climb.
    const parkourPick = () => {
      const levels = LEVELS.map(lv => levelButton(lv));
      actions.replaceChildren(h('div.lh-stack.lh-levels', { role: 'group', 'aria-label': 'Parkour climbs' }, ...levels, h('div.lh-back', null, back(pick))));
      say('Climbs against the clock. Each one keeps a leaderboard of everyone\'s times.');
      return levels[0];
    };

    // Multiplayer: your name, then off to the shared world.
    const sharedForm = () => {
      const { form, field } = nameForm({ submitText: 'Enter the shared world', back: back(pick), onName: () => go(sharedUrl()) });
      actions.replaceChildren(form);
      say('Everyone who chooses Multiplayer plays in this same world, and it is kept for next time.');
      return field;
    };

    const card = h('div.lh-card.lh-card--title', null,
      h('div.lh-emblem', { html: EMBLEM_SVG }),
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      h('p.lh-lede', null, 'a memory you can play'),
      actions,
      note);
    pick();
    // No autofocus on the first screen: a focus ring before anyone has pressed a key reads as noise.
    // Tab still reaches the buttons, and every later step moves focus itself.
    show('title', card, 'Memory Game', null);
  }

  // A name for the shared world: a field filled with the one this browser remembers, and a button. A good
  // name is remembered and handed to onName(name); an empty one asks again in words.
  function nameForm({ submitText, back = null, onName }) {
    const field = h('input.lh-input', {
      type: 'text', id: 'lh-name', name: 'name', maxlength: String(NAME_MAX), placeholder: 'Sam',
      autocomplete: 'nickname', spellcheck: 'false', 'aria-describedby': 'lh-joinform-msg',
    });
    field.value = remembered();
    const msg = h('p.lh-joinform-msg', { id: 'lh-joinform-msg', role: 'alert' });
    const submit = h('button.lh-go', { type: 'submit' }, submitText);
    const form = h('form.lh-joinform', { novalidate: true, autocomplete: 'off' },
      h('label.lh-joinform-field', { for: 'lh-name' }, h('span.lh-label-text', null, 'Your name'), field),
      msg, submit, back ? h('div.lh-back', null, back) : null);
    form.addEventListener('submit', e => {
      e.preventDefault();
      e.stopPropagation();
      const n = cleanName(field.value);
      field.classList.toggle('is-wrong', !n);
      if (!n) {
        msg.textContent = 'Write a name so the others know it is you.';
        field.focus({ preventScroll: true });
        return;
      }
      play(game, 'ui:click');
      remember(n);
      onName(n);
    });
    return { form, field };
  }

  // The first card of the shared world (?mode=multiplayer), once the page is in: who you are, who is here, Begin.
  function showShared(launch) {
    const begin = button('lh-go', 'Begin', () => game.start());
    const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
    const name = cleanName((game.net && game.net.name) || launch.name || remembered());
    const who = h('p.lh-fine.lh-shared-who', { 'aria-live': 'polite' });
    const others = () => ((game.net && game.net.players) || []).filter(p => !p.me).length;
    const paintWho = () => {
      const n = others();
      const text = n === 0 ? 'Nobody else is here right now.' : n === 1 ? 'One other person is here now.' : n + ' other people are here now.';
      if (who.textContent !== text) who.textContent = text;
    };
    paintWho();
    const stack = h('div.lh-stack', null, begin);
    const rename = button('lh-quiet', 'Change name', () => {
      const { form, field } = nameForm({ submitText: 'Use this name', onName: () => go(sharedUrl()) });
      stack.replaceChildren(form);
      field.focus({ preventScroll: true });
      field.select();
    });
    const card = h('div.lh-card.lh-card--title.lh-card--launch', { dataset: { launch: 'multiplayer' } },
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      h('p.lh-lede', null, 'The shared world'),
      h('p.lh-lede.lh-joining', null, 'You are ', h('span.lh-who', null, name), '.'),
      who,
      stack,
      h('p.lh-fine', null, 'What anyone builds here stays for everyone. Best with headphones. Esc to pause.'),
      h('div.lh-back', { style: 'display:flex;gap:22px;justify-content:center;flex-wrap:wrap' }, rename, leave));
    show('title', card, 'The shared world', null);
    roomTimer = setInterval(paintWho, 500);
  }

  // While the shared world's server wakes (it sleeps when nobody plays): calm words, and the page keeps trying.
  function showWaking() {
    const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
    const lede = h('p.lh-lede.lh-waking', { style: 'animation: breathe 2.4s ease-in-out infinite' }, 'Waking the shared world...');
    const card = h('div.lh-card.lh-card--title.lh-card--launch', { dataset: { launch: 'waking' } },
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      lede,
      h('p.lh-fine', null, 'It sleeps while nobody is playing and takes up to a minute to wake. This page keeps trying by itself.'),
      h('div.lh-back', null, leave));
    show('waking', card, 'Waking the shared world', null);
  }

  // A ?mode=multiplayer page that has no name yet (a link from someone else): ask once, here.
  // Resolves the name, already remembered.
  function askName() {
    return new Promise(resolve => {
      const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
      const { form, field } = nameForm({ submitText: 'Enter the shared world', onName: n => { hideAll(); resolve(n); } });
      const card = h('div.lh-card.lh-card--title.lh-card--launch', { dataset: { launch: 'name' } },
        h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
        h('p.lh-lede', null, 'The shared world'),
        h('div.lh-stack', null, form),
        h('p.lh-fine', null, 'Everyone who chooses Multiplayer plays in this same world. Your name is how they know you.'),
        h('div.lh-back', null, leave));
      show('name', card, 'Your name', field);
    });
  }

  // The first card of a ?mode=parkour page: the level, your best, its leaderboard, Begin, and the other climbs.
  function showParkour() {
    const pk = game.parkour || {};
    const level = pk.level || levelOf(game.launch && game.launch.level);
    const begin = button('lh-go', 'Begin the climb', () => game.start());
    const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
    const best = pk.run ? pk.run.best : null;
    const board = createBoardView();
    const others = LEVELS.filter(lv => lv.key !== level.key).map(lv => levelButton(lv, 'lh-ghost.lh-level.lh-level--small'));
    const card = h('div.lh-card.lh-card--title.lh-card--launch.lh-card--parkour.lh-card--level', { dataset: { launch: 'parkour', level: level.key } },
      h('div.lh-level-main', null,
        h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
        h('p.lh-lede', null, 'Parkour'),
        h('h2.lh-level-title', null, level.name, ' ', h('span.lh-level-tag', { dataset: { difficulty: level.difficulty.toLowerCase() } }, level.difficulty)),
        h('p.lh-parkour-what', null, level.line + ' ' + countWord(level.checkpoints) + ' checkpoints, and a prize at the top.'),
        best != null ? h('p.lh-parkour-best', null, 'Your best: ', h('strong', null, formatTime(best))) : null,
        h('div.lh-stack', null, begin),
        h('p.lh-fine', null, 'The clock starts when you step off the start. R takes you back a checkpoint (on the start, it resets the clock). Esc pauses.')),
      board.el,
      h('div.lh-level-others', null, h('span.lh-label-text', null, 'Other climbs'), h('div.lh-level-row', null, ...others)),
      h('div.lh-back', null, leave));
    show('title', card, 'Parkour: ' + level.name, null);
    // the board: the copy this browser saw last straight away, then the server's
    if (pk.board) {
      const you = remembered() || null;
      const seen = pk.board.seen(level.key, you);
      if (seen) board.show(seen, { you });
      board.loading();
      pk.board.view(level.key, { name: you }).then(v => { if (board.el.isConnected) board.show(v, { you }); }).catch(() => {});
    } else board.show(null);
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

    const mode = launchMode();
    if (mode === 'parkour') {
      const restart = button('lh-ghost.lh-ghost--wide', 'Restart the climb', () => {
        if (game.parkour && game.parkour.restart) game.parkour.restart();
        game.resume();
      });
      const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
      const card = h('div.lh-card.lh-card--pause.lh-card--parkour-pause', null,
        h('h2.lh-heading', null, 'Paused'),
        h('div.lh-stack', null, resume, restart),
        h('div.lh-settings', null, h('div.lh-row', null, h('span.lh-label-text', null, 'Sound'), sound), volume.el, sens.el),
        h('p.lh-fine', null, 'The clock waits while you are paused.'),
        h('div.lh-forget', null, leave));
      show('pause', card, 'Paused', resume);
      return;
    }
    const shared = mode === 'multiplayer' || !!game.net;
    const forgetSlot = h('div.lh-forget');
    // The shared world lives on the server, so leaving it forgets nothing and closes nothing.
    const fillLeave = () => {
      const btn = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
      forgetSlot.replaceChildren(btn);
      return btn;
    };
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
    if (shared) fillLeave(); else fillForget();

    const card = h('div.lh-card.lh-card--pause', null,
      h('h2.lh-heading', null, 'Paused'),
      resume,
      h('div.lh-settings', null, h('div.lh-row', null, h('span.lh-label-text', null, 'Sound'), sound), volume.el, sens.el),
      h('p.lh-fine', null, shared ? 'The shared world goes on while you are paused. It is kept on the server for everyone.' : 'Your memory is saved as you play.'),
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
    clearInterval(roomTimer);
    current = null;
    root.hidden = true;
    root.replaceChildren();
    delete root.dataset.kind;
  }

  // ---------------------------------------------------------------- the connection, while playing
  // A small note at the top while the shared world is out of reach for more than a moment (building waits
  // until it is back), and the net's own words if it ends for good (a newer version, another tab).
  const netNote = h('p.lh-net-note', {
    role: 'status', hidden: true,
    style: 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:40;margin:0;padding:7px 14px;'
      + 'max-width:min(30em,calc(100vw - 32px));text-align:center;font:600 13px/1.4 var(--font-body);color:var(--ink);'
      + 'background:rgba(var(--paper-rgb),0.94);border:1.5px solid rgba(var(--ink-rgb),0.35);border-radius:var(--radius-sketch);pointer-events:none',
  });
  uiRoot().appendChild(netNote);
  let noteTimer = 0;
  if (game.bus && typeof game.bus.on === 'function') {
    game.bus.on('net:status', ({ status, message }) => {
      clearTimeout(noteTimer);
      if (status === 'open' || status === 'connecting' || status === 'joining') { netNote.hidden = true; return; }
      if (status === 'reconnecting') {
        noteTimer = setTimeout(() => { netNote.textContent = 'Lost the shared world for a moment. Finding it again...'; netNote.hidden = false; }, 1500);
      } else if (message) { netNote.textContent = message; netNote.hidden = false; }
    });
  }

  // navigate(url) loads another launch mode; tests replace it to catch the URL instead of leaving.
  Object.assign(api, {
    showTitle, showPause, showDeath, showResume, hideAll, showWaking, askName,
    navigate(url) { location.assign(url); },
  });
  Object.defineProperty(api, 'current', { get: () => current });
  return api;
}
