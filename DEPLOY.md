# Deployment Guide (GitHub Pages & Cloudflare Pages)

**One-Click Sweeper** builds into a 100% static single-page Progressive Web App (`dist/`) with zero backend servers and zero external CDNs.

---

## 1. GitHub Pages (Automated CI/CD)

The repository includes `.github/workflows/deploy.yml`, which automatically runs all quality gates (`typecheck`, `lint`, `test`) before deploying to GitHub Pages.

### Setup Steps
1. Open your GitHub repository → **Settings** → **Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. *(Optional)* Add a Repository Variable `GOOGLE_SITE_VERIFICATION` if you want a static Google Search Console verification `<meta>` tag injected at build time.
4. Push to `main`. The workflow automatically resolves `VITE_BASE_PATH` (e.g., `/One-Click-Sweeper/` for project pages or `/` for custom domains), builds the PWA manifest and precache paths with that exact base path, verifies `dist/index.html` asset paths, and deploys.

### GitHub Pages CSP Notes
GitHub Pages does not support custom HTTP response headers, so `index.html` embeds `<meta http-equiv="Content-Security-Policy">`. To avoid browser console warnings on GitHub Pages, `frame-ancestors 'none'` is intentionally omitted from the `<meta>` tag and enforced via HTTP headers on Cloudflare Pages.

---

## 2. Cloudflare Pages (Recommended for Full HTTP Security Headers)

Cloudflare Pages serves `public/_headers` natively as HTTP response headers, enabling `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and strict `Permissions-Policy`.

### Setup Steps
1. Connect your repository in **Cloudflare Dashboard** → **Workers & Pages** → **Create application** → **Pages**.
2. Configure build settings:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Environment variable**: `VITE_BASE_PATH=/`
   - **Node version**: `20` or `22` (`NODE_VERSION=22`)
3. Deploy and verify response headers with `curl -I https://your-domain.pages.dev/`.

---

## 3. Local Subpath Verification

To test GitHub Pages subpath builds locally before pushing:

```bash
VITE_BASE_PATH=/One-Click-Sweeper/ npm run build
npm run preview
```

Verify that `dist/index.html` references `/One-Click-Sweeper/assets/...` and `/One-Click-Sweeper/manifest.webmanifest`.
