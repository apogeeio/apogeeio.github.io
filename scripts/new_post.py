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

REPO_ROOT = Path(__file__).resolve().parent.parent
SITE_CHROME_JS = REPO_ROOT / "assets" / "site-chrome.js"
TEMPLATES_DIR = REPO_ROOT / "templates" / "posts"

SECTIONS = ("blog", "note")
LEGACY_HTML_SLUGS = {"wsp-1", "pixelbench", "blindtest"}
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
    """Find all '<section>/<slug>' pairs that have both English and Chinese index.qmd."""
    routes: set[str] = set()
    for section in SECTIONS:
        en_dir = REPO_ROOT / section
        zh_dir = REPO_ROOT / "zh" / section
        if not en_dir.is_dir() or not zh_dir.is_dir():
            continue
        for entry in en_dir.iterdir():
            if not entry.is_dir():
                continue
            slug = entry.name
            if (entry / "index.qmd").is_file() and (zh_dir / slug / "index.qmd").is_file():
                routes.add(f"{section}/{slug}")
    return routes


def read_known_routes() -> list[str]:
    """Read current knownBilingualPaths entries from assets/site-chrome.js."""
    js_text = SITE_CHROME_JS.read_text(encoding="utf-8")
    match = KNOWN_ROUTES_RE.search(js_text)
    if not match:
        raise RuntimeError(f"Could not locate knownBilingualPaths in {SITE_CHROME_JS}")
    return re.findall(r"['\"]([^'\"]+)['\"]", match.group(2))


def compute_synced_routes(current: list[str], target: set[str], prune: bool) -> list[str]:
    """Compute updated route list preserving section order cleanly."""
    keep_pool = set(current) | target if not prune else target

    blogs = [r for r in current if r.startswith("blog/") and r in keep_pool]
    blogs.extend(sorted(r for r in target if r.startswith("blog/") and r not in blogs))

    notes = [r for r in current if r.startswith("note/") and r in keep_pool]
    notes.extend(sorted(r for r in target if r.startswith("note/") and r not in notes))

    others = [r for r in current if not r.startswith(("blog/", "note/")) and r in keep_pool]
    return blogs + notes + others


def write_known_routes(routes: list[str]) -> bool:
    """Write routes to knownBilingualPaths in assets/site-chrome.js; return True if changed."""
    js_text = SITE_CHROME_JS.read_text(encoding="utf-8")
    match = KNOWN_ROUTES_RE.search(js_text)
    if not match:
        raise RuntimeError(f"Could not locate knownBilingualPaths in {SITE_CHROME_JS}")

    formatted = ",\n".join(f"    '{r}'" for r in routes)
    updated = (
        js_text[: match.start()]
        + match.group(1)
        + formatted
        + match.group(3)
        + js_text[match.end() :]
    )
    if updated == js_text:
        return False
    SITE_CHROME_JS.write_text(updated, encoding="utf-8")
    return True


def resolve_local_asset(raw_target: str, post_file: Path) -> Path | None:
    """Resolve local image target path relative to repo root or post directory; None for remote URLs."""
    target = raw_target.strip()
    if target.startswith("<") and ">" in target:
        target = target[1 : target.index(">")].strip()
    else:
        target = re.split(r"\s+", target, maxsplit=1)[0]

    target = target.split("#", 1)[0].split("?", 1)[0].strip()
    if not target or re.match(r"^[a-zA-Z][a-zA-Z0-9+.-]*://", target) or target.startswith("data:"):
        return None
    if target.startswith("/"):
        return REPO_ROOT / target.lstrip("/")
    return post_file.parent / target


def cmd_create(args: argparse.Namespace) -> int:
    """Scaffold new Blog or Note post(s) from templates/posts/."""
    section = args.section
    slug = args.slug
    if not SLUG_RE.match(slug):
        print(f"ERROR: Invalid slug '{slug}'. Use lowercase kebab-case matching ^[a-z0-9]+(?:-[a-z0-9]+)*$.", file=sys.stderr)
        return 1

    post_date = args.date or dt_date.today().isoformat()
    if not DATE_RE.match(post_date):
        print(f"ERROR: Invalid date '{post_date}'. Expected YYYY-MM-DD.", file=sys.stderr)
        return 1

    langs = ["zh", "en"] if args.lang == "both" else [args.lang]
    targets: list[tuple[str, Path, Path, str]] = []

    for lang in langs:
        dest_dir = post_dir(section, slug, lang)
        dest_file = dest_dir / "index.qmd"
        if dest_file.exists():
            print(f"ERROR: Target already exists: {dest_file.relative_to(REPO_ROOT)}", file=sys.stderr)
            return 1

        tpl_path = TEMPLATES_DIR / f"{section}-{lang}.qmd"
        if not tpl_path.is_file():
            print(f"ERROR: Missing template file: {tpl_path.relative_to(REPO_ROOT)}", file=sys.stderr)
            return 1

        title = (args.title_zh if lang == "zh" else args.title_en) or slug
        rendered = (
            tpl_path.read_text(encoding="utf-8")
            .replace("{{TITLE}}", yaml_escape(title))
            .replace("{{DATE}}", post_date)
        )
        targets.append((lang, dest_dir, dest_file, rendered))

    route = f"{section}/{slug}"
    en_will_exist = ("en" in langs) or (post_dir(section, slug, "en") / "index.qmd").is_file()
    zh_will_exist = ("zh" in langs) or (post_dir(section, slug, "zh") / "index.qmd").is_file()
    becomes_bilingual = en_will_exist and zh_will_exist
    current_routes = read_known_routes()
    would_add_route = becomes_bilingual and route not in current_routes

    if args.dry_run:
        print("[dry-run] Would create:")
        for _, dest_dir, dest_file, _ in targets:
            print(f"  - {dest_file.relative_to(REPO_ROOT)}")
            if section == "blog":
                print(f"  - {(dest_dir / 'assets').relative_to(REPO_ROOT)}/")
        if would_add_route:
            print(f"[dry-run] Would add '{route}' to knownBilingualPaths in {SITE_CHROME_JS.relative_to(REPO_ROOT)}")
        elif becomes_bilingual:
            print(f"[dry-run] Route '{route}' already in knownBilingualPaths")
        return 0

    for _, dest_dir, dest_file, content in targets:
        dest_dir.mkdir(parents=True, exist_ok=True)
        if section == "blog":
            (dest_dir / "assets").mkdir(exist_ok=True)
        dest_file.write_text(content, encoding="utf-8")
        print(f"Created {dest_file.relative_to(REPO_ROOT)}")

    if would_add_route:
        next_routes = compute_synced_routes(current_routes, set(current_routes) | {route}, prune=False)
        write_known_routes(next_routes)
        print(f"Updated {SITE_CHROME_JS.relative_to(REPO_ROOT)}: added '{route}' to knownBilingualPaths")

    return 0


def collect_post_files(raw_paths: list[str]) -> list[Path]:
    """Collect post index.qmd files to validate."""
    if not raw_paths:
        files: list[Path] = []
        for pattern in (
            "blog/*/index.qmd",
            "zh/blog/*/index.qmd",
            "note/*/index.qmd",
            "zh/note/*/index.qmd",
        ):
            files.extend(sorted(REPO_ROOT.glob(pattern)))
        return files

    collected: list[Path] = []
    for raw in raw_paths:
        p = Path(raw)
        if not p.is_absolute():
            p = (REPO_ROOT / p).resolve()
        if p.is_dir():
            p = p / "index.qmd"
        if p.is_file():
            collected.append(p)
        else:
            print(f"ERROR: Post file not found: {raw}", file=sys.stderr)
    return collected


def validate_post(post_file: Path) -> tuple[list[str], list[str]]:
    """Validate a single post .qmd file; return (errors, warnings)."""
    errors: list[str] = []
    warnings: list[str] = []
    rel = post_file.relative_to(REPO_ROOT).as_posix() if post_file.is_relative_to(REPO_ROOT) else str(post_file)
    slug = post_file.parent.name
    section = post_file.parent.parent.name
    text = post_file.read_text(encoding="utf-8")

    raw_fm, fields, body = parse_frontmatter(text)
    if raw_fm is None:
        errors.append(f"{rel}: Missing YAML frontmatter block")
        return errors, warnings

    if not fields.get("title"):
        errors.append(f"{rel}: Missing or empty 'title' in frontmatter")
    post_date = fields.get("date", "")
    if not post_date:
        errors.append(f"{rel}: Missing 'date' in frontmatter")
    elif not DATE_RE.match(post_date):
        errors.append(f"{rel}: Invalid 'date' ({post_date!r}); expected YYYY-MM-DD")

    if section == "blog" and not fields.get("image"):
        warnings.append(f"{rel}: Blog post has no active 'image' field in frontmatter")
    if section == "note" and not fields.get("description"):
        warnings.append(f"{rel}: Note post has empty or missing 'description' (should excerpt opening sentences)")

    image_val = fields.get("image", "")
    if image_val:
        resolved = resolve_local_asset(image_val, post_file)
        if resolved is not None and not resolved.is_file():
            errors.append(f"{rel}: Frontmatter image not found on disk: {image_val}")

    clean_body = strip_fenced_and_comments(body)

    for match in MD_IMAGE_RE.finditer(clean_body):
        img_target = match.group(1)
        resolved = resolve_local_asset(img_target, post_file)
        if resolved is not None and not resolved.is_file():
            errors.append(f"{rel}: Missing Markdown image asset: {img_target}")

    for match in HTML_IMG_SRC_RE.finditer(clean_body):
        img_target = match.group(1)
        resolved = resolve_local_asset(img_target, post_file)
        if resolved is not None and not resolved.is_file():
            errors.append(f"{rel}: Missing HTML <img> asset: {img_target}")

    consecutive_dashes = 0
    for line in clean_body.splitlines():
        if re.match(r"^\s*---\s*$", line):
            consecutive_dashes += 1
            if consecutive_dashes >= 2:
                errors.append(
                    f"{rel}: Found multi-platform divider ('---' repeated) in website .qmd body; strip Obsidian split markers"
                )
                break
        else:
            consecutive_dashes = 0

    clean_body_no_inline_code = re.sub(r"`+[^`\n]+`+", "", clean_body)
    full_clean = raw_fm + "\n" + clean_body_no_inline_code
    uses_legacy_css = "article.css" in full_clean
    uses_post_body = bool(POST_BODY_RE.search(clean_body_no_inline_code))
    if uses_legacy_css or uses_post_body:
        what = " & ".join(
            label
            for flag, label in (
                (uses_legacy_css, "article.css"),
                (uses_post_body, '<div class="post-body">'),
            )
            if flag
        )
        msg = f"{rel}: Uses legacy {what}"
        if slug in LEGACY_HTML_SLUGS:
            warnings.append(f"{msg} (grandfathered legacy post)")
        else:
            errors.append(f"{msg}; new articles must use pure Quarto Markdown per DESIGN.md")

    return errors, warnings


def cmd_check(args: argparse.Namespace) -> int:
    """Validate post files and bilingual route sync."""
    files = collect_post_files(args.paths)
    if args.paths and len(files) != len(args.paths):
        return 1
    if args.obsidian and len(files) != 1:
        print("ERROR --obsidian requires exactly one QMD post.", file=sys.stderr)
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
                all_errors.extend(fidelity_errors(source, source_text, post_file, post_file.read_text(encoding="utf-8")))

    if not args.paths:
        disk_routes = discover_bilingual_routes()
        known_routes = set(read_known_routes())
        for missing in sorted(disk_routes - known_routes):
            all_errors.append(
                f"assets/site-chrome.js: Bilingual route '{missing}' missing from knownBilingualPaths (run `python3 scripts/new_post.py sync-routes --write`)"
            )
        for stale in sorted(known_routes - disk_routes):
            all_warnings.append(
                f"assets/site-chrome.js: knownBilingualPaths entry '{stale}' has no matching EN+ZH index.qmd pair"
            )

    for warn in all_warnings:
        print(f"WARN  {warn}")
    for err in all_errors:
        print(f"ERROR {err}")

    print(
        f"Checked {len(files)} post(s): {len(all_errors)} error(s), {len(all_warnings)} warning(s)."
    )
    return 1 if all_errors else 0


def cmd_sync_routes(args: argparse.Namespace) -> int:
    """Inspect or synchronize knownBilingualPaths in assets/site-chrome.js."""
    current = read_known_routes()
    disk = discover_bilingual_routes()
    missing = sorted(disk - set(current))
    stale = sorted(set(current) - disk)

    if not missing and not stale:
        print(f"knownBilingualPaths is already in sync ({len(current)} bilingual routes).")
        return 0

    for item in missing:
        print(f"ADD   {item}")
    for item in stale:
        print(f"DROP  {item}")

    if args.write:
        next_routes = compute_synced_routes(current, disk, prune=True)
        write_known_routes(next_routes)
        print(f"Updated {SITE_CHROME_JS.relative_to(REPO_ROOT)} ({len(next_routes)} bilingual routes).")
    else:
        print("Dry check only. Re-run with `--write` to update assets/site-chrome.js.")
    return 0


def build_parser() -> argparse.ArgumentParser:
    """Build CLI argument parser."""
    parser = argparse.ArgumentParser(description="Apogee Blog & Note scaffolding and style validator.")
    subparsers = parser.add_subparsers(dest="command", required=True)

    create_p = subparsers.add_parser("create", help="Create new Blog or Note skeleton(s) from templates/posts/.")
    create_p.add_argument("section", choices=SECTIONS, help="Target section: blog or note.")
    create_p.add_argument("slug", help="URL slug in lowercase kebab-case (e.g. visual-sparsity).")
    create_p.add_argument("--title-zh", help="Chinese article title.")
    create_p.add_argument("--title-en", help="English article title.")
    create_p.add_argument("--date", help="Publish date YYYY-MM-DD (default: today).")
    create_p.add_argument("--lang", choices=("both", "zh", "en"), default="both", help="Languages to scaffold.")
    create_p.add_argument("--dry-run", action="store_true", help="Print actions without writing files.")
    create_p.set_defaults(func=cmd_create)

    check_p = subparsers.add_parser("check", help="Validate posts against DESIGN.md rules and route sync.")
    check_p.add_argument("paths", nargs="*", help="Optional post file or directory paths to check.")
    check_p.add_argument("--obsidian", type=Path, help="Compare one QMD post with its Obsidian source.")
    check_p.set_defaults(func=cmd_check)

    sync_p = subparsers.add_parser("sync-routes", help="Diff or sync knownBilingualPaths in assets/site-chrome.js.")
    sync_p.add_argument("--write", action="store_true", help="Write synced routes back to assets/site-chrome.js.")
    sync_p.set_defaults(func=cmd_sync_routes)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
