(() => {
  "use strict";

  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const stage = $("stage");
  const demo = $("demo");
  const key = $("keycap");
  const editor = $("editor");
  const voice = $("voice");
  const hud = $("hud-text");
  const timer = $("timer");
  const icon = $("state-icon").querySelector("use");
  const copyOnly = $("copy-only");
  const chip = $("clipboard-chip");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  const states = {
    idle: ["", "mic"],
    recording: ["Listening…", "mark"],
    transcribing: ["Transcribing…", "hourglass"],
    inserting: ["Pasted", "hourglass"],
    cancelled: ["Cancelled", "mic"],
    failed: ["No speech detected.", "mic"]
  };

  let state = "idle";
  let generation = 0;
  let interval;
  let pending;
  let owner = null;
  let savedRange = null;
  let captured = "";

  /* Scroll reveal: elements stay visible unless JS flags the document. */
  root.classList.add("js");
  const revealables = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reduced.matches) {
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("in");
        observer.unobserve(entry.target);
      }
    }, { rootMargin: "0px 0px -6% 0px" });
    revealables.forEach(el => observer.observe(el));
  } else {
    revealables.forEach(el => el.classList.add("in"));
  }

  /* Scroll progress hairline + header material. */
  const bar = $("scroll-progress");
  const header = document.querySelector(".site-header");
  let ticking = false;
  let scrolled = null;

  function progress() {
    ticking = false;
    const max = root.scrollHeight - innerHeight;
    const p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    bar.style.transform = "scaleX(" + p.toFixed(4) + ")";
    const now = scrollY > 6;
    if (now !== scrolled) {
      scrolled = now;
      header.classList.toggle("is-scrolled", now);
    }
  }

  function queueProgress() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(progress);
  }

  addEventListener("scroll", queueProgress, { passive: true });
  addEventListener("resize", queueProgress);
  progress();

  /* Hero waveform: bars near the cursor get full amplitude, distant ones calm down. */
  const visual = document.querySelector(".hero-visual");
  const heroBars = visual ? [...visual.querySelectorAll(".hv-bars i")] : [];
  const finePointer = matchMedia("(hover: hover) and (pointer: fine)");
  let barFrame = 0;

  function focusBars(clientX) {
    barFrame = 0;
    const reach = visual.getBoundingClientRect().width * 0.22;
    const centers = heroBars.map(bar => {
      const r = bar.getBoundingClientRect();
      return r.left + r.width / 2;
    });
    heroBars.forEach((bar, i) => {
      const k = 1 - 0.42 * Math.min(1, Math.abs(clientX - centers[i]) / reach);
      bar.style.setProperty("--k", k.toFixed(3));
    });
  }

  if (visual && heroBars.length && finePointer.matches && !reduced.matches) {
    visual.addEventListener("pointermove", event => {
      if (event.pointerType !== "mouse" || reduced.matches) return;
      const x = event.clientX;
      if (!barFrame) barFrame = requestAnimationFrame(() => focusBars(x));
    });

    visual.addEventListener("pointerleave", () => {
      cancelAnimationFrame(barFrame);
      barFrame = 0;
      heroBars.forEach(bar => bar.style.removeProperty("--k"));
    });
  }

  function setState(next, message = states[next][0]) {
    state = next;
    stage.dataset.state = next;
    hud.textContent = message;
    icon.setAttribute("href", "#" + states[next][1]);
    key.setAttribute("aria-pressed", String(next === "recording"));
    if (next !== "recording") timer.textContent = "";
  }

  function later(ms, callback) {
    const token = generation;
    pending = setTimeout(() => {
      if (token === generation) callback();
    }, ms);
  }

  function clearWork() {
    generation++;
    clearInterval(interval);
    clearTimeout(pending);
    owner = null;
  }

  function reset() {
    clearWork();
    editor.textContent = "";
    editor.contentEditable = "plaintext-only";
    editor.removeAttribute("aria-readonly");
    savedRange = null;
    captured = "";
    voice.readOnly = false;
    chip.hidden = true;
    $("clipboard-text").textContent = "";
    copyOnly.checked = false;
    setState("idle");
  }

  function rememberSelection() {
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      savedRange = range.cloneRange();
    }
  }

  document.addEventListener("selectionchange", rememberSelection);

  editor.addEventListener("input", () => {
    if (!editor.textContent.trim() && editor.innerText.trim() === "") {
      if (editor.textContent === "") editor.textContent = "";
    }
    rememberSelection();
  });

  function start(source) {
    if (state !== "idle") return false;
    rememberSelection();
    clearWork();
    owner = source;
    chip.hidden = true;
    voice.readOnly = true;
    const started = performance.now();
    setState("recording");

    function tick() {
      const seconds = Math.floor((performance.now() - started) / 1000);
      timer.textContent =
        Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    }

    tick();
    interval = setInterval(tick, 1000);
    return true;
  }

  function stop(source) {
    if (state !== "recording" || source !== owner) return;
    clearInterval(interval);
    owner = null;
    captured = voice.value.trim();
    setState("transcribing");
    later(900, land);
  }

  function cancel() {
    if (state !== "recording" && state !== "transcribing") return;
    clearWork();
    voice.readOnly = false;
    setState("cancelled");
    later(1200, () => setState("idle"));
  }

  function land() {
    if (state !== "transcribing") return;
    voice.readOnly = false;

    if (!captured) {
      setState("failed");
      later(1600, () => {
        if (state === "failed") setState("idle");
      });
      return;
    }

    if (copyOnly.checked) {
      setState("inserting", "Copied — press ⌘V");
      $("clipboard-text").textContent = captured;
      chip.hidden = false;
      later(2400, () => setState("idle"));
      return;
    }

    const range = savedRange &&
      editor.contains(savedRange.commonAncestorContainer)
      ? savedRange.cloneRange()
      : document.createRange();

    if (!editor.contains(range.commonAncestorContainer)) {
      range.selectNodeContents(editor);
      range.collapse(false);
    }

    const preceding = document.createRange();
    preceding.selectNodeContents(editor);
    preceding.setEnd(range.startContainer, range.startOffset);
    const prefix = /\S$/.test(preceding.toString()) ? " " : "";
    const text = prefix + captured;
    const node = document.createTextNode("");

    range.deleteContents();
    range.insertNode(node);
    editor.contentEditable = "false";
    editor.setAttribute("aria-readonly", "true");

    let position = 0;

    function type() {
      position = reduced.matches ? text.length : position + 1;
      node.textContent = text.slice(0, position);

      if (state !== "inserting") setState("inserting");

      if (position < text.length) {
        later(34, type);
        return;
      }

      savedRange = document.createRange();
      savedRange.setStartAfter(node);
      savedRange.collapse(true);
      editor.contentEditable = "plaintext-only";
      editor.removeAttribute("aria-readonly");
      later(1200, () => setState("idle"));
    }

    type();
  }

  key.addEventListener("pointerdown", event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    if (!start(event.pointerId)) return;
    key.focus({preventScroll: true});
    try {
      key.setPointerCapture(event.pointerId);
    } catch {
      // Window listeners still handle release.
    }
  });

  const releasePointer = event => stop(event.pointerId);
  key.addEventListener("pointerup", releasePointer);
  key.addEventListener("pointercancel", releasePointer);
  key.addEventListener("pointerleave", releasePointer);
  key.addEventListener("lostpointercapture", releasePointer);
  window.addEventListener("pointerup", releasePointer);

  key.addEventListener("pointermove", event => {
    if (owner !== event.pointerId || state !== "recording") return;
    const r = key.getBoundingClientRect();
    const x = event.clientX;
    const y = event.clientY;
    if (x <= 0 || y <= 0 || x >= innerWidth || y >= innerHeight) {
      cancel();
    } else if (x < r.left || x > r.right || y < r.top || y > r.bottom) {
      stop(event.pointerId);
    }
  });

  key.addEventListener("keydown", event => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) start(event.key);
  });

  window.addEventListener("keyup", event => {
    if (event.key === owner && state === "recording") {
      event.preventDefault();
      stop(event.key);
    }
  });

  key.addEventListener("click", event => {
    if (event.detail === 0 && state === "idle") {
      start("assistive");
      later(900, () => stop("assistive"));
    }
  });

  key.addEventListener("blur", () => {
    if (typeof owner === "string") cancel();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "recording") cancel();
  });

  window.addEventListener("blur", () => {
    if (state === "recording") cancel();
  });

  document.documentElement.addEventListener("pointerleave", () => {
    if (state === "recording") cancel();
  });

  $("reset").addEventListener("click", reset);

  const toggle = $("menu-toggle");
  const nav = $("navigation");

  function menu(open) {
    nav.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  }

  toggle.addEventListener("click", () => {
    menu(!nav.classList.contains("open"));
  });

  document.addEventListener("click", event => {
    if (!toggle.contains(event.target)) menu(false);
  });

  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (nav.classList.contains("open")) {
      menu(false);
      toggle.focus();
      return;
    }

    const r = demo.getBoundingClientRect();
    const visible = r.bottom > 38 && r.top < innerHeight;
    const focused = key === document.activeElement || editor === document.activeElement;
    if ((visible || focused) && ["recording", "transcribing"].includes(state)) {
      event.preventDefault();
      cancel();
    }
  });

  $("copy-commands").addEventListener("click", async () => {
    const commands = $("commands");
    const feedback = $("copy-feedback");
    const button = $("copy-commands");
    const copyIcon = button.querySelector("use");
    try {
      await navigator.clipboard.writeText(commands.textContent);
      feedback.textContent = "Build commands copied.";
      copyIcon.setAttribute("href", "#check");
      button.classList.add("is-done");
      setTimeout(() => {
        copyIcon.setAttribute("href", "#copy");
        button.classList.remove("is-done");
      }, 1600);
    } catch {
      const range = document.createRange();
      range.selectNodeContents(commands);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      feedback.textContent = "Commands selected. Press ⌘C or Ctrl+C to copy.";
    }
  });
})();
