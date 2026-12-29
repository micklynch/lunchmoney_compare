/** Unit tests for the analytics behind the charts:  npm test */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyze, buildBridge, buildCalendar, buildPastMonths, buildRecurring, buildSavings, monthMeta, typicalFinish, ymd,
} from '../src/lib/compute.js';
import { ribbon, spread, ticks } from '../src/lib/charts.js';

const tx = (date, amount, category = 'Food', extra = {}) =>
  ({ date, amount: String(amount), to_base: amount, category_name: category, is_income: false, exclude_from_totals: false, ...extra });
const pay = (date, amount) => tx(date, -amount, 'Pay', { is_income: true });

test('calendar spreads spending days across all four shades', () => {
  const txns = Array.from({ length: 20 }, (_, i) => tx(`2026-03-${String(i + 1).padStart(2, '0')}`, (i + 1) * 10));
  const cal = buildCalendar(txns, new Date(2026, 2, 25));
  const count = n => cal.days.filter(d => d && d.level === n).length;
  assert.deepEqual([1, 2, 3, 4].map(count), [6, 5, 5, 4]);
});

test('days before the first transaction are unknown, not no-spend', () => {
  const cal = buildCalendar([tx('2026-03-20', 5)], new Date(2026, 2, 25));
  assert.equal(cal.knownDays, 6);
  assert.equal(cal.quietDays, 5);
});

test('bridge steps connect and always land on this month', () => {
  const cats = Array.from({ length: 14 }, (_, i) => {
    const now = i % 2 ? 100 + i * 7 : 20, same = i % 2 ? 40 : 90 + i * 3;
    return { name: `c${i}`, now, same, full: same * 2, delta: now - same, fullDelta: now - same * 2 };
  });
  for (const basis of ['same', 'full']) {
    const b = buildBridge(cats, basis);
    let at = b.start;
    for (const s of b.steps) { assert.equal(s.from, at); at = s.to; }
    assert.equal(at, b.end);
    assert.equal(b.steps.length, 8);
    assert.ok(b.steps.at(-1).isRest);
  }
});

test('earlier months are read at the equivalent day', () => {
  const [feb] = buildPastMonths([tx('2026-02-14', 100), tx('2026-02-20', 50)], monthMeta(new Date(2026, 2, 1)), 16);
  assert.equal(feb.atPoint, 100); // Mar 16 of 31 lines up with Feb 14 of 28
  assert.equal(feb.total, 150);
  assert.equal(feb.points.length, 31);
  assert.equal(feb.points.at(-1).y, 150);
});

test('typical finish survives a mortgage on either end of the month', () => {
  const months = (atPoint, total) => Array.from({ length: 6 }, () => ({ atPoint, total }));
  assert.equal(typicalFinish(2500, months(2450, 5000)), 5050);  // paid on the 1st
  assert.equal(typicalFinish(1500, months(1600, 5000)), 4900);  // due on the 29th
  assert.equal(typicalFinish(1500, months(1, 2).slice(0, 2)), null);
});

test('savings projection waits for income that usually arrives later', () => {
  const pastTrend = [8000, 8000, 8000].map(income => ({ income, spending: 6000 }));
  const s = buildSavings({ income: 4000, total: 4500, finish: 6000, projection: 4800, remainingDays: 10, pastTrend, prevIncome: 8000 });
  assert.ok(s.rate < 0);
  assert.equal(s.projectedRate, 25);
  assert.equal(s.vsAvg, 0);
  assert.equal(s.perDayToMatchAvg, 120); // (6000 - 4800 already spent or due) / 10
});

test('a finished month reports what happened, not a projection', () => {
  const s = buildSavings({ income: 4000, total: 3000, finish: 9999, projection: 9999, remainingDays: 0, pastTrend: [], prevIncome: 8000 });
  assert.equal(s.projectedRate, s.rate);
  assert.equal(s.stillToSpend, 0);
});

test('analyze copes with no data, one day and month ends', () => {
  const base = { budgets: null, assets: null, plaid: null };
  for (const date of [new Date(2026, 0, 1), new Date(2024, 1, 29), new Date(2026, 2, 31)]) {
    const empty = analyze({ ...base, date, currentTxns: [], previousTxns: [], fullTxns: [], historyTxns: [] });
    assert.equal(empty.savings.projectedRate, null);
    const own = [tx(ymd(new Date(date.getFullYear(), date.getMonth(), 1)), 50), pay(ymd(date), 100)];
    const m = analyze({ ...base, date, currentTxns: own, previousTxns: [], fullTxns: own, historyTxns: own });
    assert.equal(m.total, 50);
    assert.equal(m.savings.rate, 50);
    assert.equal(m.bridge.same.end, m.total);
  }
});

const bill = (payee, amount, occurrences, extra = {}) =>
  ({ payee, amount: String(amount), to_base: amount, category_id: 1, is_income: false, exclude_from_totals: false, occurrences, ...extra });

test('only recurring bills without a payment are still due', () => {
  const raw = [
    bill('Rent', 2000, { '2026-03-01': [{ date: '2026-03-01' }] }),
    bill('Gym', 40, { '2026-02-25': [], '2026-03-04': [], '2026-03-18': [], '2026-04-01': [] }),
    bill('Hydro', 90, { '2026-03-12': [{ date: '2026-03-12' }] }),
    bill('Salary', -4000, { '2026-03-31': [] }, { is_income: true }),
    bill('Transfer', 500, { '2026-03-20': [] }, { exclude_from_totals: true }),
  ];
  const due = buildRecurring(raw, new Date(2026, 2, 10));
  assert.deepEqual(due.items.map(i => `${i.payee} ${i.day}`), ['Gym 4', 'Hydro 12', 'Gym 18']); // overdue counts; Hydro was unpaid on the 10th
  assert.equal(due.total, 170);
  assert.equal(buildRecurring(raw, new Date(2026, 2, 31)).total, 0);
  assert.equal(buildRecurring(null, new Date(2026, 2, 10)), null);
});

test('month-end projection is spending so far plus unpaid bills, nothing else', () => {
  const own = [tx('2026-03-01', 2000, 'Rent'), tx('2026-03-05', 100)];
  const recurring = [bill('Rent', 2000, { '2026-03-01': [{ date: '2026-03-01' }] }), bill('Gym', 40, { '2026-03-18': [] })];
  const m = analyze({ date: new Date(2026, 2, 10), currentTxns: own, previousTxns: [], fullTxns: own, historyTxns: own, recurring });
  assert.equal(m.projection, 2140);
  assert.deepEqual([17, 18, 31].map(d => m.projectionPoints.find(p => p.x === d).y), [2100, 2140, 2140]);
});

test('refunds reduce spending everywhere', () => {
  const own = [tx('2026-03-02', 100, 'Shopping'), tx('2026-03-05', -30, 'Shopping'), pay('2026-03-06', 200)];
  const m = analyze({ date: new Date(2026, 2, 10), currentTxns: own, previousTxns: own.map(t => ({ ...t, date: t.date.replace('-03-', '-02-') })), fullTxns: own, historyTxns: own });
  assert.equal(m.total, 70);
  assert.equal(m.prevTotal, 70);
  assert.equal(m.categories.find(c => c.name === 'Shopping').now, 70);
  assert.equal(m.trend.at(-1).spending, 70);
  assert.equal(m.calendar.total, 70);
  assert.equal(m.savings.rate, 65);
});

test('ribbon splits where the lines cross', () => {
  const svg = ribbon([[0, 0], [10, 10]], [[0, 10], [10, 0]], 'over', 'under');
  assert.equal(svg.match(/class="over"/g).length, 1);
  assert.equal(svg.match(/class="under"/g).length, 1);
  assert.match(svg, /5\.0 5\.0/);
});

test('ticks are round and labels never overlap', () => {
  assert.deepEqual(ticks(0, 6000, 5), [0, 2000, 4000, 6000]);
  const ys = spread([{ y: 50 }, { y: 52 }, { y: 51 }], 15, 0, 60).map(l => l.y);
  assert.ok(ys[1] - ys[0] >= 15 && ys[2] - ys[1] >= 15 && ys[2] <= 60);
});
