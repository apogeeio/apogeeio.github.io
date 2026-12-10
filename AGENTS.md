# Apogee Blog

个人博客与双语技术站点（Quarto Website，中英双语）。

## 文档与技能索引

- [DESIGN.md](./DESIGN.md) — Home / Blog / Note 栏目规范、Quarto 写法、双语路由与交互图降级标记。
- `$apogee-editorial-design` — 跨项目通用视觉设计、图表/动图选型与交互组件模板。
- `$apogee-publishing` — Obsidian 同步保真与知乎/小红书多平台发布契约（唯一规范源）。
- [PUBLISHING.md](./PUBLISHING.md) — 常用导出 CLI、`publishing-settings.json` 与 `tools/md2` 本地依赖说明。

## 常用命令

```bash
python3 scripts/new_post.py check
quarto render
python3 scripts/export_platforms.py zh/blog/<slug>/index.qmd --obsidian "<draft.md>"
```

## 核心边界

- 保留作者原稿措辞与语气，`description` 摘录正文开头原句或采用作者提供的文字；已有公开 URL 与中英路由保持兼容。
- 知乎与小红书默认以草稿形式交付；具体的样式模板、脚手架与检查脚本分别由 [styles.css](./styles.css)、[templates/posts/](./templates/posts/)、`scripts/` 与 `tools/` 实现。
