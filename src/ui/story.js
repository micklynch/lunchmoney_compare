// The sentence above each chart. A title says what the chart shows; these say
// what it means this month, so the page can be read from the takeaways alone.
// Numbers come from the model; nothing is calculated here.

import { esc } from '../lib/util.js';
import { wholeMoney as whole, pct } from '../lib/format.js';

const good = s => `<b class="tone-good">${s}</b>`;
const bad = s => `<b class="tone-bad">${s}</b>`;
const plain = html => html.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

/** Too close to call: under $25 or 2% of last month's figure. */
const onPar = m => Math.abs(m.delta) < Math.max(25, m.prevSameTotal * 0.02);
const lastPoint = m => `${m.prevMonth.name} ${m.eqDay}`;

export function headline(m) {
  if (!m.total && !m.prevSameTotal) return 'Nothing spent yet this month.';
  const spend = !m.prevSameTotal ? `You have spent <b>${whole(m.total)}</b> so far`
    : onPar(m) ? `You are spending at <b>the same pace as last month</b>`
    : m.delta < 0 ? `You have spent ${good(`${whole(m.delta)} less`)} than at this point last month`
    : `You have spent ${bad(`${whole(m.delta)} more`)} than at this point last month`;
  const s = m.savings;
  if (!m.hasHistory || s.projectedRate == null) return `${spend}.`;
  const verb = m.remainingDays ? 'are on track to' : '';
  if (s.projectedRate < 0) return `${spend}, and ${verb ? `you ${verb} spend` : 'you spent'} ${bad(`${whole(s.projectedSaved)} more than you earn`)}.`;
  const rate = s.vsAvg != null && s.vsAvg < -1 ? `<b>${pct(s.projectedRate, 0)}</b>` : good(pct(s.projectedRate, 0));
  return `${spend}, and you ${verb ? `${verb} save` : 'saved'} ${rate} of your income.`;
}

export function paceStory(m) {
  if (!m.total) return 'No spending recorded yet this month.';
  if (!m.prevSameTotal) return `You have spent <b>${whole(m.total)}</b> by day ${m.elapsed}. There is no spending last month to compare it with.`;
  const lead = onPar(m) ? `<b>Level with last month:</b> within ${whole(m.delta)} of where you were on ${lastPoint(m)}.`
    : m.delta < 0 ? `${good(`${whole(m.delta)} less than last month`)} at the same point (${lastPoint(m)}).`
    : `${bad(`${whole(m.delta)} more than last month`)} at the same point (${lastPoint(m)}).`;
  if (m.roomPerDay == null) return lead;
  const days = `${m.remainingDays} day${m.remainingDays === 1 ? '' : 's'}`;
  return m.roomPerDay > 0
    ? `${lead} You can spend up to <b>${whole(m.roomPerDay)} a day</b> for the last ${days} and still finish below ${m.prevMonth.name}.`
    : `${lead} You have already passed ${m.prevMonth.name}'s full total, with ${days} left.`;
}

const DAY = ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'];

export function calendarStory(m) {
  const c = m.calendar;
  if (!c.activeDays) return 'Daily squares fill in once the full history has loaded.';
  const max = Math.max(...c.byWeekday);
  const min = Math.min(...c.byWeekday);
  const lead = max > min
    ? `<b>${DAY[c.byWeekday.indexOf(max)]} cost you the most:</b> ${whole(max)} on a typical one, against ${whole(min)} on ${DAY[c.byWeekday.indexOf(min)]}.`
    : `You spent on ${c.activeDays} of the last ${c.knownDays} days.`;
  return `${lead} This month has had <b>${c.quietThisMonth} no-spend day${c.quietThisMonth === 1 ? '' : 's'}</b>, against ${c.quietLastMonth} by this point last month.`;
}

export function savingsStory(m) {
  const s = m.savings;
  if (!m.hasHistory) return 'The projection fills in once the full history has loaded.';
  if (s.projectedRate == null) return 'No income recorded yet, so there is no savings rate to show.';
  const now = m.remainingDays > 0;
  const lead = s.projectedRate < 0
    ? bad(now ? `Heading ${whole(s.projectedSaved)} over your income` : `You spent ${whole(s.projectedSaved)} more than you earned`)
    : `<b>${now ? 'On track to save' : 'You saved'} ${pct(s.projectedRate, 0)}</b> (${whole(s.projectedSaved)})`;
  if (s.avgRate == null) return `${lead}.`;
  const vs = Math.abs(s.vsAvg) < 1 ? 'in line with'
    : s.vsAvg > 0 ? `${good(`${Math.abs(s.vsAvg).toFixed(0)} points above`)}` : `${bad(`${Math.abs(s.vsAvg).toFixed(0)} points below`)}`;
  const tail = s.vsAvg >= -1 || s.perDayToMatchAvg == null ? ''
    : s.perDayToMatchAvg > 0 ? ` Keeping to <b>${whole(s.perDayToMatchAvg)} a day</b> would bring you back to average.`
    : ' The average is out of reach this month even with no more spending.';
  return `${lead}, ${vs} your ${s.avgMonths}-month average of ${pct(s.avgRate, 0)}.${tail}`;
}

export function bridgeStory(m, basis) {
  const b = m.bridge[basis];
  const { topUp: up, topDown: down } = b;
  if (!up && !down) return 'Nothing has moved since last month.';
  const against = basis === 'same' ? `at this point in ${m.prevMonth.name}` : `in all of ${m.prevMonth.name}`;
  const u = up && `<b>${esc(up.name)}</b> (${bad(`+${whole(up.delta)}`)})`;
  const d = down && `<b>${esc(down.name)}</b> (${good(`−${whole(down.delta)}`)})`;
  if (b.delta > 0) return `${u} is the biggest reason you have spent more than ${against}${d ? `. ${d} offset part of it` : ''}.`;
  return `${d || u} is the biggest reason you have spent less than ${against}${d && u ? `. ${u} went the other way` : ''}.`;
}

export function budgetStory(m) {
  const b = m.budget;
  const over = b.rows.filter(r => r.over).sort((x, y) => x.remaining - y.remaining);
  if (!over.length) {
    return b.total.remaining >= 0 && b.aheadOfPace <= 0
      ? `${good('Every line is within budget')}, with ${whole(b.total.remaining)} left for ${m.remainingDays} days.`
      : `Every line is within budget, but spending is ${bad(`${whole(b.aheadOfPace)} ahead of an even pace`)}.`;
  }
  return `${bad(`${over.length} of ${b.itemCount} lines ${over.length === 1 ? 'is' : 'are'} over budget`)}, led by <b>${esc(over[0].name)}</b> at ${whole(over[0].remaining)} over.`;
}

export const speak = plain;
