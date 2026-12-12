# Weavy Clips 2.9.0

**Nasaat · Round 1 · 12 December 2026**  
Source release 2.8.0 · Chrome Manifest V3 · Chrome 116+ · No new permissions or runtime dependencies

## Apply this patch

1. In the existing extension, choose **Settings → Backup → Export JSON** and keep the exported file private.
2. Extract **WeavyClips_astra_r1.zip** into the original 2.8.0 folder containing `manifest.json`. Merge directories and replace matching files. The archive contains only 28 changed files and six new files. Keep the original unchanged files, including the test fixtures.
3. In `chrome://extensions`, reload the extension in place. Refresh existing Weavy tabs and reopen Settings. Leave the extension installed to retain profile storage.
4. **Existing profiles keep their original toolbar action.** To open the quick popup from the toolbar, enable **Settings → Backup → Quick popup on toolbar click**. New installations start with the popup enabled. The Settings button still uses the selected tab or side panel.

The input archive was `WeavyClips.zip`, SHA-256 `415ab408ae45c2373a1cfc57b3bc257b42ffca86795ae954320f2d2b8b01dee2`. To roll back, first export any new work, restore the original 2.8.0 files to the same folder and reload. Keep a separate copy of the pre-upgrade backup. Import merges missing clip IDs and does not replace existing same-ID clips.

## Daily workflow

| Action | How to use it |
| --- | --- |
| Capture a selection | Select a node or group on Weavy. Press Alt+S or click the dock clipboard button. |
| Save an existing clipboard | Shift-click dock Save. The popup also has Save clipboard and Alt+S. |
| Reuse a clip | Click a pinned clip to paste, Shift-click to copy, or right-click for Download. Check the canvas before using Copy instead after an unconfirmed paste. |
| Search the full library | Alt+K opens search. Filter by type with Alt+1…5, cycle groups with Alt+G and sort recent items first with Alt+R. The palette pages every 60 results. |
| Use the popup | Search, switch All / Pinned / Recent, toggle a star with Alt+P, press Enter to copy or Ctrl+Enter to download. Popup pages contain 30 results. |
| Export one clip | Download text, JSON or the original image from the popup, canvas menu, search preview or inspector. Ctrl+Enter works in search. |
| Share preferences | Copy settings creates JSON without clip data or absolute screen coordinates. Import settings accepts manual paste, a clipboard read or a JSON file and previews the changes. Appearance imports restrict changes to appearance fields. |
| Restore a setting | Double-click a slider or use its reset control. Local defaults take precedence over factory values. Numeric fields extend the slider scale. Zero versions means unlimited history. |

## Changes and fixes

### Canvas, clipboard and files

- Focus the usable canvas pane or recent canvas target before falling back to the page. Ignore hidden, detached and extension-owned targets. Preserve focus during a keyboard operation. Re-evaluate positions after in-page navigation and reject stale asynchronous reads.
- Selection verification compares real clipboard contents without writing a temporary marker. A matching clipboard can mean an unchanged selection. Shift-click Save explicitly accepts the current contents. The synthetic and DOM capture methods remain available. Smart mode uses debugger fallback only when allowed.
- Send one cancelable, bubbling paste event. Supply both plain text and JSON for graph clips and a typed file for images. Cancellation is a signal that the handler received the event. It cannot prove the graph changed. An unconfirmed event offers a separate manual copy action.
- Serialize debugger shortcuts per tab. Recheck the active source URL before and after attaching. Reject subframes and ineligible tabs. Release the modifier on dispatch failure and detach after a successful attachment. Failed commands no longer leave the queue stuck.
- Read supported raster images, JSON and plain text with per-format fallback. Convert non-PNG clipboard writes to PNG. Reuse original bytes for downloads and canvas files. Sanitize reserved filenames, separators and direction controls while retaining Unicode.
- Optional debugger restoration preserves a single supported rich clipboard item. Check that the temporary payload is still present. Re-encoded PNGs get a decoded pixel comparison in strips followed by another clipboard read. Skip unsupported, changed or unreadable data. Clipboard reads and writes are separate operations, so restoration remains best effort.
- Release temporary image bitmaps, object URLs, download links and file inputs. Handle picker cancellation and UTF-8 BOMs. Backup exports wait for queued changes. Full backup imports retain the 64 MiB input limit.

### Reliability and performance

- Serialize project-position writes with settings and clip mutations. Derive the project from the message sender. Merge use counters in the worker and keep the latest usage time. Recent starts recording on the first successful copy or acknowledged paste in this version.
- Validate settings patches, allowed origins for debugger operations, clip fields and image payloads. A lock acquired in a second window blocks stale edits and deletion. Rebase other pending changes. **Clear unlocked clips** now leaves locked items untouched.
- Dispose virtual lists, scroll and focus listeners, image observers, timers and pending animation frames. A direct-child observer handles externally removed panels and a missing dock without observing the full canvas subtree. Page restoration re-reads current state.
- Keep visible dock elements intact on usage-only updates. Bound image preview work and palette DOM size. Paginated search exposes all matches. The index searches names, groups, types and the first 2,000 characters of text or JSON. It skips image bytes.

### Appearance and interaction

- Add System, Light, Dark and Custom to the popup and Settings. System follows changes live. Custom retains separate dock and settings tones. Legacy colors, HEX, RGB, HSL and sampled input resolve to grayscale. Extension-authored colors have equal RGB channels. Previews and emoji are desaturated. Downloaded images retain color.
- Use matching SVG actions, neutral focus rings, checked states, text feedback and short transitions. No left-edge accent strips. Honor reduced motion and system forced colors. Long names truncate while controls remain accessible in the popup and narrow search panel.
- Allow finite numeric entries beyond slider rails. Keep domain minima for valid dimensions and counts. Rendered alpha stops at 100% and dock buttons fit the viewport. Handle negative angles, signed offsets, keyboard resets and fast slider updates.
- Physical key codes support Russian and English layouts. Guard quick actions from AltGr, composition, repeat and competing modifiers. Update English and Russian offline help.

## Verification

| Suite | 2.8.0 baseline | 2.9.0 result |
| --- | ---: | ---: |
| JavaScript regression | 65 | 65 passed |
| DOM integration | 119 | 119 passed |
| Node unit tests | 40 | 72 passed |
| Chromium checks | 26 | 45 passed |
| **Total** | **250** | **301 passed** |

Node 24.24.0 and HeadlessChrome 141.0.7390.0 were used. Tests include 1,200-clip virtualization, 15 consecutive Library teardowns, 121 matching search results, project navigation, RU/EN physical keys, lock conflicts, settings import, theme changes and reduced motion. Chromium wrote and verified TXT, JSON and PNG downloads on disk. A separate opt-in check used Chromium's actual Async Clipboard API in a disposable environment. The browser run finished without console warnings, console errors or page exceptions.

To reproduce from the merged project, run the following at its root.

```sh
npm ci --ignore-scripts
npm test
npm run test:browser
```

Set `CHROME_PATH` to an available Chromium executable when necessary. The default browser run has 44 checks. **Only in an isolated disposable environment**, set `WEAVY_ISOLATED_CLIPBOARD=1` for check 45. It replaces clipboard contents.

### Remaining manual checks

Browser tests use local pages with a simulated Weavy canvas and Chrome extension API fixtures. Worker tests run the actual worker code against a simulated Chrome transport. The installed extension, a signed-in Weavy project, native side-panel activation and real debugger attachment were not exercised here.

1. On a disposable Weavy project, capture a selection and confirm one graph paste. Test a file drop target and manual copy fallback with your usual kinds of clips.
2. Verify the toolbar preference and Settings button in a tab and side panel. Switch projects in the same tab, then reload to check dock placement.
3. If you use debugger mode, verify the optional clipboard restore behavior with disposable content. Test with the target tab active. Check that a newer copy survives.

## Patch inventory

| Area | Files |
| --- | --- |
| New runtime | `popup.html`, `popup.css`, `popup.js`, `transfer.js` |
| Manifest and version | `manifest.json`, `package.json`, `package-lock.json`, `default-backup.json` |
| Shared model and worker | `appearance.js`, `appearance.css`, `factory.js`, `background.js`, `backup.js`, `clips.js`, `ui.js`, `ui.css` |
| Canvas and Settings | `content.js`, `content.css`, `options.html`, `options.js`, `options.css` |
| Offline help | `help.html`, `help.js`, `help.css` |
| Tests | `tests/upgrade.cjs` (new), `tests/browser-verify.cjs`, `tests/preferences.cjs`, `tests/regression.cjs`, `tests/dom-integration.cjs` |
| Documentation | `ASTRA_CHANGES.md` (new), `CHANGELOG.md`, `DESIGN.md`, `README.md`, `README-RU.md` |
