(function () {
  var scriptUrl = document.currentScript.src;
  var siteRoot = new URL('../', scriptUrl);
  var knownBilingualPaths = new Set([
    'blog/nanshan-campus',
    'blog/wsp-1',
    'blog/pixelbench',
    'blog/blindtest',
    'blog/positional-encoding',
    'blog/seeing-or-knowing',
    'blog/a-share-clustering',
    'blog/sts2-infra',
    'note/sparser-smarter',
    'note/embodied-benchmark-rant',
    'note/low-hanging-fruit'
  ]);

  function initSiteChrome() {
    var segments = window.location.pathname.slice(siteRoot.pathname.length).split('/');
    var htmlLang = document.documentElement.lang.toLowerCase().split('-')[0];
    var isZhPath = segments[0] === 'zh';
    var isZh = htmlLang ? htmlLang === 'zh' : isZhPath;
    var section = segments[isZhPath ? 1 : 0];
    var isBlogSection = section === 'blog' || section === 'posts';
    var isNoteSection = section === 'note';
    var isHomeSection = !isBlogSection && !isNoteSection;
    var canonicalSection = isBlogSection ? 'blog' : (isNoteSection ? 'note' : '');
    var currentPrefix = isZh ? 'zh/' : '';
    var counterpartPrefix = isZh ? '' : 'zh/';

    document.querySelectorAll('.navbar-brand').forEach(function (brandLink) {
      brandLink.href = new URL(currentPrefix + 'index.html', siteRoot);
    });

    // Left navbar links: strictly 3 language-specific links
    var leftLinks = document.querySelectorAll('.navbar-nav.me-auto .nav-link');
    if (leftLinks.length >= 3) {
      var navItems = [
        {
          el: leftLinks[0],
          text: isZh ? '主页' : 'Home',
          href: new URL(currentPrefix + 'index.html', siteRoot),
          active: isHomeSection
        },
        {
          el: leftLinks[1],
          text: isZh ? '博客' : 'Blog',
          href: new URL(currentPrefix + 'blog/index.html', siteRoot),
          active: isBlogSection
        },
        {
          el: leftLinks[2],
          text: isZh ? '随笔' : 'Note',
          href: new URL(currentPrefix + 'note/index.html', siteRoot),
          active: isNoteSection
        }
      ];

      navItems.forEach(function (item) {
        var span = item.el.querySelector('.menu-text') || item.el;
        span.textContent = item.text;
        item.el.href = item.href;
        item.el.classList.toggle('active', item.active);
        if (item.active) {
          item.el.setAttribute('aria-current', 'page');
        } else {
          item.el.removeAttribute('aria-current');
        }
      });
    }

    var fallbackPage = canonicalSection ? canonicalSection + '/index.html' : 'index.html';
    var fallbackUrl = new URL(counterpartPrefix + fallbackPage, siteRoot);
    var slug = segments[isZhPath ? 2 : 1];
    var isDetailSlug = Boolean(canonicalSection && slug && slug !== 'index.html');
    var counterpartUrl = isDetailSlug
      ? new URL(counterpartPrefix + canonicalSection + '/' + slug + '/index.html', siteRoot)
      : fallbackUrl;
    var initialCounterpartUrl = (isDetailSlug && knownBilingualPaths.has(canonicalSection + '/' + slug))
      ? counterpartUrl
      : fallbackUrl;

    var langSwitchAnchors = [];
    var langLink = document.querySelector('.navbar-nav.ms-auto .nav-link');
    if (langLink) {
      var langLabel = isZh ? 'EN' : '中文';
      var langTitle = isZh ? 'Switch to English' : '切换到中文';
      var langSpan = langLink.querySelector('.menu-text') || langLink;
      langSpan.textContent = langLabel;
      langLink.href = initialCounterpartUrl;
      langLink.setAttribute('aria-label', langTitle);
      langLink.title = langTitle;
      langLink.lang = isZh ? 'en' : 'zh';
      langLink.classList.remove('active');
      langLink.removeAttribute('aria-current');
      langSwitchAnchors.push(langLink);
    }

    var article = document.querySelector('main#quarto-document-content');
    if (article && article.querySelector('img:is([data-figure-title], figure img)')) {
      import(new URL('image-viewer.js?v=2', scriptUrl)).then(function (viewer) {
        viewer.initImageViewer(article);
      });
    }

    if (article && article.querySelector('.pe-viz')) {
      import(new URL('pe-interactive.js', scriptUrl)).then(function (demos) {
        demos.mountDemos(article);
      });
    }

    if (article && article.querySelector('.mx-viz')) {
      import(new URL('metric-x-interactive.js?v=4', scriptUrl)).then(function (mx) {
        mx.mountMetricX(article);
      });
    }

    var colorSwitch = document.querySelector('.quarto-color-scheme-toggle');
    if (colorSwitch && isZh) {
      colorSwitch.setAttribute('aria-label', '切换深色模式');
      colorSwitch.title = '切换深色模式';
    }

    // Article header eyebrow (breadcrumb + segmented EN | 中文 pill) & Busuanzi view counter
    var isArticlePage = !document.body.classList.contains('page-home') && !document.body.classList.contains('page-blog');
    var titleHeader = document.getElementById('title-block-header');
    if (isArticlePage && titleHeader) {
      if (canonicalSection && !titleHeader.querySelector('.article-eyebrow')) {
        var eyebrow = document.createElement('div');
        eyebrow.className = 'article-eyebrow';

        var breadcrumb = document.createElement('nav');
        breadcrumb.className = 'article-breadcrumb';
        breadcrumb.setAttribute('aria-label', isZh ? '面包屑导航' : 'Breadcrumb');

        var sectionAnchor = document.createElement('a');
        sectionAnchor.href = new URL(currentPrefix + canonicalSection + '/index.html', siteRoot);
        sectionAnchor.textContent = canonicalSection === 'blog' ? (isZh ? '博客' : 'Blog') : (isZh ? '随笔' : 'Note');

        var sep = document.createElement('span');
        sep.className = 'crumb-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '›';

        var currentSpan = document.createElement('span');
        currentSpan.className = 'crumb-current';
        var h1El = titleHeader.querySelector('h1.title');
        currentSpan.textContent = h1El ? h1El.textContent.trim() : document.title;

        breadcrumb.appendChild(sectionAnchor);
        breadcrumb.appendChild(sep);
        breadcrumb.appendChild(currentSpan);

        var langGroup = document.createElement('div');
        langGroup.className = 'article-lang-switch';
        langGroup.setAttribute('role', 'group');
        langGroup.setAttribute('aria-label', isZh ? '语言切换' : 'Language');

        var enEl;
        var zhEl;
        if (!isZh) {
          enEl = document.createElement('span');
          enEl.className = 'lang-seg active';
          enEl.setAttribute('aria-current', 'true');
          enEl.textContent = 'EN';

          zhEl = document.createElement('a');
          zhEl.className = 'lang-seg';
          zhEl.href = initialCounterpartUrl;
          zhEl.lang = 'zh';
          zhEl.textContent = '中文';
          langSwitchAnchors.push(zhEl);
        } else {
          enEl = document.createElement('a');
          enEl.className = 'lang-seg';
          enEl.href = initialCounterpartUrl;
          enEl.lang = 'en';
          enEl.textContent = 'EN';
          langSwitchAnchors.push(enEl);

          zhEl = document.createElement('span');
          zhEl.className = 'lang-seg active';
          zhEl.setAttribute('aria-current', 'true');
          zhEl.textContent = '中文';
        }

        langGroup.appendChild(enEl);
        langGroup.appendChild(zhEl);

        eyebrow.appendChild(breadcrumb);
        eyebrow.appendChild(langGroup);
        titleHeader.insertBefore(eyebrow, titleHeader.firstChild);
      }

      if (!document.getElementById('busuanzi_container_page_pv')) {
        var readingLabel = isZh ? '阅读' : 'Views';
        var counterHtml =
          '<span class="reading article-reading-count" id="busuanzi_container_page_pv" style="display:none">' +
          '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">' +
          '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>' +
          readingLabel + ' <span id="busuanzi_value_page_pv"></span></span>';
        var titleMeta = titleHeader.querySelector('.quarto-title-meta');
        var readingContainer = document.createElement('div');
        readingContainer.className = titleMeta ? 'article-reading-meta' : 'article-reading-row';
        readingContainer.innerHTML = counterHtml;
        (titleMeta || titleHeader).appendChild(readingContainer);
      }
    }

    if (isDetailSlug && langSwitchAnchors.length > 0) {
      fetch(counterpartUrl, { method: 'HEAD' }).then(function (response) {
        var target = response.ok && !response.redirected ? counterpartUrl : fallbackUrl;
        langSwitchAnchors.forEach(function (anchor) {
          anchor.href = target;
        });
      }).catch(function () {
        // Keep the initial destination when the network is unavailable.
      });
    }

    // Dark-band two-ended footer + site-wide visitor counters
    var navFooter = document.querySelector('.nav-footer');
    if (navFooter) {
      var copyText = isZh
        ? '© 2026 Apogee. 保留所有权利。'
        : '© 2026 Apogee. All rights reserved.';
      var pvLabel = isZh ? '总访问量' : 'Total visits';
      var uvLabel = isZh ? '访客数' : 'Visitors';

      navFooter.innerHTML =
        '<div class="site-footer-band">' +
        '  <div class="site-footer-left">' +
        '    <div class="site-footer-brand">Apogee</div>' +
        '    <div class="site-footer-links">' +
        '      <a href="mailto:apogeeio42@gmail.com">apogeeio42@gmail.com</a>' +
        '    </div>' +
        '  </div>' +
        '  <div class="site-footer-right">' +
        '    <div class="traffic site-footer-traffic">' +
        '      <span id="busuanzi_container_site_pv" style="display:none">' + pvLabel + ' <span id="busuanzi_value_site_pv"></span></span>' +
        '      <span id="busuanzi_container_site_uv" style="display:none">' + uvLabel + ' <span id="busuanzi_value_site_uv"></span></span>' +
        '    </div>' +
        '    <p class="site-footer-copy">' + copyText + '</p>' +
        '  </div>' +
        '</div>';
    }

    // Load Busuanzi after counter containers exist in DOM
    if (!document.querySelector('script[data-busuanzi]')) {
      var bsz = document.createElement('script');
      bsz.src = 'https://busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js';
      bsz.async = true;
      bsz.setAttribute('data-busuanzi', 'true');
      document.head.appendChild(bsz);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSiteChrome);
  } else {
    initSiteChrome();
  }
})();
