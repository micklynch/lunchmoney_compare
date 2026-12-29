// Tiny DOM toolkit: element helpers and a single shared rAF
// ticker for number animations (one loop for the whole page, not N loops).

import { esc, clamp, prefersReducedMotion } from '../lib/util.js';

export const $ = sel => document.querySelector(sel);
export const $$ = sel => Array.from(document.querySelectorAll(sel));
export const byId = id => document.getElementById(id);

/* ── number animation on one shared ticker ──────────────────── */

const animating = new Set();
let rafId = 0;

function tick(now) {
  rafId = 0;
  for (const rec of animating) {
    const p = clamp((now - rec.start) / rec.dur, 0, 1);
    const e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p); // easeOutExpo
    rec.el.textContent = rec.fmt(rec.from + (rec.to - rec.from) * e);
    if (p >= 1) {
      rec.el.textContent = rec.fmt(rec.to);
      animating.delete(rec);
    }
  }
  if (animating.size) rafId = requestAnimationFrame(tick);
}

/** Animate numeric text in `el` to `to`, formatted by `fmt`. */
export function setNum(el, to, fmt, dur = 800) {
  if (!el) return;
  const from = typeof el._val === 'number' && Number.isFinite(el._val) ? el._val : 0;
  el._val = to;
  if (prefersReducedMotion() || dur <= 0 || from === to) {
    el.textContent = fmt(to);
    return;
  }
  for (const rec of animating) if (rec.el === el) animating.delete(rec);
  animating.add({ el, from, to, fmt, start: performance.now(), dur });
  if (!rafId) rafId = requestAnimationFrame(tick);
}

export function stopNumAnimations() {
  animating.clear();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
}

/* ── element building ──────────────────────────────────────── */

export function setHTML(el, html) {
  if (el) el.innerHTML = html;
}

export { esc };
