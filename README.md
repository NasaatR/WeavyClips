# Weavy Clips

**English** · [Русский](README-RU.md)

[![Check extension](https://github.com/NasaatR/WeavyClips/actions/workflows/check.yml/badge.svg)](https://github.com/NasaatR/WeavyClips/actions/workflows/check.yml)
![Version 2.9.0](https://img.shields.io/badge/version-2.9.0-161616?style=flat)
![Chrome MV3 116+](https://img.shields.io/badge/Chrome-MV3%20(116%2B)-2b2b2b?style=flat)
![Local-Only Storage](https://img.shields.io/badge/storage-100%25%20local-2b2b2b?style=flat)
![Zero Runtime Dependencies](https://img.shields.io/badge/dependencies-0-2b2b2b?style=flat)

Weavy Clips stores prompts, JSON subgraphs and images in your Chrome profile. The floating dock runs on [app.weavy.ai](https://app.weavy.ai/). The toolbar popup gives you access to your library while other tabs are open.

## First use

1. On a Weavy canvas, select a node or group and press **Alt+S**. To capture what you already copied, **Shift-click Save** on the dock.
2. Click a pinned clip to paste. **Shift-click** to copy it instead. Right-click for Download, Rename, Update and Version history.
3. If the canvas does not acknowledge the paste, check it first. **Copy instead** puts the clip on the clipboard so you can paste manually. The extension sends only one paste event.
4. Open **Library** for filters, reordering and locks. Use the sliders button to open Settings in the configured tab or side panel. **Clips Manager** can edit text and JSON, duplicate clips, assign groups, inspect history and sort by usage or recency.

## Toolbar popup

A new profile opens the popup on toolbar clicks. **Upgrading keeps direct toolbar access to your tab or side panel.** Enable **Settings → Backup → Quick popup on toolbar click** to use the popup. The tab or side-panel preference still controls the Settings button.

Search by name, group, type or indexed text. Use **All**, **Pinned** or **Recent**, then copy, star or download an item. Recent includes clips used since the upgrade. The popup reads the clipboard only when you request a save. Saving pins the clip and respects the duplicate preference. Popup results are paged in groups of 30. The canvas and Settings search show 60 at a time. Both let you reach the last result.

## Appearance and backups

- Choose **System**, **Light**, **Dark** or **Custom**. System follows the OS. Custom preserves separate dock and Settings tones. Color values from older presets, the eyedropper or HEX/RGB/HSL fields become grayscale. Image previews are grayscale. Downloaded images retain their original bytes and colors.
- Double-click a slider to restore a saved local default or the factory value. Numeric fields can extend the slider scale. Finite values are required, with meaningful minima for dimensions. Visual opacity saturates at 100%. Version limit 0 means unlimited.
- **Copy settings** copies portable settings JSON. **Import settings…** accepts a clipboard read, manual paste or JSON file. Review changes before applying. **Apply & set as defaults** also updates future resets. The appearance section has a narrower snapshot for styling only.
- **Export JSON** includes actual clips, history, settings, presets and local defaults. Store the file privately. **Import JSON** adds missing IDs and applies included settings. Imports accept files up to 64 MiB. A failed save can be retried from the open page.
- Locks protect content, history and deletion. **Clear unlocked clips** preserves locked entries.

<details>
<summary>Example snapshot JSON &amp; factory appearance defaults</summary>

```json
{
  "schemaVersion": 1,
  "product": "WeavyClips",
  "scope": "appearance",
  "values": {
    "borderRadius": 14,
    "dockBlur": 12,
    "dockOpacity": 65
  }
}
```

| Setting | Factory Default |
| --- | --- |
| Dock accent / background | `#ffffff` / `#1e1e1e` |
| Corner radius / button size | `11 px` / `36 px` |
| Background opacity / backdrop blur | `0%` / `5 px` |
| Shadow strength / softness | `85%` (`41/48`) / `18 px` |
| Shadow direction / distance | `90°` / `3.25 px` |
| Outline width / color / opacity | `1 px` / `#ffffff` / `6%` |
| Settings background / panels / accent | `#1e1e1e` / `#2b2b2b` / `#ffffff` |
| Background dots | Enabled, `16 px` spacing, `11%` contrast |

</details>

---

## Keyboard Shortcuts

Keyboard shortcuts use physical key positions (`KeyboardEvent.code`) on RU and EN layouts.

| Shortcut | Scope | Action |
| --- | --- | --- |
| `Alt+S` | Weavy / popup | Capture selection as configured / save clipboard |
| `Ctrl+Enter` | Search / popup | Download selected file |
| `Alt+R` | Search / popup | Toggle recent-first sorting / show recently used clips |
| `Alt+K` / `Alt+P` | Popup | Focus search / toggle pin |
| `Alt+1` / `Alt+2` | Popup | Show All / Pinned |
| `Alt+K` | Weavy & Settings | Toggle Quick Clip Search palette (layout-independent) |
| `Enter` / `Shift+Enter` | Command Palette | Paste (or copy in Settings) / Copy on Weavy |
| `Alt+1…5` / `Alt+G` | Command Palette | Switch type filter (`All`..`Images`) / Cycle group filter |
| `Alt+P` / `Alt+I` / `Alt+Backspace` | Command Palette | Toggle Pin / Inspect in Settings / Delete unlocked clip |
| `↑` / `↓` / `PageUp` / `PageDown` | Command Palette | Navigate results & update live preview |
| `Alt+1…9` | Weavy (optional) | Quick-paste first 9 pinned clips |
| `Alt+↑` / `Alt+↓` | Clips Manager / Library | Reorder focused clip (`Custom order`) |
| `Alt+←` / `Alt+→` | Weavy Dock | Reorder focused pinned clip |
| `Double-click slider` | Settings | Reset parameter to effective default |
| `Enter` / `Escape` | Numeric & color fields | Commit value / revert invalid draft (LIFO in popovers) |
| `←` / `→` / `Home` / `End` | Settings top nav | Jump between sections |

---

## Install and update

For a fresh installation, extract the full project into a permanent folder. For a patch, merge its contents into the original folder beside `manifest.json`. Open `chrome://extensions`, enable Developer mode and choose **Load unpacked**. Chrome 116 or later can run the extension without a build.

For an existing installation, export a full backup first. Copy the updated files into **the same folder Chrome already uses**. Keep the extension installed. Select **Reload** in `chrome://extensions`, refresh your Weavy tabs and reopen Settings. See [the v2.9.0 patch notes](ASTRA_CHANGES.md) for verification details.

## Data and permissions

Clips, history, presets and settings live in `chrome.storage.local`. There is no remote sync or analytics. Copying, downloading and pasting intentionally expose the chosen content to the clipboard, download destination or Weavy page.

| Permission | Purpose |
| --- | --- |
| `*://app.weavy.ai/*` | Inject floating dock, capture selections, and paste on Weavy |
| `clipboardRead`, `clipboardWrite` | Read selections and copy/paste clip payloads |
| `storage`, `unlimitedStorage` | Persist clips, history, presets, and settings locally |
| `tabs` | Query and sync open Weavy tabs |
| `debugger` | Optional debugger-driven `Ctrl+C` / `Ctrl+V` simulation |
| `sidePanel` | Optional native Chrome side panel for Settings |

---

## Development checks

With Node.js 24 and a compatible Chromium executable, run the following commands at the project root.

```sh
npm ci --ignore-scripts
npm test
npm run test:browser
```

Set `CHROME_PATH` if needed. The browser suite serves local fixtures and mocks Chrome extension APIs. It writes download checks to its temporary profile. **Only on a disposable machine with a private clipboard**, set `WEAVY_ISOLATED_CLIPBOARD=1` for the additional real Chromium clipboard check. That test replaces clipboard contents. Test the installed extension separately in Weavy before production use.
