# Weavy Clips

**English** · [Русский](README-RU.md)

[![Check extension](https://github.com/NasaatR/WeavyClips/actions/workflows/check.yml/badge.svg)](https://github.com/NasaatR/WeavyClips/actions/workflows/check.yml)
![Version 2.8.0](https://img.shields.io/badge/version-2.8.0-161616?style=flat)
![Chrome MV3 116+](https://img.shields.io/badge/Chrome-MV3%20(116%2B)-2b2b2b?style=flat)
![Local-Only Storage](https://img.shields.io/badge/storage-100%25%20local-2b2b2b?style=flat)
![Zero Runtime Dependencies](https://img.shields.io/badge/dependencies-0-2b2b2b?style=flat)

Chrome MV3 extension for **[app.weavy.ai](https://app.weavy.ai/)** that captures text prompts, JSON subgraphs, and images from the canvas into a floating `R=G=B` monochrome dock with split-preview command search (`Alt+K`), clip version history, and portable settings snapshots.

---

## Surfaces at a Glance

| Surface | Entry Point | Highlights |
| --- | --- | --- |
| **Floating Dock** | Injected on `app.weavy.ai` | One-click **💾** capture, pinned clips, drag/keyboard reorder, per-path position, auto-hide, keyboard tooltips |
| **On-page Library** | Dock `≡` button | Virtualized list, quick-filter chips (`All`, `Pinned`, `Text`, `JSON`, `Images`), dynamic **Group** filter, direct **📥 Import** / **📤 Export** |
| **Command Palette** | `Alt+K` anywhere | Split-pane JSON/text/image preview, `Alt+1…5` type filters, `Alt+G` group cycle, `Alt+P` pin, `Alt+I` inspect, `Alt+Backspace` delete |
| **Settings & Manager** | Dock **⚙️** / Toolbar icon | Full tab or native `chrome.sidePanel`, presets, double-click slider resets, 2D SV + `EyeDropper` color popover, Clips Manager & Inspector |
| **Offline Help** | Settings **Help** link | Bundled EN/RU documentation (`help.html`) with automatic browser language detection and saved light/dark page theme |

---

## Key Features

- **Fast Capture & Paste:** Save canvas selections with **💾**, paste back via **DataTransfer**, **Debugger `Ctrl+V`**, or **Copy only**, reorder pinned clips directly on the dock (`Alt+←`/`→`) or in Library, and filter Library by type, pinned status, search terms, and **Group** with one-click **Reset filters**.
- **Keyboard-First Command Palette (`Alt+K`):** Layout-independent (`KeyboardEvent.code`) `Alt+K` toggles search open and closed, with type/pinned chips (`Alt+1…5`), dynamic **Group** selector (`Alt+G`), `↑`/`↓`/`PageUp`/`PageDown` navigation, formatted JSON/text & image preview, and instant **Paste** (`Enter`), **Copy** (`Shift+Enter`), **Pin** (`Alt+P`), **Inspect** (`Alt+I`), and **Delete with Undo** (`Alt+Backspace`).
- **Clips Manager & Inspector:** Filter by type or **Group**, sort by **Custom order**, **Recently updated**, **Most used**, or **Name (A–Z)**, create clips via **+ New clip** (manual or from clipboard), edit/format payloads in **Clip Inspector** with auto-versioning, duplicate clips, download images, and reorder via drag or **↑ / ↓** (`Alt+Arrows`).
- **Strict `R=G=B` Monochrome UI & Precision Controls:** Independent dock and settings-page themes, 4 built-in presets (`Default`, `Glass`, `Solid`, `Compact`) plus custom presets, segmented radio controls, paired sliders + unbounded exact numeric inputs (with wheel-step guard), **double-click slider reset**, and a viewport-clamped 2D SV + `EyeDropper` color popover supporting HEX, RGB, and HSL (including CSS4 space-separated syntax).
- **Accessible & Reflow-Ready (WCAG 2.2 AA):** Full keyboard navigation (`Tab`, `Shift+Tab`, LIFO `Escape`, `inert` background isolation, focus preservation across list/modal updates, keyboard dock clip tooltips), `>= 24×24 CSS px` interactive targets, `scroll-padding-top` clearance behind the sticky bar, `320–400 px` side-panel reflow without clipped actions, `200%` text scaling, and Windows High Contrast (`forced-colors: active`).

---

## Settings Snapshot Workflow (Copy / Paste & Defaults)

Export, review, share, or promote your UI configuration cleanly without exposing clip payloads, screen coordinates, or secrets.

1. **Copy a snapshot:** Click **Copy settings** (in **Backup**) or **Copy appearance** (in **Appearance**) to copy a versioned JSON object (`schemaVersion: 1`, `product: "WeavyClips"`, `scope`, `saveState`, `units`, `values`).
2. **Paste & preview diff:** Click **Paste settings…** (or **Paste…**) and paste any snapshot or partial JSON object (e.g. `{"borderRadius": 14, "dockBlur": 12}`).
3. **Inspect Pre-flight Diff:** Review every `setting: current → incoming` change (with color swatches and explicit `0`/`off`/`Unlimited` values) before applying.
4. **Choose how to apply:**
   - **Apply now** — updates active settings live without overwriting local reset targets.
   - **Apply & set as defaults** — applies live and saves those values as your **Custom local defaults** (used by all `↺` reset buttons and slider double-clicks; also accessible via **Save current as local defaults**).
   - **Download `default-backup.json`** — exports a clean, clip-free `schemaVersion: 3` backup seed ready to bundle or share (also available in **Backup → Export `default-backup.json`**).
5. **Restore factory baseline:** Click **Restore factory defaults** in **Backup → Restore defaults & clear data** whenever you want to clear custom defaults.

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

| Shortcut | Scope | Action |
| --- | --- | --- |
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

## Install & Update

### Install from source

1. **[Download the latest ZIP](https://github.com/NasaatR/WeavyClips/archive/refs/heads/main.zip)** and extract it to a permanent folder (or use the unpacked `extension/` folder from the release artifacts).
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.
4. Open or refresh [app.weavy.ai](https://app.weavy.ai/). No Node.js or build step is required to run the extension.

### Update safely without losing clips

1. Export a backup via **Backup → Export JSON**.
2. Extract the new release separately and copy the runtime files into **the same folder Chrome already uses** (do not uninstall first).
3. Click **Reload** in `chrome://extensions`, refresh open Weavy tabs, and reopen Settings.

---

## Data, Permissions & Privacy

Clips, version history, presets, and custom defaults stay locally in `chrome.storage.local` within your browser profile. Nothing leaves your machine.

| Permission | Purpose |
| --- | --- |
| `*://app.weavy.ai/*` | Inject floating dock, capture selections, and paste on Weavy |
| `clipboardRead`, `clipboardWrite` | Read selections and copy/paste clip payloads |
| `storage`, `unlimitedStorage` | Persist clips, history, presets, and settings locally |
| `tabs` | Query and sync open Weavy tabs |
| `debugger` | Optional hardware-like `Ctrl+C` / `Ctrl+V` simulation |
| `sidePanel` | Optional native Chrome side panel for Settings |

---

## Development & Verified Checks (v2.8.0)

Plain JavaScript, HTML, and CSS — zero runtime dependencies. Node.js 22+ is recommended for test tooling (verified on Node.js 24 in CI and Node.js 26 locally).

```sh
npm ci --ignore-scripts
npm test
npm run test:browser
```

| Check Suite | Result | Coverage & Scope |
| --- | --- | --- |
| **Manifest & JS syntax** | Pass | All `*.js` & `tests/*.cjs` pass `node --check`; `manifest.json`, `package.json`, `package-lock.json` pinned to `2.8.0`; `default-backup.json` validated (`schemaVersion: 3`) |
| **Regression (`tests/regression.cjs`)** | `65 / 65` | CSS vars, coalesced writes, `dblclick` reset race protection, unbounded numeric inputs, `-0` normalization, `aria-invalid`, CSS4 `rgb()`/`hsl()`, `scroll-padding-top`, `forced-colors`, narrow dock clamp, light-dock dividers |
| **DOM Integration (`tests/dom-integration.cjs`)** | `119 / 119` | LinkeDOM navigation, 1,200-clip virtualization, segmented radios, `role="switch"`, color popover LIFO `Escape`, snapshot diff & promote-to-defaults, `Alt+K` palette & `Alt+1…5`/`G`/`P`/`I`/`Backspace`, Library chips/groups, `inert` modals, dock tooltips |
| **Unit Suites (`node --test`)** | `39 / 39` | `appearance`, `backup`, `help`, `preferences`, `storage` — MV3 `onStartup`, null/invalid message rejection, prototype-key sanitization, backup & snapshot validation |
| **Live Headless Chrome CDP (`tests/browser-verify.cjs`)** | `26 / 26` | Real Chromium CDP (`Chrome/158.0.8127.37` local & Linux Chrome in CI) across `options.html`, `help.html` (EN/RU), and injected `content.js` mock at `1440×900`, `800×600`, `390×844`, `320×568` in dark & light themes: `0` console errors/warnings, `0` page errors, `0` horizontal overflow, `0` clipped actions |

*(Live Weavy canvas `DataTransfer`/Debugger paste requires a manual check in an active signed-in Weavy tab.)*

See [DESIGN.md](DESIGN.md) for visual tokens and [CHANGELOG.md](CHANGELOG.md) for full release history.
