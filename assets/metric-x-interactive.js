const COPY = {
  zh: {
    stageTabList: '预处理阶段切换',
    orderGroup: '股票纵向排列方式',
    orderPrefix: '纵轴排序',
    kpiSelloff: '4·7 横截面均值',
    kpiVol: '双创 / 主板波动比',
    kpiPc1: 'PC1 方差占比',
    kpiExcess: '同行超额相关 Δρ',
    selloffPin: '4·7',
    sourceLeft: 'Pool A 零停牌样本池 · 4,309 只 × 485 交易日',
    sourceRightDefault: '2024-12-02 至 2026-12-01 · 红涨绿跌',
    heatmapAlt: (stageName, orderLabel) => `${stageName}矩阵（按${orderLabel}排序）`,
    hoverPrefix: '约第',
    hoverDayUnit: '交易日',
    loadError: '交互数据加载失败，请展开下方“非交互式展示面”查看动图或静态全景图。',
  },
  en: {
    stageTabList: 'Preprocessing stage selector',
    orderGroup: 'Stock row ordering selector',
    orderPrefix: 'Order by',
    kpiSelloff: 'April 7 Mean Shock',
    kpiVol: '20cm / 10cm Vol Ratio',
    kpiPc1: 'PC1 Variance Share',
    kpiExcess: 'Excess Peer Δρ',
    selloffPin: 'Apr 7',
    sourceLeft: 'Pool A (zero suspensions) · 4,309 stocks × 485 days',
    sourceRightDefault: '2024-12-02 to 2026-12-01 · Red up / Green down',
    heatmapAlt: (stageName, orderLabel) => `${stageName} matrix ordered by ${orderLabel}`,
    hoverPrefix: 'Day',
    hoverDayUnit: '',
    loadError: 'Interactive explorer failed to load; expand Non-Interactive Surfaces below for GIF and static views.',
  },
};

function createEl(tag, attrs, text) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined) continue;
      if (k === 'className') node.className = v;
      else node.setAttribute(k, String(v));
    }
  }
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function approxDateAtPct(startIso, endIso, pct) {
  const startMs = Date.parse(startIso + 'T00:00:00Z');
  const endMs = Date.parse(endIso + 'T00:00:00Z');
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) return '';
  const cur = new Date(startMs + (endMs - startMs) * Math.max(0, Math.min(1, pct)));
  return cur.toISOString().slice(0, 7);
}

function buildWidget(figure, manifest, basePath, lang) {
  const t = COPY[lang];
  const existingHeading = figure.querySelector(':scope > h4');
  const existingCaption = figure.querySelector(':scope > figcaption');

  // 1. Stage tabs (01..05)
  const stageNav = createEl('div', {
    className: 'mx-stage-nav',
    role: 'tablist',
    'aria-label': t.stageTabList,
  });
  const tabBtns = manifest.stages.map((st, idx) => {
    const btn = createEl('button', {
      type: 'button',
      className: 'mx-tab',
      role: 'tab',
      'aria-selected': idx === 0 ? 'true' : 'false',
      tabindex: idx === 0 ? '0' : '-1',
      'data-stage': st.key,
    });
    btn.append(
      createEl('span', { className: 'mx-tab-code' }, `${st.num} · ${st.key}`),
      createEl('span', { className: 'mx-tab-name' }, st[lang].name),
    );
    stageNav.append(btn);
    return btn;
  });

  // 2. KPI readout strip
  const kpiRow = createEl('dl', { className: 'mx-kpi-row' });
  const kpiSelloffDd = createEl('dd');
  const kpiVolDd = createEl('dd');
  const kpiPcDd = createEl('dd');
  const kpiExcessDd = createEl('dd');

  const kpiSpecs = [
    [t.kpiSelloff, kpiSelloffDd],
    [t.kpiVol, kpiVolDd],
    [t.kpiPc1, kpiPcDd],
    [t.kpiExcess, kpiExcessDd],
  ];
  for (const [label, dd] of kpiSpecs) {
    const wrap = createEl('div', { className: 'mx-kpi-item' });
    wrap.append(createEl('dt', null, label), dd);
    kpiRow.append(wrap);
  }

  // 3. Secondary inline hairline switches + live diverging scale
  const toolbar = createEl('div', { className: 'mx-toolbar' });
  const orderNav = createEl('div', {
    className: 'mx-order-nav',
    role: 'group',
    'aria-label': t.orderGroup,
  });
  orderNav.append(createEl('span', { className: 'mx-order-prefix' }, t.orderPrefix));
  const orderBtns = manifest.orders.map((od, idx) => {
    const btn = createEl(
      'button',
      {
        type: 'button',
        className: 'mx-order-btn',
        'aria-pressed': idx === 0 ? 'true' : 'false',
        'data-order': od.key,
      },
      od[lang].label,
    );
    orderNav.append(btn);
    return btn;
  });

  const scaleTitleEl = createEl('span', { className: 'mx-scale-title' });
  const scaleMinEl = createEl('span');
  const scaleMaxEl = createEl('span');
  const scaleWrap = createEl('div', { className: 'mx-scale', 'aria-hidden': 'true' });
  scaleWrap.append(
    scaleTitleEl,
    scaleMinEl,
    createEl('span', { className: 'mx-scale-bar' }),
    scaleMaxEl,
  );
  toolbar.append(orderNav, scaleWrap);

  // 4. Open-canvas heatmap plot
  const axisTitleEl = createEl('div', { className: 'mx-axis-title' });
  const selloffPin = createEl('span', {
    className: 'mx-selloff-pin',
    style: `left:${manifest.dates.selloffPct}%;`,
  });
  selloffPin.append(createEl('span', null, t.selloffPin));
  const pinTrack = createEl('div', { className: 'mx-pin-track' });
  pinTrack.append(selloffPin);

  const plotHead = createEl('div', { className: 'mx-plot-head' });
  plotHead.append(axisTitleEl, pinTrack);

  const gutterEl = createEl('div', { className: 'mx-gutter' });
  const imgEl = createEl('img', {
    className: 'mx-heatmap-img',
    width: String(manifest.dates.count),
    height: String(manifest.dates.heatmapRows),
    decoding: 'async',
  });
  const slicesEl = createEl('div', { 'aria-hidden': 'true' });
  const cursorEl = createEl('div', { className: 'mx-cursor', hidden: 'true' });
  const canvasBox = createEl('div', { className: 'mx-canvas-box' });
  canvasBox.append(imgEl, slicesEl, cursorEl);

  const plotBody = createEl('div', { className: 'mx-plot-body' });
  plotBody.append(gutterEl, canvasBox);

  const ticksTrack = createEl('div', { className: 'mx-x-ticks' });
  manifest.dates.ticks.forEach((tk, idx) => {
    const attrs = {
      className: `mx-x-tick is-${tk.align}`,
      style: `left:${tk.xPct}%;`,
    };
    if (idx === 5) attrs['data-mid-hide'] = 'true';
    ticksTrack.append(createEl('span', attrs, tk.label));
  });
  const xAxis = createEl('div', { className: 'mx-x-axis' });
  xAxis.append(createEl('div'), ticksTrack);

  // 5. Hairline footer
  const sourceRightEl = createEl('span', { className: 'mx-source-right' }, t.sourceRightDefault);
  const footerMeta = createEl('div', { className: 'mx-footer-meta' });
  footerMeta.append(createEl('span', { className: 'mx-source-left' }, t.sourceLeft), sourceRightEl);
  const footer = createEl('div', { className: 'mx-footer' });
  footer.append(footerMeta);

  // Assemble DOM inside .mx-viz while keeping original <h4> and <figcaption> intact
  figure.replaceChildren();
  if (existingHeading) figure.append(existingHeading);
  figure.append(stageNav, kpiRow, toolbar, plotHead, plotBody, xAxis, footer);
  if (existingCaption) figure.append(existingCaption);

  // State + rendering
  let activeStageIdx = 0;
  let activeOrderIdx = 0;
  const preloaded = new Set();

  function preload(stageKey, orderKey) {
    const url = `${basePath}/${stageKey}__${orderKey}.webp`;
    if (preloaded.has(url)) return;
    preloaded.add(url);
    const probe = new Image();
    probe.src = url;
  }

  function render() {
    const st = manifest.stages[activeStageIdx];
    const od = manifest.orders[activeOrderIdx];
    const k = st.kpi;

    tabBtns.forEach((btn, idx) => {
      const active = idx === activeStageIdx;
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
      btn.setAttribute('tabindex', active ? '0' : '-1');
    });

    kpiSelloffDd.className = st.selloffAlert ? 'is-alert' : '';
    kpiSelloffDd.replaceChildren(document.createTextNode(k.selloffMain));
    if (k.selloffSub) {
      kpiSelloffDd.append(createEl('small', null, ` ${k.selloffSub}`));
    }

    kpiVolDd.textContent = k.volRatio;
    kpiPcDd.textContent = k.pc1Var;

    kpiExcessDd.className = st.excessFocal ? 'is-focal' : '';
    kpiExcessDd.replaceChildren(
      document.createTextNode(`${k.excessCorr} `),
      createEl('small', null, `(${k.sameIndCorr} vs ${k.randCorr})`),
    );

    orderBtns.forEach((btn, idx) => {
      btn.setAttribute('aria-pressed', idx === activeOrderIdx ? 'true' : 'false');
    });

    scaleTitleEl.textContent = st[lang].scale_title;
    scaleMinEl.textContent = st.scaleMin;
    scaleMaxEl.textContent = st.scaleMax;

    axisTitleEl.textContent = od[lang].axisTitle;

    // Update left stratum tags
    const gutterNodes = od.labels.map((lbl) => {
      if (lbl.compact) {
        return createEl('div', {
          className: 'mx-y-tag is-compact',
          style: `top:${lbl.yPct}%;`,
        }, lbl[lang].main);
      }
      const tag = createEl('div', {
        className: 'mx-y-tag',
        style: `top:${lbl.yPct}%;`,
      });
      tag.append(
        createEl('b', null, lbl[lang].main),
        createEl('span', null, lbl[lang].sub),
      );
      return tag;
    });
    gutterEl.replaceChildren(...gutterNodes);

    // Update horizontal divider slices
    const sliceNodes = od.dividersPct.map((pct) =>
      createEl('span', { className: 'mx-slice', style: `top:${pct}%;` }),
    );
    slicesEl.replaceChildren(...sliceNodes);

    // Update heatmap image
    imgEl.src = `${basePath}/${st.key}__${od.key}.webp`;
    imgEl.alt = t.heatmapAlt(st[lang].name, od[lang].label);

    // Lightly warm next stage & next ordering
    const nextSt = manifest.stages[(activeStageIdx + 1) % manifest.stages.length];
    const nextOd = manifest.orders[(activeOrderIdx + 1) % manifest.orders.length];
    preload(nextSt.key, od.key);
    preload(st.key, nextOd.key);
  }

  tabBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      if (activeStageIdx === idx) return;
      activeStageIdx = idx;
      render();
    });
    btn.addEventListener('keydown', (evt) => {
      let nextIdx = null;
      if (evt.key === 'ArrowRight') nextIdx = (idx + 1) % tabBtns.length;
      else if (evt.key === 'ArrowLeft') nextIdx = (idx - 1 + tabBtns.length) % tabBtns.length;
      else if (evt.key === 'Home') nextIdx = 0;
      else if (evt.key === 'End') nextIdx = tabBtns.length - 1;
      if (nextIdx !== null) {
        evt.preventDefault();
        activeStageIdx = nextIdx;
        render();
        tabBtns[nextIdx].focus();
      }
    });
  });

  orderBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      if (activeOrderIdx === idx) return;
      activeOrderIdx = idx;
      render();
    });
  });

  canvasBox.addEventListener('pointermove', (evt) => {
    const rect = canvasBox.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const xPct = Math.max(0, Math.min(1, (evt.clientX - rect.left) / rect.width));
    const yPct = Math.max(0, Math.min(1, (evt.clientY - rect.top) / rect.height)) * 100;
    cursorEl.hidden = false;
    cursorEl.style.left = `${(xPct * 100).toFixed(2)}%`;

    const od = manifest.orders[activeOrderIdx];
    let nearest = od.labels[0];
    let bestDist = Infinity;
    for (const lbl of od.labels) {
      const d = Math.abs(lbl.yPct - yPct);
      if (d < bestDist) {
        bestDist = d;
        nearest = lbl;
      }
    }
    const dayNum = Math.min(manifest.dates.count, Math.max(1, Math.round(xPct * manifest.dates.count) + 1));
    const ym = approxDateAtPct(manifest.dates.start, manifest.dates.end, xPct);
    const dayTag = lang === 'zh'
      ? `${ym}（第 ${dayNum}/${manifest.dates.count} 日）`
      : `${ym} (Day ${dayNum}/${manifest.dates.count})`;
    sourceRightEl.textContent = `${dayTag} · ${nearest[lang].main}`;
  });

  canvasBox.addEventListener('pointerleave', () => {
    cursorEl.hidden = true;
    sourceRightEl.textContent = t.sourceRightDefault;
  });

  figure.dataset.mxReady = 'true';
  render();
}

export function mountMetricX(article) {
  const figures = article.querySelectorAll('.mx-viz[data-mx-demo="a-share-metric-x"]');
  if (!figures.length) return;
  const lang = document.documentElement.lang.toLowerCase().startsWith('zh') ? 'zh' : 'en';

  figures.forEach((figure) => {
    if (figure.dataset.mxReady === 'true') return;
    const basePath = (figure.getAttribute('data-mx-base') || 'assets/metric-x').replace(/\/+$/, '');
    fetch(`${basePath}/manifest.json?v=2`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((manifest) => {
        buildWidget(figure, manifest, basePath, lang);
      })
      .catch(() => {
        const msg = createEl('p', { className: 'mx-load-error' }, COPY[lang].loadError);
        figure.insertBefore(msg, figure.querySelector(':scope > figcaption'));
      });
  });
}
