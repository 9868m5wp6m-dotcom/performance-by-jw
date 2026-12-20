// Dependency-free SVG charts (line, bar, scatter) following the project's dataviz rules:
// one y-axis, thin 2px lines, ≥8px markers, 4px rounded bar ends anchored to the baseline,
// 2px gaps, recessive grid, legend for ≥2 series, hover/keyboard tooltips and a table view.
// Missing values are never drawn as zero: series contain only observed points.
import { escapeHtml } from '../core/util.js';
import { raw } from './dom.js';

const SLOTS = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)'];
const registry = new Map();
let seq = 0;

const dfShort = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit' });
const dfFull = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
const nf = (d) => new Intl.NumberFormat('de-DE', { maximumFractionDigits: d, minimumFractionDigits: 0 });

function defaultFormat(v) {
  const a = Math.abs(v);
  return nf(a >= 100 ? 0 : a >= 10 ? 1 : 2).format(v);
}

function niceTicks(min, max, count = 4) {
  if (min === max) { const pad = Math.abs(min) * 0.1 || 1; min -= pad; max += pad; }
  const span = max - min;
  const step0 = span / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const norm = step0 / mag;
  const step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return { lo, hi, ticks };
}

const xVal = (x) => (x instanceof Date ? x.getTime() : typeof x === 'string' && !Number.isNaN(Date.parse(x)) && /^\d{4}-/.test(x) ? Date.parse(x) : x);

/**
 * Registers a chart and returns the placeholder HTML (plus legend and table view).
 * spec: { type: 'line'|'bar'|'scatter', series:[{name, points:[{x,y,note?}], dashed?, slot?}],
 *         yFormat, xFormat, yUnit, xLabel, yLabel, height, zero, refLines:[{y,label}], ariaLabel, table:true }
 */
export function chart(spec) {
  const id = `c${++seq}`;
  const series = (spec.series || []).map((s, i) => ({ ...s, slot: s.slot ?? i, points: (s.points || []).filter((p) => Number.isFinite(p.y)) }));
  const full = { height: 200, table: true, ...spec, series, xTime: spec.xTime ?? series.some((s) => s.points.some((p) => p.x instanceof Date || typeof p.x === 'string')) };
  if (full.type === 'bar') full.xTime = false;
  registry.set(id, full);
  const total = series.reduce((a, s) => a + s.points.length, 0);
  if (!total) return raw(`<div class="chart-empty">${escapeHtml(spec.emptyText || 'Noch keine Datenpunkte für diese Darstellung.')}</div>`);
  const legend = series.length >= 2
    ? `<div class="chart-legend">${series.map((s) => `<span><i class="${full.type === 'scatter' ? 'dot' : ''}${s.dashed ? ' dash' : ''}" style="background:${SLOTS[s.slot % 3]};color:${SLOTS[s.slot % 3]}"></i>${escapeHtml(s.name)}</span>`).join('')}</div>`
    : '';
  const aria = escapeHtml(spec.ariaLabel || series.map((s) => s.name).join(', '));
  return raw(`${legend}<div class="chart" data-chart="${id}" role="img" aria-label="${aria}" style="min-height:${full.height}px"></div>${full.table ? tableView(full) : ''}`);
}

function fmtX(spec, x) {
  if (spec.xFormat) return spec.xFormat(x);
  if (spec.xTime) return dfFull.format(new Date(xVal(x)));
  return String(x);
}
function fmtY(spec, y) { return (spec.yFormat || defaultFormat)(y) + (spec.yUnit ? ` ${spec.yUnit}` : ''); }

function tableView(spec) {
  const xs = [...new Set(spec.series.flatMap((s) => s.points.map((p) => xVal(p.x))))];
  if (spec.type !== 'scatter') xs.sort((a, b) => (typeof a === 'number' && typeof b === 'number' ? a - b : 0));
  if (spec.type === 'scatter') {
    const s = spec.series[0];
    return `<details><summary>Tabelle anzeigen (${s.points.length} Paare)</summary><div class="table-wrap"><table><thead><tr><th>${escapeHtml(spec.pointLabel || 'Datum')}</th><th class="num">${escapeHtml(spec.xLabel || 'x')}</th><th class="num">${escapeHtml(spec.yLabel || 'y')}</th></tr></thead><tbody>${s.points.map((p) => `<tr><td>${escapeHtml(p.label || '')}</td><td class="num">${escapeHtml((spec.xFormat || defaultFormat)(p.x))}</td><td class="num">${escapeHtml((spec.yFormat || defaultFormat)(p.y))}</td></tr>`).join('')}</tbody></table></div></details>`;
  }
  const head = `<tr><th>${escapeHtml(spec.xHeader || (spec.xTime ? 'Datum' : ''))}</th>${spec.series.map((s) => `<th class="num">${escapeHtml(s.name)}</th>`).join('')}</tr>`;
  const rows = xs.map((x) => {
    const cells = spec.series.map((s) => {
      const p = s.points.find((q) => xVal(q.x) === x);
      return `<td class="num">${p ? escapeHtml(fmtY(spec, p.y)) : '—'}</td>`;
    }).join('');
    const sample = spec.series.flatMap((s) => s.points).find((q) => xVal(q.x) === x);
    return `<tr><td>${escapeHtml(fmtX(spec, sample.x))}</td>${cells}</tr>`;
  }).join('');
  return `<details><summary>Tabelle anzeigen</summary><div class="table-wrap"><table><thead>${head}</thead><tbody>${rows}</tbody></table></div></details>`;
}

// ---------- Rendering ----------
export function hydrateCharts(root = document) {
  for (const el of root.querySelectorAll('[data-chart]')) {
    if (el.dataset.hydrated) continue;
    const spec = registry.get(el.dataset.chart);
    if (!spec) continue;
    el.dataset.hydrated = '1';
    draw(el, spec);
    let lastW = el.clientWidth;
    const ro = new ResizeObserver(() => { if (Math.abs(el.clientWidth - lastW) > 4) { lastW = el.clientWidth; draw(el, spec); } });
    ro.observe(el);
  }
  // Drop specs of charts no longer in the document.
  for (const id of registry.keys()) if (!document.querySelector(`[data-chart="${id}"]`) && Number(id.slice(1)) < seq - 200) registry.delete(id);
}

function draw(el, spec) {
  const W = Math.max(260, el.clientWidth || 320);
  const H = spec.height;
  const all = spec.series.flatMap((s) => s.points);
  let yMin = Math.min(...all.map((p) => p.y));
  let yMax = Math.max(...all.map((p) => p.y));
  for (const r of spec.refLines || []) { yMin = Math.min(yMin, r.y); yMax = Math.max(yMax, r.y); }
  if (spec.type === 'bar' || spec.zero) { yMin = Math.min(0, yMin); yMax = Math.max(0, yMax); }
  const { lo, hi, ticks } = niceTicks(yMin, yMax, H < 160 ? 3 : 4);
  const yFmt = spec.yFormat || defaultFormat;
  const labelW = Math.max(...ticks.map((t) => yFmt(t).length)) * 6.2 + 10;
  const m = { l: Math.max(28, labelW), r: 12, t: 10, b: spec.xLabel ? 36 : 22 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const Y = (v) => m.t + ih - ((v - lo) / (hi - lo || 1)) * ih;

  let X; let xTicks = []; let bandW = 0; let cats = [];
  if (spec.type === 'bar') {
    cats = spec.series[0].points.map((p) => p.x);
    bandW = iw / Math.max(1, cats.length);
    X = (i) => m.l + bandW * i + bandW / 2;
    const every = Math.ceil(cats.length / Math.max(1, Math.floor(iw / 56)));
    xTicks = cats.map((c, i) => ({ pos: X(i), label: spec.xFormat ? spec.xFormat(c) : c instanceof Date ? dfShort.format(c) : String(c) })).filter((_, i) => i % every === 0);
  } else {
    const xs = all.map((p) => (spec.type === 'scatter' ? p.x : xVal(p.x)));
    let xMin = Math.min(...xs); let xMax = Math.max(...xs);
    if (spec.type === 'scatter') {
      const nt = niceTicks(xMin, xMax, 4);
      xMin = nt.lo; xMax = nt.hi;
      X = (v) => m.l + ((v - xMin) / (xMax - xMin || 1)) * iw;
      xTicks = nt.ticks.map((t) => ({ pos: X(t), label: (spec.xFormat || defaultFormat)(t) }));
    } else {
      if (xMin === xMax) { xMin -= 86400000; xMax += 86400000; }
      const pad = (xMax - xMin) * 0.02;
      xMin -= pad; xMax += pad;
      X = (v) => m.l + ((v - xMin) / (xMax - xMin || 1)) * iw;
      const n = Math.max(2, Math.min(6, Math.floor(iw / 70)));
      for (let i = 0; i < n; i++) {
        const v = xMin + pad + ((xMax - xMin - 2 * pad) * i) / (n - 1);
        // Eigenes Format hat Vorrang, auch auf der Zeitachse (z. B. Uhrzeiten innerhalb eines Tages).
        xTicks.push({ pos: X(v), label: spec.xFormat ? spec.xFormat(v) : spec.xTime ? dfShort.format(new Date(v)) : defaultFormat(v) });
      }
    }
  }

  const parts = [];
  parts.push(`<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" tabindex="0" aria-hidden="true">`);
  parts.push('<g class="axis">');
  for (const t of ticks) {
    const y = Y(t);
    parts.push(`<line class="${t === 0 ? 'baseline' : 'gridline'}" x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}"/>`);
    parts.push(`<text x="${m.l - 6}" y="${y + 3.5}" text-anchor="end">${escapeHtml(yFmt(t))}</text>`);
  }
  for (const t of xTicks) parts.push(`<text x="${t.pos}" y="${H - m.b + 15}" text-anchor="middle">${escapeHtml(t.label)}</text>`);
  if (spec.xLabel) parts.push(`<text x="${m.l + iw / 2}" y="${H - 4}" text-anchor="middle">${escapeHtml(spec.xLabel)}</text>`);
  if (spec.yLabel && spec.type === 'scatter') parts.push(`<text x="${m.l}" y="${m.t - 1}" text-anchor="start">${escapeHtml(spec.yLabel)}</text>`);
  parts.push('</g>');

  for (const r of spec.refLines || []) {
    const y = Y(r.y);
    parts.push(`<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="var(--text-secondary)" stroke-width="1" stroke-dasharray="4 4"/>`);
    if (r.label) parts.push(`<text x="${W - m.r}" y="${y - 4}" text-anchor="end" fill="var(--text-secondary)" font-size="10">${escapeHtml(r.label)}</text>`);
  }

  const hitPoints = []; // {px, py, x, values:[{series, p}]}
  if (spec.type === 'bar') {
    const s = spec.series[0];
    const color = SLOTS[s.slot % 3];
    const w = Math.max(2, Math.min(36, bandW - 2));
    const y0 = Y(0);
    s.points.forEach((p, i) => {
      const cx = X(i);
      const y = Y(p.y);
      const top = Math.min(y, y0); const h = Math.max(1, Math.abs(y0 - y));
      const r = Math.min(4, w / 2, h);
      const x0 = cx - w / 2;
      const d = p.y >= 0
        ? `M${x0},${y0} V${top + r} Q${x0},${top} ${x0 + r},${top} H${x0 + w - r} Q${x0 + w},${top} ${x0 + w},${top + r} V${y0} Z`
        : `M${x0},${y0} V${top + h - r} Q${x0},${top + h} ${x0 + r},${top + h} H${x0 + w - r} Q${x0 + w},${top + h} ${x0 + w},${top + h - r} V${y0} Z`;
      parts.push(`<path class="bar${p.y < 0 ? ' neg' : ''}" d="${d}" fill="${p.color || color}" data-i="${i}"/>`);
      hitPoints.push({ px: cx, py: y, x: p.x, values: [{ series: s, p }] });
    });
  } else if (spec.type === 'scatter') {
    const s = spec.series[0];
    for (const p of s.points) {
      const px = X(p.x); const py = Y(p.y);
      parts.push(`<circle class="pt" cx="${px}" cy="${py}" r="4.5" fill="${SLOTS[s.slot % 3]}" stroke="var(--surface-1)" stroke-width="2"/>`);
      hitPoints.push({ px, py, x: p.x, values: [{ series: s, p }] });
    }
    if (spec.trend && s.points.length >= 2) {
      const xs = s.points.map((p) => p.x); const ys = s.points.map((p) => p.y);
      const mx = xs.reduce((a, b) => a + b, 0) / xs.length; const my = ys.reduce((a, b) => a + b, 0) / ys.length;
      const sxy = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0); const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
      if (sxx > 0) {
        const b = sxy / sxx; const a0 = my - b * mx;
        const x1 = Math.min(...xs); const x2 = Math.max(...xs);
        parts.push(`<line x1="${X(x1)}" y1="${Y(a0 + b * x1)}" x2="${X(x2)}" y2="${Y(a0 + b * x2)}" stroke="var(--text-secondary)" stroke-width="1.5" stroke-dasharray="5 4"/>`);
      }
    }
  } else {
    const byX = new Map();
    spec.series.forEach((s) => {
      const color = SLOTS[s.slot % 3];
      const pts = s.points.map((p) => ({ p, px: X(xVal(p.x)), py: Y(p.y) })).sort((a, b) => a.px - b.px);
      if (pts.length > 1) {
        const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q.px.toFixed(1)},${q.py.toFixed(1)}`).join(' ');
        parts.push(`<path${s.dashed ? ' class="line-dashed" stroke-dasharray="6 4"' : ' class="line" pathLength="1"'} d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`);
      }
      const showDots = s.dots ?? (pts.length <= 32 || pts.length === 1);
      for (const q of pts) {
        if (showDots) parts.push(`<circle class="pt" cx="${q.px}" cy="${q.py}" r="4" fill="${color}" stroke="var(--surface-1)" stroke-width="2"/>`);
        const key = xVal(q.p.x);
        if (!byX.has(key)) byX.set(key, { px: q.px, py: q.py, x: q.p.x, values: [] });
        byX.get(key).values.push({ series: s, p: q.p, py: q.py });
      }
    });
    hitPoints.push(...[...byX.values()].sort((a, b) => a.px - b.px));
  }
  parts.push(`<line class="crosshair" x1="0" x2="0" y1="${m.t}" y2="${m.t + ih}" stroke="var(--text-secondary)" stroke-width="1" visibility="hidden"/>`);
  parts.push('<g class="hover-dots"></g>');
  parts.push('</svg><div class="tooltip" hidden></div>');
  el.innerHTML = parts.join('');
  bindHover(el, spec, hitPoints, { top: m.t, ih });
}

function bindHover(el, spec, hits, frame) {
  const svg = el.querySelector('svg');
  const tip = el.querySelector('.tooltip');
  const cross = svg.querySelector('.crosshair');
  const dots = svg.querySelector('.hover-dots');
  if (!hits.length) return;
  let active = -1;
  const show = (i) => {
    active = i;
    const h = hits[i];
    const rows = h.values.map(({ series, p }) => {
      const name = spec.series.length > 1 ? `<span style="color:var(--text-secondary)">${escapeHtml(series.name)}: </span>` : '';
      return `<div>${name}${escapeHtml(fmtY(spec, p.y))}${p.note ? ` <span style="color:var(--text-secondary)">· ${escapeHtml(p.note)}</span>` : ''}</div>`;
    }).join('');
    const title = spec.type === 'scatter' ? (h.values[0].p.label || '') : fmtX(spec, h.x);
    const xline = spec.type === 'scatter' ? `<div style="color:var(--text-secondary)">${escapeHtml(spec.xLabel || 'x')}: ${escapeHtml((spec.xFormat || defaultFormat)(h.x))}</div>` : '';
    tip.innerHTML = `<b>${escapeHtml(title)}</b>${xline}${rows}`;
    tip.hidden = false;
    const scale = svg.getBoundingClientRect().width / svg.viewBox.baseVal.width || 1;
    const left = Math.min(Math.max(h.px * scale, 70), el.clientWidth - 70);
    tip.style.left = `${left}px`;
    tip.style.top = `${Math.max(frame.top, Math.min(...h.values.map((v) => v.py ?? h.py))) * scale}px`;
    if (spec.type === 'line') {
      cross.setAttribute('x1', h.px); cross.setAttribute('x2', h.px); cross.setAttribute('visibility', 'visible');
      dots.innerHTML = h.values.map((v) => `<circle cx="${h.px}" cy="${v.py}" r="5.5" fill="${SLOTS[v.series.slot % 3]}" stroke="var(--surface-1)" stroke-width="2"/>`).join('');
    } else if (spec.type === 'scatter') {
      dots.innerHTML = `<circle cx="${h.px}" cy="${h.py}" r="7" fill="none" stroke="var(--text-primary)" stroke-width="1.5"/>`;
    } else {
      svg.querySelectorAll('path[data-i]').forEach((p) => p.setAttribute('opacity', Number(p.dataset.i) === i ? '1' : '0.55'));
    }
  };
  const hide = () => {
    active = -1; tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dots.innerHTML = '';
    svg.querySelectorAll('path[data-i]').forEach((p) => p.removeAttribute('opacity'));
  };
  const nearest = (evt) => {
    const rect = svg.getBoundingClientRect();
    const scale = svg.viewBox.baseVal.width / rect.width;
    const x = (evt.clientX - rect.left) * scale; const y = (evt.clientY - rect.top) * scale;
    let best = -1; let bd = Infinity;
    hits.forEach((h, i) => {
      const d = spec.type === 'scatter' ? Math.hypot(h.px - x, h.py - y) : Math.abs(h.px - x);
      if (d < bd) { bd = d; best = i; }
    });
    if (spec.type === 'scatter' && bd > 28) return -1;
    return best;
  };
  svg.addEventListener('pointermove', (e) => { const i = nearest(e); if (i < 0) hide(); else if (i !== active) show(i); });
  svg.addEventListener('pointerdown', (e) => { const i = nearest(e); if (i >= 0) show(i); });
  svg.addEventListener('pointerleave', hide);
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = active < 0 ? (e.key === 'ArrowRight' ? 0 : hits.length - 1) : Math.max(0, Math.min(hits.length - 1, active + (e.key === 'ArrowRight' ? 1 : -1)));
      show(next);
    } else if (e.key === 'Escape') hide();
  });
}

/** Horizontal progress bar with text label (no color-only meaning). */
export function progress(label, valueText, percent, { color = null } = {}) {
  const p = Number.isFinite(percent) ? Math.max(0, Math.min(100, percent)) : 0;
  return raw(`<div><div class="progress-label"><span>${escapeHtml(label)}</span><span class="muted">${escapeHtml(valueText)}</span></div><div class="bar-inline" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(label)}"><span style="width:${p}%;${color ? `background:${color}` : ''}"></span></div></div>`);
}
