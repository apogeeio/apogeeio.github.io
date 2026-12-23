/**
 * editorial-web-kit · Zero-framework page shell, bilingual switcher, dual-mode
 * ScrollSpy TOC, hover footnote popovers, auto-assembled notes, copy buttons,
 * heading anchors, and image lightbox.
 */

const STORAGE_KEY = 'ew-lang';

export function getLang() {
  const attr = document.documentElement.getAttribute('data-lang');
  if (attr === 'zh' || attr === 'en') return attr;
  return (document.documentElement.lang || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export function setLang(lang, { persist = true } = {}) {
  const next = lang === 'zh' ? 'zh' : 'en';
  document.documentElement.setAttribute('data-lang', next);
  document.documentElement.lang = next;
  if (persist) {
    try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
  }
  document.querySelectorAll('.ew-lang button[data-lang]').forEach((btn) => {
    btn.setAttribute('aria-pressed', btn.getAttribute('data-lang') === next ? 'true' : 'false');
  });
  window.dispatchEvent(new CustomEvent('ew:langchange', { detail: { lang: next } }));
}

function resolveInitialLang() {
  const q = new URLSearchParams(location.search).get('lang');
  if (q === 'en' || q === 'zh') return q;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh') return saved;
  } catch (_) {}
  return document.documentElement.getAttribute('data-lang') === 'zh' ? 'zh' : 'en';
}

function buildHeader({
  brand = 'Editorial Lab',
  brandHref = './',
  logoSrc = '',
  active = '',
  nav = [],
  cta = null,
}) {
  const logoHtml = logoSrc
    ? `<img class="ew-brand-mark" src="${logoSrc}" alt="" aria-hidden="true">`
    : '';
  const navHtml = nav
    .map((item) => {
      const cls = item.id === active ? ' class="active" aria-current="page"' : '';
      return `<a href="${item.href}"${cls}>${item.label}</a>`;
    })
    .join('');
  const ctaHtml = cta
    ? `<a href="${cta.href}" class="ew-nav-cta${cta.id === active ? ' active' : ''}">` +
      `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">` +
      `<rect x="2.5" y="3.5" width="11" height="10" rx="0.5"/>` +
      `<line x1="2.5" y1="6.5" x2="13.5" y2="6.5"/>` +
      `<line x1="5.5" y1="2.5" x2="5.5" y2="4.5"/>` +
      `<line x1="10.5" y1="2.5" x2="10.5" y2="4.5"/></svg>` +
      `<span>${cta.label}</span></a>`
    : '';
  return `
<header class="ew-topbar">
  <div class="ew-topbar-inner">
    <a class="ew-brand" href="${brandHref}">${logoHtml}${brand}</a>
    <nav class="ew-nav" id="ew-site-nav">${navHtml}${ctaHtml}</nav>
    <button class="ew-nav-toggle" type="button" aria-label="Menu" aria-expanded="false" aria-controls="ew-site-nav">
      <span class="ew-burger" aria-hidden="true"></span>
    </button>
  </div>
</header>`;
}

function buildFooter({ brand = 'Editorial Lab', email = '', year = new Date().getFullYear() }) {
  const mailHtml = email
    ? `<div class="ew-foot-mail"><a href="mailto:${email}">${email}</a></div>`
    : '';
  return `
<footer class="ew-foot">
  <div class="ew-foot-inner">
    <div>
      <div class="ew-foot-brand">${brand}</div>
      ${mailHtml}
    </div>
    <div class="ew-foot-meta">© ${year}</div>
  </div>
</footer>`;
}

function wireMobileMenu() {
  const toggle = document.querySelector('.ew-nav-toggle');
  const nav = document.getElementById('ew-site-nav');
  if (!toggle || !nav) return;
  const close = () => {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  };
  toggle.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = !nav.classList.contains('open');
    nav.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
  });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  document.addEventListener('click', (e) => {
    if (nav.classList.contains('open') && !nav.contains(e.target) && e.target !== toggle) close();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('resize', () => { if (window.innerWidth > 800) close(); });
}

function wireLangButtons() {
  const buttons = document.querySelectorAll('.ew-lang button[data-lang]');
  if (!buttons.length) return;
  buttons.forEach((btn) => {
    btn.addEventListener('click', () => setLang(btn.getAttribute('data-lang')));
  });
  setLang(resolveInitialLang(), { persist: false });
}

function wireDualTocAndSpy() {
  const toc = document.querySelector('.ew-toc');
  const main = document.querySelector('.ew-main');
  if (!toc || !main) return;

  const srcList = toc.querySelector('ol');
  if (!srcList) return;

  let side = null;
  if (document.body.hasAttribute('data-sidenav')) {
    const rail = document.createElement('div');
    rail.className = 'ew-side-rail';
    side = document.createElement('nav');
    side.className = 'ew-side';
    side.setAttribute('aria-label', 'On this page');
    side.appendChild(srcList.cloneNode(true));
    rail.appendChild(side);
    main.insertBefore(rail, main.firstChild);
  }

  const allLinks = [...toc.querySelectorAll('a[href^="#"]'), ...(side ? [...side.querySelectorAll('a[href^="#"]')] : [])];
  const ids = [...new Set(allLinks.map((a) => a.getAttribute('href').slice(1)).filter(Boolean))];
  const sections = ids.map((id) => document.getElementById(id)).filter(Boolean);
  if (!sections.length) return;

  let current = ids[0];
  function mark(id) {
    if (id === current && toc.querySelector('a.active')) return;
    current = id;
    allLinks.forEach((a) => {
      const active = a.getAttribute('href') === `#${id}`;
      a.classList.toggle('active', active);
      if (active && toc.contains(a) && toc.offsetParent !== null) {
        const list = toc.querySelector('ol');
        if (list) {
          const left = a.offsetLeft - list.clientWidth * 0.5 + a.offsetWidth * 0.5;
          list.scrollTo({ left: Math.max(0, left), behavior: 'auto' });
        }
      }
    });
  }

  function update() {
    const y = window.scrollY + 130;
    let activeId = sections[0].id;
    for (const sec of sections) {
      if (sec.offsetTop + main.offsetTop <= y || sec.getBoundingClientRect().top <= 140) {
        activeId = sec.id;
      }
    }
    mark(activeId);
  }

  window.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update, { passive: true });
  update();
}

function wireFootnotes() {
  const fnotes = [...document.querySelectorAll('.ew-fnote[data-n]')];
  if (!fnotes.length) return;

  // Deduplicate by (n, lang) so bilingual notes stay clean
  const noteMap = new Map();
  fnotes.forEach((aside) => {
    const n = aside.getAttribute('data-n');
    const lang = aside.getAttribute('lang') || 'all';
    if (!noteMap.has(n)) noteMap.set(n, {});
    noteMap.get(n)[lang] = aside.innerHTML;
    aside.hidden = true;
  });

  function noteHtml(n, lang) {
    const entry = noteMap.get(n);
    if (!entry) return '';
    return entry[lang] || entry.all || entry.en || entry.zh || '';
  }

  const pop = document.createElement('div');
  pop.className = 'ew-fnpop';
  pop.hidden = true;
  document.body.appendChild(pop);

  function hidePop() { pop.hidden = true; }
  function showPop(sup) {
    const n = sup.textContent.trim();
    const html = noteHtml(n, getLang());
    if (!html) return;
    pop.setAttribute('data-n', n);
    pop.innerHTML = html;
    pop.hidden = false;
    const r = sup.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const maxL = window.scrollX + document.documentElement.clientWidth - pr.width - 16;
    const left = Math.max(window.scrollX + 16, Math.min(window.scrollX + r.left - 12, maxL));
    const top = window.scrollY + r.bottom + 8;
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  document.querySelectorAll('sup.ew-fn').forEach((sup) => {
    const n = sup.textContent.trim();
    sup.setAttribute('tabindex', '0');
    sup.setAttribute('role', 'note');
    sup.setAttribute('aria-label', `Note ${n}`);
    sup.addEventListener('pointerenter', () => showPop(sup));
    sup.addEventListener('pointerleave', hidePop);
    sup.addEventListener('focus', () => showPop(sup));
    sup.addEventListener('blur', hidePop);
    sup.addEventListener('click', (e) => {
      e.preventDefault();
      const target = document.getElementById(`ew-fn-${n}`);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  // Populate #notes section if present
  const notesSec = document.getElementById('notes');
  if (notesSec) {
    let ol = notesSec.querySelector('ol');
    if (!ol) {
      ol = document.createElement('ol');
      notesSec.appendChild(ol);
    }
    const keys = [...noteMap.keys()].sort((a, b) => Number(a) - Number(b));
    ol.innerHTML = keys
      .map((n) => {
        const e = noteMap.get(n);
        if (e.en && e.zh) {
          return `<li id="ew-fn-${n}"><b>${n}</b><div><span lang="en">${e.en}</span><span lang="zh">${e.zh}</span></div></li>`;
        }
        return `<li id="ew-fn-${n}"><b>${n}</b><div>${e.all || e.en || e.zh || ''}</div></li>`;
      })
      .join('');
  }
}

function wireCopyButtons() {
  document.querySelectorAll('.ew-main pre').forEach((pre) => {
    if (pre.querySelector('.ew-copy')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ew-copy';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      const clone = pre.cloneNode(true);
      clone.querySelectorAll('.ew-copy').forEach((el) => el.remove());
      const text = clone.textContent || '';
      try {
        await navigator.clipboard.writeText(text);
        btn.textContent = 'Copied';
        btn.classList.add('done');
        setTimeout(() => {
          btn.textContent = 'Copy';
          btn.classList.remove('done');
        }, 1400);
      } catch (_) {}
    });
    pre.appendChild(btn);
  });
}

function wireHeadingAnchors() {
  document.querySelectorAll('.ew-main section[id] > h2, .ew-main h2[id]').forEach((h2) => {
    const id = h2.id || h2.parentElement?.id;
    if (!id || h2.querySelector('.ew-hanchor')) return;
    const a = document.createElement('a');
    a.className = 'ew-hanchor';
    a.href = `#${id}`;
    a.setAttribute('aria-label', 'Link to section');
    a.textContent = '¶';
    h2.appendChild(a);
  });
}

function wireLightbox() {
  const imgs = [...document.querySelectorAll('.ew-poster img, .ew-viz .ew-fig-img, .ew-fold img')];
  if (!imgs.length) return;
  const box = document.createElement('div');
  box.className = 'ew-lightbox';
  box.innerHTML = `<button class="ew-lightbox-close" type="button" aria-label="Close">×</button><img alt=""><div class="ew-lightbox-cap"></div>`;
  document.body.appendChild(box);
  const imgEl = box.querySelector('img');
  const capEl = box.querySelector('.ew-lightbox-cap');

  const close = () => {
    box.classList.remove('open');
    document.body.style.overflow = '';
    imgEl.src = '';
  };
  box.querySelector('.ew-lightbox-close').addEventListener('click', close);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.classList.contains('open')) close(); });

  imgs.forEach((im) => {
    im.addEventListener('click', () => {
      imgEl.src = im.currentSrc || im.src;
      imgEl.alt = im.alt || '';
      const fig = im.closest('figure');
      const cap = fig?.querySelector('figcaption');
      capEl.innerHTML = cap ? cap.innerHTML : '';
      box.classList.add('open');
      document.body.style.overflow = 'hidden';
    });
  });
}

function wireMath(options) {
  if (options.math === false) return;
  const render = window.renderMathInElement;
  const main = document.querySelector('.ew-main');
  if (typeof render !== 'function' || !main) return;
  render(main, {
    delimiters: [
      { left: '$$', right: '$$', display: true },
      { left: '$', right: '$', display: false },
    ],
    throwOnError: false,
    strict: 'ignore',
  });
}

export function initEditorialPage(options = {}) {
  const headerSlot = document.getElementById('site-header');
  if (headerSlot) headerSlot.outerHTML = buildHeader(options);

  const footerSlot = document.getElementById('site-footer');
  if (footerSlot) footerSlot.outerHTML = buildFooter(options.footer || options);

  wireMobileMenu();
  wireLangButtons();
  wireDualTocAndSpy();
  wireFootnotes();
  wireCopyButtons();
  wireHeadingAnchors();
  wireLightbox();
  wireMath(options);
}
