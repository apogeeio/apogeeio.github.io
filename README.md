# Apogee

Personal website and technical blog: [apogeeio.github.io](https://apogeeio.github.io/).

Zero-framework, zero-build static HTML/CSS/ESM site styled with `assets/web-kit/` (Song Serif, native KaTeX, JetBrains Mono, Bright Orange `#FF631F` × Warm Ivory × Warm Charcoal) in English and Chinese.

## Local Preview

No build step or framework CLI is required. Serve the repository root with any static HTTP server:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Then open `http://127.0.0.1:4173/zh/` or `http://127.0.0.1:4173/`.

## Validate

```bash
python3 scripts/new_post.py check
```

Pushes to `main` copy the static site directly to GitHub Pages (`.github/workflows/pages.yml`).
