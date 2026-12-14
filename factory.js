// Shared factory settings. Absolute screen coordinates and runtime revisions are not defaults.
(() => {
  const settings=Object.freeze({
  "themeMode": "custom",
  "toolbarPopup": true,
  "filenameTemplate": "{name}",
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
    // Retain direct toolbar access for profiles upgraded from 2.8 and earlier.
    if (!Object.hasOwn(raw,'toolbarPopup')) s.toolbarPopup = false;
    const template = templateEntry(raw.filenameTemplate);
    s.filenameTemplate = template.valid ? template.value : settings.filenameTemplate;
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

  const APPEARANCE_KEYS = Object.freeze([
    'themeMode', 'accentColor', 'bgColor', 'borderRadius', 'dockButtonSize', 'dockOpacity', 'dockBlur',
    'dockShadow', 'accentMode', 'dockShadowSoftness', 'dockShadowDirection', 'dockShadowDistance',
    'dockBorderWidth', 'dockBorderColor', 'dockBorderOpacity', 'settingsBgColor',
    'settingsPanelColor', 'settingsAccentColor', 'settingsPatternSpacing', 'settingsPatternOpacity',
    'settingsPatternEnabled'
  ]);
  const POSITION_COORDS = new Set(['dockLeft', 'dockRight', 'dockTop', 'dockBottom', 'settingsSchemaVersion']);
  const PORTABLE_SETTINGS_KEYS = Object.freeze(Object.keys(settings).filter(k => !POSITION_COORDS.has(k)));
  const DOCK_MAX_WIDTH_SPEC = Object.freeze({ rail: [240, 1800], min: 240, max: Infinity, step: 10, unit: 'px' });
  const SETTING_UNITS = Object.freeze({
    borderRadius: 'px',
    dockButtonSize: 'px',
    dockOpacity: '%',
    dockBlur: 'px',
    dockShadow: '0-48',
    dockShadowSoftness: 'px',
    dockShadowDirection: '°',
    dockShadowDistance: 'px',
    dockBorderWidth: 'px',
    dockBorderOpacity: '%',
    settingsPatternSpacing: 'px',
    settingsPatternOpacity: '%',
    defaultDockHorizontalOffset: 'px',
    defaultDockVerticalOffset: 'px',
    dockMaxWidth: 'px',
    maxVersions: 'versions'
  });
  const ENUM_SETTINGS = Object.freeze({
    themeMode: ['system','light','dark','custom'],
    accentMode: ['minimal', 'normal', 'strong'],
    pasteMethod: ['datatransfer', 'debugger_ctrlv', 'copy_only'],
    captureSelectionMethod: ['synthetic_ctrlc', 'smart', 'execcommand_copy', 'debugger_ctrlc'],
    duplicateBehavior: ['warn', 'allow', 'focus_existing'],
    defaultDockHorizontalAnchor: ['left', 'center', 'right'],
    defaultDockVerticalAnchor: ['top', 'center', 'bottom'],
    dockOverflowMode: ['unlimited', 'scroll'],
    siteMode: ['weavy_only'],
    settingsOpenMode: ['tab', 'sidePanel']
  });
  const BOOLEAN_SETTINGS = new Set([
    'toolbarPopup', 'settingsPatternEnabled', 'captureSelectionBeforeSave', 'verifySelectionCopy',
    'smartAllowDebugger', 'restoreClipboardAfterDebuggerPaste', 'quickPasteEnabled',
    'clampDock', 'snapDock', 'perProjectPosition', 'showDragGuides', 'showDeleteConfirm', 'dockAutoHide'
  ]);
  const COLOR_SETTINGS = new Set([
    'accentColor', 'bgColor', 'dockBorderColor', 'settingsBgColor', 'settingsPanelColor', 'settingsAccentColor'
  ]);
  const ALLOWED_UNITS = Object.freeze({
    borderRadius: ['px'],
    dockButtonSize: ['px'],
    dockOpacity: ['%'],
    dockBlur: ['px'],
    dockShadow: ['0-48', '%'],
    dockShadowSoftness: ['px'],
    dockShadowDirection: ['°', 'deg'],
    dockShadowDistance: ['px'],
    dockBorderWidth: ['px'],
    dockBorderOpacity: ['%'],
    settingsPatternSpacing: ['px'],
    settingsPatternOpacity: ['%'],
    defaultDockHorizontalOffset: ['px'],
    defaultDockVerticalOffset: ['px'],
    dockMaxWidth: ['px'],
    maxVersions: ['versions', 'count']
  });

  // Templates are portable, single filenames. Reject paths and unknown tokens
  // before they can become a local default or a settings snapshot.
  const filenameTokens = Object.freeze(['name','project','shot','date','n','type','time','group']);
  function templateEntry(raw) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 120)
      return {valid:false,reason:'Enter a template of 1–120 characters'};
    const literal = raw.replace(/\{([a-z]+)\}/g,(token,key)=>filenameTokens.includes(key)?'x':token);
    if (/[{}]/.test(literal)) return {valid:false,reason:'Use the listed tokens with matching braces'};
    if (/[^\p{L}\p{M}\p{N} _().-]/u.test(literal) || literal.includes('..'))
      return {valid:false,reason:'Use letters, numbers, spaces, dots, parentheses, dashes or underscores'};
    if (!/[\p{L}\p{N}{]/u.test(raw)) return {valid:false,reason:'Include a name, number or token'};
    const value=raw.trim().normalize('NFC');
    if (value.length>120) return {valid:false,reason:'Enter a template of 1–120 characters'};
    return {valid:true,value};
  }

  function sanitizeSettingEntry(key, rawValue) {
    if (key==='filenameTemplate') return templateEntry(rawValue);
    if (!PORTABLE_SETTINGS_KEYS.includes(key)) return { valid: false, reason: 'unknown' };
    if (typeof rawValue === 'object' || (typeof rawValue === 'string' && !rawValue.trim()))
      return {valid:false,reason:'invalid value'};
    if (COLOR_SETTINGS.has(key)) {
      const parsed = globalThis.WeavyAppearance?.parseColor
        ? WeavyAppearance.parseColor(rawValue)
        : (/^#[0-9a-f]{6}$/i.test(String(rawValue || '').trim()) ? String(rawValue).trim().toLowerCase() : null);
      return parsed ? { valid: true, value: parsed } : { valid: false, reason: 'invalid color' };
    }
    if (BOOLEAN_SETTINGS.has(key)) {
      if (typeof rawValue !== 'boolean') return { valid: false, reason: 'expected boolean' };
      return { valid: true, value: rawValue };
    }
    if (Object.hasOwn(ENUM_SETTINGS, key)) {
      const str = typeof rawValue === 'string' ? rawValue : String(rawValue ?? '');
      return ENUM_SETTINGS[key].includes(str) ? { valid: true, value: str } : { valid: false, reason: 'unsupported choice' };
    }
    if (key === 'maxVersions') {
      if (rawValue === '' || rawValue == null || typeof rawValue === 'boolean') return { valid: false, reason: 'invalid count' };
      const num = Number(rawValue);
      if (!Number.isFinite(num) || num < 0) return { valid: false, reason: 'must be >= 0' };
      const rounded = Math.round(num);
      return { valid: true, value: rounded === 0 ? 0 : rounded };
    }
    if (key === 'defaultDockHorizontalOffset' || key === 'defaultDockVerticalOffset') {
      if (rawValue === '' || rawValue == null || typeof rawValue === 'boolean') return { valid: false, reason: 'invalid offset' };
      const num = Number(rawValue);
      return Number.isFinite(num) ? { valid: true, value: num === 0 ? 0 : num } : { valid: false, reason: 'invalid number' };
    }
    if (key === 'dockMaxWidth') {
      if (rawValue === '' || rawValue == null || typeof rawValue === 'boolean') return { valid: false, reason: 'invalid width' };
      const num = Number(rawValue);
      return Number.isFinite(num) && num >= DOCK_MAX_WIDTH_SPEC.min ? { valid: true, value: num } : { valid: false, reason: `must be >= ${DOCK_MAX_WIDTH_SPEC.min}` };
    }
    const spec = globalThis.WeavyAppearance?.FIELD_SPECS?.[key];
    if (spec) {
      if (rawValue === '' || rawValue == null || typeof rawValue === 'boolean') return { valid: false, reason: 'invalid number' };
      const num = Number(rawValue);
      if (!Number.isFinite(num)) return { valid: false, reason: 'invalid number' };
      if (num < spec.min || num > spec.max) {
        const rangeLabel = Number.isFinite(spec.max) ? `${spec.min}..${spec.max}` : `>= ${spec.min}`;
        return { valid: false, reason: `must be ${rangeLabel}` };
      }
      return { valid: true, value: num === 0 ? 0 : num };
    }
    return { valid: false, reason: 'unsupported' };
  }

  function createSnapshot({ settings: current = {}, scope = 'appearance', saveState = 'saved' } = {}) {
    const cleanScope = scope === 'settings' ? 'settings' : 'appearance';
    const allowed = cleanScope === 'appearance' ? APPEARANCE_KEYS : PORTABLE_SETTINGS_KEYS;
    const normalized = globalThis.WeavyAppearance ? WeavyAppearance.normalize({ ...settings, ...current }) : { ...settings, ...current };
    const values = {};
    const units = {};
    for (const key of allowed) {
      const check = sanitizeSettingEntry(key, normalized[key]);
      values[key] = check.valid ? check.value : settings[key];
      if (Object.hasOwn(SETTING_UNITS, key)) units[key] = SETTING_UNITS[key];
    }
    return {
      schemaVersion: 1,
      product: 'WeavyClips',
      scope: cleanScope,
      saveState: saveState === 'pending' ? 'pending' : 'saved',
      units,
      values
    };
  }

  function parseSnapshot(rawInput) {
    if (typeof rawInput === 'string' && rawInput.length > 256*1024) throw new Error('Use Import backup for large files');
    let parsed = rawInput;
    if (typeof rawInput === 'string') {
      const trimmed = rawInput.trim();
      if (!trimmed) throw new Error('Paste a JSON snapshot first');
      try { parsed = JSON.parse(trimmed); } catch { throw new Error('Invalid JSON syntax'); }
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Snapshot must be a JSON object');
    }

    if (parsed.product != null && parsed.product !== 'WeavyClips') throw new Error('Unsupported product');
    if (parsed.scope != null && !['settings','appearance'].includes(parsed.scope)) throw new Error('Unsupported scope');
    let candidateValues = parsed;
    let detectedScope = parsed.scope || 'auto';
    if (Object.hasOwn(parsed, 'values')) {
      if (parsed.schemaVersion != null && (!Number.isInteger(parsed.schemaVersion) || parsed.schemaVersion < 1 || parsed.schemaVersion > 3)) {
        throw new Error('Unsupported snapshot schema version');
      }
      if (!parsed.values || typeof parsed.values !== 'object' || Array.isArray(parsed.values)) {
        throw new Error('Snapshot "values" must be an object');
      }
      if (parsed.units != null) {
        if (typeof parsed.units !== 'object' || Array.isArray(parsed.units)) throw new Error('Snapshot "units" must be an object');
        for (const [k, u] of Object.entries(parsed.units)) {
          if (Object.hasOwn(ALLOWED_UNITS, k) && !ALLOWED_UNITS[k].includes(String(u))) {
            throw new Error(`Incompatible unit "${String(u)}" for ${k}`);
          }
        }
      }
      candidateValues = parsed.values;
      if (parsed.scope === 'appearance' || parsed.scope === 'settings') detectedScope = parsed.scope;
    } else if (parsed.settings && typeof parsed.settings === 'object' && !Array.isArray(parsed.settings)) {
      candidateValues = parsed.settings;
    }

    const values = {};
    const appliedKeys = [];
    const ignoredKeys = [];
    const invalidFields = [];
    for (const [key, rawValue] of Object.entries(candidateValues)) {
      if (!PORTABLE_SETTINGS_KEYS.includes(key)) {
        if (!POSITION_COORDS.has(key)) ignoredKeys.push(key);
        continue;
      }
      if (detectedScope === 'appearance' && !APPEARANCE_KEYS.includes(key)) {
        ignoredKeys.push(key); continue;
      }
      if (key === 'dockShadow' && parsed.units?.dockShadow === '%') {
        if (['number','string'].includes(typeof rawValue) && String(rawValue).trim() && Number.isFinite(Number(rawValue)) && Number(rawValue) >= 0) {
          values[key] = Number(rawValue) / 100 * 48;
          appliedKeys.push(key);
        } else invalidFields.push('dockShadow (invalid percentage)');
        continue;
      }
      const res = sanitizeSettingEntry(key, rawValue);
      if (res.valid) {
        values[key] = res.value;
        appliedKeys.push(key);
      } else {
        invalidFields.push(`${key} (${res.reason})`);
      }
    }

    if (invalidFields.length && !appliedKeys.length) {
      throw new Error('No valid settings: ' + invalidFields.slice(0, 3).join(', '));
    }
    if (!appliedKeys.length) {
      throw new Error('No recognized Weavy Clips settings found');
    }
    if (detectedScope === 'auto') {
      detectedScope = appliedKeys.every(k => APPEARANCE_KEYS.includes(k)) ? 'appearance' : 'settings';
    }
    return { scope: detectedScope, values, appliedKeys, ignoredKeys, invalidFields };
  }

  function buildDefaultBackup(customSettings = {}) {
    const clean = { ...settings };
    for (const key of PORTABLE_SETTINGS_KEYS) {
      if (Object.hasOwn(customSettings, key)) {
        const res = sanitizeSettingEntry(key, customSettings[key]);
        if (res.valid) clean[key] = res.value;
      }
    }
    clean.settingsSchemaVersion = 8;
    return {
      schemaVersion: 3,
      clips: [],
      settings: clean,
      appearancePresets: []
    };
  }

  globalThis.WeavyDefaults = {
    settings, migrateSettings, resolveMaxVersions,
    APPEARANCE_KEYS, PORTABLE_SETTINGS_KEYS, DOCK_MAX_WIDTH_SPEC, SETTING_UNITS,
    filenameTokens, templateEntry, sanitizeSettingEntry, createSnapshot, parseSnapshot, buildDefaultBackup
  };
})();
