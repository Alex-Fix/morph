// The two functions injected into a tab with chrome.scripting.executeScript for "Put result back". Each must stay
// self-contained: it is serialised, so it cannot use anything from this module or the bundle.
//
// `markTarget` runs inside the click on a Morph menu entry (activeTab was just granted). It looks only at the element
// that has focus, and only when that is an editable field with a selection. It keeps a reference to that field, the
// selected range and the selected text in the extension's own (isolated) JavaScript world in that page, under a
// random one-time id; the page's own scripts cannot see it. It returns true or false: no text leaves the page.
//
// `applyPutback` runs when the person clicks "Put result back" in Morph (and the worker has checked the id, the
// sender and the tab). It finds that one field again, checks that the selection is still the same text, and replaces
// it. It reads no other field and returns only a word. There are no event listeners here, so there is nothing for a
// synthetic page event to trigger.

export type ApplyOutcome = "ok" | "gone" | "changed";

// Types only (erased when serialised).
type Mark =
  | { until: number; kind: "field"; ref: WeakRef<HTMLElement>; start: number; end: number; text: string }
  | { until: number; kind: "editable"; ref: WeakRef<HTMLElement>; range: Range; text: string };

export function markTarget(id: string, ttlMs: number, maxEntries: number, selectionText: string): boolean {
  const slot = "__morphPutback";
  const root = globalThis as unknown as Record<string, unknown>;
  const entries = (root[slot] ??= new Map<string, Mark>()) as Map<string, Mark>;
  const now = Date.now();
  // The browser's selection text and the field's text may differ only in line ends and no-break spaces.
  const same = (a: string, b: string): boolean => {
    const clean = (text: string): string => text.replaceAll("\r\n", "\n").replaceAll("\u00a0", " ");
    return clean(a) === clean(b);
  };
  // Only now (a mark that is refused evicts nothing): drop expired marks, then the oldest past the cap.
  const keep = (id2: string, mark: Mark): true => {
    for (const [key, entry] of entries) if (entry.until <= now) entries.delete(key);
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next();
      if (oldest.done === true) break;
      entries.delete(oldest.value);
    }
    entries.set(id2, mark);
    return true;
  };

  // The focused element, through open shadow roots. A right-click keeps focus where it was.
  let element: Element | null = document.activeElement;
  while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
  if (element === null) return false;

  if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
    if (element.disabled || element.readOnly) return false;
    // Not password fields; email and number fields have no selection API.
    if (element instanceof HTMLInputElement && !["text", "search", "url", "tel"].includes(element.type)) return false;
    const start = element.selectionStart;
    const end = element.selectionEnd;
    if (start === null || end === null || start === end) return false;
    const text = element.value.slice(start, end);
    // The field must still hold the very selection the person right-clicked.
    if (!same(text, selectionText)) return false;
    return keep(id, { until: now + ttlMs, kind: "field", ref: new WeakRef(element), start, end, text });
  }
  if (element instanceof HTMLElement && element.isContentEditable) {
    const selection = element.ownerDocument.getSelection();
    if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return false;
    const range = selection.getRangeAt(0);
    if (!element.contains(range.commonAncestorContainer)) return false;
    const text = range.toString();
    if (!same(text, selectionText)) return false;
    return keep(id, {
      until: now + ttlMs,
      kind: "editable",
      ref: new WeakRef(element),
      range: range.cloneRange(),
      text,
    });
  }
  return false;
}

export function applyPutback(id: string, text: string): ApplyOutcome {
  const slot = "__morphPutback";
  const root = globalThis as unknown as Record<string, unknown>;
  const entries = root[slot] as Map<string, Mark> | undefined;
  const mark = entries?.get(id);
  // One use: whatever happens next, this id is finished. Expired marks go too.
  entries?.delete(id);
  if (entries !== undefined) for (const [key, entry] of entries) if (entry.until <= Date.now()) entries.delete(key);
  if (mark === undefined || mark.until <= Date.now()) return "gone";
  const element = mark.ref.deref();
  if (!element?.isConnected) return "gone";

  const inserted = (): boolean => {
    try {
      // Deprecated, but the only call that keeps the page's undo history and makes editors see a real edit.
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      return document.execCommand("insertText", false, text);
    } catch {
      return false;
    }
  };

  if (mark.kind === "field") {
    const field = element as HTMLInputElement | HTMLTextAreaElement;
    if (field.disabled || field.readOnly) return "gone";
    if (field.value.slice(mark.start, mark.end) !== mark.text) return "changed";
    field.focus({ preventScroll: true });
    field.setSelectionRange(mark.start, mark.end);
    // The browser's own edit keeps undo working and tells frameworks; setRangeText is the fallback.
    if (!inserted()) {
      field.setRangeText(text, mark.start, mark.end, "end");
      field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    return "ok";
  }

  if (!element.isContentEditable || !element.contains(mark.range.commonAncestorContainer)) return "gone";
  if (mark.range.toString() !== mark.text) return "changed";
  element.focus({ preventScroll: true });
  const selection = element.ownerDocument.getSelection();
  if (selection === null) return "gone";
  selection.removeAllRanges();
  selection.addRange(mark.range);
  if (!inserted()) {
    mark.range.deleteContents();
    mark.range.insertNode(document.createTextNode(text));
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
  }
  return "ok";
}
