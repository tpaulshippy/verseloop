# Marketing site — verseloop.syftlearning.app `/`

Static marketing site for the apex/root. Deploys independently of the API
worker. Hosted (for now) on the `verseloop` subdomain of `syftlearning.app`
pending a dedicated domain.

- Source: `sites/marketing/public/` → build output: `sites/marketing/dist/`
  (gitignored; rebuilt by CI and by local builds)
- Hosting: Cloudflare Pages project `verseloop`
- Build: `npm run build --prefix sites/marketing` (Node only, no deps:
  runs content checks, then copies `public/` → `dist/` and writes
  `dist/_routes.json`)

## Domain

Canonicals, OG URLs, `robots.txt`, and `sitemap.xml` point at
**`https://verseloop.syftlearning.app`** (Pages project `verseloop` +
custom domain on the `syftlearning.app` zone). When a dedicated domain
is secured, move by replacing that host everywhere it is load-bearing —
the HTML canonical/OG tags in `public/*.html`, `public/robots.txt`,
`public/sitemap.xml`, the canonical base in `scripts/build.mjs`, and
the `package.json` description:

```bash
sed -i '' 's|https://verseloop.syftlearning.app|https://REALDOMAIN|g' \
  sites/marketing/public/*.html sites/marketing/public/robots.txt \
  sites/marketing/public/sitemap.xml sites/marketing/scripts/build.mjs \
  sites/marketing/package.json
```

(macOS `sed` syntax; drop the `''` on GNU sed. Update this README's
domain mentions by hand afterwards.) Then add the new custom domain to
the Pages project `verseloop`, point DNS at Pages, and re-run
`npm run build --prefix sites/marketing`.

## Layout

- `public/index.html` — home: hero, feature tour, how-it-works,
  free/open-source, FAQ, Get, and contact sections.
- `public/support.html` — support contact and a `#delete-my-data` section
  (the app links here for data deletion).
- `public/privacy.html` — privacy policy (Last updated October 11, 2026).
- `public/404.html` — not-found page.
- `public/img/*.jpg` — real app screenshots (640px-wide JPEGs); see the
  provenance table below.
- `public/favicon.svg` / `og-image.svg` — designer-made brand artwork.
  `og-image.png` is the shipped 1200×630 raster: generated with
  Python/Pillow (bg `#1E3A26`, app icon left, "Verse Loop Daily" /
  "Memorize ESV word by word" right) because neither `cairosvg` nor
  `rsvg-convert` was available when it was made. When the final
  `og-image.svg` lands, regenerate the PNG from it (cairosvg/rsvg-convert
  at 1200×630) — the build fails if the PNG isn't 1200×630.

## Screenshot provenance

All `public/img/*.jpg` are 640×1387 JPEGs (q82, < 150 KB) resized from the
1290×2796 App Store screenshots in `appstore/screenshots/`:

| Marketing file | Source | Notes |
| --- | --- | --- |
| `img/loop.jpg` | `appstore/screenshots/01-01-loop-1290x2796.png` | resized to 640w |
| `img/review.jpg` | `appstore/screenshots/02-02-review-mistake-1290x2796.png` | resized to 640w |
| `img/forgiven.jpg` | `appstore/screenshots/03-03-review-forgiven-1290x2796.png` | resized to 640w |
| `img/graded.jpg` | **regenerated** `04-04-graded-1290x2796.png` | see below, then resized to 640w |
| `img/add.jpg` | `appstore/screenshots/05-06-add-verse-1290x2796.png` | resized to 640w |
| `img/settings.jpg` | `appstore/screenshots/06-05-settings-1290x2796.png` | resized to 640w |

**`graded.jpg` regeneration:** the committed
`appstore/screenshots/04-04-graded-1290x2796.png` has stale baked-in
SM-2 wording (sub-headline "Real SM-2 + 8s Undo", footer caption "Again /
Hard / Good / Easy drives ease and intervals.") — the shipped build uses
FSRS. A copy of `scripts/generate-screenshots.py` was made in a temp dir,
its 04 sub-headline changed to "Real FSRS + 8s Undo" and its footer
caption changed to "Again / Hard / Good / Easy drives the FSRS
schedule.", and the script was run there (temp `recordings/` symlink in,
temp `appstore/screenshots/` out; the repo script and `appstore/` sources
were not modified). The regenerated 04 frame was then resized to
`img/graded.jpg`. If the App Store screenshots are ever regenerated for
real, fix the sub-headline and footer caption in
`scripts/generate-screenshots.py` itself and re-export this image from the
new 04.

## Copy truth: FSRS, not SM-2

The marketing pages follow the **live 1.0.1/submitted build (FSRS)** as
published at
`https://verseloop.pshippy-245.workers.dev/support` and
`https://verseloop.pshippy-245.workers.dev/privacy`. This local `main`
checkout predates the FSRS merge (`bf99558`) — the app and worker copy in
this repo still says SM-2. **Do not "fix" FSRS → SM-2 in the marketing
copy to match this checkout.** The old worker pages stay live until the
in-app links (`privacyPolicyURL` / `supportURL` in
`VerseLoop/VerseStore.swift`) are repointed to the new domain; only then
can the worker's `/support` and `/privacy` pages be retired.

## Copy accuracy is enforced by the build

`scripts/build.mjs` fails on: missing per-page chrome (styles.css, nav.js,
skip link, `<main id="main">`, canonical, og:image, twitter:card,
theme-color `#256D2E`), any `.html` href, any `TestFlight` mention, a missing/wrong App Store URL (id6821447349) in the CTAs or JSON-LD offers, JSON-LD missing
from index or present on another page, missing brand tokens in
`styles.css`, a missing `#delete-my-data` or privacy date, missing home
sections/images, images without alt text or that don't resolve,
non-640px-wide or non-JPEG screenshots, a non-1200×630 `og-image.png`,
`/api` or `/app` directories in `public/`, and any `ESV_API_TOKEN` string
in `public/`. Keep the copy within what the shipped iOS app actually does
— when in doubt, soften the claim.

## Deploy (Cloudflare Pages, free tier)

Deploys run from `.github/workflows/deploy-marketing.yml`: PRs touching
`sites/marketing/**` get a build-only check (no deploy); pushes to `main`
build and deploy with pinned
`wrangler@4.171.0 pages deploy sites/marketing/dist --project-name=verseloop
--branch=main`, using the repo secrets `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID`. The manual equivalent:

```bash
npx -y wrangler@4.171.0 pages deploy sites/marketing/dist --project-name=verseloop --branch=main
```

Path filters are load-bearing: marketing pushes must not trigger the app
(Xcode Cloud) or worker workflows, and vice versa — keep new files under
`sites/marketing/**` or update the workflow `paths:` lists.

One-time setup (manual, not done by CI). The workflow assumes the Pages
project `verseloop` exists:

1. Create the Pages project:
   `npx -y wrangler@4.171.0 pages project create verseloop --production-branch=main`
   (or create it in the Cloudflare dashboard with production branch `main`).
2. Verify the project's production branch is `main`:
   `npx -y wrangler@4.171.0 pages project list` (the `verseloop` project
   must show production branch `main`, or `--branch=main` deploys will not
   reach the custom domain once attached).
3. Attach the custom domain `verseloop.syftlearning.app` to the Pages
   project and make sure DNS (`verseloop` CNAME → `verseloop.pages.dev`
   in the `syftlearning.app` zone) points at Pages. When a dedicated
   domain is secured, repeat the Domain move above.
4. No environment variables, secrets, or bindings for the site itself.
   No analytics: the site ships zero trackers by choice (see `/privacy`).

## Validation

- `npm run build --prefix sites/marketing` — content checks + dist build.
- Lighthouse: serve `dist/` locally (`python3 -m http.server`) and run
  desktop + mobile; target ≥90 for performance, accessibility, best
  practices, and SEO on both profiles.
