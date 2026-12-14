# Changelog

## 2.12.0 — 2026-12-15

- **Restored Colored Icons & Full Color Customization:** Removed forced `filter: grayscale(1)` desaturation from dock glyphs, Library, icon picker, context menu, command palette, tooltips, and settings; restored the classic colored Save (`💾`), Settings (`⚙️`), Library, and action icons; restored full RGB/HEX/HSL color preservation in Custom mode and the 2D HSV + rainbow Hue color picker with colored quick swatches.
- **Removed Extra Dock Capture Button:** Removed `#wc-batch-btn` (Batch capture) from the dock and Settings live preview to keep the dock clean (`Save`, `Settings`, `Library`, pinned clips), while keeping the `Alt+B` shortcut available on demand.

## 2.11.1 — 2026-12-13

- Fix MV3 toolbar popup AutoResize clipping: add synchronous frame-0 pixel width (`--popup-w: 384px`) in `popup.html`, remove frame-0 `max-width: 100vw` and unconditional `100dvh` list compression from `popup.css`, and defer narrow/short viewport adaptation behind `syncPopupBounds()` (`160ms` settle on `chrome-extension:`).
- Add unit and live unpacked Chromium (`--load-extension`) `25×25` and `100×100` AutoResize bootstrap regression checks in `tests/browser-verify.cjs`, `tests/upgrade.cjs`, and `tests/history-r3.cjs`.

## 2.11.0 — 2026-12-12

- Recognize equivalent batch re-grabs, guard delayed clipboard reads and preserve a retryable draft.
- Filter History by project, hashtag and type. Restore natural image colors and add layout-independent copy and download shortcuts.
- Group Settings, preview the dock and filename template, and apply reviewed snapshot fields with a revision check.
- Keep existing permissions and local storage identity.

## 2.10.0 — 2026-12-12

- Preview and save safe filename templates across all clip download actions. Share the template through settings snapshots.
- Browse 40 local captures with hover and focus previews, an accessible lightbox, direct copy and independent history clearing.
- Select nodes in one canvas capture, choose a group and pin state, or keep the complete graph. Add physical Alt+B, Alt+H and Alt+I shortcuts.
- Serialize duplicate checks, history changes and sequence reservations in the worker. Guard navigation and late clipboard reads. Release preview resources on close.
- Keep the 2.9 permission boundary and runtime dependency count. See [Round 2 changes and verification](ASTRA_CHANGES_R2.md).

## 2.9.0 — 2026-12-12

- Add a searchable toolbar popup with pinning, Recent, clipboard capture and direct downloads. Preserve legacy tab and side-panel behavior on upgrade.
- Add System, Light, Dark and Custom grayscale themes. Unify action icons, keyboard focus, motion preferences and narrow layouts.
- Add Shift-click capture and copy, Alt+S, Alt+R and Ctrl+Enter. Page through the complete search result set.
- Import settings from JSON files or the clipboard with a preview. Support exact numeric values beyond slider scales.
- Target the visible canvas, report unconfirmed pastes, guard clipboard restoration and clean up temporary image resources.
- Serialize usage updates, project coordinates and settings writes. Respect locks during bulk clear and stale cross-tab writes.
- Expand regression, DOM, worker and browser coverage. See [ASTRA_CHANGES.md](ASTRA_CHANGES.md) for the patch inventory and verification limits.

## 2.8.0 — 2026-11-30

- Add **Quick-Filter Chips & Dynamic Group Filter** to the on-page Weavy Library (`All`, `Pinned`, `Text`, `JSON`, `Images` + Group dropdown + one-click `Reset filters` empty state).
- Upgrade `Alt+K` **Command Palette** with a dynamic **Group filter** and layout-independent (`KeyboardEvent.code`) keyboard power shortcuts (`Alt+1…5` type filters, `Alt+G` cycle groups, `Alt+P` toggle Pin, `Alt+I` open Clip Inspector, `Alt+Backspace` delete unlocked clip with Undo) plus a `Delete` preview action and `Quick Paste` collision guard while open.
- Fix live headless Chrome CDP findings: clamp `clampDockToViewport()` `left`/`top` edges after right/bottom adjustments and constrain clamped dock `maxWidth` (`calc(100vw - 16px)`) with `#wc-clips-row` scroll so the dock never overflows `320 px` viewports; compute available above/below height dynamically for `#wc-library-panel` so tall lists never clip off-screen; adapt dock `.wc-group-divider` to light dock themes (`--wc-on-bg`); align `#wc-icon-picker` 8-column grid width (`264 px`) and safe left clamp order; and give `< 330 px` Clips Manager rows `130 px` height.
- Add automated `tests/browser-verify.cjs` (`npm run test:browser`) driving real headless Chrome `158.0.8127.37` CDP across `1440×900`, `800×600`, `390×844`, and `320×568` in dark & light themes (`26` checks, `0` console/page errors, `0` horizontal overflow), alongside `65` regression, `119` LinkeDOM integration, and `39` `node --test` checks.

## 2.7.2 — 2026-11-30

- Eliminate narrow-viewport action clipping & improve virtual list performance: widen the full-width `.clip-actions` container breakpoint (`<=399px`) and size narrow virtual rows (`124px` under `330px`, `96px` under `620px`) so zero buttons clip at `320px` or `390px`; cache clip signatures with a `WeakMap` for instant duplicate checks, skip redundant group `<select>`/`<datalist>` DOM rebuilds, and skip offscreen preview alignment work.
- Complete listener & focus lifecycle hardening: detach `chrome.storage.onChanged` and `window.blur` drag guards on `pagehide`, close open `#wc-command-palette` on `pagehide`, close dock context menus on outside `contextmenu` clicks, deduplicate unchanged numeric slider commits, add keyboard `focus`/`blur`/`Escape` dock clip tooltips (WCAG 1.4.13), restore focus across Library open/close, context-menu rename, Clip Inspector, Icon Picker and History `Restore` actions, mark background containers `inert` during History modals, and expose `aria-pressed` / `role="status"` semantics.
- Verify in headless Chromium `158.0.8127.37` CDP across `1440×900`, `390×844`, `320×700`, and `200%` text scale (`63` regression, `104` DOM integration, `39` unit tests).

## 2.7.1 — 2026-11-30

- Harden MV3 Service Worker lifecycle: register `onStartup`, validate null/non-object runtime messages, strip prototype keys in `patchSettings`, eliminate cold-start `openOptions` mode race while keeping synchronous `sidePanel.open()`, and remove redundant cross-tab writes on `applyDefaultDock`.
- Improve memory & listener lifecycle: clean up global `scroll`/`resize`/`keydown` listeners on `pagehide`, dispose active SV-pad drag listeners on color popover close, guard `VirtualList` against post-`destroy()` redraws and redundant `scrollTop` mutations, clear detached dock tooltips on rerender, and support `Alt+Digit1…9` via `event.code`.
- Upgrade WCAG 2.2 AA accessibility, contrast & reflow: add `html { scroll-padding-top }` for sticky-bar Focus Not Obscured (`Shift+Tab`), raise `--danger`, footer, muted metadata and placeholder contrast above 4.5:1 across dark & light themes, expand small click/touch targets (`help-link`, `summary`, `.clip-name-text`, `.wc-lib-name`, `.toggle-label`, compact nudge steps, color swatches, hue slider, help footer link) to `>= 24×24 CSS px`, fix 320 px modal header wrapping, add `<main>`/ARIA group/toolbar labels and `aria-invalid` tracking, preserve keyboard focus across Clips Manager & Library refreshes, enforce LIFO `Escape` inside the color popover & icon picker, block stray wheel stepping on focused numeric inputs, and add `@media (forced-colors: active)` High Contrast styles.
- Refresh `README.md` and `README-RU.md` with clear, scannable documentation and the copy/paste settings snapshot workflow.

## 2.7.0 — 2026-11-30

- Upgrade `Alt+K` Quick Clip Search into a toggleable split-pane command palette with type/pinned filter chips (`All`, `Pinned`, `Text`, `JSON`, `Images`), `PageUp`/`PageDown` navigation, and a live preview pane (pretty-printed JSON/text and active image preview) with direct `Paste`/`Copy`/`Pin`/`Inspect` actions.
- Add Clips Manager sort selector (`Custom order`, `Recently updated`, `Most used`, `Name (A–Z)`) alongside group and type filters, clearly disabling reorder controls outside `Custom order`.
- Add an inline Pre-flight Diff preview (`setting: current → incoming`, including color chips and explicit `0`/`off`/`Unlimited` states) inside the Paste/Import Settings Snapshot dialog.
- Harden edge cases across real Chromium rendering and inputs: bottom-edge viewport clamping and resize-safe bounds for the color popover and icon picker, scrollable `#wc-clips-row` flex constraint at `dockOverflowMode: "scroll"`, CSS4 space-separated `rgb(r g b)` / `hsl(h s% l%)` parsing, `-0` normalization, `Enter`/`Escape` commit/revert on numeric and inline color fields, offset blur restoration, `Tab` focus trapping in version history modals, and `touch-action: manipulation`.
- Expand regression (`57`), LinkeDOM integration (`94`), unit (`38`), and live headless Chromium CDP stress checks across `1440px`, `390px`, and `320px`.

## 2.6.0 — 2026-11-30

- Enforce strict `R=G=B` neutral monochrome tokens (`#161616`, `#1e1e1e`, `#262626`, `#2b2b2b`, `#ffffff`) across dock, library, settings, popovers, dialogs and help.
- Audit and upgrade controls: replace 2–5 choice dropdowns with segmented radio controls (`settingsOpenMode`, `dockButtonSize`, `accentMode`, `duplicateBehavior`, `maxVersions`, dock anchors, nudge step, overflow mode, help language) and add `role="switch"` to instant toggles.
- Pair all 12 appearance/behavior sliders with exact numeric inputs (accepting valid out-of-rail values with dynamic rail extension), per-field reset buttons, and double-click slider reset with race protection.
- Add compact color editors (swatch + editable HEX/RGB/HSL + reset) with a theme-matched 2D SV + hue popover picker and EyeDropper support.
- Add portable allowlisted Settings/Appearance JSON snapshots (`Copy`, `Paste / Import`, clipboard fallback), local default promotion (`customDefaults`) and `default-backup.json` export.
- Upgrade Clips Manager with a dynamic Group filter, `<datalist>` group autocomplete, single-pointer Move Up/Down (`Alt+Arrows`) reordering, an on-demand Clip Inspector & JSON/text editor with Duplicate/Download, `+ New clip` dialog, `Shift+Enter` copy in `Alt+K` quick search, and distinct empty/clear-filter states.
- Expand regression, LinkeDOM integration, preferences and help tests, plus headless Chromium CDP verification at `1440px`, `390px` and `320px`.

## 2.5.1 — 2026-10-17

- Restore one scrollable settings page with every section and auxiliary details block expanded by default.
- Replace exclusive tabs with anchor navigation, current-section tracking and measured sticky-header offsets.
- Compact control spacing, preset editing, backup actions, position layout and clipboard method choices.
- Prepare section work near the viewport, reserve list height, coalesce scroll updates and deduplicate diagnostic requests.
- Cover all-open navigation, deferred rendering, reserved geometry, keyboard and reduced-motion behavior.

## 2.5.0 — 2026-10-17

- Rebuild settings as focused, keyboard-accessible workspaces with remembered active navigation.
- Group appearance controls, elevate the shared live preview and simplify backup/preset management.
- Move library save/history preferences into Clips Manager.
- Center native emoji using cached font metrics and replace the Library text glyph with a symmetric SVG.
- Consolidate dock button styles and rewrite settings CSS around shared theme tokens and responsive groups.
- Defer hidden manager rows and diagnostics work until their sections are opened.
- Add navigation, glyph metrics, fallback and deferred-rendering coverage.

## 2.4.1 — 2026-10-17

- Restore popup/tooltip stacking above the dock and Library.
- Replace the combined Library backup popover with direct Import and Export buttons.
- Compact Library and Clips Manager rows to icon, name, updated date and actions; remove list payload previews and type badges.
- Make group editing an on-demand action and reduce settings/control/navigation spacing.
- Align virtual row sizes with compact responsive layouts, skip empty image observers and cache date formatting.
- Test direct backup actions, group editing, invalid dates and popup layer ordering.

## 2.4.0 — 2026-10-17

- Apply the current factory appearance and centralize shared default settings.
- Seed optional bundled starter clips once on fresh installation while preserving existing libraries.
- Default settings to a full browser tab with an explicit native-side-panel preference.
- Move Backup first and add a Library header import/export popover.
- Share validated, serialized backup import/export between settings and Library.
- Reduce clip tooltips to the name and updated date, and keep them inside the viewport.
- Theme context menus with dock tokens, remove Lock/Pin from that menu and add keyboard navigation.
- Preserve Lock and Pin controls in Library and Clips Manager.
- Fix Escape/blur cancellation when renaming from the context menu.

## 2.3.0 — 2026-10-17

- Serialize clip writes in the service worker and merge additions/field edits across extension pages and Weavy tabs.
- Retain failed clip edits for retry while the originating page remains open; flush deferred writes on page exit.
- Send clip diffs rather than complete libraries through runtime messages; preserve the existing storage format.
- Preserve dock DOM on usage-only updates and keep active editors during list refreshes.
- Add cached, multiword, accent-insensitive search and library type/pinned filters with counts.
- Avoid rebuilding quick-search results for arrow-key selection; expose active options to assistive technology.
- Fix Escape/blur rename behavior and add Undo to Clips Manager deletion.
- Validate backup versions, clip IDs, content types and version history before import; limit imported settings to known keys.
- Make the main README English, retain a linked Russian guide and bundle browser-aware EN/RU offline help.
- Add storage concurrency/retry, import validation, search, editing and localization regression coverage.

## 2.2.1

- Keep settings header and navigation together on an opaque sticky surface.
- Measure the top bar when scrolling to settings sections.

## 2.2.0

- Add shared dock appearance, independent settings-page colors, presets, native side-panel settings, virtual lists and lazy image previews.
