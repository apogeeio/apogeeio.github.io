#!/usr/bin/env python3
"""Shared stdlib parser for Apogee zero-framework static HTML posts."""

from __future__ import annotations

from html import unescape
from html.parser import HTMLParser
import json
import re

POST_META_RE = re.compile(
    r'<script[^>]*\bid=["\']post-meta["\'][^>]*>(.*?)</script>',
    re.IGNORECASE | re.DOTALL,
)
MAIN_RE = re.compile(r"<main\b[^>]*>([\s\S]*?)</main>", re.IGNORECASE)
VOID_TAGS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


def extract_post_meta(html_text: str) -> dict:
    m = POST_META_RE.search(html_text)
    if not m:
        return {}
    return json.loads(m.group(1).strip())


def extract_main_html(html_text: str) -> str:
    m = MAIN_RE.search(html_text)
    return m.group(1) if m else html_text


class _Node:
    def __init__(self, tag: str, attrs: dict[str, str]):
        self.tag = tag
        self.attrs = attrs
        self.children: list[_Node | str] = []

    def has_class(self, cls: str) -> bool:
        return cls in self.attrs.get("class", "").split()

    def text(self) -> str:
        parts = []
        for ch in self.children:
            parts.append(ch if isinstance(ch, str) else ch.text())
        return "".join(parts)

    def to_html(self) -> str:
        attr_s = "".join(
            f' {k}="{v.replace(chr(34), "&quot;")}"' if v is not None else f" {k}"
            for k, v in self.attrs.items()
        )
        if self.tag in VOID_TAGS:
            return f"<{self.tag}{attr_s}>"
        inner = "".join(ch if isinstance(ch, str) else ch.to_html() for ch in self.children)
        return f"<{self.tag}{attr_s}>{inner}</{self.tag}>"


class _DOMBuilder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = _Node("root", {})
        self.stack = [self.root]

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]):
        d = {k: ("" if v is None else v) for k, v in attrs}
        node = _Node(tag.lower(), d)
        self.stack[-1].children.append(node)
        if node.tag not in VOID_TAGS:
            self.stack.append(node)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]):
        d = {k: ("" if v is None else v) for k, v in attrs}
        node = _Node(tag.lower(), d)
        self.stack[-1].children.append(node)

    def handle_endtag(self, tag: str):
        t = tag.lower()
        for idx in range(len(self.stack) - 1, 0, -1):
            if self.stack[idx].tag == t:
                del self.stack[idx:]
                break

    def handle_data(self, data: str):
        if data:
            self.stack[-1].children.append(data)

    def handle_comment(self, data: str):
        pass


def _render_inline(node: _Node | str) -> str:
    if isinstance(node, str):
        return node
    t = node.tag
    inner = "".join(_render_inline(c) for c in node.children)
    if t in ("strong", "b"):
        return f"**{inner}**"
    if t in ("em", "i"):
        return f"*{inner}*"
    if t == "code":
        return f"`{inner}`"
    if t == "a":
        href = node.attrs.get("href", "")
        return f"[{inner}]({href})" if href else inner
    if t == "sup" and node.has_class("ew-fn"):
        return f"[^fn-{inner.strip()}]"
    if t == "sup":
        return f"^{inner}^"
    if t == "sub":
        return f"~{inner}~"
    if t == "br":
        return "\n"
    if t == "img":
        return f"![{node.attrs.get('alt', '')}]({node.attrs.get('src', '')})"
    if t in ("script", "style", "svg"):
        return ""
    return inner


def _render_table(tbl: _Node) -> str:
    rows = []
    aligns = []
    for child in tbl.children:
        if isinstance(child, _Node) and child.tag in ("thead", "tbody", "tfoot"):
            for tr in child.children:
                if isinstance(tr, _Node) and tr.tag == "tr":
                    cells = [c for c in tr.children if isinstance(c, _Node) and c.tag in ("th", "td")]
                    if child.tag == "thead" and not aligns:
                        aligns = ["---:" if c.has_class("num") else "---" for c in cells]
                    row_txt = [re.sub(r"\s+", " ", "".join(_render_inline(x) for x in c.children)).strip() for c in cells]
                    rows.append((child.tag == "thead", row_txt))
    if not rows:
        return ""
    out = []
    header_done = False
    for is_head, cells in rows:
        out.append("| " + " | ".join(cells) + " |")
        if is_head and not header_done:
            out.append("| " + " | ".join(aligns or ["---"] * len(cells)) + " |")
            header_done = True
    return "\n".join(out)


def _find_descendants(node: _Node, pred) -> list[_Node]:
    found = []
    for ch in node.children:
        if isinstance(ch, _Node):
            if pred(ch):
                found.append(ch)
            found.extend(_find_descendants(ch, pred))
    return found


def _render_blocks(node: _Node, footnotes: dict[str, str]) -> list[str]:
    blocks: list[str] = []
    pending_text: list[str] = []

    def flush_pending():
        txt = "".join(pending_text).strip()
        pending_text.clear()
        if txt:
            blocks.append(txt)

    for ch in node.children:
        if isinstance(ch, str):
            if ch.strip():
                pending_text.append(ch)
            continue
        t = ch.tag
        if t in ("script", "style", "nav"):
            continue
        if t == "aside" and ch.has_class("ew-fnote"):
            n = ch.attrs.get("data-n", "")
            if n:
                footnotes[f"fn-{n}"] = re.sub(r"\s+", " ", "".join(_render_inline(c) for c in ch.children)).strip()
            continue
        if t == "section" and (ch.attrs.get("id") == "notes" or ch.has_class("ew-notes")):
            continue
        if t == "section":
            flush_pending()
            blocks.extend(_render_blocks(ch, footnotes))
            continue
        if t == "div" and (ch.has_class("ew-tldr") or ch.has_class("tldr")):
            flush_pending()
            inner_b = []
            for sub in ch.children:
                if isinstance(sub, _Node) and (sub.has_class("ew-tldr-label") or sub.tag == "b"):
                    continue
                if isinstance(sub, _Node) and sub.tag == "p":
                    pt = re.sub(r"\s+", " ", "".join(_render_inline(x) for x in sub.children)).strip()
                    if pt:
                        inner_b.append(pt)
                elif isinstance(sub, str) and sub.strip():
                    inner_b.append(sub.strip())
            if inner_b:
                blocks.append("::: {.tldr}\n**TL;DR**\n\n" + "\n\n".join(inner_b) + "\n:::")
            continue
        if t == "div" and ch.has_class("post-body"):
            flush_pending()
            blocks.extend(_render_blocks(ch, footnotes))
            continue
        if t == "div" and (ch.has_class("ew-fold-body") or ch.has_class("ew-table-wrap") or ch.has_class("table-wrap") or ch.has_class("pixelbench-body") or ch.has_class("blindtest-body")):
            flush_pending()
            blocks.extend(_render_blocks(ch, footnotes))
            continue
        if t == "div":
            # skip empty mount divs unless they contain meaningful children
            flush_pending()
            blocks.extend(_render_blocks(ch, footnotes))
            continue
        if t in ("h1", "h2", "h3", "h4", "h5"):
            flush_pending()
            lvl = int(t[1])
            ht = re.sub(r"\s+", " ", "".join(_render_inline(c) for c in ch.children)).strip()
            if ht:
                blocks.append(f"{'#' * lvl} {ht}")
            continue
        if t == "p":
            flush_pending()
            pt = re.sub(r"[ \t]+\n", "\n", "".join(_render_inline(c) for c in ch.children)).strip()
            if pt:
                blocks.append(pt)
            continue
        if t == "blockquote":
            flush_pending()
            sub_b = _render_blocks(ch, footnotes)
            if sub_b:
                q = "\n\n".join(sub_b)
                blocks.append("\n".join(f"> {ln}" if ln else ">" for ln in q.splitlines()))
            continue
        if t in ("ul", "ol"):
            flush_pending()
            ordered = t == "ol"
            start = int(ch.attrs.get("start", "1")) if ordered and ch.attrs.get("start", "").isdigit() else 1
            li_lines = []
            idx = start
            for li in ch.children:
                if isinstance(li, _Node) and li.tag == "li":
                    txt = re.sub(r"\s+", " ", "".join(_render_inline(x) for x in li.children)).strip()
                    prefix = f"{idx}. " if ordered else "- "
                    li_lines.append(f"{prefix}{txt}")
                    idx += 1
            if li_lines:
                blocks.append("\n".join(li_lines))
            continue
        if t == "pre":
            flush_pending()
            code_txt = ch.text()
            blocks.append(f"```\n{code_txt}\n```")
            continue
        if t == "table":
            flush_pending()
            tb = _render_table(ch)
            if tb:
                blocks.append(tb)
            continue
        if t == "hr":
            flush_pending()
            blocks.append("---")
            continue
        if t == "details":
            flush_pending()
            sum_node = next((c for c in ch.children if isinstance(c, _Node) and c.tag == "summary"), None)
            sum_txt = sum_node.text().strip() if sum_node else "Details"
            if ch.has_class("ef-fallback"):
                # Standalone fallback drawer (e.g. A-share #fig-matrix drawer)
                imgs = _find_descendants(ch, lambda n: n.tag == "img")
                raw_d = ch.to_html()
                if imgs:
                    blocks.append("```{=html}\n" + raw_d + "\n```")
                continue
            inner_b = []
            for sub in ch.children:
                if isinstance(sub, _Node) and sub.tag == "summary":
                    continue
                if isinstance(sub, _Node):
                    inner_b.extend(_render_blocks(sub, footnotes))
            if inner_b:
                blocks.append(
                    '::: {.callout-note collapse="true" appearance="minimal" icon="false"}\n'
                    f"## {sum_txt}\n\n" + "\n\n".join(inner_b) + "\n:::"
                )
            continue
        if t == "figure":
            flush_pending()
            cap_nodes = _find_descendants(ch, lambda n: n.tag == "figcaption")
            cap_txt = re.sub(r"\s+", " ", "".join(_render_inline(x) for x in cap_nodes[0].children)).strip() if cap_nodes else ""
            has_fallback = bool(_find_descendants(ch, lambda n: n.tag == "details" and n.has_class("ef-fallback")))
            has_data_surface = bool(ch.attrs.get("data-l1") or ch.attrs.get("data-l2"))
            if has_fallback or has_data_surface:
                # Preserve HTML figure for export_platforms.py L1/L2 surface projection
                blocks.append("```{=html}\n" + ch.to_html() + "\n```")
                continue
            imgs = _find_descendants(ch, lambda n: n.tag == "img")
            if imgs:
                src = imgs[0].attrs.get("src", "")
                alt = cap_txt or imgs[0].attrs.get("alt", "")
                blocks.append(f"![{alt}]({src})")
            elif cap_txt:
                blocks.append(f"*{cap_txt}*")
            continue
        # Inline fallback
        rendered = _render_inline(ch)
        if rendered.strip():
            pending_text.append(rendered)

    flush_pending()
    return blocks


def parse_html_post(html_text: str) -> tuple[dict, str]:
    """Return (post_meta, quarto_equivalent_markdown_body) from a zero-framework HTML post."""
    meta = extract_post_meta(html_text)
    main_html = extract_main_html(html_text)
    builder = _DOMBuilder()
    builder.feed(main_html)
    footnotes: dict[str, str] = {}
    blocks = _render_blocks(builder.root, footnotes)
    # Pair standalone data-l1/data-l2 figure with immediately following .ef-fallback details
    body = "\n\n".join(blocks)
    if footnotes:
        fn_lines = [f"[^{k}]: {v}" for k, v in footnotes.items()]
        body += "\n\n" + "\n".join(fn_lines)
    return meta, body
