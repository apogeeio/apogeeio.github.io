# Apogee 发布命令与本地配置

Obsidian 原稿保真、`---` 分隔语义、`L3/L2/L1` 展示面规则及知乎/小红书交付规范均以 **`$apogee-publishing`** 为唯一规范源。本文档只记录本仓库的常用命令、配置文件与本地渲染依赖。

## 常用命令

```bash
# 本地静态预览（零构建）
python3 -m http.server 4173 --bind 127.0.0.1

# 创建双语 HTML 骨架并刷新 assets/posts.json 与 6 个索引页
python3 scripts/new_post.py create blog <slug> --title-zh "中文标题" --title-en "English Title"

# 校验文章元数据、本地资源、双语对应关系（及可选 Obsidian 原稿一致性）
python3 scripts/new_post.py check
python3 scripts/new_post.py check zh/blog/<slug>/index.html --obsidian "<draft.md>"

# 导出知乎（Markdown / HTML / DOCX）与小红书（note.md / PNG 卡片 / 拼图预览）
python3 scripts/export_platforms.py zh/blog/<slug>/index.html --obsidian "<draft.md>"
node tools/render-xhs.mjs "<note.md>" "<cards-dir>"
```

常用参数（`scripts/export_platforms.py`）：
- `--no-render`：仅生成 `zhihu.md` 与 `xiaohongshu/note.md`、标题及文案（不依赖 `tools/md2`）。
- `--output-dir <dir>`：指定输出目录（默认为 `exports/`）。
- `--image-map <map.json>`：映射原稿文件名到本地图片文件名。
- `--xhs-include-details`：在小红书卡片中保留折叠细节。
- `--xhs-title "<短标题>"`：当原文章标题超过小红书 20 字上限时提供自然凝练的短标题。
- `--xhs-no-card1-tldr`：仅在 `caption.txt` 保留 TL;DR，不在卡片 1 开头重复插入引用块。

## 配置与 `tools/md2` 依赖

- [publishing-settings.json](./publishing-settings.json) 控制小红书卡片样式、字号行距、署名与导流文案。
- 完整渲染知乎 HTML/DOCX 及小红书 PNG 卡片依赖本地工具 `tools/md2`（因属于外部仓库，已在 `.gitignore` 中忽略）。若在新的机器上需要完整渲染：

```bash
git clone https://github.com/brycewang-stanford/md2.git tools/md2
```

并按 `tools/md2` 说明完成依赖安装与构建；未安装 `tools/md2` 时可使用 `--no-render` 先行生成纯文本导出文件。
