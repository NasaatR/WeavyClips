# Weavy Clips

**English** · [Русский](README-RU.md)

**v2.8.0 · Chrome 116+ (MV3) · [app.weavy.ai](https://app.weavy.ai/)**

Chrome extension for **Weavy** that captures text prompts, JSON subgraphs, and images from the canvas into a floating monochrome dock with split-preview command search, version history, and portable settings snapshots.

---

## Key Features

- **Fast Capture & Paste:** Save canvas selections with **💾**, paste back via **DataTransfer**, **Debugger `Ctrl+V`**, or **Copy only**, reorder pinned clips directly on the dock or in Library, and browse **Library** on Weavy with quick-filter chips (`All`, `Pinned`, `Text`, `JSON`, `Images`) and dynamic **Group** filtering.
- **Keyboard-First Command Palette (`Alt+K`):** Layout-independent `Alt+K` toggles search open and closed, with type/pin chips (`Alt+1…5`), dynamic **Group** filter (`Alt+G`), `↑`/`↓`/`PageUp`/`PageDown` navigation, formatted JSON/text & image preview, and instant **Paste** (`Enter`), **Copy** (`Shift+Enter`), **Pin** (`Alt+P`), **Inspect** (`Alt+I`), and **Delete with Undo** (`Alt+Backspace`).
- **Clips Manager & Inspector:** Filter by type or **Group**, sort by **Custom order**, **Recently updated**, **Most used**, or **Name (A–Z)**, create clips via **+ New clip** (manual or from clipboard), inspect/edit/format payloads in **Clip Inspector** with auto-versioning, duplicate clips, download images, and reorder via drag or **↑ / ↓** (`Alt+Arrows`).
- **Strict `R=G=B` Monochrome UI & Precision Controls:** Independent dock and settings-page themes, 4 built-in presets (`Default`, `Glass`, `Solid`, `Compact`) plus custom presets, segmented radio controls, paired sliders + unbounded exact numeric inputs (with wheel-step guard), **double-click slider reset**, and a viewport-clamped 2D SV + `EyeDropper` color popover supporting HEX, RGB, and HSL (including CSS4 space-separated syntax).
- **Accessible & Reflow-Ready (WCAG 2.2 AA):** Full keyboard navigation (`Tab`, `Shift+Tab`, LIFO `Escape`, `inert` background isolation, focus preservation across list/modal updates, keyboard dock clip tooltips), `>= 24×24 CSS px` interactive targets, `scroll-padding-top` clearance behind the sticky bar, `320–400 px` side-panel reflow without clipped actions, `200%` text scaling, and Windows High Contrast (`forced-colors: active`).
- **Offline Bilingual Help:** Bundled EN/RU guide (`help.html`) with automatic browser locale detection and manual switcher.

---

## Settings Snapshot Workflow (Copy / Paste & Defaults)

Export, review, share, or promote your UI configuration cleanly without exposing clip payloads, screen coordinates, or secrets.

1. **Copy a snapshot:** Click **Copy settings** (in **Backup**) or **Copy appearance** (in **Appearance**) to copy a versioned JSON object (`schemaVersion: 1`, `product: "WeavyClips"`, `scope`, `saveState`, `units`, `values`).
2. **Paste & preview diff:** Click **Paste settings…** (or **Paste…**) and paste any snapshot or partial JSON object (e.g. `{"borderRadius": 14, "dockBlur": 12}`).
3. **Inspect Pre-flight Diff:** Review every `setting: current → incoming` change (with color swatches and explicit `0`/`off`/`Unlimited` values) before applying.
4. **Choose how to apply:**
   - **Apply now** — updates active settings live without overwriting local reset targets.
   - **Apply & set as defaults** — applies live and saves those values as your **Custom local defaults** (used by all `↺` reset buttons and slider double-clicks).
   - **Download `default-backup.json`** — exports a clean, clip-free `schemaVersion: 3` backup seed ready to bundle or share.
5. **Restore factory baseline:** Click **Restore factory defaults** in **Backup → Restore defaults & clear data** whenever you want to clear custom defaults.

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

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| --- | --- | --- |
| `Alt+K` | Weavy & Settings | Toggle Quick Clip Search palette (layout-independent) |
| `Enter` / `Shift+Enter` | Quick Search | Paste (or copy in Settings) / Copy on Weavy |
| `Alt+1…5` / `Alt+G` | Quick Search | Switch type filter (`All`..`Images`) / Cycle group filter |
| `Alt+P` / `Alt+I` / `Alt+Backspace` | Quick Search | Toggle Pin / Inspect in Settings / Delete unlocked clip |
| `↑` / `↓` / `PageUp` / `PageDown` | Quick Search | Navigate results & update live preview |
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

Plain JavaScript, HTML, and CSS — zero runtime dependencies. Node.js 22+ is recommended for test tooling.

```sh
npm ci --ignore-scripts
npm test
npm run test:browser
```

- **Syntax & manifest check:** All root `*.js` files pass `node --check`; `manifest.json` (`2.8.0`) matches `package.json` (`2.8.0`).
- **Regression suite (`tests/regression.cjs`):** 65/65 checks passing (CSS vars, coalesced writes, race protection, `dblclick` slider reset guard, unbounded numeric inputs, negative angles, `-0` normalization, `aria-invalid` sync, CSS4 `rgb()`/`hsl()` parsing, `scroll-padding-top`, `forced-colors`, narrow `clampDockToViewport`, light-dock group dividers, presets, virtual range).
- **DOM integration (`tests/dom-integration.cjs`):** 119/119 checks passing in LinkeDOM (navigation, 1,200-clip virtualization, segmented radios, `role="switch"`, color popover LIFO `Escape`, snapshot pre-flight diff & promote-to-defaults, `Alt+K` palette Group filter & keyboard actions `Alt+1…5`/`Alt+G`/`Alt+P`/`Alt+I`/`Alt+Backspace`, on-page Library quick-filter chips & Group filter, Clips Manager focus preservation & `aria-pressed`, sort/group filters, Clip Inspector, History `inert` + `Tab` focus trap, dock ARIA, keyboard dock clip tooltips + `Escape` dismiss).
- **Node test suites (`node --test`):** 39/39 passing (`appearance`, `backup`, `help`, `preferences`, `storage`, including MV3 SW `onStartup`, null/invalid message rejection, prototype-key sanitization, and snapshot validation).
- **Live Headless Chrome `158.0.8127.37` CDP verification (`tests/browser-verify.cjs`):** 26/26 automated checks passing across `options.html`, `help.html` (EN/RU), and injected `content.js` Weavy host mock at `1440×900`, `800×600` (MV3 popup/side-panel bounds), `390×844`, and `320×568` in both dark & light themes (including light dock), verifying zero console/page errors, zero horizontal overflow, zero clipped clip-row/Library actions, real `dblclick` slider resets, color popover SV pad & LIFO `Escape`, Copy/Paste Settings JSON pre-flight diff, Library quick-filters, and `Alt+K` keyboard shortcuts. *(Live Weavy canvas DataTransfer/Debugger paste requires manual check in an active signed-in Weavy tab.)*

See [DESIGN.md](DESIGN.md) for visual tokens and [CHANGELOG.md](CHANGELOG.md) for full release history.
