# skygazer

Source for [sophic.dev](https://sophic.dev), a static site built with [Astro 7](https://astro.build/) and deployed via Cloudflare Workers Static Assets.

## Architecture highlights

- **The river:** The home page is a scene drawn live out of text characters (`src/scripts/river/`, plain ES modules, WebGL 2). It always moves, whatever the system's reduced-motion setting, and has a Pause button. It falls back to a picture without WebGL or JavaScript. Nothing is stored in the browser.
- **Zero JavaScript elsewhere:** Pure static HTML with route-scoped inlined CSS and inline SVG footer icons (no extra icon requests). Every inner page ends at a still of the river in its own season (`season` on `BaseLayout`), with its own picture for dark mode. The sky in each picture fades into the page colour, so redraw them if `--background-color` changes.
- **Build-time Sätteri Markdown pipeline:** Rust-powered Markdown compilation with Shiki dual themes in the river's colours (`src/markdown/river-code-themes.ts`), GitHub alerts, external link hardening, build-time Tufte margin sidenotes (with tiny progressive enhancement JS loaded only on pages containing footnotes), and build-time [Pele](https://pele.run/) Mermaid SVG rendering.
- **Astro Fonts API:** Self-hosted Alegreya (text), JetBrains Mono (code), and Overpass Mono (the river's characters) with metric-matched fallback generation, selective preloading, and content-hashed immutable URLs.
- **Single TypeScript toolchain:** Both the site and the daily RSS/Atom/RDF/JSON Feed blogroll updater (`scripts/update-blogroll.ts`) run on Node 24+ and `pnpm` — no Python runtime required.

## Prerequisites

- [Node.js](https://nodejs.org/) (`>= 24`)
- [pnpm](https://pnpm.io/) (`12.x`)

## Common commands

```sh
pnpm install        # Install dependencies
pnpm dev            # Start local dev server (drafts visible)
pnpm build          # Build static site into dist/ (drafts excluded)
pnpm preview        # Preview dist/ locally
pnpm check          # Run astro check + tsc --noEmit
pnpm lint           # Run Biome lint & format checks
pnpm test           # Run unit and dist/ integrity tests
pnpm verify         # Run check, lint, build, and test
pnpm blogroll       # Fetch feeds in feeds.txt and update src/data/blogroll.json
pnpm daily "Title"  # Scaffold a new daily note for today (or --date YYYY-MM-DD)
make resume         # Copy resume PDF into public/resume.pdf
```

## Authoring

### Posts

Add Markdown files under `src/content/posts/<slug>.md` or folder bundles under `src/content/posts/<slug>/index.md` with YAML frontmatter:

```yaml
---
title: "Post title"
description: "One-line summary for SEO and Atom feeds."
date: 2026-07-14
updated: 2026-07-20 # Optional; shown next to the date
draft: false # Optional; drafts render in dev but are excluded from builds
---
```

### Daily notes

Add short Markdown notes under `src/content/daily/YYYY-MM-DD.md` (or folder bundles under `src/content/daily/YYYY-MM-DD/index.md` for local images). The date and URL (`/daily/YYYY-MM-DD/`) come from the filename, and the river footer switches season based on the note's month.

```yaml
---
title: "Short note title"
description: "One-line summary for SEO." # Optional; also the summary in the daily feed
reading: # Optional daily reading link box
  title: "Article title"
  url: "https://example.com/article"
draft: false # Optional; drafts render in dev but are excluded from builds
---
```

You can also scaffold a note with `pnpm daily "Short note title"` (optionally passing `--date YYYY-MM-DD`). Daily notes have their own Atom feed at `/daily/atom.xml`.

### Diagrams

Write standard fenced `mermaid` code blocks directly inside Markdown posts. Diagrams are compiled at build time into theme-aware SVGs using Pele (zero client-side JS and no generated SVG files to commit).

### Blogroll

Feeds listed in `feeds.txt` are fetched daily by `.github/workflows/update-roll.yml` using `pnpm blogroll`, writing `src/data/blogroll.json`. Limits (`maxPosts` and `maxPostsPerFeed`) live in `src/site.config.ts`.

## Deployment

- `wrangler.jsonc` configures Cloudflare Workers Static Assets serving `./dist` with explicit `404.html` handling (`not_found_handling: "404-page"`).
- Response headers (strict CSP, HSTS, immutable `/_astro/*` caching) live in `public/_headers`.
- Redirecting `www.sophic.dev` to `sophic.dev` is managed via Cloudflare Redirect Rules.
