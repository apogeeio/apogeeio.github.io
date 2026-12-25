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

// Add GitHub link to footer metadata
const footMeta = document.querySelector('.ew-foot-meta');
if (footMeta && !footMeta.querySelector('a[href*="github.com/apogeeio"]')) {
  const gh = document.createElement('a');
  gh.href = 'https://github.com/apogeeio';
  gh.textContent = 'GitHub';
  gh.rel = 'noopener noreferrer';
  footMeta.prepend(gh);
}

// Load Umami Cloud analytics (skips localhost)
const isLocalhost = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
if (!isLocalhost && !document.querySelector('script[data-website-id]')) {
  const umami = document.createElement('script');
  umami.src = 'https://cloud.umami.is/script.js';
  umami.defer = true;
  umami.setAttribute('data-website-id', 'd7dccdfa-a3c3-42b9-b7b3-fef06c96e82f');
  umami.setAttribute('data-domains', 'apogeeio.github.io');
  document.head.appendChild(umami);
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
