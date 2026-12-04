# Apogee 站点设计与内容规范（DESIGN.md）

本文档是 **远地点 / Apogee** 个人网站（[https://apogeeio.github.io/](https://apogeeio.github.io/)）视觉风格、版式结构与内容写法的唯一规范。凡新建文章、改动页面组件或排查样式问题，均以此为准。

---

## 1. 设计定位与参考基准

- **美学风格**：Epoch / GM2 极简编辑部风格，克制留白、清晰字阶、低饱和蓝色点缀、高对比黑灰文字。
- **文章页对照基准**：对齐 [wenhaochai.com](https://wenhaochai.com/) 长文排版节奏（如 `ddcm-video.html`）——居中阅读列、左侧纤细目录、柔和引语与摘要块、Booktabs 学术表格。
- **实现架构**：
  - 构建引擎：[Quarto](https://quarto.org/) Website（`litera` 浅色主题 / `darkly` 深色主题）。
  - 唯一全站样式表：[styles.css](./styles.css)。
  - 交互与导航chrome：[assets/site-chrome.js](./assets/site-chrome.js)（双语路径识别、眉毛行面包屑与分段语言胶囊、Busuanzi 阅读/访问统计、深色底栏）。
  - 目录级默认配置：`blog/_metadata.yml`、`zh/blog/_metadata.yml`、`note/_metadata.yml`、`zh/note/_metadata.yml`。

---

## 2. Design Tokens

### 2.1 色彩系统（浅色 / 深色）

全部定义在 [styles.css](./styles.css) `:root` 与 `body.quarto-dark` 中：

| Token | 浅色模式 | 深色模式（`body.quarto-dark`） | 用途 |
| --- | --- | --- | --- |
| `--paper` | `#FFFFFF` | `#181A1C` | 页面主背景 |
| `--paper-2` | `#F8F9FA` | `#202327` | 次级表面 / 图表容器底色 |
| `--paper-3` | `#F1F3F4` | `#2A2E33` | 行内代码、语言开关底槽、悬停底色 |
| `--ink` | `#202124` | `#E8EAED` | 主标题、重点文字、Booktabs 顶底线 |
| `--ink-2` | `#3C4043` | `#C4C7C5` | 正文、摘要文本、次级导航链接 |
| `--ink-3` | `#5F6368` | `#9AA0A6` | 日期、图注、目录项、阅读量等辅助信息 |
| `--rule` | `#DADCE0` | `#3C4043` | 段落分割短横线 `<hr>` |
| `--rule-2` | `#E8EAED` | `#2D3136` | 顶栏底边、列表分割线、表格行线、目录细竖线 |
| `--accent` | `#1A73E8` | `#8AB4F8` | 导航激活条、目录激活项、链接悬停高亮 |
| `--accent-hover` | `#1967D2` | `#AECBFA` | 链接悬停状态 |
| `--link-line` | `rgba(26, 115, 232, 0.35)` | `rgba(138, 180, 248, 0.42)` | 正文链接底部柔和下划线 |
| `--mint` | `#D3E3FD` | `#1E3A5F` | 激活态语言胶囊底色、引用块左边框 |
| `--mint-2` | `#C2D7FB` | `#284C7A` | 语言胶囊悬停底色 |
| `--mint-ink` | `#041E49` | `#D2E3FC` | 语言胶囊文字 |
| `--tint` | `#E8F0FE` | `#1A2738` | TL;DR 柔和提示块背景 |
| `--tint-ink` | `#0B57D0` | `#A8C7FA` | TL;DR 标签标题文字 |
| `--deep` | `#202124` | `#121416` | 底部通栏深色页脚背景 |
| `--deep-ink` | `#E8EAED` | `#E8EAED` | 页脚链接与次级高对比文字 |
| `--deep-muted` | `#9AA0A6` | `#9AA0A6` | 页脚访客统计与版权说明 |
| `--deep-rule` | `#3C4043` | `#2D3136` | 页脚链接下划线及暗色顶边框 |

### 2.2 字体、尺度与图表色板

- **全局字体（`--reading-font`）**：
  `'Hanken Grotesk', system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif`
  - **全站统一无衬线字体**（所有 Blog 与 Note 正文均使用 `--reading-font`，不使用衬线体），数字统一开启 `font-variant-numeric: tabular-nums`。
- **关键布局尺度**：
  - 站点容器最大宽度 `--site-max`: `1180px`
  - 站点左右留白 `--site-gutter`: `clamp(20px, 4vw, 56px)`
  - 文章主栏宽度 `--reading-width`: `760px`
- **图表色板**：`--chart-blue` (`#1A73E8`)、`--chart-teal` (`#00A5A6`)、`--chart-green` (`#1E8E3E`)、`--chart-magenta` (`#E03D90`)、`--chart-orange` (`#E37400`)、`--chart-purple` (`#9334E6`)、`--chart-red` (`#D93025`)、`--chart-brown` (`#8D6E63`)。

---

## 3. 页面框架与栏目定位

### 3.1 顶栏与页脚

- **顶栏（Masthead）**：高度 `68px`（移动端 `60px`），仅保留细底边 `1px solid var(--rule-2)`。左侧为 `Apogee` 标志与标题；右侧固定 3 项导航（`Home / Blog / Note`，中文为 `主页 / 博客 / 随笔`）及暗色模式切换按钮。
  - 在**文章/随笔详情页**，顶栏语言切换按钮（`.navbar-nav.ms-auto`）自动隐藏，语言切换统一收拢至文章眉毛行右侧的单一 `EN | 中文` 分段胶囊。
- **页脚（Footer）**：`var(--deep)` 深色通栏；左侧仅保留 **`Apogee`** 标题与 **`apogeeio42@gmail.com`** 邮箱链接；右侧显示 Busuanzi 全站访问统计与版权信息。

### 3.2 首页与两大内容栏目

| 页面 / 栏目 | 路径 | 定位 | 列表模板与默认行为 |
| --- | --- | --- | --- |
| **首页** | `index.qmd`<br>`zh/index.qmd` | 品牌引入 + 静默外链 + Blog 精选 | 顶部标题、`.home-lede`、`.home-dock`；下方接 `templates/home-blog-bento.ejs`：2:1 Bento 网格（最新 1 篇左主位带 `description`，次新 2 篇右侧堆叠，其余文章放底部日期列表）。 |
| **Blog / 博客** | `blog/`<br>`zh/blog/` | 长篇技术笔记、实验记录与评测思考 | 通过 `*/_metadata.yml` 默认开启左侧目录（`toc: true`）。列表用 `templates/blog-cards.ejs`：左 240px `16:9` 白底框图（`object-fit: contain`）+ 右日期与标题。 |
| **Note / 随笔** | `note/`<br>`zh/note/` | 短篇想法与随记，**不限定主题** | 通过 `*/_metadata.yml` 默认关闭目录（`toc: false`）。列表用 `templates/note-list.ejs`：极简三段行布局（128px 日期 + 标题 + 最多 2 行原文摘录）。 |

---

## 4. 文章详情页排版规范

- **对称居中主栏**：主栏恒定为 `760px`（`--reading-width`）。当屏幕宽度 `>= 1220px` 且存在侧边目录时，页面采用 `minmax(180px, 1fr) minmax(0, 760px) minmax(180px, 1fr)` 对称三栏，确保有无 TOC 的文章主栏水平位置完全对齐。
- **左侧粘性目录（TOC）**：
  - `max-width: 200px`，贴合主栏左侧（`column-gap: clamp(24px, 3.06vw, 44px)`），起始位置与正文区齐平（`margin-top: clamp(148px, 16vh, 188px)`）。
  - 隐藏 `#toc-title`（不显示“该页面内容”），使用 `13px` 字号、默认 `opacity: 0.85`、`1px solid var(--rule-2)` 细竖线、激活项左边框 `2px solid var(--accent)`，并清除 TOC 链接中 `<code>` 的底色与缩字号。
- **文章头部（`#title-block-header`）**：
  1. 眉毛行 `.article-eyebrow`：左侧 `栏目 › 文章标题` 面包屑，右侧 `EN | 中文` 分段胶囊。
  2. 主标题 `h1`：`clamp(32px, 4.4vw, 46px)`，字重 `600`，`text-wrap: balance`。
  3. 单行元信息：作者 · 日期 · 眼睛图标与阅读数。
  4. 标题头底部**不设硬分割线**（`border-bottom: 0; margin-bottom: 36px;`）。
- **正文、字阶与锚点**：
  - 正文字号 `17px`（`<= 600px` 为 `16px`），中文行高 `1.72`、英文 `1.66`，段间距 `margin: 0 0 20px`。
  - `h2`：`clamp(24px, 2.8vw, 30px)`，字重 `600`，`margin: 2.8em 0 0.7em`。
  - `h3`：`clamp(21px, 2.4vw, 26px)`，字重 `600`，`margin: 2.4em 0 0.65em`。
  - `.anchorjs-link`：默认 `opacity: 0.45`、无下划线。
  - 正文链接：墨色 `var(--ink)` + 柔和蓝色下划线 `1px solid var(--link-line)`，悬停转为 `var(--accent)`。

---

## 5. 标准组件写法速查（纯 QMD）

所有新文章一律采用标准 Quarto Markdown，**无需手动编写 HTML 包装或引入多余 CSS**。

### 5.1 极简 Frontmatter

由于 `blog/`、`zh/blog/`、`note/`、`zh/note/` 下的 `_metadata.yml` 已自动设定 `author`、`lang` 与 `toc`，单篇文章只需写：

```yaml
# Blog 长文
---
title: "文章标题"
date: "2026-12-04"
image: assets/cover.png
description: "摘录正文开头一两句话，若为首页 Bento 主位展示则建议保留"
---
```

```yaml
# Note 随笔（toc 默认 false）
---
title: "随笔标题"
date: "2026-12-04"
description: "直接摘录正文开头原文，勿由 AI 改写或总结。"
---
```

### 5.2 开篇引语与 TL;DR

```markdown
> 文章引子或背景说明，渲染为 3px 浅蓝（`--mint`）左边框引用块。

::: {.tldr}
**TL;DR**

用一两句话概括核心结论（可选组件）。
:::
```

### 5.3 配图与自动编号图注

```markdown
![图注文字，系统会自动加上“图 1：”或“Figure 1. ”编号并支持点击放大。](assets/fig-overview.png)
```

- 也可按需附加 `data-figure-title="短标题"`、`fig-alt="..."` 与宽高属性以配合 PhotoSwipe 灯箱说明。
- 封面图优先级：Frontmatter `image:` 指定的路径（建议与正文首图一致）。

### 5.4 Booktabs 学术表格、公式与脚注

```markdown
| 方法 | 指标 A | 指标 B |
| --- | ---: | ---: |
| Baseline | 58.3% | 68,342 |
| Ours | 100.0% | 1,730 |
```

- 标准 Markdown 表格自动获得 Booktabs 三线样式（顶部 `2px` 墨线、表头 `1px` 细线、行间 `1px var(--rule-2)` 细线、末行 `2px` 墨线，无背景填充、无竖线）。
- 行内公式用 `$...$`，独立公式块用 `$$...$$`（窄屏自动允许局部横向滚动）。
- 正文引用格式采用加粗简称配脚注角标：`例如 **NoPE**[^nope]`；在文末直接列出 `[^nope]: 文献与链接`。**不要手写 `### 参考文献` 标题**，Quarto 会自动生成文末脚注分隔线与脚注区。

---

## 6. 新建文章工作流与严禁事项

### 6.1 标准发布流

1. **生成双语骨架并登记路由**：可通过本地脚手架工具（若工作区存在 `scripts/new_post.py`）或直接基于 `templates/posts/` 模板创建文章目录（`blog/<slug>/`、`zh/blog/<slug>/` 或 `note/<slug>/`、`zh/note/<slug>/`）：
   ```bash
   python3 scripts/new_post.py create blog my-topic \
     --title-zh "中文标题" \
     --title-en "English Title"
   ```
   （随笔把 `blog` 替换为 `note`；若手动从 `templates/posts/` 复制创建，需同步将中英双语路径 `<section>/<slug>` 登记到 [assets/site-chrome.js](./assets/site-chrome.js) 的 `knownBilingualPaths`。）
2. **编写正文并核对检查**：
   ```bash
   python3 scripts/new_post.py check   # 若本地存在该检查脚本
   quarto render
   ```

### 6.2 严禁事项（Do-Not List）

1. **严禁 AI 自写简介**：`description` 必须摘录正文开头的真实原句（或由作者亲自提供）；尚无正文时保留空值或占位，绝不由 AI 杜撰概括或宣传语。
2. **严禁给 Note 栏目附加主题限定**：Note 仅定位为“短篇想法与随记”，不限制研究领域或体裁。
3. **严禁在新文章引入 `/assets/article.css` 或手写 `<div class="post-body">`**（仅 `wsp-1`、`pixelbench`、`blindtest` 三篇早期交互式博文作为历史遗留保留）。
4. **严禁在 `.qmd` 正文残留多平台切分标记**：`---\n---\n---`、`---\n---` 或用于切分的单行 `---` 仅用于外部草稿切分，不得留在网站 `.qmd` 正文中（网站正文中单行 `---` 会被渲染为 200px 居中分割线）。
5. **严禁在文章内嵌全局覆盖样式**：不得在单篇文章的 YAML `include-in-header` 或正文里插入篡改字体、主栏宽度、全局颜色或隐藏全站导航的 `<style>` 标签。
