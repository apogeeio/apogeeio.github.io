/**
 * editorial-web-kit · Viewport-Aware In-Page Motion Primitives
 * Reusable Canvas 3D isometric board & SVG manifold animation scaffolds.
 * Every mounted element exposes `.__seek(t)` for deterministic screenshot QA.
 */

import { LINEART } from './lineart-charts.mjs';

const clamp01 = (u) => Math.min(1, Math.max(0, u));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { const x = clamp01(u); return x * x * (3 - 2 * x); };
const bump = (u) => (u <= 0 || u >= 1 ? 0 : Math.pow(Math.sin(Math.PI * u), 2));
const easeOutBack = (u) => { const x = clamp01(u) - 1; return 1 + x * x * (2.7 * x + 1.7); };

export function mountViewportLoop(el, {
  duration,
  stillAt = 0,
  isCanvas = false,
  width = 1920,
  height = 1080,
  interactive = false,
  preloadFonts = [],
  onFrame,
}) {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  let t = 0;
  let last = null;
  let ready = false;
  let paused = false;
  let seen = true;
  let raf = 0;

  const isReduced = () => Boolean(reduce && reduce.matches);

  function paint(atTime = isReduced() ? stillAt : t) {
    const clamped = Math.min(Math.max(atTime, 0), duration - 1e-6);
    if (isCanvas) {
      const ctx = el.getContext('2d');
      ctx.setTransform(el.width / width, 0, 0, el.height / height, 0, 0);
      onFrame(ctx, clamped);
    } else {
      onFrame(clamped);
    }
  }

  function resizeCanvas() {
    if (!isCanvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(el.clientWidth * dpr);
    if (w && w !== el.width) {
      el.width = w;
      el.height = Math.round((w * height) / width);
    }
    if (ready) paint();
  }

  function tick(now) {
    raf = 0;
    if (!ready || paused || !seen || document.hidden || isReduced()) {
      last = null;
      return;
    }
    if (last != null) t = (t + Math.min(0.1, (now - last) / 1000)) % duration;
    last = now;
    paint(t);
    raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (!raf && ready && !paused && seen && !document.hidden && !isReduced()) {
      raf = requestAnimationFrame(tick);
    }
  }

  el.__seek = (tm) => {
    t = tm;
    paused = true;
    if (isCanvas && el.width === 0) resizeCanvas();
    paint(tm);
  };

  if (interactive) {
    const toggle = () => {
      paused = !paused;
      el.setAttribute('aria-pressed', paused ? 'true' : 'false');
      if (!paused) kick();
    };
    el.tabIndex = 0;
    el.style.cursor = 'pointer';
    el.setAttribute('aria-pressed', 'false');
    el.addEventListener('click', toggle);
    el.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        toggle();
      }
    });
  }

  if (reduce && reduce.addEventListener) {
    reduce.addEventListener('change', () => { paint(); kick(); });
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) kick(); });
  if (window.IntersectionObserver) {
    new IntersectionObserver((es) => {
      seen = es[0].isIntersecting;
      if (seen) kick();
    }, { threshold: 0.15 }).observe(el);
  }
  if (isCanvas) {
    if (window.ResizeObserver) new ResizeObserver(resizeCanvas).observe(el);
    else window.addEventListener('resize', resizeCanvas);
  }

  const fontJobs = preloadFonts.map((f) => document.fonts.load(f));
  Promise.all(fontJobs).catch(() => {}).then(() => {
    ready = true;
    resizeCanvas();
    paint();
    kick();
  });
}

/* ---------- Reusable 3D Isometric Prism Board ---------- */
export function mountIsometricBoard(canvasEl, spec) {
  const W = spec.width || 1920;
  const H = spec.height || 1080;
  const rows = spec.rows;
  const cols = spec.cols;
  const total = spec.total || rows * cols;
  const ex = spec.ex || [1, 0.19];
  const ey = spec.ey || [0.5, -0.28];
  const origin = spec.origin || [201, 728];
  const pitch = spec.pitch || 92;
  const tile = spec.tile || 77;
  const zLow = spec.zLow ?? 8;
  const zHigh = spec.zHigh ?? 132;
  const activeAlpha = spec.activeAlpha ?? 0.8;
  const lw = spec.lineWidth ?? 2.6;

  const P = (x, y, z = 0) => [
    origin[0] + x * ex[0] + y * ey[0],
    origin[1] + x * ex[1] + y * ey[1] - z,
  ];

  const stages = spec.stages;
  const endTimes = spec.endTimes || [1.5, 4.5, 8.0, 12.0];
  const windows = spec.windows || [2 / 3, 1, 1.75, 2.25];
  const rise = spec.rise ?? 0.45;
  const sink = spec.sink ?? 0.45;
  const tReset = spec.tReset ?? 15.5;
  const duration = spec.duration ?? (tReset + 0.75);
  const stillAt = spec.stillAt ?? 13.0;

  const sortOrder = (ids) => ids.slice().sort(
    (a, b) => Math.floor(b / cols) - Math.floor(a / cols) || (a % cols) - (b % cols)
  );
  const ordered = stages.map((st) => sortOrder(st.active));
  const stepDt = ordered.map((arr, k) => (arr.length > 1 ? windows[k] / (arr.length - 1) : 0));
  const tUp = (k, j) => endTimes[k] - (ordered[k].length - 1 - j) * stepDt[k];
  const tSink = stages.map((_, k) => tUp(k, 0) - sink - 0.1);

  const events = Array.from({ length: total }, () => []);
  stages.forEach((_, k) => {
    if (k > 0) stages[k - 1].active.forEach((idx) => events[idx].push([tSink[k], 0]));
    ordered[k].forEach((idx, j) => events[idx].push([tUp(k, j), 1]));
  });
  stages[stages.length - 1].active.forEach((idx) => events[idx].push([tReset, 0]));

  function cellState(idx, t) {
    let last = null;
    let on = 0;
    for (const ev of events[idx]) {
      if (t >= ev[0]) { last = ev; on = ev[1]; }
    }
    if (!last) return [zLow, 0, 0];
    const u = t - last[0];
    if (last[1]) return [lerp(zLow, zHigh, easeOutBack(u / rise)), 1, on];
    return [lerp(zHigh, zLow, smooth(u / sink)), u < sink ? 1 : 0, on];
  }

  function activeStageAt(t) {
    let k = 0;
    stages.forEach((_, j) => { if (j > 0 && t >= tSink[j]) k = j; });
    return t >= tReset ? 0 : k;
  }

  function drawPoly(ctx, pts, fill, op) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.globalAlpha = op;
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.stroke();
  }

  function drawBox(ctx, x0, x1, y0, y1, z1, fill, op) {
    drawPoly(ctx, [P(x0, y0, 0), P(x1, y0, 0), P(x1, y0, z1), P(x0, y0, z1)], fill, op);
    drawPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], fill, op);
    drawPoly(ctx, [P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, z1), P(x1, y0, z1)], fill, op);
  }

  function drawText(ctx, s, x, y, font, color, align = 'left', track = 0) {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${track}px`;
    ctx.fillText(s, x, y);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  }

  const SANS = '"Instrument Sans", sans-serif';
  const MONO = '"JetBrains Mono", ui-monospace, monospace';
  const DIM = 'rgba(19,18,21,0.62)';
  const GREY = 'rgba(19,18,21,0.5)';

  function draw(ctx, t) {
    ctx.fillStyle = LINEART.paper;
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = LINEART.ink;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';

    let count = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const x = c * pitch;
        const y = (rows - 1 - r) * pitch;
        const [z, isOrange, counted] = cellState(idx, t);
        count += counted;
        drawBox(ctx, x, x + tile, y, y + tile, z, isOrange ? LINEART.orange : LINEART.paper, isOrange ? activeAlpha : 1);
      }
    }

    ctx.textBaseline = 'alphabetic';
    drawText(ctx, spec.title, 110, 132, `600 40px ${SANS}`, LINEART.ink);
    drawText(ctx, spec.subtitle, 1810, 128, `500 25px ${MONO}`, DIM, 'right', 1.5);

    const k = activeStageAt(t);
    const out = t >= tReset ? 1 - smooth((t - tReset) / 0.45) : 1;
    const back0 = t >= tReset ? smooth((t - tReset - 0.45) / 0.3) : 0;

    stages.forEach((st, j) => {
      const x = 110 + j * 425;
      const cur = j === k && (t < tReset || back0 > 0);
      const done = !cur && (j < k || t >= tReset);
      drawText(ctx, st.label, x + 3, 218, `500 40px ${MONO}`, cur && (t < tReset || back0 > 0.5) ? LINEART.ink : GREY, 'left', 0.8);
      if (!cur && !done) return;

      const v = String(cur ? count : st.active.length);
      const pop = cur ? 1 + 0.1 * bump((t - endTimes[j]) / 0.55) : 1;
      ctx.save();
      ctx.globalAlpha = t >= tReset ? (cur ? back0 : out) : 1;
      ctx.translate(x, 340);
      ctx.scale(pop, pop);
      drawText(ctx, v, 0, 0, `600 108px ${MONO}`, cur ? LINEART.orange : LINEART.ink, 'left', -2.16);
      ctx.font = `600 108px ${MONO}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '-2.16px';
      const w = ctx.measureText(v).width;
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      drawText(ctx, `/${total}`, w + 14, 0, `500 44px ${MONO}`, DIM, 'left', 0);
      ctx.restore();
    });
  }

  mountViewportLoop(canvasEl, {
    duration,
    stillAt,
    isCanvas: true,
    width: W,
    height: H,
    interactive: true,
    preloadFonts: [`600 40px ${SANS}`, `500 25px ${MONO}`, `600 108px ${MONO}`],
    onFrame: draw,
  });
}

/* ---------- Reusable SVG Line-Art Manifold Animation Helper ---------- */
export function createManifoldSvg(containerEl, {
  width = 680,
  height = 400,
  hatchId = 'ew-mf-hatch',
  clipId = 'ew-mf-clip',
  clipRect = [4, 4, 672, 392],
  ariaLabel = '',
  duration,
  stillAt,
  drawFrame,
}) {
  const fontAttr = LINEART.sans.replace(/"/g, '&quot;');
  containerEl.innerHTML =
    `<svg class="ew-anim-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="${ariaLabel}" font-family="${fontAttr}">` +
    `<rect width="${width}" height="${height}" fill="${LINEART.paper}"/>` +
    `<defs>` +
    `<pattern id="${hatchId}" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(40)">` +
    `<line x1="0" y1="0" x2="0" y2="5" stroke="${LINEART.hatch}" stroke-width="1.4"/>` +
    `</pattern>` +
    `<clipPath id="${clipId}"><rect x="${clipRect[0]}" y="${clipRect[1]}" width="${clipRect[2]}" height="${clipRect[3]}"/></clipPath>` +
    `</defs><g></g></svg>`;

  const svg = containerEl.firstChild;
  const g = svg.lastChild;
  mountViewportLoop(svg, {
    duration,
    stillAt: stillAt ?? duration - 0.01,
    isCanvas: false,
    onFrame: (tm) => { g.innerHTML = drawFrame(tm); },
  });
  return svg;
}

export function svgPrim() {
  const f1 = (v) => Math.round(v * 10) / 10;
  const opAttr = (op) => (op != null && op < 1 ? ` opacity="${op.toFixed(3)}"` : '');
  return {
    f1,
    circ(o, x, y, r, fill, op, stroke, sw) {
      o.push(`<circle cx="${f1(x)}" cy="${f1(y)}" r="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${sw || 3}"` : ''}${opAttr(op)}/>`);
    },
    poly(o, pts, toXY, color, w, op, dash) {
      if (pts.length < 2) return;
      const d = pts.map((p) => { const [x, y] = toXY(p); return `${f1(x)} ${f1(y)}`; }).join(' L');
      o.push(`<path d="M${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${opAttr(op)}/>`);
    },
    arrow(o, x1, y1, x2, y2, color, w, op, dash) {
      const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy);
      if (L < 1 || (op != null && op <= 0)) return;
      const ux = dx / L, uy = dy / L, h = Math.min(8 + 2.2 * w, L * 0.6);
      const bx = x2 - ux * h, by = y2 - uy * h;
      o.push(`<path d="M${f1(x1)} ${f1(y1)} L${f1(bx)} ${f1(by)}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" fill="none"${dash ? ` stroke-dasharray="${dash}"` : ''}${opAttr(op)}/>`);
      o.push(`<path d="M${f1(x2)} ${f1(y2)} L${f1(bx - uy * h * 0.55)} ${f1(by + ux * h * 0.55)} L${f1(bx + uy * h * 0.55)} ${f1(by - ux * h * 0.55)} Z" fill="${color}"${opAttr(op)}/>`);
    },
    txt(o, x, y, s, size, fill, anchor = 'middle', weight = 500, op) {
      o.push(`<text x="${f1(x)}" y="${f1(y)}" font-size="${size}" fill="${fill || LINEART.ink}" text-anchor="${anchor}" font-weight="${weight}"${opAttr(op)}>${s}</text>`);
    },
    sym(b, sub, hat) {
      return `<tspan font-style="italic">${b}${hat ? '̂' : ''}</tspan>${sub != null ? `<tspan font-size="72%" dy="0.3em">${sub}</tspan>` : ''}`;
    },
    codeLine(o, W, y, groups, shown, hot) {
      const cw = 13;
      const gap = groups[0].length > 2 ? 40 : 26;
      const n = groups.reduce((acc, g) => acc + g.length, 0);
      let x = (W - (n * cw + (groups.length - 1) * gap)) / 2;
      const font = LINEART.mono.replace(/"/g, '&quot;');
      groups.forEach((g, j) => {
        const col = j === hot ? LINEART.orange : (j < shown ? LINEART.ink : LINEART.ghost);
        const s = j < shown ? g : g.replace(/[^ ]/g, '·');
        o.push(`<text x="${f1(x)}" y="${y}" font-family="${font}" font-size="22" fill="${col}" font-weight="500">${s}</text>`);
        x += g.length * cw + gap;
      });
    },
  };
}
