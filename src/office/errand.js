// The errands: work that sends you across the floor (print the report, then shred it). Phase 5, lane errand.
// docs/PHASE5.md "Errands" is the contract. The desktop's errand windows (desktop-tasks.js makeErrand) say
// what to do; this module is what happens in the room: the printer, the page in your hand, the shredder.
//
// createErrand(game, office) -> errand, at game.office.errand (main.js makes it right after the haunt and
// steps it right after the haunt every frame).
//
//   use(e) -> boolean   the story director passes every office:use {id, kind, x, y, z} here first; true means
//                       the errand took it (the director then shows no flat line for it)
//   prompt              what the office's work line should say about the errand now, or '' (nothing to do in
//                       the room): e.g. 'Collect the report from the printer.'
//   busy                an errand is open: a print or shred task is on the computer, or a page is in your hand
//   haunted             set by the director while stretch 2's print errand is up: the printer is where arrival
//                       2 happens, so using it emits errand:haunt and nothing else happens here
//   reset()             drop everything (no page in your hand, no job): a new chapter, a restore, an arrival
//   update(dt)          every frame, cheap
// Events: errand:haunt {x, y, z}, errand:printed, errand:shredded.
//
// MINIMAL VERSION until lane errand lands: using the printer or the shredder while its errand is on the
// computer finishes that errand (as phase 4 did). No Print button, no page, no carrying.

export function createErrand(game) {
  const bus = game.bus;
  const desk = () => game.desktop || null;
  const taskName = () => { const d = desk(), t = d && d.task; return (t && t.name) || (typeof t === 'string' ? t : null); };
  const errand = {
    haunted: false,
    get busy() { const n = taskName(); return n === 'print' || n === 'shred'; },
    get prompt() {
      const n = taskName();
      if (n === 'print') return 'Collect the report from the printer.';
      if (n === 'shred') return 'Take the report to the shredder.';
      return '';
    },
    use(e) {
      if (!e) return false;
      const n = taskName();
      if (e.kind === 'printer' && n === 'print') {
        if (errand.haunted) { bus.emit('errand:haunt', { x: e.x, y: e.y, z: e.z }); return true; }
        const d = desk();
        if (d && d.finishTask('print')) { bus.emit('errand:printed', {}); return true; }
      }
      if (e.kind === 'shredder' && n === 'shred') {
        const d = desk();
        if (d && d.finishTask('shred')) { bus.emit('errand:shredded', {}); return true; }
      }
      return false;
    },
    reset() { errand.haunted = false; },
    update() {},
  };
  return errand;
}
