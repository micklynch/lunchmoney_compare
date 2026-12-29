// Chart layer — hand-drawn SVG, no chart library.
//
// • Every mark is styled by a CSS class that reads the design tokens, so a theme
//   flip needs no redraw and there is one source of truth for colour.
// • One thing per chart wears the accent; everything else is grey context.
// • Lines are labelled where they end instead of in a legend.
// • `plot()` redraws on resize at the real pixel width, so type never stretches,
//   and adds hover, touch and arrow-key readouts from the `hits` a builder returns.

import { compactMoney, money, signedMoney, signedCompactMoney, pct } from './format.js';
import { clamp, esc } from './util.js';
import { showTip, hideTip } from '../ui/tip.js';

/* ── registry ──────────────────────────────────────────────── */

const plots = new Map(); // id -> { host, build, data, hits, width }
let resizer = null;

/**
 * Draw (or redraw) a chart into the element `id`.
 * @param {string} id
 * @param {(data, w, h) => {svg: string, hits?: Array}} build
 * @param {any} data
 * @param {string} label  the takeaway, read out by screen readers
 */
export function plot(id, build, data, label = '') {
  const host = document.getElementById(id);
  if (!host) return;
  let p = plots.get(id);
  if (!p || p.host !== host) {
    p = { host };
    plots.set(id, p);
    bindReadout(p);
    if (typeof ResizeObserver !== 'undefined') {
      resizer ||= new ResizeObserver(entries => {
        for (const e of entries) {
          const hit = plots.get(e.target.id);
          if (hit && Math.abs(hit.host.clientWidth - hit.width) > 1) draw(hit);
        }
      });
      resizer.observe(host);
    }
  }
  p.build = build;
  p.data = data;
  host.setAttribute('role', 'img');
  host.setAttribute('aria-label', label);
  draw(p);
}

function draw(p) {
  p.width = p.host.clientWidth;
  const w = p.width || 900; // 0 when hidden or in jsdom
  const h = p.host.clientHeight || 300;
  const { svg, hits = [] } = p.build(p.data, w, h);
  p.hits = hits;
  p.at = -1;
  p.host.tabIndex = hits.length ? 0 : -1;
  p.host.innerHTML = `<svg class="viz" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${svg}<g class="v-hover"></g></svg>`;
}

/** hits: [{ x0, x1, y0?, y1?, html, tipX, tipY, dots?: [{x, y, cls}], rule?: x }] */
function bindReadout(p) {
  const { host } = p;
  const show = i => {
    const hit = p.hits[i];
    const g = host.querySelector('.v-hover');
    if (!hit || !g) return clear();
    p.at = i;
    g.innerHTML =
      (hit.rule != null ? `<line class="v-cursor" x1="${hit.rule}" x2="${hit.rule}" y1="${hit.top}" y2="${hit.bottom}"/>` : '') +
      (hit.dots || []).map(d => `<circle class="v-dot ${d.cls}" cx="${f(d.x)}" cy="${f(d.y)}" r="4"/>`).join('');
    const box = host.getBoundingClientRect();
    showTip(hit.html, box.left + hit.tipX, box.top + hit.tipY);
  };
  const clear = () => {
    p.at = -1;
    const g = host.querySelector('.v-hover');
    if (g) g.innerHTML = '';
    hideTip();
  };
  const locate = e => {
    const box = host.getBoundingClientRect();
    const x = e.clientX - box.left;
    const y = e.clientY - box.top;
    const i = (p.hits || []).findIndex(k => x >= k.x0 && x < k.x1 && (k.y0 == null || (y >= k.y0 && y < k.y1)));
    if (i < 0) clear();
    else if (i !== p.at) show(i);
  };
  host.addEventListener('pointermove', locate);
  host.addEventListener('pointerdown', locate);
  host.addEventListener('pointerleave', clear);
  host.addEventListener('blur', clear);
  host.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || !p.hits.length) return;
    e.preventDefault();
    show(p.at < 0 ? (step > 0 ? 0 : p.hits.length - 1) : clamp(p.at + step, 0, p.hits.length - 1));
  });
}

/* ── small helpers ─────────────────────────────────────────── */

const f = n => n.toFixed(1);
const scale = (d0, d1, r0, r1) => v => r0 + ((v - d0) / (d1 - d0 || 1)) * (r1 - r0);
const path = pts => pts.map((p, i) => (i ? 'L' : 'M') + f(p[0]) + ' ' + f(p[1])).join('');

function text(x, y, str, { cls = '', anchor = 'start' } = {}) {
  return `<text class="v-txt ${cls}" x="${f(x)}" y="${f(y)}" text-anchor="${anchor}">${esc(str)}</text>`;
}

/** Round axis ticks covering [lo, hi]. */
export function ticks(lo, hi, n = 5) {
  const raw = (hi - lo) / n || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= raw);
  const out = [];
  for (let i = Math.ceil(lo / step); i * step <= hi + step * 1e-6; i++) out.push(i * step);
  return out;
}

/** Push labels apart vertically so none overlap, keeping their order. */
export function spread(labels, gap, lo, hi) {
  const s = [...labels].sort((a, b) => a.y - b.y);
  for (let i = 0; i < s.length; i++) s[i].y = Math.max(s[i].y, i ? s[i - 1].y + gap : lo);
  for (let i = s.length - 1; i >= 0; i--) s[i].y = Math.min(s[i].y, i < s.length - 1 ? s[i + 1].y - gap : hi);
  return s;
}

const yGrid = (ts, y, x0, x1, fmt) => ts.map(t =>
  `<line class="v-grid" x1="${x0}" x2="${x1}" y1="${f(y(t))}" y2="${f(y(t))}"/>` +
  text(x0 - 7, y(t) + 3.5, fmt(t), { anchor: 'end' })).join('');

/** Value of a sorted [{x, y}] series at x, linearly interpolated. */
function valueAt(points, x) {
  if (!points.length) return 0;
  if (x <= points[0].x) return points[0].y;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (b.x >= x) return a.y + (b.y - a.y) * ((x - a.x) / (b.x - a.x || 1));
  }
  return points[points.length - 1].y;
}

/**
 * Fill between two pixel polylines that share x positions, split wherever they
 * cross: `over` where a is above b on screen, `under` where it is below.
 */
export function ribbon(a, b, over, under) {
  let out = '';
  let poly = [[...a[0]], [...b[0]]];
  let sign = Math.sign(b[0][1] - a[0][1]);
  const flush = () => {
    if (sign && poly.length > 2) out += `<path class="${sign > 0 ? over : under}" d="${path(poly)}Z"/>`;
  };
  for (let i = 1; i < a.length; i++) {
    const s = Math.sign(b[i][1] - a[i][1]);
    if (sign && s && s !== sign) {
      const g0 = b[i - 1][1] - a[i - 1][1];
      const g1 = b[i][1] - a[i][1];
      const k = g0 / (g0 - g1);
      const c = [a[i - 1][0] + (a[i][0] - a[i - 1][0]) * k, a[i - 1][1] + (a[i][1] - a[i - 1][1]) * k];
      poly.splice(poly.length / 2, 0, c, c);
      flush();
      poly = [c, c];
    }
    if (s) sign = s;
    poly.splice(poly.length / 2, 0, [...a[i]], [...b[i]]);
  }
  flush();
  return out;
}

/* ── pace: this month against last month, earlier months behind ── */

export function paceChart(m, w, h) {
  const narrow = w < 560;
  const L = 46, R = narrow ? 74 : 124, T = 30, B = 24;
  const x1 = w - R, y1 = h - B;
  const last = m.month.days;
  const past = m.pastMonths.filter(p => !p.isPrev);
  const ahead = m.future.length ? m.future : m.remainingDays > 0
    ? [{ x: m.elapsed, y: m.total }, { x: last, y: m.projection }] : [];
  const finish = ahead.length ? ahead[ahead.length - 1].y : m.total;

  // Earlier months may run off the top: they are context, and one expensive
  // month must not flatten the comparison this chart exists for. The same goes for
  // an early run-rate, which a mortgage on the 1st can send into five figures.
  const usual = m.typicalFinish ?? finish;
  const core = Math.max(m.prevTotal, m.total, m.future.length ? finish : Math.min(finish, usual * 1.25), 1);
  const top = Math.min(core * 1.3, Math.max(core * 1.06, ...past.map(p => p.total)));
  const x = scale(1, last, L, x1);
  const y = scale(0, top, y1, T);
  const xy = p => [x(clamp(p.x, 1, last)), y(p.y)];

  const cur = m.currentPoints;
  const priorAt = d => valueAt(m.priorNormalized, d);
  const less = m.delta <= 0;
  const tx = x(m.elapsed);

  let s = `<defs><clipPath id="pace-clip"><rect x="${L}" y="${T}" width="${f(x1 - L)}" height="${f(y1 - T)}"/></clipPath></defs>`;
  s += yGrid(ticks(0, top, 5), y, L, x1, compactMoney);
  const every = narrow ? 7 : 4;
  for (let d = 1; d <= last; d += every) s += text(x(d), h - 7, String(d), { anchor: 'middle' });

  s += `<g clip-path="url(#pace-clip)">` + past.map(p => `<path class="v-past" d="${path(p.points.map(xy))}"/>`).join('') + '</g>';
  if (cur.length > 1 && m.prevTotal > 0) {
    s += ribbon(cur.map(xy), cur.map(p => [x(p.x), y(priorAt(p.x))]), 'v-fill-bad', 'v-fill-good');
  }
  s += `<path class="v-prior" d="${path(m.priorNormalized.map(xy))}"/>`;
  if (ahead.length) s += `<g clip-path="url(#pace-clip)"><path class="v-proj" d="${path(ahead.map(xy))}"/></g>`;
  s += `<path class="v-cur" d="${path(cur.map(xy))}"/>`;

  // today: the rule, both positions, and the gap in words
  s += `<line class="v-today" x1="${f(tx)}" x2="${f(tx)}" y1="${T - 6}" y2="${y1}"/>`;
  s += `<circle class="v-dot prior" cx="${f(tx)}" cy="${f(y(m.prevSameTotal))}" r="4"/>`;
  s += `<circle class="v-dot cur" cx="${f(tx)}" cy="${f(y(m.total))}" r="5"/>`;
  const gap = `${m.isToday ? 'today' : 'day ' + m.elapsed} · ${money(Math.abs(m.delta))} ${less ? 'less' : 'more'}`;
  const half = gap.length * 3.4;
  s += text(clamp(tx, L + half, w - half - 2), T - 13, gap, { cls: less ? 'good strong' : 'bad strong', anchor: 'middle' });

  // name the lines where they end
  const ends = [{ y: y(m.prevTotal), cls: '', name: m.prevMonth.name, v: m.prevTotal }];
  if (ahead.length) ends.push({ y: y(finish), cls: 'proj', name: m.future.length ? 'actual' : 'at this rate', v: finish });
  else ends.push({ y: y(m.total), cls: 'cur', name: m.month.name, v: m.total });
  for (const e of spread(ends, narrow ? 28 : 15, T + 4, y1 - 4)) {
    s += narrow
      ? text(x1 + 7, e.y - 2, e.name, { cls: e.cls }) + text(x1 + 7, e.y + 10, compactMoney(e.v), { cls: 'strong ' + e.cls })
      : text(x1 + 8, e.y + 3.5, `${e.name} ${compactMoney(e.v)}`, { cls: 'strong ' + e.cls });
  }

  const step = (x1 - L) / (last - 1);
  const hits = Array.from({ length: last }, (_, i) => {
    const d = i + 1;
    const now = d <= m.elapsed ? m.currentSeries[i] : valueAt(ahead, d);
    const was = priorAt(d);
    const px = x(d);
    return {
      x0: px - step / 2, x1: px + step / 2, rule: f(px), top: T, bottom: y1, tipX: px, tipY: Math.max(T, Math.min(y(now), y(was))),
      dots: [{ x: px, y: y(was), cls: 'prior' }, { x: px, y: y(now), cls: d <= m.elapsed ? 'cur' : 'proj' }].filter(k => k.y >= T - 1),
      html: `<b>day ${d}</b>
        <span>${esc(m.month.name)}${d <= m.elapsed ? '' : m.future.length ? ' (actual)' : ' at this rate'} ${money(now)}</span>
        <span>${esc(m.prevMonth.name)} ${money(was)}</span>
        <span class="tone-${now <= was ? 'good' : 'bad'}">${signedMoney(now - was)}</span>`,
    };
  });
  return { svg: s, hits };
}

/* ── strip plot: every recent month at this point ──────────── */

export function pointStrip(m, w, h) {
  const all = m.pastMonths.length ? m.pastMonths : [{ short: m.prevMonth.name, isPrev: true, atPoint: m.prevSameTotal }];
  const vals = [...all.map(p => p.atPoint), m.total];
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const x = hi > lo ? scale(lo, hi, 7, w - 7) : () => w / 2;
  const y = h / 2;
  const dot = (v, cls, r) => `<circle class="v-dot ${cls}" cx="${f(x(v))}" cy="${y}" r="${r}"/>`;
  const s = `<line class="v-axis" x1="0" x2="${w}" y1="${y}" y2="${y}"/>` +
    all.filter(p => !p.isPrev).map(p => dot(p.atPoint, 'past', 3.5)).join('') +
    dot(m.prevSameTotal, 'prior', 5.5) + dot(m.total, 'cur', 5.5);
  const marks = [...all.map(p => ({ v: p.atPoint, name: p.short })), { v: m.total, name: m.month.name }]
    .sort((a, b) => a.v - b.v);
  const hits = marks.map((k, i) => {
    const px = x(k.v);
    return {
      x0: i ? (x(marks[i - 1].v) + px) / 2 : 0,
      x1: i < marks.length - 1 ? (px + x(marks[i + 1].v)) / 2 : w + 1,
      tipX: px, tipY: y - 6,
      html: `<b>${esc(k.name)}</b><span>${money(k.v)} by this point</span>`,
    };
  });
  return { svg: s, hits };
}

/* ── savings rate by month ─────────────────────────────────── */

export function savingsChart({ rows, avgRate, avgMonths }, w, h) {
  const narrow = w < 560;
  const L = 42, R = narrow ? 8 : 104, T = 24, B = 24;
  const x1 = w - R, y1 = h - B;
  const val = r => (r.partial ? r.projRate : r.rate);
  // a month with almost no income can read −900%; pin it to the floor instead
  const FLOOR = -50;
  const seen = rows.map(val).filter(v => v != null).map(v => Math.max(v, FLOOR));
  const lo = Math.min(0, ...seen), hi = Math.max(10, avgRate || 0, ...seen);
  const y = scale(lo < 0 ? lo * 1.12 : 0, hi * 1.1, y1, T);
  const band = (x1 - L) / rows.length;
  const bw = Math.min(46, band * 0.66);

  let s = yGrid(ticks(lo, hi, 4), y, L, x1, v => pct(v, 0));
  let label = '';
  const hits = [];
  const skip = Math.ceil((narrow ? 30 : 44) / band);
  rows.forEach((r, i) => {
    const cx = L + band * (i + 0.5);
    const raw = val(r);
    const v = raw == null ? null : Math.max(raw, FLOOR);
    if (v != null) {
      const a = Math.min(y(v), y(0));
      const hgt = Math.max(1.5, Math.abs(y(v) - y(0)));
      const cls = v < 0 ? 'neg' : r.partial ? 'cur' : 'past';
      s += `<rect class="v-bar ${cls}" x="${f(cx - bw / 2)}" y="${f(a)}" width="${f(bw)}" height="${f(hgt)}" rx="${Math.min(3, bw / 4)}"/>`;
      if (r.partial) label = text(cx, v < 0 ? y(v) + 13 : a - 7, pct(raw, 0), { cls: 'strong cur halo', anchor: 'middle' });
    }
    if ((rows.length - 1 - i) % skip === 0) {
      s += text(cx, h - 7, skip > 1 || rows.length > 14 ? r.short : r.short.split(' ')[0], { cls: r.partial ? 'strong' : '', anchor: 'middle' });
    }
    const inc = r.partial ? r.projIncome : r.income;
    const sp = r.partial ? r.projSpending : r.spending;
    hits.push({
      x0: cx - band / 2, x1: cx + band / 2, tipX: cx, tipY: v == null ? y(0) : Math.min(y(v), y(0)),
      html: `<b>${esc(r.full)}${r.partial ? ' (projected)' : ''}</b>
        <span>${raw == null ? 'no income recorded' : `saved ${pct(raw, 1)}`}</span>
        <span class="dim">${money(inc)} in, ${money(sp)} out</span>`,
    });
  });
  if (avgRate != null) {
    const ay = y(Math.max(avgRate, FLOOR));
    s += `<line class="v-ref" x1="${L}" x2="${x1}" y1="${f(ay)}" y2="${f(ay)}"/>`;
    s += narrow
      ? text(L + 2, T - 11, `line: ${avgMonths}-month average ${pct(avgRate, 0)}`)
      : text(x1 + 8, ay + 3.5, `${avgMonths}-mo avg ${pct(avgRate, 0)}`, { cls: 'strong' });
  }
  return { svg: s + label, hits };
}

/* ── bridge: which categories explain the change ───────────── */

export const BRIDGE_ROW = 30;

export function bridgeChart({ bridge, from, to }, w) {
  const { start, end, steps } = bridge;
  const narrow = w < 560;
  const L = narrow ? 104 : 168, R = narrow ? 62 : 84, T = 34;
  const h = T + steps.length * BRIDGE_ROW;
  const xs = [start, end, ...steps.map(d => d.to)];
  const lo = Math.min(...xs), hi = Math.max(...xs);
  const x = scale(lo, hi === lo ? lo + 1 : hi, L + 4, w - R);
  const chars = narrow ? 14 : 24;
  const cut = t => (t.length > chars ? t.slice(0, chars - 1) + '…' : t);

  let s = '';
  const hits = [];
  s += `<line class="v-from" x1="${f(x(start))}" x2="${f(x(start))}" y1="${T - 8}" y2="${h}"/>`;
  s += `<line class="v-to" x1="${f(x(end))}" x2="${f(x(end))}" y1="${T - 8}" y2="${h}"/>`;

  // the two totals, side by side above their rules: whichever sits left is right-aligned if there is room
  const fmt = narrow ? compactMoney : money;
  const caps = [{ v: start, t: `${from} ${fmt(start)}`, cls: 'strong' }, { v: end, t: `${to} ${fmt(end)}`, cls: 'strong cur' }]
    .sort((a, b) => a.v - b.v);
  const cw = t => t.length * 6.6;
  let xa = clamp(x(caps[0].v) - cw(caps[0].t) / 2, 0, w - cw(caps[0].t) - cw(caps[1].t) - 14);
  let xb = clamp(x(caps[1].v) - cw(caps[1].t) / 2, xa + cw(caps[0].t) + 14, w - cw(caps[1].t));
  if (xb < xa + cw(caps[0].t) + 14) xb = xa + cw(caps[0].t) + 14;
  s += text(xa, T - 16, caps[0].t, { cls: caps[0].cls }) + text(xb, T - 16, caps[1].t, { cls: caps[1].cls });

  steps.forEach((d, i) => {
    const top = T + i * BRIDGE_ROW;
    const mid = top + BRIDGE_ROW / 2;
    const a = Math.min(x(d.from), x(d.to));
    const b = Math.max(x(d.from), x(d.to));
    const tone = d.delta > 0 ? 'bad' : 'good';
    if (i) s += `<line class="v-link" x1="${f(x(d.from))}" x2="${f(x(d.from))}" y1="${top - 8}" y2="${top + 8}"/>`;
    s += `<rect class="v-bar ${d.isRest ? 'rest' : tone}" x="${f(a)}" y="${mid - 7}" width="${f(Math.max(2, b - a))}" height="14" rx="2"/>`;
    s += text(L - 10, mid + 4, cut(d.name), { cls: d.isRest ? '' : 'name', anchor: 'end' });
    s += text(b + 8, mid + 4, signedCompactMoney(d.delta), { cls: `halo strong ${d.isRest ? '' : tone}` });
    hits.push({
      x0: 0, x1: w, y0: top, y1: top + BRIDGE_ROW, tipX: (a + b) / 2, tipY: mid - 8,
      html: `<b>${esc(d.name)}</b><span class="tone-${tone}">${signedMoney(d.delta)}</span>`,
    });
  });
  return { svg: s, hits };
}

/* ── trend: earned against spent, the gap is what was saved ── */

export function trendChart(rows, w, h) {
  const narrow = w < 560;
  const L = 46, R = narrow ? 62 : 118, T = 18, B = 24;
  const x1 = w - R, y1 = h - B;
  const pts = rows.map(r => ({
    r,
    inc: r.partial ? r.projIncome : r.income,
    sp: r.partial ? r.projSpending : r.spending,
  }));
  const top = Math.max(1, ...pts.map(p => Math.max(p.inc, p.sp))) * 1.08;
  const x = pts.length > 1 ? scale(0, pts.length - 1, L + 8, x1 - 4) : () => (L + x1) / 2;
  const y = scale(0, top, y1, T);
  const inc = pts.map((p, i) => [x(i), y(p.inc)]);
  const sp = pts.map((p, i) => [x(i), y(p.sp)]);

  let s = yGrid(ticks(0, top, 4), y, L, x1, compactMoney);
  if (pts.length > 1) {
    s += ribbon(inc, sp, 'v-fill-good', 'v-fill-bad');
    const n = pts.length - 1;
    const solid = pts[n].r.partial ? n : n + 1;
    if (solid > 1) s += `<path class="v-income" d="${path(inc.slice(0, solid))}"/><path class="v-cur" d="${path(sp.slice(0, solid))}"/>`;
    if (solid === n) s += `<path class="v-income dash" d="${path(inc.slice(n - 1))}"/><path class="v-cur dash" d="${path(sp.slice(n - 1))}"/>`;
  }
  const n = pts.length - 1;
  s += `<circle class="v-dot income" cx="${f(inc[n][0])}" cy="${f(inc[n][1])}" r="4"/><circle class="v-dot cur" cx="${f(sp[n][0])}" cy="${f(sp[n][1])}" r="4"/>`;
  const ends = [{ y: inc[n][1], t: 'earned', v: pts[n].inc, cls: 'income' }, { y: sp[n][1], t: 'spent', v: pts[n].sp, cls: 'cur' }];
  for (const e of spread(ends, narrow ? 28 : 15, T, y1 - 4)) {
    s += narrow
      ? text(x1 + 8, e.y - 2, e.t, { cls: e.cls }) + text(x1 + 8, e.y + 10, compactMoney(e.v), { cls: 'strong ' + e.cls })
      : text(x1 + 9, e.y + 3.5, `${e.t} ${compactMoney(e.v)}`, { cls: 'strong ' + e.cls });
  }
  const band = pts.length > 1 ? x(1) - x(0) : x1 - L;
  const skip = Math.ceil(46 / band);
  const hits = pts.map((p, i) => {
    if ((n - i) % skip === 0) s += text(x(i), h - 7, p.r.short, { anchor: 'middle' });
    const net = p.inc - p.sp;
    return {
      x0: x(i) - band / 2, x1: x(i) + band / 2, rule: f(x(i)), top: T, bottom: y1, tipX: x(i), tipY: Math.min(inc[i][1], sp[i][1]),
      dots: [{ x: x(i), y: inc[i][1], cls: 'income' }, { x: x(i), y: sp[i][1], cls: 'cur' }],
      html: `<b>${esc(p.r.full)}${p.r.partial ? ' (projected)' : ''}</b>
        <span>earned ${money(p.inc)}</span><span>spent ${money(p.sp)}</span>
        <span class="tone-${net >= 0 ? 'good' : 'bad'}">${net >= 0 ? 'saved' : 'overspent'} ${money(Math.abs(net))}</span>`,
    };
  });
  return { svg: s, hits };
}

/* ── net worth ─────────────────────────────────────────────── */

export function netWorthChart(nw, w, h) {
  const L = 52, R = 58, T = 16, B = 24;
  const x1 = w - R, y1 = h - B;
  const n = nw.values.length - 1;
  const span = nw.max - nw.min || Math.abs(nw.max) || 1;
  const lo = nw.min - span * 0.08, hi = nw.max + span * 0.08;
  const x = n > 0 ? scale(0, n, L + 4, x1) : () => (L + x1) / 2;
  const y = scale(lo, hi, y1, T);
  const pts = nw.values.map((v, i) => [x(i), y(v)]);
  let s = yGrid(ticks(lo, hi, 4), y, L, x1, compactMoney);
  if (n > 0) s += `<path class="v-income" d="${path(pts)}"/>`;
  s += `<circle class="v-dot income" cx="${f(pts[n][0])}" cy="${f(pts[n][1])}" r="4"/>`;
  s += text(x1 + 9, pts[n][1] + 3.5, compactMoney(nw.current), { cls: 'strong income' });
  const band = n > 0 ? x(1) - x(0) : x1 - L;
  const skip = Math.ceil(54 / band);
  const hits = nw.values.map((v, i) => {
    if ((n - i) % skip === 0) s += text(x(i), h - 7, nw.labels[i], { anchor: 'middle' });
    return {
      x0: x(i) - band / 2, x1: x(i) + band / 2, rule: f(x(i)), top: T, bottom: y1, tipX: x(i), tipY: y(v),
      dots: [{ x: x(i), y: y(v), cls: 'income' }],
      html: `<b>${esc(nw.labels[i])}</b><span>${money(v)}</span>`,
    };
  });
  return { svg: s, hits };
}
