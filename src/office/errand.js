// The errands: work that sends you across the floor (print the report, then shred it). Phase 5, lane errand.
// docs/PHASE5.md "Lane errand" is the contract; docs/STORY.md "The work" says how it should feel: dull,
// short, clear. The desktop's errand windows (desktop-tasks.js makeErrand) are the computer's half; this
// module is the room's: the job waiting at the printer, the page in your hand, the shredder.
//
// createErrand(game) -> errand, at game.office.errand (main.js makes it right after the haunt and steps it
// right after the haunt every frame).
//
//   use(e) -> boolean   the story director passes every office:use {id, kind, x, y, z} here first; true means
//                       the errand took it (the director then shows no flat line for it). A use it takes but
//                       cannot act on says its own short line through game.officeUi.say.
//   prompt              what the office's work line should say about the errand now, or '' when the errand
//                       needs nothing in the room (before Print is clicked the task's own line shows instead):
//                       "Collect the report from the printer (back wall).", then "Take the report to the
//                       shredder (by the filing cabinets).", then "Sit back down: click your chair." until
//                       you are seated
//   busy                a print or shred task is open on the computer, or a page is in your hand
//   haunted             set by the director while stretch 2's print errand is up: using the printer then
//                       emits errand:haunt and nothing else happens here (arrival 2 is the haunt's)
//   label(thing)        what a click on `thing` (walker.target) does for the errand, for the HUD's use label
//                       ("Collect the printout", "Shred the report"), or '' when it does nothing special
//   hand                the page is in your hand
//   state               {mode, hand, job, act, prompt} for proofs
//   reset()             drop everything: no page in your hand, no job, no blinking light
//   update(dt)          every frame, cheap: a few property reads, the light's blink, the page's way
// Events: errand:sent {x, y, z} (Print was clicked: the job is at the printer), errand:whir {x, y, z} (the
// printer runs off the page), errand:printed {x, y, z, from} (the page is in your hand: 'printer' or, picked
// up again, 'tray'), errand:feed {x, y, z} (the page goes into the shredder), errand:shredded {x, y, z},
// errand:blink {x, y, z} (the job light comes on: its tick), errand:haunt {x, y, z}.
//
// How it goes. The computer says what is open (desktop.task: {name, done, sent}); this module adds what only
// the room knows: whether the page is in your hand, and what is happening at a machine right now.
//   'dialog'     the print dialog is up and Print has not been clicked: the printer says "Nothing has been
//                sent to it yet."
//   'waiting'    Print was clicked: the job light blinks; using the printer runs it ('collecting': a whir of
//                about a second, the page slides into the tray, then it is in your hand) and the print task
//                is finished ("Collected."); the desktop is asked for "Shred the report." at once
//   'carrying'   the page is in your hand: seen at the bottom right of your view while you stand, kept if you
//                sit down with it. Using the shredder feeds it in ('feeding': down into the slot, a grind)
//                and the shred task is finished ("Shredded.")
//   'tray'       the shred task is open and the page is not in your hand (a reset dropped it): it lies in the
//                printer's tray, and using the printer picks it up again, so the work can always be done
//   'back'       shredded while on your feet: "Sit back down: click your chair." until you are seated
//   'idle'       nothing: every use gets the director's flat line
// A use the errand takes is marked on the event (e.taken), so the sound can leave out the empty shredder's
// grind when the page is going in (src/audio/audio.js).

export const WORDS = {
  collect: 'Collect the report from the printer (back wall).',
  shred: 'Take the report to the shredder (by the filing cabinets).',
  sit: 'Sit back down: click your chair.',
  notSent: 'Nothing has been sent to it yet.',
  nothingElse: 'Nothing else is waiting.',
  atPrinter: 'The report is still at the printer.',
  labelCollect: 'Collect the printout',
  labelShred: 'Shred the report',
};
// Seconds. whir: the printer running the page off (it slides into the tray over its second half); lift: the
// page from the tray into your hand; feed: held over the slot, drawn in, gone; blink: the job light's period,
// lit for blinkOn of it; raise: the page coming up into view (and down again) as you stand or sit.
export const TIMES = { whir: 1.1, lift: 0.3, feed: 1.2, blink: 1.2, blinkOn: 0.55, raise: 0.25, slideFrom: 0.4 };

const finite = v => typeof v === 'number' && Number.isFinite(v);
const at = p => (p && finite(p.x) && finite(p.y) && finite(p.z) ? { x: p.x, y: p.y, z: p.z } : {});

export function createErrand(game) {
  const bus = game.bus;
  const emit = (name, e) => { try { if (bus) bus.emit(name, e); } catch (err) { console.error('[errand] ' + name + ' listener failed', err); } };
  const desk = () => game.desktop || null;
  const props = () => { const o = game.office; return (o && o.props) || null; };
  const spot = k => { const o = game.office, s = o && o.spots; return at(s && (s[k] || (k === 'tray' ? s.printer : null))); };
  const say = text => { const u = game.officeUi; if (u && typeof u.say === 'function') { try { u.say(text); } catch (e) { console.error('[errand] say failed', e); } } };
  const task = () => { const d = desk(), t = d && d.task; return t && typeof t === 'object' ? t : null; };
  const open = name => { const t = task(); return !!t && t.name === name && !t.done; };
  const standing = () => { const w = game.walker; return !!w && w.posture === 'standing'; };

  let hand = false;          // the page is yours
  let act = null;            // {kind: 'collect' | 'take' | 'feed', t, dur}: something happening at a machine
  let back = false;          // shredded on your feet: the way back to the chair is all that is left
  let blinkT = 0, lit = false, raise = 0;
  const shown = { job: null, where: null, k: -1 };

  function mode() {
    if (act) return act.kind === 'feed' ? 'feeding' : 'collecting';
    if (hand) return 'carrying';
    const t = task();
    if (t && !t.done && t.name === 'print') return t.sent ? 'waiting' : 'dialog';
    if (t && !t.done && t.name === 'shred') return 'tray';
    if (back) return 'back';
    return 'idle';
  }
  function promptOf(m) {
    if (m === 'waiting' || m === 'collecting' || m === 'tray') return WORDS.collect;
    if (m === 'carrying' || m === 'feeding') return WORDS.shred;
    if (m === 'back') return WORDS.sit;
    return '';
  }
  const mark = e => { try { e.taken = true; } catch (err) { /* a frozen event is still taken */ } return true; };

  function begin(kind) {
    act = { kind, t: 0, dur: kind === 'collect' ? TIMES.whir + TIMES.lift : kind === 'take' ? TIMES.lift : TIMES.feed };
    if (kind === 'collect') emit('errand:whir', spot('tray'));
    if (kind === 'feed') emit('errand:feed', spot('shredder'));
  }
  function end() {
    const a = act, d = desk();
    act = null;
    if (a.kind === 'collect' || a.kind === 'take') {
      // the computer moved on underneath (the print dialog was replaced by something that is not an errand):
      // the page stays where it is
      const t = task();
      if (a.kind === 'collect' && !(t && t.name === 'print')) return;
      hand = true; raise = 0; back = false;
      if (d) {
        if (a.kind === 'collect' && open('print') && typeof d.finishTask === 'function') d.finishTask('print');
        // the page is in your hand now, so its shredding is the work now: on the computer at once
        if (!open('shred') && typeof d.nextTask === 'function') d.nextTask('shred');
      }
      emit('errand:printed', { ...spot('tray'), from: a.kind === 'collect' ? 'printer' : 'tray' });
      return;
    }
    // fed in: gone
    hand = false;
    if (d) {
      const t = task();
      // the request is not up yet (the desktop is between tasks after "Collected."): it is now, and done
      if (!open('shred') && (!t || t.done || t.name === 'print') && typeof d.nextTask === 'function') d.nextTask('shred');
      if (open('shred') && typeof d.finishTask === 'function') d.finishTask('shred');
    }
    back = standing();
    emit('errand:shredded', spot('shredder'));
  }

  function use(e) {
    if (!e || typeof e !== 'object') return false;
    if (e.kind === 'printer') {
      if (errand.haunted) { emit('errand:haunt', at(e)); return mark(e); }
      const m = mode();
      if (m === 'collecting' || m === 'feeding') return mark(e);
      if (m === 'waiting') { begin('collect'); return mark(e); }
      if (m === 'tray') { begin('take'); return mark(e); }
      if (m === 'dialog') { say(WORDS.notSent); return mark(e); }
      if (m === 'carrying') { say(WORDS.nothingElse); return mark(e); }
      return false;
    }
    if (e.kind === 'shredder') {
      const m = mode();
      if (m === 'feeding' || m === 'collecting') return mark(e);
      if (m === 'carrying') { begin('feed'); return mark(e); }
      if (m === 'waiting' || m === 'tray') { say(WORDS.atPrinter); return mark(e); }
      return false;
    }
    return false;
  }

  function reset() {
    hand = false; act = null; back = false; raise = 0; blinkT = 0; lit = false;
    errand.haunted = false;
    show();
  }

  // The page in your hand shows only on your feet in the office, with the view yours (not while you get up
  // or sit down, not in an arrival, never in the island).
  function inView() {
    if (!hand || act || game.layer !== 'office' || !standing()) return false;
    const c = game.cinema;
    if (c && c.drivesCamera) return false;
    const st = game.story && game.story.state;
    return !st || !st.step || st.step === 'office';
  }

  // Tell the room what to show, only when it changed.
  function show() {
    const P = props();
    if (!P) return;
    const job = lit;
    let where = 'none', k = 0;
    const m = mode();
    if (act && act.kind === 'collect') {
      const s = Math.max(0, (act.t - TIMES.whir * TIMES.slideFrom) / (TIMES.whir * (1 - TIMES.slideFrom)));
      where = 'tray'; k = Math.min(1, s);
    } else if (act && act.kind === 'take') { where = 'tray'; k = 1; }
    else if (act && act.kind === 'feed') { where = 'shred'; k = Math.min(1, act.t / act.dur); }
    else if (m === 'tray') { where = 'tray'; k = 1; }
    else if (hand && raise > 0) { where = 'hand'; k = raise; }
    if (typeof P.jobLight === 'function' && job !== shown.job) { shown.job = job; P.jobLight(job); }
    if (typeof P.printout === 'function' && (where !== shown.where || Math.abs(k - shown.k) > 1e-4)) { shown.where = where; shown.k = k; P.printout(where, k); }
  }

  function update(dt) {
    dt = finite(dt) && dt > 0 ? Math.min(dt, 0.25) : 0;
    if (act) { act.t += dt; if (act.t >= act.dur) end(); }
    const m = mode();
    // the job light: blinking while a job waits (lit as Print is clicked), steady while it runs
    if (m === 'waiting') {
      const was = lit;
      blinkT = (blinkT + dt) % TIMES.blink;
      lit = blinkT < TIMES.blinkOn;
      if (lit && !was) emit('errand:blink', spot('printer'));
    } else { lit = m === 'collecting' && act && act.kind === 'collect'; blinkT = 0; }
    if (back && !standing()) back = false;
    const want = inView() ? 1 : 0;
    if (raise !== want) {
      raise = want > raise ? Math.min(1, raise + dt / TIMES.raise) : Math.max(0, raise - dt / TIMES.raise);
      if (Math.abs(raise - want) < 1e-6) raise = want;
    }
    show();
  }

  if (bus && typeof bus.on === 'function') {
    bus.on('desktop:print', () => {
      blinkT = 0; lit = false;        // the light comes on at once (update sees it go from dark to lit)
      emit('errand:sent', spot('printer'));
    });
  }

  const errand = {
    haunted: false,
    use, reset, update,
    label(thing) {
      const k = thing && thing.kind, m = mode();
      if (k === 'printer' && (m === 'waiting' || m === 'tray')) return WORDS.labelCollect;
      if (k === 'shredder' && m === 'carrying') return WORDS.labelShred;
      return '';
    },
    get prompt() { return promptOf(mode()); },
    get busy() { return open('print') || open('shred') || hand || !!act; },
    get hand() { return hand; },
    get state() { const m = mode(); return { mode: m, hand, job: m === 'waiting', act: act ? act.kind : null, prompt: promptOf(m) }; },
  };
  return errand;
}
