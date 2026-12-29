// What changed — a bridge from last month's spending to this month's, then every
// category in a sortable table. The default sort is absolute dollar movement,
// so the table opens in the same order as the bridge's story.

import { byId, setHTML, esc } from '../dom.js';
import { money, signedMoney, signedPct, pct, tone, MONTH_SHORT } from '../../lib/format.js';
import { plot, bridgeChart, BRIDGE_ROW } from '../../lib/charts.js';
import { bridgeStory, speak } from '../story.js';
import { ui, setState, lastOf, deltaOf, deltaPctOf } from '../state.js';

const SORTS = {
  name: r => r.name.toLowerCase(),
  now: r => r.now,
  last: r => lastOf(r),
  delta: r => Math.abs(deltaOf(r)),
  deltaPct: r => Math.abs(deltaPctOf(r)),
  share: r => r.share,
};

export function renderCategories(m) {
  const host = byId('cat-body');
  if (!m.categories.length) {
    host.innerHTML = `<div class="empty">Nothing recorded in ${esc(m.month.long)} yet.</div>`;
    setHTML(byId('cat-verdict'), '');
    byId('bridge-chart').hidden = true;
    return;
  }

  renderBridge(m);
  const q = (ui.catFilter || '').trim().toLowerCase();
  let rows = m.categories;
  if (q) rows = rows.filter(r => r.name.toLowerCase().includes(q));
  if (ui.moversOnly) rows = rows.filter(r => Math.abs(deltaOf(r)) > 0.005);

  const key = SORTS[ui.catSort] ? ui.catSort : 'delta';
  rows = rows.slice().sort((a, b) => {
    const av = SORTS[key](a);
    const cv = SORTS[key](b);
    if (typeof av === 'string') return av.localeCompare(cv) * ui.catDir;
    return (av - cv) * ui.catDir;
  });

  const max = Math.max(...m.categories.map(r => Math.abs(deltaOf(r))), 0.01);

  if (!rows.length) {
    host.innerHTML = `<div class="empty">Nothing matches the current filter.</div>`;
    return;
  }

  const b = m.bridge[ui.basis];
  host.innerHTML = `
    <table class="grid cat-grid">
      <thead>
        <tr>
          <th class="sortable ${key === 'name' ? 'on' : ''}" data-k="name">category</th>
          <th class="num sortable ${key === 'now' ? 'on' : ''}" data-k="now">${esc(m.month.short)}</th>
          <th class="bar-col">less ← → more</th>
          <th class="num sortable ${key === 'last' ? 'on' : ''}" data-k="last">last month</th>
          <th class="num sortable ${key === 'delta' ? 'on' : ''}" data-k="delta">Δ $</th>
          <th class="num sortable ${key === 'deltaPct' ? 'on' : ''}" data-k="deltaPct">Δ %</th>
          <th class="num sortable ${key === 'share' ? 'on' : ''}" data-k="share">share</th>
        </tr>
      </thead>
      <tbody>
        ${rows.map(r => {
          const last = lastOf(r);
          const d = deltaOf(r);
          const dp = deltaPctOf(r);
          const t = tone(d, 'spend');
          const width = ((Math.abs(d) / max) * 50).toFixed(1);
          const flat = Math.abs(d) <= 0.005;
          return `<tr class="${r.isNew ? 'is-new' : ''} ${flat ? 'flat' : 'mover'}">
            <td class="name">${esc(r.name)}${r.isNew ? '<span class="tag">new</span>' : ''}</td>
            <td class="num strong">${money(r.now)}</td>
            <td class="bar-col">
              <span class="diverge" title="${money(r.now)} vs ${money(last)}">${flat ? '' :
                `<i class="${d > 0 ? 'up' : 'down'}" style="width:${width}%"></i>`}</span>
            </td>
            <td class="num dim">${last > 0 ? money(last) : '<span class="zero">—</span>'}</td>
            <td class="num"><span class="tone-${t}">${flat ? '–' : `${d >= 0 ? '▲' : '▼'} $${Math.abs(d).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}</span></td>
            <td class="num"><span class="tone-${t}">${flat || last <= 0 ? '–' : signedPct(dp, 0)}</span></td>
            <td class="num dim">${pct(r.share, r.share >= 10 ? 0 : 1)}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
    <div class="grid-foot">
      <span>${rows.length} of ${m.categories.length} categories</span>
      <span>total ${money(b.end)} · ${ui.basis === 'same' ? 'same-period last month' : m.prevMonth.short} ${money(b.start)} · Δ ${signedMoney(b.delta)}</span>
    </div>`;

  document.querySelectorAll('#cat-body th.sortable').forEach(th => {
    th.classList.toggle('desc', th.dataset.k === key && ui.catDir === -1);
    th.classList.toggle('asc', th.dataset.k === key && ui.catDir === 1);
  });
}

function renderBridge(m) {
  const bridge = m.bridge[ui.basis];
  const story = bridgeStory(m, ui.basis);
  const from = ui.basis === 'same' ? `${MONTH_SHORT[m.prevMonth.month]} 1–${m.eqDay}` : m.prevMonth.short;
  const to = `${MONTH_SHORT[m.month.month]} 1–${m.elapsed}`;
  const host = byId('bridge-chart');
  setHTML(byId('cat-verdict'), story);
  byId('cat-meta').textContent = `${from} → ${to}`;
  host.hidden = !bridge.steps.length;
  host.style.height = `${34 + bridge.steps.length * BRIDGE_ROW}px`;
  if (!host.hidden) plot('bridge-chart', bridgeChart, { bridge, from, to }, speak(story));
}

export function bindCategories() {
  byId('cat-body').addEventListener('click', e => {
    const th = e.target.closest('th.sortable');
    if (!th) return;
    const k = th.dataset.k;
    if (ui.catSort === k) setState({ catDir: -ui.catDir }, 'cat-sort');
    else setState({ catSort: k, catDir: k === 'name' ? 1 : -1 }, 'cat-sort');
  });

  const f = byId('cat-filter');
  f.addEventListener('input', e => setState({ catFilter: e.target.value }, 'cat-filter'));

  byId('movers-toggle').addEventListener('click', () => {
    setState({ moversOnly: !ui.moversOnly }, 'movers');
    byId('movers-toggle').classList.toggle('active', ui.moversOnly);
  });
  byId('movers-toggle').classList.toggle('active', ui.moversOnly);
}
