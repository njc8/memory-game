// Every word the grey computer says. Lane D. Pure (no DOM), so node can test it.
//
// The tone is dry and specific: real office software, slightly too real. Nothing here is a joke with a
// punchline; the work is simply useless, and the software is very sure it matters.
// No em dashes anywhere (tests/desktop-words.test.js checks).

import { TODO_A } from './chores-a-words.js';
import { TODO_B } from './chores-b-words.js';

// The tasks, in the order they come round. Each one takes 10 to 20 seconds and never ends for good.
// They undo each other: 'restore' asks for the files that 'files' just archived. Phase 5 adds eight chores
// (chores-a.js, chores-b.js), spread through the round so each office stretch brings new ones.
export const TASKS = ['inbox', 'stamp', 'calendar', 'files', 'restore', 'policy', 'timesheet', 'approve', 'survey', 'compress', 'captcha', 'notifications', 'training'];
// The two tasks an arrival happens in (the spreadsheet paints itself, the Sync bar runs backwards). They are
// never part of the round: the story asks for them by name, and the round carries on where it was.
export const STAGED = ['sheet', 'sync'];
// Errands: work that sends you across the floor. They are never part of the round: 'print' is asked for by
// name (the story does), 'shred' follows it, and neither finishes by itself: the errand is done in the room
// and desktop.finishTask(name) ends it. After 'shred' the round picks up where it stopped.
export const ERRANDS = ['print', 'shred'];
export const isTask = name => TASKS.includes(name) || STAGED.includes(name) || ERRANDS.includes(name);
export const isErrand = name => ERRANDS.includes(name);
// The task that comes after `name`; `inRound` is the last task of the round that was started (an errand
// leaves the round where it was).
export function taskAfter(name, inRound) {
  if (name === 'print') return 'shred';
  const from = TASKS.includes(name) ? name : inRound;
  return TASKS[(TASKS.indexOf(from) + 1) % TASKS.length];
}

// The corner of the menu bar: the clock that never leaves 11:56.
export const MENU = { app: 'Workspace', menus: ['File', 'Edit', 'View', 'Window', 'Help'], next: 'Next: Sync about the sync, 12:00', clock: 'Tue 11:56' };
export const ICONS = [
  { id: 'mail', label: 'Inbox' },
  { id: 'sheet', label: 'Q3_numbers.xlsx' },
  { id: 'drive', label: 'Shared Drive' },
  { id: 'folder', label: 'Archive' },
];
export const BACK_TO_WORK = 'Back to work.';
export const GAME_TITLE = 'Memory Game';
export const PLAY = 'Play';

// The "Today" list: one line per task, and the pile that is always left.
export const TODO_TITLE = 'Today';
export const TODO_MORE_START = 37;
export const TODO_MORE_STEP = 2;          // every task you finish adds two more
export const todoMore = n => '+ ' + n + ' more';
// What finishing anything gets you: one flat line, and a longer list.
export const SAVED = 'Saved.';
export const savedMore = n => n + ' tasks added.';
export function todoLine(name, round = 0) {
  switch (name) {
    case 'inbox': return 'Mark ' + INBOX_COUNT + ' emails as read';
    case 'sheet': return 'Type 0 in column F';
    case 'files': return 'Archive the ' + (round ? 'FINAL_v' + (round + 2) : 'FINAL') + ' files';
    case 'restore': return 'Restore the ' + (round ? 'FINAL_v' + (round + 2) : 'FINAL') + ' files';
    case 'print': return 'Print the report';
    case 'shred': return 'Shred the report';
    case 'approve': return 'Approve a request';
    case 'sync': return 'Wait for Sync';
    case 'captcha': return 'Prove you are not a robot';
    default: return TODO_A[name] || TODO_B[name] || '';
  }
}

// ---------------------------------------------------------------- 1. the inbox
export const INBOX_COUNT = 12;
export const INBOX_TITLE = 'Mail';
export const INBOX_HINT = 'Click each email to mark it as read.';
export const INBOX_ALL = 'Mark all as read';
export const INBOX_ALL_NO = 'Marking all as read needs admin rights.';
export const INBOX_DONE = 'All caught up. More mail is on the way.';
export const inboxHead = unread => 'Inbox' + (unread > 0 ? ' (' + unread + ')' : '');
export const MAIL = [
  ['Dana Whitfield', 'Re: Re: Fwd: quick sync'],
  ['Gary Pell', 'Please ignore previous email'],
  ['Calendar', 'Updated: Updated agenda'],
  ['Priya Nair', 'Quick question (long)'],
  ['IT Helpdesk', 'Your password expires in 0 days'],
  ['Facilities', 'Kitchen fridge: final warning'],
  ['Dana Whitfield', 'Re: per my last email'],
  ['HR', 'Reminder: this is a reminder'],
  ['Gary Pell', 'Out of office: back in office'],
  ['Team', 'Can everyone see my screen?'],
  ['Calendar', 'Meeting moved to the meeting room'],
  ['noreply', 'Survey: how is the survey going'],
  ['Priya Nair', 'Re: Re: Re: circling back'],
  ['Facilities', 'Who took the good stapler'],
  ['Gary Pell', 'Fwd: Fwd: no action needed'],
  ['HR', 'Lunch and learn: learning about lunch'],
  ['Dana Whitfield', 'Thoughts? (see attached thoughts)'],
  ['IT Helpdesk', 'Have you tried turning it off'],
  ['noreply', 'Do not reply to this email'],
  ['Team', 'Updated: deck_FINAL_v2'],
  ['Calendar', 'Declined: Quick sync'],
  ['Priya Nair', 'Following up on my follow-up'],
  ['Gary Pell', 'Re: quick sync (not quick)'],
  ['Dana Whitfield', 'Small thing (not small)'],
];
// The office gets stranger after each time the window came back: one of these arrives with the usual mail.
// Index = the office stage (0 none, 1 after the first colour, 2 the blinds, 3 the sheep, 4 the dark).
export const STRANGE_MAIL = [
  null,
  ['Facilities', 'Did someone leave music on?'],
  ['Facilities', 'Who opened the blinds'],
  ['Facilities', 'There is a sheep in the car park'],
  ['IT Helpdesk', 'Why is it so dark in here'],
  ['Facilities', 'There is a sheep in the car park'],
];
export const NO_SUBJECT = ['', '(no subject)'];
// Times down the inbox, newest first; the clock never gets past 11:56.
export const MAIL_TIMES = ['11:56', '11:54', '11:51', '11:47', '11:40', '11:32', '11:15', '10:58', '10:41', '10:02', '9:30', '9:14', 'Mon', 'Mon'];

// Twelve subjects for round `round` of the inbox, newest first, with the stage's strange one tucked in.
export function inboxRound(round = 0, stage = 0) {
  const out = [];
  for (let i = 0; i < INBOX_COUNT; i++) out.push(MAIL[(round * 7 + i) % MAIL.length]);
  const odd = STRANGE_MAIL[Math.max(0, Math.min(STRANGE_MAIL.length - 1, stage | 0))];
  if (odd) out.splice(2 + (round % 4), 1, odd);
  return out.map(([from, subject], i) => ({ from, subject, time: MAIL_TIMES[i] || 'Mon' }));
}

// ---------------------------------------------------------------- 2. the spreadsheet
export const SHEET_NAME = 'Q3_numbers_FINAL.xlsx';
export const SHEET_HINT = 'Click a cell in column F and type 0.';
export const SHEET_ONLY_ZERO = 'Column F only accepts 0.';
export const SHEET_DONE = 'Saved. Column F is now 0.';
export const SHEET_COLS = 12, SHEET_ROWS = 12, SHEET_F = 5;
export const colName = i => String.fromCharCode(65 + i);
// The numbers in every other column: plausible, pointless, the same every time, never wider than a cell
// (four characters).
export function sheetValue(col, row) {
  if (col === SHEET_F) return '';
  const k = (col * 7919 + row * 104729) % 9973;
  if (col === 0) return ['North', 'South', 'East', 'West'][row % 4];
  if (col === 9 && row === 7) return '#REF!';
  if (col === 11) return (k % 60) + '%';
  if (k % 11 === 0) return '0.00';
  return k % 4 ? String(10 + (k % 990)) : (1 + (k % 9)) + '.' + (k % 10);
}

// ---------------------------------------------------------------- 3. the files
export const FILES_TITLE = 'Shared Drive';
export const FILES_PATH = 'Shared Drive / Q3 / Final';
export const FILES_HINT = 'Drag the three FINAL files into Archive.';
export const FILES_ARCHIVE = 'Archive';
export const FILES_WRONG = 'Only FINAL files go in Archive.';
export const FILES_DONE = '3 items archived.';
export function filesRound(round = 0) {
  const v = round + 2;
  const finals = round === 0
    ? ['FINAL.doc', 'FINAL_v2.doc', 'FINAL_v2_REAL.doc']
    : ['FINAL_v' + v + '.doc', 'FINAL_v' + v + '_REAL.doc', 'FINAL_v' + v + '_REAL_use_this.doc'];
  const others = ['notes.txt', 'budget_Q3.xlsx', 'agenda.pdf', 'minutes (1).doc', 'headshot.jpg'];
  return { finals, others: [others[round % 5], others[(round + 2) % 5]] };
}

// The same window words for both directions: into Archive ('files'), and back out again ('restore').
export const FILES = { path: FILES_PATH, hint: FILES_HINT, target: FILES_ARCHIVE, wrong: FILES_WRONG, done: FILES_DONE };

// ---------------------------------------------------------------- 3b. restore the files you just archived
// An email asks for the FINAL files back. They go from Archive to the folder they came from.
export const RESTORE = {
  path: 'Shared Drive / Archive',
  hint: 'Drag the three FINAL files back into Final.',
  target: 'Final',
  wrong: 'Only the FINAL files were requested.',
  done: '3 items restored.',
  from: 'Dana Whitfield',
  ask: 'Please restore the FINAL files from Archive. They are still in use.',
};
const ARCHIVED = ['Q2_numbers.xlsx', 'agenda_March.pdf', 'offsite_photos.jpg', 'minutes_2019.doc'];
// What is in Archive for round `round`: the FINAL files that round of 'files' put there, and two older things.
export function restoreRound(round = 0) {
  return { finals: filesRound(round).finals, others: [ARCHIVED[round % ARCHIVED.length], ARCHIVED[(round + 1) % ARCHIVED.length]] };
}

// ---------------------------------------------------------------- the errands: print it, then shred it
// Their windows say where to go. Nothing on the screen finishes them.
export const ERRAND_STATUS = 'Status';
export const REPORT = 'Q3_report_FINAL.pdf';
// The print dialog: the document, the printer and the copies, and a Print button. Print sends the job to the
// printer on the back wall, where it waits (a light blinks on it) until you go and collect it.
export const PRINT = {
  title: 'Print',
  head: 'Print the report.',
  file: REPORT + ', 1 page',
  whereLabel: 'Printer',
  where: 'PRN-04-B, back wall',
  copiesLabel: 'Copies',
  copies: '1',
  status: 'Ready.',
  button: 'Print',
  sent: 'Sent to PRN-04-B. Collect it from the printer.',
  foot: 'This job stays open until the printout is collected.',
  done: 'Collected.',
};
// The shred request: nothing to click. The printout in your hand goes into the shredder on the west wall.
export const SHRED = {
  title: 'Records',
  head: 'Shred the report.',
  file: REPORT + ', 1 page, printed today',
  whereLabel: 'Shredder',
  where: 'SHR-04-A, by the filing cabinets',
  status: 'Waiting for the printout.',
  foot: 'Take the printout to the shredder. This request stays open until it is shredded.',
  done: 'Shredded.',
};

// ---------------------------------------------------------------- the mandatory movement break
// A system pop-up nobody can dismiss. It is how the game teaches walking.
export const BREAK = {
  title: 'Wellbeing',
  head: 'Mandatory movement break',
  text: 'You have been seated for 4 hours. Walk to the water cooler and back.',
  keys: ['W', 'A', 'S', 'D'],
  walk: 'to walk',
  mouse: 'Mouse',
  look: 'to look',
  dismiss: 'Dismiss',
  no: 'Movement breaks cannot be dismissed.',
};

// ---------------------------------------------------------------- 4. approve a request to approve a request
export const APPROVE_TITLE = 'Requests';
export const APPROVE_YES = 'Approve', APPROVE_NO = 'Deny';
export const APPROVE_NO_SAYS = 'Denying a request needs approval.';
const ASKERS = [
  ['Dana Whitfield', 'submit a request for approval'],
  ['Gary Pell', 'schedule a meeting about approvals'],
  ['Priya Nair', 'approve her own request'],
  ['Facilities', 'request a second stapler'],
];
// Three dialogs, each one asking to approve the one before it.
export function approveRound(round = 0) {
  const [who, what] = ASKERS[round % ASKERS.length];
  const first = who.split(' ')[0];
  return {
    dialogs: [
      { title: 'Approval needed', text: who + ' would like approval to ' + what + '.' },
      { title: 'Approve approval', text: 'Approving this lets ' + first + ' ask for approval.' },
      { title: 'Confirm approval', text: 'Are you sure you want to approve the approval of this request?' },
    ],
    done: 'Approved. ' + first + ' can now ask for approval.',
  };
}

// ---------------------------------------------------------------- 5. wait for sync
export const SYNC_TITLE = 'Sync';
export const SYNC_HEAD = 'Syncing Shared Drive';
export const SYNC_WAIT = 'Please wait. Do not turn off your computer.';
export const SYNC_CANCEL = 'Cancel', SYNC_CANCELLING = 'Cancelling...';
export const SYNC_NO_CANCEL = 'Cannot cancel while syncing.';
export const SYNC_DONE = 'Up to date. 0 files changed.';
// The bar's script: [seconds, progress at the end of the step, status line]. It fills, goes backwards, fills.
export const SYNC_STEPS = [
  [0.9, 0.02, 'Preparing to sync'],
  [2.6, 0.38, 'Syncing 1,204 files'],
  [2.4, 0.93, 'Almost done'],
  [1.4, 0.93, 'Almost done'],
  [2.0, 0.41, 'Checking the files it just checked'],
  [3.2, 1, 'Syncing 1,204 files again'],
];
// The bar can be made to run below zero (the fourth arrival), so the percentage has no floor.
export const syncPercent = p => (Math.round(Math.min(1, p) * 100) || 0) + '%';
export const SYNC_BELOW_RATE = 0.07;      // progress lost per second once the bar is past zero
// Progress and status at t seconds into the script (eased within each step).
export function syncAt(t, steps = SYNC_STEPS) {
  let p0 = 0, at = 0;
  for (const [dur, p1, text] of steps) {
    if (t < at + dur) {
      const k = (t - at) / dur, e = k * k * (3 - 2 * k);
      return { p: p0 + (p1 - p0) * e, text, done: false };
    }
    at += dur; p0 = p1;
  }
  return { p: 1, text: SYNC_DONE, done: true };
}
export const syncLength = (steps = SYNC_STEPS) => steps.reduce((s, x) => s + x[0], 0);

// ---------------------------------------------------------------- 6. select every square that contains a spreadsheet
export const CAPTCHA_TITLE = 'Verify';
export const CAPTCHA_ASK = 'Select every square that contains a spreadsheet.';
export const CAPTCHA_SUB = 'Click Verify when there are none left.';
export const CAPTCHA_GO = 'Verify';
export const CAPTCHA_AGAIN = 'Please try again.';
export const CAPTCHA_DONE = 'Verified. You are probably not a robot.';
// Tile kinds: the ones marked true contain a spreadsheet.
export const TILES = {
  sheet: true, laptop: true, printout: true, monitor: true,
  pie: false, bars: false, mug: false, stapler: false, envelope: false, chair: false, sheep: false,
};
// Nine tiles for round `round`: three or four with a spreadsheet, the rest without, shuffled the same way
// each time for the same round. From stage 3 one of the mugs is a sheep.
export function captchaRound(round = 0, stage = 0) {
  const yes = ['sheet', 'laptop', 'printout', 'monitor'];
  const no = ['pie', 'bars', 'mug', 'stapler', 'envelope', 'chair'];
  if (stage >= 3) no[2] = 'sheep';
  const r = rng(1009 + round * 31);
  const nYes = 3 + (round % 2);
  const picks = shuffle(yes, r).slice(0, nYes).concat(shuffle(no, r).slice(0, 9 - nYes));
  return shuffle(picks, r);
}

// ---------------------------------------------------------------- the free desktop after the ending
export const FREE_CLOSE = 'Close';
export const freeCount = n => n.toLocaleString('en-US');

// ---------------------------------------------------------------- helpers
export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
function shuffle(list, r) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
