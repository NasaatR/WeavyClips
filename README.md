# Weavy Clips

**English** · [Русский](README-RU.md)

**v2.7.0 · Chrome 116+ · [app.weavy.ai](https://app.weavy.ai/)**

Chrome MV3 extension for **Weavy** that captures text, JSON subgraphs and images from the canvas into a compact floating dock with split-preview command search, version history and portable monochrome themes.

---

## Key features

- **Fast capture & paste:** Save selections from Weavy with **💾**, paste back via DataTransfer, Debugger `Ctrl+V` or Copy-only, and reorder pinned clips directly on the dock or in Library.
- **Quick Search Palette (`Alt+K`):** Toggleable command palette with multiword accent-insensitive search, type/pin filter chips (`All`, `Pinned`, `Text`, `JSON`, `Images`), live formatted JSON/text & image preview pane, and direct **Paste**, **Copy**, **Pin** and **Inspect** actions (`Enter` pastes on Weavy or copies in Settings; `Shift+Enter` copies on Weavy).
- **Clips Manager & Inspector:** Filter by type (`All`, `Pinned`, `Images`, `Text`, `JSON`) or **Group**, sort by **Custom order**, **Recently updated**, **Most used**, or **Name (A–Z)**, create clips manually or from clipboard (**+ New clip**), inspect/edit text & JSON (with formatting and auto-versioning), duplicate clips, download images, and reorder via drag or **↑ / ↓** (`Alt+Arrow`).
- **Pro appearance & monochrome UI:** Strict `R=G=B` neutral dark/light themes, live dock preview, independent settings-page theme, 4 built-in presets (`Default`, `Glass`, `Solid`, `Compact`) + custom presets.
- **Precision controls:** Segmented radio groups for 2–5 choices, paired sliders + unbounded exact numeric inputs (dynamic rail extension), **double-click slider reset**, and compact color editors with a viewport-clamped 2D SV + EyeDropper popover supporting HEX, RGB and HSL (including CSS4 space-separated syntax).
- **Portable Settings Snapshots:** One-click **Copy settings** / **Copy appearance** (allowlisted JSON with units and save state — zero clips or secrets), **Paste settings…** with an inline **Pre-flight Diff preview** (`current → incoming`), local **custom default promotion**, and **`default-backup.json` export**.
- **Offline bilingual Help:** Bundled EN/RU guide (`help.html`) with automatic browser detection and manual segmented switcher.

---

## Settings snapshot & shortcuts

### Keyboard shortcuts

| Shortcut | Scope | Action |
| --- | --- | --- |
| `Alt+K` | Weavy & Settings | Toggle Quick Clip Search palette |
| `Enter` / `Shift+Enter` | Quick Search | Paste (or copy in Settings) / Copy on Weavy |
| `↑` / `↓` / `PageUp` / `PageDown` | Quick Search | Navigate results & update live preview |
| `Alt+1…9` | Weavy (optional) | Quick-paste first 9 pinned clips |
| `Alt+↑` / `Alt+↓` | Clips Manager / Library | Reorder focused clip up or down (`Custom order`) |
| `Alt+←` / `Alt+→` | Weavy Dock | Reorder focused pinned clip |
| `Double-click slider` | Settings | Reset parameter to effective default |
| `Enter` / `Escape` | Numeric & color fields | Commit value / revert invalid edit |
| `←` / `→` / `Home` / `End` | Settings top nav | Jump between sections |

### Portable settings snapshot format

**Copy appearance** and **Copy settings** emit a versioned, allowlisted JSON object (`schemaVersion: 1`, `product: "WeavyClips"`, `scope`, `saveState`, `units`, `values`) excluding clips, screen coordinates and secrets. **Paste settings…** validates schema/units, renders an exact **Pre-flight Diff** (`old → new`) before changes take effect, applies live, saves local defaults, or exports `default-backup.json`.

<details>
<summary>Factory appearance defaults</summary>

| Setting | Default |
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

## Install & update

### Install from source

1. **[Download the latest ZIP](https://github.com/NasaatR/WeavyClips/archive/refs/heads/main.zip)** and extract it to a permanent folder.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Open or refresh [app.weavy.ai](https://app.weavy.ai/). No Node.js or build step is required to run the extension.

### Update safely without losing clips

1. Export a backup via **Backup → Export JSON**.
2. Extract the new ZIP separately and copy all files into **the same folder Chrome already uses**.
3. Click **Reload** in `chrome://extensions`, refresh all Weavy tabs and reopen Settings.

---

## Data, permissions & privacy

Clips, version history, presets and custom defaults stay locally in `chrome.storage.local` within your browser profile. Nothing is sent to external servers.

| Permission | Purpose |
| --- | --- |
| `app.weavy.ai` | Inject floating dock, capture & paste on Weavy |
| `clipboardRead`, `clipboardWrite` | Read selections & copy/paste clip content |
| `storage`, `unlimitedStorage` | Persist clips, history, presets and settings locally |
| `tabs` | Query and update open Weavy tabs |
| `debugger` | Optional hardware-like `Ctrl+C` / `Ctrl+V` simulation |
| `sidePanel` | Optional native Chrome side panel for Settings |

---

## Development & verified checks

Plain JavaScript, HTML and CSS — zero runtime dependencies. Node.js 22+ is recommended for test tooling.

```sh
npm ci --ignore-scripts
npm test
```

### Verified checks (v2.7.0)

- **Syntax & manifest CI check:** All root `*.js` files pass `node --check`; `manifest.json` (`2.7.0`) matches `package.json` (`2.7.0`).
- **Regression suite (`tests/regression.cjs`):** 57/57 checks passing (appearance CSS vars, coalesced writes, race protection, `dblclick` slider reset + trailing `change` guard, unbounded numeric inputs, negative angles, `-0` normalization, CSS4 `rgb()`/`hsl()` parsing, offset blur restoration, pure `R=G=B` dark foreground `#161616`, presets, virtual range).
- **DOM integration (`tests/dom-integration.cjs`):** 94/94 checks passing in LinkeDOM (navigation, 1,200-clip virtualization, segmented radios, `role="switch"`, color popover, snapshot pre-flight diff & promote-to-defaults, upgraded `Alt+K` palette filters/preview/pin/inspect/toggle, Clips Manager sort modes & group filter, Move Down, Clip Inspector JSON save, History modal `Tab` focus trap, zero JS errors).
- **Node test suites (`node --test`):** 38/38 passing (`appearance`, `backup`, `help`, `preferences`, `storage`, including snapshot validation, CSS4 color parsing and `customDefaults` worker actions).
- **Headless Chromium CDP stress test:** Verified live rendering of `options.html`, `help.html` and injected `content.js` dock at `1440×900`, `390×844` and `320×700` with zero console/page errors, zero horizontal overflow, pure `R=G=B` surfaces in dark & light themes, real mouse `dblclick` slider reset, viewport-clamped color popover at `320px`, `Alt+K` palette reflow, History `Tab` focus trap and scrollable `#wc-clips-row` dock overflow. *(Live Weavy canvas clipboard/debugger paste requires manual verification in an active signed-in Weavy tab.)*

See [DESIGN.md](DESIGN.md) for visual tokens and [CHANGELOG.md](CHANGELOG.md) for full release history.
