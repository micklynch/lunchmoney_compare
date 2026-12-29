// Savings panel — where this month's income is going, then how the resulting
// savings rate compares with the months before it.

import { byId, setHTML } from '../dom.js';
import { plot, savingsChart } from '../../lib/charts.js';
import { money, pct } from '../../lib/format.js';
import { savingsStory, speak } from '../story.js';

const MONTHS = 13; // the month in progress and the twelve behind its average

export function renderSavings(m) {
  const s = m.savings;
  const story = savingsStory(m);
  setHTML(byId('save-verdict'), story);
  byId('save-meta').textContent = s.rate == null ? '' : `${pct(s.rate, 1)} so far` + (m.hasHistory ? ` · ${pct(s.projectedRate, 1)} projected` : '');
  renderSplit(m);
  plot('savings-chart', savingsChart,
    { rows: m.trend.slice(-MONTHS), avgRate: s.avgRate, avgMonths: s.avgMonths }, speak(story));

  setHTML(byId('save-note'), !m.hasHistory || s.projectedRate == null || !m.remainingDays ? ''
    : (s.basis === 'typical'
      ? `The projection adds ${money(s.stillToSpend)}, the median your last ${m.pastMonths.length} months spent from this point on,`
      : `The projection counts only the ${money(s.stillToSpend)} of bills still due`) +
      (s.incomeStillDue > 0.005
        ? ` and expects ${money(s.projectedIncome)} of income, your typical month (${money(s.incomeStillDue)} still to arrive).`
        : ` and expects no more income.`));
}

/** One bar for the whole month: spent, still to spend, left to save. */
function renderSplit(m) {
  const s = m.savings;
  const host = byId('save-split');
  if (!m.hasHistory || !(s.projectedIncome > 0)) { host.innerHTML = ''; return; }
  const over = s.projectedSaved < 0;
  const parts = [
    { cls: 'spent', name: 'spent so far', v: m.total },
    { cls: 'ahead', name: 'still to spend', v: s.stillToSpend, skip: !m.remainingDays },
    { cls: over ? 'over' : 'saved', name: over ? 'over income' : m.remainingDays ? 'projected savings' : 'saved', v: Math.abs(s.projectedSaved) },
  ].filter(p => !p.skip);
  // when overspending, the overshoot is part of the spending, not extra to it
  const bar = over ? parts.slice(0, -1) : parts;
  const span = Math.max(s.projectedIncome, s.projectedSpend);
  const share = v => (v / s.projectedIncome) * 100;
  host.innerHTML = `
    <div class="split-hd"><span>${m.remainingDays ? 'expected income this month' : 'income this month'}</span><b class="num">${money(s.projectedIncome)}</b></div>
    <div class="split-bar">
      ${bar.map(p => `<span class="sp ${p.cls}" style="flex:${Math.max(p.v, 0)} 0 0"></span>`).join('')}
      ${over ? `<i class="split-mark" style="left:${((s.projectedIncome / span) * 100).toFixed(1)}%" title="income"></i>` : ''}
    </div>
    <div class="split-key">
      ${parts.map(p => `<span><i class="sp ${p.cls}"></i>${p.name} <b class="num">${money(p.v)}</b> <em class="num">${pct(share(p.v), 0)}</em></span>`).join('')}
    </div>`;
}
