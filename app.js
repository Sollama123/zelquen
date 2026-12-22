(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const demo = document.querySelector(".demo");
  const key = $("key");
  const doc = $("doc");
  const status = $("status");

  // Stand-ins for speech: the demo never listens.
  const samples = [
    "Running ten minutes late, start without me.",
    "Note to self: send the draft before Friday.",
    "Thanks, this looks good. Ship it."
  ];
  let next = 0;
  let owner = null; // pointer id, key name or "click" while recording
  let pending = 0;

  function setState(state, message) {
    demo.dataset.state = state;
    key.setAttribute("aria-pressed", String(state === "recording"));
    status.textContent = message;
  }

  function start(source) {
    if (demo.dataset.state === "recording" || demo.dataset.state === "transcribing") return;
    owner = source;
    setState("recording", "Listening… pretend you’re saying: “" + samples[next] + "”");
  }

  function stop(source) {
    if (owner === null || source !== owner) return;
    owner = null;
    setState("transcribing", "Transcribing…");
    pending = setTimeout(() => {
      // Three sentences fill the sheet; then start a fresh one.
      doc.textContent = (next && doc.textContent ? doc.textContent + " " : "") + samples[next];
      next = (next + 1) % samples.length;
      setState("done", "Pasted. Hold again for the next sentence.");
    }, 600);
  }

  function cancel() {
    const state = demo.dataset.state;
    if (state !== "recording" && state !== "transcribing") return;
    clearTimeout(pending);
    owner = null;
    setState("idle", "Cancelled. Nothing was typed.");
  }

  key.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    key.focus({ preventScroll: true });
    start(event.pointerId);
    try { key.setPointerCapture(event.pointerId); } catch { /* window pointerup still releases */ }
  });
  addEventListener("pointerup", event => stop(event.pointerId));
  addEventListener("pointercancel", event => { if (event.pointerId === owner) cancel(); });
  key.addEventListener("contextmenu", event => event.preventDefault()); // long press on touch

  key.addEventListener("keydown", event => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) start(event.key);
  });
  addEventListener("keyup", event => {
    if (event.key === owner) {
      event.preventDefault();
      stop(owner);
    }
  });
  // Screen readers and switch control send a click with no press: first starts, second stops.
  key.addEventListener("click", event => {
    if (event.detail !== 0) return;
    if (owner === "click") stop("click");
    else start("click");
  });

  addEventListener("keydown", event => { if (event.key === "Escape") cancel(); });
  addEventListener("blur", cancel);
  key.addEventListener("blur", () => { if (demo.dataset.state === "recording") cancel(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); });

  // The suspension notice sits over the page; this lets a visitor look at the site anyway.
  const closure = $("closure");
  const closureHide = $("closure-hide");
  if (closure && closureHide) {
    closureHide.addEventListener("click", () => {
      closure.hidden = true;
      $("main").focus({ preventScroll: true });
    });
  }

  const copy = $("copy");
  const feedback = $("copy-status");
  copy.hidden = false;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("commands").textContent);
      feedback.textContent = "Commands copied.";
    } catch {
      getSelection().selectAllChildren($("commands"));
      feedback.textContent = "Commands selected. Press ⌘C to copy.";
    }
  });
})();
