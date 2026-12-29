// The region picker: one function that is injected into the clicked tab with chrome.scripting.executeScript, only after
// the person chose "Capture a region" (a menu entry, the popup or the shortcut). It must stay self-contained: it is
// serialised, so it cannot use anything from this module or the bundle.
//
// What it does: dims the page, lets the person drag a rectangle (Escape cancels), removes itself, then tells the worker
// the rectangle's numbers. It reads nothing from the page and sends no content: only six numbers.

export interface PickerLabels {
  /** The hint shown on the overlay and read out to assistive technology. */
  hint: string;
  /** The same while the keyboard is not on the page (after Enter in the address bar): Escape works after a click there. */
  hintNoFocus: string;
  /** The overlay's accessible name. */
  label: string;
}

export function pickRegion(labels: PickerLabels, minSize: number, timeoutMs: number, messageType: string): void {
  const slot = "__morphRegionPicker";
  const root = globalThis as unknown as Record<string, unknown>;
  // A second request while the overlay is up cancels it (the same shortcut again).
  const previous = root[slot];
  if (typeof previous === "function") {
    (previous as () => void)();
    return;
  }

  const host = document.createElement("div");
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", labels.label);
  host.tabIndex = -1;
  const hostStyle = host.style;
  hostStyle.position = "fixed";
  hostStyle.inset = "0";
  hostStyle.zIndex = "2147483647";
  hostStyle.cursor = "crosshair";
  hostStyle.background = "rgba(0, 0, 0, 0.35)";
  hostStyle.touchAction = "none";
  hostStyle.userSelect = "none";
  hostStyle.outline = "none";

  const box = document.createElement("div");
  box.style.position = "fixed";
  box.style.display = "none";
  box.style.boxSizing = "border-box";
  box.style.border = "2px solid #4da3ff";
  box.style.boxShadow = "0 0 0 100vmax rgba(0, 0, 0, 0.35)";
  box.style.background = "transparent";
  box.style.pointerEvents = "none";

  const hint = document.createElement("div");
  hint.setAttribute("role", "status");
  hint.textContent = document.hasFocus() ? labels.hint : labels.hintNoFocus;
  const hintStyle = hint.style;
  hintStyle.position = "fixed";
  hintStyle.top = "16px";
  hintStyle.left = "50%";
  hintStyle.transform = "translateX(-50%)";
  hintStyle.maxWidth = "calc(100vw - 32px)";
  hintStyle.padding = "10px 16px";
  hintStyle.borderRadius = "12px";
  hintStyle.background = "#1c1c1e";
  hintStyle.color = "#f5f5f7";
  hintStyle.font = "500 14px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif";
  hintStyle.border = "1px solid #3a3a3c";
  hintStyle.pointerEvents = "none";
  hintStyle.textAlign = "center";

  host.append(box, hint);

  let startX = 0;
  let startY = 0;
  let dragging = false;
  let finished = false;

  const rectOf = (x: number, y: number) => {
    const left = Math.max(0, Math.min(startX, x));
    const top = Math.max(0, Math.min(startY, y));
    const right = Math.min(window.innerWidth, Math.max(startX, x));
    const bottom = Math.min(window.innerHeight, Math.max(startY, y));
    return { x: left, y: top, w: right - left, h: bottom - top };
  };

  const cleanup = () => {
    finished = true;
    clearTimeout(timer);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("pagehide", cancel, true);
    window.removeEventListener("focus", onFocus);
    root[slot] = undefined;
    host.remove();
  };
  const cancel = () => {
    if (!finished) cleanup();
  };
  root[slot] = cancel;
  const timer = setTimeout(cancel, timeoutMs);

  function onKey(event: KeyboardEvent): void {
    // Only the person's own key presses: page script can fire synthetic events.
    if (!event.isTrusted) return;
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  }

  function onFocus(event: FocusEvent): void {
    if (event.isTrusted) hint.textContent = labels.hint;
  }

  host.addEventListener("pointerdown", (event) => {
    if (!event.isTrusted) return;
    if (event.button !== 0 || finished) return;
    event.preventDefault();
    dragging = true;
    startX = event.clientX;
    startY = event.clientY;
    host.setPointerCapture(event.pointerId);
    hintStyle.display = "none";
    hostStyle.background = "transparent";
    box.style.display = "block";
  });
  host.addEventListener("pointermove", (event) => {
    if (!event.isTrusted) return;
    if (!dragging) return;
    const r = rectOf(event.clientX, event.clientY);
    box.style.left = `${String(r.x)}px`;
    box.style.top = `${String(r.y)}px`;
    box.style.width = `${String(r.w)}px`;
    box.style.height = `${String(r.h)}px`;
  });
  host.addEventListener("pointercancel", () => {
    dragging = false;
    box.style.display = "none";
    hostStyle.background = "rgba(0, 0, 0, 0.35)";
    hintStyle.display = "block";
  });
  host.addEventListener("pointerup", (event) => {
    if (!event.isTrusted) return;
    if (!dragging || finished) return;
    dragging = false;
    const r = rectOf(event.clientX, event.clientY);
    if (r.w < minSize || r.h < minSize) {
      // A stray click: keep waiting.
      box.style.display = "none";
      hostStyle.background = "rgba(0, 0, 0, 0.35)";
      hintStyle.display = "block";
      return;
    }
    const message = {
      type: messageType,
      x: r.x,
      y: r.y,
      w: r.w,
      h: r.h,
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
    cleanup();
    // The overlay must be gone from the screen before the worker takes the picture: two frames.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTimeout(() => {
          void chrome.runtime.sendMessage(message).catch(() => undefined);
        }, 30);
      });
    });
  });
  host.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  window.addEventListener("keydown", onKey, true);
  window.addEventListener("pagehide", cancel, true);
  window.addEventListener("focus", onFocus);
  document.documentElement.append(host);
  host.focus({ preventScroll: true });
}
