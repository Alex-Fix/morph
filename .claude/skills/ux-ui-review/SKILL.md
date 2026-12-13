---
name: ux-ui-review
description: UX and UI checklist for Morph tool pages. Use when adding or changing any page, component or shared style, and before opening a PR that changes what users see. Covers layout, states, touch targets, contrast, themes, motion and copy.
---

# UX and UI review

Morph's feel: quiet, fast, Apple-HIG-like, private. A person arrives with a file or some text, wants one result, and leaves. Judge every change by how quickly they get there.

## How to review

1. Open the page at 1280x800, 390x844 (touch) and 320 wide. Use all five themes (light, dark, midnight, paper, forest) from the theme switch.
2. Walk the whole task with the keyboard only, then with touch emulation.
3. Look at the screenshots, not only the DOM. Measure with a script when a number matters (contrast, target size, overflow).
4. Report findings by severity with the page, the state and the fix. Say what you did not check.

## Checklist

**Task flow**
- One obvious primary action per page, labelled with a verb ("Make PDF", "Convert 3 images"). Secondary actions look secondary.
- The first screen works without reading: a sample value, a drop zone with one sentence, or an empty state that says what to do.
- Results appear where the eye already is. Copy/Download sits next to the result, not far away.
- Long work shows progress and has Cancel that really recovers. Nothing stays disabled after an error or a cancel.
- Changing an input or option invalidates old results (no stale download links).
- Defaults are the common case. Options stay hidden or quiet until needed.

**States** (design all of them): empty, typing/working, success, partial success, error, too large, unsupported, offline. Errors say what happened and what to do next, in plain words, without codes or stack traces. Errors use `role="alert"`; progress and results use `role="status"` or a persistent live region.

**Layout**
- No horizontal scroll at 320 px. Long unbroken text (paths, hashes, URLs) wraps with `overflow-wrap: anywhere`; wide output scrolls inside its own box.
- Two-pane layouts collapse to one column at 720 px. Grid children get `min-width: 0`.
- Consistent spacing: reuse `shared/tool-page.scss`. Do not invent a second button, input or segmented-control style.
- Page title (h1) matches the registry name. Hints are short, muted and under the control they explain.

**Touch and keyboard**
- Touch targets at least 44x44 px (coarse pointer). Inputs at least 16 px font on phones so iOS does not zoom.
- Every control reachable by Tab in a sensible order, visible 3 px focus ring, Enter/Space work. File pickers are real focusable inputs inside a label, never `display: none`.
- No hover-only features. Drag and drop always has a button alternative.
- Do not trap focus; when an element disappears (unstar, remove row) move focus somewhere sensible.

**Colour and themes**
- Text contrast at least 4.5:1, icons and control borders at least 3:1, in all five themes. Use theme variables (`--text`, `--text-2`, `--muted`, `--surface`, `--border`, `--link`, `--focus`, `--ok-*`, `--bad`, `--star`), never raw hex for UI chrome.
- State is never colour alone: pair with text or an icon (✓, ✗, "Failed").
- Motion is optional polish: nothing may depend on it. If you add an animation or transition, wrap it in `@media (prefers-reduced-motion: no-preference)`.

**Content and copy**
- Plain, short, active voice. Sentence case. No jargon without a hint ("PBKDF2 rounds" gets one line of explanation).
- Say what stays private where it matters ("Made on this device").
- Numbers use the `num` class (tabular). Sizes use `formatBytes`.

**Performance feel**
- First paint is instant; heavy libraries load on first use and the UI says so ("loads the first time you use it").
- Typing never janks: debounce expensive work, cap output rendering (preview 60 lines, 600 diff rows), run heavy work in a worker.

## Output

A short list: Must fix / Should fix / Nice to have, each with page, theme/viewport, evidence and a suggested change. If everything passes, say so and list what was checked.
