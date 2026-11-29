// Shared factory settings. Absolute screen coordinates and runtime revisions are not defaults.
(() => {
  const settings=Object.freeze({
  "accentColor": "#ffffff",
  "bgColor": "#1e1e1e",
  "borderRadius": 11,
  "dockButtonSize": 36,
  "dockOpacity": 0,
  "dockBlur": 5,
  "dockShadow": 41,
  "accentMode": "normal",
  "dockShadowSoftness": 18,
  "dockShadowDirection": 90,
  "dockShadowDistance": 3.25,
  "dockBorderWidth": 1,
  "dockBorderColor": "#ffffff",
  "dockBorderOpacity": 6,
  "settingsBgColor": "#1e1e1e",
  "settingsPanelColor": "#2b2b2b",
  "settingsAccentColor": "#ffffff",
  "settingsPatternSpacing": 16,
  "settingsPatternOpacity": 11,
  "settingsPatternEnabled": true,
  "pasteMethod": "datatransfer",
  "captureSelectionBeforeSave": true,
  "captureSelectionMethod": "synthetic_ctrlc",
  "verifySelectionCopy": true,
  "smartAllowDebugger": false,
  "duplicateBehavior": "warn",
  "maxVersions": 25,
  "restoreClipboardAfterDebuggerPaste": false,
  "quickPasteEnabled": false,
  "settingsSchemaVersion": 8,
  "defaultDockHorizontalAnchor": "center",
  "defaultDockHorizontalOffset": 140,
  "defaultDockVerticalAnchor": "bottom",
  "defaultDockVerticalOffset": 11,
  "dockOverflowMode": "unlimited",
  "dockMaxWidth": 900,
  "clampDock": true,
  "snapDock": false,
  "perProjectPosition": true,
  "showDragGuides": true,
  "showDeleteConfirm": false,
  "siteMode": "weavy_only",
  "dockAutoHide": false,
  "dockLeft": "calc(50% + 140px)",
  "dockRight": "auto",
  "dockTop": "auto",
  "dockBottom": "11px",
  "settingsOpenMode": "tab"
});
  function migrateSettings(rawSettings = {}) {
    const raw = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
    const s = globalThis.WeavyAppearance
      ? WeavyAppearance.normalize({ ...settings, ...raw })
      : { ...settings, ...raw };
    const oldSchema = Number(raw.settingsSchemaVersion || 0);
    let changed = false;

    // The old floating reset button no longer exists.
    delete s.resetIconColor;
    delete s.resetButtonSide;
    delete s.resetButtonGap;
    delete s.resetButtonOffsetX;
    delete s.resetButtonOffsetY;

    if (oldSchema < 6) {
      if (!('defaultDockHorizontalOffset' in raw) || Number(raw.defaultDockHorizontalOffset) === 200) s.defaultDockHorizontalOffset = 180;
      if (!('defaultDockVerticalOffset' in raw) || Number(raw.defaultDockVerticalOffset) === 40) s.defaultDockVerticalOffset = 11;
      if (!('dockLeft' in raw) || raw.dockLeft === 'calc(50% + 200px)') s.dockLeft = 'calc(50% + 180px)';
      if (!('dockBottom' in raw) || raw.dockBottom === '40px') s.dockBottom = '11px';
      s.captureSelectionBeforeSave = raw.captureSelectionBeforeSave !== false;
      s.captureSelectionMethod = raw.captureSelectionMethod || 'synthetic_ctrlc';
      s.perProjectPosition = true;
      if (!('clampDock' in raw)) s.clampDock = true;
      changed = true;
    }

    // v2.0.2 factory default: migrate only the exact previous factory position
    // so hand-tuned user positions remain untouched.
    if (oldSchema < 7) {
      if ((s.defaultDockHorizontalAnchor || 'center') === 'center' && Number(s.defaultDockHorizontalOffset) === 180) {
        s.defaultDockHorizontalOffset = 140;
        changed = true;
      }
      if (s.dockLeft === 'calc(50% + 180px)') {
        s.dockLeft = 'calc(50% + 140px)';
        changed = true;
      }
      s.settingsSchemaVersion = 7;
      changed = true;
    }

    // v2.0.3: delete confirmations are disabled by default.
    if (oldSchema < 8) {
      s.showDeleteConfirm = false;
      s.settingsSchemaVersion = 8;
      changed = true;
    }

    return { settings: s, changed };
  }

  function resolveMaxVersions(value, fallback = 25) {
    if (value === '' || value == null) return fallback;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  }

  globalThis.WeavyDefaults={settings,migrateSettings,resolveMaxVersions};
})();
