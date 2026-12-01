// The useless tasks on the grey computer. Lane D.
//
// Each factory makes one round of one task: makeTask(name, ctx) -> { name, el, update(dt), key(e), cancel(), destroy() }
// plus the hooks an interruption needs (inbox.arrive(), sheet.paint() and sheet.gridRect(), sync.rewind()).
// cancel() lets go of whatever the pointer holds (a file mid-drag): the desktop calls it when input stops
// reaching the tasks, and before destroy() when the task goes away.
// ctx: { round, stage, play(name), done(message), toLocal(clientX, clientY), screen, inputOK() }.
// A task calls ctx.done(message) once when it is finished; the desktop then brings the next one.
// Every task is a real interaction that takes 10 to 20 seconds and asks nothing clever of you, except the
// two errands ('print', 'shred'): their windows only say where to go, and they end when the desktop is told
// the errand was done in the room (finished(), which the desktop calls from finishTask).
// No task takes the keys W, A, S, D or Space: at the desk those stand you up (lane C's walker).
import { h } from '../ui/hud-dom.js';
import * as T from './desktop-words.js';
import { CHROME_SVG, CHECK_SVG, ICON_SVG, TILE_SVG, fileSvg, pixelColour } from './desktop-art.js';
import { trackPress } from '../ui/press.js';

// A file name that may wrap only after an underscore or before its extension (never mid-word).
export function breakable(name) {
  const f = document.createDocumentFragment();
  String(name).split(/(?<=_)|(?=\.[a-z]+$)/i).forEach((part, i) => { if (i) f.append(document.createElement('wbr')); f.append(part); });
  return f;
}

const wait = s => new Promise(r => setTimeout(r, s * 1000));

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
const shake = el => { try { el.animate([{ transform: 'none' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(4px)' }, { transform: 'translateX(-2px)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); } catch (e) { /* no shake */ } };
// A status line at the foot of a window that says one thing at a time.
function statusLine() {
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

export function makeTask(name, ctx) {
  const make = {
    inbox: makeInbox, sheet: makeSheet, files: makeFiles, restore: c => makeFiles(c, true), approve: makeApprove, sync: makeSync, captcha: makeCaptcha,
    print: c => makeErrand(c, T.PRINT, 'printer'), shred: c => makeErrand(c, T.SHRED, 'shredder'),
  }[name];
  if (!make) throw new Error('no task ' + name);
  const t = make(ctx);
  t.name = name;
  t.update = t.update || (() => {});
  t.key = t.key || (() => false);
  t.cancel = t.cancel || (() => {});
  t.destroy = t.destroy || (() => {});
  return t;
}

// ---------------------------------------------------------------- 1. mark 12 emails as read
function makeInbox(ctx) {
  const { el, body } = osWindow('dk-mail', T.INBOX_TITLE);
  const head = h('strong.dk-mail-head');
  const all = h('button.dk-btn.is-off', { type: 'button' }, T.INBOX_ALL);
  const list = h('ol.dk-mail-list');
  const status = statusLine();
  body.append(h('div.dk-tools', null, head, h('span.dk-hint', null, T.INBOX_HINT), all), list, status.el);
  let unread = 0, finished = false;
  const setHead = () => { head.textContent = T.inboxHead(unread); };
  const row = (m, isNew) => {
    const li = h('li.dk-mail-row.is-unread', { tabindex: '-1' },
      h('i.dk-unread', { 'aria-hidden': 'true' }), h('span.dk-from', null, m.from || ' '), h('span.dk-subj', null, m.subject), h('time.dk-time', null, m.time));
    if (isNew) li.classList.add('is-new');
    li.addEventListener('click', () => {
      if (!ctx.inputOK() || !li.classList.contains('is-unread')) return;
      li.classList.remove('is-unread');
      unread--; setHead();
      ctx.play('office:click');
      if (unread <= 0 && !finished) { finished = true; status.say(T.INBOX_DONE, { keep: true }); ctx.done(T.INBOX_DONE); }
    });
    unread++;
    return li;
  };
  for (const m of T.inboxRound(ctx.round, ctx.stage)) list.append(row(m));
  setHead();
  all.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); status.say(T.INBOX_ALL_NO); shake(all); });
  return {
    el,
    // The email with no subject: it slides in at the top, unread, and nobody sent it.
    async arrive() {
      const [from, subject] = T.NO_SUBJECT;
      const li = row({ from, subject, time: T.MAIL_TIMES[0] }, true);
      li.classList.add('is-nobody');
      list.prepend(li);
      setHead();
      await wait(0.6);
    },
    get unread() { return unread; },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- 2. type 0 into every cell of column F
function makeSheet(ctx) {
  const { el, body } = osWindow('dk-sheet', T.SHEET_NAME);
  const nameBox = h('span.dk-namebox'), formula = h('span.dk-formula');
  const zero = h('button.dk-btn.dk-zero', { type: 'button', title: 'Insert 0' }, '0');
  const tools = h('div.dk-tools', null,
    h('span.dk-fmt', null, h('b', null, 'B'), h('i', null, 'I'), h('u', null, 'U')), zero, h('span.dk-hint', null, T.SHEET_HINT));
  const fbar = h('div.dk-fbar', null, nameBox, h('i.dk-fx', null, 'fx'), formula);
  const gridEl = h('div.dk-grid', { role: 'grid', 'aria-label': T.SHEET_NAME });
  const status = statusLine();
  body.append(tools, fbar, h('div.dk-grid-wrap', null, gridEl), status.el);
  const C = T.SHEET_COLS, R = T.SHEET_ROWS, F = T.SHEET_F;
  gridEl.style.setProperty('--cols', C);
  gridEl.append(h('i.dk-gh.dk-corner'));
  const heads = [];
  for (let c = 0; c < C; c++) { const hd = h('i.dk-gh', null, T.colName(c)); if (c === F) hd.classList.add('is-f'); heads.push(hd); gridEl.append(hd); }
  const cells = [];
  for (let r = 0; r < R; r++) {
    gridEl.append(h('i.dk-gh.dk-rh', null, String(r + 1)));
    const line = [];
    for (let c = 0; c < C; c++) {
      const v = T.sheetValue(c, r);
      const cell = h('span.dk-cell', { role: 'gridcell', dataset: { r, c } }, v);
      if (c === 0) cell.classList.add('is-text');
      if (c === F) cell.classList.add('is-f');
      cell.addEventListener('pointerdown', () => { if (ctx.inputOK()) { select(r, c); } });
      gridEl.append(cell);
      line.push(cell);
    }
    cells.push(line);
  }
  // From the third office stage one cell far from column F is already a pale green, and nobody did it.
  if (ctx.stage >= 2) { cells[R - 2][C - 2].classList.add('is-odd'); }
  let sel = { r: 0, c: F }, finished = false, painting = false;
  function select(r, c) {
    r = Math.max(0, Math.min(R - 1, r)); c = Math.max(0, Math.min(C - 1, c));
    cells[sel.r][sel.c].classList.remove('is-sel');
    sel = { r, c };
    const cell = cells[r][c];
    cell.classList.add('is-sel');
    nameBox.textContent = T.colName(c) + (r + 1);
    formula.textContent = cell.textContent;
  }
  select(0, F);
  const zeros = () => cells.reduce((n, line) => n + (line[F].textContent === '0' ? 1 : 0), 0);
  function type(ch, byKey = false) {
    const cell = cells[sel.r][sel.c];
    if (sel.c === F && ch !== '0') { status.say(T.SHEET_ONLY_ZERO); shake(cell); return; }
    cell.textContent = ch;
    cell.classList.add('is-typed');
    if (!byKey) ctx.play('office:click');      // a key typed it: desktop.js has already played the key
    select(sel.r + 1 < R ? sel.r + 1 : sel.r, sel.c);
    if (!finished && zeros() === R) { finished = true; status.say(T.SHEET_DONE, { keep: true }); ctx.done(T.SHEET_DONE); }
  }
  zero.addEventListener('click', () => { if (ctx.inputOK() && !painting) type('0'); });
  return {
    el,
    key(e) {
      if (painting) return false;
      const k = e.key;
      // digits and signs only: the letters are not the spreadsheet's (W A S D stand you up)
      if (k.length === 1 && /[0-9.,\-+=%]/.test(k) && !e.metaKey && !e.ctrlKey) { type(k, true); return true; }
      if (k === 'Backspace' || k === 'Delete') { cells[sel.r][sel.c].textContent = ''; formula.textContent = ''; return true; }
      if (k === 'Enter' || k === 'ArrowDown') { select(sel.r + 1, sel.c); return true; }
      if (k === 'ArrowUp') { select(sel.r - 1, sel.c); return true; }
      if (k === 'ArrowLeft') { select(sel.r, sel.c - 1); return true; }
      if (k === 'ArrowRight' || k === 'Tab') { select(sel.r, sel.c + 1); return true; }
      return false;
    },
    // The zeros turn into colour first, then the colour spreads cell by cell until the grid is a little
    // pixel picture of a tree and a sheep. Resolves when the last cell is painted.
    async paint() {
      painting = true;
      cells[sel.r][sel.c].classList.remove('is-sel');
      const order = [];
      for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
        const typed = c === F && cells[r][c].textContent === '0';
        // typed zeros first, then outward from column F with a little wobble so it spreads like paint
        const d = typed ? r * 0.12 : 1.2 + Math.abs(c - F) * 0.95 + Math.abs(r - 5.5) * 0.28 + ((r * 7 + c * 13) % 5) * 0.11;
        order.push([d, r, c]);
      }
      order.sort((a, b) => a[0] - b[0]);
      const step = 3.6 / order.length;
      order.forEach(([, r, c], i) => {
        const cell = cells[r][c];
        cell.style.transitionDelay = (i * step).toFixed(3) + 's';
        cell.style.backgroundColor = pixelColour(c, r);
        cell.classList.add('is-paint');
      });
      gridEl.classList.add('is-painting');
      for (const hd of heads) hd.classList.add('is-paint');
      await wait(order.length * step + 0.4);
      gridEl.classList.add('is-painted');
    },
    gridRect() { return localRect(gridEl, ctx.screen); },
    get zeros() { return zeros(); },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- 3. drag the FINAL files into Archive
// ... and 3b, `restore`: an email asks for them back, so the same three files are dragged out of Archive
// into the folder they came from. The same window, the other way round.
function makeFiles(ctx, restore = false) {
  const { el, body } = osWindow(restore ? 'dk-files.dk-restore' : 'dk-files', T.FILES_TITLE);
  const words = restore ? T.RESTORE : T.FILES;
  const { finals, others } = restore ? T.restoreRound(ctx.round) : T.filesRound(ctx.round);
  const count = h('span.dk-arch-count');
  const archive = h('div.dk-archive', { role: 'button', 'aria-label': words.target },
    h('i.dk-arch-icon', { html: ICON_SVG.folder }), h('span.dk-arch-name', null, words.target), count);
  const area = h('div.dk-file-area');
  const status = statusLine();
  if (restore) body.append(h('div.dk-ask', null, h('i.dk-ask-icon', { html: ICON_SVG.mail }), h('strong.dk-ask-from', null, words.from), h('span.dk-ask-text', null, words.ask)));
  body.append(h('div.dk-tools', null, h('span.dk-path', null, words.path), h('span.dk-hint', null, words.hint)),
    h('div.dk-file-main', null, area, archive), status.el);
  let filed = 0, finished = false, picked = null;
  const setCount = () => { count.textContent = filed ? filed + (filed === 1 ? ' item' : ' items') : 'Empty'; };
  setCount();
  // A shuffled but fixed order: the FINAL files are never all in a row.
  const names = [finals[0], others[0], finals[1], finals[2], others[1]];
  const kindOf = n => (/\.xlsx$/.test(n) ? 'xlsx' : /\.jpg$/.test(n) ? 'jpg' : /\.pdf$/.test(n) ? 'pdf' : 'doc');
  const files = names.map(n => {
    const f = h('div.dk-file', { dataset: { name: n }, title: n }, h('i.dk-file-icon', { html: fileSvg(kindOf(n)) }), h('span.dk-file-name', null, breakable(n)));
    f.addEventListener('pointerdown', e => grab(e, f));
    area.append(f);
    return f;
  });
  const isFinal = f => finals.includes(f.dataset.name);
  function fileIt(f) {
    if (!isFinal(f)) { status.say(words.wrong); shake(archive); ctx.play('office:click'); return false; }
    f.classList.add('is-filed');
    f.classList.remove('is-picked');
    filed++; setCount();
    archive.classList.remove('is-bump'); void archive.offsetWidth; archive.classList.add('is-bump');
    ctx.play('office:click');
    if (filed >= finals.length && !finished) { finished = true; status.say(words.done, { keep: true }); ctx.done(words.done); }
    return true;
  }
  // Drag with the pointer; a click without moving picks the file up, and a click on Archive files it.
  // One drag at a time. The ghost floats on the whole page (outside this window), so it is cleared in one
  // place, the press's end, whatever ends it: the release, the browser taking the pointer, the window losing
  // focus, or cancel() (this task going away, the desktop no longer taking input). Only a release drops.
  let drag = null;
  function grab(e, f) {
    if (drag || !ctx.inputOK() || f.classList.contains('is-filed') || e.button !== 0) return;
    e.preventDefault();
    const start = ctx.toLocal(e.clientX, e.clientY);
    const r = localRect(f, ctx.screen);
    const off = { x: start.x - r.x, y: start.y - r.y };
    let ghost = null, moved = false;
    const move = ev => {
      const p = ctx.toLocal(ev.clientX, ev.clientY);
      if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < 5) return;
      if (!moved) {
        moved = true;
        ghost = f.cloneNode(true);
        ghost.classList.add('dk-ghost');
        ghost.style.width = r.w + 'px';
        ctx.screen.append(ghost);
        f.classList.add('is-dragging');
      }
      ghost.style.transform = 'translate(' + (p.x - off.x) + 'px,' + (p.y - off.y) + 'px)';
      archive.classList.toggle('is-over', overArchive(ev));
    };
    const end = (ev, how) => {
      drag = null;
      archive.classList.remove('is-over');
      if (ghost) ghost.remove();
      f.classList.remove('is-dragging');
      if (how !== 'up' || !ctx.inputOK()) return;
      if (!moved) pick(f);
      else if (overArchive(ev)) fileIt(f);
    };
    drag = trackPress(f, e, { move, end });
  }
  // The pointer is over Archive, or very near it (forgiving for a first-time mouse).
  function overArchive(ev) {
    const p = ctx.toLocal(ev.clientX, ev.clientY), a = localRect(archive, ctx.screen), pad = 18;
    return p.x > a.x - pad && p.x < a.x + a.w + pad && p.y > a.y - pad && p.y < a.y + a.h + pad;
  }
  function pick(f) {
    if (picked) picked.classList.remove('is-picked');
    picked = picked === f ? null : f;
    if (picked) picked.classList.add('is-picked');
    ctx.play('office:click');
  }
  archive.addEventListener('click', () => {
    if (!ctx.inputOK() || !picked) return;
    const f = picked; picked = null;
    if (!fileIt(f)) f.classList.remove('is-picked');
  });
  return {
    el, get filed() { return filed; }, files, archive,
    cancel() { if (drag) drag.cancel(); },
    destroy() { status.stop(); },
  };
}

// ---------------------------------------------------------------- the errands: print the report, shred the report
// The window names the machine on this floor and says what to do there. Nothing in it can be clicked to
// finish it: the errand is done in the room, and finished() is what the desktop calls when it has been.
function makeErrand(ctx, words, icon) {
  const { el, body } = osWindow('dk-errand', words.title);
  const status = h('dd.dk-errand-status', { role: 'status', 'aria-live': 'polite' }, words.status);
  body.append(
    h('div.dk-sync-top', null, h('i.dk-sync-icon', { html: ICON_SVG[icon] }), h('div.dk-sync-words', null, h('strong', null, words.head), h('span.dk-sync-text', null, words.file))),
    h('dl.dk-errand-rows', null, h('dt', null, words.whereLabel), h('dd', null, words.where), h('dt', null, T.ERRAND_STATUS), status),
    h('p.dk-errand-foot', null, words.foot));
  return {
    el, errand: true, message: words.done,
    finished() { status.textContent = words.done; el.classList.add('is-done'); },
  };
}

// ---------------------------------------------------------------- 4. approve a request to approve a request
function makeApprove(ctx) {
  const data = T.approveRound(ctx.round);
  const el = h('div.dk-approve');
  const backing = osWindow('dk-requests', T.APPROVE_TITLE);
  backing.body.append(h('div.dk-req-empty', null, h('i.dk-req-icon', { html: ICON_SVG.mail }), h('span', null, '1 request waiting')));
  el.append(backing.el);
  let finished = false;
  const stack = [];
  function dialog(i) {
    const d = data.dialogs[i];
    const note = h('p.dk-dlg-note');
    const no = h('button.dk-btn', { type: 'button' }, T.APPROVE_NO);
    const yes = h('button.dk-btn.is-main', { type: 'button' }, T.APPROVE_YES);
    const { el: win, body } = osWindow('dk-dialog', d.title);
    body.append(h('p.dk-dlg-text', null, d.text), note, h('div.dk-dlg-btns', null, no, yes));
    win.style.setProperty('--i', i);
    win.classList.add('is-new');
    no.addEventListener('click', () => { if (!ctx.inputOK()) return; ctx.play('office:click'); note.textContent = T.APPROVE_NO_SAYS; shake(win); });
    yes.addEventListener('click', () => {
      if (!ctx.inputOK() || finished || stack[stack.length - 1] !== win) return;
      ctx.play('office:click');
      if (i < data.dialogs.length - 1) { dialog(i + 1); return; }
      finished = true;
      for (const w of stack) w.classList.add('is-gone');
      backing.body.replaceChildren(h('div.dk-req-empty.is-done', null, h('i.dk-req-icon', { html: CHECK_SVG }), h('span', null, data.done)));
      ctx.done(data.done);
    });
    for (const w of stack) w.classList.add('is-under');
    stack.push(win);
    el.append(win);
  }
  dialog(0);
  return { el, get depth() { return stack.length; } };
}

// ---------------------------------------------------------------- 5. wait for Sync
function makeSync(ctx) {
  const { el, body } = osWindow('dk-sync', T.SYNC_TITLE);
  const text = h('span.dk-sync-text'), pct = h('span.dk-sync-pct');
  const fill = h('i.dk-progress-fill');
  const cancel = h('button.dk-btn', { type: 'button' }, T.SYNC_CANCEL);
  const note = h('span.dk-sync-note');
  body.append(
    h('div.dk-sync-top', null, h('i.dk-sync-icon', { html: ICON_SVG.drive }), h('div.dk-sync-words', null, h('strong', null, T.SYNC_HEAD), text)),
    h('div.dk-progress', { role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100' }, fill),
    h('div.dk-sync-foot', null, pct, note, cancel),
    h('p.dk-sync-wait', null, T.SYNC_WAIT));
  let t = 0, p = 0, shown = -1, finished = false, rewinding = null, cancelTimer = 0;
  const bar = body.querySelector('.dk-progress');
  // Below zero the fill grows the other way, out of the start of its track and out of the window.
  function draw(v, words) {
    if (Math.abs(v - shown) > 0.0015) {
      if (v < 0 && shown >= 0) el.classList.add('is-below');
      shown = v;
      fill.style.transform = 'scaleX(' + v.toFixed(4) + ')';
      pct.textContent = T.syncPercent(v);
      bar.setAttribute('aria-valuenow', String(Math.max(0, Math.round(v * 100))));
    }
    if (text.textContent !== words) text.textContent = words;
  }
  cancel.addEventListener('click', () => {
    if (!ctx.inputOK() || finished || cancel.disabled) return;
    ctx.play('office:click');
    cancel.disabled = true; cancel.textContent = T.SYNC_CANCELLING;
    clearTimeout(cancelTimer);
    cancelTimer = setTimeout(() => { cancel.disabled = false; cancel.textContent = T.SYNC_CANCEL; note.textContent = T.SYNC_NO_CANCEL; cancelTimer = setTimeout(() => { note.textContent = ''; }, 2600); }, 1500);
  });
  draw(0, T.SYNC_STEPS[0][2]);
  return {
    el,
    update(dt) {
      if (rewinding) {
        // The bar runs backwards to zero, slowly at first, and the words go quiet. Asked to, it does not
        // stop there: it keeps going below zero for as long as the window is up.
        rewinding.t += dt;
        const k = Math.min(1, rewinding.t / rewinding.d), e = k * k * (3 - 2 * k);
        p = rewinding.from * (1 - e);
        if (k >= 1 && rewinding.below) p = Math.max(-0.99, -T.SYNC_BELOW_RATE * (rewinding.t - rewinding.d));
        draw(p, '');
        if (k >= 1 && rewinding.resolve) { const done = rewinding.resolve; rewinding.resolve = null; done(); }
        if (k >= 1 && !rewinding.below) rewinding = null;
        return;
      }
      if (finished) return;
      t += dt;
      const s = T.syncAt(t);
      p = s.p;
      draw(p, s.text);
      if (s.done) { finished = true; cancel.disabled = true; ctx.done(T.SYNC_DONE); }
    },
    // Resolves when the bar reaches zero. With {below: true} it carries on down from there.
    rewind(seconds = 3.2, { below = false } = {}) {
      finished = true; cancel.disabled = true;
      // a bar that has barely started fills a little first, so there is something to lose
      const from = Math.max(p, 0.86);
      draw(from, '');
      if (rewinding && rewinding.resolve) rewinding.resolve();
      return new Promise(resolve => { rewinding = { t: 0, d: seconds, from, resolve, below }; });
    },
    get progress() { return p; },
    destroy() { clearTimeout(cancelTimer); if (rewinding) { const r = rewinding.resolve; rewinding = null; if (r) r(); } },
  };
}

// ---------------------------------------------------------------- 6. select every square that contains a spreadsheet
function makeCaptcha(ctx) {
  const { el, body } = osWindow('dk-captcha', T.CAPTCHA_TITLE);
  const tilesEl = h('div.dk-tiles');
  const go = h('button.dk-btn.is-main', { type: 'button' }, T.CAPTCHA_GO);
  const status = statusLine();
  body.append(h('div.dk-cap-head', null, h('strong', null, T.CAPTCHA_ASK), h('span', null, T.CAPTCHA_SUB)), tilesEl, h('div.dk-cap-foot', null, status.el, go));
  let attempt = 0, finished = false, tiles = [];
  function deal() {
    const kinds = T.captchaRound(ctx.round * 5 + attempt, ctx.stage);
    tilesEl.replaceChildren();
    tiles = kinds.map(kind => {
      const b = h('button.dk-tile', { type: 'button', 'aria-pressed': 'false', dataset: { kind } }, h('i.dk-tile-art', { html: TILE_SVG[kind] }), h('i.dk-tile-check', { html: CHECK_SVG }));
      b.addEventListener('click', () => {
        if (!ctx.inputOK() || finished) return;
        ctx.play('office:click');
        b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
      });
      tilesEl.append(b);
      return b;
    });
  }
  deal();
  go.addEventListener('click', () => {
    if (!ctx.inputOK() || finished) return;
    ctx.play('office:click');
    const right = tiles.every(b => (b.getAttribute('aria-pressed') === 'true') === !!T.TILES[b.dataset.kind]);
    if (right) { finished = true; go.disabled = true; tilesEl.classList.add('is-done'); status.say(T.CAPTCHA_DONE, { keep: true, kind: 'ok' }); ctx.done(T.CAPTCHA_DONE); return; }
    attempt++;
    status.say(T.CAPTCHA_AGAIN, { kind: 'no' });
    shake(tilesEl);
    deal();
  });
  return { el, get tiles() { return tiles; }, destroy() { status.stop(); } };
}

// The layout rectangle of `el` in page coordinates of `screen` (offsets ignore the fit transform).
export function localRect(el, screen) {
  let x = 0, y = 0, n = el;
  while (n && n !== screen) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
