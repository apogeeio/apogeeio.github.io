# Apogee Blog

个人博客与双语技术站点（零框架、零构建静态 HTML/CSS/ESM，中英双语）。

## 文档与技能索引

- [DESIGN.md](./DESIGN.md) — Home / Blog / Note 栏目规范、静态 HTML 写法、双语路由与交互图降级标记。
- `$apogee-editorial-design` — 跨项目通用视觉设计、`web-kit` 网页组件与 `motion-kit` 动图语言。
- `$apogee-publishing` — Obsidian 同步保真与知乎/小红书多平台发布契约（唯一规范源）。
- [PUBLISHING.md](./PUBLISHING.md) — 常用导出 CLI、`publishing-settings.json` 与 `tools/md2` 本地依赖说明。

## 常用命令

```bash
# 本地预览（无需构建）
python3 -m http.server 4173 --bind 127.0.0.1

# 校验全站 HTML、元数据、本地资源与双语路由
python3 scripts/new_post.py check

# 导出知乎与小红书草稿
python3 scripts/export_platforms.py zh/blog/<slug>/index.html --obsidian "<draft.md>"
```

## 核心边界

- 保留作者原稿措辞与语气，`description` 摘录正文开头原句或采用作者提供的文字；已有公开 URL 与中英路由保持兼容。
- 知乎与小红书默认以草稿形式交付；全站共享样式位于 [assets/web-kit/](./assets/web-kit/) 与 [assets/site-shell.css](./assets/site-shell.css)，索引元数据位于 [assets/posts.json](./assets/posts.json)。
