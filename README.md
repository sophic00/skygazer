# skygazer

Source for [sophic.dev](https://sophic.dev), a static site built with [Zola](https://www.getzola.org/) and deployed on Cloudflare Pages.

## Prerequisites

- [Zola](https://www.getzola.org/documentation/getting-started/installation/) (`0.23.6` after the Tera 2 migration; `0.22.1` on Tera 1)
- [uv](https://docs.astral.sh/uv/) (for Python linting, tests, and the blogroll updater)

## Common commands

```sh
make serve     # Start local dev server
make build     # Build site into public/
make check     # Verify internal links and site structure
make lint      # Run Ruff checks
make test      # Run blogroll updater unit tests
make blogroll  # Fetch RSS/Atom feeds in feeds.txt and update data/blogroll.json
make resume    # Copy resume PDF into static/resume.pdf
```

## Blogroll

Feeds listed in `feeds.txt` are fetched daily by `.github/workflows/update-roll.yml` using `update_blogroll.py`, writing `data/blogroll.json`. Limits (`blogroll_max_posts` and `blogroll_max_posts_per_feed`) are configured under `[extra]` in `zola.toml`.

## Deployment notes

- Response headers (CSP, HSTS, font caching) live in `static/_headers`.
- Redirecting `www.sophic.dev` to `sophic.dev` is configured via Cloudflare Redirect Rules rather than the repo.
