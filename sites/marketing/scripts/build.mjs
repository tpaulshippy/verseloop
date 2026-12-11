import { readFileSync, existsSync, mkdirSync, cpSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = join(root, "public");
const dist = join(root, "dist");
const failures = [];
const check = (name, cond) => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}`);
  if (!cond) failures.push(name);
};

// Missing files read as "" so every failure is listed loudly instead of
// aborting on the first ENOENT.
const read = (rel) => {
  try {
    return readFileSync(join(pub, rel), "utf8");
  } catch {
    return "";
  }
};

const index = read("index.html");
const support = read("support.html");
const privacy = read("privacy.html");
const notFound = read("404.html");
// Extensionless canonicals (Cloudflare Pages redirects .html -> extensionless).
// verseloop.syftlearning.app is a placeholder domain until the real domain is secured
// (see README "DOMAIN TODO").
const pages = {
  index: { html: index, canonical: "https://verseloop.syftlearning.app/" },
  support: { html: support, canonical: "https://verseloop.syftlearning.app/support" },
  privacy: { html: privacy, canonical: "https://verseloop.syftlearning.app/privacy" },
  "404": { html: notFound, canonical: "https://verseloop.syftlearning.app/404" },
};
const allCopy = [index, support, privacy, notFound].join("\n");

// Per-page chrome: stylesheet, nav script, skip link, main landmark,
// canonical, OG/Twitter tags, theme-color.
for (const [name, { html, canonical }] of Object.entries(pages)) {
  check(`${name}: styles.css linked`, html.includes('href="/styles.css"'));
  check(`${name}: nav.js referenced`, html.includes("/nav.js"));
  check(`${name}: skip link`, html.includes('class="skip-link"'));
  check(`${name}: main landmark`, html.includes('<main id="main"'));
  check(`${name}: canonical`, html.includes('rel="canonical"') && html.includes(`href="${canonical}"`));
  check(`${name}: og:image`, /property="og:image"/.test(html) && html.includes("https://verseloop.syftlearning.app/og-image.png"));
  check(`${name}: twitter:card`, html.includes('name="twitter:card"'));
  check(`${name}: theme-color #256D2E`,
    /name="theme-color"[^>]*content="#256D2E"/i.test(html)
    || /content="#256D2E"[^>]*name="theme-color"/i.test(html));
}

// Extensionless URLs only: no .html hrefs anywhere.
check("no .html internal hrefs", !/href="[^"]+\.html"/i.test(allCopy));

// JSON-LD lives on the home page only and must parse. The app is live on
// the App Store: its URL is required in the offers block (and linked from
// the CTAs), and no page may mention TestFlight anymore.
{
  const m = index.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  check("JSON-LD present on index", !!m);
  let parses = false;
  if (m) {
    try {
      JSON.parse(m[1]);
      parses = true;
    } catch { parses = false; }
  }
  check("JSON-LD on index parses as JSON", parses);
  check("no JSON-LD on support/privacy/404",
    !support.includes("application/ld+json")
    && !privacy.includes("application/ld+json")
    && !notFound.includes("application/ld+json"));
}
const APP_STORE_URL = "https://apps.apple.com/us/app/verse-loop-daily/id6821447349";
check("App Store URL linked from index CTAs", index.includes(APP_STORE_URL));
check("JSON-LD offers.url is the App Store URL",
  !!index.match(/"offers"\s*:\s*\{[^}]*"url"\s*:\s*"https:\/\/apps\.apple\.com\/us\/app\/verse-loop-daily\/id6821447349"/));
check("no TestFlight mention anywhere", !/testflight/i.test(allCopy));

// Styles: brand tokens in light mode, dark-mode overrides, eyebrow colors.
const css = read("styles.css");
const darkIdx = css.indexOf("@media (prefers-color-scheme: dark)");
check("dark mode block present", darkIdx >= 0);
const lightCss = darkIdx >= 0 ? css.slice(0, darkIdx) : css;
const darkCss = darkIdx >= 0 ? css.slice(darkIdx) : css;
check("styles light: --brand:#256d2e", /--brand\s*:\s*#256d2e/i.test(lightCss));
check("styles light: --accent:#256d2e", /--accent\s*:\s*#256d2e/i.test(lightCss));
const eyebrowOk = (block, hex) => new RegExp(`\\.eyebrow\\s*\\{[^}]*color\\s*:\\s*${hex}`, "i").test(block)
  || new RegExp(`--eyebrow\\s*:\\s*${hex}`, "i").test(block);
check("styles light: eyebrow #1e5b27", eyebrowOk(lightCss, "#1e5b27"));
check("styles dark: --bg:#091410", /--bg\s*:\s*#091410/i.test(darkCss));
check("styles dark: --brand:#7dce82", /--brand\s*:\s*#7dce82/i.test(darkCss));
check("styles dark: eyebrow #7dce82", eyebrowOk(darkCss, "#7dce82"));
check("styles: proof band spans full content width",
  /\.proof-stats\s*\{[^}]*max-width\s*:\s*none/i.test(css));

// Page-specific required content.
check('support: id="delete-my-data"', support.includes('id="delete-my-data"'));
check('privacy: "October 11, 2026"', privacy.includes("October 11, 2026"));

// Required sections on the home page
for (const s of ["tour", "how", "free", "faq", "get", "contact"]) {
  check(`section #${s} present`, index.includes(`id="${s}"`));
}
// Home-page screenshots referenced
for (const s of ["loop", "review", "forgiven", "graded", "add", "settings"]) {
  check(`index img /img/${s}.jpg referenced`, index.includes(`/img/${s}.jpg`));
}

// Alt text (non-empty) + local image resolution on every page. Any local
// src (absolute /img/... or relative img/... or ./img/...) must resolve
// under public/ — unresolved or remote-looking locals fail the build.
function localPath(src) {
  if (/^(https?:)?\/\//i.test(src) || /^(data|mailto|tel):/i.test(src)) return null;
  const clean = src.split(/[?#]/)[0].replace(/^\.\//, "").replace(/^\//, "");
  return clean ? join(pub, clean) : null;
}
for (const [name, { html }] of Object.entries(pages)) {
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  const altOk = imgs.every((tag) => {
    const a = tag.match(/\salt="([^"]*)"/);
    return !!a && a[1].trim().length > 0;
  });
  check(`${name}: non-empty alt text on all images`, altOk);
  for (const m of html.matchAll(/<img\b[^>]*\ssrc="([^"]+)"/g)) {
    const p = localPath(m[1]);
    if (p) check(`${name} img resolves: ${m[1]}`, existsSync(p));
  }
  for (const m of html.matchAll(/<source\b[^>]*\ssrcset="([^"]+)"/g)) {
    for (const candidate of m[1].split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean)) {
      const p = localPath(candidate);
      if (p) check(`${name} source resolves: ${candidate}`, existsSync(p));
    }
  }
}

// App screenshots: 640px-wide JPEGs (SOI check; width parsed from the JPEG
// SOF marker, no deps).
function jpegWidth(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return 0;
  let i = 2;
  while (i < buf.length - 1) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { i += 2; continue; }
    const len = buf.readUInt16BE(i + 2);
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return buf.readUInt16BE(i + 7);
    i += 2 + len;
  }
  return 0;
}
for (const s of ["loop", "review", "forgiven", "graded", "add", "settings"]) {
  const rel = `img/${s}.jpg`;
  const p = join(pub, rel);
  const exists = existsSync(p);
  check(`screenshot ${rel} exists`, exists);
  if (exists) {
    const buf = readFileSync(p);
    check(`screenshot ${rel} is a JPEG (SOI)`, buf[0] === 0xff && buf[1] === 0xd8);
    check(`screenshot ${rel} is 640px wide`, jpegWidth(buf) === 640);
  }
}

// OG image: shipped raster must be a real 1200x630 PNG (IHDR), and the
// designer-made SVG source must be present alongside it.
const pngBuf = existsSync(join(pub, "og-image.png")) ? readFileSync(join(pub, "og-image.png")) : Buffer.alloc(0);
const pngIsPng = pngBuf.length >= 24 && pngBuf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const pngW = pngIsPng ? pngBuf.readUInt32BE(16) : 0;
const pngH = pngIsPng ? pngBuf.readUInt32BE(20) : 0;
check("og-image.png is a PNG at 1200x630 per IHDR", pngW === 1200 && pngH === 630);
check("og-image.svg exists", existsSync(join(pub, "og-image.svg")));

// Path-collision: no /api or /app files of our own (real isolation is the
// worker's verseloop...workers.dev surface plus this absence).
check("no api dir in public", !existsSync(join(pub, "api")));
check("no app dir in public", !existsSync(join(pub, "app")));

// No secrets in the shipped tree.
function walk(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}
let tokenFound = false;
if (existsSync(pub)) {
  for (const f of walk(pub)) {
    try {
      if (readFileSync(f, "utf8").includes("ESV_API_TOKEN")) {
        tokenFound = true;
        console.log(`  ESV_API_TOKEN string found in ${f}`);
      }
    } catch { /* binary/unreadable: not a text leak */ }
  }
}
check('no "ESV_API_TOKEN" string in public/', !tokenFound);

// Required assets
for (const f of ["index.html", "privacy.html", "support.html", "404.html", "styles.css", "nav.js", "favicon.svg",
  "og-image.svg", "og-image.png", "robots.txt", "sitemap.xml", "_headers", "_redirects",
  "img/loop.jpg", "img/review.jpg", "img/forgiven.jpg", "img/graded.jpg", "img/add.jpg", "img/settings.jpg"]) {
  check(`asset ${f} exists`, existsSync(join(pub, f)));
}
// Infra files: extensionless canonicals must keep working for any .html URL.
check("_redirects keeps .html URLs working (308s)",
  read("_redirects").includes("/support.html /support 308")
  && read("_redirects").includes("/privacy.html /privacy 308")
  && read("_redirects").includes("/index.html / 308"));
check("sitemap lists extensionless verseloop.syftlearning.app URLs",
  read("sitemap.xml").includes("https://verseloop.syftlearning.app/support")
  && read("sitemap.xml").includes("https://verseloop.syftlearning.app/privacy")
  && !read("sitemap.xml").includes(".html"));
check("robots points at sitemap", read("robots.txt").includes("https://verseloop.syftlearning.app/sitemap.xml"));
// _headers must carry the CSP; it must not advertise discovery files we don't ship.
check("_headers sane + CSP + no fake api-catalog",
  read("_headers").includes("X-Content-Type-Options")
  && read("_headers").includes("Content-Security-Policy:")
  && read("_headers").includes("default-src 'self'")
  && read("_headers").includes("script-src 'self'")
  && !read("_headers").includes("api-catalog"));

// ALL checks run BEFORE any dist rebuild: a failing build leaves dist/ untouched.
if (failures.length) {
  console.error(`\n${failures.length} check(s) failed — dist/ NOT rebuilt`);
  process.exit(1);
}

// Build: clear dist/ first (no stale files), then copy public/ -> dist/
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(pub, dist, { recursive: true });
// NOTE: Pages _routes.json only controls Functions invocation — it cannot
// reserve /api/* served by the worker. Kept as a harmless hint; real
// isolation is the worker route + no /api files above.
writeFileSync(join(dist, "_routes.json"), JSON.stringify({
  version: 1,
  include: ["/*"],
  exclude: ["/api/*"],
}, null, 2) + "\n");
console.log("dist/ rebuilt from public/ (stale files cleared)");

console.log("\nAll marketing checks green.");
