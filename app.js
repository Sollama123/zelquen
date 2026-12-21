(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const key = $("key"), say = $("say"), doc = $("doc"), hud = $("hud"), hudText = $("hud-text"), timer = $("timer");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LABEL = { idle: "Ready", recording: "Listening…", transcribing: "Transcribing…", pasting: "Pasting…", pasted: "Pasted", cancelled: "Cancelled", empty: "No speech detected." };
  let state = "idle", gen = 0, started = 0, tick, held = false;
  let text = "";

  function set(s) {
    state = s;
    hud.dataset.state = s;
    hudText.textContent = LABEL[s];
    if (s !== "recording") timer.textContent = "";
  }
  function render(typing) {
    doc.classList.toggle("typing", !!typing);
    doc.textContent = text;
    if (!text) { const ph = document.createElement("span"); ph.className = "ph"; ph.textContent = "Your words will land here."; doc.append(ph); }
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));

  function start() {
    if (state === "recording" || state === "transcribing") return;
    gen++; held = true; started = Date.now();
    key.setAttribute("aria-pressed", "true");
    set("recording");
    timer.textContent = "0:00";
    clearInterval(tick);
    tick = setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); timer.textContent = "0:0" + Math.min(s, 9); }, 250);
  }

  async function stop() {
    if (!held) return;
    held = false;
    key.setAttribute("aria-pressed", "false");
    clearInterval(tick);
    const g = gen, words = say.value.trim();
    set("transcribing");
    await wait(reduced ? 150 : 700);
    if (g !== gen) return;
    if (!words) { set("empty"); return; }
    const add = (text && !/\s$/.test(text) ? " " : "") + words;
    set("pasting");
    if (reduced) text += add;
    else for (const ch of add) { text += ch; render(true); await wait(18); if (g !== gen) return; }
    render(false);
    set("pasted");
  }

  function cancel() {
    if (state !== "recording" && state !== "transcribing") return;
    gen++; held = false; clearInterval(tick);
    key.setAttribute("aria-pressed", "false");
    render(false);
    set("cancelled");
  }

  key.addEventListener("pointerdown", e => { if (e.button) return; key.setPointerCapture(e.pointerId); start(); });
  key.addEventListener("pointerup", stop);
  key.addEventListener("pointercancel", cancel);
  key.addEventListener("contextmenu", e => e.preventDefault());
  key.addEventListener("keydown", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!e.repeat) start(); } });
  key.addEventListener("keyup", e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); stop(); } });
  key.addEventListener("blur", cancel);
  addEventListener("keydown", e => { if (e.key === "Escape") cancel(); });
  $("clear").addEventListener("click", () => { gen++; held = false; clearInterval(tick); key.setAttribute("aria-pressed", "false"); text = ""; render(false); set("idle"); });

  const copy = $("copy"), msg = $("copy-msg"), cmds = $("cmds");
  copy.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(cmds.textContent); msg.textContent = "Build commands copied."; }
    catch {
      const r = document.createRange(); r.selectNodeContents(cmds);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      msg.textContent = "Commands selected. Press ⌘C or Ctrl+C to copy.";
    }
  });
})();
