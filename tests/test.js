// Acceptance tests: serves the repo at /zelquen/ (like GitHub Pages) and drives it in headless Chromium.
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");

const ROOT = path.resolve(__dirname, "..");
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".xml": "application/xml", ".txt": "text/plain" };
let fails = 0, total = 0;
const ok = (name, cond, detail = "") => { total++; if (!cond) fails++; console.log(`${cond ? "PASS" : "FAIL"}  ${name}${!cond && detail ? "  - " + detail : ""}`); };

const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  if (!u.startsWith("/zelquen/")) { res.writeHead(404); return res.end(); }
  let f = path.join(ROOT, u.slice(8)); if (f.endsWith("/")) f += "index.html";
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404, { "content-type": "text/html" }); return res.end(fs.readFileSync(path.join(ROOT, "404.html"))); }
  res.writeHead(200, { "content-type": TYPES[path.extname(f)] || "application/octet-stream" }); res.end(fs.readFileSync(f));
});

const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

(async () => {
  await new Promise(r => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}/zelquen/`;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { window.__gum = 0; if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => { window.__gum++; return Promise.reject(new Error("blocked")); }; });
  const page = await ctx.newPage();
  const errors = [], reqs = [];
  page.on("console", m => { if (["error", "warning"].includes(m.type())) errors.push(m.text()); });
  page.on("pageerror", e => errors.push(String(e)));
  page.on("request", r => reqs.push(r.url()));
  await page.goto(base);
  await page.waitForLoadState("networkidle");

  // Metadata and structure
  const meta = n => page.locator(`meta[${n}]`).getAttribute("content");
  ok("title set", /Zelquen/.test(await page.title()));
  const desc = await meta('name="description"');
  ok("description 70-170 chars", desc.length >= 70 && desc.length <= 170, String(desc.length));
  ok("canonical", await page.locator('link[rel=canonical]').getAttribute("href") === base.replace(/^http:\/\/127.0.0.1:\d+/, "https://sollama123.github.io"));
  for (const p of ['property="og:image"', 'name="twitter:image"', 'property="og:url"']) ok(`${p} is absolute https`, /^https:\/\/sollama123\.github\.io\/zelquen\//.test(await meta(p)));
  const png = fs.readFileSync(path.join(ROOT, "assets/og-image.png"));
  ok("og-image.png is 1200x630", png.readUInt32BE(16) === 1200 && png.readUInt32BE(20) === 630);
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  ok("JSON-LD parses, SoftwareApplication", ld["@type"] === "SoftwareApplication" && ld.name === "Zelquen");
  ok("one h1, one main, header, footer", (await page.locator("h1").count()) === 1 && (await page.locator("main").count()) === 1 && (await page.locator("header").count()) === 1 && (await page.locator("footer").count()) === 1);
  ok("first screen says what/who/what next", await page.evaluate(() => { const t = document.querySelector(".hero").innerText; return /dictation for macOS/i.test(t) && /For Mac users/.test(t) && /Try the demo/.test(t) && /Get it for your Mac/.test(t); }));
  ok("demo is labelled simulated", /Simulated in this page/.test(await page.locator(".demo-head").innerText()));
  ok("no placeholder media slots", (await page.locator("[data-media-slot], figure, img, video").count()) === 0);
  const hrefs = await page.$$eval("a[href]", as => as.map(a => a.getAttribute("href")));
  const missing = [];
  for (const h of hrefs) if (h.startsWith("#") && !(await page.$(h))) missing.push(h);
  ok("all #anchors resolve", missing.length === 0, missing.join());
  ok("only external link is Homebrew", hrefs.filter(h => /^https?:/.test(h)).join() === "https://brew.sh");
  ok("page weight (html+css+js) under 30 KB", ["index.html", "styles.css", "app.js"].reduce((s, f) => s + fs.statSync(path.join(ROOT, f)).size, 0) < 30000);
  ok("no third-party requests", reqs.every(u => u.startsWith(base) || u.startsWith("data:")), reqs.filter(u => !u.startsWith(base)).join());
  ok("no console errors", errors.length === 0, errors.join(" | "));
  for (const f of ["robots.txt", "sitemap.xml", "assets/favicon.svg", "assets/apple-touch-icon.png"]) ok(`${f} served`, (await ctx.request.get(base + f)).status() === 200);
  ok("sitemap lists the canonical URL", (await (await ctx.request.get(base + "sitemap.xml")).text()).includes("https://sollama123.github.io/zelquen/"));
  const nf = await ctx.request.get(base + "nope/x");
  ok("404 page served with link home", nf.status() === 404 && (await nf.text()).includes('href="/zelquen/"'));

  // Demo
  const hud = () => page.locator("#hud-text").innerText(), docT = () => page.locator("#doc").innerText();
  const key = page.locator("#key");
  const hold = async ms => { const b = await key.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); };
  await hold(300);
  ok("hold -> Listening", (await hud()) === "Listening…" && (await key.getAttribute("aria-pressed")) === "true");
  await page.mouse.up();
  ok("release -> Transcribing", (await hud()) === "Transcribing…");
  await page.waitForFunction(() => document.getElementById("hud-text").textContent === "Pasted", null, { timeout: 5000 });
  ok("sentence lands exactly", (await docT()) === "Remind me to call Sam about the invoice on Thursday.", await docT());
  await page.fill("#say", "Second line.");
  await hold(100); await page.mouse.up();
  await page.waitForFunction(() => document.getElementById("hud-text").textContent === "Pasted");
  ok("second dictation appends", (await docT()).endsWith("Thursday. Second line."));
  await hold(100); await page.keyboard.press("Escape"); await page.mouse.up();
  await page.waitForTimeout(900);
  ok("Escape cancels, text unchanged", (await hud()) === "Cancelled" && (await docT()).endsWith("Second line."));
  await page.fill("#say", "   ");
  await hold(100); await page.mouse.up();
  await page.waitForFunction(() => /No speech/.test(document.getElementById("hud-text").textContent));
  ok("empty voice -> No speech detected.", true);
  await page.click("#clear");
  ok("Clear resets", /Your words will land here/.test(await docT()) && (await hud()) === "Ready");
  await page.fill("#say", "Keyboard works.");
  await key.focus(); await page.keyboard.down("Space");
  ok("Space hold -> Listening", (await hud()) === "Listening…");
  await page.keyboard.up("Space");
  await page.waitForFunction(() => document.getElementById("hud-text").textContent === "Pasted");
  ok("Space release pastes", (await docT()) === "Keyboard works.");
  ok("microphone never requested", (await page.evaluate(() => window.__gum)) === 0);
  await page.keyboard.press("Tab"); await page.keyboard.press("Tab");
  ok("keyboard focus ring is drawn", await page.evaluate(() => { const e = document.activeElement; return e !== document.body && parseFloat(getComputedStyle(e).outlineWidth) >= 2; }));

  // Layout at widths
  for (const w of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.reload(); await page.waitForTimeout(100);
    ok(`no horizontal scroll at ${w}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  const cls = await page.evaluate(() => new Promise(res => { let v = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) v += e.value; }).observe({ type: "layout-shift", buffered: true }); setTimeout(() => res(v), 500); }));
  ok("CLS 0 on phone", cls < 0.01, String(cls));
  const small = await page.$$eval("nav a, .btn, button, summary", els => els.filter(e => e.offsetParent && e.getBoundingClientRect().height < 24).map(e => e.textContent.trim()));
  ok("tap targets at least 24px tall", small.length === 0, small.join());

  // Dark mode and reduced motion
  const dark = await browser.newContext({ colorScheme: "dark", reducedMotion: "reduce" });
  const dp = await dark.newPage(); await dp.goto(base);
  ok("dark scheme applies", (await dp.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(20, 17, 14)");
  await dp.click("#key", { delay: 100 }).catch(() => {});
  await dp.waitForFunction(() => document.getElementById("hud-text").textContent === "Pasted", null, { timeout: 3000 }).catch(() => {});
  ok("reduced motion: instant paste", (await dp.locator("#hud-text").innerText()) === "Pasted");
  ok("reduced motion: no running animations", (await dp.evaluate(() => document.getAnimations().filter(a => a.playState === "running").length)) === 0);

  // Contrast of tokens
  const css = fs.readFileSync(path.join(ROOT, "styles.css"), "utf8");
  const tok = (block, n) => block.match(new RegExp(`--${n}:\\s*(#[0-9A-Fa-f]{6})`))[1];
  const light = css.split("@media (prefers-color-scheme: dark)")[0], darkB = css.split("@media (prefers-color-scheme: dark)")[1].split("}")[0];
  for (const [nm, b] of [["light", light], ["dark", darkB]]) {
    for (const [fg, bg] of [["ink", "paper"], ["ink2", "paper"], ["ink2", "card"], ["signal", "paper"], ["signal", "band"], ["on-signal", "signal"], ["ink2", "band"]]) {
      ok(`${nm} contrast ${fg}/${bg} >= 4.5`, ratio(tok(b, fg), tok(b, bg)) >= 4.5, ratio(tok(b, fg), tok(b, bg)).toFixed(2));
    }
  }

  await browser.close(); server.close();
  console.log(`\nTOTAL ${total}  FAIL ${fails}`);
  process.exit(fails ? 1 : 0);
})();
