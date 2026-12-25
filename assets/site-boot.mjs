import { initEditorialPage } from '/assets/web-kit/editorial-shell.mjs';

const body = document.body;
const isZh = (document.documentElement.lang || body.dataset.lang || 'en').toLowerCase().startsWith('zh');
const section = body.dataset.section || '';
const counterpart = body.dataset.counterpart || (isZh ? '/' : '/zh/');

const nav = isZh
  ? [
      { id: 'home', label: '主页', href: '/zh/' },
      { id: 'blog', label: '博客', href: '/zh/blog/' },
      { id: 'note', label: '随笔', href: '/zh/note/' },
    ]
  : [
      { id: 'home', label: 'Home', href: '/' },
      { id: 'blog', label: 'Blog', href: '/blog/' },
      { id: 'note', label: 'Note', href: '/note/' },
    ];

initEditorialPage({
  brand: 'Apogee',
  logoSrc: '/assets/apogee-mark.svg',
  brandHref: isZh ? '/zh/' : '/',
  active: section,
  nav,
  footer: { brand: 'Apogee', email: 'apogeeio42@gmail.com', year: 2026 },
});

// Add GitHub link and Busuanzi site-wide counters to footer metadata
const footMeta = document.querySelector('.ew-foot-meta');
if (footMeta && !footMeta.querySelector('a[href*="github.com/apogeeio"]')) {
  const gh = document.createElement('a');
  gh.href = 'https://github.com/apogeeio';
  gh.textContent = 'GitHub';
  gh.rel = 'noopener noreferrer';
  footMeta.prepend(gh);
}
if (footMeta && !document.getElementById('busuanzi_container_site_pv')) {
  const pvLabel = isZh ? '总访问量' : 'Total visits';
  const uvLabel = isZh ? '访客数' : 'Visitors';
  const traffic = document.createElement('span');
  traffic.className = 'ew-foot-traffic';
  traffic.innerHTML =
    `<span id="busuanzi_container_site_pv" style="display:none">${pvLabel} <span id="busuanzi_value_site_pv"></span></span>` +
    `<span id="busuanzi_container_site_uv" style="display:none">${uvLabel} <span id="busuanzi_value_site_uv"></span></span>`;
  footMeta.prepend(traffic);
}

// Inject per-page view counter (Busuanzi) into article eyebrow
const eyebrow = document.querySelector('.ew-head .ew-eyebrow');
if (document.getElementById('post-meta') && eyebrow && !document.getElementById('busuanzi_container_page_pv')) {
  const readingLabel = isZh ? '阅读' : 'Views';
  const counter = document.createElement('span');
  counter.className = 'ew-reading-count';
  counter.id = 'busuanzi_container_page_pv';
  counter.style.display = 'none';
  counter.innerHTML =
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7">' +
    '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' +
    `${readingLabel} <span id="busuanzi_value_page_pv"></span>`;
  eyebrow.append(counter);
}

// Load Busuanzi after counter containers exist in DOM
if (!document.querySelector('script[data-busuanzi]')) {
  const bsz = document.createElement('script');
  bsz.src = 'https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js';
  bsz.async = true;
  bsz.setAttribute('data-busuanzi', 'true');
  document.head.appendChild(bsz);
}

// Inject unified language switch capsule into the fixed top-right nav slot
const navEl = document.getElementById('ew-site-nav');
if (navEl && !navEl.querySelector('.ew-lang')) {
  const zhHref = isZh ? location.pathname : counterpart;
  const enHref = isZh ? counterpart : location.pathname;
  const pill = document.createElement('div');
  pill.className = 'ew-lang ew-topbar-lang';
  pill.setAttribute('role', 'group');
  pill.setAttribute('aria-label', 'Language');
  pill.innerHTML = isZh
    ? `<a href="${zhHref}" aria-current="page">中文</a><a href="${enHref}" lang="en">EN</a>`
    : `<a href="${zhHref}" lang="zh">中文</a><a href="${enHref}" aria-current="page">EN</a>`;
  navEl.append(pill);
}

const main = document.querySelector('.ew-main');
if (main) {
  if (main.querySelector('.pe-viz')) {
    import('/assets/pe-interactive.js').then((mod) => mod.mountDemos(main));
  }
  if (main.querySelector('a[data-image-viewer], [data-figure-title]')) {
    import('/assets/image-viewer.js?v=2').then((mod) => mod.initImageViewer(main));
  }
}

window.dispatchEvent(new CustomEvent('apogee:ready'));
