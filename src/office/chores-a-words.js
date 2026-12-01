// Every word of the new chores, set A (phase 5, lane chores-a). Pure (no DOM), so node can test it.
// Same voice as desktop-words.js: dry, specific, slightly too real, very sure it matters, no punchlines,
// no em dashes (tests/chores-a-words.test.js checks).
//
// Each chore has a ...Round(round) that changes the details the next time it comes round (other invoices,
// other days and organisers, another policy, another week), never the length.

// The "Today" list's line for each chore (desktop-words.js todoLine falls back to this table).
export const TODO_A = {
  stamp: 'Stamp 8 invoices APPROVED',
  calendar: 'Accept 6 meeting invites',
  policy: 'Read and accept the updated policy',
  timesheet: 'Fill in your timesheet',
};
export const CHORES_A_NAMES = Object.keys(TODO_A);

const r0 = round => Math.abs(round | 0);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map(m => m.slice(0, 3));
// A day `days` after Monday 3 March (a fixed, timeless year: only the day and the month are ever shown).
function dayFrom(days) {
  const d = new Date(Date.UTC(2025, 2, 3 + days));
  return { d: d.getUTCDate(), m: d.getUTCMonth() };
}

// ---------------------------------------------------------------- stamp: 8 invoices, APPROVED
export const STAMP_COUNT = 8;
export const STAMP_TITLE = 'Accounts Payable';
export const STAMP_HINT = 'Click the invoice on top to approve it.';
export const STAMP_WORD = 'APPROVED';
export const STAMP_PILE = 'Approved';
export const STAMP_INVOICE = 'INVOICE';
export const STAMP_DUE = 'Due';
export const STAMP_DONE = '8 invoices approved. Sent to Finance for processing.';
export const stampCount = n => n + ' of ' + STAMP_COUNT;
export const stampSaid = number => number + ' approved.';
export const stampPile = n => (n ? n + (n === 1 ? ' invoice' : ' invoices') : 'Empty');
// [supplier, what it was for, amount in pence]
export const SUPPLIERS = [
  ['Meridian Toner Supply', 'Toner, black (x4)', 31896],
  ['Northgate Facilities', 'Light tube replacement, floor 4', 18400],
  ['Westbrook Water Coolers', 'Bottles, 19 litre (x12)', 9540],
  ['Allied Lanyards Ltd', 'Lanyards, blank (x200)', 22000],
  ['Hartwell Catering', 'Sandwich platters, all-hands', 46350],
  ['Brightline Cleaning', 'Office cleaning, March', 214000],
  ['Stapleford Office Direct', 'Staples, 26/6 (x40 boxes)', 5160],
  ['Corner Desk Furniture', 'Chair, task, grey (x1)', 17999],
  ['Clearview Window Services', 'Window cleaning, external', 39000],
  ['Paperline UK', 'Paper, A4, 80 gsm (x30 reams)', 10950],
  ['Keystone Consulting', 'Alignment workshop (half day)', 375000],
  ['Orbit Print Services', 'Business cards (x500)', 6480],
  ['Fernhill Plants', 'Plant care, monthly', 12500],
  ['Lockwell Security', 'Access cards, replacement (x6)', 4200],
  ['Summit Shredding', 'Confidential waste collection', 8875],
  ['Brightline Cleaning', 'Office cleaning, April', 214000],
];
export const money = pence => '£' + Math.floor(pence / 100).toLocaleString('en-GB') + '.' + String(pence % 100).padStart(2, '0');
// The eight invoices of round `round`, top of the stack first.
export function stampRound(round = 0) {
  const r = r0(round), out = [];
  for (let i = 0; i < STAMP_COUNT; i++) {
    const [supplier, item, pence] = SUPPLIERS[(r * 5 + i * 3) % SUPPLIERS.length];
    const due = dayFrom(7 * r + 10 + ((i * 5) % 9));
    out.push({ number: 'INV-' + (20417 + r * 61 + i * 7), supplier, item, amount: money(pence), due: due.d + ' ' + MON[due.m] });
  }
  return out;
}

// ---------------------------------------------------------------- calendar: accept 6 invitations
export const CAL_TITLE = 'Calendar';
export const CAL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
export const CAL_FROM = 9, CAL_TO = 17;          // the hours the week shows
export const CAL_ACCEPT = 'Accept';
export const CAL_DECLINE = 'Decline';
export const CAL_DECLINE_NO = 'Declining is not available for required attendees.';
export const CAL_ACCEPTED = 'Accepted';
export const CAL_DONE = 'All invitations accepted. Your week has been updated.';
export const calHead = n => 'Invitations (' + n + ')';
export const calWeek = round => { const a = dayFrom(7 * r0(round)); return 'Week of ' + a.d + ' ' + MONTHS[a.m]; };
export const calAccepted = (title, when) => 'Accepted: ' + title + ', ' + when + '.';
export const calConflict = other => 'Conflicts with: ' + other + '. Accepted.';
const hhmm = h => Math.floor(h) + ':' + (h % 1 ? '30' : '00');
export const calWhen = (day, from, to) => CAL_DAYS[day] + ' ' + hhmm(from) + ' to ' + hhmm(to);
// The six invitations, in the order they are listed. Weekly weekly overlaps Sync, so whichever of the two is
// accepted second says it conflicts (the last one, for anyone who works down the list).
export const INVITES = [
  { title: 'Sync', day: 1, from: 10, to: 12 },
  { title: 'Pre-sync', day: 0, from: 9.5, to: 10.5 },
  { title: 'Sync about the sync', day: 3, from: 9.5, to: 11 },
  { title: 'Quick catch-up', day: 3, from: 14, to: 15.5 },
  { title: 'Alignment', day: 2, from: 12, to: 15 },
  { title: 'Weekly weekly', day: 1, from: 11, to: 12 },
];
// What is already in the week, accepted long ago. With the six invitations it is mostly grey.
export const BOOKED = [
  ...[0, 1, 2, 3, 4].map(day => ({ title: 'Standup', day, from: 9, to: 9.5 })),
  { title: 'Lunch and learn', day: 0, from: 13, to: 14 },
  { title: 'Planning', day: 0, from: 14.5, to: 16 },
  { title: 'Budget review', day: 0, from: 16.5, to: 17 },
  { title: 'Quarterly review prep', day: 1, from: 13, to: 15 },
  { title: '1:1', day: 1, from: 16, to: 16.5 },
  { title: 'Town hall', day: 2, from: 10, to: 11 },
  { title: 'Retro', day: 2, from: 15.5, to: 16.5 },
  { title: 'Steering group', day: 3, from: 12, to: 13 },
  { title: 'Vendor call', day: 3, from: 13, to: 14 },
  { title: 'Team update', day: 3, from: 16, to: 16.5 },
  { title: 'Weekly wrap-up', day: 4, from: 10, to: 11 },
  { title: 'All hands', day: 4, from: 13, to: 14.5 },
  { title: 'Week ahead planning', day: 4, from: 15, to: 16 },
];
export const ORGANISERS = ['Dana Whitfield', 'Gary Pell', 'Priya Nair', 'Tom Okafor', 'Helen Marsh', 'Raj Patel', 'Sue Brennan', 'Mark Lowe'];
// Round `round`: the same week turned round by a day per round, other organisers, the days' dates. Never any
// other overlap.
export function calendarRound(round = 0) {
  const r = r0(round), shift = d => (d + r) % 5;
  const invites = INVITES.map((m, i) => ({ ...m, day: shift(m.day), organiser: ORGANISERS[(i + r * 3) % ORGANISERS.length] }));
  for (const m of invites) m.when = calWhen(m.day, m.from, m.to);
  const days = CAL_DAYS.map((d, i) => d + ' ' + dayFrom(7 * r + i).d);
  return { week: calWeek(r), days, invites, booked: BOOKED.map(m => ({ ...m, day: shift(m.day) })) };
}
// Do two meetings overlap in time on the same day?
export const overlaps = (a, b) => a.day === b.day && a.from < b.to && b.from < a.to;

// ---------------------------------------------------------------- policy: scroll to the end, tick, accept
export const POLICY_TITLE = 'Policy Portal';
export const POLICY_HINT = 'Scroll to the end of the policy to continue.';
export const POLICY_END = 'You have reached the end of the policy.';
export const POLICY_TICK = 'I have read and understood this policy';
export const POLICY_TICK_NO = 'Scroll to the end of the policy first.';
export const POLICY_ACCEPT = 'Accept';
export const POLICY_ACCEPT_NO = 'Tick the box to confirm you have read the policy.';
export const POLICY_DONE = 'Policy accepted. Your acceptance has been recorded.';
export const POLICY_CLAUSES = 25;
export const policyRead = pct => 'Read ' + pct + '%';
// Every policy says this, in this order; each round's own six clauses go in after the first two.
const GENERAL = [
  'This policy applies to all employees, contractors, temporary staff and visitors.',
  'This version replaces all earlier versions of this policy.',
  'Exceptions to this policy must be requested in writing at least ten working days in advance.',
  'Requests for exceptions are reviewed at the next scheduled review meeting.',
  'Review meetings are scheduled as required.',
  'Where this policy conflicts with another policy, the Policy on Policies (POL-001) applies.',
  'Managers are responsible for making sure their teams have read this policy.',
  'Employees are responsible for making sure their managers know they have read this policy.',
  'Breaches of this policy should be reported to your line manager, or to their line manager.',
  'Reports are acknowledged within five working days.',
  'This policy does not form part of any contract of employment.',
  'This policy may be changed at any time. Changes are published on the Policy Portal.',
  'Employees should check the Policy Portal regularly for changes.',
  'Printed copies of this policy are uncontrolled.',
  'The current version is the version on the Policy Portal.',
  'Training on this policy is available on request, and is mandatory.',
  'Questions about this policy should be sent to the policy owner.',
  'The policy owner is listed on the Policy Portal.',
  'By accepting this policy you confirm that you have read and understood all 25 clauses.',
];
export const POLICIES = [
  { code: 'HR-214', name: 'Use of shared spaces', clauses: [
    'Desks are allocated on a first come, first served basis.',
    'Personal items must be removed from desks at the end of each day.',
    'Meeting rooms must be booked in advance, including for meetings of one person.',
    'Rooms must be left as they were found, with chairs returned to the table.',
    'Whiteboards must be wiped after use. Pens that do not work must be put in the bin, not back in the tray.',
    'Noise should be kept to a level appropriate to an open-plan environment.',
  ] },
  { code: 'IS-031', name: 'Clean desk', clauses: [
    'At the end of each day desks must be left clear of papers, notes and personal items.',
    'Confidential papers must be locked away or placed in the confidential waste.',
    'Screens must be locked when unattended, including for short periods.',
    'Sticky notes must not be attached to monitors.',
    'Plants are permitted on desks if they are kept within the desk area.',
    'Facilities may remove items left on desks after 18:00.',
  ] },
  { code: 'CO-108', name: 'Email and calendar', clauses: [
    'Emails should have a subject line that describes their content.',
    'Reply all should be used only where all recipients need the reply.',
    'Emails marked urgent should be urgent.',
    'Out of office replies must include a date of return and an alternative contact.',
    'Meeting invitations should include an agenda and an expected outcome.',
    'Attachments over 2 MB should be shared as a link instead.',
  ] },
  { code: 'FM-052', name: 'Kitchen and breakout areas', clauses: [
    'The kitchen is a shared space and the Use of shared spaces policy (HR-214) applies.',
    'Food in the fridge must be labelled with a name and a date.',
    'Unlabelled food is removed from the fridge on Fridays at 16:00.',
    'Mugs must be washed and returned to the cupboard after use.',
    'The dishwasher should be emptied by whoever finds it clean.',
    'The kettle must not be refilled while it is switched on.',
  ] },
];
// Round `round`'s policy: its code and name, a version and the date it came in, and its 25 clauses.
export function policyRound(round = 0) {
  const r = r0(round), p = POLICIES[r % POLICIES.length], from = dayFrom(7 * r - 3);
  return {
    code: p.code, name: p.name,
    title: p.code + ' ' + p.name,
    version: 'Version ' + (14 + r) + '. Effective ' + from.d + ' ' + MONTHS[from.m] + '.',
    clauses: [GENERAL[0], GENERAL[1], ...p.clauses, ...GENERAL.slice(2)],
  };
}

// ---------------------------------------------------------------- timesheet: ten cells of 4.0
export const TS_TITLE = 'Timesheet';
export const TS_HINT = 'Click a cell to enter 4.0 hours.';
export const TS_HOURS = 4;
export const TS_NEED = 40;
export const TS_CODE = 'Code';
export const TS_TOTAL = 'Total';
export const TS_SUBMIT = 'Submit';
export const TS_SUBMIT_NO = 'Your timesheet must total 40.0 hours.';
export const TS_DONE = 'Submitted for approval.';
export const TS_ROWS = [['ADMIN-000', 'General admin'], ['MEET-000', 'Meetings']];
export const hours = n => (Math.round(n * 10) / 10).toFixed(1);
export const tsRequired = () => 'Required: ' + hours(TS_NEED);
// Round `round`: the week it is for, and the five days (Monday to Friday) with their dates.
export function timesheetRound(round = 0) {
  const r = r0(round), a = dayFrom(7 * r);
  return {
    week: 'Week commencing ' + a.d + ' ' + MONTHS[a.m] + '. Period ' + (9 + r) + '.',
    days: CAL_DAYS.map((d, i) => d + ' ' + dayFrom(7 * r + i).d),
  };
}
