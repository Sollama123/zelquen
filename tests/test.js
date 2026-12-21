// Acceptance tests for the Zelquen marketing site against brief §13.
// Run: npm install && npx playwright install chromium && npm test
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const SITE = path.resolve(__dirname, '..');
const INDEX = 'file://' + path.join(SITE, 'index.html');
const SHOTS = path.join(__dirname, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitFor(fn, timeout = 8000, step = 40) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await fn()) return true;
    await sleep(step);
  }
  return false;
}

(async () => {
  const browser = await chromium.launch();

  // ---------------------------------------------------------------
  // 1. Load at desktop, capture console + requests + DOM facts
  // ---------------------------------------------------------------
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light' });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  const requests = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') consoleErrors.push(`${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('request', r => requests.push(r.url()));

  // Probe microphone APIs before any script runs
  await ctx.addInitScript(() => {
    window.__mic = { gum: 0, mr: 0, ac: 0 };
    if (navigator.mediaDevices) {
      const orig = navigator.mediaDevices.getUserMedia && navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (...a) => { window.__mic.gum++; return orig ? orig(...a) : Promise.reject(new Error('blocked')); };
    }
    if (window.MediaRecorder) {
      const O = window.MediaRecorder;
      window.MediaRecorder = function (...a) { window.__mic.mr++; return new O(...a); };
    }
    if (window.AudioContext) {
      const O = window.AudioContext;
      window.AudioContext = function (...a) { window.__mic.ac++; return new O(...a); };
    }
  });

  await page.goto(INDEX, { waitUntil: 'load' });
  await sleep(300);

  check('no console errors/warnings on load', consoleErrors.length === 0, consoleErrors.join(' | '));
  check('no uncaught page errors', pageErrors.length === 0, pageErrors.join(' | '));
  const nonLocal = requests.filter(u => !u.startsWith('file://'));
  check('all requests are local files', nonLocal.length === 0, `${requests.length} requests; ${nonLocal.join(', ')}`);
  console.log('   requests:', requests.map(u => u.replace('file://' + SITE, '')).join(', '));
  const failedReqs = requests.filter(u => u.endsWith('favicon.ico'));
  check('no missing favicon.ico request', failedReqs.length === 0);

  // DOM structure facts
  const dom = await page.evaluate(() => {
    const out = {};
    out.h1Count = document.querySelectorAll('h1').length;
    out.h1Text = document.querySelector('h1') && document.querySelector('h1').textContent.replace(/\s+/g, ' ').trim();
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map(h => +h.tagName[1]);
    out.headingSkip = headings.some((l, i) => i > 0 && l > headings[i - 1] + 1);
    out.headingLevels = headings.join(',');
    out.landmarks = {
      header: !!document.querySelector('header'),
      nav: !!document.querySelector('nav'),
      main: !!document.querySelector('main'),
      footer: !!document.querySelector('footer'),
    };
    out.title = document.title;
    out.desc = (document.querySelector('meta[name="description"]') || {}).content || '';
    out.lang = document.documentElement.lang;
    out.colorScheme = (document.querySelector('meta[name="color-scheme"]') || {}).content || '';
    out.themeColors = [...document.querySelectorAll('meta[name="theme-color"]')].map(m => m.media + ' => ' + m.content);
    out.og = ['og:type', 'og:title', 'og:description', 'og:image'].map(p => { const m = document.querySelector(`meta[property="${p}"]`); return m ? m.content : null; });
    out.tw = ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image'].map(p => { const m = document.querySelector(`meta[name="${p}"]`); return m ? m.content : null; });
    let jsonld = null;
    try { jsonld = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent); } catch (e) { jsonld = { parseError: String(e) }; }
    out.jsonld = jsonld;
    out.externalAssets = [...document.querySelectorAll('link[href],script[src],img[src],source[src],video[src],audio[src],iframe[src],use[href],use[xlink\\:href]')]
      .map(e => e.getAttribute('src') || e.getAttribute('href'))
      .filter(u => /^(https?:)?\/\//.test(u) || /^\/\//.test(u));
    out.styleUrls = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.getAttribute('href'));
    out.scripts = [...document.querySelectorAll('script[src]')].map(l => l.getAttribute('src'));
    out.inlineHandlers = document.querySelectorAll('[onclick],[onload],[onchange],[onsubmit],[onkeydown]').length;
    out.importInCss = [...document.styleSheets].some(s => { try { return [...s.cssRules].some(r => r.type === 3); } catch { return false; } });
    out.skip = (() => { const a = document.querySelector('a.skip'); return a ? { href: a.getAttribute('href'), first: document.querySelector('body').querySelector('a,button,input,select,textarea,[tabindex]') === a } : null; })();
    // anchors
    const hrefs = [...document.querySelectorAll('a[href^="#"]')].map(a => a.getAttribute('href'));
    out.anchorHrefs = [...new Set(hrefs)];
    out.anchors = out.anchorHrefs.map(h => ({ h, ok: h === '#' ? false : !!document.getElementById(h.slice(1)) }));
    out.brokenAnchors = out.anchors.filter(a => !a.ok).map(a => a.h);
    // media slots
    out.slots = [...document.querySelectorAll('[data-media-slot]')].map(f => ({
      slot: f.dataset.mediaSlot, kind: f.dataset.mediaKind,
      children: f.children.length, childMedia: f.querySelectorAll('img,video,svg,canvas,picture,iframe').length,
      ariaHidden: f.getAttribute('aria-hidden'),
      text: f.textContent.trim(),
    }));
    out.slotCount = document.querySelectorAll('[data-media-slot]').length;
    // FAQ
    const det = [...document.querySelectorAll('details')];
    out.faq = { count: det.length, firstOpen: det[0] ? det[0].open : false, summaries: det.map(d => d.querySelector('summary') ? d.querySelector('summary').textContent.trim() : '') };
    out.detailsOutsideFaq = document.querySelectorAll('details').length;
    // img/video anywhere
    out.imgs = document.querySelectorAll('img').length;
    out.videos = document.querySelectorAll('video').length;
    out.iframes = document.querySelectorAll('iframe').length;
    // download-ish links
    out.downloadLinks = [...document.querySelectorAll('a')].filter(a => /download|dmg|\.zip/i.test(a.textContent + ' ' + a.href)).map(a => a.outerHTML.slice(0, 120));
    // internal/external links
    out.externalLinks = [...document.querySelectorAll('a[href^="http"]')].map(a => ({ href: a.href, rel: a.getAttribute('rel'), target: a.getAttribute('target') }));
    // copy strings
    const bodyText = document.body.innerText;
    out.bodyText = bodyText;
    out.htmlText = document.documentElement.outerHTML;
    // font sizes
    out.minFont = (() => { let min = 999, sel = ''; for (const el of document.querySelectorAll('body *')) { if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue; const fs = parseFloat(cs.fontSize); if (el.getClientRects().length === 0) continue; if (fs < min) { min = fs; sel = el.tagName + '.' + el.className; } } return { min, sel }; })();
    out.btnTargets = [...document.querySelectorAll('button, a, input, summary')].filter(el => {
      const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
    }).map(el => ({ tag: el.tagName, id: el.id, cls: String(el.className).slice(0, 30), w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40) })).filter(x => x.h < 24 && x.w < 24);
    return out;
  });

  // --- structure
  check('index.html + 6 assets exist', ['index.html', 'styles.css', 'app.js', 'assets/favicon.svg', 'assets/MEDIA-SLOTS.md', 'assets/README.md', 'assets/og-image.svg'].every(f => fs.existsSync(path.join(SITE, f))));
  check('one <h1>', dom.h1Count === 1, `${dom.h1Count}; text="${dom.h1Text}"`);
  check('h1 text matches copy deck', dom.h1Text === "Say it. It's written.", dom.h1Text);
  check('headings descend logically (no skipped level)', !dom.headingSkip, dom.headingLevels);
  check('landmarks header/nav/main/footer present', Object.values(dom.landmarks).every(Boolean), JSON.stringify(dom.landmarks));
  check('skip link is first focusable element', dom.skip && dom.skip.first, JSON.stringify(dom.skip));
  check('no inline event handlers', dom.inlineHandlers === 0);
  check('no external asset URLs in src/href', dom.externalAssets.length === 0, JSON.stringify(dom.externalAssets));
  check('all in-page anchors resolve', dom.brokenAnchors.length === 0, `${dom.anchorHrefs.length} unique anchors; broken: ${dom.brokenAnchors.join(',')}`);
  console.log('   anchor targets:', dom.anchorHrefs.join(' '));

  // --- metadata
  check('title exact', dom.title === 'Zelquen — private hold-to-talk dictation for macOS', dom.title);
  check('meta description exact', dom.desc === 'Hold a key, speak, let go. Zelquen transcribes locally on your Mac and pastes at your cursor. No account, no cloud, no audio leaving your machine.', dom.desc);
  check('html lang=en', dom.lang === 'en');
  check('meta color-scheme light dark', dom.colorScheme === 'light dark');
  check('two theme-color metas (light+dark)', dom.themeColors.length === 2, dom.themeColors.join(' ; '));
  check('OG tags present (4)', dom.og.every(Boolean), JSON.stringify(dom.og));
  check('Twitter tags present (4)', dom.tw.every(Boolean), JSON.stringify(dom.tw));
  check('OG image points at local file that exists', dom.og[3] === 'assets/og-image.svg' && fs.existsSync(path.join(SITE, 'assets/og-image.svg')), dom.og[3]);
  check('JSON-LD parses', dom.jsonld && !dom.jsonld.parseError, JSON.stringify(dom.jsonld).slice(0, 200));
  check('JSON-LD SoftwareApplication fields', dom.jsonld['@type'] === 'SoftwareApplication' && dom.jsonld.name === 'Zelquen' && dom.jsonld.applicationCategory === 'ProductivityApplication' && dom.jsonld.operatingSystem === 'macOS 14+' && dom.jsonld.offers && dom.jsonld.offers.price === '0' && dom.jsonld.offers.priceCurrency === 'USD' && !!dom.jsonld.license, JSON.stringify(dom.jsonld));
  check('JSON-LD has no aggregateRating', !dom.jsonld.aggregateRating);

  // --- Before/After
  check('exactly two media slots', dom.slotCount === 2, JSON.stringify(dom.slots.map(s => s.slot + '/' + s.kind)));
  check('slot kinds: before=image, after=video', dom.slots.some(s => s.slot === 'before' && s.kind === 'image') && dom.slots.some(s => s.slot === 'after' && s.kind === 'video'));
  check('slots are empty (no element children, no media, no text)', dom.slots.every(s => s.children === 0 && s.childMedia === 0 && s.text === ''), JSON.stringify(dom.slots));
  check('slots are aria-hidden until owner adds media', dom.slots.every(s => s.ariaHidden === 'true'));
  check('no <img>/<video>/<iframe> anywhere in page', dom.imgs === 0 && dom.videos === 0 && dom.iframes === 0, `img=${dom.imgs} video=${dom.videos} iframe=${dom.iframes}`);

  // --- FAQ
  check('FAQ uses <details>, 10 answers', dom.faq.count === 10, `${dom.faq.count}: ${dom.faq.summaries.join(' | ')}`);
  check('first FAQ open', dom.faq.firstOpen === true);

  // --- honesty
  const bt = dom.bodyText.replace(/\s+/g, ' ');
  check('no rendered download link/button', dom.downloadLinks.length === 0, dom.downloadLinks.join(' | '));
  check('hero CTA is a demo anchor, not a download', (await page.locator('.hero-actions a').first().getAttribute('href')) === '#demo');
  check('copy deck: eyebrow PRIVATE DICTATION FOR MACOS', /PRIVATE DICTATION FOR MACOS/.test(bt) || /PRIVATE DICTATION FOR MACOS/i.test(bt));
  check('copy deck: demo label present in visible text', bt.toUpperCase().includes('INTERACTIVE PREVIEW — SIMULATION, NO MICROPHONE, NO AUDIO LEAVES THIS PAGE'));
  check('copy deck: build note present', bt.includes('Ad-hoc signed. macOS asks for permissions again after every rebuild.'));
  check('copy deck: BEFORE / AFTER labels present', bt.includes('BEFORE') && bt.includes('AFTER'));
  check('copy deck: BEFORE/AFTER headings', bt.includes('Typing it out') && bt.includes('Saying it once'));
  check('copy deck: h2 The same sentence, two ways.', bt.includes('The same sentence, two ways.'));
  check('copy deck: hero promise', bt.includes('No account. No cloud. No audio leaving your machine.'));
  check('copy deck: Copied — press ⌘V appears in page copy', bt.includes('Copied — press ⌘V'));
  check('footer copyright string', bt.includes('© 2026 Zelquen · MIT · Made for macOS'));
  check('no fake testimonials / ratings / user counts', !/(testimonial|★★★★★|users? love|trusted by|\d+\s*(users|customers|downloads))/i.test(bt));
  const demoSectionText = await page.locator('#demo').innerText();
  check('demo section says it is a simulation and nothing is recorded', /simulat/i.test(demoSectionText) && /Nothing is recorded/i.test(demoSectionText));

  // external links rel
  check('external links all have rel=noopener noreferrer', dom.externalLinks.length > 0 && dom.externalLinks.every(l => l.rel && l.rel.includes('noopener') && l.rel.includes('noreferrer')), JSON.stringify(dom.externalLinks));
  check('no target=_blank without rel', dom.externalLinks.every(l => !l.target || l.rel));

  // ---------------------------------------------------------------
  // 1b. v2: brand, banned words, dramatic hero, motion, reveal
  // ---------------------------------------------------------------
  const readSite = f => fs.readFileSync(path.join(SITE, f), 'utf8');
  const siteFiles = ['index.html', 'styles.css', 'app.js', 'assets/favicon.svg', 'assets/og-image.svg', 'assets/README.md', 'assets/MEDIA-SLOTS.md'];
  const whisperHits = siteFiles.filter(f => /whisper/i.test(readSite(f)));
  check('no site file mentions "whisper"', whisperHits.length === 0, whisperHits.join(','));
  const saylineHits = siteFiles.filter(f => /sayline/i.test(readSite(f)));
  check('no site file mentions "Sayline" (renamed Zelquen)', saylineHits.length === 0, saylineHits.join(','));
  check('brand: header and giant footer wordmark read Zelquen',
    (await page.locator('.site-header .brand').innerText()).trim() === 'Zelquen' &&
    (await page.locator('.footer-wordmark').innerText()).trim() === 'Zelquen');
  check('copy: rendered text never says Sayline or whisper', !/sayline|whisper/i.test(bt));
  const brandMentions = (bt.match(/Zelquen/g) || []).length;
  check('copy: brand name Zelquen used throughout', brandMentions >= 8, String(brandMentions));
  // css: still no literal colours outside the token blocks
  const cssText = readSite('styles.css');
  const cssStripped = cssText.replace(/:root\s*\{[^}]*\}/g, '').replace(/\n\.band-dark\s*\{[^}]*\}/g, '');
  const cssLiterals = cssStripped.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => /#[0-9A-Fa-f]{3,8}\b|rgba?\(/.test(l));
  check('css: no literal colours outside the token blocks', cssLiterals.length === 0, JSON.stringify(cssLiterals.slice(0, 5)));

  const heroFacts = await page.evaluate(() => {
    const cs = el => getComputedStyle(el);
    const h1 = document.querySelector('h1');
    const bars = [...document.querySelectorAll('.hv-bars i')];
    const text = document.querySelector('.hv-text');
    const prog = cs(document.getElementById('scroll-progress')).transform;
    return {
      h1Size: parseFloat(cs(h1).fontSize),
      h1Weight: +cs(h1).fontWeight,
      bars: bars.length,
      barsAnim: bars.filter(b => cs(b).animationName !== 'none').length,
      bands: document.querySelectorAll('.band-dark').length,
      hvTextAnim: cs(text).animationName,
      revealCount: document.querySelectorAll('[data-reveal]').length,
      progress0: parseFloat(prog.split('(')[1]),
      htmlHasJs: document.documentElement.classList.contains('js'),
    };
  });
  check('hero: oversized h1 (>= 90px at 1280, weight >= 700)', heroFacts.h1Size >= 90 && heroFacts.h1Weight >= 700, JSON.stringify({ size: heroFacts.h1Size, weight: heroFacts.h1Weight }));
  check('hero: 24 animated waveform bars', heroFacts.bars === 24 && heroFacts.barsAnim === 24, `${heroFacts.bars} bars, ${heroFacts.barsAnim} animating`);
  check('hero: CSS typewriter on the typed line', heroFacts.hvTextAnim !== 'none', heroFacts.hvTextAnim);
  check('cinematic dark bands present (>= 5 .band-dark sections)', heroFacts.bands >= 5, String(heroFacts.bands));
  check('scroll progress present and at zero at top of page', heroFacts.progress0 === 0, String(heroFacts.progress0));
  const scrolled = await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = 'auto';
    window.scrollTo(0, 900);
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t = getComputedStyle(document.getElementById('scroll-progress')).transform;
    return { p: parseFloat(t.split('(')[1]), y: Math.round(scrollY) };
  });
  check('scroll progress advances with scroll', scrolled.p > 0 && scrolled.y > 0, JSON.stringify(scrolled));
  await page.evaluate(() => window.scrollTo(0, 0));
  check('reveal elements are gated on the js class', heroFacts.htmlHasJs && heroFacts.revealCount > 10, `${heroFacts.revealCount} [data-reveal]`);

  // scroll the whole page once, then verify every reveal block ends visible
  await page.evaluate(async () => {
    document.documentElement.style.scrollBehavior = 'auto';
    const stepY = Math.round(innerHeight * 0.6);
    for (let y = 0; y <= document.documentElement.scrollHeight; y += stepY) {
      window.scrollTo(0, y);
      await new Promise(r => setTimeout(r, 80));
    }
    window.scrollTo(0, 0);
    document.documentElement.style.scrollBehavior = '';
  });
  await sleep(950);
  const revealState = await page.evaluate(() => {
    const els = [...document.querySelectorAll('[data-reveal]')];
    return { total: els.length, inClass: els.filter(e => e.classList.contains('in')).length, hidden: els.filter(e => parseFloat(getComputedStyle(e).opacity) < 1).length };
  });
  check('scroll reveal: every [data-reveal] block ends fully visible', revealState.total > 10 && revealState.inClass === revealState.total && revealState.hidden === 0, JSON.stringify(revealState));

  // without JavaScript nothing is hidden
  const njCtx = await browser.newContext({ viewport: { width: 1280, height: 900 }, javaScriptEnabled: false });
  const nj = await njCtx.newPage();
  await nj.goto(INDEX, { waitUntil: 'load' });
  const njFacts = await nj.evaluate(() => ({ jsClass: document.documentElement.classList.contains('js'), opacity: parseFloat(getComputedStyle(document.querySelector('[data-reveal]')).opacity), h1: document.querySelector('h1').textContent.replace(/\s+/g, ' ').trim() }));
  check('no-JS: content is never hidden (reveal gated on html.js)', njFacts.jsClass === false && njFacts.opacity === 1, JSON.stringify(njFacts));
  await njCtx.close();

  // ---------------------------------------------------------------
  // 2. Demo state machine (pointer + keyboard + escape + copy-only + reset)
  // ---------------------------------------------------------------
  await page.locator('#demo').scrollIntoViewIfNeeded();
  await sleep(200);

  const snap = () => page.evaluate(() => {
    const st = document.getElementById('stage');
    const key = document.getElementById('keycap');
    const ed = document.getElementById('editor');
    const chip = document.getElementById('clipboard-chip');
    return {
      state: st.dataset.state,
      hud: document.getElementById('hud-text').textContent,
      timer: document.getElementById('timer').textContent,
      pressed: key.getAttribute('aria-pressed'),
      icon: document.querySelector('#state-icon use').getAttribute('href'),
      text: ed.textContent,
      chipHidden: chip.hidden,
      chipText: document.getElementById('clipboard-text').textContent,
      caretVisible: getComputedStyle(ed).caretColor,
      waveDisplay: getComputedStyle(document.querySelector('.wave')).display,
      waveAnim: getComputedStyle(document.querySelector('.wave i')).animationName,
      waveState: getComputedStyle(document.querySelector('.wave i')).animationPlayState,
      editable: ed.contentEditable,
      hudLive: document.querySelector('.hud').getAttribute('role') + '/' + document.querySelector('.hud').getAttribute('aria-live'),
      timerHidden: document.getElementById('timer').getAttribute('aria-hidden'),
      scrollTop: ed.scrollTop,
      edHeight: ed.getBoundingClientRect().height,
    };
  });

  const keyBox = await page.locator('#keycap').boundingBox();
  const kx = keyBox.x + keyBox.width / 2, ky = keyBox.y + keyBox.height / 2;

  let s = await snap();
  check('initial state idle, hud empty, aria-pressed=false', s.state === 'idle' && s.hud === '' && s.pressed === 'false' && s.timer === '', JSON.stringify(s));
  check('HUD role=status aria-live=polite, timer aria-hidden', s.hudLive === 'status/polite' && s.timerHidden === 'true', s.hudLive + ' timer aria-hidden=' + s.timerHidden);

  // pointer hold
  await page.mouse.move(kx, ky);
  await page.mouse.down();
  await sleep(150);
  const rec0 = await snap();
  check('pointerdown → recording, Listening…, aria-pressed=true, icon mark', rec0.state === 'recording' && rec0.hud === 'Listening…' && rec0.pressed === 'true' && rec0.icon === '#mark', JSON.stringify({ st: rec0.state, hud: rec0.hud, pressed: rec0.pressed, icon: rec0.icon }));
  check('recording: waveform visible and animating', (rec0.waveDisplay === 'inline-flex' || rec0.waveDisplay === 'flex') && rec0.waveAnim !== 'none' && rec0.waveState === 'running', `${rec0.waveDisplay}/${rec0.waveAnim}/${rec0.waveState}`);
  await sleep(1100);
  const rec1 = await snap();
  check('timer ticks (m:ss), starts 0:00', rec1.timer === '0:01', '"' + rec1.timer + '"');
  check('recording: caret hidden', rec1.caretVisible === 'rgba(0, 0, 0, 0)' || rec1.caretVisible === 'transparent', rec1.caretVisible);

  await page.mouse.up();
  await sleep(120);
  const tr = await snap();
  check('pointerup → transcribing, Transcribing…, timer cleared', tr.state === 'transcribing' && tr.hud === 'Transcribing…' && tr.timer === '', JSON.stringify({ st: tr.state, hud: tr.hud, timer: tr.timer }));
  check('transcribing: icon hourglass', tr.icon === '#hourglass', tr.icon);
  check('transcribing: wave shown but frozen', (tr.waveDisplay === 'inline-flex' || tr.waveDisplay === 'flex') && tr.waveState === 'paused', tr.waveDisplay + '/' + tr.waveState);

  // ignored start while transcribing
  await page.mouse.down(); await sleep(60); await page.mouse.up();
  const ign = await snap();
  check('new start while transcribing is ignored', ign.state === 'transcribing' || ign.state === 'inserting', ign.state);

  // wait for inserting
  const gotInserting = await waitFor(async () => (await snap()).state === 'inserting', 3000);
  const ins = await snap();
  check('transcribing → inserting after ~900 ms, HUD Pasted', gotInserting && ins.hud === 'Pasted', JSON.stringify({ st: ins.state, hud: ins.hud }));
  check('inserting: editor is read-only during typing', ins.editable === 'false', ins.editable);
  // partial text mid-typing
  await sleep(300);
  const mid = await snap();
  check('transcript types progressively', mid.text.length > 0 && mid.text.length < 38, `${mid.text.length} chars`);
  // editor should not scroll during insertion
  const fullText = 'Hold the key, say what you mean, let go.';
  const doneTyping = await waitFor(async () => (await snap()).text === fullText, 6000);
  const done = await snap();
  check('full transcript inserted exactly', doneTyping, done.text);
  check('editor never scrolled during insertion', done.scrollTop === 0, 'scrollTop=' + done.scrollTop);
  check('editor height fixed (no layout shift)', done.edHeight === rec0.edHeight, `${rec0.edHeight} → ${done.edHeight}`);
  const backIdle = await waitFor(async () => (await snap()).state === 'idle', 2500);
  check('idle after ~1.2 s, HUD cleared, icon mic', backIdle && (await snap()).hud === '' && (await snap()).icon === '#mic', JSON.stringify(await snap()));

  // Escape during recording
  await page.evaluate(() => document.getElementById('editor').textContent = '');
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(200);
  await page.keyboard.press('Escape');
  await sleep(150);
  const c1 = await snap();
  check('Escape during recording → Cancelled, nothing inserted', c1.state === 'cancelled' && c1.hud === 'Cancelled' && c1.text === '', JSON.stringify({ st: c1.state, hud: c1.hud, text: c1.text }));
  await page.mouse.up();
  const c1done = await waitFor(async () => (await snap()).state === 'idle', 2500);
  check('cancelled → idle after ~1.2 s', c1done);

  // Escape during transcribing
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(150); await page.mouse.up(); await sleep(200);
  await page.keyboard.press('Escape'); await sleep(120);
  const c2 = await snap();
  check('Escape during transcribing → Cancelled', c2.state === 'cancelled' && c2.hud === 'Cancelled', JSON.stringify({ st: c2.state, hud: c2.hud }));
  await sleep(1400);
  const c2done = await snap();
  check('cancelled transcribe leaves editor empty', c2done.text === '' && c2done.state === 'idle', JSON.stringify({ t: c2done.text, st: c2done.state }));

  // Pointer leave while held — stop
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(150);
  await page.mouse.move(kx, ky - 200, { steps: 5 }); await sleep(120);
  const pl = await snap();
  await page.mouse.up();
  check('pointer drag off keycap stops recording', pl.state === 'transcribing' || pl.state === 'cancelled', pl.state + ' / ' + pl.hud);
  await sleep(1500);
  // Reset to clean state
  await page.locator('#reset').click(); await sleep(150);

  // Keyboard: Space hold, Enter hold
  await page.locator('#keycap').focus();
  await page.keyboard.down('Space'); await sleep(180);
  const k1 = await snap();
  check('keyboard Space keydown → recording', k1.state === 'recording' && k1.hud === 'Listening…', k1.state + '/' + k1.hud);
  await page.keyboard.up('Space'); await sleep(120);
  const k2 = await snap();
  check('keyboard Space keyup → transcribing', k2.state === 'transcribing', k2.state);
  await page.keyboard.press('Escape'); await sleep(150);
  check('keyboard Escape cancels keyboard session', (await snap()).state === 'cancelled');
  await sleep(1400);

  await page.keyboard.down('Enter'); await sleep(180);
  const k3 = await snap();
  check('keyboard Enter keydown → recording', k3.state === 'recording', k3.state);
  await page.keyboard.up('Enter'); await sleep(120);
  check('keyboard Enter keyup → transcribing', (await snap()).state === 'transcribing');
  await page.keyboard.press('Escape'); await sleep(1500);

  // Reset mid-recording (keyboard hold on the focused key + mouse click Reset = a real second-hand path)
  await page.locator('#keycap').focus();
  await page.keyboard.down('Space'); await sleep(250);
  const preReset = await snap();
  await page.locator('#reset').click(); await sleep(150);
  const rs = await snap();
  await page.keyboard.up('Space');
  check('Reset during recording → idle, editor empty, nothing stale', preReset.state === 'recording' && rs.state === 'idle' && rs.text === '' && rs.timer === '', JSON.stringify({ pre: preReset.state, st: rs.state, text: rs.text, timer: rs.timer }));
  await sleep(1800);
  const rs2 = await snap();
  check('no stale text appears after Reset', rs2.text === '' && rs2.state === 'idle', JSON.stringify({ t: rs2.text, st: rs2.state }));

  // Reset mid-typing ("inserting")
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(120); await page.mouse.up();
  await waitFor(async () => (await snap()).state === 'inserting', 3000); await sleep(250);
  await page.locator('#reset').click(); await sleep(1600);
  const rs3 = await snap();
  check('Reset during insertion → idle, editor stays empty', rs3.state === 'idle' && rs3.text === '', JSON.stringify({ st: rs3.state, text: rs3.text }));

  // Copy-only mode
  await page.locator('.toggle-label').click(); await sleep(120);
  const co = await page.evaluate(() => document.getElementById('copy-only').checked);
  check('copy-only switch toggles', co === true, 'checked=' + co);
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(150); await page.mouse.up();
  const gotCopied = await waitFor(async () => (await snap()).hud === 'Copied — press ⌘V', 3000);
  const cp = await snap();
  check('copy-only → HUD "Copied — press ⌘V", editor untouched', gotCopied && cp.text === '', JSON.stringify({ hud: cp.hud, st: cp.state, text: cp.text }));
  check('copy-only → clipboard chip revealed with transcript', cp.chipHidden === false && cp.chipText === fullText, JSON.stringify({ hidden: cp.chipHidden, text: cp.chipText }));
  const chipLabel = await page.locator('.chip-label').innerText();
  check('chip labelled as simulated, not a real clipboard write', /CLIPBOARD/i.test(chipLabel) && /Simulated/i.test(chipLabel) && /not copied to your device/i.test(chipLabel), chipLabel.replace(/\s+/g, ' '));
  const backIdle2 = await waitFor(async () => (await snap()).state === 'idle', 3500);
  check('copy-only → idle after ~2.4 s', backIdle2);
  await page.locator('.toggle-label').click(); await sleep(100);
  check('copy-only switch untoggles', (await page.evaluate(() => document.getElementById('copy-only').checked)) === false);
  await page.locator('#reset').click(); await sleep(150);

  // layout shift: the clipboard chip must not make the stage jump
  const stageIdleH = await page.evaluate(() => document.getElementById('stage').getBoundingClientRect().height);
  await page.locator('.toggle-label').click(); await sleep(80);
  await page.mouse.move(kx, ky); await page.mouse.down(); await sleep(120); await page.mouse.up();
  await waitFor(async () => (await snap()).hud === 'Copied — press ⌘V', 3000);
  const stageChipH = await page.evaluate(() => document.getElementById('stage').getBoundingClientRect().height);
  check('copy-only chip does not change stage height (reserved space)', Math.abs(stageChipH - stageIdleH) < 1, `${stageIdleH} → ${stageChipH}`);
  await page.locator('.toggle-label').click(); await sleep(80);
  await page.locator('#reset').click(); await sleep(120);

  // mic / audio probe
  const mic = await page.evaluate(() => window.__mic);
  check('no getUserMedia / MediaRecorder / AudioContext calls throughout', mic.gum === 0 && mic.mr === 0 && mic.ac === 0, JSON.stringify(mic));

  // copy-commands button
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await page.locator('#build').scrollIntoViewIfNeeded();
  await page.locator('#copy-commands').click(); await sleep(300);
  const fb = await page.locator('#copy-feedback').innerText();
  check('Copy commands gives feedback (copied or selected fallback)', /copied|selected/i.test(fb), fb);
  const clip = await page.evaluate(async () => { try { return await navigator.clipboard.readText(); } catch (e) { return 'ERR:' + e.message; } });
  console.log('   clipboard after Copy commands:', JSON.stringify(clip).slice(0, 200));
  if (/copied/i.test(fb)) {
    check('clipboard holds exactly the displayed build commands', clip.trim() === (await page.locator('#commands').innerText()).trim());
  }
  const cmds = (await page.locator('#commands').innerText()).trim();
  check('build commands contain no fake clone URL', !/git clone|github\.com|http/.test(cmds), cmds.replace(/\n/g, ' ; '));

  // ---------------------------------------------------------------
  // 2b. Simulated voice: typed words land verbatim; empty voice fails
  // ---------------------------------------------------------------
  await page.locator('#reset').click(); await sleep(120);
  await page.locator('#demo').scrollIntoViewIfNeeded(); await sleep(150);
  const voiceDefault = await page.locator('#voice').inputValue();
  check('simulated voice field prefilled with a default sentence', voiceDefault === 'Hold the key, say what you mean, let go.', voiceDefault);
  const keyCenter = async () => { const b = await page.locator('#keycap').boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
  const custom = 'Meet me at 9:30 — bring the Q3 numbers, not the slides!';
  await page.locator('#voice').fill(custom);
  let kc = await keyCenter();
  await page.mouse.move(kc.x, kc.y); await page.mouse.down(); await sleep(120); await page.mouse.up();
  const verbatimDone = await waitFor(async () => (await snap()).text === custom, 6000);
  check('typed voice text lands in the document verbatim (punctuation included)', verbatimDone, JSON.stringify((await snap()).text));
  await waitFor(async () => (await snap()).state === 'idle', 2500);

  await page.locator('#reset').click(); await sleep(120);
  check('Reset leaves the simulated voice text alone', (await page.locator('#voice').inputValue()) === custom);
  await page.locator('#voice').fill('');
  kc = await keyCenter();
  await page.mouse.move(kc.x, kc.y); await page.mouse.down(); await sleep(120); await page.mouse.up();
  await waitFor(async () => ['failed', 'inserting'].includes((await snap()).state), 3000);
  const emptySnap = await page.evaluate(() => ({ st: document.getElementById('stage').dataset.state, hud: document.getElementById('hud-text').textContent, text: document.getElementById('editor').textContent }));
  check('empty voice field -> "No speech detected.", nothing inserted', emptySnap.st === 'failed' && emptySnap.hud === 'No speech detected.' && emptySnap.text === '', JSON.stringify(emptySnap));
  await waitFor(async () => (await snap()).state === 'idle', 3000);
  await page.locator('#voice').fill(voiceDefault);

  // ---------------------------------------------------------------
  // 3. Responsive widths + theme screenshots
  // ---------------------------------------------------------------
  const widths = [360, 390, 768, 1024, 1280, 1440];
  const measured = {};
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: 900 });
      await sleep(180);
      const m = await page.evaluate(() => {
        const de = document.documentElement;
        const slots = [...document.querySelectorAll('[data-media-slot]')].map(f => { const r = f.getBoundingClientRect(); return { slot: f.dataset.mediaSlot, w: r.width, h: r.height, ratio: r.width / r.height, top: Math.round(r.top), left: Math.round(r.left), bg: getComputedStyle(f).backgroundColor, bw: getComputedStyle(f).borderTopWidth, bgImg: getComputedStyle(f).backgroundImage }; });
        const header = document.querySelector('.site-header').getBoundingClientRect();
        const clipped = [];
        for (const el of document.querySelectorAll('a,button,h1,h2,h3,p,li,summary,pre,code,span')) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.right > innerWidth + 1 || r.left < -1) clipped.push(el.tagName + '.' + String(el.className).slice(0, 20) + ':' + Math.round(r.left) + '-' + Math.round(r.right));
        }
        return {
          scrollW: de.scrollWidth, clientW: de.clientWidth,
          slots, headerH: header.height, headerPos: getComputedStyle(document.querySelector('.site-header')).position,
          clipped: clipped.slice(0, 8),
          navDisplay: getComputedStyle(document.querySelector('nav')).display,
          menuToggleDisplay: getComputedStyle(document.getElementById('menu-toggle')).display,
          h1Size: getComputedStyle(document.querySelector('h1')).fontSize,
        };
      });
      measured[`${scheme}@${w}`] = m;
      const overflow = m.scrollW > m.clientW;
      check(`${scheme} ${w}px: no horizontal overflow`, !overflow, `scrollWidth=${m.scrollW} clientWidth=${m.clientW}`);
      check(`${scheme} ${w}px: nothing clipped horizontally`, m.clipped.length === 0, m.clipped.join(' | '));
      check(`${scheme} ${w}px: both frames 16:10`, m.slots.length === 2 && m.slots.every(x => Math.abs(x.ratio - 1.6) < 0.02), m.slots.map(x => `${x.slot}:${Math.round(x.w)}x${Math.round(x.h)}=${x.ratio.toFixed(3)}`).join(' '));
      if (w >= 1024) check(`${scheme} ${w}px: frames sit side by side`, m.slots.length === 2 && Math.abs(m.slots[0].top - m.slots[1].top) < 2, m.slots.map(x => `top=${x.top} left=${x.left}`).join(' '));
      if (w <= 700) check(`${scheme} ${w}px: frames stack`, m.slots.length === 2 && m.slots[1].top > m.slots[0].top + 100, m.slots.map(x => `top=${x.top}`).join(' '));
      if (w <= 900) check(`${scheme} ${w}px: nav collapses behind menu button`, m.navDisplay === 'none' && m.menuToggleDisplay !== 'none', `nav=${m.navDisplay} toggle=${m.menuToggleDisplay}`);
      if (w > 900) check(`${scheme} ${w}px: desktop nav visible, no hamburger`, m.navDisplay !== 'none' && m.menuToggleDisplay === 'none', `nav=${m.navDisplay} toggle=${m.menuToggleDisplay}`);
      if (scheme === 'light' || w === 1280) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await sleep(120);
        await page.screenshot({ path: path.join(SHOTS, `${scheme}-${w}.png`), fullPage: true });
      }
    }
  }
  // slot surface colours for the two themes
  console.log('   slot bg (dark@1280):', JSON.stringify(measured['dark@1280'].slots.map(s => ({ slot: s.slot, bg: s.bg, border: s.bw, bgImg: s.bgImg }))));
  check('frames have plain surface, no background image', measured['dark@1280'].slots.every(s => s.bgImg === 'none'));
  console.log('   slot bg (light@1280):', JSON.stringify(measured['light@1280'].slots.map(s => ({ slot: s.slot, bg: s.bg, border: s.bw }))));

  // ---------------------------------------------------------------
  // 4. Dark / light contrast + tokens
  // ---------------------------------------------------------------
  const contrast = {};
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    contrast[scheme] = await page.evaluate(() => {
      function rgb(str) {
        const m = str.match(/rgba?\(([^)]+)\)/);
        if (m) { const p = m[1].split(',').map(Number); return p.slice(0, 3); }
        const h = str.trim().replace('#', '');
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      }
      function lum(c) { const a = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
      function ratio(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
      const cs = getComputedStyle(document.documentElement);
      const v = n => rgb(cs.getPropertyValue(n).trim() || getComputedStyle(document.body).getPropertyValue(n).trim());
      const tokens = { paper: v('--paper'), surface: v('--surface'), 'surface-2': v('--surface-2'), ink: v('--ink'), 'ink-2': v('--ink-2'), signal: v('--signal'), 'signal-soft': v('--signal-soft'), alert: v('--alert') };
      const pairs = [['ink', 'paper'], ['ink-2', 'paper'], ['ink-2', 'surface'], ['ink-2', 'surface-2'], ['signal', 'paper'], ['signal', 'surface'], ['signal', 'signal-soft'], ['paper', 'signal'], ['ink', 'signal-soft'], ['ink', 'surface'], ['alert', 'surface'], ['ink-2', 'signal-soft']];
      return { tokens, ratios: pairs.map(([f, b]) => `${f} on ${b}: ${ratio(tokens[f], tokens[b]).toFixed(2)}`) };
    });
    console.log(`   contrast ${scheme}:`, contrast[scheme].ratios.join(' | '));
  }
  const allRatios = ['light', 'dark'].map(s => contrast[s].ratios.map(r => ({ r, v: parseFloat(r.split(': ')[1]) }))).flat();
  const bodyPairs = allRatios.filter(x => /^(ink|ink-2) on (paper|surface|surface-2|signal-soft)$/.test(x.r.split(':')[0]));
  check('body/secondary text ≥ 4.5:1 in both themes', bodyPairs.every(x => x.v >= 4.5), bodyPairs.filter(x => x.v < 4.5).map(x => x.r).join(' | ') || 'all ok');
  const signalPairs = allRatios.filter(x => /^signal on (paper|surface)$/.test(x.r.split(':')[0]));
  check('signal text on paper/surface ≥ 4.5:1', signalPairs.every(x => x.v >= 4.5), signalPairs.map(x => x.r).join(' | '));
  const btnPair = allRatios.filter(x => /^paper on signal$/.test(x.r.split(':')[0]));
  check('primary button contrast ≥ 4.5:1', btnPair.every(x => x.v >= 4.5), btnPair.map(x => x.r).join(' | '));

  // band-dark tokens (the hero is always dark, in both themes)
  const bandRatios = await page.evaluate(() => {
    function rgb(str) {
      const m = str.match(/rgba?\(([^)]+)\)/);
      if (m) return m[1].split(',').map(Number).slice(0, 3);
      const h = str.trim().replace('#', '');
      return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    }
    function lum(c) { const a = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; }
    function ratio(a, b) { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); }
    const cs = getComputedStyle(document.querySelector('.hero'));
    const v = n => rgb(cs.getPropertyValue(n).trim());
    const t = { paper: v('--paper'), surface: v('--surface'), 'surface-2': v('--surface-2'), ink: v('--ink'), 'ink-2': v('--ink-2'), signal: v('--signal'), 'signal-soft': v('--signal-soft'), alert: v('--alert') };
    const pairs = [['ink', 'paper'], ['ink-2', 'paper'], ['ink', 'surface'], ['ink-2', 'surface'], ['ink', 'surface-2'], ['ink-2', 'surface-2'], ['signal', 'paper'], ['signal', 'surface'], ['paper', 'signal'], ['ink', 'signal-soft'], ['alert', 'surface'], ['ink-2', 'signal-soft']];
    return pairs.map(([f, b]) => ({ pair: `${f} on ${b}`, v: +ratio(t[f], t[b]).toFixed(2) }));
  });
  console.log('   band-dark contrast:', bandRatios.map(x => `${x.pair} ${x.v}`).join(' | '));
  check('band-dark text contrast >= 4.5:1 on every pair', bandRatios.every(x => x.v >= 4.5), bandRatios.filter(x => x.v < 4.5).map(x => `${x.pair}=${x.v}`).join(' | ') || 'all ok');

  // ---------------------------------------------------------------
  // 5. Sticky header does not cover anchored headings
  // ---------------------------------------------------------------
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
  const anchors = ['#how', '#demo', '#compare', '#privacy', '#build', '#features', '#faq', '#requirements'];
  const cover = [];
  // test-only: deterministic landing. Real fragment navigation is checked separately in diag.js
  // (location.hash = '#how' -> target top = 100 px). Here scrollIntoView honours the same
  // scroll-padding-top / scroll-margin-top, with the page's smooth scrolling switched off.
  const dupIds = await page.evaluate(() => { const ids = [...document.querySelectorAll('[id]')].map(e => e.id); return ids.filter((id, i) => ids.indexOf(id) !== i); });
  check('all element ids are unique', dupIds.length === 0, dupIds.join(','));
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, 0); });
  await sleep(80);
  for (const a of anchors) {
    const r = await page.evaluate(id => {
      const el = document.getElementById(id.slice(1));
      el.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'instant' });
      const h = el.getBoundingClientRect();
      const hh = document.querySelector('.site-header').getBoundingClientRect();
      return { top: h.top, headerBottom: hh.bottom, id };
    }, a);
    cover.push(`${a}: top=${Math.round(r.top)} headerBottom=${Math.round(r.headerBottom)}` + (r.top < r.headerBottom - 2 ? '  <-- COVERED' : ''));
  }
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = ''; });
  console.log('   anchor offsets:', cover.join(' | '));
  check('sticky header never covers an anchored target', cover.every(c => !c.includes('COVERED')), cover.filter(c => c.includes('COVERED')).join(' | '));
  check('every anchor lands with its target just below the sticky header', cover.every(c => { const m = c.match(/top=(-?\d+)/); const t = +m[1]; return t >= 76 && t <= 130; }), cover.join(' | '));
  const skipState = await page.evaluate(() => { window.scrollTo(0, 400); const a = document.querySelector('a.skip'); const r = a.getBoundingClientRect(); return { bottom: Math.round(r.bottom), transform: getComputedStyle(a).transform }; });
  check('skip link is off-screen unless focused', skipState.bottom <= 0, JSON.stringify(skipState));

  // ---------------------------------------------------------------
  // 6. Reduced motion context
  // ---------------------------------------------------------------
  const rctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' });
  const rpage = await rctx.newPage();
  await rpage.goto(INDEX, { waitUntil: 'load' });
  await rpage.locator('#demo').scrollIntoViewIfNeeded();
  const rbox = await rpage.locator('#keycap').boundingBox();
  const rsnap = () => rpage.evaluate(() => ({ st: document.getElementById('stage').dataset.state, text: document.getElementById('editor').textContent, timer: document.getElementById('timer').textContent, anim: getComputedStyle(document.querySelector('.wave i')).animationName, waveDisplay: getComputedStyle(document.querySelector('.wave')).display, caretAnim: getComputedStyle(document.getElementById('editor'), '::after').animationName }));
  await rpage.mouse.move(rbox.x + rbox.width / 2, rbox.y + rbox.height / 2);
  await rpage.mouse.down(); await sleep(250);
  const rr = await rsnap();
  check('reduced motion: waveform bars static (animation none)', rr.st === 'recording' && rr.anim === 'none', JSON.stringify(rr));
  const rmFacts = await rpage.evaluate(() => {
    const els = [...document.querySelectorAll('[data-reveal]')];
    const text = document.querySelector('.hv-text');
    return {
      revealHidden: els.filter(e => parseFloat(getComputedStyle(e).opacity) < 1).length,
      heroAnim: getComputedStyle(text).animationName,
      heroTextFull: Math.abs(text.getBoundingClientRect().width - 40 * parseFloat(getComputedStyle(text).fontSize) * 0.6) / Math.max(1, text.getBoundingClientRect().width) < 0.12,
      barAnim: getComputedStyle(document.querySelector('.hv-bars i')).animationName,
    };
  });
  check('reduced motion: hero bars static, typed line fully shown, all reveal blocks visible',
    rmFacts.barAnim === 'none' && rmFacts.heroAnim === 'none' && rmFacts.heroTextFull && rmFacts.revealHidden === 0, JSON.stringify(rmFacts));
  await rpage.mouse.up();
  await sleep(1000);
  const rr2 = await rsnap();
  check('reduced motion: transcript inserted instantly', rr2.text === fullText, `${rr2.text.length} chars after 1.0 s, state=${rr2.st}`);
  await rctx.close();

  // ---------------------------------------------------------------
  // 7. Mobile menu behaviour
  // ---------------------------------------------------------------
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => { location.hash = ''; window.scrollTo(0, 0); });
  await sleep(200);
  const m0 = await page.evaluate(() => ({ nav: getComputedStyle(document.getElementById('navigation')).display, exp: document.getElementById('menu-toggle').getAttribute('aria-expanded') }));
  await page.locator('#menu-toggle').click(); await sleep(150);
  const m1 = await page.evaluate(() => ({ nav: getComputedStyle(document.getElementById('navigation')).display, exp: document.getElementById('menu-toggle').getAttribute('aria-expanded'), label: document.getElementById('menu-toggle').getAttribute('aria-label') }));
  check('mobile menu opens with aria-expanded=true and label change', m0.nav === 'none' && m1.nav !== 'none' && m1.exp === 'true' && /close/i.test(m1.label), JSON.stringify({ m0, m1 }));
  await page.keyboard.press('Escape'); await sleep(150);
  const m2 = await page.evaluate(() => ({ nav: getComputedStyle(document.getElementById('navigation')).display, exp: document.getElementById('menu-toggle').getAttribute('aria-expanded'), focus: document.activeElement.id }));
  check('Escape closes mobile menu and returns focus to toggle', m2.nav === 'none' && m2.exp === 'false' && m2.focus === 'menu-toggle', JSON.stringify(m2));
  await page.locator('#menu-toggle').click(); await sleep(100);
  await page.locator('nav a[href="#demo"]').click(); await sleep(300);
  const m3 = await page.evaluate(() => ({ nav: getComputedStyle(document.getElementById('navigation')).display, hash: location.hash }));
  check('mobile nav link closes menu and navigates', m3.nav === 'none' && m3.hash === '#demo', JSON.stringify(m3));

  await browser.close();

  // ---------------------------------------------------------------
  // Summary
  // ---------------------------------------------------------------
  const fails = results.filter(r => !r.ok);
  console.log('\n========================================');
  console.log(`TOTAL ${results.length}   PASS ${results.length - fails.length}   FAIL ${fails.length}`);
  if (fails.length) { console.log('FAILURES:'); for (const f of fails) console.log('  - ' + f.name + (f.detail ? ' — ' + f.detail : '')); }
  fs.writeFileSync(path.join(__dirname, 'results.json'), JSON.stringify({ when: new Date().toISOString(), results }, null, 2));
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('HARNESS CRASH', e); process.exit(2); });
