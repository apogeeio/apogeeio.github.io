# Apogee 站点设计

## 零框架阅读体验

全站采用零框架、零构建静态 HTML/CSS/ESM（无 Quarto /无 Bootstrap）：版心居中，宽屏目录放在左侧留白，导航和元数据保持克制。
视觉体系统一为 **亮橙 `#FF631F`（文字链接 `#D4470C`）× 暖象牙 `#FFFFFF`/`#FAF8F5`/`#F3EFEA` × 暖炭墨 `#1C1917`/`#443E3A`/`#78716C`**，品牌标志为 `4A` 远地点符号 [assets/apogee-mark.svg](./assets/apogee-mark.svg)（已同步至 [assets/favicon.svg](./assets/favicon.svg)）。
排版使用小红书宋韵宋体（`Georgia, "Source Serif 4", "Songti SC", "Noto Serif SC", "Source Han Serif SC", STSong, serif`），KaTeX 公式保留原生数学衬线，代码、KPI 与刻度使用 `JetBrains Mono`（`tabular-nums`）。

共享实现：
- [assets/web-kit/](./assets/web-kit/) — 与 `$apogee-editorial-design` 同步的核心排版、壳层、交互线稿图表组件。
- [assets/site-shell.css](./assets/site-shell.css) — 站点首页、博客卡片、随笔列表、遗留 HTML 正文容器与语义色别名。
- [assets/site-boot.mjs](./assets/site-boot.mjs) — 顶部导航、页脚、中英切换链接、PhotoSwipe 与 `pe-interactive.js` 自动挂载。
- [assets/vendor/katex/](./assets/vendor/katex/) — 本地静态自带 KaTeX 渲染器与字体，零外部构建依赖。
- [assets/posts.json](./assets/posts.json) — 全站文章索引数据源（用于 `new_post.py` 自动更新首页/列表页）。

## Home / Blog / Note

| 栏目 | 静态页面 | 说明 |
| --- | --- | --- |
| Home / 主页 | [index.html](./index.html) · [zh/index.html](./zh/index.html) | 个人介绍、外链栏、Bento 1+2 精选博客与其余归档 |
| Blog / 博客 | [blog/index.html](./blog/index.html) · [zh/blog/index.html](./zh/blog/index.html) | 配图卡片列表；正文支持宽屏左侧 Sticky 目录与脚注浮层 |
| Note / 随笔 | [note/index.html](./note/index.html) · [zh/note/index.html](./zh/note/index.html) | 日期、标题与原文摘录的短篇随记列表 |

每篇正式文章在 `<head>` 内包含 `<script type="application/json" id="post-meta">{...}</script>`，声明 `title`、`date`、`author`、`lang`、`section`、`slug`、`url`、`image`、`description`、`counterpart`。
双语文章在文章头 `.ew-lang` 与顶栏导航内直接以 `<a href>` 互相跳转；单语言页面切到对方栏目索引页。历史重定向 HTML 继续保持兼容。

## 交互图与非交互降级标记

交互式可视化需在折叠、懒加载的抽屉内提供 `L2`（动图）或 `L1`（静态大图）降级展示面，供非交互端、离线归档及 [scripts/export_platforms.py](./scripts/export_platforms.py) 读取：

```html
<figure class="ew-viz" id="fig-demo" data-l2="assets/demo.gif" data-l1="assets/demo.png">
  <!-- L3 interactive markup -->
  <figcaption>主图注</figcaption>
</figure>
<details class="ew-fold ef-fallback">
  <summary>展开查看：非交互式展示面（GIF 动图 / 静态全景图）</summary>
  <div class="ew-fold-body">
    <p class="ew-fold-kicker"><b>L2</b> · 动态演进 GIF</p>
    <img src="assets/demo.gif" alt="..." loading="lazy">
    <p class="ew-fold-kicker"><b>L1</b> · 静态全景大图</p>
    <img src="assets/demo.png" alt="..." loading="lazy">
  </div>
</details>
```

同时也兼容 `ef-figure` 内嵌 `<details class="ef-more ef-fallback">` 的写法（如 `sts2-ai`、`nanshan-campus`）。

## 校验与发布

- 新增文章使用 [scripts/new_post.py](./scripts/new_post.py) `create` 从 [templates/posts/](./templates/posts/) 生成静态 HTML 骨架并自动刷新 `assets/posts.json` 与 6 个静态索引页。
- 提交前运行 `python3 scripts/new_post.py check` 校验元数据、本地资源、内部链接与双语对应关系。
- 推送 `main` 后，[.github/workflows/pages.yml](./.github/workflows/pages.yml) 直接复制静态文件上传 GitHub Pages，无需构建命令。
