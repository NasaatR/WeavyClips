# Weavy Clips 2.10.0

**Nasaat · Round 2 · 12 December 2026**

This release updates Weavy Clips 2.9.0. Chrome MV3, the Chrome 116 minimum, the complete permission list, the app.weavy.ai host scope and the extension entry points stay unchanged. There are zero runtime dependencies. The only direct development dependency remains linkedom 0.18.13.

## Update in place

1. Save a private **Settings → Backup → Export JSON** and keep the original 2.9.0 folder as a separate backup.
2. Merge **WeavyClips_astra_r2.zip** into the folder Chrome already loads. Replace matching files beside `manifest.json` and merge the `tests` directory. The patch has 26 modified files and two new files. It relies on unchanged 2.9.0 files.
3. Keep the extension installed. Select **Reload** in `chrome://extensions`, refresh open Weavy tabs and reopen Settings. Check for version 2.10.0.
4. To use History from the toolbar, turn on **Settings → Backup → Quick popup on toolbar click** if your current toolbar action opens Settings directly.

For a new profile, extract **WeavyClips-v2.10.0-full.zip** into a permanent folder and select that folder with **Developer mode → Load unpacked**. Chrome runs the source directly. No build step or npm installation is needed for use.

The source is `WeavyClips_r2_input.zip`, SHA-256 `7ad0aa056a3827a033437d7f12343416c21860f3f8102d6c34ff5343bb787b0f`. To roll back, export current work, restore the original 2.9.0 files at the same path and reload. Backup import adds missing IDs and preserves existing same-ID clips. Keep the pre-update export until you have checked the result.

## Download names

Open **Settings → Clipboard & Paste → Download filename**. Choose **Project + shot** for `{project}_{shot}_{date}_{n}`. With group Studio, clip Shot 04 and sequence 1 on 12 December 2026, a still becomes `Studio_Shot 04_2026-12-12_001.png`. Both live examples use sample metadata and leave the counter untouched.

| Variable | Value |
| --- | --- |
| `{name}`, `{shot}` | Clip name. The factory default is `{name}`. |
| `{project}`, `{group}` | User-assigned group. Empty groups become Weavy and Ungrouped respectively. No URL or project ID is needed. |
| `{date}`, `{time}` | Local download date and time in YYYY-MM-DD and HH-MM-SS format |
| `{type}` | text, json or image |
| `{n}` | Next profile-wide number, starting at 001 and expanding past 999 |

- The popup, lightbox, dock menu, command palette and inspector use one formatter. Downloads keep the source image bytes and colors, text and JSON whitespace. The suffix follows the payload format. Backup filenames keep their existing rules.
- Templates accept up to 120 characters. The field rejects unrecognized tokens, paths and unsupported characters. An invalid draft stays visible. Escape restores the last valid value. Reset follows local defaults.
- The formatter removes path separators, direction controls, redundant media suffixes and unsafe trailing characters, guards Windows device names and bounds long Unicode names. Numbered templates share space between long group and shot names.
- A numbered download reserves one value in local storage before handing the file to Chrome. Concurrent tabs share the counter. Canceling or blocking the download can leave a gap. Chrome controls destination and filename collisions.
- **Copy settings** and **Import settings…** carry the template and preview its changes. Appearance-only snapshots stay scoped. Late clipboard and file reads cannot replace newer edits. The counter and capture index remain local and are excluded from settings snapshots and backup exports.

## Popup History and lightbox

- **Alt+H** opens up to 40 recent captures. Existing profiles start from creation timestamps. New captures appear in clipboard order. **Recent** continues to track use. Clip versions remain available in Version history.
- Hover or focus to preview, click the title to copy, or open the magnifier with a click. **Alt+I** opens the selected clip. Left and right arrows cross pages, **Ctrl+Enter** downloads and **Escape** closes the lightbox.
- The trash icon forgets one capture. **Clear history** clears visible history when search is empty. Captures newer than the clearing window's revision survive. Clips, pins, locks, usage and versions remain intact. Clearing history does not erase the underlying content.
- The index holds IDs and revisions. It points to the current clip, so renames and edits appear immediately. Preview text is inert, with a 65,536-character lightbox limit. The preview draws a grayscale still from supported local raster data and releases its canvas and pending image work on replacement or close. Copy and download use the original payload.

## Canvas batch capture

1. Select nodes and press **Alt+B** or click the dock's two-sheet button. Capture follows the existing selection-copy policy. **Shift-click Batch** uses the clipboard as it stands.
2. Use checkboxes, **Select all**, **None** or Shift-click for a range. Set one group and optionally pin all results. Split clips start unpinned.
3. Press **Ctrl+Enter** to save selected nodes separately in one worker write. **Save all as one** preserves the entire original clipboard payload, including unchecked nodes and all connections. **Alt+S** still saves the original selection directly. Escape cancels the preview.

Splitting is available for flat JSON arrays or graphs with 2–100 unique node IDs, including recognized data, graph and clipboard wrappers. Each separate clip keeps its node and self-links. Links between different nodes are omitted. For connected work, save the whole graph. Recognized nested groups, ambiguous edge formats, unsafe large numbers, oversized payloads and unknown layouts offer intact capture. The splitter limits input to 4,194,304 UTF-16 code units and total expanded output to 8,388,608.

The worker serializes captures, duplicate checks, icon rotation, history updates and number reservations with existing storage mutations. A retry of the same batch reuses its IDs. Navigating away invalidates a pending preview even if the original route returns. The optional debugger paste path rechecks the route around asynchronous clipboard operations. Temporary clipboard restoration remains best effort.

## Verification

| Suite | 2.9.0 reproduced | 2.10.0 passed |
| --- | ---: | ---: |
| JavaScript regression | 65 | 65 |
| DOM integration | 119 | 144 |
| Node unit tests | 72 | 101 |
| Headless Chrome CDP | 44 | 62 |
| **Total** | **300** | **372** |

Node.js 24.24.0 and HeadlessChrome 151.0.7922.34 ran the checks. The browser run finished with zero console warnings, console errors and uncaught page errors. The 62 checks include one opt-in isolated Chromium clipboard round trip. The standard browser run has 61 checks. The baseline and release totals each include their CDP checks once.

- Browser checks use local pages, a fixture canvas, actual rendering, physical key events, a real hover event and filesystem comparisons of downloaded PNG, JSON and TXT bytes. A native web service worker imports the shipped background scripts with test doubles for Chrome extension APIs. DOM and Node suites use simulated extension transport and storage.
- Visual checks included 320 px layouts, a full 40-entry History, lightbox pagination, motion preferences and the batch dialog. The CSS checks enforce equal RGB channels and reject left-edge border rules.
- Full Chrome for Testing could not initialize its process-singleton socket in the build environment. Installation in desktop Chrome, live authenticated Weavy payloads, native side-panel behavior and actual debugger attachment remain unverified. For a live smoke test, reload in place, capture and re-paste a connected sample graph on a disposable canvas, compare whole and split results, and check the preferred toolbar and paste modes.

For development, use `npm ci --ignore-scripts`, `npm test` and `npm run test:browser`. Set `CHROME_PATH` when needed. Enable `WEAVY_ISOLATED_CLIPBOARD=1` only with a disposable private clipboard because the extra test replaces its contents.

## Patch inventory

| Area | Files |
| --- | --- |
| Metadata and defaults | `manifest.json`, `package.json`, `package-lock.json`, `default-backup.json`, `factory.js` |
| Worker, model and exports | `background.js`, `clips.js`, `transfer.js` |
| Dock and batch | `appearance.css`, `content.css`, `content.js` |
| Settings | `options.html`, `options.css`, `options.js` |
| Popup | `popup.html`, `popup.css`, `popup.js` |
| Guides | `help.html`, `help.js`, `README.md`, `README-RU.md`, `DESIGN.md`, `CHANGELOG.md` |
| Checks | `tests/browser-verify.cjs`, `tests/dom-integration.cjs`, `tests/upgrade.cjs` |
| New | `tests/round2.cjs`, `ASTRA_CHANGES_R2.md` |
