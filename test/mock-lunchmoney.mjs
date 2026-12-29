/**
 * Stand-in for the Lunchmoney API, serving 36 months of invented transactions.
 *
 * Lets the dashboard and the smoke test run without an API key or real
 * financial data (handy for screenshots, too). Everything is generated from a
 * fixed seed, so two runs on the same day produce the same numbers.
 *
 *   npm run demo         # mock API + proxy + Vite, open http://localhost:5173
 */

import express from 'express';

const PORT = process.env.MOCK_PORT || 4010;
const MONTHS = 36;

/* mulberry32 — tiny seeded PRNG */
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** name, monthly budget, purchases per month, typical amount, payees */
const EVERYDAY = [
  ['Groceries', 900, 11, 74, ['Corner Market', 'Green Basket', 'Bulk Barnyard']],
  ['Restaurants', 380, 7, 46, ['Noodle House', 'Taco Stand', 'The Local']],
  ['Coffee Shops', 70, 11, 6, ['Bean Counter', 'Third Wave']],
  ['Transport', 160, 8, 15, ['City Transit', 'Ride Co']],
  ['Shopping', 300, 4, 68, ['Everything Store', 'Home Depot-ish']],
  ['Kids', 250, 3, 72, ['Swim School', 'Toy Box']],
  ['Entertainment', 120, 3, 34, ['Cinema', 'Ticket Desk']],
  ['Health', 100, 1.4, 58, ['Pharmacy', 'Dentist']],
];
const FIXED = [
  ['Mortgage', 2350, 1, 2350, 'First Bank'],
  ['Utilities', 240, 9, 212, 'Hydro + Gas'],
  ['Insurance', 185, 12, 185, 'Umbrella Mutual'],
  ['Phone & Internet', 145, 18, 141, 'Telco'],
  ['Subscriptions', 60, 21, 54, 'Streaming Bundle'],
  ['Property Tax', 310, 30, 310, 'City Hall'],
];

function generate(now) {
  const rows = [];
  let id = 1;
  const push = (date, amount, payee, category, extra = {}) => rows.push({
    id: id++, date, amount: amount.toFixed(4), to_base: Number(amount.toFixed(2)), currency: 'cad',
    payee, category_name: category, is_income: false, exclude_from_totals: false,
    exclude_from_budget: false, status: 'cleared', ...extra,
  });

  for (let back = MONTHS - 1; back >= 0; back--) {
    const first = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const y = first.getFullYear();
    const m = first.getMonth();
    const days = new Date(y, m + 1, 0).getDate();
    const r = rng(y * 100 + m);
    const season = m === 11 ? 1.25 : m === 6 ? 1.12 : 1;

    for (const [cat, , day, amt, payee] of FIXED) push(iso(y, m, Math.min(day, days)), amt * (0.97 + r() * 0.06), payee, cat);
    for (const [cat, , n, amt, payees] of EVERYDAY) {
      const count = Math.max(1, Math.round(n * (0.75 + r() * 0.5)));
      for (let i = 0; i < count; i++) {
        let day = 1 + Math.floor(r() * days);
        const dow = new Date(y, m, day).getDay();
        if (dow > 0 && dow < 4 && r() < 0.4) day = Math.min(days, day + (6 - dow)); // drift to weekends
        push(iso(y, m, day), amt * season * (0.45 + r() * 1.2), payees[Math.floor(r() * payees.length)], cat);
      }
    }
    if (r() < 0.3) push(iso(y, m, 6 + Math.floor(r() * 18)), 480 + r() * 1400, 'Sunny Airlines', 'Travel');

    push(iso(y, m, 11), -(40 + r() * 60), 'Everything Store', 'Shopping'); // a return

    const raise = 1 + (MONTHS - back) * 0.004;
    const income = { is_income: true };
    push(iso(y, m, 15), -3900 * raise, 'Employer Inc', 'Paycheck', income);
    push(iso(y, m, days), -3900 * raise, 'Employer Inc', 'Paycheck', income);
    push(iso(y, m, 20), 1500, 'Card payment', 'Credit Card Payment', { exclude_from_totals: true });
  }

  const today = iso(now.getFullYear(), now.getMonth(), now.getDate());
  return rows.filter(t => t.date <= today).sort((a, b) => (a.date < b.date ? 1 : -1));
}

const app = express();
const all = generate(new Date());

app.get('/v1/transactions', (req, res) => {
  const { start_date, end_date } = req.query;
  const offset = Number(req.query.offset) || 0;
  const limit = Number(req.query.limit) || 1000;
  const hit = all.filter(t => t.date >= start_date && t.date <= end_date);
  res.json({ transactions: hit.slice(offset, offset + limit), has_more: offset + limit < hit.length });
});

app.get('/v1/budgets', (req, res) => {
  const key = `${String(req.query.start_date).slice(0, 7)}-01`;
  res.json([...FIXED, ...EVERYDAY].map(([name, budget], i) => ({
    category_id: i + 1, category_name: name, is_group: false, is_income: false,
    exclude_from_budget: false, archived: false,
    data: { [key]: { budget_amount: budget, budget_to_base: budget } },
  })));
});

app.get('/v1/recurring_items', (req, res) => {
  const [y, m] = String(req.query.start_date).split('-').map(Number);
  const month = `${y}-${pad(m)}`;
  const days = new Date(y, m, 0).getDate();
  const item = (id, payee, amount, day, category_id, is_income = false) => {
    const paid = all.filter(t => t.payee === payee && t.date.startsWith(month) && Number(t.date.slice(8)) === day);
    const due = `${month}-${pad(day)}`;
    return {
      id, payee, amount: amount.toFixed(4), to_base: amount, currency: 'cad', category_id, is_income,
      exclude_from_totals: false, granularity: 'month', quantity: 1, occurrences: { [due]: paid },
      transactions_within_range: paid, missing_dates_within_range: paid.length ? [] : [due],
    };
  };
  res.json([
    ...FIXED.map(([, , day, amount, payee], i) => item(i + 1, payee, amount, Math.min(day, days), i + 1)),
    item(99, 'Employer Inc', -3900, days, null, true),
  ]);
});

app.get('/v1/assets', (_req, res) => res.json({
  assets: [
    { name: 'House', type_name: 'real estate', balance: '640000', to_base: 640000 },
    { name: 'Mortgage', type_name: 'loan', balance: '410000', to_base: 410000 },
  ],
}));

app.get('/v1/plaid_accounts', (_req, res) => res.json({
  plaid_accounts: [
    { name: 'Chequing', type: 'cash', balance: '9200', to_base: 9200 },
    { name: 'Brokerage', type: 'investment', balance: '118000', to_base: 118000 },
    { name: 'Card', type: 'credit', balance: '1830', to_base: 1830 },
  ],
}));

app.listen(PORT, () => console.log(`Mock Lunchmoney API on http://localhost:${PORT} (${all.length} invented transactions)`));
