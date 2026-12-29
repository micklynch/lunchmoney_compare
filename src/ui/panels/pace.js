// Pace panel — this month's running total against last month's, with the gap
// between them shaded and the earlier months in grey behind for context.

import { byId, setHTML } from '../dom.js';
import { plot, paceChart } from '../../lib/charts.js';
import { money, signedMoney, signedPct, tone } from '../../lib/format.js';
import { paceStory, billsList, speak } from '../story.js';

export function renderPace(m) {
  const story = paceStory(m);
  setHTML(byId('pace-verdict'), story);
  plot('pace-chart', paceChart, m, speak(story));
  byId('pace-meta').textContent = `${m.month.long} · day ${m.elapsed} of ${m.month.days}`;

  const t = tone(m.delta, 'spend');
  const n = m.pastMonths.length;
  byId('pace-readout').innerHTML = `
    <div class="readout">
      <span class="ro-lbl">vs same period last month</span>
      <span class="ro-val tone-${t}">${signedMoney(m.delta)}</span>
      <span class="ro-sub tone-${t}">${signedPct(m.deltaPct, 1)} · ${m.prevMonth.name} ${m.eqDay} was ${money(m.prevSameTotal)}</span>
    </div>
    <div class="readout">
      <span class="ro-lbl">vs the last ${n || ''} months</span>
      <span class="ro-val">${n ? `${m.cheaperMonths} of ${n}` : '—'}</span>
      <span class="ro-sub">${n ? 'months had spent less by this point' : 'loading history…'}</span>
    </div>
    <div class="readout">
      <span class="ro-lbl">room per remaining day</span>
      <span class="ro-val ${m.roomPerDay < 0 ? 'tone-bad' : ''}">${m.roomPerDay == null ? '—' : m.roomPerDay > 0 ? money(m.roomPerDay) : 'none'}</span>
      <span class="ro-sub">${m.roomPerDay == null ? 'the month is complete' : `${m.bills?.total > 0 ? 'on top of bills due, ' : ''}to stay under ${m.prevMonth.name}; you average ${money(m.dailyAvg)}`}</span>
    </div>
    <div class="readout">
      <span class="ro-lbl">month-end estimate</span>
      <span class="ro-val ${m.projectionVsPrev > 0.005 ? 'tone-bad' : ''}">${money(m.projection)}</span>
      <span class="ro-sub">${signedPct(m.projectionVsPrevPct, 1)} vs ${m.prevMonth.name} total of ${money(m.prevTotal)}${billsList(m) ? ` · still due: ${billsList(m)}` : ''}</span>
    </div>`;
}
