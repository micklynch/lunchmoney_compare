// One tooltip for the whole page, shared by the charts and the calendar.

let el = null;

export function showTip(html, x, y) {
  if (!el) {
    el = document.createElement('div');
    el.className = 'cal-tip';
    document.body.appendChild(el);
    addEventListener('scroll', hideTip, { passive: true, capture: true });
  }
  el.innerHTML = html;
  el.hidden = false;
  const { offsetWidth: w, offsetHeight: h } = el;
  el.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) + 'px';
  el.style.top = (y - h - 10 < 8 ? y + 16 : y - h - 10) + 'px';
}

export function hideTip() {
  if (el) el.hidden = true;
}
