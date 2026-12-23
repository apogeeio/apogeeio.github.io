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
      { id: 'lang', label: 'EN', href: counterpart },
    ]
  : [
      { id: 'home', label: 'Home', href: '/' },
      { id: 'blog', label: 'Blog', href: '/blog/' },
      { id: 'note', label: 'Note', href: '/note/' },
      { id: 'lang', label: '中文', href: counterpart },
    ];

initEditorialPage({
  brand: 'Apogee',
  logoSrc: '/assets/apogee-mark.svg',
  brandHref: isZh ? '/zh/' : '/',
  active: section,
  nav,
  footer: { brand: 'Apogee', year: 2026 },
});

// Add GitHub link to footer metadata
const footMeta = document.querySelector('.ew-foot-meta');
if (footMeta && !footMeta.querySelector('a[href*="github.com/apogeeio"]')) {
  const gh = document.createElement('a');
  gh.href = 'https://github.com/apogeeio';
  gh.textContent = 'GitHub';
  gh.rel = 'noopener noreferrer';
  footMeta.prepend(gh);
}

// Mark main language switch nav link with lang attribute for accessibility
const langNav = document.querySelector(`.ew-nav a[href="${counterpart}"]`);
if (langNav) langNav.setAttribute('lang', isZh ? 'en' : 'zh');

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
