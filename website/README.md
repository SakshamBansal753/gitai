# GitAI Marketing & Documentation Website

A standalone, zero-build static frontend for marketing and documenting **`gitai-assistant` (GitAI v0.1.4)**.

## What's Inside

- `index.html` — Animated editorial marketing landing page featuring an interactive pipeline simulator, 7-stage architecture explorer, searchable 12-tool matrix, security comparison, 5-model Groq failover visualizer, and tabbed SDK/CLI code switcher.
- `docs.html` — Complete documentation hub with sticky sidebar scroll-spy, instant search/filter, full installation & environment variable reference, CLI & Python SDK guides, all 12 MCP tool parameter schemas, architecture internals, security model, and FAQ accordion.
- `styles.css` — Custom Swiss editorial design system (warm archival paper `#F6F3EE`, espresso charcoal `#181614`, international vermilion `#D94126`, antique ochre `#B57718`). Zero dark blue, zero light green, zero generic AI gradients.
- `data.js` — Single source of truth synced directly with `gitai/` source modules.
- `app.js` — Vanilla ES JavaScript interactivity + **GSAP 3.12.5 & ScrollTrigger** motion choreography (respects `prefers-reduced-motion`).
- `scene3d.js` — Ultra-lightweight interactive 3D procedural sculpture engine (**6.4 KB gzipped**, 0 KB external `.glb` downloads, drag-to-orbit 360° + scroll-linked tilt, 3 modes: DAG Core, MCP Cube, Failover Orbit).
- `vendor/` — Self-hosted `gsap.min.js` (28.1 KB gzipped) & `ScrollTrigger.min.js` (17.6 KB gzipped) for instant load and strict `script-src 'self'` CSP compatibility.
- `_headers` & `vercel.json` — Production HTTP security headers (CSP with `frame-ancestors 'none'`, `X-Frame-Options`, `X-Content-Type-Options`, HSTS, COOP, CORP, `Permissions-Policy`) for Netlify, Cloudflare Pages, and Vercel.

## Run Locally

Open `index.html` directly in your browser, or run a local HTTP server from inside `website/`:

```bash
cd website
python -m http.server 3000
```

Then visit `http://localhost:3000`.

## Deploy Anywhere (Free)

Because this is a standalone static site with zero build steps, point any static host at the `website/` directory:

- **Vercel:** See the step-by-step guide in [`DEPLOY_VERCEL.md`](./DEPLOY_VERCEL.md).
- **Netlify / Cloudflare Pages:** Set **Root Directory** (or publish directory) to `website`, leave build command empty (`_headers` is applied automatically).
- **GitHub Pages:** Publish the `website/` folder via GitHub Actions or copy to a `gh-pages` branch.

> Note: `pyproject.toml` only packages `gitai*`, so `website/` is never included in PyPI wheels or sdists.
