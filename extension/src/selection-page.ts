// The one function injected when the person presses the "open Morph on the selection" shortcut. It runs in the page's
// isolated world, registers no event listener, writes nothing to the page and returns only what is selected right now
// (text, or the address of a selected image). Nothing else on the page is read. It must stay self-contained: it is
// serialised by chrome.scripting.executeScript.
export interface SelectionSnapshot {
  /** The selected text, cut at `maxChars` + 1 (so a too-large selection is still recognised). Empty when only an image. */
  text: string;
  /** The address of the first image inside the selection, when there is no selected text. */
  imageSrc?: string;
  /** Whether this frame has focus (the frame the person was using wins when several frames have a selection). */
  focused: boolean;
}

export function readSelection(maxChars: number): SelectionSnapshot | null {
  const active = document.activeElement;
  // Passwords are never read: a selection inside one is ignored altogether.
  if (active instanceof HTMLInputElement && active.type === "password") return null;
  const focused = document.hasFocus();
  let text = "";
  if (
    active instanceof HTMLTextAreaElement ||
    (active instanceof HTMLInputElement && ["text", "search", "url", "tel"].includes(active.type))
  ) {
    const from = active.selectionStart;
    const to = active.selectionEnd;
    if (from !== null && to !== null && to > from) text = active.value.slice(from, Math.min(to, from + maxChars + 1));
  } else {
    text = (getSelection()?.toString() ?? "").slice(0, maxChars + 1);
  }
  // Whitespace alone is no text: a range with an image in it should open the image.
  if (text.trim() !== "") return { text, focused };
  const selection = getSelection();
  if (selection === null || selection.rangeCount === 0 || selection.isCollapsed) return null;
  for (const image of Array.from(document.images)) {
    if (selection.containsNode(image, true)) {
      const src = image.currentSrc || image.src;
      return src === "" ? null : { text: "", imageSrc: src, focused };
    }
  }
  return null;
}
