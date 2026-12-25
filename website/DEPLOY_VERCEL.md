# Deploying the GitAI Website on Vercel

This guide walks through deploying the standalone **`website/`** marketing and documentation site on [Vercel](https://vercel.com/) with zero build step and production HTTP security headers pre-configured via [`vercel.json`](./vercel.json).

---

## Option 1: Deploy via Vercel Dashboard (Recommended)

1. Go to **[vercel.com/new](https://vercel.com/new)** and sign in with GitHub.
2. Select your repository: **`SakshamBansal753/gitai`** and click **Import**.
3. Configure the project settings **exactly** as shown below:

   | Setting | Value |
   | :--- | :--- |
   | **Project Name** | `gitai-assistant` *(or any name you prefer)* |
   | **Framework Preset** | `Other` |
   | **Root Directory** | `website` *(click **Edit** and select the `website` folder)* |
   | **Build Command** | Leave empty *(no build step required)* |
   | **Output Directory** | `.` *(or leave default empty)* |
   | **Install Command** | Leave empty *(zero npm dependencies)* |

4. Click **Deploy**.
5. In ~10–15 seconds, your site will be live at `https://<your-project>.vercel.app` (with docs at `/docs.html`).

> **Automatic Updates:** Every push to `main` touching `website/` automatically triggers a fresh production deployment on Vercel.

---

## Option 2: Deploy via Vercel CLI

From inside the **`website/`** directory:

```bash
cd website
npx vercel --prod
```

Follow the prompts to link or create the project. Vercel automatically reads `vercel.json` in `website/`.

---

## Security Headers Included Automatically

[`vercel.json`](./vercel.json) automatically attaches these HTTP response headers to every route (`/(.*)`):

- `Content-Security-Policy` (restricts scripts to `'self'`, blocks framing via `frame-ancestors 'none'`, blocks plugins via `object-src 'none'`, blocks outbound data leaks via `connect-src 'none'`, upgrades HTTP to HTTPS)
- `X-Frame-Options: DENY` (clickjacking protection)
- `X-Content-Type-Options: nosniff` (MIME-sniffing protection)
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy` (disables camera, microphone, geolocation, payment, USB)
- `Strict-Transport-Security` (HSTS with `includeSubDomains; preload`)
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-origin`

### Verify Headers After Deploying

```bash
curl -I https://<your-project>.vercel.app
```

---

## Optional Enhancements

1. **Custom Domain:** In Vercel Project **Settings → Domains**, attach your own domain (HTTPS SSL certificates are provisioned automatically).
2. **Clean URLs (Optional):** Vercel serves `index.html` at `/` and `docs.html` at `/docs.html`. Both internal links in the site use explicit `index.html` / `docs.html` paths so navigation works identically locally and on Vercel.
3. **Firewall / Rate Limiting:** Vercel's free tier provides built-in DDoS mitigation; you can also configure extra WAF/rate-limiting rules under **Settings → Firewall** for the site, and add a rate-limiting rule on `/exchange` in your Cloudflare Worker dashboard for the auth proxy.
4. **Package Isolation:** `pyproject.toml` only includes `gitai*`, so `website/` and this guide are never bundled into PyPI wheels or sdists.
