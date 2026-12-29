// Spend calendar — a GitHub-style contribution grid showing *when* the money
// went, not just how much. Rows are weekdays, columns are weeks; each square's
// shade is a quantile of the user's own daily spending, so the grid adapts to
// their distribution instead of a fixed dollar scale. The margins total it up:
// typical spend per weekday on the right, spend per week underneath.

import { byId, setHTML, esc } from '../dom.js';
import { showTip, hideTip } from '../tip.js';
import { money, compactMoney, pct } from '../../lib/format.js';
import { calendarStory } from '../story.js';

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function renderCalendar(m) {
  const cal = m.calendar;
  const host = byId('cal-body');
  setHTML(byId('cal-verdict'), calendarStory(m));

  const months = new Array(cal.weeks).fill('');
  for (const ml of cal.monthLabels) months[ml.week] = ml.label;
  // a caption for a partial first month would collide with the next one
  if (cal.monthLabels.length > 1 && cal.monthLabels[1].week - cal.monthLabels[0].week < 3) months[cal.monthLabels[0].week] = '';

  const cells = cal.days.map(day => {
    if (!day) return '<i class="cal-cell pad"></i>';
    const cls = day.level < 0 ? 'unknown' : `lv${day.level}`;
    return `<i class="cal-cell ${cls}${day.isToday ? ' today' : ''}" data-d="${esc(day.date)}" data-v="${day.amount}" data-c="${day.count}"></i>`;
  }).join('');

  const maxWeek = Math.max(1, ...cal.weekTotals);
  const maxDow = Math.max(1, ...cal.byWeekday);
  const loading = cal.activeDays === 0;

  host.innerHTML = `
    <div class="cal-dows"><span></span>${DOW.map(d => `<span>${d}</span>`).join('')}</div>
    <div class="cal-scroll">
      <div class="cal-inner" style="--weeks:${cal.weeks}">
        <div class="cal-months">${months.map(l => `<span>${esc(l)}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
        <div class="cal-weeks">${cal.weekTotals.map((v, i) =>
          `<span data-w="${esc(cal.days[i * 7].date)}" data-v="${v}"><i style="height:${((Math.max(0, v) / maxWeek) * 100).toFixed(1)}%"></i></span>`).join('')}</div>
      </div>
    </div>
    <div class="cal-side" title="median spend on each weekday">
      <span class="cal-side-hd">typical day</span>
      ${cal.byWeekday.map((v, i) => `<span class="cal-dow-row${v === maxDow ? ' top' : ''}">
        <em>${DOW[i]}</em><i style="width:${((Math.max(0, v) / maxDow) * 56).toFixed(1)}%"></i><b class="num">${loading ? '' : compactMoney(v)}</b></span>`).join('')}
    </div>`;
  // on narrow screens the grid scrolls; start at the most recent week
  const sc = host.querySelector('.cal-scroll');
  sc.scrollLeft = sc.scrollWidth;

  const [a, b, c] = cal.thresholds.map(v => compactMoney(v));
  byId('cal-legend').innerHTML = loading ? '' : ['$0', `to ${a}`, `to ${b}`, `to ${c}`, 'more']
    .map((l, i) => `<i class="cal-cell lv${i}"></i><span>${l}</span>`).join('');

  byId('cal-meta').textContent = loading ? 'loading history…' : `last ${cal.weeks} weeks`;

  byId('cal-stats').innerHTML = loading ? '' : `
    <div class="mini"><i>days with spending</i><b>${cal.activeDays}<span class="sub"> of ${cal.knownDays}</span></b></div>
    <div class="mini"><i>no-spend days</i><b>${cal.quietDays}</b></div>
    <div class="mini"><i>avg spending day</i><b>${money(cal.perSpendDay)}</b></div>
    <div class="mini"><i>peak day</i><b>${money(cal.max)}</b></div>`;

  byId('cal-summary').innerHTML = loading ? ''
    : `${money(cal.total)} spent across <b>${pct((cal.activeDays / Math.max(1, cal.knownDays)) * 100, 0)}</b> of days. The bars under the grid are weekly totals.`;
}

export function bindCalendar() {
  const host = byId('cal-body');
  const when = (s, opts) => new Date(s + 'T00:00:00').toLocaleDateString('en-US', opts);

  const show = e => {
    const el = e.target.closest('.cal-cell[data-d], .cal-weeks span[data-w]');
    if (!el) return hideTip();
    const amount = Number(el.dataset.v);
    let html;
    if (el.dataset.w) {
      html = `<b>week of ${when(el.dataset.w, { month: 'short', day: 'numeric', year: 'numeric' })}</b><span>${money(amount)}</span>`;
    } else {
      const count = Number(el.dataset.c);
      html = `<b>${when(el.dataset.d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</b>
        <span>${el.classList.contains('unknown') ? 'no data' : amount ? `${money(amount)}${amount < 0 ? ' (refunded)' : ''}` : 'no spending'}</span>
        ${count ? `<span class="dim">${count} transaction${count === 1 ? '' : 's'}</span>` : ''}`;
    }
    const r = el.getBoundingClientRect();
    showTip(html, r.left + r.width / 2, r.top);
  };

  host.addEventListener('pointermove', show);
  host.addEventListener('pointerdown', show);
  host.addEventListener('pointerleave', hideTip);
}
