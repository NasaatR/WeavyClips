// Shared by the content script and options page: one appearance model.
(() => {
  const defaults = Object.freeze({
    themeMode: 'custom', accentColor: '#ffffff', bgColor: '#1e1e1e', borderRadius: 11,
    dockButtonSize: 36, dockOpacity: 0, dockBlur: 5, dockShadow: 41, accentMode: 'normal',
    dockShadowSoftness: 18, dockShadowDirection: 90, dockShadowDistance: 3.25,
    dockBorderWidth: 1, dockBorderColor: '#ffffff', dockBorderOpacity: 6,
    settingsBgColor: '#1e1e1e', settingsPanelColor: '#2b2b2b', settingsAccentColor: '#ffffff',
    settingsPatternSpacing: 16, settingsPatternOpacity: 11, settingsPatternEnabled: true
  });
  const COLOR_KEYS = Object.freeze(['accentColor','bgColor','settingsBgColor','settingsPanelColor','settingsAccentColor','dockBorderColor']);
  const ACCENT_MODES = Object.freeze(['minimal','normal','strong']);
  const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;
  const SHORT_HEX_RE = /^#[0-9a-f]{3}$/i;
  const RGB_COMMA_RE = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i;
  const RGB_SPACE_RE = /^rgb\(\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*\)$/i;
  const HSL_COMMA_RE = /^hsl\(\s*(-?\d+(?:\.\d+)?)\s*(?:deg)?\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%\s*\)$/i;
  const HSL_SPACE_RE = /^hsl\(\s*(-?\d+(?:\.\d+)?)\s*(?:deg)?\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%\s*\)$/i;
  const FIELD_SPECS = Object.freeze({
    borderRadius:           Object.freeze({ rail: [0, 24],  min: 0,         max: Infinity, step: 1,    unit: 'px' }),
    dockButtonSize:         Object.freeze({ rail: [30, 42], min: 20,        max: Infinity,      step: 1,    unit: 'px' }),
    dockOpacity:            Object.freeze({ rail: [0, 100], min: 0,         max: Infinity,      step: 1,    unit: '%' }),
    dockBlur:               Object.freeze({ rail: [0, 24],  min: 0,         max: Infinity, step: 1,    unit: 'px' }),
    dockShadow:             Object.freeze({ rail: [0, 48],  min: 0,         max: Infinity,       step: 1,    unit: '%' }),
    dockShadowSoftness:     Object.freeze({ rail: [0, 80],  min: 0,         max: Infinity, step: 1,    unit: 'px' }),
    dockShadowDirection:    Object.freeze({ rail: [0, 360], min: -Infinity, max: Infinity, step: 1,    unit: '°' }),
    dockShadowDistance:     Object.freeze({ rail: [0, 40],  min: 0,         max: Infinity, step: 0.25, unit: 'px' }),
    dockBorderWidth:        Object.freeze({ rail: [0, 6],   min: 0,         max: Infinity, step: 0.5,  unit: 'px' }),
    dockBorderOpacity:      Object.freeze({ rail: [0, 100], min: 0,         max: Infinity,      step: 1,    unit: '%' }),
    settingsPatternSpacing: Object.freeze({ rail: [8, 64],  min: 8,         max: Infinity, step: 1,    unit: 'px' }),
    settingsPatternOpacity: Object.freeze({ rail: [0, 30],  min: 0,         max: Infinity,      step: 1,    unit: '%' })
  });
  const ranges = Object.freeze(Object.fromEntries(Object.entries(FIELD_SPECS).map(([k, spec]) => [k, spec.rail])));
  const SPEC_ENTRIES = Object.freeze(Object.entries(FIELD_SPECS));
  const rgb = hex => [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
  const toHex = (r, g, b) => '#' + [r, g, b].map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  function hslToRgb(h, s, l) {
    const hue = ((h % 360) + 360) % 360, sat = Math.max(0, Math.min(100, s)) / 100, light = Math.max(0, Math.min(100, l)) / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = light - c / 2;
    let r = 0, g = 0, b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    if (d === 0) return [0, 0, Math.round(l * 100)];
    const s = d / (1 - Math.abs(2 * l - 1));
    let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60); if (h < 0) h += 360;
    return [h, Math.round(s * 100), Math.round(l * 100)];
  }
  function hsvToRgb(h, s, v) {
    const hue = ((h % 360) + 360) % 360, sat = Math.max(0, Math.min(100, s)) / 100, val = Math.max(0, Math.min(100, v)) / 100;
    const c = val * sat, x = c * (1 - Math.abs(((hue / 60) % 2) - 1)), m = val - c;
    let r = 0, g = 0, b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
  }
  function rgbToHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const s = max === 0 ? 0 : d / max, v = max;
    let h = 0;
    if (d !== 0) {
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = Math.round(h * 60); if (h < 0) h += 360;
    }
    return [h, Math.round(s * 100), Math.round(v * 100)];
  }
  function parseColor(raw) {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    if (HEX_COLOR_RE.test(text)) return text.toLowerCase();
    if (SHORT_HEX_RE.test(text)) return ('#' + text[1] + text[1] + text[2] + text[2] + text[3] + text[3]).toLowerCase();
    const rgbMatch = text.match(RGB_COMMA_RE) || text.match(RGB_SPACE_RE);
    if (rgbMatch) {
      const nums = rgbMatch.slice(1).map(Number);
      if (nums.every(n => n >= 0 && n <= 255)) return toHex(nums[0], nums[1], nums[2]);
      return null;
    }
    const hslMatch = text.match(HSL_COMMA_RE) || text.match(HSL_SPACE_RE);
    if (hslMatch) {
      const h = Number(hslMatch[1]), s = Number(hslMatch[2]), l = Number(hslMatch[3]);
      if (Number.isFinite(h) && s >= 0 && s <= 100 && l >= 0 && l <= 100) return toHex(...hslToRgb(h, s, l));
    }
    return null;
  }
  function formatColor(hex, format = 'hex') {
    const clean = parseColor(hex) || '#ffffff';
    if (format === 'rgb') return `rgb(${rgb(clean).join(', ')})`;
    if (format === 'hsl') { const [h, s, l] = rgbToHsl(...rgb(clean)); return `hsl(${h}, ${s}%, ${l}%)`; }
    return clean;
  }
  const relativeLuminance = hex => {
    const clean = parseColor(hex) || '#1e1e1e';
    const [r,g,b] = rgb(clean).map(c => {c/=255; return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;});
    return .2126*r+.7152*g+.0722*b;
  };
  const contrastRatio = (a, b) => {
    const l1 = relativeLuminance(a), l2 = relativeLuminance(b);
    return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
  };
  const foreground = hex => relativeLuminance(hex) > .179 ? '#161616' : '#ffffff';
  // Keep the color parser lossless for legacy input. UI, presets and portable
  // settings use a single, deterministic conversion to a neutral tone.
  function neutral(value) {
    const hex = parseColor(value);
    if (!hex) return null;
    const [r,g,b] = rgb(hex);
    const n = Math.round((2126*r + 7152*g + 722*b) / 10000);
    return toHex(n,n,n);
  }
  const themes = Object.freeze({
    light: { bgColor:'#fafafa', accentColor:'#1a1a1a', dockBorderColor:'#161616',
      settingsBgColor:'#eeeeee', settingsPanelColor:'#ffffff', settingsAccentColor:'#171717' },
    dark: { bgColor:'#1e1e1e', accentColor:'#ffffff', dockBorderColor:'#ffffff',
      settingsBgColor:'#1e1e1e', settingsPanelColor:'#2b2b2b', settingsAccentColor:'#ffffff' }
  });
  const systemTheme = () => globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  function resolve(raw) {
    const s = normalize(raw);
    const mode = s.themeMode === 'system' ? (systemTheme()?.matches ? 'dark' : 'light') : s.themeMode;
    if (mode !== 'custom') Object.assign(s, themes[mode]);
    return s;
  }
  function watchTheme(callback) {
    const media = systemTheme();
    media?.addEventListener?.('change', callback);
    return () => media?.removeEventListener?.('change', callback);
  }
  function normalize(raw = {}) {
    const s = {...defaults, ...raw};
    for (const key of COLOR_KEYS) {
      const parsed = parseColor(s[key]);
      s[key] = parsed || defaults[key];
    }
    for (const [key, spec] of SPEC_ENTRIES) {
      const value = s[key] == null || s[key] === '' || typeof s[key] === 'boolean' ? NaN : Number(s[key]);
      const clamped = Number.isFinite(value) ? Math.min(spec.max, Math.max(spec.min, value)) : defaults[key];
      s[key] = clamped === 0 ? 0 : clamped;
    }
    if (!['light','dark','system','custom'].includes(s.themeMode)) s.themeMode = defaults.themeMode;
    if (!ACCENT_MODES.includes(s.accentMode)) s.accentMode = defaults.accentMode;
    s.settingsPatternEnabled = s.settingsPatternEnabled !== false;
    return s;
  }
  function apply(target, raw) {
    const s = resolve(raw), color = rgb(s.bgColor), strength = Math.min(1,s.dockShadow/48);
    const radians = (s.dockShadowDirection % 360) * Math.PI / 180;
    const offsetX = +(Math.cos(radians)*s.dockShadowDistance).toFixed(3);
    const offsetY = +(Math.sin(radians)*s.dockShadowDistance).toFixed(3);
    const values = {
      '--wc-scheme':foreground(s.bgColor)==='#ffffff'?'dark':'light',
      '--wc-accent':s.accentColor, '--wc-accent-rgb':rgb(s.accentColor).join(', '),
      '--wc-on-accent':foreground(s.accentColor), '--wc-on-bg':foreground(s.bgColor),
      '--wc-bg':s.bgColor, '--wc-surface':`rgba(${color.join(', ')}, ${Math.min(1,s.dockOpacity/100)})`,
      '--wc-radius':s.borderRadius+'px', '--wc-button-radius':Math.max(0,s.borderRadius-1)+'px',
      '--wc-btn-size':s.dockButtonSize+'px', '--wc-blur':s.dockBlur ? `blur(${s.dockBlur}px)` : 'none',
      '--wc-border-width':s.dockBorderWidth+'px',
      '--wc-border-color':`rgba(${rgb(s.dockBorderColor).join(', ')}, ${Math.min(1,s.dockBorderOpacity/100)})`,
      '--wc-shadow':s.dockShadow === 0 ? 'none' : `${offsetX}px ${offsetY}px ${s.dockShadowSoftness}px rgba(0,0,0,${.75*strength})`
    };
    for (const [key,value] of Object.entries(values)) target.style.setProperty(key,value);
    if (target.id === 'wc-dock' || target.id === 'dock-preview-box') target.dataset.accentMode = s.accentMode;
  }
  const keys = Object.freeze(Object.keys(defaults));
  const snapshot = raw => {const s=normalize(raw);return Object.fromEntries(keys.map(k=>[k,s[k]]));};
  const presets = Object.freeze([
    {id:'builtin-default',name:'Default',values:snapshot(defaults)},
    {id:'builtin-glass',name:'Glass',values:snapshot({...defaults,dockOpacity:68,dockBlur:18,dockShadow:18,dockShadowSoftness:28,dockShadowDistance:8,dockBorderOpacity:22})},
    {id:'builtin-solid',name:'Solid',values:snapshot({...defaults,dockOpacity:100,dockBlur:0,dockShadow:0,dockBorderWidth:1,dockBorderOpacity:30})},
    {id:'builtin-compact',name:'Compact',values:snapshot({...defaults,dockButtonSize:30,borderRadius:8,dockBlur:0,dockShadow:8,dockShadowSoftness:10,dockShadowDistance:2})}
  ]);
  const equal = (a,b) => {const x=normalize(a),y=normalize(b);return keys.every(k=>x[k]===y[k]);};
  const strokeIcon = path => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const icons = Object.freeze({
    save:strokeIcon('<path d="M8 5H5a2 2 0 0 0-2 2v13a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V7a2 2 0 0 0-2-2h-3M8 3h8v4H8zM12 11v6m-3-3h6"/>'),
    settings:strokeIcon('<path d="M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>'),
    download:strokeIcon('<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>'),
    copy:strokeIcon('<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v11h1"/>'),
    upload:strokeIcon('<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>'),
    update:strokeIcon('<path d="M20 6v5h-5M4 18v-5h5M4 9a8 8 0 0 1 15-1l1 3M4 13l1 3a8 8 0 0 0 15-1"/>'),
    history:strokeIcon('<path d="M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2"/>'),
    lock:strokeIcon('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0v3M12 14v3"/>'),
    unlock:strokeIcon('<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M7 10V7a5 5 0 0 1 10 0M12 14v3"/>'),
    pin:strokeIcon('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z"/>'),
    group:strokeIcon('<path d="M3 4h9l9 9-8 8-10-10z"/><circle cx="8" cy="8" r="1"/>'),
    trash:strokeIcon('<path d="M3 6h18M9 6V3h6v3m-10 0 1.5 15h11L19 6M10 10v7m4-7v7"/>'),
    rename:strokeIcon('<path d="m4 15 12-12 5 5-12 12-6 1zM13 6l5 5"/>'),
    search:strokeIcon('<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>'),
    library:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 6h14M5 12h14M5 18h14"/></svg>'});
  const glyphFont = '400 18px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", system-ui';
  const glyphOffsets = new Map();
  let glyphContext;
  // Center the painted glyph, rather than the font's baseline box. Emoji metrics
  // differ between macOS, Windows and Linux; a fixed pixel nudge cannot fit all.
  function centerGlyphs(root) {
    const glyphs = root?.querySelectorAll('.wc-glyph');
    if (!glyphs?.length) return;
    if (glyphContext === undefined) {
      try { glyphContext = document.createElement('canvas').getContext('2d'); }
      catch { glyphContext = null; }
    }
    if (!glyphContext) return;
    glyphContext.font = glyphFont;
    for (const glyph of glyphs) {
      const text = glyph.textContent;
      if (!glyphOffsets.has(text)) {
        const m = glyphContext.measureText(text);
        const offset = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent - m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 2;
        if (!Number.isFinite(offset)) continue;
        if (glyphOffsets.size >= 256) glyphOffsets.clear();
        glyphOffsets.set(text, Math.max(-6, Math.min(6, offset)));
      }
      glyph.style.setProperty('--wc-glyph-offset', glyphOffsets.get(text)+'px');
    }
  }
  const sanitizePresets = value => {
    if (!Array.isArray(value)) return [];
    const ids=new Set();
    return value.filter(p=>p && typeof p.id==='string' && p.id.startsWith('custom-') && !ids.has(p.id) && ids.add(p.id) && typeof p.name==='string' && p.name.trim()).map(p=>({id:p.id,name:p.name.trim().slice(0,60),values:snapshot(p.values||{})}));
  };
  globalThis.WeavyAppearance = Object.freeze({
    defaults, keys, COLOR_KEYS, ACCENT_MODES, FIELD_SPECS, ranges,
    normalize, resolve, watchTheme, neutral, apply, foreground, relativeLuminance, contrastRatio, rgb, toHex, parseColor, formatColor,
    rgbToHsl, hslToRgb, rgbToHsv, hsvToRgb,
    snapshot, presets, equal, sanitizePresets, icons, centerGlyphs
  });
})();
