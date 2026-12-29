// Overview — one sentence that answers "how is this month going?", then the four
// numbers behind it and the secondary stat strip.

import { byId, setHTML, setNum, esc } from '../dom.js';
import { plot, pointStrip } from '../../lib/charts.js';
import {
  money, signedMoney, signedCompactMoney, signedPct, signedPts, pct, tone, int, compactMoney,
  MONTH_SHORT, MONTH_LONG,
} from '../../lib/format.js';
import { clamp } from '../../lib/util.js';
import { headline, billsStory } from '../story.js';

const CHIPS = {
  up: '▲', dn: '▼', flat: '–',
};

export function renderOverview(m) {
  setHTML(byId('headline'), headline(m));

  /* 1 — spent month to date, drawn against last month at the same point */
  setNum(byId('kpi-spend'), m.total, money);
  setHTML(byId('kpi-spend-delta'), chip(m.deltaPct, m.delta));
  const most = Math.max(m.total, m.prevSameTotal, 1);
  setHTML(byId('kpi-spend-viz'), `<div class="pair">
      ${pairRow(m.month.name, m.total, most, 'cur')}
      ${pairRow(m.prevMonth.name, m.prevSameTotal, most, 'prior')}
    </div>`);
  byId('kpi-spend-sub').innerHTML =
    `<b>day ${m.elapsed}</b> of ${m.month.days}`;
  setHTML(byId('kpi-spend-vs'), vsRow('average per day', money(m.dailyAvg)) +
    vsRow('vs same period last month', signedMoney(m.delta), tone(m.delta, 'spend')));

  /* 2 — the benchmark: what last month looked like at this exact point */
  const eqShort = `${MONTH_SHORT[m.prevMonth.month]} ${m.eqDay}`;
  setNum(byId('kpi-bench'), m.prevSameTotal, money);
  byId('kpi-bench-date').textContent = `by ${eqShort}`;
  const n = m.pastMonths.length;
  plot('kpi-bench-viz', pointStrip, m,
    n ? `${m.cheaperMonths} of the last ${n} months had spent less by this point` : 'this month and last month at this point');
  byId('kpi-bench-sub').innerHTML = n
    ? `<b>${m.cheaperMonths} of the last ${n}</b> months had spent less than you by now`
    : `that is what you had spent by <b>day ${m.eqDay}</b> of ${MONTH_LONG[m.prevMonth.month]}`;

  // spell the comparison out — the number above is last month's, not yours
  const flat = Math.abs(m.delta) < 0.005;
  const t = tone(m.delta, 'spend');
  byId('kpi-bench-vs').innerHTML = `
    <span class="kvs-row">
      <i>you spent</i><b class="num">${money(m.total)}</b>
    </span>
    <span class="kvs-row">
      <i>${flat ? 'difference' : t === 'good' ? 'that is less by' : 'that is more by'}</i>
      <b class="num tone-${t}">${flat ? money(0) : money(Math.abs(m.delta))} (${signedPct(m.deltaPct, 1)})</b>
    </span>`;

  byId('kpi-bench-card').classList.toggle('is-over', m.delta > 0);
  byId('kpi-bench-card').classList.toggle('is-under', m.delta < 0);

  /* 3 — projection: spent, still to come, and the marks to beat */
  setNum(byId('kpi-proj'), m.projection, money);
  // Everyday spending is not in this figure, so coming in under is no achievement
  // yet. Going over on bills alone is worth flagging.
  const over = v => (v > 0.005 ? 'bad' : 'flat');
  setHTML(byId('kpi-proj-delta'), chip(m.projectionVsPrevPct, m.projectionVsPrev, over(m.projectionVsPrev)));
  byId('kpi-proj-sub').innerHTML = billsStory(m);
  byId('kpi-proj-sub').title = (m.bills?.items || []).map(i => `${i.date}  ${i.payee}  ${money(i.amount)}`).join('\n');
  const budget = m.budget ? m.budget.total.budget : null;
  const far = Math.max(m.projection, m.prevTotal, budget || 0, 1) * 1.04;
  const at = v => clamp((v / far) * 100, 0, 100).toFixed(1);
  setHTML(byId('kpi-proj-viz'), `<div class="bullet">
      <div class="bl-track"><span class="bl-ahead" style="width:${at(m.projection)}%"></span><span class="bl-now" style="width:${at(m.total)}%"></span>
        <i class="bl-mark" style="left:${at(m.prevTotal)}%"></i>${budget ? `<i class="bl-mark dashed" style="left:${at(budget)}%"></i>` : ''}</div>
      <div class="bl-key"><span><i class="bl-mark"></i>${esc(m.prevMonth.name)} ${compactMoney(m.prevTotal)}</span>${budget
        ? `<span><i class="bl-mark dashed"></i>budget ${compactMoney(budget)}</span>` : ''}</div>
    </div>`);
  setHTML(byId('kpi-proj-vs'), vsRow(`vs all of ${m.prevMonth.name}`, signedMoney(m.projectionVsPrev), over(m.projectionVsPrev)) +
    (m.typicalFinish != null && m.remainingDays ? vsRow('typical finish', money(m.typicalFinish))
      : budget ? vsRow('vs budget', signedMoney(m.projectionVsBudget), over(m.projectionVsBudget))
      : vsRow('month elapsed', pct(m.progress, 0))));

  /* 4 — savings rate, where it stands and where it is heading */
  // the projection needs past months; hold it back until they have loaded
  const s = m.hasHistory ? m.savings : { ...m.savings, projectedRate: null, vsAvg: null, avgRate: null };
  const rateTone = s.projectedRate == null ? '' : `tone-${s.projectedRate >= 0 ? 'good' : 'bad'}`;
  const saveEl = byId('kpi-save-val');
  saveEl.className = `kpi-val num ${rateTone}`;
  if (s.projectedRate == null) saveEl.textContent = '—';
  else setNum(saveEl, s.projectedRate, v => pct(v, 1));
  const tv = tone(s.vsAvg, 'gain');
  setHTML(byId('kpi-save-delta'), s.vsAvg == null ? '' :
    `<span class="chip-delta tone-${tv}">${s.vsAvg >= 0 ? CHIPS.up : CHIPS.dn}<b>${signedPts(s.vsAvg)}</b></span>`);
  setHTML(byId('kpi-save-viz'), rateScale(s));
  byId('kpi-save-sub').innerHTML = !m.hasHistory ? 'loading history…'
    : s.projectedRate == null ? 'no income recorded yet'
    : !m.remainingDays ? `<b>${signedMoney(s.projectedSaved)}</b> of ${money(s.projectedIncome)} income`
    : `<b>${signedMoney(s.projectedSaved)}</b> ${s.basis === 'typical' ? 'if the rest of the month is typical' : 'after bills still due'}`;
  setHTML(byId('kpi-save-vs'), vsRow('savings rate so far', pct(s.rate, 1), s.rate == null ? 'flat' : s.rate >= 0 ? 'good' : 'bad') +
    vsRow(s.avgMonths ? `${s.avgMonths}-month average` : 'average', pct(s.avgRate, 1)));

  /* secondary strip */
  setNum(byId('s-daily'), m.dailyAvg, money);
  setNum(byId('s-left'), m.remainingDays, int);
  setNum(byId('s-income'), m.income, money);
  byId('s-networth').textContent = m.netWorth ? money(m.netWorth.current) : '—';
  const budEl = byId('s-budget');
  if (m.budget) {
    budEl.textContent = money(m.budget.total.remaining);
    budEl.className = 'strip-val num';
  } else {
    budEl.textContent = '—';
    budEl.className = 'strip-val num';
  }
  byId('s-budget-lbl').textContent = m.budget ? `budget unspent` : 'budget left';
  if (m.budget && m.unbudgetedSpend > 0.005) {
    byId('s-budget-lbl').textContent += ` · ${compactMoney(m.unbudgetedSpend)} unbudgeted`;
  }
}

function chip(deltaPct, deltaRaw, t = tone(deltaRaw, 'spend')) {
  const flat = Math.abs(deltaRaw) < 0.005;
  return `<span class="chip-delta tone-${t}">${flat ? CHIPS.flat : deltaRaw >= 0 ? CHIPS.up : CHIPS.dn}<b>${flat ? '0.0%' : signedPct(deltaPct, 1)}</b></span>`;
}

const vsRow = (label, value, t = 'flat') => `<span class="kvs-row"><i>${esc(label)}</i>
  <b class="num ${t === 'flat' ? '' : `tone-${t}`}">${value}</b></span>`;

const pairRow = (name, v, most, cls) => `<span class="pair-row"><i>${esc(name)}</i>
  <span><b class="${cls}" style="width:${((Math.max(0, v) / most) * 100).toFixed(1)}%"></b></span></span>`;

/** So far → projected on one line, with the average as the mark to beat. */
function rateScale(s) {
  if (s.projectedRate == null) return '';
  const vals = [0, s.projectedRate, s.avgRate].filter(v => v != null);
  const known = s.rate != null;
  const now = known ? clamp(s.rate, -60, 100) : s.projectedRate;
  const lo = Math.max(-60, Math.min(now, ...vals));
  const hi = Math.min(100, Math.max(now, ...vals));
  const at = v => (2 + clamp((v - lo) / (hi - lo || 1), 0, 1) * 96).toFixed(1);
  const [a, b] = [at(now), at(s.projectedRate)].map(Number);
  return `<div class="bullet">
    <div class="rate-track"><i class="rate-zero" style="left:${at(0)}%"></i>
      <span class="rate-move" style="left:${Math.min(a, b)}%;width:${Math.abs(b - a).toFixed(1)}%"></span>
      ${s.avgRate == null ? '' : `<i class="bl-mark" style="left:${at(s.avgRate)}%"></i>`}
      ${known ? `<i class="rate-dot now" style="left:${a}%"></i>` : ''}<i class="rate-dot proj" style="left:${b}%"></i></div>
    <div class="bl-key">${known ? '<span><i class="rate-dot now"></i>so far</span>' : ''}<span><i class="rate-dot proj"></i>projected</span>${s.avgRate == null ? '' : '<span><i class="bl-mark"></i>average</span>'}</div>
  </div>`;
}

/** Compact inline summary used by the sticky status strip. */
export function renderStatusStrip(m) {
  const t = tone(m.delta, 'spend');
  const el = byId('strip-inline');
  el.innerHTML = `
    <span class="si"><i>${esc(m.month.long)}</i><b>day ${m.elapsed}/${m.month.days}</b></span>
    <span class="si"><i>spent</i><b>${money(m.total)}</b></span>
    <span class="si"><i>same period last month</i><b>${money(m.prevSameTotal)}</b></span>
    <span class="si"><i>delta</i><b class="tone-${t}">${signedCompactMoney(m.delta)} · ${signedPct(m.deltaPct, 1)}</b></span>
    <span class="si"><i>projected</i><b>${compactMoney(m.projection)}</b></span>
    <span class="si"><i>savings rate</i><b>${pct(m.savings.rate, 0)} now${m.hasHistory ? ` · ${pct(m.savings.projectedRate, 0)} projected` : ''}</b></span>`;
}
