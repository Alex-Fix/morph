# Morph: ready-to-use posts

Tone: bold and direct, but safe to post under a company name (no attacks on other products, no claims we cannot back up).
Facts used (all true today): free, no sign-up, files are processed on the device and never uploaded, works offline and installs as an app, 30+ tools, 9 languages, only anonymous usage counts that can be switched off, source on GitHub.

Links to put in every post:

- Site: https://morph.alexfix.dev
- Source: https://github.com/Alex-Fix/morph
- Privacy policy: https://morph.alexfix.dev/privacy
- Feedback: https://morph.alexfix.dev/feedback

Images (1080 px wide; source `card.html`, re-render with the commands at the end):

- `morph-feed.png` (1080 x 1350): LinkedIn, Instagram feed, Teams
- `morph-story.png` (1080 x 1920): Instagram story

---

## 1. Company post (Teams / internal chat)

**Stop uploading our files to random converter sites.**

Every "free PDF merger" or "online JSON formatter" you google is a server that sees your document. Contracts, customer data, tokens, screenshots: gone the second you press Upload.

Morph does the same jobs **inside your browser tab**. Nothing is uploaded, because there is no upload. Open it, drop a file, done. It even works offline.

What you get, free and without an account:
- PDF: merge, split, reorder, compress, sign, redact, read scanned pages (OCR)
- Images, video and audio: convert, resize, strip location data
- JSON, YAML, CSV, XML, JWT, hashes, regex, cron, QR codes and 20+ more developer tools
- 9 languages, installable as an app

Try it right now with a file you would normally hesitate to upload: https://morph.alexfix.dev
Found a bug or want a tool added? https://morph.alexfix.dev/feedback
How we handle data (short version: we do not get your files): https://morph.alexfix.dev/privacy
Source code: https://github.com/Alex-Fix/morph

Image: `morph-feed.png`

---

## 2. LinkedIn post

**Your files should never leave your laptop just to change their format.**

I built Morph because I was tired of the trade every online converter asks for: your document, in exchange for a result.

Morph is a toolbox that runs entirely in your browser:
→ 30+ tools: PDF (merge, split, sign, redact, OCR), image/video/audio converters, JSON/YAML/CSV, JWT, hashes, regex, cron and more
→ Zero uploads. Files are processed on your device, so there is nothing to leak
→ Works offline, installs like an app
→ Free, no sign-up, 9 languages
→ Open source, so you do not have to take my word for it

The only thing we measure is anonymous usage counts (which tool, how big, did it work), never file names or content, and you can switch even that off.

If your team handles anything sensitive, ask yourself where your last "quick online conversion" actually went.

Try it: https://morph.alexfix.dev
Code: https://github.com/Alex-Fix/morph
Privacy policy: https://morph.alexfix.dev/privacy
Tell me what to build next: https://morph.alexfix.dev/feedback

#privacy #webdev #opensource #productivity #pdf #developertools

Image: `morph-feed.png`

---

## 3. Instagram

### Story (3 frames, image `morph-story.png` as frame 1)

Frame 1 (the image): **Your files. Your device. Zero uploads.**
Frame 2 (text on the brand colour): **Merge a PDF. Shrink a photo. Format JSON. Cut audio. All in your browser. Nothing leaves your device.**
Frame 3: **Free. No sign-up. Works offline.** + link sticker to https://morph.alexfix.dev (feedback: /feedback, privacy: /privacy, code: github.com/Alex-Fix/morph) + poll sticker "Which tool do you use most?" PDF / Images / Dev tools

### Feed caption (image `morph-feed.png`)

Stop feeding random sites your documents. 🛑

Morph does it in your browser instead: PDF, images, video, audio, JSON and 30+ more tools. No uploads. No sign-up. Works offline. Free.

Link in bio → morph.alexfix.dev
Code: github.com/Alex-Fix/morph
Privacy: morph.alexfix.dev/privacy
Ideas or bugs: morph.alexfix.dev/feedback

#privacy #productivity #pdf #webdev #opensource #developertools #nocode #freetools

---

## Alternative headlines

- Company: "Where did your last 'quick online conversion' go?" / "Upload nothing. Convert everything."
- LinkedIn: "The best upload is the one that never happens." / "I deleted the Upload button."
- Instagram: "Your PDF has seen enough servers." / "No upload. No signup. No problem."

## Before posting

- The repo has no LICENSE file yet. "Open source" on LinkedIn assumes the repository stays public; add a license if you want that claim to hold up legally.
- Translations are machine-assisted; the posts are English only.
- Instagram links are not clickable in captions: use "link in bio" or the story link sticker.

## Re-render the images

```
node card-shot.mjs   # any Playwright script: open card.html at 1080x1350 and 1080x1920, screenshot to morph-feed.png / morph-story.png
```

(`card.html` takes its size from the browser window, so set the viewport to 1080 x 1350 for the feed image and 1080 x 1920 for the story.)
