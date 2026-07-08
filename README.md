# Discipline

A tiny browser extension that blocks YouTube Shorts. The moment you land on
`https://www.youtube.com/shorts/...`, it pauses the video and covers
the page with a pair of judgmental mouse-tracking eyes and a rotating message
about how you could be doing something better.

No accounts, no tracking, no permissions beyond running on `youtube.com`.

[(𓁹 𓁹)](https://github.com/user-attachments/assets/a6229d50-55d5-480a-9199-420df1a27056)

## What it does

- Detects any `/shorts/` URL, including YouTube's in-app (single-page)
  navigation, so it catches you whether you type the URL, click a Short, or
  swipe into the Shorts feed.
- Pauses the video and instantly re-pauses any autoplay attempt while the
  overlay is up (event-driven, no polling).
- Shows animated eyes that follow your cursor and blink, plus a random
  judgmental message that rotates every few seconds.
- A single "Get me out of here" button sends you back to your Subscriptions
  feed.

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | Extension manifest (Manifest V3) |
| `content.js` | Detection + overlay logic |
| `overlay.css` | Overlay styles (scoped under `#ytsb-overlay`) |
| `icons/` | Toolbar/extension icons |

## Install (Chrome / Brave / Chromium / Edge)

1. Open the extensions page:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
2. Turn on **Developer mode** (toggle, top-right).
3. Click **Load unpacked**.
4. Select this folder (the one containing `manifest.json`):
   `/home/pixel/MyProjects/Discipline`
5. Open `https://www.youtube.com/shorts/` in a tab. You should get judged.

The extension stays installed across restarts. If you edit the code, click the
**reload** icon on the extension card, then refresh the YouTube tab.

## Install (Firefox)

1. Go to `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select the `manifest.json` file in this folder.

Note: Firefox unloads temporary add-ons when it restarts, so you would reload it
each session. For a permanent Firefox install the extension needs to be signed
by Mozilla.

## Tuning it

- **Messages:** edit the `MESSAGES` array near the top of `content.js`.
- **Where the exit button sends you:** change `HOME` in `content.js`.
- **Eye colour / size / animation:** edit `overlay.css`.
