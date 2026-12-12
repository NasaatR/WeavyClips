# Weavy Clips visual language

## Surfaces

Use the system font throughout. The toolbar popup is 384 px wide and fits a 320 px viewport. Keep a single flexible column for its list. Truncate long titles before they can push pin and download buttons offscreen. Each row has a text, JSON or image symbol, title and short metadata line. Search and Save stay accessible outside the scrolling results.

The canvas dock and Settings preview share the same tokens, icon geometry and button rules. Use stroke SVGs for actions. Keep toolbar glyphs neutral. Display thumbnails and previews in their original colors. Use color on project, tag and type pills and status indicators. The Library and Clips Manager use virtual rows. The palette has side-by-side results and preview, switching to a stacked layout at 600 px.

History reserves one stationary preview above the scrolling list. Hover and keyboard selection use the same surface. Keep separate copy, open, forget and download actions. In a lightbox, preserve the current clip ID across edits and restore focus on close. Group batch checkboxes above the optional group and pin controls. Keep the primary action distinct and let it span the narrow dialog.

## Color and feedback

Keep surfaces, separators and controls neutral (R=G=B). Reserve chromatic accents for labels and action states. Preserve source colors in every media surface. Avoid vertical left-edge indicators. Show selected state with a full background, outline and pressed state. Use text and symbols for failure, lock, pending and retry feedback. Keep operating-system forced colors available.

Light and Dark supply fixed tones. System follows the media query. Custom retains separate dock and page values. Convert parsed colors to gray with the same weighted RGB calculation in appearance.js. Theme selection travels with appearance snapshots. The toolbar behavior, clipboard policy, clips and absolute coordinates stay outside those snapshots.

| Factory value | Setting |
| --- | --- |
| Dock background / accent | `#1e1e1e` / `#ffffff` |
| Dock radius / button size | 11 px / 36 px |
| Dock background opacity / blur | 0% / 5 px |
| Shadow strength / softness | 41 of 48 (85%) / 18 px |
| Shadow direction / distance | 90° / 3.25 px |
| Outline width / color / opacity | 1 px / `#ffffff` / 6% |
| Page / panel / accent | `#1e1e1e` / `#2b2b2b` / `#ffffff` |
| Dot pattern | 16 px spacing, 11% contrast |

## Controls

Use a four-pixel spacing scale, 8–10 px gaps, 10–14 px panel padding, 13 px system text and 11–12 px supporting labels. Keep touch and pointer targets distinct and easy to reach. Use segmented controls for small sets of choices.

Each range has a numeric field, a unit and a reset. Exact values can extend the slider scale. Bound rendered alpha and fit controls to the viewport while preserving the stored number. Double-click restores the effective local default. Provide a visible reset and keyboard control for each setting. Show a diff before applying a snapshot.

## Motion and keyboard

Favor short 140–160 ms transitions for opening a panel, changing the preview or pressing a button. Respect reduced motion in styles and scripted animations. Restore keyboard focus after closing panels. Keep actions out of the way of composition, AltGr and native text editing. Assign layout-independent shortcuts by physical key code.

## Lifetime

Use the active Weavy project for positions. Keep observation limited to the direct children of the document body and the active virtual list. Cancel stale frames, disconnect observers and remove temporary listeners on disposal. Release image resources and object URLs on error and teardown.
