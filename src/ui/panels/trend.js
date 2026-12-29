// Monthly trend — what came in against what went out. The space between the two
// lines is the money saved (or overspent) each month.

import { byId, setNum, setHTML, esc } from '../dom.js';
import { plot, trendChart } from '../../lib/charts.js';
import { money, signedMoney, pct } from '../../lib/format.js';
import { ui, setState } from '../state.js';
import { speak } from '../story.js';

export function renderTrend(m) {
  const rows = visibleRows(m);

  const spent = rows.reduce((s, r) => s + r.spending, 0);
  const earned = rows.reduce((s, r) => s + r.income, 0);
  const net = earned - spent;
  const rate = earned > 0 ? (net / earned) * 100 : null;
  const full = rows.filter(r => !r.partial);
  const avg = full.length ? full.reduce((s, r) => s + r.spending, 0) / full.length : spent;

  setNum(byId('t-spent'), spent, money);
  setNum(byId('t-earned'), earned, money);
  const netEl = byId('t-net');
  netEl.textContent = signedMoney(net);
  netEl.className = 'strip-val num ' + (net >= 0 ? 'tone-good' : 'tone-bad');
  const rateEl = byId('t-rate');
  rateEl.textContent = rate == null ? '—' : pct(rate, 1);
  rateEl.className = 'strip-val num ' + (rate == null ? '' : rate >= 0 ? 'tone-good' : 'tone-bad');
  setNum(byId('t-avg'), avg, money);

  byId('trend-meta').textContent = rows.length
    ? `${rows[0].short} – ${rows[rows.length - 1].short} · ${rows.length} months`
    : '';

  const surplus = full.filter(r => r.net >= 0).length;
  const story = !full.length ? 'Monthly history fills in once the full window has loaded.'
    : surplus === full.length ? `You earned more than you spent in <b class="tone-good">every one of the last ${full.length} full months</b>.`
    : `You earned more than you spent in <b>${surplus} of the last ${full.length} full months</b>.`;
  setHTML(byId('trend-verdict'), story);
  plot('trend-chart', trendChart, rows, speak(story));

  const hi = full.reduce((a, b) => (b.spending > a.spending ? b : a), full[0]);
  const lo = full.reduce((a, b) => (b.spending < a.spending ? b : a), full[0]);
  byId('trend-note').innerHTML = hi && lo ? `Highest spend <b>${esc(hi.short)}</b> at ${money(hi.spending)}
      <span class="dot">·</span> lowest <b>${esc(lo.short)}</b> at ${money(lo.spending)}
      <span class="dot">·</span> the dashed end is this month's projection` : '';
}

function visibleRows(m) {
  return ui.trendRange === 'all' ? m.trend : m.trend.slice(-ui.trendRange);
}

export function bindTrend() {
  byId('trend-range').addEventListener('click', e => {
    const btn = e.target.closest('button[data-r]');
    if (!btn) return;
    setState({ trendRange: btn.dataset.r === 'all' ? 'all' : Number(btn.dataset.r) }, 'trend-range');
    document.querySelectorAll('#trend-range button').forEach(b => b.classList.toggle('active', b === btn));
  });
}
