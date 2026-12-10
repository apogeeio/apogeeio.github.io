# Apogee 站点设计

## 阅读体验

网站采用 Epoch / GM2 编辑式阅读布局：版心居中，宽屏目录放在左侧留白中，导航和文章元数据保持克制。
统一使用高对比墨色、少量蓝色、等宽数字和舒适的中英文字距，并保持深浅主题清晰可读。
图表本身负责表达结构和变化，定义、方法与结论由正文和图注承载。

[styles.css](./styles.css) 是站点字体、色彩、版心、目录及组件的具体实现。
跨项目通用的图表选型、动图语言与交互控件示范见 `$apogee-editorial-design`。

## Home / Blog / Note

| 栏目 | 读者看到的内容 | 具体参考 |
| --- | --- | --- |
| Home / 主页 | 简洁的个人介绍与外链、精选 Blog 入口及按日期浏览的其余文章 | [首页列表](./templates/home-blog-bento.ejs) |
| Blog / 博客 | 长篇技术笔记、实验与评测；列表以配图、日期和标题引导，正文支持左侧目录 | [博客列表](./templates/blog-cards.ejs) · [中文默认项](./zh/blog/_metadata.yml) · [英文默认项](./blog/_metadata.yml) |
| Note / 随笔 | 主题不限的短篇想法与随记；列表呈现日期、标题和原文摘录，正文以连续阅读为主 | [随笔列表](./templates/note-list.ejs) · [中文默认项](./zh/note/_metadata.yml) · [英文默认项](./note/_metadata.yml) |

文章头显示栏目路径、标题、作者与日期；存在中英对应稿时，语言切换直接跳转到另一语言版本。
双语对照入口登记在 [assets/site-chrome.js](./assets/site-chrome.js) 的 `knownBilingualPaths` 中，历史路径和重定向保持兼容。

## 标准 Quarto Markdown

[templates/posts/](./templates/posts/) 提供 Blog、Note 的中英起始写法，栏目级 `_metadata.yml` 提供语言、作者和目录默认值。
新文章统一使用站点共享样式与 Quarto 原生组件，避免引入局部覆盖全站字体、版心或导航的样式；历史 HTML 文章继续保持兼容。

```markdown
---
title: "文章标题"
date: "2026-12-08"
image: assets/overview.png
description: "正文开头的原句"
---

> 作者写的开篇引语。

::: {.tldr}
**TL;DR**

作者已有的摘要。
:::

## 正文章节

![作者图注。](assets/overview.png)

| 方法 | 指标 |
| --- | ---: |
| Baseline | 58.3% |

行内公式用 $x_i$，独立公式用 `$$` 块。引用用 **简称**[^source]。

[^source]: 文献信息与原始链接。
```

Blog 的 `image` 用于列表封面（通常取正文首图），正文图片通过标准 Markdown 图注承载说明，表格沿用 Booktabs 三线样式，参考文献直接保留文末脚注定义由 Quarto 生成。

## 交互图与非交互降级标记

当文章嵌入交互式可视化时，同时提供折叠、懒加载的 `L2`（动图）或 `L1`（静态大图）降级展示面，供非交互端、离线归档及导出脚本读取。[scripts/export_platforms.py](./scripts/export_platforms.py) 支持以下两种标记方式：

1. **推荐（Editorial HTML，对应 `$apogee-editorial-design` 与 `sts2-ai`）**：
   在 ```` ```{=html} ```` 块内使用 `<figure class="ef-figure">`，以 `<figcaption>` 写主图注，并将降级图放在折叠的 `<details class="ef-more ef-fallback">` 内（内含 `<img>`：`.gif` 自动识别为 `L2`，静态图识别为 `L1`；也可直接在 `<figure>` 上标注 `data-l2` / `data-l1`）。
2. **兼容（Quarto Div / OJS，如 `a-share-clustering`）**：
   使用 `::: {.ojs-panel}` 紧邻 `::: {.callout-note .mx-fallback-callout collapse="true" appearance="minimal" icon="false"}`，内含 `L2` / `L1` 标签及对应图片。

## 内容与路由一致性

- 新文章优先使用 [scripts/new_post.py](./scripts/new_post.py) 生成骨架、核对双语路由与静态资源，并在构建前运行 `quarto render` 检查。
- `description` 摘录正文开头原句或作者提供的文字（尚无正文时留空）。Obsidian 原稿同步、分篇分隔语义及知乎/小红书多平台规则以 `$apogee-publishing` 为准。
