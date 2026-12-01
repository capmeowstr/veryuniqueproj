import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPlan, eligible, exportQueue, parseCSV, summarize, withReminder } from '../demo/planner.mjs';
import { predictPickup } from '../demo/forecast.mjs';

const header = 'ticket,bike,ready_days,days_since_contact,promised,contact_ok,slots';
const sample = [
  header,
  'T-240,"Cargo, blue",4,,no,yes,2',
  'T-241,Red hybrid,2,,no,yes,1',
  'T-242,Charcoal commuter,3,2,no,yes,1',
  'T-243,Teal city bike,1,,no,yes,1',
  'T-244,Gray gravel bike,2,,yes,yes,1',
  'T-245,Orange tandem,12,8,no,yes,2',
  'T-246,Yellow road bike,8,4,no,no,1',
  'T-247,Black e-bike,3,1,no,yes,2',
  'T-248,Cream folding bike,0,,no,yes,1',
].join('\r\n');

const config = {
  capacity: 16, occupied: 4, incoming: 7, budget: 3, weekend: false,
  oddsMultiplier: 1.9, margin: 48, contactCost: 1.5,
};

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-10, 'Expected ' + actual + ' to equal ' + expected);
}

function enumerate(rows, scenario, contacted) {
  const probabilities = rows.map(row => {
    const p = predictPickup(row, scenario.weekend);
    if (!contacted.includes(row.ticket)) return p;
    const odds = p / (1 - p);
    return (odds * scenario.oddsMultiplier) / (1 + odds * scenario.oddsMultiplier);
  });
  const occupied = scenario.occupied + rows.reduce((sum, row) => sum + row.slots, 0);
  let risk = 0;
  let expectedBlocked = 0;
  let expectedPickups = 0;
  let expectedFreedSlots = 0;
  for (let state = 0; state < 2 ** rows.length; state++) {
    let chance = 1;
    let freed = 0;
    let pickups = 0;
    for (let index = 0; index < rows.length; index++) {
      if (state & (1 << index)) {
        chance *= probabilities[index];
        freed += rows[index].slots;
        pickups++;
      } else {
        chance *= 1 - probabilities[index];
      }
    }
    const blocked = Math.max(0, occupied - freed + scenario.incoming - scenario.capacity);
    if (blocked) risk += chance;
    expectedBlocked += blocked * chance;
    expectedPickups += pickups * chance;
    expectedFreedSlots += freed * chance;
  }
  return { risk, expectedBlocked, expectedPickups, expectedFreedSlots };
}

test('rack distribution agrees with exhaustive pickup enumeration', () => {
  const rows = parseCSV(sample).slice(0, 5);
  const scenario = { ...config, capacity: 12, occupied: 4, weekend: true };
  for (const ids of [[], ['T-240'], ['T-240', 'T-241', 'T-243']]) {
    const actual = summarize(rows, scenario, ids);
    for (const [metric, expected] of Object.entries(enumerate(rows, scenario, ids))) {
      near(actual[metric], expected);
    }
  }
});

test('zero uplift preserves expected blocked bookings and generates no queue', () => {
  const rows = parseCSV(sample);
  const baseline = summarize(rows, config, []);
  const nullEffect = summarize(rows, config, ['T-240', 'T-241'], 1);
  near(nullEffect.expectedBlocked, baseline.expectedBlocked);
  near(nullEffect.risk, baseline.risk);
  assert.deepEqual(buildPlan(rows, { ...config, oddsMultiplier: 1 }).selected, []);
});

test('zero outreach budget and excess contact cost stop recommendations', () => {
  const rows = parseCSV(sample);
  assert.deepEqual(buildPlan(rows, { ...config, budget: 0 }).selected, []);
  assert.deepEqual(buildPlan(rows, { ...config, contactCost: 1000 }).selected, []);
});

test('planned jobs satisfy consent, promise, age, and contact-cooldown rules', () => {
  const rows = parseCSV(sample);
  assert.deepEqual(rows.filter(row => !eligible(row)).map(row => row.ticket), ['T-244', 'T-246', 'T-247', 'T-248']);
  const plan = buildPlan(rows, { ...config, budget: 12, contactCost: 0 });
  assert.ok(plan.selected.length > 0);
  assert.ok(plan.selected.every(eligible));
  assert.equal(new Set(plan.selected.map(row => row.ticket)).size, plan.selected.length);
});

test('ample spare rack space and an empty rack need no follow-ups', () => {
  assert.deepEqual(buildPlan(parseCSV(sample), { ...config, capacity: 30 }).selected, []);
  const empty = buildPlan(parseCSV(header), { ...config, capacity: 6, incoming: 4 });
  near(empty.planned.expectedBlocked, 2);
  near(empty.planned.risk, 1);
  assert.deepEqual(empty.selected, []);
});

test('extreme booked intake keeps blocked counts bounded and unavoidable overflow visible', () => {
  const rows = parseCSV(sample);
  const stress = buildPlan(rows, { ...config, incoming: 200, budget: 1, contactCost: 0 });
  near(stress.planned.risk, 1);
  assert.ok(stress.planned.expectedBlocked > 180 && stress.planned.expectedBlocked <= 200);
  assert.equal(stress.selected.length, 1);
});

test('rejects impossible occupancy and invalid configuration numbers', () => {
  const rows = parseCSV(sample);
  assert.throws(() => buildPlan(rows, { ...config, occupied: 5 }), /jobs use 17 rack slots/);
  assert.throws(() => buildPlan(rows, { ...config, budget: 13 }), /Contact budget/);
  assert.throws(() => buildPlan(rows, { ...config, margin: Infinity }), /Contribution/);
  assert.throws(() => buildPlan(rows, { ...config, oddsMultiplier: 0.9 }), /Reminder odds/);
  assert.throws(() => buildPlan(rows, { ...config, weekend: 'false' }), /weekend/);
});

test('CSV handles BOM, CRLF, commas, escaped quotes and blank contact days', () => {
  const [row] = parseCSV('\uFEFF' + header + '\r\nT-1,"Red, 26""",2,,no,yes,1\r\n');
  assert.deepEqual(row, { ticket: 'T-1', bike: 'Red, 26"', ready_days: 2, days_since_contact: null,
    promised: false, contact_ok: true, slots: 1 });
});

test('CSV rejects duplicate tickets, invalid fields, malformed quotes and unknown headers', () => {
  assert.throws(() => parseCSV(sample + '\r\nT-240,Other,2,,no,yes,1'), /Duplicate ticket/);
  assert.throws(() => parseCSV(header + '\nT-1,Bike,2,3,no,yes,1'), /Days since contact/);
  assert.throws(() => parseCSV(header + '\nT-1,Bike,2,,maybe,yes,1'), /Promised/);
  assert.throws(() => parseCSV(header + '\nT-1,Bike,2,,no,yes,3'), /Slots/);
  assert.throws(() => parseCSV(header + '\nT-1,"Bike,2,,no,yes,1'), /Unclosed/);
  assert.throws(() => parseCSV(header + '\nT-1,"Bike"x,2,,no,yes,1'), /Expected a separator/);
  assert.throws(() => parseCSV(header.replace('ticket,bike', '"ticket,bike"')), /CSV header/);
});

test('CSV caps input at 80 ready jobs', () => {
  const csv = [header, ...Array.from({ length: 81 }, (_, id) => 'T-' + id + ',Bike,2,,no,yes,1')].join('\n');
  assert.throws(() => parseCSV(csv), /at most 80/);
});

test('realistic staff review exports only the retained tickets and degrades the projection', () => {
  const rows = parseCSV(sample);
  const plan = buildPlan(rows, config);
  assert.equal(plan.selected.length, 3);
  assert.ok(plan.baseline.expectedBlocked > plan.planned.expectedBlocked);
  const reviewed = plan.selected.filter(row => row.ticket !== plan.selected[0].ticket);
  const reviewedMetrics = summarize(rows, config, reviewed.map(row => row.ticket));
  assert.ok(reviewedMetrics.expectedBlocked > plan.planned.expectedBlocked);
  assert.ok(reviewedMetrics.expectedBlocked < plan.baseline.expectedBlocked);
  const csv = exportQueue(reviewed);
  assert.equal(csv.trimEnd().split('\r\n').length, 3);
  assert.ok(csv.includes('"action"') && csv.includes('Confirm collection before intake cutoff'));
  assert.ok(!csv.includes('"' + plan.selected[0].ticket + '"'));
  for (const row of reviewed) assert.ok(csv.includes('"' + row.ticket + '"'));
});

test('export escapes spreadsheet-leading formula characters in bike labels', () => {
  const rows = parseCSV(header + '\nT-1,"=formula, tag",3,,no,yes,1\nT-2,＝formula,3,,no,yes,1');
  const csv = exportQueue(rows);
  assert.ok(csv.includes('"\'=formula, tag"'));
  assert.ok(csv.includes('"\'＝formula"'));
});

test('forecast differentiates promised pickups, weekend cutoff and two-slot load', () => {
  const [row] = parseCSV(sample).slice(1, 2);
  const p = predictPickup(row, false);
  assert.ok(p > 0 && p < 1);
  assert.ok(predictPickup({ ...row, promised: true }, false) > p);
  assert.ok(predictPickup(row, true) > p);
  assert.ok(predictPickup({ ...row, slots: 2 }, false) < p);
  near(withReminder(p, 1), p);
  assert.ok(withReminder(p, 1.9) > p);
});
