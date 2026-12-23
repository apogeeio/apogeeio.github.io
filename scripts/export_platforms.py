#!/usr/bin/env python3
"""Export Apogee Quarto posts to Zhihu and Xiaohongshu."""

from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import dataclass, field
from hashlib import sha256
import html
import json
import os
import re
import shutil
import subprocess
import tempfile
import unicodedata
import zipfile
from pathlib import Path
from string import punctuation
from urllib.parse import quote, unquote, urlsplit

from html_post import parse_html_post
from new_post import (
    CODE_BLOCK_RE,
    DETAIL_PLACEHOLDER_RE,
    DIVIDER_RE,
    TLDR_PREFIX_RE,
    fidelity_errors,
    match_prose,
    obsidian_prose,
    parse_frontmatter,
)

DEFAULT_SITE_URL = "https://apogeeio.github.io"
APPENDIX_HEADING = re.compile(r"^#{2,3}[ \t]+(?:参考文献|References|附录|Appendix)(?=[ \t：:]|$)", re.MULTILINE)
FOOTNOTE_REFERENCE = re.compile(r"\[\^([^\]\r\n]+)\]")
FOOTNOTE_DEFINITION = re.compile(
    r"^\[\^([^\]\r\n]+)\]:[ \t]*([^\n]*(?:\n(?:[ \t]*\n)*(?: {4}|\t)[^\n]*)*)\n?",
    re.MULTILINE,
)


DIV_OPEN = re.compile(r"^\s*:{3,}\s*\{([^}]+)\}\s*$")
DIV_CLOSE = re.compile(r"^\s*:{3,}\s*$")
COLLAPSED = re.compile(r"""\bcollapse\s*=\s*(?:"true"|'true'|true)(?=\s|$)""")
MARKDOWN_IMAGE = (
    r"!\[(?P<alt>(?:\\.|[^\]\\\n])*)\]\("
    r"(?P<dest><[^>\n]+>|(?:\\.|[^()\n]|\([^()\n]*\))+?)\)"
)
IMAGE_RE = re.compile(MARKDOWN_IMAGE + r"(?:\{(?P<attrs>[^}\n]*)\})?")
WIKILINK_IMAGE = r"!\[\[(?P<wiki>[^\]\n]+)\]\]"
IMAGE_REFERENCE_RE = re.compile(WIKILINK_IMAGE + "|" + IMAGE_RE.pattern)
FIGURE_RE = re.compile(r"<figure\b([^>]*)>(.*?)</figure>", re.IGNORECASE | re.DOTALL)
FIGCAPTION_RE = re.compile(r"<figcaption\b[^>]*>(.*?)</figcaption>", re.IGNORECASE | re.DOTALL)
DETAILS_FALLBACK_RE = re.compile(r"<details\b([^>]*)>(.*?)</details>", re.IGNORECASE | re.DOTALL)
HTML_IMG_TAG_RE = re.compile(r"<img\b([^>]+)>", re.IGNORECASE | re.DOTALL)
RAW_HTML_FENCE_RE = re.compile(
    r"\A\s*(`{3,}|~{3,})[ \t]*\{\s*=html\s*\}[ \t]*\r?\n(.*?)\r?\n[ \t]*\1[^\S\n]*\s*\Z",
    re.DOTALL,
)
SURFACE_LABEL = re.compile(r"^\s*(?:<p\b[^>]*>\s*|#{1,6}\s+|\*\*)?(L[12])\b", re.IGNORECASE)
DEFAULT_VAULT = Path("~/Documents/Obsidian Vault").expanduser()
DIVIDER_RUN = re.compile(r"(?m)^[ \t]*---[ \t]*$(?:\n(?:[ \t]*\n)*[ \t]*---[ \t]*$)*")


def markdown_segments(text: str):
    """Yield source offsets, spans and whether each span is a fenced code block."""
    start = 0
    for fence in CODE_BLOCK_RE.finditer(text):
        yield start, text[start:fence.start()], False
        yield fence.start(), fence[0], True
        start = fence.end()
    yield start, text[start:], False


def outside_code(text: str, transform) -> str:
    return "".join(part if fenced else transform(part) for _, part, fenced in markdown_segments(text))


def divider_runs(text: str):
    for offset, part, fenced in markdown_segments(text):
        if not fenced:
            for match in DIVIDER_RUN.finditer(part):
                yield offset + match.start(), offset + match.end(), len(DIVIDER_RE.findall(match[0]))


def without_code(text: str) -> str:
    return CODE_BLOCK_RE.sub(lambda match: "\n" * match[0].count("\n"), text)


def image_target(destination: str) -> str:
    if destination.startswith("<"):
        return destination[1:-1]
    destination = re.sub(r"""\s+(?:"[^"]*"|'[^']*')$""", "", destination.strip())
    return re.sub(r"\\([() ])", r"\1", destination)


def image_markdown(alt: str, target: str) -> str:
    if re.search(r"[\s()]", target):
        target = f"<{target}>"
    return f"![{alt}]({target})"


def rewrite_zhihu_public_urls(text: str, repo_root: Path, site_url: str) -> tuple[str, list[str], list[str]]:
    """Use published image URLs in Zhihu's Markdown import file."""
    repo_root = repo_root.resolve()
    site_url = site_url.rstrip("/")
    unpublished_dirs = {"exports", "docs", "tools", "scripts", "templates", "_site", ".quarto"}
    public_urls: list[str] = []
    unpublished_local_images: list[str] = []

    def replace(match: re.Match[str]) -> str:
        target = image_target(match["dest"])
        if target.lower().startswith(("http://", "https://")):
            public_urls.append(target)
            return match[0]
        if target.lower().startswith("data:"):
            return match[0]

        path = repo_root / Path(target).expanduser()
        # Repeated local images carry a fragment only to keep md2 media entries distinct.
        duplicate = re.search(r"#apogee-image-\d+$", target)
        if duplicate and not path.is_file():
            path = repo_root / Path(target[:duplicate.start()]).expanduser()
        path = path.resolve()
        if path.is_relative_to(repo_root):
            relative = path.relative_to(repo_root)
            if relative.parts and relative.parts[0] not in unpublished_dirs:
                url = f"{site_url}/{quote(relative.as_posix(), safe='/')}"
                public_urls.append(url)
                return image_markdown(match["alt"], url)

        unpublished_local_images.append(target)
        return match[0]

    rewritten = outside_code(text, lambda part: IMAGE_RE.sub(replace, part))
    return rewritten, public_urls, unpublished_local_images


def image_suffix(target: str) -> str:
    if target.startswith("data:image/"):
        return "." + target.split("/", 1)[1].split(";", 1)[0]
    return Path(urlsplit(target).path).suffix.lower()


@dataclass
class QuartoDiv:
    attributes: str
    children: list[str | QuartoDiv] = field(default_factory=list)

    def has_class(self, name: str) -> bool:
        return f".{name}" in self.attributes.split()


def parse_quarto_divs(body: str) -> QuartoDiv:
    root = QuartoDiv("")
    stack = [root]

    def read_lines(text: str) -> None:
        for line in text.splitlines(keepends=True):
            opening = DIV_OPEN.fullmatch(line)
            if opening:
                div = QuartoDiv(opening[1])
                stack[-1].children.append(div)
                stack.append(div)
            elif DIV_CLOSE.fullmatch(line):
                if len(stack) == 1:
                    raise ValueError("Unmatched Quarto div fence")
                stack.pop()
            else:
                stack[-1].children.append(line)

    for _, part, fenced in markdown_segments(body):
        if fenced:
            stack[-1].children.append(part)
        else:
            read_lines(part)
    if len(stack) != 1:
        raise ValueError(f"Unclosed Quarto div: {stack[-1].attributes}")
    return root


def extract_tldr(text: str) -> tuple[str, str]:
    """Return author TL;DR text and the remaining text."""
    visible = without_code(text)
    lines = text.splitlines(keepends=True)
    for index, line in enumerate(visible.splitlines()):
        opening = DIV_OPEN.fullmatch(line)
        if opening and ".tldr" in opening[1].split():
            end = next((i for i in range(index + 1, len(lines)) if DIV_CLOSE.fullmatch(lines[i])), len(lines))
            return tldr_div_text("".join(lines[index + 1:end])), "".join(lines[:index] + lines[end + 1:])
        prefix = TLDR_PREFIX_RE.match(line.strip())
        if not prefix:
            continue
        first_line = line.strip()[prefix.end():]
        stop = index + 1
        if not first_line:
            while stop < len(lines) and not lines[stop].strip():
                stop += 1
        quoted = line.lstrip().startswith(">")
        paragraphs = [first_line] if first_line else []
        while stop < len(lines):
            continuation = lines[stop].strip()
            if quoted:
                if not continuation.startswith(">"):
                    break
                continuation = re.sub(r"^>\s?", "", continuation)
            elif not continuation or re.match(r"^(?:#|:::|---$|!\[)", continuation):
                break
            paragraphs.append(continuation)
            stop += 1
        return "\n".join(paragraphs), "".join(lines[:index] + lines[stop:])
    return "", text


def tldr_div_text(content: str) -> str:
    content = content.strip()
    label = TLDR_PREFIX_RE.match(content)
    return content[label.end():].strip() if label else content


def tldr_quote(tldr: str) -> str:
    first, *rest = tldr.split("\n")
    return "\n".join([f"> **TL;DR**：{first}", *(f"> {line}" if line else ">" for line in rest)])


def html_attr(attrs: str, name: str) -> str:
    match = re.search(rf"""\b{re.escape(name)}\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", attrs, re.IGNORECASE)
    if not match:
        return ""
    return html.unescape(match.group(1) if match.group(1) is not None else match.group(2) if match.group(2) is not None else match.group(3))


def plain_html_text(fragment: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", fragment))).strip()


def extract_raw_html_block(node: str) -> str | None:
    match = RAW_HTML_FENCE_RE.fullmatch(node)
    return match.group(2) if match else None


def html_figure_surfaces(raw_html: str) -> tuple[dict[str, tuple[str, str]], str] | None:
    """Extract caption and L2/L1 fallback surfaces from an editorial HTML <figure> block."""
    fig_open = re.search(r"<figure\b([^>]*)>", raw_html, re.IGNORECASE)
    if not fig_open:
        return None

    caption_match = FIGCAPTION_RE.search(raw_html)
    caption = plain_html_text(caption_match.group(1)) if caption_match else ""
    safe_caption = caption.replace("]", r"\]")
    surfaces: dict[str, tuple[str, str]] = {}

    for details_match in DETAILS_FALLBACK_RE.finditer(raw_html):
        attrs = details_match.group(1)
        class_attr = html_attr(attrs, "class").split()
        if "ef-fallback" not in class_attr:
            continue
        label = ""
        for line in details_match.group(2).splitlines():
            label_match = SURFACE_LABEL.match(line)
            if label_match:
                label = label_match.group(1).lower()
            for image in IMAGE_RE.finditer(line):
                target = image_target(image["dest"])
                suffix = image_suffix(target)
                tier = "l2" if suffix == ".gif" else (label or "l1")
                alt = safe_caption or image["alt"]
                surfaces.setdefault(tier, (alt, target))
            for img_tag in HTML_IMG_TAG_RE.finditer(line):
                img_attrs = img_tag.group(1)
                target = html_attr(img_attrs, "src").strip()
                if not target or target.lower().startswith("data:"):
                    continue
                suffix = image_suffix(target)
                tier = "l2" if suffix == ".gif" else (label or "l1")
                raw_alt = html_attr(img_attrs, "alt").replace("]", r"\]")
                surfaces.setdefault(tier, (safe_caption or raw_alt, target))

    for attr in re.finditer(r"""\bdata-(l[12])\s*=\s*(["'])(.*?)\2""", fig_open.group(1), re.IGNORECASE):
        surfaces.setdefault(attr.group(1).lower(), (safe_caption, html.unescape(attr.group(3))))

    if not surfaces:
        return None
    return surfaces, caption


def project_interactive_surfaces(
    surfaces: dict[str, tuple[str, str]],
    caption: str,
    platform: str,
    interactive_link: str,
) -> str:
    """Project an interactive figure's fallback surfaces onto Zhihu or Xiaohongshu."""
    selected = (surfaces.get("l2") or surfaces.get("l1")) if platform == "zhihu" else surfaces.get("l1")
    chunks: list[str] = []
    if selected:
        alt, target = selected
        is_gif = image_suffix(target) == ".gif"
        if is_gif != (platform == "zhihu" and "l2" in surfaces):
            raise ValueError(f"Invalid {platform} interactive fallback format: {target}")
        attrs = "{.xhs-l1}" if platform == "xhs" else ""
        chunks.append(f"\n{image_markdown(alt, target)}{attrs}\n\n")
    elif platform == "zhihu" and caption:
        chunks.append(f"\n{caption}\n\n")
    if platform == "zhihu":
        chunks.append(f"{interactive_link}\n\n")
    return "".join(chunks)


def figure_surfaces(panel: str, fallback: str) -> tuple[dict[str, tuple[str, str]], str]:
    """Read alternate assets for a single interactive figure."""
    surfaces: dict[str, tuple[str, str]] = {}
    caption_match = FIGCAPTION_RE.search(panel)
    caption = plain_html_text(caption_match[1]) if caption_match else ""
    label = ""
    for line in without_code(fallback).splitlines():
        label_match = SURFACE_LABEL.match(line)
        if label_match:
            label = label_match[1].lower()
        for image in IMAGE_RE.finditer(line):
            target = image_target(image["dest"])
            suffix = image_suffix(target)
            tier = "l2" if suffix == ".gif" else label
            if tier:
                surfaces.setdefault(tier, (image["alt"] or caption, target))
    figure = FIGURE_RE.search(panel)
    if figure:
        for attr in re.finditer(r"""\bdata-(l[12])\s*=\s*(["'])(.*?)\2""", figure[1], re.IGNORECASE):
            surfaces.setdefault(attr[1].lower(), (caption.replace("]", r"\]"), attr[3]))
    return surfaces, caption


def render_quarto(root: QuartoDiv, platform: str, blog_url: str, include_details: bool = False) -> str:
    """Project each Quarto div and interactive slot onto one platform."""
    interactive_link = f"交互图 · [查看博客原文]({blog_url})"
    rendered = []
    nodes = iter(enumerate(root.children))
    for index, node in nodes:
        if isinstance(node, str):
            if re.match(r"^\s*`{3,}\{ojs\}", node):
                if platform == "zhihu":
                    rendered.append(f"\n{interactive_link}\n\n")
            elif platform in ("zhihu", "xhs") and (raw_html := extract_raw_html_block(node)) and (parsed := html_figure_surfaces(raw_html)):
                surfaces, caption = parsed
                rendered.append(project_interactive_surfaces(surfaces, caption, platform, interactive_link))
            else:
                rendered.append(node)
            continue

        if node.has_class("ojs-panel") or node.has_class("mx-fallback-callout"):
            panel = "" if node.has_class("mx-fallback-callout") else render_quarto(node, "source", blog_url)
            fallback = node if node.has_class("mx-fallback-callout") else None
            if fallback is None:
                following = index + 1
                while following < len(root.children):
                    sibling = root.children[following]
                    if not isinstance(sibling, str) or sibling.strip():
                        break
                    following += 1
                if following < len(root.children):
                    sibling = root.children[following]
                    if isinstance(sibling, QuartoDiv) and sibling.has_class("mx-fallback-callout"):
                        fallback = sibling
                        for _ in range(following - index):
                            next(nodes)
            surfaces, caption = figure_surfaces(panel, render_quarto(fallback, "source", blog_url) if fallback else "")
            rendered.append(project_interactive_surfaces(surfaces, caption, platform, interactive_link))
            continue

        collapsed = node.has_class("callout-note") and COLLAPSED.search(node.attributes)
        if platform == "xhs" and collapsed and not include_details:
            continue
        content = render_quarto(node, platform, blog_url, include_details).strip("\n")
        if node.has_class("tldr"):
            content = tldr_quote(tldr_div_text(content))
        if collapsed:
            content = re.sub(r"(?m)^#{2,6}\s+(?:展开查看[：:]\s*)?", "#### ", content, count=1)
        rendered.append(f"\n{content}\n\n")
    return "".join(rendered)


def apply_obsidian_dividers(source: str, body: str) -> str:
    """Place draft dividers beside their corresponding prose in the enriched QMD."""
    markers = list(divider_runs(source))
    if not markers:
        return body
    source_blocks, target_blocks, matching = match_prose(source, body)
    if not matching and source_blocks:
        raise ValueError("Cannot locate Obsidian dividers in the QMD prose. Align the drafts first.")
    lines = body.splitlines(keepends=True)
    source_lines = source.splitlines()
    inserts: dict[int, list[str]] = {}
    for marker_start, marker_end, count in markers:
        start = source.count("\n", 0, marker_start)
        end = source.count("\n", 0, marker_end) + 1
        preceding = next((i for i in reversed(matching) if source_blocks[i].end <= start), None)
        following = next((i for i in matching if source_blocks[i].start >= end), None)
        has_unmatched_content = preceding is not None and any(
            line.strip() for line in source_lines[source_blocks[preceding].end:start]
        )
        if preceding is not None and not has_unmatched_content:
            position = target_blocks[matching[preceding]].end
            next_line = position
            while next_line < len(lines) and (not lines[next_line].strip() or DIV_CLOSE.fullmatch(lines[next_line])):
                if DIV_CLOSE.fullmatch(lines[next_line]):
                    position = next_line + 1
                next_line += 1
        elif following is not None:
            position = target_blocks[matching[following]].start
        else:
            position = len(lines)
        inserts.setdefault(position, []).append("\n".join(["---"] * count))
    for position in sorted(inserts, reverse=True):
        lines[position:position] = ["\n" + "\n".join(inserts[position]) + "\n\n"]
    return "".join(lines)


def resolve_images(
    body: str, qmd_dir: Path, obsidian_vault: Path | None = None,
    image_map: dict[str, str] | None = None, png_dir: Path | None = None, unique_sources: bool = False,
) -> tuple[str, list[Path]]:
    """Resolve each referenced local image once and stage WebP as PNG for XHS."""
    resolved_files: list[Path] = []
    roots = [qmd_dir / "assets", qmd_dir]
    if obsidian_vault:
        roots.extend((obsidian_vault / "attachments", obsidian_vault))
    converted: dict[Path, Path] = {}
    occurrences: Counter[str] = Counter()

    def replace(match: re.Match[str]) -> str:
        if match["wiki"]:
            source = match["wiki"].split("|", 1)[0].strip()
            alt = ""
        else:
            source = image_target(match["dest"])
            alt = match["alt"]
        is_l1 = match["attrs"] == ".xhs-l1"
        if source.lower().startswith(("http://", "https://", "data:")):
            suffix = image_suffix(source)
            if png_dir and (suffix == ".gif" or suffix == ".webp" or (is_l1 and suffix != ".png")):
                raise ValueError(f"Xiaohongshu requires a local still or a PNG URL for {source}")
            return image_markdown(alt, source)

        mapped = (image_map or {}).get(source)
        names = [Path(unquote(urlsplit(name).path)).expanduser() for name in (mapped, source) if name]
        repo_root = Path(__file__).resolve().parent.parent
        candidates = []
        for name in names:
            if name.is_absolute():
                candidates.append(repo_root / str(name).lstrip("/"))
                candidates.append(name)
            else:
                candidates.extend(root / name for root in roots)
        path = next((candidate.resolve() for candidate in candidates if candidate.is_file()), None)
        if path is None:
            raise FileNotFoundError(f"Cannot resolve image {source!r} (searched {', '.join(map(str, roots))})")

        suffix = path.suffix.lower()
        if png_dir and suffix == ".gif":
            raise ValueError(f"Xiaohongshu requires a static image; found {source}")
        if png_dir and (suffix == ".webp" or (is_l1 and suffix != ".png")):
            if path not in converted:
                png_dir.mkdir(parents=True, exist_ok=True)
                dest = png_dir / path.with_suffix(".png").name
                if dest in converted.values():
                    dest = png_dir / f"{path.stem}-{sha256(os.fsencode(path)).hexdigest()[:8]}.png"
                try:
                    from PIL import Image
                    with Image.open(path) as image:
                        image.save(dest, format="PNG")
                except ModuleNotFoundError:
                    if shutil.which("sips"):
                        subprocess.run(["sips", "-s", "format", "png", str(path), "--out", str(dest)], check=True, stdout=subprocess.DEVNULL)
                    else:
                        raise
                converted[path] = dest
            path = converted[path]
        resolved_files.append(path)
        target = str(path)
        if unique_sources:
            occurrences[target] += 1
            # md2 deduplicates by src. A fragment gives each occurrence its own media entry.
            if occurrences[target] > 1:
                target += f"#apogee-image-{occurrences[target]}"
        return image_markdown(alt, target)

    return outside_code(body, lambda text: IMAGE_REFERENCE_RE.sub(replace, text)), resolved_files


def load_publishing_settings(repo_root: Path) -> dict:
    path = repo_root / "publishing-settings.json"
    defaults = {
        "xiaohongshu": {
            "template": "D",
            "templateName": "宋韵＋米白",
            "theme": "song",
            "cardStyle": "ivory",
            "fontSize": 18,
            "lineHeight": 1.7,
            "author": "Apogee",
            "description": {
                "selfIntroduction": "我是远地点（Apogee），尝试用手打的文章原汁原味地讲讲我的想法。",
                "blogAttribution": "前往个人 Blog 获得最佳排版",
            },
        }
    }
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            pass
    return defaults


def format_chinese_date(iso_date: str) -> str:
    m = re.match(r"^(\d{4})-(\d{1,2})-(\d{1,2})$", iso_date.strip())
    if m:
        return f"{int(m.group(1))}年{int(m.group(2))}月{int(m.group(3))}日"
    return iso_date


def merge_image_captions(text: str) -> str:
    """
    Merge a `图：...` or `*图：...*` line immediately following an image into
    standard Markdown image alt/caption syntax `![caption](src)`, so Quarto
    and md2 (Zhihu HTML/DOCX) render it as `<figure><img><figcaption>...</figcaption></figure>`.
    """
    pattern = re.compile(
        r"(!\[[^\]]*\]\(([^)]+)\))\s*\n+\s*(?:\*(?:图\s*[：:]\s*|图(?=\s*[（(]))(.*?)\*|(?:图\s*[：:]\s*|图(?=\s*[（(]))([^\n]+?))\s*(?=\n|$)"
    )

    def _repl(m: re.Match[str]) -> str:
        src = m.group(2)
        cap = (m.group(3) if m.group(3) is not None else m.group(4)).strip()
        return f"\n\n![{cap}]({src})\n\n"

    return pattern.sub(_repl, text)


def normalize_math_and_links_for_md2(text: str) -> str:
    """
    Ensure block math `$$...$$` has blank lines around it and bare URLs or adjacent links
    are cleanly formatted so md2 (Zhihu & XHS) renders KaTeX and links cleanly.
    """
    # Preserve the line ending before a neighboring fenced code block.
    trailing_newline = text.endswith("\n")
    lines = text.splitlines()
    out_lines: list[str] = []
    in_math = False
    for line in lines:
        stripped = line.strip()
        if stripped == "$$":
            if not in_math:
                if out_lines and out_lines[-1].strip() != "":
                    out_lines.append("")
                out_lines.append("$$")
                in_math = True
            else:
                out_lines.append("$$")
                out_lines.append("")
                in_math = False
        else:
            out_lines.append(line)
    text = "\n".join(out_lines)

    # Convert bare URLs on their own line into markdown links
    text = re.sub(
        r"(?m)^(https?://\S+)[ \t]*$",
        r"- [\1](\1)",
        text,
    )
    # Convert consecutive markdown link lines at the end (reading list) into bullet items if not already
    text = re.sub(
        r"(?m)^(\[[^\]]+\]\(https?://[^)]+\))[ \t]*$",
        r"- \1",
        text,
    )
    return text + ("\n" if trailing_newline else "")


def strip_all_dividers(text: str) -> str:
    """Remove author-supplied card and note breaks from long-form exports."""
    return outside_code(text, lambda part: re.sub(r"\n{3,}", "\n\n", DIVIDER_RE.sub("", part))).strip() + "\n"


def split_xiaohongshu_notes(text: str) -> list[str]:
    """Keep single dividers and split notes at runs of two outside fenced code."""
    notes = []
    offset = 0
    for start, end, count in divider_runs(text):
        if count == 2:
            notes.append(text[offset:start].strip())
            offset = end
    notes.append(text[offset:].strip())
    return [note for note in notes if note]


def short_form_body(body: str) -> str:
    """Omit long-form appendices and footnotes from Xiaohongshu."""
    cutoff = next((start for start, _, count in divider_runs(body) if count >= 3), len(body))
    for offset, part, fenced in markdown_segments(body[:cutoff]):
        if not fenced and (heading := APPENDIX_HEADING.search(part)):
            cutoff = offset + heading.start()
            break
    return outside_code(body[:cutoff], lambda part: FOOTNOTE_REFERENCE.sub("", FOOTNOTE_DEFINITION.sub("", part))).rstrip() + "\n"


def normalize_cjk_bold(text: str) -> str:
    """Keep intraword strong emphasis when CommonMark rejects a punctuation boundary."""
    token = re.compile(
        r"`+[^`\n]+`+|\$[^$\n]+\$|!\[[^\n]*?\]\([^\n]*?\)|"
        r"(?<![\\*])\*\*(?!\*)(?P<strong>\S(?:[^\n]*?\S)?)\*\*(?!\*)"
    )

    def is_punctuation(char: str) -> bool:
        return bool(char) and (char in punctuation or unicodedata.category(char).startswith("P"))

    def word_boundary(char: str) -> bool:
        return bool(char) and not (char.isspace() or is_punctuation(char))

    def replace(match: re.Match[str]) -> str:
        value = match["strong"]
        if value is None:
            return match[0]
        before = match.string[match.start() - 1:match.start()]
        after = match.string[match.end():match.end() + 1]
        opening_unsafe = word_boundary(before) and is_punctuation(value[0])
        closing_unsafe = word_boundary(after) and is_punctuation(value[-1])
        return f"<strong>{value}</strong>" if opening_unsafe or closing_unsafe else match[0]

    return outside_code(text, lambda part: token.sub(replace, part))


def extract_zhihu_footnotes(body: str) -> tuple[str, str]:
    """Keep only md2's native Zhihu footnote definitions (single reference list, no duplicate)."""
    definitions = {match[1]: match[2].strip() for match in FOOTNOTE_DEFINITION.finditer(body)}
    if not definitions:
        return body, ""

    content = FOOTNOTE_DEFINITION.sub("", body).rstrip()
    content = APPENDIX_HEADING.sub("", content).rstrip()
    cited_ids = dict.fromkeys(
        match[1] for match in FOOTNOTE_REFERENCE.finditer(content) if match[1] in definitions
    )
    if not cited_ids:
        return content, ""

    native_definitions = []
    for ident in cited_ids:
        reference = definitions[ident]
        # md2 reads the first URL from the visible text of a native footnote.
        first_link = re.search(r"\]\((https?://[^\s)]+)\)", reference)
        native_text = f"{reference} {first_link[1]}" if first_link else reference
        native_definitions.append(f"[^{ident}]: {native_text}")

    return content, "\n\n".join(native_definitions)


def build_zhihu_markdown(
    title: str,
    author: str,
    date_str: str,
    body: str,
    blog_url: str,
    self_intro: str,
) -> str:
    """
    Build Zhihu long-form article markdown following README rules:
    - Order: Title -> Author & Published Date -> Blog Attribution -> Long-form Body (NO `---` dividers)
      -> `---` -> Self-introduction -> Single native Zhihu footnote list.
    """
    clean_body, native_footnotes = extract_zhihu_footnotes(
        strip_all_dividers(outside_code(body, normalize_math_and_links_for_md2))
    )
    zh_date = format_chinese_date(date_str)
    header = (
        f"# {title}\n\n"
        f"作者：{author}  \n"
        f"发布日期：{zh_date}\n\n"
        f"前往个人 Blog 获得最佳排版：{blog_url}\n\n"
    )
    self_intro_block = f"\n\n---\n\n{self_intro}\n"
    parts = [header + clean_body + self_intro_block]
    if native_footnotes:
        parts.append(native_footnotes)
    return "\n\n".join(parts).strip() + "\n"


def derive_xhs_note_title(title: str, index: int, count: int) -> tuple[str, bool]:
    suffix = "" if count == 1 else f"（{'上下'[index - 1]}）" if count == 2 else f"（{index}）"
    max_base = 20 - len(suffix)
    return title[:max_base] + suffix, len(title) > max_base


def build_xhs_caption(tldr: str, blog_url: str, blog_attribution: str, self_intro: str) -> str:
    parts = [f"TL;DR：{tldr}"] if tldr else []
    return "\n\n".join([*parts, f"{blog_attribution}：{blog_url}", self_intro])


def verify_docx_images(docx_path: Path, body: str, local_images: list[Path]) -> int:
    """Check every Markdown image has a DOCX media entry and local bytes survive export."""
    expected_count = len(IMAGE_RE.findall(without_code(body)))
    with zipfile.ZipFile(docx_path) as archive:
        media = [info for info in archive.infolist() if info.filename.startswith("word/media/") and not info.is_dir()]
        if len(media) != expected_count:
            raise ValueError(f"Zhihu DOCX image count mismatch: expected {expected_count}, got {len(media)}")
        embedded = Counter(sha256(archive.read(info)).digest() for info in media)
    originals = Counter(sha256(path.read_bytes()).digest() for path in local_images)
    if originals - embedded:
        raise ValueError("Zhihu DOCX contains images that differ from the local source bytes")
    return expected_count


def find_chrome_executable() -> str | None:
    """Locate a Chrome/Chromium/Edge binary across macOS, Linux, and Windows."""
    if configured := os.environ.get("MD2_CHROME_PATH"):
        return configured
    candidates = [
        Path("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"),
        Path("/Applications/Chromium.app/Contents/MacOS/Chromium"),
    ]
    for env_var in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"):
        if root := os.environ.get(env_var):
            candidates.extend([
                Path(root) / "Google/Chrome/Application/chrome.exe",
                Path(root) / "Microsoft/Edge/Application/msedge.exe",
            ])
    for candidate in candidates:
        if candidate.is_file():
            return str(candidate)
    for cmd in ("google-chrome", "chromium", "chromium-browser", "chrome", "msedge"):
        if found := shutil.which(cmd):
            return found
    return None


def run_md2_zhihu(repo_root: Path, md_path: Path, html_path: Path, docx_path: Path) -> None:
    """
    Run md2 zhihu twice per README instructions:
    1. Generate zhihu.html (--no-git)
    2. Generate zhihu.docx (--docx)
    """
    cli_js = repo_root / "tools/md2/packages/cli/dist/cli.js"
    env = os.environ.copy()
    if chrome_path := find_chrome_executable():
        env["MD2_CHROME_PATH"] = chrome_path

    subprocess.run(
        ["node", str(cli_js), "zhihu", str(md_path), "-o", str(html_path), "--no-git"],
        check=True,
        env=env,
    )
    subprocess.run(
        ["node", str(cli_js), "zhihu", str(md_path), "--docx", str(docx_path)],
        check=True,
        env=env,
    )


def run_render_xhs(
    repo_root: Path,
    note_md_path: Path,
    note_dir: Path,
    title: str,
    caption: str,
) -> dict:
    """
    Render a Xiaohongshu note into PNG cards using tools/render-xhs.mjs,
    populate title.txt, caption.txt, cards/, and ready-cards/.
    """
    render_script = repo_root / "tools/render-xhs.mjs"
    cards_dir = note_dir / "cards"
    ready_dir = note_dir / "ready-cards"
    if cards_dir.exists():
        shutil.rmtree(cards_dir)
    if ready_dir.exists():
        shutil.rmtree(ready_dir)
    cards_dir.mkdir(parents=True, exist_ok=True)
    ready_dir.mkdir(parents=True, exist_ok=True)

    env = os.environ.copy()
    if chrome_path := find_chrome_executable():
        env["MD2_CHROME_PATH"] = chrome_path

    subprocess.run(
        ["node", str(render_script), str(note_md_path), str(cards_dir)],
        check=True,
        env=env,
    )

    (cards_dir / "caption.txt").write_text(f"{title}\n\n{caption}\n", encoding="utf-8")

    # Copy rendered body cards directly to ready-cards/ (no separate raw image cover)
    rendered_cards = sorted(cards_dir.glob("xhs-*.png"))
    ready_files: list[str] = []
    for card in rendered_cards:
        dest = ready_dir / card.name
        shutil.copy2(card, dest)
        ready_files.append(str(dest))

    return {
        "title": title,
        "title_length": len(title),
        "caption_length": len(caption),
        "rendered_card_count": len(rendered_cards),
        "ready_card_count": len(ready_files),
        "ready_files": ready_files,
    }


def build_contact_sheet(cards: list[Path], destination: Path) -> None:
    from PIL import Image, ImageOps

    width, height = 216, 324
    columns = min(4, len(cards))
    rows = (len(cards) + columns - 1) // columns
    gap = 12
    sheet = Image.new("RGB", (columns * (width + gap) + gap, rows * (height + gap) + gap), "#ece8df")
    for index, card in enumerate(cards):
        with Image.open(card) as image:
            thumb = ImageOps.contain(image.convert("RGB"), (width, height), Image.Resampling.LANCZOS)
        left = gap + index % columns * (width + gap) + (width - thumb.width) // 2
        top = gap + index // columns * (height + gap) + (height - thumb.height) // 2
        sheet.paste(thumb, (left, top))
    sheet.save(destination)


def xhs_note_markdown(title: str, author: str, caption: str, body: str, tldr: str) -> str:
    if tldr:
        visible = without_code(body)
        heading = re.search(r"(?m)^#{2,6}[ \t]+", visible)
        if heading:
            line = visible.count("\n", 0, heading.start())
            lines = body.splitlines(keepends=True)
            lines[line:line] = [f"{tldr_quote(tldr)}\n\n"]
            body = "".join(lines)
        else:
            body = f"{tldr_quote(tldr)}\n\n{body}"
    body = normalize_cjk_bold(body)
    if tldr:
        opening, *_ = re.split(r"(?m)^#{2,6}[ \t]+", without_code(body), maxsplit=1)
        quote, _ = extract_tldr(opening)
        if quote != normalize_cjk_bold(tldr) or not caption.startswith(f"TL;DR：{tldr}"):
            raise ValueError("Xiaohongshu Card 1 and caption must retain the author TL;DR")
    quoted_title = json.dumps(title, ensure_ascii=False)
    indented_caption = "".join(f"    {line}\n" for line in caption.splitlines())
    return (
        f"---\ntitle: {quoted_title}\nauthor: {json.dumps(author, ensure_ascii=False)}\n"
        f"xhs:\n  title: {quoted_title}\n  body: |\n{indented_caption}---\n\n"
        f"# {title}\n\n{body}\n"
    )


def export_all(
    qmd_path: Path,
    obsidian_path: Path | None,
    repo_root: Path,
    output_base: Path,
    do_render: bool = True,
    *,
    image_map: dict[str, str] | None = None,
    include_details: bool = False,
    skip_fidelity_check: bool = False,
    xhs_title: str | None = None,
    xhs_include_tldr_on_card1: bool = True,
) -> dict:
    raw_text = qmd_path.read_text(encoding="utf-8")
    if qmd_path.suffix.lower() == ".html":
        meta, qmd_body = parse_html_post(raw_text)
        qmd_text = qmd_body
    else:
        _, meta, qmd_body = parse_frontmatter(raw_text)
        qmd_text = raw_text
    source_body, source_title = "", None
    vault = DEFAULT_VAULT
    if obsidian_path is not None:
        obsidian_text = obsidian_path.read_text(encoding="utf-8")
        if not skip_fidelity_check:
            errors = fidelity_errors(obsidian_path, obsidian_text, qmd_path, qmd_text)
            if errors:
                raise ValueError("Obsidian prose fidelity check failed:\n" + "\n".join(errors))
        source_body, _, source_title = obsidian_prose(obsidian_text)
        vault = next((parent for parent in obsidian_path.parents if parent.name == DEFAULT_VAULT.name),
                     obsidian_path.parent)

    title = source_title or meta.get("title") or qmd_path.stem
    author = meta.get("author", "Apogee")
    date_str = meta.get("date", "")
    slug = qmd_path.parent.name if qmd_path.stem == "index" else qmd_path.stem
    rel_dir = qmd_path.parent.relative_to(repo_root).as_posix() if qmd_path.is_relative_to(repo_root) else slug
    blog_url = f"{DEFAULT_SITE_URL.rstrip('/')}/{rel_dir.strip('/')}/"

    settings = load_publishing_settings(repo_root)
    xhs_desc = settings.get("xiaohongshu", {}).get("description", {})
    self_intro = xhs_desc.get(
        "selfIntroduction",
        "我是远地点（Apogee），尝试用手打的文章原汁原味地讲讲我的想法。",
    )
    blog_attribution = xhs_desc.get("blogAttribution", "前往个人 Blog 获得最佳排版")
    out_dir = output_base / slug
    out_dir.mkdir(parents=True, exist_ok=True)

    root = parse_quarto_divs(qmd_body)
    zhihu_body = render_quarto(root, "zhihu", blog_url)
    zhihu_tldr, zhihu_without_tldr = extract_tldr(zhihu_body)
    if zhihu_tldr and not re.search(r"(?m)^> \*\*TL;DR\*\*：", zhihu_body):
        zhihu_body = f"{tldr_quote(zhihu_tldr)}\n\n{zhihu_without_tldr}"
    zhihu_local_text = build_zhihu_markdown(title, author, date_str, zhihu_body, blog_url, self_intro)
    zhihu_local_text, zhihu_images = resolve_images(
        zhihu_local_text, qmd_path.parent, vault, image_map, unique_sources=True
    )
    zhihu_local_text = normalize_cjk_bold(zhihu_local_text)
    zhihu_local_text = outside_code(zhihu_local_text, merge_image_captions)
    zhihu_visible = without_code(zhihu_local_text)
    if re.search(r"(?m)^\s*:{3,}", zhihu_visible) or DETAIL_PLACEHOLDER_RE.search(zhihu_visible):
        raise ValueError("Zhihu export contains an unresolved Quarto fence or [details ...] placeholder")
    zhihu_md_path = out_dir / "zhihu.md"
    zhihu_html_path = out_dir / "zhihu.html"
    zhihu_docx_path = out_dir / "zhihu.docx"
    zhihu_public_text, zhihu_public_urls, zhihu_local_only = rewrite_zhihu_public_urls(
        zhihu_local_text, repo_root, DEFAULT_SITE_URL
    )
    zhihu_md_path.write_text(zhihu_public_text, encoding="utf-8")

    zhihu_embedded_images = 0
    if do_render:
        with tempfile.TemporaryDirectory() as temp_dir:
            zhihu_local_path = Path(temp_dir) / "zhihu.md"
            zhihu_local_path.write_text(zhihu_local_text, encoding="utf-8")
            run_md2_zhihu(repo_root, zhihu_local_path, zhihu_html_path, zhihu_docx_path)
        zhihu_embedded_images = verify_docx_images(zhihu_docx_path, zhihu_local_text, zhihu_images)

    xhs_qmd = apply_obsidian_dividers(source_body, qmd_body)
    xhs_body = render_quarto(parse_quarto_divs(xhs_qmd), "xhs", blog_url, include_details)
    qmd_tldr, xhs_body = extract_tldr(xhs_body)
    tldr = extract_tldr(source_body)[0] or qmd_tldr
    xhs_body, xhs_images = resolve_images(short_form_body(xhs_body), qmd_path.parent, vault, image_map, out_dir / "images")
    if any(image_suffix(image_target(m["dest"])) == ".gif" for m in IMAGE_RE.finditer(without_code(xhs_body))):
        raise ValueError("Xiaohongshu requires a static image for each figure; found a GIF")
    raw_notes = split_xiaohongshu_notes(xhs_body)
    if not raw_notes and tldr:
        raw_notes = [""]
    xhs_results = []
    warnings: list[str] = []
    all_cards: list[Path] = []
    base_xhs_title = xhs_title or title
    for idx, note_raw in enumerate(raw_notes, start=1):
        note_body = outside_code(note_raw, normalize_math_and_links_for_md2).strip()
        note_title, was_truncated = derive_xhs_note_title(base_xhs_title, idx, len(raw_notes))
        if was_truncated:
            warnings.append(
                f"Xiaohongshu Note {idx} title exceeded 20 characters and was truncated to {note_title!r}; "
                "pass --xhs-title to condense naturally."
            )
        note_caption = build_xhs_caption(tldr, blog_url, blog_attribution, self_intro)
        if len(note_title) > 20 or len(note_caption) > 1000:
            raise ValueError(f"Xiaohongshu Note {idx} exceeds its title or caption limit "
                             f"({len(note_title)}/20 and {len(note_caption)}/1000 characters)")
        note_dir = out_dir / (f"xiaohongshu-{idx}" if len(raw_notes) > 1 else "xiaohongshu")
        note_dir.mkdir(parents=True, exist_ok=True)
        note_md_path = note_dir / "note.md"
        card1_tldr = tldr if (idx == 1 and xhs_include_tldr_on_card1) else ""
        note_md_path.write_text(xhs_note_markdown(note_title, author, note_caption, note_body, card1_tldr),
                                encoding="utf-8")
        (note_dir / "title.txt").write_text(note_title + "\n", encoding="utf-8")
        (note_dir / "caption.txt").write_text(note_caption + "\n", encoding="utf-8")
        result = {
            "title": note_title,
            "title_length": len(note_title),
            "caption_length": len(note_caption),
        }
        if do_render:
            result = run_render_xhs(repo_root, note_md_path, note_dir, note_title, note_caption)
            if not 1 <= result["rendered_card_count"] <= 18:
                raise ValueError(f"Xiaohongshu Note {idx} has {result['rendered_card_count']} cards; expected 1–18. "
                                 "Use two Obsidian dividers to split long notes.")
            all_cards.extend(map(Path, result["ready_files"]))
        result.update(note_dir=str(note_dir), note_md=str(note_md_path),
                      image_count=len(IMAGE_RE.findall(without_code(note_body))))
        xhs_results.append(result)

    if all_cards:
        build_contact_sheet(all_cards, out_dir / "xhs_contact_sheet.png")
    summary = {
        "slug": slug,
        "title": title,
        "blog_url": blog_url,
        "total_images": len(set(zhihu_images + xhs_images)),
        "zhihu": {
            "md": str(zhihu_md_path),
            "html": str(zhihu_html_path),
            "docx": str(zhihu_docx_path),
            "embedded_images": zhihu_embedded_images,
            "image_urls": zhihu_public_urls,
            "unpublished_local_images": zhihu_local_only,
        },
        "xiaohongshu_notes": xhs_results,
    }
    if all_cards:
        summary["xhs_contact_sheet"] = str(out_dir / "xhs_contact_sheet.png")
    if warnings:
        summary["warnings"] = warnings
    (out_dir / "export-manifest.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Export a Quarto post to Zhihu Markdown/HTML/DOCX and Xiaohongshu PNG cards."
    )
    parser.add_argument("qmd_file", nargs="?", type=Path, help="Path to the Quarto post")
    parser.add_argument("--qmd", type=Path, help="Explicit path to the Quarto post")
    parser.add_argument("--obsidian", type=Path, help="Obsidian draft for prose fidelity and Xiaohongshu splits")
    parser.add_argument("--image-map", type=Path, help="JSON object mapping source image filenames to local filenames")
    parser.add_argument("--output-dir", type=Path, default=Path("exports"), help="Output base (default: exports)")
    parser.add_argument("--skip-fidelity-check", action="store_true", help="Allow differences from the Obsidian draft")
    parser.add_argument("--xhs-include-details", action="store_true", help="Keep collapsed details in Xiaohongshu cards")
    parser.add_argument("--xhs-title", help="Condensed title override for Xiaohongshu notes (<= 20 characters)")
    parser.add_argument("--xhs-no-card1-tldr", action="store_true", help="Keep TL;DR in caption.txt without repeating it on Card 1")
    parser.add_argument("--no-render", action="store_true", help="Write Markdown and text without HTML, DOCX or cards")
    args = parser.parse_args()
    if (args.qmd is None) == (args.qmd_file is None):
        parser.error("Supply one Quarto post as a positional path or with --qmd.")

    repo_root = Path(__file__).resolve().parent.parent
    qmd_path = (repo_root / (args.qmd or args.qmd_file).expanduser()).resolve()
    obsidian_path = args.obsidian.expanduser().resolve() if args.obsidian else None
    output_base = (repo_root / args.output_dir.expanduser()).resolve()
    try:
        image_map = json.loads(args.image_map.expanduser().read_text(encoding="utf-8")) if args.image_map else {}
        if not isinstance(image_map, dict) or any(not isinstance(v, str) for v in image_map.values()):
            raise ValueError("--image-map must contain a JSON object with string values")
        summary = export_all(
            qmd_path, obsidian_path, repo_root, output_base, not args.no_render,
            image_map=image_map, include_details=args.xhs_include_details,
            skip_fidelity_check=args.skip_fidelity_check,
            xhs_title=args.xhs_title,
            xhs_include_tldr_on_card1=not args.xhs_no_card1_tldr,
        )
    except (OSError, ValueError, subprocess.CalledProcessError) as error:
        parser.exit(1, f"ERROR {error}\n")
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
