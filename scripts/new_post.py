#!/usr/bin/env python3
"""Scaffold and validate Apogee Blog / Note Quarto posts and bilingual routes."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from datetime import date as dt_date
from difflib import SequenceMatcher
from pathlib import Path
import re
import sys
import unicodedata

import html as html_mod
import json
from html_post import extract_post_meta, parse_html_post

REPO_ROOT = Path(__file__).resolve().parent.parent
POSTS_JSON = REPO_ROOT / "assets" / "posts.json"
TEMPLATES_DIR = REPO_ROOT / "templates" / "posts"

SECTIONS = ("blog", "note")
LEGACY_REDIRECT_SLUGS = {"first-post", "ape-and-rpe"}
LEGACY_HTML_SLUGS = {"wsp-1", "pixelbench", "blindtest"}
LOCAL_REF_RE = re.compile(
    r'<(?:img|script|link|video|source)\b[^>]*\b(?:src|href|poster)=["\']([^"\']+)["\']',
    re.IGNORECASE,
)
SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
KNOWN_ROUTES_RE = re.compile(
    r"(var\s+knownBilingualPaths\s*=\s*new\s+Set\(\[\s*\n)(.*?)(\n\s*\]\);)",
    re.DOTALL,
)
MD_IMAGE_RE = re.compile(r"!\[[^\]]*\]\(([^)]+)\)")
HTML_IMG_SRC_RE = re.compile(r'<img\b[^>]*\bsrc=["\']([^"\']+)["\']', re.IGNORECASE)
POST_BODY_RE = re.compile(r'<div\b[^>]*\bclass=["\'][^"\']*\bpost-body\b[^"\']*["\']', re.IGNORECASE)
DETAIL_PLACEHOLDER_RE = re.compile(r"\[details(?=[ \t：:\]])[^\]\n]*\]", re.IGNORECASE)
TLDR_PREFIX_RE = re.compile(r"^(?:>\s*)?(?:\*\*)?TL;?DR(?:\*\*)?\s*[:：]?(?:\*\*)?(?=\s|$|(?<=[：:]))\s*", re.IGNORECASE)
DIVIDER_RE = re.compile(r"(?m)^[ \t]*---[ \t]*$")
CODE_BLOCK_RE = re.compile(r"(?ms)^([ \t]{0,3})(`{3,}|~{3,})[^\n]*\n.*?^\1\2[^\S\n]*(?=\n|$)")


@dataclass(frozen=True)
class ProseBlock:
    start: int
    end: int
    text: str
    key: str


PUNCT_NORMALIZE_TABLE = str.maketrans({
    "：": ":",
    "；": ";",
    "，": ",",
    "。": ".",
    "！": "!",
    "？": "?",
    "（": "(",
    "）": ")",
    "【": "[",
    "】": "]",
    "“": '"',
    "”": '"',
    "‘": "'",
    "’": "'",
    "「": '"',
    "」": '"',
    "『": '"',
    "』": '"',
    "—": "-",
    "–": "-",
})


def normalize_prose(text: str) -> str:
    """Ignore formatting and typographic punctuation differences while retaining wording and heading levels."""
    text = unicodedata.normalize("NFC", text).translate(PUNCT_NORMALIZE_TABLE)
    text = re.sub(r"</?(?:strong|b|em|i)\b[^>]*>|\*\*|__|`+", "", text, flags=re.IGNORECASE)
    text = re.sub(r"(?m)^[ \t]*>[ \t]*", "", text)
    text = re.sub(r"\\(?:begin|end)\{aligned\*?\}", "", text)
    if text.startswith("$$"):
        text = re.sub(r",?\s*\\(?:qquad|quad)\b|\\\\(?:\[[^\]]*\])?\s*", "", text).replace("&", "")
    return re.sub(r"\s+", "", text)


def prose_blocks(body: str) -> list[ProseBlock]:
    """Track author prose in reading order, including headings and display math."""
    def mask(match: re.Match[str]) -> str:
        return "\n" * match[0].count("\n")

    body = CODE_BLOCK_RE.sub(mask, body)
    body = re.sub(r"<!--.*?-->", mask, body, flags=re.DOTALL)
    lines = body.splitlines()
    blocks: list[ProseBlock] = []
    pending: list[str] = []
    start = 0
    in_math = False

    def flush(end: int) -> None:
        if pending:
            value = "\n".join(pending)
            blocks.append(ProseBlock(start, end, value, normalize_prose(value)))
            pending.clear()

    for index, line in enumerate(lines):
        stripped = line.strip()
        if in_math:
            pending.append(stripped)
            if stripped == "$$":
                in_math = False
                flush(index + 1)
            continue
        if stripped == "$$":
            flush(index)
            start, in_math = index, True
            pending.append(stripped)
            continue

        if (
            not stripped or stripped.startswith(":::") or DIVIDER_RE.fullmatch(stripped)
            or stripped.startswith("![[") or DETAIL_PLACEHOLDER_RE.fullmatch(stripped)
            or re.match(r"^</?(?:figure|div|p|h[1-6]|figcaption|img)\b", stripped)
        ):
            flush(index)
            continue
        image = re.fullmatch(r"!\[((?:\\.|[^\]])*)\]\(.+\)(?:\{[^}]*\})?", stripped)
        if image:
            flush(index)
            continue

        tldr = TLDR_PREFIX_RE.match(stripped)
        if tldr:
            flush(index)
            stripped = stripped[tldr.end():]
            if not stripped:
                continue
        heading = re.match(r"^#{1,6}\s+", stripped)
        if heading or re.match(r"^(?:[-*+]\s|\d+[.)]\s|\|)", stripped):
            flush(index)
        if not pending:
            start = index
        pending.append(stripped)
        if heading:
            flush(index + 1)
    flush(len(lines))
    while blocks and re.fullmatch(r"#{2,6}\d+", blocks[-1].key):
        blocks.pop()
    return blocks


def obsidian_prose(text: str) -> tuple[str, int, str | None]:
    """Read the note body, its original line offset and an optional title."""
    _, fields, body = parse_frontmatter(text)
    if not fields:
        body = text
    offset = len(text.splitlines()) - len(body.splitlines())
    h1 = re.match(r"\A(\s*)# ([^\n]+)\n?", body)
    if h1:
        # Leave blank lines in place so diagnostics and divider positions stay aligned.
        body = "\n" * h1[0].count("\n") + body[h1.end():]
    return body, offset, h1[2].strip() if h1 else fields.get("title")


def match_prose(source: str, target: str) -> tuple[list[ProseBlock], list[ProseBlock], dict[int, int]]:
    """Find an ordered correspondence for shared prose, allowing expanded Quarto material."""
    source_blocks, target_blocks = prose_blocks(source), prose_blocks(target)
    matcher = SequenceMatcher(
        None, [block.key for block in source_blocks], [block.key for block in target_blocks], autojunk=False,
    )
    matches = {
        i + shift: j + shift
        for i, j, count in matcher.get_matching_blocks()
        for shift in range(count)
    }
    return source_blocks, target_blocks, matches


def fidelity_errors(obsidian_path: Path, obsidian_text: str, qmd_path: Path, qmd_text: str) -> list[str]:
    source, offset, source_title = obsidian_prose(obsidian_text)
    _, fields, target = parse_frontmatter(qmd_text)
    blocks, _, matches = match_prose(source, target)
    errors = []
    if source_title and normalize_prose(source_title) != normalize_prose(fields.get("title", "")):
        errors.append(f"{obsidian_path}: author title differs from {qmd_path}: {source_title}")
    for index, block in enumerate(blocks):
        if index not in matches:
            line_span = str(offset + block.start + 1)
            if block.end > block.start + 1:
                line_span += f"–{offset + block.end}"
            errors.append(f"{obsidian_path}:{line_span}: author text missing or changed in {qmd_path}: {block.text}")
    return errors


def post_dir(section: str, slug: str, lang: str) -> Path:
    """Return the directory path for a given section, slug, and language."""
    return (REPO_ROOT / "zh" / section / slug) if lang == "zh" else (REPO_ROOT / section / slug)


def yaml_escape(value: str) -> str:
    """Escape backslashes and double quotes for YAML double-quoted strings."""
    return value.replace("\\", "\\\\").replace('"', '\\"')


def strip_fenced_and_comments(text: str) -> str:
    """Remove display code blocks and HTML comments while keeping raw {=html} content."""
    lines = text.splitlines(keepends=True)
    kept: list[str] = []
    fence_char: str | None = None
    fence_len = 0
    keep_raw_html = False

    for line in lines:
        stripped = line.lstrip()
        if fence_char is None:
            match = re.match(r"^(`{3,}|~{3,})(.*)$", stripped)
            if match:
                fence_char = match.group(1)[0]
                fence_len = len(match.group(1))
                keep_raw_html = bool(re.match(r"^\s*\{\s*=html\s*\}\s*$", match.group(2)))
                continue
            kept.append(line)
        else:
            close_match = re.match(rf"^({re.escape(fence_char)}{{{fence_len},}})\s*$", stripped)
            if close_match:
                fence_char = None
                fence_len = 0
                keep_raw_html = False
            elif keep_raw_html:
                kept.append(line)

    without_fences = "".join(kept)
    return re.sub(r"<!--.*?-->", "", without_fences, flags=re.DOTALL)


def unquote_yaml_scalar(raw: str) -> str:
    """Parse a single-line YAML scalar value, stripping optional quotes and comments."""
    val = raw.strip()
    if not val:
        return ""
    if val[0] == '"':
        m = re.match(r'^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$', val)
        if m:
            return m.group(1).replace('\\"', '"').replace("\\\\", "\\")
    if val[0] == "'":
        m = re.match(r"^'((?:[^']|'')*)'\s*(?:#.*)?$", val)
        if m:
            return m.group(1).replace("''", "'")
    return re.sub(r"\s+#.*$", "", val).strip()


def parse_frontmatter(text: str) -> tuple[str | None, dict[str, str], str]:
    """Return (raw_frontmatter, scalar_fields, body_text)."""
    match = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", text, flags=re.DOTALL)
    if not match:
        return None, {}, text

    raw_fm, body = match.group(1), match.group(2)
    fields: dict[str, str] = {}
    for line in raw_fm.splitlines():
        if not line.strip() or line.lstrip().startswith("#") or line[0].isspace():
            continue
        kv = re.match(r"^([A-Za-z0-9_-]+)\s*:(.*)$", line)
        if kv:
            key, val = kv.group(1), kv.group(2)
            fields[key] = unquote_yaml_scalar(val)
    return raw_fm, fields, body


def discover_bilingual_routes() -> set[str]:
    """Find all '<section>/<slug>' pairs that have both English and Chinese index.html posts."""
    routes: set[str] = set()
    for section in SECTIONS:
        en_dir = REPO_ROOT / section
        zh_dir = REPO_ROOT / "zh" / section
        if not en_dir.is_dir() or not zh_dir.is_dir():
            continue
        for entry in en_dir.iterdir():
            if not entry.is_dir() or entry.name in LEGACY_REDIRECT_SLUGS:
                continue
            slug = entry.name
            if (entry / "index.html").is_file() and (zh_dir / slug / "index.html").is_file():
                en_meta = extract_post_meta((entry / "index.html").read_text(encoding="utf-8"))
                zh_meta = extract_post_meta((zh_dir / slug / "index.html").read_text(encoding="utf-8"))
                if en_meta and zh_meta:
                    routes.add(f"{section}/{slug}")
    return routes


def _index_shell(lang: str, section: str, title: str, counterpart: str, body_inner: str, description: str = "") -> str:
    meta_d = f'\n  <meta name="description" content="{html_mod.escape(description, quote=True)}">' if description else ""
    return f"""<!doctype html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{html_mod.escape(title)}</title>{meta_d}
  <link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/web-kit/editorial-fonts-web.css">
  <link rel="stylesheet" href="/assets/web-kit/editorial-shell.css">
  <link rel="stylesheet" href="/assets/site-shell.css">
</head>
<body data-lang="{lang}" data-section="{section}" data-counterpart="{counterpart}">
  <div id="site-header"></div>

  <div class="ew-page-wide">
{body_inner}
  </div>

  <div id="site-footer"></div>

  <script type="module" src="/assets/site-boot.mjs"></script>
</body>
</html>
"""


def rebuild_indexes() -> int:
    """Scan all article HTML files with post-meta, write assets/posts.json and rebuild 6 index pages."""
    all_posts: list[dict] = []
    for p in collect_post_files([]):
        meta = extract_post_meta(p.read_text(encoding="utf-8"))
        if not meta:
            continue
        all_posts.append(meta)
    all_posts.sort(key=lambda x: (x.get("date", ""), x.get("slug", "")), reverse=True)
    POSTS_JSON.write_text(json.dumps(all_posts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    for lang in ("en", "zh"):
        is_zh = lang == "zh"
        blogs = [p for p in all_posts if p["lang"] == lang and p["section"] == "blog"]
        notes = [p for p in all_posts if p["lang"] == lang and p["section"] == "note"]
        if not blogs:
            continue

        main_b = blogs[0]
        side_b = blogs[1:3]
        rest_b = blogs[3:]
        side_html = "\n".join(
            f"""          <article class="ew-bento-card">
            <a class="ew-bento-media" href="{b['url']}" aria-hidden="true" tabindex="-1">
              <img src="{b['image']}" alt="" loading="lazy">
            </a>
            <time class="ew-bento-meta">{b['date']}</time>
            <h3 class="ew-bento-title"><a href="{b['url']}">{html_mod.escape(b['title'])}</a></h3>
          </article>"""
            for b in side_b
        )
        rest_html = "\n".join(
            f"""        <li>
          <time class="ew-home-rest-date">{b['date']}</time>
          <a class="ew-home-rest-title" href="{b['url']}">{html_mod.escape(b['title'])}</a>
        </li>"""
            for b in rest_b
        )
        lede = "Apogee — 轨道上距离地球最远的点。创造远行之物。" if is_zh else "Apogee — the point in orbit farthest from Earth. Building things that reach further."
        home_body = f"""    <section class="ew-home-hero">
      <div class="ew-home-title-row">
        <img class="ew-home-mark" src="/assets/apogee-mark.svg" alt="" aria-hidden="true">
        <h1>{"远地点 / Apogee" if is_zh else "Apogee"}</h1>
      </div>
      <p class="ew-home-lede">{html_mod.escape(lede)}</p>
      <nav class="ew-home-dock" aria-label="Links">
        <a class="ew-dock-link" href="https://github.com/apogeeio" rel="noopener noreferrer"><img src="/assets/home-icons/github.svg" alt=""><span>GitHub</span></a>
        <a class="ew-dock-link" href="https://www.zhihu.com/people/4mnlmy-5" rel="noopener noreferrer"><img src="/assets/home-icons/zhihu.svg" alt=""><span>{"知乎" if is_zh else "Zhihu"}</span></a>
        <a class="ew-dock-link" href="https://www.xiaohongshu.com/user/profile/6563e1b5000000000403a5f2" rel="noopener noreferrer"><img src="/assets/home-icons/xiaohongshu.svg" alt=""><span>{"小红书" if is_zh else "Xiaohongshu"}</span></a>
      </nav>
    </section>

    <section class="ew-home-section" aria-labelledby="home-blog-heading">
      <div class="ew-section-head">
        <h2 id="home-blog-heading">{"博客" if is_zh else "Blog"}</h2>
        <a class="ew-section-more" href="{"/zh/blog/" if is_zh else "/blog/"}">{"全部博客 →" if is_zh else "All posts →"}</a>
      </div>
      <div class="ew-bento">
        <article class="ew-bento-card ew-bento-main">
          <a class="ew-bento-media" href="{main_b['url']}" aria-hidden="true" tabindex="-1">
            <img src="{main_b['image']}" alt="" loading="eager">
          </a>
          <time class="ew-bento-meta">{main_b['date']}</time>
          <h3 class="ew-bento-title"><a href="{main_b['url']}">{html_mod.escape(main_b['title'])}</a></h3>
          <p class="ew-bento-desc">{html_mod.escape(main_b.get('description', ''))}</p>
        </article>
        <div class="ew-bento-side">
{side_html}
        </div>
      </div>
      <ul class="ew-home-rest">
{rest_html}
      </ul>
    </section>"""
        (REPO_ROOT / ("zh/index.html" if is_zh else "index.html")).write_text(
            _index_shell(lang, "home", "远地点 / Apogee" if is_zh else "Apogee", "/" if is_zh else "/zh/", home_body, lede),
            encoding="utf-8",
        )

        cards_html = "\n".join(
            f"""      <li class="ew-blog-card">
        <a class="ew-blog-card-link" href="{b['url']}">
          <div class="ew-blog-figure">
            <img src="{b['image']}" alt="" loading="lazy">
          </div>
          <p class="ew-blog-meta">{b['date']}</p>
          <h2 class="ew-blog-title">{html_mod.escape(b['title'])}</h2>
        </a>
      </li>"""
            for b in blogs
        )
        blog_lede = "长篇技术笔记、实验记录与评测思考。" if is_zh else "Long-form technical notes, experiments, and benchmarks."
        blog_body = f"""    <header class="ew-list-head">
      <h1>{"博客" if is_zh else "Blog"}</h1>
      <p class="ew-list-lede">{blog_lede}</p>
    </header>
    <ul class="ew-blog-list">
{cards_html}
    </ul>"""
        (REPO_ROOT / ("zh/blog/index.html" if is_zh else "blog/index.html")).write_text(
            _index_shell(lang, "blog", "博客 · Apogee" if is_zh else "Blog · Apogee", "/blog/" if is_zh else "/zh/blog/", blog_body, blog_lede),
            encoding="utf-8",
        )

        notes_html = "\n".join(
            f"""      <li class="ew-note-item">
        <a class="ew-note-link" href="{n['url']}">
          <time class="ew-note-date">{n['date']}</time>
          <div>
            <h2 class="ew-note-title">{html_mod.escape(n['title'])}</h2>
            <p class="ew-note-excerpt">{html_mod.escape(n.get('description', ''))}</p>
          </div>
        </a>
      </li>"""
            for n in notes
        )
        note_lede = "短篇想法与随记。" if is_zh else "Short thoughts and notes."
        note_body = f"""    <header class="ew-list-head">
      <h1>{"随笔" if is_zh else "Note"}</h1>
      <p class="ew-list-lede">{note_lede}</p>
    </header>
    <ul class="ew-note-list">
{notes_html}
    </ul>"""
        (REPO_ROOT / ("zh/note/index.html" if is_zh else "note/index.html")).write_text(
            _index_shell(lang, "note", "随笔 · Apogee" if is_zh else "Note · Apogee", "/note/" if is_zh else "/zh/note/", note_body, note_lede),
            encoding="utf-8",
        )
    return len(all_posts)


def resolve_local_asset(raw_target: str, post_file: Path) -> Path | None:
    """Resolve local asset target relative to repo root or post directory; None for remote URLs."""
    target = raw_target.strip()
    if target.startswith("<") and ">" in target:
        target = target[1 : target.index(">")].strip()
    else:
        target = re.split(r"\s+", target, maxsplit=1)[0]

    target = target.split("#", 1)[0].split("?", 1)[0].strip()
    if not target or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", target) or target.startswith(("data:", "#")):
        return None
    if target.startswith("/"):
        return REPO_ROOT / target.lstrip("/")
    return post_file.parent / target


def cmd_create(args: argparse.Namespace) -> int:
    """Scaffold new zero-framework HTML Blog or Note post(s) from templates/posts/."""
    section = args.section
    slug = args.slug
    if not SLUG_RE.match(slug):
        print(f"ERROR: Invalid slug '{slug}'. Use lowercase kebab-case.", file=sys.stderr)
        return 1

    post_date = args.date or dt_date.today().isoformat()
    if not DATE_RE.match(post_date):
        print(f"ERROR: Invalid date '{post_date}'. Expected YYYY-MM-DD.", file=sys.stderr)
        return 1

    langs = ["zh", "en"] if args.lang == "both" else [args.lang]
    en_exists = ("en" in langs) or (post_dir(section, slug, "en") / "index.html").is_file()
    zh_exists = ("zh" in langs) or (post_dir(section, slug, "zh") / "index.html").is_file()
    is_bilingual = en_exists and zh_exists

    targets = []
    for lang in langs:
        dest_dir = post_dir(section, slug, lang)
        dest_file = dest_dir / "index.html"
        if dest_file.exists():
            print(f"ERROR: Target already exists: {dest_file.relative_to(REPO_ROOT)}", file=sys.stderr)
            return 1
        tpl_path = TEMPLATES_DIR / f"{section}-{lang}.html"
        if not tpl_path.is_file():
            print(f"ERROR: Missing template file: {tpl_path.relative_to(REPO_ROOT)}", file=sys.stderr)
            return 1
        title = (args.title_zh if lang == "zh" else args.title_en) or slug
        url_path = f"/zh/{section}/{slug}/" if lang == "zh" else f"/{section}/{slug}/"
        counterpart = (f"/{section}/{slug}/" if lang == "zh" else f"/zh/{section}/{slug}/") if is_bilingual else (f"/{section}/" if lang == "zh" else f"/zh/{section}/")
        lang_pill = ""
        if is_bilingual:
            zh_url = f"/zh/{section}/{slug}/"
            en_url = f"/{section}/{slug}/"
            zh_attr = ' aria-current="page"' if lang == "zh" else ' lang="zh"'
            en_attr = ' aria-current="page"' if lang == "en" else ' lang="en"'
            lang_pill = (
                '<div class="ew-lang" role="group" aria-label="Language">'
                f'<a href="{zh_url}"{zh_attr}>中文</a>'
                f'<a href="{en_url}"{en_attr}>EN</a>'
                "</div>"
            )
        meta = {
            "title": title,
            "date": post_date,
            "author": "Apogee",
            "lang": lang,
            "section": section,
            "slug": slug,
            "url": url_path,
            "image": "",
            "description": "",
            "counterpart": counterpart,
        }
        rendered = (
            tpl_path.read_text(encoding="utf-8")
            .replace("__TITLE__", html_mod.escape(title))
            .replace("__DATE__", post_date)
            .replace("__DESCRIPTION__", "")
            .replace("__COUNTERPART__", counterpart)
            .replace("__LANG_PILL__", lang_pill)
            .replace("__META_JSON__", json.dumps(meta, ensure_ascii=False))
        )
        targets.append((dest_dir, dest_file, rendered))

    if args.dry_run:
        for _, dest_file, _ in targets:
            print(f"[dry-run] Would create {dest_file.relative_to(REPO_ROOT)}")
        return 0

    for dest_dir, dest_file, content in targets:
        dest_dir.mkdir(parents=True, exist_ok=True)
        if section == "blog":
            (dest_dir / "assets").mkdir(exist_ok=True)
        dest_file.write_text(content, encoding="utf-8")
        print(f"Created {dest_file.relative_to(REPO_ROOT)}")

    count = rebuild_indexes()
    print(f"Rebuilt assets/posts.json and 6 static index pages ({count} posts).")
    return 0


def collect_post_files(raw_paths: list[str]) -> list[Path]:
    """Collect zero-framework post index.html files (excluding redirect stubs)."""
    if not raw_paths:
        files: list[Path] = []
        for pattern in (
            "blog/*/index.html",
            "zh/blog/*/index.html",
            "note/*/index.html",
            "zh/note/*/index.html",
        ):
            for p in sorted(REPO_ROOT.glob(pattern)):
                if p.parent.name in LEGACY_REDIRECT_SLUGS:
                    continue
                files.append(p)
        return files

    collected: list[Path] = []
    for raw in raw_paths:
        p = Path(raw)
        if not p.is_absolute():
            p = (REPO_ROOT / p).resolve()
        if p.is_dir():
            p = p / "index.html"
        if p.is_file():
            collected.append(p)
        else:
            print(f"ERROR: Post file not found: {raw}", file=sys.stderr)
    return collected


def validate_post(post_file: Path) -> tuple[list[str], list[str]]:
    """Validate a single zero-framework HTML post; return (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    rel = post_file.relative_to(REPO_ROOT).as_posix() if post_file.is_relative_to(REPO_ROOT) else str(post_file)
    section = post_file.parent.parent.name
    text = post_file.read_text(encoding="utf-8")

    try:
        meta = extract_post_meta(text)
    except json.JSONDecodeError as exc:
        return [f"{rel}: Invalid post-meta JSON: {exc}"], warnings
    if not meta:
        return [f"{rel}: Missing <script id=\"post-meta\"> JSON block"], warnings

    if not meta.get("title"):
        errors.append(f"{rel}: Missing or empty 'title' in post-meta")
    post_date = meta.get("date", "")
    if not post_date or not DATE_RE.match(post_date):
        errors.append(f"{rel}: Invalid or missing 'date' ({post_date!r}); expected YYYY-MM-DD")

    if section == "blog" and not meta.get("image"):
        warnings.append(f"{rel}: Blog post has no 'image' field in post-meta")
    if meta.get("image"):
        resolved = resolve_local_asset(meta["image"], post_file)
        if resolved is not None and not resolved.is_file():
            errors.append(f"{rel}: post-meta image not found on disk: {meta['image']}")

    if "/__web-kit/" in text or "/__katex/" in text:
        errors.append(f"{rel}: Contains dev-server route (/__web-kit/ or /__katex/)")

    for match in LOCAL_REF_RE.finditer(text):
        target = match.group(1)
        if "${" in target:
            continue
        resolved = resolve_local_asset(target, post_file)
        if resolved is not None and not resolved.exists():
            errors.append(f"{rel}: Missing local asset reference: {target}")

    cp = meta.get("counterpart", "")
    if cp:
        cp_file = REPO_ROOT / cp.lstrip("/") / "index.html"
        if not cp_file.is_file():
            errors.append(f"{rel}: counterpart target missing on disk: {cp}")

    return errors, warnings


def cmd_check(args: argparse.Namespace) -> int:
    """Validate HTML posts, local assets, bilingual counterparts, and posts.json sync."""
    files = collect_post_files(args.paths)
    if args.paths and len(files) != len(args.paths):
        return 1
    if args.obsidian and len(files) != 1:
        print("ERROR --obsidian requires exactly one HTML post.", file=sys.stderr)
        return 1

    all_errors: list[str] = []
    all_warnings: list[str] = []

    for post_file in files:
        errs, warns = validate_post(post_file)
        all_errors.extend(errs)
        all_warnings.extend(warns)
        if args.obsidian:
            source = args.obsidian.expanduser()
            try:
                source_text = source.read_text(encoding="utf-8")
            except OSError as error:
                all_errors.append(str(error))
            else:
                raw_html = post_file.read_text(encoding="utf-8")
                _, body_md = parse_html_post(raw_html)
                all_errors.extend(fidelity_errors(source, source_text, post_file, body_md))

    if not args.paths:
        if not POSTS_JSON.is_file():
            all_errors.append("assets/posts.json is missing (run `python3 scripts/new_post.py rebuild-index`)")
        else:
            indexed = json.loads(POSTS_JSON.read_text(encoding="utf-8"))
            disk_urls = {
                extract_post_meta(p.read_text(encoding="utf-8")).get("url")
                for p in files
            }
            indexed_urls = {item.get("url") for item in indexed}
            if disk_urls != indexed_urls:
                all_errors.append(f"assets/posts.json out of sync with disk posts (missing={disk_urls - indexed_urls}, extra={indexed_urls - disk_urls})")

    for warn in all_warnings:
        print(f"WARN  {warn}")
    for err in all_errors:
        print(f"ERROR {err}")

    print(f"Checked {len(files)} post(s): {len(all_errors)} error(s), {len(all_warnings)} warning(s).")
    return 1 if all_errors else 0


def cmd_rebuild_index(_args: argparse.Namespace) -> int:
    count = rebuild_indexes()
    print(f"Rebuilt assets/posts.json and 6 static index pages ({count} posts).")
    return 0


def build_parser() -> argparse.ArgumentParser:
    """Build CLI argument parser."""
    parser = argparse.ArgumentParser(description="Apogee zero-framework Blog & Note scaffolding and validator.")
    subparsers = parser.add_subparsers(dest="command", required=True)

    create_p = subparsers.add_parser("create", help="Create new Blog or Note HTML skeleton(s) from templates/posts/.")
    create_p.add_argument("section", choices=SECTIONS, help="Target section: blog or note.")
    create_p.add_argument("slug", help="URL slug in lowercase kebab-case.")
    create_p.add_argument("--title-zh", help="Chinese article title.")
    create_p.add_argument("--title-en", help="English article title.")
    create_p.add_argument("--date", help="Publish date YYYY-MM-DD (default: today).")
    create_p.add_argument("--lang", choices=("both", "zh", "en"), default="both", help="Languages to scaffold.")
    create_p.add_argument("--dry-run", action="store_true", help="Print actions without writing files.")
    create_p.set_defaults(func=cmd_create)

    check_p = subparsers.add_parser("check", help="Validate HTML posts, assets, counterparts, and posts.json.")
    check_p.add_argument("paths", nargs="*", help="Optional post file or directory paths to check.")
    check_p.add_argument("--obsidian", type=Path, help="Compare one post with its Obsidian source.")
    check_p.set_defaults(func=cmd_check)

    rebuild_p = subparsers.add_parser("rebuild-index", help="Rebuild assets/posts.json and the 6 static index pages.")
    rebuild_p.set_defaults(func=cmd_rebuild_index)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
