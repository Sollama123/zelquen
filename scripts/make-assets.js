// Renders assets/og-image.png (1200x630) and assets/apple-touch-icon.png (180x180) from the SVGs.
const { chromium } = require("playwright");
const path = require("path");
const a = f => path.join(__dirname, "..", "assets", f);
(async () => {
  const b = await chromium.launch();
  let p = await b.newPage({ viewport: { width: 1200, height: 630 } });
  await p.goto("file://" + a("og-image.svg"));
  await p.screenshot({ path: a("og-image.png") });
  p = await b.newPage({ viewport: { width: 180, height: 180 } });
  await p.setContent(`<body style="margin:0"><img src="file://${a("favicon.svg")}" width="180" height="180"></body>`);
  await p.screenshot({ path: a("apple-touch-icon.png") });
  await b.close();
})();
