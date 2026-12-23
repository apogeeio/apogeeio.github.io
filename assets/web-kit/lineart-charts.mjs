/**
 * editorial-web-kit · Unified Warm-Orange Line-Art Declarative SVG Chart Engine
 * Palette: #FFFFFF paper, #FAF8F5 ivory, #EFEAE3 sand, #FFAD87 soft orange,
 * #FF631F bright focal orange, #D4470C deep orange text, #F2B89B 40° hatch.
 * All 8 builders auto-rerender when `ew:langchange` fires and support hover +
 * click-to-lock tooltips with Escape or outside-click unlock.
 */

import { getLang } from './editorial-shell.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

export const LINEART = {
  paper: '#FFFFFF',
  ivory: '#FAF8F5',
  sand: '#EFEAE3',
  sandStroke: '#CFC5B9',
  stone: '#DDD3C7',
  ink: '#1C1917',
  inkBody: '#443E3A',
  orange: '#FF631F',
  orangeDeep: '#D4470C',
  orangeSoft: '#FFAD87',
  hatch: '#F2B89B',
  good: '#FF631F',
  bad: '#A89F96',
  band: 'rgba(28,25,23,.06)',
  ghost: 'rgba(28,25,23,.22)',
  grid: 'rgba(28,25,23,.12)',
  ref: 'rgba(28,25,23,.42)',
  label: 'rgba(28,25,23,.62)',
  sans: 'Georgia, "Source Serif 4", "Songti SC", "Noto Serif SC", "Source Han Serif SC", STSong, serif',
  mono: '"JetBrains Mono", ui-monospace, monospace',
};

const chartRegistry = [];
window.addEventListener('ew:langchange', () => {
  chartRegistry.forEach((fn) => fn());
});

export function registerChart(drawFn) {
  drawFn();
  chartRegistry.push(drawFn);
}

export function tText(val, lang = getLang()) {
  if (typeof val === 'function') return val(lang);
  if (val && typeof val === 'object' && ('en' in val || 'zh' in val)) {
    return lang === 'zh' ? (val.zh ?? val.en) : (val.en ?? val.zh);
  }
  return val == null ? '' : String(val);
}

export function svgEl(tag, attrs = null, parent = null) {
  const n = document.createElementNS(SVG_NS, tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v;
      else n.setAttribute(k, String(v));
    }
  }
  if (parent) parent.appendChild(n);
  return n;
}

export function clearSvg(svg, w = 1920, h = 1080) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  svgEl('rect', { width: w, height: h, fill: LINEART.paper }, svg);
}

export function addHatchPattern(svg, id, { color = LINEART.hatch, size = 6.6, strokeWidth = 1.4 } = {}) {
  const defs = svgEl('defs', null, svg);
  const pat = svgEl('pattern', {
    id,
    patternUnits: 'userSpaceOnUse',
    width: size,
    height: size,
    patternTransform: 'rotate(40)',
  }, defs);
  svgEl('rect', { width: size, height: size, fill: LINEART.paper }, pat);
  svgEl('line', { x1: 0, y1: 0, x2: 0, y2: size, stroke: color, 'stroke-width': strokeWidth }, pat);
}

export function monoLabel(attrs, parent) {
  return svgEl('text', Object.assign({
    'font-family': LINEART.mono,
    'font-size': 21,
    'font-weight': 500,
    'letter-spacing': '0.06em',
    fill: LINEART.label,
  }, attrs), parent);
}

export function createTip(figEl) {
  let tip = figEl.querySelector('.ew-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'ew-tip';
    figEl.appendChild(tip);
  }
  let locked = false;

  function place(ev) {
    const r = figEl.getBoundingClientRect();
    const px = ev.clientX - r.left;
    const py = ev.clientY - r.top;
    const maxL = Math.max(8, figEl.clientWidth - tip.offsetWidth - 10);
    tip.style.left = `${Math.min(Math.max(8, px + 16), maxL)}px`;
    tip.style.top = `${Math.max(8, py - tip.offsetHeight - 10)}px`;
  }
  function show(html, ev) {
    if (locked) return;
    tip.innerHTML = html;
    tip.classList.add('on');
    if (ev) place(ev);
  }
  function hide() {
    if (locked) return;
    tip.classList.remove('on');
  }
  function toggleLock(html, ev) {
    if (locked && tip.innerHTML === html) {
      locked = false;
      tip.classList.remove('locked', 'on');
      return;
    }
    locked = false;
    show(html, ev);
    locked = true;
    tip.classList.add('locked');
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && locked) {
      locked = false;
      tip.classList.remove('locked', 'on');
    }
  });
  document.addEventListener('click', (e) => {
    if (locked && !tip.contains(e.target)) {
      locked = false;
      tip.classList.remove('locked', 'on');
    }
  });
  return { show, hide, place, toggleLock };
}

export function bindHit(node, tip, htmlFn) {
  node.style.cursor = 'pointer';
  node.addEventListener('pointerenter', (ev) => tip.show(htmlFn(), ev));
  node.addEventListener('pointermove', (ev) => tip.place(ev));
  node.addEventListener('pointerleave', () => tip.hide());
  node.addEventListener('click', (ev) => {
    ev.stopPropagation();
    tip.toggleLock(htmlFn(), ev);
  });
}

/* ---------- 1. Grouped Vertical Bars ---------- */
export function renderGroupedBars(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    const L = 160, R = 1820, TOP = 260, BOT = 930;
    const Y = (v) => BOT - (v / spec.yMax) * (BOT - TOP);

    svgEl('text', {
      x: L, y: 112, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);

    const legY = 182;
    spec.legend.forEach((item) => {
      const lx = L + (item.offsetX || 0);
      svgEl('rect', {
        x: lx, y: legY - 17, width: 20, height: 20,
        fill: item.fill, stroke: item.stroke, 'stroke-width': 2,
      }, svgElNode);
      monoLabel({ x: lx + 32, y: legY, 'font-size': 21, text: tText(item.label, lang) }, svgElNode);
    });

    monoLabel({ x: L, y: TOP - 28, 'font-size': 21, text: tText(spec.yLabel, lang).toUpperCase() }, svgElNode);

    spec.yTicks.forEach((v) => {
      const y = Y(v);
      if (v > 0) svgEl('line', { x1: L, y1: y, x2: R, y2: y, stroke: LINEART.grid, 'stroke-width': 1.3 }, svgElNode);
      monoLabel({ x: L - 22, y: y + 8, 'text-anchor': 'end', 'font-size': 22, text: String(v) }, svgElNode);
    });
    svgEl('rect', { x: L, y: TOP, width: R - L, height: BOT - TOP, fill: 'none', stroke: LINEART.ghost, 'stroke-width': 1.3 }, svgElNode);

    const slot = (R - L) / spec.groups.length;
    const barW = spec.barWidth || 112;
    const gap = spec.barGap || 22;

    spec.groups.forEach((grp, i) => {
      const cx = L + slot * (i + 0.5);
      monoLabel({
        x: cx, y: BOT + 48, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 600,
        text: grp.label.toUpperCase(),
      }, svgElNode);

      grp.bars.forEach((b, j) => {
        const bx = j === 0 ? cx - barW - gap / 2 : cx + gap / 2;
        const bh = BOT - Y(b.value);
        const hit = b.value > 0
          ? svgEl('rect', {
            x: bx, y: BOT - bh, width: barW, height: bh,
            fill: b.fill, stroke: b.stroke, 'stroke-width': 2,
          }, svgElNode)
          : svgEl('rect', { x: bx, y: BOT - 40, width: barW, height: 40, fill: 'transparent' }, svgElNode);

        svgEl('rect', { x: bx + barW / 2 - 22, y: BOT - bh - 38, width: 44, height: 28, fill: LINEART.paper }, svgElNode);
        svgEl('text', {
          x: bx + barW / 2, y: BOT - bh - 14, 'text-anchor': 'middle',
          'font-family': LINEART.sans, 'font-size': 28, 'font-weight': 600,
          fill: b.textColor || LINEART.ink, text: String(b.value),
        }, svgElNode);

        bindHit(hit, tip, () => b.tip(lang));
      });
    });

    svgEl('line', { x1: L, y1: BOT, x2: R, y2: BOT, stroke: LINEART.ink, 'stroke-width': 2.2 }, svgElNode);
  });
}

/* ---------- 2. Step Frontier + Hatched Target Band ---------- */
export function renderStepFrontier(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  const hatchId = spec.hatchId || `ew-hatch-${Math.random().toString(36).slice(2, 7)}`;
  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    addHatchPattern(svgElNode, hatchId);
    const L = 175, R = 1825, TOP = 260, BOT = 930;
    const xMin = spec.xMin ?? 1;
    const xMax = spec.xMax;
    const yMin = spec.yMin;
    const yMax = spec.yMax;
    const X = (i) => L + ((i - xMin) / (xMax - xMin)) * (R - L);
    const Y = (v) => BOT - ((v - yMin) / (yMax - yMin)) * (BOT - TOP);

    svgEl('text', {
      x: L, y: 112, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);

    const legY = 182;
    spec.legend.forEach((item) => {
      const lx = L + (typeof item.offsetX === 'function' ? item.offsetX(lang) : (item.offsetX || 0));
      if (item.kind === 'hatch') {
        svgEl('rect', { x: lx, y: legY - 17, width: 30, height: 18, fill: `url(#${hatchId})`, stroke: LINEART.ghost, 'stroke-width': 1.2 }, svgElNode);
        svgEl('line', { x1: lx, y1: legY - 17, x2: lx + 30, y2: legY - 17, stroke: LINEART.ink, 'stroke-width': 1.6 }, svgElNode);
        monoLabel({ x: lx + 44, y: legY, 'font-size': 21, text: tText(item.label, lang).toUpperCase() }, svgElNode);
      } else {
        svgEl('line', { x1: lx, y1: legY - 8, x2: lx + 38, y2: legY - 8, stroke: item.color, 'stroke-width': item.width || 3.6 }, svgElNode);
        svgEl('circle', { cx: lx + 19, cy: legY - 8, r: 6, fill: item.color }, svgElNode);
        monoLabel({ x: lx + 50, y: legY, 'font-size': 21, text: tText(item.label, lang).toUpperCase() }, svgElNode);
      }
    });

    monoLabel({ x: L, y: TOP - 28, 'font-size': 21, text: tText(spec.yLabel, lang).toUpperCase() }, svgElNode);

    spec.yTicks.forEach((v) => {
      const y = Y(v);
      svgEl('line', { x1: L, y1: y, x2: R, y2: y, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      monoLabel({ x: L - 20, y: y + 8, 'text-anchor': 'end', 'font-size': 21, text: v.toFixed(2) }, svgElNode);
    });

    spec.xTicks.forEach((i) => {
      const x = X(i);
      if (i > xMin && i < xMax) {
        svgEl('line', { x1: x, y1: TOP, x2: x, y2: BOT, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      }
      monoLabel({ x, y: BOT + 42, 'text-anchor': 'middle', 'font-size': 21, text: String(i) }, svgElNode);
    });

    if (spec.target != null) {
      const yT = Y(spec.target);
      svgEl('rect', { x: L, y: yT, width: R - L, height: BOT - yT, fill: `url(#${hatchId})` }, svgElNode);
      svgEl('line', { x1: L, y1: yT, x2: R, y2: yT, stroke: LINEART.ink, 'stroke-width': 1.5 }, svgElNode);
      monoLabel({ x: L - 20, y: yT + 8, 'text-anchor': 'end', 'font-size': 21, text: spec.target.toFixed(2) }, svgElNode);
    }

    svgEl('rect', { x: L, y: TOP, width: R - L, height: BOT - TOP, fill: 'none', stroke: LINEART.ghost, 'stroke-width': 1.3 }, svgElNode);
    svgEl('line', { x1: L, y1: BOT, x2: R, y2: BOT, stroke: LINEART.ink, 'stroke-width': 2.2 }, svgElNode);
    monoLabel({ x: (L + R) / 2, y: BOT + 92, 'text-anchor': 'middle', 'font-size': 21, text: tText(spec.xLabel, lang).toUpperCase() }, svgElNode);

    spec.points.filter((p) => !p.highlight && !p.secondary).forEach((p) => {
      const c = svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 3.6, fill: LINEART.ghost }, svgElNode);
      bindHit(c, tip, () => p.tip(lang));
    });

    const stepPath = (arr) => {
      if (!arr.length) return '';
      let d = `M ${X(arr[0].x).toFixed(1)} ${Y(arr[0].y).toFixed(1)}`;
      for (let k = 1; k < arr.length; k++) d += ` H ${X(arr[k].x).toFixed(1)} V ${Y(arr[k].y).toFixed(1)}`;
      return `${d} H ${X(xMax).toFixed(1)}`;
    };

    spec.frontiers.forEach((f) => {
      svgEl('path', { d: stepPath(f.points), fill: 'none', stroke: f.color, 'stroke-width': f.width }, svgElNode);
      f.dots.forEach((p) => {
        const c = svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: f.radius, fill: f.color }, svgElNode);
        bindHit(c, tip, () => p.tip(lang));
      });
    });
  });
}

/* ---------- 3. Multi-Series Curves with Opacity Ramp ---------- */
export function renderMultiSeriesCurves(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    const L = 175, R = 1840, TOP = 266, BOT = 930;
    const X = (v) => L + ((v - spec.xMin) / (spec.xMax - spec.xMin)) * (R - L);
    const Y = (v) => BOT - ((v - spec.yMin) / (spec.yMax - spec.yMin)) * (BOT - TOP);

    svgEl('text', {
      x: L, y: 112, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);

    spec.legendRows.forEach((row) => {
      row.items.forEach((item, k) => {
        const x0 = L + k * (row.step || 345);
        const sg = svgEl('g', { opacity: item.opacity }, svgElNode);
        svgEl('line', { x1: x0, y1: row.y - 8, x2: x0 + 38, y2: row.y - 8, stroke: row.color, 'stroke-width': row.width }, sg);
        svgEl('circle', { cx: x0 + 19, cy: row.y - 8, r: 4.8, fill: row.color }, sg);
        monoLabel({ x: x0 + 50, y: row.y, 'font-size': 20, text: item.label }, svgElNode);
      });
    });

    monoLabel({ x: L, y: TOP - 26, 'font-size': 21, text: tText(spec.yLabel, lang).toUpperCase() }, svgElNode);

    spec.yTicks.forEach((v) => {
      const y = Y(v);
      if (v > spec.yMin) svgEl('line', { x1: L, y1: y, x2: R, y2: y, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      monoLabel({ x: L - 20, y: y + 8, 'text-anchor': 'end', 'font-size': 21, text: v.toFixed(2) }, svgElNode);
    });
    spec.xTicks.forEach((v) => {
      const x = X(v);
      svgEl('line', { x1: x, y1: TOP, x2: x, y2: BOT, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      monoLabel({ x, y: BOT + 42, 'text-anchor': 'middle', 'font-size': 21, text: spec.xTickFmt ? spec.xTickFmt(v) : String(v) }, svgElNode);
    });

    svgEl('rect', { x: L, y: TOP, width: R - L, height: BOT - TOP, fill: 'none', stroke: LINEART.ghost, 'stroke-width': 1.3 }, svgElNode);
    svgEl('line', { x1: L, y1: BOT, x2: R, y2: BOT, stroke: LINEART.ink, 'stroke-width': 2.2 }, svgElNode);
    monoLabel({ x: (L + R) / 2, y: BOT + 92, 'text-anchor': 'middle', 'font-size': 21, text: tText(spec.xLabel, lang).toUpperCase() }, svgElNode);

    spec.series.forEach((s) => {
      const g = svgEl('g', { opacity: s.opacity }, svgElNode);
      const d = s.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
      svgEl('path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.width }, g);
      s.points.forEach((p) => {
        const c = svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 5, fill: s.color }, g);
        bindHit(c, tip, () => p.tip(lang));
      });
    });
  });
}

/* ---------- 4. Scatter + Binomial Logit Regression Fit ---------- */
export function renderScatterLogitFit(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  const N = spec.nTrials;
  const xs = spec.points.map((p) => p.x);
  const ys = spec.points.map((p) => p.y);
  const mu = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mu) ** 2, 0) / xs.length);
  let b0 = 0, b1 = 0;
  for (let it = 0; it < 200; it++) {
    let g0 = 0, g1 = 0, h00 = 0, h01 = 0, h11 = 0;
    xs.forEach((x, i) => {
      const z = (x - mu) / sd;
      const q = 1 / (1 + Math.exp(-(b0 + b1 * z)));
      const w = N * q * (1 - q);
      const r = ys[i] - N * q;
      g0 += r; g1 += r * z; h00 += w; h01 += w * z; h11 += w * z * z;
    });
    const det = h00 * h11 - h01 * h01;
    const d0 = (h11 * g0 - h01 * g1) / det;
    const d1 = (h00 * g1 - h01 * g0) / det;
    b0 += d0; b1 += d1;
    if (Math.max(Math.abs(d0), Math.abs(d1)) < 1e-12) break;
  }
  const fit = (x) => N / (1 + Math.exp(-(b0 + b1 * (x - mu) / sd)));
  const xLo = Math.min(...xs), xHi = Math.max(...xs);

  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    const L = 190, R = 1650, TOP = 300, BOT = 930, MAIN_BOT = BOT - 75;
    const lo = spec.xLo, hi = spec.xHi;
    const X = (v) => (spec.reverseX ? R - ((v - lo) / (hi - lo)) * (R - L) : L + ((v - lo) / (hi - lo)) * (R - L));
    const LG = (v) => Math.log(v / (N - v));
    const LO = LG(0.7), HI = LG(42);
    const Y = (v) => (v <= 0 ? BOT : MAIN_BOT - ((LG(v) - LO) / (HI - LO)) * (MAIN_BOT - TOP));

    svgEl('text', {
      x: 150, y: 112, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);

    const legY = 180;
    spec.legend.forEach((item) => {
      svgEl('circle', {
        cx: item.x, cy: legY - 8, r: 8,
        fill: item.fill, 'fill-opacity': item.opacity, stroke: LINEART.ink, 'stroke-width': 1.2,
      }, svgElNode);
      monoLabel({ x: item.x + 20, y: legY, 'font-size': 20, text: item.label }, svgElNode);
    });

    monoLabel({ x: L, y: TOP - 28, 'font-size': 21, text: tText(spec.yLabel, lang).toUpperCase() }, svgElNode);

    [1, 3, 10, 30].forEach((v) => svgEl('line', { x1: L, y1: Y(v), x2: R, y2: Y(v), stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode));
    [0, 1, 3, 10, 30].forEach((v) => monoLabel({ x: L - 18, y: Y(v) + 8, 'text-anchor': 'end', 'font-size': 21, text: String(v) }, svgElNode));
    spec.xTicks.forEach((v) => {
      svgEl('line', { x1: X(v), y1: TOP, x2: X(v), y2: BOT, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      monoLabel({ x: X(v), y: BOT + 40, 'text-anchor': 'middle', 'font-size': 21, text: v.toFixed(2) }, svgElNode);
    });
    svgEl('line', { x1: L, y1: BOT, x2: R, y2: BOT, stroke: LINEART.ink, 'stroke-width': 2.2 }, svgElNode);
    monoLabel({ x: (L + R) / 2, y: BOT + 90, 'text-anchor': 'middle', 'font-size': 21, text: tText(spec.xLabel, lang).toUpperCase() }, svgElNode);

    const pathPts = [];
    for (let i = 0; i <= 400; i++) {
      const x = xLo + ((xHi - xLo) * i) / 400;
      const f = fit(x);
      if (f >= 0.7 && x <= hi) pathPts.push(`${pathPts.length ? 'L' : 'M'} ${X(x).toFixed(1)} ${Y(f).toFixed(1)}`);
    }
    svgEl('path', { d: pathPts.join(' '), fill: 'none', stroke: LINEART.ink, 'stroke-width': 2.4, 'stroke-linecap': 'round' }, svgElNode);

    spec.points.filter((p) => p.x <= hi).forEach((p) => {
      const c = svgEl('circle', {
        cx: X(p.x), cy: Y(p.y), r: 8.5,
        fill: p.fill, 'fill-opacity': p.opacity, stroke: LINEART.ink, 'stroke-width': 1.2,
      }, svgElNode);
      bindHit(c, tip, () => p.tip(lang));
    });

    if (spec.callout) {
      monoLabel({
        x: X(spec.callout.x) + 20, y: Y(spec.callout.y) + 8,
        'font-size': 24, 'font-weight': 600, text: spec.callout.label,
      }, svgElNode);
    }
  });
}

/* ---------- 5. Multi-Panel Line Evolution with Reference Lines & Diamonds ---------- */
export function renderMultiPanelLines(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    const TOP = 304, BOT = 936;

    svgEl('text', {
      x: 150, y: 96, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);
    if (spec.subtitle) {
      svgEl('text', {
        x: 150, y: 140, 'font-family': LINEART.sans, 'font-size': 24, 'font-weight': 400,
        fill: LINEART.label, text: tText(spec.subtitle, lang),
      }, svgElNode);
    }

    spec.legendRows.forEach((row) => {
      row.items.forEach((item, k) => {
        const x0 = 150 + k * 335;
        const sg = svgEl('g', { opacity: item.opacity }, svgElNode);
        svgEl('line', { x1: x0, y1: row.y - 8, x2: x0 + 38, y2: row.y - 8, stroke: row.color, 'stroke-width': row.width }, sg);
        svgEl('circle', { cx: x0 + 19, cy: row.y - 8, r: 4.5, fill: row.color }, sg);
        monoLabel({ x: x0 + 50, y: row.y, 'font-size': 20, text: item.label }, svgElNode);
      });
    });

    if (spec.diamondLegend) {
      const dx = 1515, dy = 230;
      svgEl('polygon', { points: `${dx},${dy - 17} ${dx + 9},${dy - 8} ${dx},${dy + 1} ${dx - 9},${dy - 8}`, fill: LINEART.orange }, svgElNode);
      monoLabel({ x: dx + 20, y: dy, 'font-size': 20, text: tText(spec.diamondLegend, lang).toUpperCase() }, svgElNode);
    }

    spec.panels.forEach((pn) => {
      const X = (v) => pn.L + ((v - pn.xMin) / (pn.xMax - pn.xMin)) * (pn.R - pn.L);
      const Y = (v) => BOT - ((v - pn.yMin) / (pn.yMax - pn.yMin)) * (BOT - TOP);

      monoLabel({ x: pn.L, y: TOP - 26, 'font-size': 21, text: tText(pn.title, lang).toUpperCase() }, svgElNode);
      pn.yTicks.forEach((v) => {
        const y = Y(v);
        if (v > pn.yMin) svgEl('line', { x1: pn.L, y1: y, x2: pn.R, y2: y, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
        monoLabel({ x: pn.L - 18, y: y + 8, 'text-anchor': 'end', 'font-size': 21, text: pn.fmtY(v) }, svgElNode);
      });
      pn.xTicks.forEach((v) => {
        const x = X(v);
        svgEl('line', { x1: x, y1: TOP, x2: x, y2: BOT, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
        monoLabel({ x, y: BOT + 40, 'text-anchor': 'middle', 'font-size': 21, text: pn.fmtX ? pn.fmtX(v) : `${v}%` }, svgElNode);
      });

      if (pn.vRef != null) svgEl('line', { x1: X(pn.vRef), y1: TOP, x2: X(pn.vRef), y2: BOT, stroke: LINEART.ref, 'stroke-width': 1.8 }, svgElNode);
      if (pn.hRef != null) svgEl('line', { x1: pn.L, y1: Y(pn.hRef), x2: pn.R, y2: Y(pn.hRef), stroke: LINEART.ref, 'stroke-width': 1.8 }, svgElNode);

      svgEl('rect', { x: pn.L, y: TOP, width: pn.R - pn.L, height: BOT - TOP, fill: 'none', stroke: LINEART.ghost, 'stroke-width': 1.3 }, svgElNode);
      svgEl('line', { x1: pn.L, y1: BOT, x2: pn.R, y2: BOT, stroke: LINEART.ink, 'stroke-width': 2.2 }, svgElNode);
      monoLabel({ x: (pn.L + pn.R) / 2, y: BOT + 88, 'text-anchor': 'middle', 'font-size': 21, text: tText(pn.xLabel, lang).toUpperCase() }, svgElNode);

      pn.series.forEach((s) => {
        const g = svgEl('g', { opacity: s.opacity }, svgElNode);
        const d = s.points.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(' ');
        svgEl('path', { d, fill: 'none', stroke: s.color, 'stroke-width': s.width }, g);
        s.points.forEach((p) => {
          const c = svgEl('circle', { cx: X(p.x), cy: Y(p.y), r: 4.5, fill: s.color }, g);
          bindHit(c, tip, () => p.tip(lang));
        });
      });

      (pn.diamonds || []).forEach((pt) => {
        const cx = X(pt.x), cy = Y(pt.y);
        const g = svgEl('g', { opacity: pt.opacity }, svgElNode);
        const dm = svgEl('polygon', {
          points: `${cx},${cy - 8.5} ${cx + 8.5},${cy} ${cx},${cy + 8.5} ${cx - 8.5},${cy}`,
          fill: pt.color || LINEART.orange,
        }, g);
        bindHit(dm, tip, () => pt.tip(lang));
      });
    });
  });
}

/* ---------- 6. Sorted Horizontal Ranking Bars ---------- */
export function renderHorizontalRanking(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  registerChart(() => {
    const lang = getLang();
    clearSvg(svgElNode, 1920, 1080);
    const L = 480, R = 1790, TOP = 160, BOT = 968;
    const X = (v) => L + ((v - spec.xMin) / (spec.xMax - spec.xMin)) * (R - L);

    svgEl('text', {
      x: 145, y: 104, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, svgElNode);

    spec.xTicks.forEach((v) => {
      const x = X(v);
      svgEl('line', { x1: x, y1: TOP, x2: x, y2: BOT, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      monoLabel({ x, y: BOT + 38, 'text-anchor': 'middle', 'font-size': 21, text: v.toFixed(2) }, svgElNode);
    });
    monoLabel({ x: (L + R) / 2, y: BOT + 86, 'text-anchor': 'middle', 'font-size': 21, text: tText(spec.xLabel, lang).toUpperCase() }, svgElNode);

    const padY = 12;
    const rowH = (BOT - TOP - 2 * padY) / spec.rows.length;
    const barH = 28;

    spec.rows.forEach((row, i) => {
      const cy = TOP + padY + rowH * (i + 0.5);
      const col = row.color;
      svgEl('text', {
        x: L - 20, y: cy + 8, 'text-anchor': 'end',
        'font-family': LINEART.sans, 'font-size': 22, 'font-weight': 500,
        fill: col, text: tText(row.label, lang),
      }, svgElNode);

      const w = Math.max(2, X(row.value) - L);
      const bar = svgEl('rect', {
        x: L, y: cy - barH / 2, width: w, height: barH, rx: 3,
        fill: col, 'fill-opacity': row.opacity,
      }, svgElNode);
      svgEl('text', {
        x: L + w + 12, y: cy + 8,
        'font-family': LINEART.mono, 'font-size': 22, 'font-weight': 400,
        style: 'font-variant-ligatures: none',
        fill: col, text: row.valueText,
      }, svgElNode);

      bindHit(bar, tip, () => row.tip(lang));
    });
  });
}

/* ---------- 7. Diverging Component Effects (Summary + Small Multiples) ---------- */
export function renderDivergingEffects(figEl, target, spec) {
  const tip = createTip(figEl);
  const LO = spec.lo ?? -0.035;
  const HI = spec.hi ?? 0.035;
  const TICKS = spec.ticks || [-0.03, -0.02, -0.01, 0, 0.01, 0.02, 0.03];
  const fmt = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(4)}`;
  const tickFmt = (v) => (v === 0 ? '0' : `${v > 0 ? '+' : '−'}${Math.abs(v).toFixed(2)}`);
  const clip = (v) => Math.max(LO, Math.min(HI, v));

  function drawAxes(svg, X, top, bot, label) {
    svgEl('rect', {
      x: X(-spec.noise), y: top, width: X(spec.noise) - X(-spec.noise), height: bot - top,
      fill: LINEART.band,
    }, svg);
    TICKS.forEach((v) => {
      svgEl('line', {
        x1: X(v), y1: top, x2: X(v), y2: bot,
        stroke: v === 0 ? LINEART.ink : LINEART.grid,
        'stroke-width': v === 0 ? 2 : 1.2,
      }, svg);
      monoLabel({ x: X(v), y: bot + 38, 'text-anchor': 'middle', 'font-size': 21, text: tickFmt(v) }, svg);
    });
    monoLabel({ x: (X(LO) + X(HI)) / 2, y: bot + 84, 'text-anchor': 'middle', 'font-size': 21, text: label }, svg);
  }

  if (spec.mode === 'smallMultiples') {
    const panels = spec.groups.map((grp) => {
      const H = 104 + grp.items.length * 46 + 92;
      const svg = svgEl('svg', { viewBox: `0 0 1200 ${H}`, class: 'ew-decomp-panel' }, target);
      svg.setAttribute('xmlns', SVG_NS);
      return { grp, svg, H };
    });

    registerChart(() => {
      const lang = getLang();
      panels.forEach(({ grp, svg, H }) => {
        clearSvg(svg, 1200, H);
        const L = 440, R = 1160, TOP = 96, BOT = H - 92;
        const X = (v) => L + ((clip(v) - LO) / (HI - LO)) * (R - L);
        svgEl('text', { x: 40, y: 60, 'font-family': LINEART.sans, 'font-size': 36, 'font-weight': 600, fill: LINEART.ink, text: grp.name }, svg);
        drawAxes(svg, X, TOP, BOT, tText(spec.xLabel, lang).toUpperCase());

        const rowH = (BOT - TOP) / grp.items.length;
        const barH = 28;
        grp.items.forEach((c, i) => {
          const cy = TOP + rowH * (i + 0.5);
          svgEl('text', {
            x: L - 16, y: cy + 8, 'text-anchor': 'end',
            'font-family': LINEART.sans, 'font-size': 23, 'font-weight': 500, fill: LINEART.ink, text: c.label,
          }, svg);
          const x0 = X(0), x1 = X(c.effect), inside = Math.abs(x1 - x0) > 150;
          const bar = svgEl('rect', {
            x: Math.min(x0, x1), y: cy - barH / 2, width: Math.max(2, Math.abs(x1 - x0)), height: barH, rx: 3,
            fill: c.effect >= 0 ? LINEART.good : LINEART.bad,
          }, svg);
          bindHit(bar, tip, () => `<b>${grp.name}</b>${c.label} ${fmt(c.effect)}`);
          const pos = inside
            ? (c.effect >= 0 ? { x: x1 - 10, 'text-anchor': 'end' } : { x: x1 + 10, 'text-anchor': 'start' })
            : (c.effect >= 0 ? { x: x1 + 12, 'text-anchor': 'start' } : { x: x1 - 12, 'text-anchor': 'end' });
          svgEl('text', Object.assign({
            y: cy + 8, 'font-family': LINEART.mono, 'font-size': 21,
            style: 'font-variant-ligatures: none', fill: LINEART.ink, text: fmt(c.effect),
          }, pos), svg);
        });
      });
    });
    return;
  }

  registerChart(() => {
    const lang = getLang();
    clearSvg(target, 1920, 1080);
    const L = 640, R = 1790, TOP = 196, BOT = 950;
    const X = (v) => L + ((clip(v) - LO) / (HI - LO)) * (R - L);

    svgEl('text', {
      x: 145, y: 104, 'font-family': LINEART.sans, 'font-size': 46, 'font-weight': 600,
      fill: LINEART.ink, text: tText(spec.title, lang),
    }, target);
    svgEl('rect', { x: 145, y: 134, width: 30, height: 18, rx: 2, fill: LINEART.good }, target);
    svgEl('text', { x: 185, y: 151, 'font-family': LINEART.sans, 'font-size': 22, fill: LINEART.ink, text: tText(spec.meanLabel, lang) }, target);
    const lx = lang === 'zh' ? 330 : 470;
    svgEl('circle', { cx: lx + 10, cy: 143, r: 7, fill: LINEART.ink, 'fill-opacity': 0.6 }, target);
    svgEl('text', { x: lx + 28, y: 151, 'font-family': LINEART.sans, 'font-size': 22, fill: LINEART.ink, text: tText(spec.dotLabel, lang) }, target);

    drawAxes(target, X, TOP, BOT, tText(spec.xLabel, lang).toUpperCase());

    const rowH = (BOT - TOP) / spec.families.length;
    const barH = 20;
    spec.families.forEach((f, i) => {
      const cy = TOP + rowH * (i + 0.5);
      svgEl('text', {
        x: L - 20, y: cy + 7, 'text-anchor': 'end',
        'font-family': LINEART.sans, 'font-size': 21, 'font-weight': 500, fill: LINEART.ink, text: f.name,
      }, target);
      const x0 = X(0), x1 = X(f.mean);
      const bar = svgEl('rect', {
        x: Math.min(x0, x1), y: cy - barH / 2, width: Math.max(2, Math.abs(x1 - x0)), height: barH, rx: 2,
        fill: f.mean >= 0 ? LINEART.good : LINEART.bad,
      }, target);
      const ptsHtml = f.points.map((p) => `${p.arch} ${fmt(p.effect)}`).join('<br>');
      bindHit(bar, tip, () => `<b>${f.name}</b>${lang === 'zh' ? '平均' : 'Mean'} ${fmt(f.mean)}<div class="ew-tip-sub">${ptsHtml}</div>`);

      f.points.forEach((p) => {
        const d = svgEl('circle', { cx: X(p.effect), cy, r: 6.5, fill: LINEART.ink, 'fill-opacity': 0.6 }, target);
        bindHit(d, tip, () => `<b>${p.arch}</b>${f.name} ${fmt(p.effect)}`);
        if (p.effect < LO || p.effect > HI) {
          svgEl('text', {
            x: X(p.effect) + 16, y: cy + 7, 'font-family': LINEART.mono, 'font-size': 19,
            fill: LINEART.ink, style: 'font-variant-ligatures: none', text: fmt(p.effect),
          }, target);
        }
      });
    });
  });
}

/* ---------- 8. Editorial Survival / Cleaning Funnel (Retained vs Hatched Dropped Delta) ---------- */
export function renderFunnelSteps(figEl, svgElNode, spec) {
  const tip = createTip(figEl);
  registerChart(() => {
    const lang = getLang();
    const hasStrip = Array.isArray(spec.composition) && spec.composition.length > 0;
    const W = spec.width || 1920;
    const H = spec.height || (hasStrip ? 860 : 720);
    clearSvg(svgElNode, W, H);

    const hatchId = `ew-funnel-hatch-${Math.random().toString(36).slice(2, 7)}`;
    addHatchPattern(svgElNode, hatchId, { color: LINEART.hatch, size: 7.2, strokeWidth: 1.6 });

    const L = spec.leftPad ?? 530;
    const R = spec.rightPad ?? 1560;
    const TOP = 176;
    const BOT = hasStrip ? H - 220 : H - 96;
    const maxVal = spec.maxValue || Math.max(...spec.steps.map((s) => s.count));
    const X = (v) => L + (v / maxVal) * (R - L);

    // Title
    if (spec.title) {
      svgEl('text', {
        x: 64, y: 82, 'font-family': LINEART.sans, 'font-size': 42, 'font-weight': 600,
        fill: LINEART.ink, text: tText(spec.title, lang),
      }, svgElNode);
    }

    // Inline legend (top-left under title)
    const hasSecondary = spec.steps.some((s) => s.secondary);
    const legY = 128;
    let legX = 64;
    const drawLegItem = (label, fill, stroke = null, sw = 0) => {
      svgEl('rect', {
        x: legX, y: legY - 15, width: 26, height: 16, rx: 2,
        fill, stroke: stroke || 'none', 'stroke-width': sw,
      }, svgElNode);
      const txt = tText(label, lang);
      svgEl('text', { x: legX + 34, y: legY, 'font-family': LINEART.sans, 'font-size': 21, fill: LINEART.inkBody, text: txt }, svgElNode);
      const estW = [...txt].reduce((acc, ch) => acc + (ch.charCodeAt(0) > 127 ? 22 : 12.5), 0);
      legX += 34 + estW + 28;
    };
    drawLegItem(spec.legendRetained || { en: 'Baseline pool', zh: '常规样本' }, LINEART.sand, LINEART.sandStroke, 1.2);
    if (hasSecondary) {
      drawLegItem(spec.legendSecondary || { en: 'Control pool', zh: '对照池' }, LINEART.orangeSoft);
    }
    drawLegItem(spec.legendFocal || { en: 'Primary pool', zh: '主样本池' }, LINEART.orange);
    drawLegItem(spec.legendDropped || { en: 'Excluded delta', zh: '本步剔除' }, `url(#${hatchId})`, LINEART.hatch, 1.2);

    // Subtle open vertical gridlines + bottom baseline ticks
    const ticks = spec.xTicks || [0, Math.round(maxVal * 0.25), Math.round(maxVal * 0.5), Math.round(maxVal * 0.75), maxVal];
    ticks.forEach((v) => {
      const x = X(v);
      svgEl('line', {
        x1: x, y1: TOP - 10, x2: x, y2: BOT + 6,
        stroke: v === 0 ? LINEART.ink : LINEART.grid,
        'stroke-width': v === 0 ? 1.8 : 1.1,
      }, svgElNode);
      monoLabel({ x, y: BOT + 38, 'text-anchor': 'middle', 'font-size': 20, text: v.toLocaleString('en-US') }, svgElNode);
    });

    const rowH = (BOT - TOP) / spec.steps.length;
    const barH = Math.min(44, rowH * 0.52);

    spec.steps.forEach((step, i) => {
      const cy = TOP + rowH * (i + 0.5);
      const retainedW = Math.max(2, X(step.count) - L);
      const prevCount = i > 0 ? spec.steps[i - 1].count : step.count;
      const dropped = Math.max(0, prevCount - step.count);
      const dropW = dropped > 0 ? Math.max(2, X(prevCount) - X(step.count)) : 0;
      const isFocal = Boolean(step.focal);
      const isSecondary = !isFocal && Boolean(step.secondary);
      const barFill = isFocal ? LINEART.orange : (isSecondary ? LINEART.orangeSoft : LINEART.sand);
      const barStroke = (!isFocal && !isSecondary) ? LINEART.sandStroke : 'none';
      const labelFill = (isFocal || isSecondary) ? LINEART.orangeDeep : LINEART.ink;

      // Row left labels
      svgEl('text', {
        x: L - 24, y: cy + (step.sub ? -2 : 8), 'text-anchor': 'end',
        'font-family': LINEART.sans, 'font-size': 23, 'font-weight': isFocal ? 700 : 600,
        fill: labelFill,
        text: tText(step.label, lang),
      }, svgElNode);
      if (step.sub) {
        svgEl('text', {
          x: L - 24, y: cy + 23, 'text-anchor': 'end',
          'font-family': LINEART.mono, 'font-size': 18,
          fill: LINEART.label, text: tText(step.sub, lang),
        }, svgElNode);
      }

      // Connector step guide from previous bar end
      if (i > 0) {
        const prevCy = TOP + rowH * (i - 0.5);
        const px = X(prevCount);
        svgEl('line', {
          x1: px, y1: prevCy + barH / 2, x2: px, y2: cy - barH / 2,
          stroke: LINEART.ghost, 'stroke-width': 1.2, 'stroke-dasharray': '4 4',
        }, svgElNode);
      }

      // Retained bar (pale beige default -> soft orange secondary -> bright orange primary)
      const bar = svgEl('rect', {
        x: L, y: cy - barH / 2, width: retainedW, height: barH, rx: 3,
        fill: barFill,
        stroke: barStroke,
        'stroke-width': barStroke === 'none' ? 0 : 1.4,
      }, svgElNode);

      // Dropped delta warm-orange hatched bar
      let dropRect = null;
      if (dropped > 0) {
        dropRect = svgEl('rect', {
          x: L + retainedW, y: cy - barH / 2, width: dropW, height: barH, rx: 2,
          fill: `url(#${hatchId})`, stroke: LINEART.hatch, 'stroke-width': 1.4,
        }, svgElNode);
      }

      // Direct endpoint readout
      const pct = ((step.count / maxVal) * 100).toFixed(1);
      const rightEdge = L + retainedW + dropW;
      const valX = rightEdge + 18;
      svgEl('text', {
        x: valX, y: cy + 7,
        'font-family': LINEART.mono, 'font-size': 22, 'font-weight': isFocal ? 700 : 600,
        fill: labelFill,
        text: `${step.count.toLocaleString('en-US')} (${pct}%)`,
      }, svgElNode);

      if (dropped > 0) {
        svgEl('text', {
          x: valX + 204, y: cy + 7,
          'font-family': LINEART.mono, 'font-size': 19,
          fill: LINEART.label,
          text: `−${dropped.toLocaleString('en-US')}`,
        }, svgElNode);
      }

      const tipFn = () => {
        if (typeof step.tip === 'function') return step.tip(lang);
        const dropTxt = dropped > 0
          ? (lang === 'zh' ? `本步剔除 ${dropped.toLocaleString('en-US')} 只` : `Excluded ${dropped.toLocaleString('en-US')} stocks`)
          : (lang === 'zh' ? '初始全市场样本' : 'Initial full universe');
        const detail = step.detail ? `<div class="ew-tip-sub">${tText(step.detail, lang)}</div>` : '';
        return `<b>${tText(step.label, lang)}</b>${step.count.toLocaleString('en-US')} (${pct}%) · ${dropTxt}${detail}`;
      };
      bindHit(bar, tip, tipFn);
      if (dropRect) bindHit(dropRect, tip, tipFn);
    });

    // Optional bottom composition strip (e.g. Pool A listing board shares)
    if (hasStrip) {
      const stripY = BOT + 92;
      const stripH = 32;
      const totalComp = spec.composition.reduce((s, c) => s + c.count, 0);
      svgEl('line', { x1: 64, y1: stripY - 30, x2: W - 64, y2: stripY - 30, stroke: LINEART.grid, 'stroke-width': 1.2 }, svgElNode);
      svgEl('text', {
        x: 64, y: stripY + 23,
        'font-family': LINEART.sans, 'font-size': 22, 'font-weight': 600, fill: LINEART.ink,
        text: tText(spec.compositionTitle || { en: 'Primary Pool Composition', zh: '主样本池构成' }, lang),
      }, svgElNode);

      const sL = L;
      const sR = W - 80;
      const fills = [LINEART.sand, LINEART.stone, LINEART.orangeSoft, LINEART.orange];
      let curX = sL;
      spec.composition.forEach((seg, idx) => {
        const w = (seg.count / totalComp) * (sR - sL);
        const fill = seg.color || fills[idx % fills.length];
        const useHairline = !seg.color && idx === 0;
        const rect = svgEl('rect', {
          x: curX, y: stripY, width: Math.max(2, w - 3), height: stripH, rx: 2,
          fill,
          stroke: useHairline ? LINEART.sandStroke : 'none',
          'stroke-width': useHairline ? 1.2 : 0,
        }, svgElNode);
        const share = ((seg.count / totalComp) * 100).toFixed(1);
        bindHit(rect, tip, () => {
          const extra = seg.note ? `<div class="ew-tip-sub">${tText(seg.note, lang)}</div>` : '';
          return `<b>${tText(seg.label, lang)}</b>${seg.count.toLocaleString('en-US')} (${share}%)${extra}`;
        });

        const midX = curX + w / 2;
        svgEl('text', {
          x: midX, y: stripY + stripH + 28, 'text-anchor': 'middle',
          'font-family': LINEART.sans, 'font-size': 19, 'font-weight': 500, fill: LINEART.ink,
          text: tText(seg.label, lang),
        }, svgElNode);
        monoLabel({
          x: midX, y: stripY + stripH + 52, 'text-anchor': 'middle',
          'font-size': 18, text: `${seg.count.toLocaleString('en-US')} (${share}%)`,
        }, svgElNode);

        curX += w;
      });
    }
  });
}
