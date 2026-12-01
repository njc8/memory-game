// Lane chores-a: the words of set A (src/office/chores-a-words.js): stamp, calendar, policy, timesheet.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../src/office/chores-a-words.js';
import { todoLine, TASKS } from '../src/office/desktop-words.js';

const ROUNDS = [0, 1, 2, 3];
const allStrings = () => {
  const out = [];
  const walk = v => {
    if (typeof v === 'string') out.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(Object.values(A).filter(v => typeof v !== 'function'));
  for (let r = 0; r < 6; r++) {
    walk(A.stampRound(r)); walk(A.calendarRound(r)); walk(A.policyRound(r)); walk(A.timesheetRound(r));
    out.push(A.stampCount(r), A.stampSaid('INV-1'), A.stampPile(r), A.calHead(r), A.calWeek(r), A.policyRead(r * 20),
      A.calAccepted('Sync', 'Mon 9:00 to 10:00'), A.calConflict('Sync'), A.hours(r * 4), A.tsRequired(), A.money(r * 12345));
  }
  return out;
};

test('no em dash anywhere in set A', () => {
  for (const s of allStrings()) assert.ok(!s.includes('\u2014'), s);
});

test('every chore of set A has its Today line, and it ends sensibly', () => {
  assert.deepEqual(A.CHORES_A_NAMES, ['stamp', 'calendar', 'policy', 'timesheet']);
  assert.equal(A.TODO_A.stamp, 'Stamp 8 invoices APPROVED');
  assert.equal(A.TODO_A.calendar, 'Accept 6 meeting invites');
  assert.equal(A.TODO_A.policy, 'Read and accept the updated policy');
  assert.equal(A.TODO_A.timesheet, 'Fill in your timesheet');
  for (const n of A.CHORES_A_NAMES) {
    assert.ok(TASKS.includes(n), n + ' is in the round');
    for (const r of ROUNDS) {
      const line = todoLine(n, r);
      assert.equal(line, A.TODO_A[n], 'the desktop reads ' + n + ' from set A');
      // the work line adds the full stop ("Work: Stamp 8 invoices APPROVED."), so the line has none
      assert.match(line, /^[A-Z][^.!?:;,\s]*( [^\s]+)*[A-Za-z0-9]$/, n);
      assert.ok(line.length <= 40, n + ' fits the Today list');
    }
  }
});

test('each chore ends with a flat, finished line', () => {
  for (const s of [A.STAMP_DONE, A.CAL_DONE, A.POLICY_DONE, A.TS_DONE]) assert.match(s, /^[A-Z0-9].*\.$/, s);
  assert.equal(A.TS_DONE, 'Submitted for approval.');
  assert.equal(A.calConflict('Sync'), 'Conflicts with: Sync. Accepted.');
});

test('stamp: eight invoices a round, never the same eight twice running', () => {
  const seen = ROUNDS.map(r => A.stampRound(r));
  for (const inv of seen) {
    assert.equal(inv.length, A.STAMP_COUNT);
    assert.equal(new Set(inv.map(i => i.number)).size, 8, 'numbers are unique');
    for (const i of inv) {
      assert.match(i.number, /^INV-\d{5}$/);
      assert.match(i.amount, /^£[\d,]+\.\d\d$/);
      assert.match(i.due, /^\d{1,2} [A-Z][a-z]{2}$/);
      assert.ok(i.supplier && i.item);
    }
  }
  for (let r = 1; r < seen.length; r++) {
    assert.notDeepEqual(seen[r].map(i => i.number), seen[r - 1].map(i => i.number));
    assert.notDeepEqual(seen[r].map(i => i.supplier), seen[r - 1].map(i => i.supplier));
  }
  assert.equal(A.money(214000), '£2,140.00');
  assert.equal(A.money(5160), '£51.60');
});

test('calendar: six invitations, only Weekly weekly and Sync overlap, and the week ends mostly grey', () => {
  const names = ['Sync', 'Pre-sync', 'Sync about the sync', 'Quick catch-up', 'Alignment', 'Weekly weekly'];
  let last = null;
  for (const r of ROUNDS) {
    const c = A.calendarRound(r);
    assert.deepEqual(c.invites.map(m => m.title), names);
    const all = [...c.invites, ...c.booked];
    for (const m of all) {
      assert.ok(m.day >= 0 && m.day < 5 && m.from >= A.CAL_FROM && m.to <= A.CAL_TO && m.from < m.to, JSON.stringify(m));
      assert.ok(Number.isInteger(m.from * 2) && Number.isInteger(m.to * 2), 'on the half hour');
    }
    const pairs = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (A.overlaps(all[i], all[j])) pairs.push([all[i].title, all[j].title].sort().join(' / '));
    assert.deepEqual(pairs, ['Sync / Weekly weekly'], 'round ' + r);
    // grey half hours before and after
    const cells = list => { const s = new Set(); for (const m of list) for (let t = m.from; t < m.to; t += 0.5) s.add(m.day + ':' + t); return s.size; };
    const total = 5 * (A.CAL_TO - A.CAL_FROM) * 2;
    assert.ok(cells(c.booked) / total < 0.45, 'there is room before');
    assert.ok(cells(all) / total > 0.55, 'mostly grey after: ' + cells(all) / total);
    assert.equal(c.days.length, 5);
    c.days.forEach((d, i) => assert.match(d, new RegExp('^' + A.CAL_DAYS[i] + ' \\d{1,2}$')));
    for (const m of c.invites) assert.match(m.when, /^(Mon|Tue|Wed|Thu|Fri) \d{1,2}:(00|30) to \d{1,2}:(00|30)$/);
    if (last) {
      assert.notDeepEqual(c.invites.map(m => m.when), last.invites.map(m => m.when), 'other days');
      assert.notDeepEqual(c.invites.map(m => m.organiser), last.invites.map(m => m.organiser), 'other organisers');
      assert.notEqual(c.week, last.week);
    }
    last = c;
  }
});

test('policy: 25 short numbered clauses a round, another policy each time', () => {
  let last = null;
  for (const r of ROUNDS) {
    const p = A.policyRound(r);
    assert.equal(p.clauses.length, A.POLICY_CLAUSES);
    assert.equal(new Set(p.clauses).size, 25);
    for (const c of p.clauses) { assert.ok(c.length <= 110, c); assert.match(c, /^[A-Z].*\.$/, c); }
    assert.match(p.version, /^Version \d+\. Effective \d{1,2} [A-Z][a-z]+\.$/);
    if (last) { assert.notEqual(p.title, last.title); assert.notEqual(p.version, last.version); assert.notDeepEqual(p.clauses, last.clauses); }
    last = p;
  }
  assert.equal(A.policyRead(37), 'Read 37%');
});

test('timesheet: Monday to Friday, two rows, 4.0 a cell makes 40.0, another week each round', () => {
  assert.equal(A.TS_ROWS.length * 5 * A.TS_HOURS, A.TS_NEED);
  assert.deepEqual(A.TS_ROWS.map(r => r[0]), ['ADMIN-000', 'MEET-000']);
  assert.equal(A.hours(40), '40.0');
  assert.equal(A.hours(4), '4.0');
  let last = null;
  for (const r of ROUNDS) {
    const t = A.timesheetRound(r);
    assert.equal(t.days.length, 5);
    t.days.forEach((d, i) => assert.ok(d.startsWith(A.CAL_DAYS[i] + ' '), d));
    if (last) { assert.notEqual(t.week, last.week); assert.notDeepEqual(t.days, last.days); }
    last = t;
  }
});
