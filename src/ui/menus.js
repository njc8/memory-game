// Title, pause, death and "click to continue" cards. Lane U, extended by lane J for phase 2.
// One overlay inside #ui holds whichever paper card is showing; the world keeps rendering behind it.
// Every button calls a game.* mode function (start, resume, wake, forgetWorld), game.setSetting, or
// navigates to another launch mode; nothing here changes shared state directly.
//
// The title has two faces. In story mode it is the mode picker: Story, or Multiplayer, then Host a world
// or Join a world (room code and name). Modes are chosen by URL (docs/PHASE2.md), so those buttons load
// ?mode=host or ?mode=join&room=ABCD&name=Sam. A page launched that way shows its own first card instead:
// "Hosting room ABCD" with the code large enough to read across a room, or "Joining room ABCD as Sam",
// and a Begin button. In a hosted game the pause card shows the room code too, and the host's switch for
// whether players can hurt each other (setting 'pvp', applied by main.js).
// Phase 5 adds a third mode, Parkour (?mode=parkour): its own first card (the climb, your best time, Begin)
// and its own pause card (Resume, Restart the climb, the sound, Back to the title). game.parkour runs it.
import { h, uiRoot, play } from './hud-dom.js';
import { formatTime } from '../parkour/run.js';
import { EMBLEM_SVG } from './hud-art.js';
import { cleanRoom, cleanName, modeHref, readLaunch, shareAddress, ROOM_MAX, NAME_MAX } from './story-words.js';

const NAME_KEY = 'memory-game-name';
const remembered = () => { try { return cleanName(localStorage.getItem(NAME_KEY) || ''); } catch (e) { return ''; } };
const remember = name => { try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* a convenience only */ } };

export function createMenus(game) {
  const root = h('section.lh-menu', { hidden: true, role: 'dialog', 'aria-modal': 'true' });
  uiRoot().appendChild(root);
  let current = null, roomTimer = 0;
  const api = {};
  const go = url => api.navigate(url);
  const titleUrl = () => modeHref(location.href, { mode: 'story' });
  // The room this page hosts or joined: the live net's code first, then what the URL asked for.
  const launchMode = () => (game.launch && game.launch.mode) || readLaunch(location.search).mode;
  const roomCode = fallback => cleanRoom((game.net && game.net.room) || fallback || (game.launch && game.launch.room) || '');

  // Where friends open the game (the host's cards), asked once of relay/server.js: on the host's own
  // computer the page is localhost, which means nothing to anyone else. null until known, '' for none.
  let shareAt = null, asking = null;
  function askShare() {
    if (!asking) {
      asking = (async () => {
        let lan = [];
        if (!(game.launch && game.launch.relay) && typeof fetch === 'function') {
          try { const r = await fetch('/relay/health', { cache: 'no-store' }); if (r.ok) lan = (await r.json()).lan || []; } catch (e) { /* no relay here */ }
        }
        shareAt = shareAddress(location, lan);
        return shareAt;
      })();
    }
    return asking;
  }
  // A line that names the address once it is known: say(at) with at '' or the address.
  function withShare(say) {
    const el = h('p.lh-fine');
    const fill = at => el.replaceChildren(...say(at ? h('strong.lh-share', null, at) : null));
    fill(shareAt);
    if (shareAt == null) askShare().then(at => { if (el.isConnected || current) fill(at); });
    return el;
  }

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
    if (launch && (launch.mode === 'host' || launch.mode === 'join')) { showLaunch(launch); return; }
    if (launch && launch.mode === 'parkour') { showParkour(); return; }
    const actions = h('div.lh-actions');
    const note = h('p.lh-fine', null, 'Best with headphones. Click to begin, Esc to pause.');
    const say = text => { note.textContent = text; };

    // Story or Multiplayer.
    const pick = () => {
      const story = button('lh-go', 'Story', () => (canContinue ? storyChoice() : game.start({ fresh: true })));
      const multi = button('lh-ghost.lh-ghost--wide', 'Multiplayer', () => multiChoice().focus({ preventScroll: true }));
      const parkour = button('lh-ghost.lh-ghost--wide.lh-parkour', 'Parkour', () => go(modeHref(location.href, { mode: 'parkour' })));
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

    // Host a world on this computer, or join someone else's.
    const multiChoice = () => {
      const host = button('lh-go', 'Host a world', () => go(modeHref(location.href, { mode: 'host' })));
      const join = button('lh-ghost.lh-ghost--wide', 'Join a world', () => joinForm().focus({ preventScroll: true }));
      actions.replaceChildren(h('div.lh-stack', null, host, join, h('div.lh-back', null, back(pick))));
      say('Hosting opens a world on this computer. Friends join it with a short room code.');
      return host;
    };

    // Room code and name, then off to ?mode=join.
    const joinForm = () => {
      const asked = readLaunch(location.search);
      const room = h('input.lh-input.lh-input--code', {
        type: 'text', id: 'lh-room', name: 'room', maxlength: String(ROOM_MAX), placeholder: 'ABCD',
        autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', 'aria-describedby': 'lh-joinform-msg',
      });
      const name = h('input.lh-input', {
        type: 'text', id: 'lh-name', name: 'name', maxlength: String(NAME_MAX), placeholder: 'Sam',
        autocomplete: 'nickname', spellcheck: 'false', 'aria-describedby': 'lh-joinform-msg',
      });
      room.value = asked.room;
      name.value = asked.name || remembered();
      room.addEventListener('input', () => { const v = cleanRoom(room.value); if (v !== room.value) room.value = v; });
      const msg = h('p.lh-joinform-msg', { id: 'lh-joinform-msg', role: 'alert' });
      const submit = h('button.lh-go', { type: 'submit' }, 'Join');
      const form = h('form.lh-joinform', { novalidate: true, autocomplete: 'off' },
        h('label.lh-joinform-field', { for: 'lh-room' }, h('span.lh-label-text', null, 'Room code'), room),
        h('label.lh-joinform-field', { for: 'lh-name' }, h('span.lh-label-text', null, 'Your name'), name),
        msg, submit, h('div.lh-back', null, back(multiChoice)));
      form.addEventListener('submit', e => {
        e.preventDefault();
        e.stopPropagation();
        const r = cleanRoom(room.value), n = cleanName(name.value);
        const miss = !r ? room : !n ? name : null;
        room.classList.toggle('is-wrong', !r);
        name.classList.toggle('is-wrong', !!r && !n);
        if (miss) {
          msg.textContent = !r ? 'Type the room code from the host\'s screen.' : 'Write a name so the others know it is you.';
          miss.focus({ preventScroll: true });
          return;
        }
        play(game, 'ui:click');
        remember(n);
        go(modeHref(location.href, { mode: 'join', room: r, name: n }));
      });
      actions.replaceChildren(form);
      say('Ask the host for the room code on their screen.');
      return room.value && !name.value ? name : room;
    };

    const card = h('div.lh-card.lh-card--title', null,
      h('div.lh-emblem', { html: EMBLEM_SVG }),
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      h('p.lh-lede', null, 'a memory you can play'),
      actions,
      note);
    // A shared link (?mode=join&room=ABCD with no name) opens straight onto the join form.
    const asked = readLaunch(location.search);
    const first = asked.mode === 'join' ? joinForm() : pick();
    // No autofocus on the first screen: a focus ring before anyone has pressed a key reads as noise.
    // Tab still reaches the buttons, and every later step moves focus itself.
    show('title', card, 'Memory Game', asked.mode === 'join' ? first : null);
  }

  // The first card of a page launched as ?mode=host or ?mode=join: which room, then Begin.
  function showLaunch(launch) {
    const hosting = launch.mode === 'host';
    const begin = button('lh-go', 'Begin', () => game.start());
    const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
    const code = h('strong.lh-room-code', null, roomCode(launch.room) || '....');
    const name = cleanName(launch.name) || (game.localPlayer && game.localPlayer.name) || '';
    const body = hosting
      ? [h('p.lh-lede', null, 'Hosting room'), h('div.lh-room', { 'aria-live': 'polite' }, code),
        withShare(at => (at ? ['Friends open ', at, ', choose Multiplayer, then Join a world, and type this code.']
          : ['Friends open the game, choose Multiplayer, then Join a world, and type this code.']))]
      : [h('p.lh-lede.lh-joining', null, 'Joining room ', code, name ? [' as ', h('span.lh-who', null, name)] : null)];
    const card = h('div.lh-card.lh-card--title.lh-card--launch', { dataset: { launch: launch.mode } },
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      ...body,
      h('div.lh-stack', null, begin),
      h('p.lh-fine', null, 'Best with headphones. Esc to pause.'),
      h('div.lh-back', null, leave));
    show('title', card, hosting ? 'Hosting a world' : 'Joining a world', null);
    // The host's code can arrive a moment after the card (the net opens the room); keep it current.
    if (hosting) roomTimer = setInterval(() => { const c = roomCode(launch.room); if (c && code.textContent !== c) code.textContent = c; }, 300);
  }

  // The first card of a ?mode=parkour page: what the climb is, your best, Begin.
  function showParkour() {
    const begin = button('lh-go', 'Begin the climb', () => game.start());
    const leave = button('lh-quiet', 'Back to the title', () => go(titleUrl()));
    const best = game.parkour && game.parkour.run ? game.parkour.run.best : null;
    const card = h('div.lh-card.lh-card--title.lh-card--launch.lh-card--parkour', { dataset: { launch: 'parkour' } },
      h('h1.lh-title', { id: 'lh-title' }, 'Memory Game'),
      h('p.lh-lede', null, 'Parkour'),
      h('p.lh-parkour-what', null, 'A timed climb to the top of a painted island: seven checkpoints, and a prize at the top.'),
      best != null ? h('p.lh-parkour-best', null, 'Your best: ', h('strong', null, formatTime(best))) : null,
      h('div.lh-stack', null, begin),
      h('p.lh-fine', null, 'The clock starts when you step off the start. R restarts, Esc pauses.'),
      h('div.lh-back', null, leave));
    show('title', card, 'Parkour', null);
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
    const hosting = mode === 'host' || (game.net && game.net.role === 'host');
    const joined = !hosting && (mode === 'join' || (game.net && game.net.role === 'client'));
    const code = hosting ? roomCode() : '';
    // The host decides whether players can hurt each other (nothing is ever lost either way).
    const fight = h('button.lh-toggle', { type: 'button', title: 'Players can hurt each other. Nothing is ever lost.' });
    const paintFight = on => { fight.setAttribute('aria-pressed', String(on)); fight.textContent = on ? 'Fighting on' : 'Fighting off'; };
    fight.addEventListener('click', e => {
      e.stopPropagation();
      const on = fight.getAttribute('aria-pressed') !== 'true';
      set('pvp', on); paintFight(on);
      play(game, 'ui:click');
    });
    paintFight(!(game.config && game.config.creative && game.config.creative.pvp === false));
    const roomBlock = hosting
      ? h('div.lh-room-pause', null,
        h('div.lh-row', null, h('span.lh-label-text', null, 'Room code'), h('strong.lh-room-code.lh-room-code--small', null, code || '....')),
        withShare(at => (at ? ['Friends open ', at, ' and join with this code.'] : ['Friends join with this code.'])),
        h('div.lh-row', null, h('span.lh-label-text', null, 'Fighting'), fight))
      : null;

    const forgetSlot = h('div.lh-forget');
    const fillLeave = () => {
      const btn = button('lh-quiet', 'Back to the title', () => {
        if (!hosting) { go(titleUrl()); return; }
        const { row, focus } = confirmRow('Leave? The world closes for everyone in it.', 'Leave', 'Stay',
          () => go(titleUrl()), () => fillLeave().focus({ preventScroll: true }));
        forgetSlot.replaceChildren(row);
        focus.focus({ preventScroll: true });
      });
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
    // A joined world lives on the host's computer, so there is nothing here to forget, only to leave.
    if (mode === 'story' && !game.net) fillForget(); else fillLeave();

    const card = h('div.lh-card.lh-card--pause', null,
      h('h2.lh-heading', null, 'Paused'),
      resume,
      roomBlock,
      h('div.lh-settings', null, h('div.lh-row', null, h('span.lh-label-text', null, 'Sound'), sound), volume.el, sens.el),
      h('p.lh-fine', null, joined ? 'This world lives on the host\'s computer.' : 'Your memory is saved as you play.'),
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

  // navigate(url) loads another launch mode; tests replace it to catch the URL instead of leaving.
  Object.assign(api, {
    showTitle, showPause, showDeath, showResume, hideAll,
    navigate(url) { location.assign(url); },
  });
  Object.defineProperty(api, 'current', { get: () => current });
  return api;
}
