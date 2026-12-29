// Net worth panel — exact current balances, history reconstructed from monthly
// cash flow, plus a breakdown by account type.

import { byId, setHTML, setNum, esc } from '../dom.js';
import { plot, netWorthChart } from '../../lib/charts.js';
import { money, signedMoney, signedPct, tone } from '../../lib/format.js';
import { speak } from '../story.js';

export function renderNetWorth(m) {
  const panel = byId('section-networth');
  const nw = m.netWorth;
  if (!nw) { panel.hidden = true; return; }
  panel.hidden = false;

  const ty = tone(nw.yearDelta, 'gain');
  const story = nw.partial ? 'History fills in once the full window has loaded.'
    : `Net worth is <b class="tone-${ty}">${nw.yearDelta >= 0 ? 'up' : 'down'} ${money(Math.abs(nw.yearDelta))}</b> over the last ${nw.yearSpan} month${nw.yearSpan === 1 ? '' : 's'}.`;
  setHTML(byId('nw-verdict'), story);
  plot('networth-chart', netWorthChart, nw, speak(story));

  setNum(byId('nw-total'), nw.current, money);
  const t = tone(nw.delta, 'gain');
  byId('nw-delta').innerHTML = nw.partial ? '' : `<span class="chip-delta tone-${t}">${nw.delta >= 0 ? '▲' : '▼'}<b>${signedPct(nw.deltaPct, 1)}</b></span>
    <span class="nw-delta-raw tone-${t}">${signedMoney(nw.delta)}</span>`;
  byId('nw-meta').textContent = `${nw.count} accounts · history reconstructed from monthly cash flow`;

  byId('nw-stats').innerHTML = `
    <div class="mini"><i>${nw.yearSpan}-mo change</i><b class="tone-${ty}">${signedMoney(nw.yearDelta)}</b></div>
    <div class="mini"><i>peak</i><b>${money(nw.max)}</b></div>
    <div class="mini"><i>trough</i><b>${money(nw.min)}</b></div>
    <div class="mini"><i>saved this month</i><b class="tone-${tone(m.net, 'gain')}">${signedMoney(m.net)}</b></div>`;

  const total = nw.buckets.reduce((s, b) => s + Math.abs(b.value), 0) || 1;
  byId('nw-mix').innerHTML = nw.buckets
    .slice()
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .map(b => `<span class="mix-row">
        <i>${esc(b.type)}</i>
        <span class="mix-track"><span class="mix-fill ${b.value < 0 ? 'neg' : ''}" style="width:${((Math.abs(b.value) / total) * 100).toFixed(1)}%"></span></span>
        <b class="${b.value < 0 ? 'tone-bad' : ''}">${money(b.value)}</b>
      </span>`).join('');
}
