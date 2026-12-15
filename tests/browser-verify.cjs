// Live headless Chrome / Edge CDP verification against served WeavyClips UI pages.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// Branded Google Chrome 137+ disables --load-extension; locate unbranded Playwright Chromium.
function findPlaywrightChromium() {
  const explicit = [process.env.PLAYWRIGHT_CHROMIUM_PATH, process.env.CHROMIUM_PATH].filter(Boolean);
  for (const p of explicit) {
    if (fs.existsSync(p)) return p;
  }
  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0'
      ? process.env.PLAYWRIGHT_BROWSERS_PATH
      : null,
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright')
      : null,
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  ].filter(Boolean);
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    const revisions = fs.readdirSync(root)
      .filter(name => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.slice(9)) - Number(a.slice(9)));
    for (const rev of revisions) {
      const candidates = [
        path.join(root, rev, 'chrome-win64', 'chrome.exe'),
        path.join(root, rev, 'chrome-win', 'chrome.exe'),
        path.join(root, rev, 'chrome-linux64', 'chrome'),
        path.join(root, rev, 'chrome-linux', 'chrome'),
        path.join(root, rev, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'),
        path.join(root, rev, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium')
      ];
      for (const bin of candidates) {
        if (fs.existsSync(bin)) return bin;
      }
    }
  }
  for (const bin of ['/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

const PNG_1X1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function buildWeavyHostHtml() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Weavy Canvas Mock</title>
  <link rel="stylesheet" href="/content.css">
  <link rel="stylesheet" href="/appearance.css">
  <link rel="stylesheet" href="/ui.css">
  <style>
    html, body { margin: 0; padding: 0; height: 100%; background: #141414; color: #ededed; font: 14px/1.4 system-ui; }
    main { width: 100%; min-height: 100vh; padding: 24px; box-sizing: border-box; }
  </style>
</head>
<body>
  <main tabindex="0"><h1>Weavy Mock Canvas</h1></main>
  <script src="/appearance.js"></script>
  <script src="/factory.js"></script>
  <script src="/clips.js"></script>
  <script src="/backup.js"></script>
  <script src="/transfer.js"></script>
  <script src="/ui.js"></script>
  <script src="/content.js"></script>
</body>
</html>`;
}

// Load the exact MV3 entry point in a native web service worker with
// deterministic stand-ins for extension-only storage and messaging APIs.
function workerFixture() {
  let receive;
  const db={clips:[],clipsRevision:5,settings:{settingsSchemaVersion:8},factorySeedVersion:1};
  const chromeApi={
    runtime:{id:'local',onMessage:{addListener:fn=>{receive=fn;}},onInstalled:{addListener(){}}},
    storage:{local:{
      getKeys:async()=>Object.keys(db),
      get:async keys=>structuredClone(Object.fromEntries([].concat(keys)
        .filter(key=>Object.hasOwn(db,key)).map(key=>[key,db[key]]))),
      set:async changes=>{Object.assign(db,structuredClone(changes));}
    }}
  };
  Object.defineProperty(self,'chrome',{value:chromeApi,configurable:true});
  importScripts('background.js');
  const send=message=>new Promise(resolve=>{
    if(!receive(message,{id:'local',frameId:0,url:'chrome-extension://local/popup.html'},resolve))
      resolve({success:false});
  });
  self.addEventListener('message',e=>e.waitUntil((async()=>{
    try {
      const responses=await Promise.all(e.data.map(send));
      e.ports[0].postMessage({responses,db,noDocument:typeof document==='undefined'});
    } catch (error) {e.ports[0].postMessage({error:error.message});}
  })()));
}


function buildChromePreloadScript(initialClips, initialSettings) {
  return `(() => {
    const INIT_CLIPS = ${JSON.stringify(initialClips)};
    const INIT_SETTINGS = ${JSON.stringify(initialSettings)};
    const STORAGE_KEY = '__wc_test_store_v1__';
    const CLIPBOARD_KEY = '__wc_test_clipboard_v1__';

    function loadStore() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) return JSON.parse(raw);
      } catch {}
      const init = {
        clips: JSON.parse(JSON.stringify(INIT_CLIPS)),
        clipsRevision: 1,
        settings: JSON.parse(JSON.stringify(INIT_SETTINGS)),
        appearancePresets: [],
        customDefaults: null,
        dockPositions: {},
        iconCounters: { jsonIdx: 0, textIdx: 0, imageIdx: 0 },
        helpLanguage: 'auto',
        factorySeedVersion: 1
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(init));
      return init;
    }
    function saveStore(store) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    }

    const changeListeners = [];
    const messageListeners = [];

    function emitChanges(changes) {
      for (const fn of changeListeners) {
        try { fn(JSON.parse(JSON.stringify(changes)), 'local'); } catch {}
      }
    }

    async function handleBgMessage(msg) {
      if (!msg || typeof msg !== 'object') return { success: false, error: 'Invalid message' };
      const store = loadStore();
      if (msg.action === 'initializeDefaults') {
        if (!store.settings) store.settings = JSON.parse(JSON.stringify(INIT_SETTINGS));
        saveStore(store);
        return { success: true };
      }
      if (msg.action === 'patchSettings') {
        const patch = msg.patch || {};
        if (typeof patch !== 'object' || Array.isArray(patch)) return { success: false, error: 'Invalid patch' };
        const safe = {};
        for (const [k, v] of Object.entries(patch)) {
          if (k !== '__proto__' && k !== 'constructor' && k !== 'prototype') safe[k] = v;
        }
        const prev = JSON.parse(JSON.stringify(store.settings || {}));
        const rev = (Number(prev._revision) || 0) + 1;
        store.settings = { ...prev, ...safe, _revision: rev };
        saveStore(store);
        emitChanges({ settings: { oldValue: prev, newValue: store.settings } });
        return { success: true, revision: rev };
      }
      if (msg.action === 'captureClips') {
        const {values,reply}=WeavyClips.planCapture(store,msg.items);
        if(values) await chrome.storage.local.set(values);
        return {success:true,...reply};
      }
      if (msg.action === 'clearCaptureHistory') {
        const captureHistory=WeavyClips.clearHistory(store,msg);
        await chrome.storage.local.set({captureHistory});
        return {success:true,captureHistory};
      }
      if (msg.action === 'reserveDownloadNumber') {
        const number=WeavyTransfer.nextNumber(store.downloadCounter);
        await chrome.storage.local.set({downloadCounter:number});
        return {success:true,number};
      }
      if (msg.action === 'patchClips') {
        const prev = JSON.parse(JSON.stringify(store.clips || []));
        const prevRev = Number(store.clipsRevision) || 0;
        const next = globalThis.WeavyClips ? globalThis.WeavyClips.apply(prev, msg.operations || []) : prev;
        const rev = prevRev + 1;
        store.clips = next;
        store.clipsRevision = rev;
        saveStore(store);
        emitChanges({
          clips: { oldValue: prev, newValue: next },
          clipsRevision: { oldValue: prevRev, newValue: rev }
        });
        return { success: true, revision: rev };
      }
      if (msg.action === 'presetMutation') {
        const prev = JSON.parse(JSON.stringify(store.appearancePresets || []));
        let presets = globalThis.WeavyAppearance ? globalThis.WeavyAppearance.sanitizePresets(prev) : prev;
        if (msg.operation === 'delete') presets = presets.filter(p => p.id !== msg.id);
        else if (msg.operation === 'create') {
          const item = { id: 'custom-' + crypto.randomUUID(), name: String(msg.name || '').trim().slice(0, 60), values: msg.values || {} };
          presets.push(item);
          store.appearancePresets = presets;
          saveStore(store);
          emitChanges({ appearancePresets: { oldValue: prev, newValue: presets } });
          return { success: true, presets, selectedId: item.id };
        } else if (msg.operation === 'update') {
          const idx = presets.findIndex(p => p.id === msg.id);
          if (idx < 0) return { success: false, error: 'Missing preset' };
          presets[idx] = { id: msg.id, name: String(msg.name || '').trim().slice(0, 60), values: msg.values || {} };
          store.appearancePresets = presets;
          saveStore(store);
          emitChanges({ appearancePresets: { oldValue: prev, newValue: presets } });
          return { success: true, presets, selectedId: msg.id };
        }
        store.appearancePresets = presets;
        saveStore(store);
        emitChanges({ appearancePresets: { oldValue: prev, newValue: presets } });
        return { success: true, presets };
      }
      if (msg.action === 'setCustomDefaults') {
        const prev = store.customDefaults || null;
        const parsed = globalThis.WeavyDefaults ? globalThis.WeavyDefaults.parseSnapshot({ values: msg.values || {} }) : { values: msg.values || {} };
        const next = { ...(prev || {}), ...parsed.values };
        store.customDefaults = next;
        saveStore(store);
        emitChanges({ customDefaults: { oldValue: prev, newValue: next } });
        return { success: true, customDefaults: next };
      }
      if (msg.action === 'clearCustomDefaults') {
        const prev = store.customDefaults || null;
        store.customDefaults = null;
        saveStore(store);
        emitChanges({ customDefaults: { oldValue: prev, newValue: null } });
        return { success: true };
      }
      if (msg.action === 'applyFactoryDefaults' || msg.action === 'importBackup') {
        return { success: true, added: 0, skipped: 0 };
      }
      if (msg.action === 'openOptions') {
        window.__wcOptionsOpenCalls = (window.__wcOptionsOpenCalls || 0) + 1;
        return { success: true };
      }
      if (msg.action === 'applyDefaultDockAll') {
        return { success: true, tabs: 1, immediate: 1 };
      }
      return { success: true };
    }

    const manifest = JSON.parse(${JSON.stringify(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'))});

    globalThis.chrome = {
      i18n: {
        getUILanguage: () => 'en'
      },
      storage: {
        local: {
          get(keys, cb) {
            const store = loadStore();
            const list = keys == null ? Object.keys(store) : Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
            const out = {};
            for (const k of list) {
              if (Object.hasOwn(store, k)) out[k] = JSON.parse(JSON.stringify(store[k]));
              else if (keys && typeof keys === 'object' && !Array.isArray(keys)) out[k] = keys[k];
            }
            if (typeof cb === 'function') { queueMicrotask(() => cb(out)); return undefined; }
            return Promise.resolve(out);
          },
          set(values, cb) {
            const store = loadStore();
            const changes = {};
            for (const [k, v] of Object.entries(values || {})) {
              changes[k] = { oldValue: store[k] ?? null, newValue: v };
              store[k] = JSON.parse(JSON.stringify(v));
            }
            saveStore(store);
            emitChanges(changes);
            if (typeof cb === 'function') { queueMicrotask(() => cb()); return undefined; }
            return Promise.resolve();
          },
          remove(keys, cb) {
            const store = loadStore();
            const arr = Array.isArray(keys) ? keys : [keys];
            for (const k of arr) delete store[k];
            saveStore(store);
            if (typeof cb === 'function') { queueMicrotask(() => cb()); return undefined; }
            return Promise.resolve();
          },
          getBytesInUse(_keys, cb) {
            const bytes = new Blob([localStorage.getItem(STORAGE_KEY) || '{}']).size;
            if (typeof cb === 'function') { queueMicrotask(() => cb(bytes)); return undefined; }
            return Promise.resolve(bytes);
          }
        },
        onChanged: {
          addListener(fn) { changeListeners.push(fn); },
          removeListener(fn) { const i = changeListeners.indexOf(fn); if (i >= 0) changeListeners.splice(i, 1); }
        }
      },
      runtime: {
        id: 'wc-cdp-test',
        lastError: null,
        getManifest: () => manifest,
        getURL: p => '/' + String(p || '').replace(/^\\//, ''),
        onMessage: {
          addListener(fn) { messageListeners.push(fn); },
          removeListener(fn) { const i = messageListeners.indexOf(fn); if (i >= 0) messageListeners.splice(i, 1); }
        },
        sendMessage(msg, cb) {
          const p = handleBgMessage(msg);
          if (typeof cb === 'function') { p.then(res => cb(res)); return undefined; }
          return p;
        }
      },
      tabs: {
        query(_queryInfo, cb) {
          const tabs = [{ id: 1, active: true, url: 'https://app.weavy.ai/flow/demo' }];
          if (typeof cb === 'function') { queueMicrotask(() => cb(tabs)); return undefined; }
          return Promise.resolve(tabs);
        },
        sendMessage(_tabId, msg, cb) {
          const res = msg?.action === 'getDockGeometry'
            ? { rect: { left: 400, top: 820, width: 320, height: 54 }, viewport: { width: innerWidth, height: innerHeight } }
            : msg?.action === 'getRuntimeDiagnostics'
              ? { capture: { ok: true, method: 'synthetic_ctrlc', verified: true, copyEventSeen: true, nativeTypes: ['text/plain'] }, projectKey: 'https://app.weavy.ai/flow/demo' }
              : { success: true };
          if (typeof cb === 'function') { queueMicrotask(() => cb(res)); return undefined; }
          return Promise.resolve(res);
        }
      }
    };

    try {
      const clipShim = {
        writeText: async text => { localStorage.setItem(CLIPBOARD_KEY, String(text ?? '')); },
        readText: async () => localStorage.getItem(CLIPBOARD_KEY) || '',
        write: async () => {},
        read: async () => []
      };
      Object.defineProperty(navigator, 'clipboard', { value: clipShim, configurable: true });
    } catch {}
  })();`;
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    let pathname = decodeURIComponent(reqUrl.pathname);
    if (pathname === '/') pathname = '/options.html';
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (pathname === '/worker-fixture.js') {
      res.writeHead(200, { 'Content-Type': MIME['.js'] });
      res.end('('+workerFixture.toString()+')();');
      return;
    }
    if (pathname === '/weavy.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(buildWeavyHostHtml());
      return;
    }
    const target = path.resolve(ROOT, '.' + pathname);
    if (!target.startsWith(ROOT) || !fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(target).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchChrome(browserPath, userDataDir, extraArgs = []) {
  const args = [
    '--headless=new',
    '--lang=en-US',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    ...extraArgs,
    'about:blank'
  ];
  if (process.platform === 'linux' && process.env.CI) args.splice(1, 0, '--no-sandbox');
  const proc = spawn(browserPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const wsUrl = await new Promise((resolve, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('Timed out waiting for Chrome DevTools WS URL:\n' + buffer)), 60000);
    const onData = chunk => {
      buffer += chunk.toString();
      const match = buffer.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        proc.stdout.off('data', onData);
        proc.stderr.off('data', onData);
        resolve(match[1]);
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.once('exit', code => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}):\n${buffer}`));
    });
  });
  return { proc, wsUrl };
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.events = new Map();
    ws.addEventListener('close', () => {
      for (const entry of this.pending.values()) entry.reject(new Error('CDP disconnected'));
      this.pending.clear();
    });
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id) {
        const entry = this.pending.get(msg.id);
        if (!entry) return;
        this.pending.delete(msg.id);
        if (msg.error) entry.reject(new Error(`${msg.error.message} (${msg.error.code})`));
        else entry.resolve(msg.result);
      } else if (msg.method) {
        const handlers = this.events.get(msg.method);
        if (handlers) for (const fn of handlers) fn(msg.params);
      }
    });
  }
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', reject, { once: true });
    });
    return new CDP(ws);
  }
  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, new Set());
    this.events.get(method).add(fn);
  }
  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer=setTimeout(()=>{
        this.pending.delete(id);
        reject(new Error('CDP timeout: '+method+' #'+id));
      },90000);
      this.pending.set(id, {
        resolve:value=>{clearTimeout(timer);resolve(value);},
        reject:error=>{clearTimeout(timer);reject(error);}
      });
      this.ws.send(JSON.stringify(payload));
    });
  }
  close() {
    this.ws.close();
  }
}

async function run() {
  const browserPath = findBrowser();
  if (!browserPath) {
    throw new Error('Chrome/Edge binary missing. Set CHROME_PATH.');
  }

  const server = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-cdp-'));
  let proc = null;
  let cdp = null;

  const sampleClips = [
    { id: 'c1', name: 'Hero Cinematic Prompt — Golden Hour 21:9', type: 'text', content: 'Wide anamorphic 21:9 frame, golden hour rim light', icon: '📝', group: 'Prompts', pinned: true, locked: false, createdAt: Date.now() - 86400000, updatedAt: Date.now() - 10000, usageCount: 14, sortOrder: 0, versions: [{ id: 'v1', type: 'text', content: 'Old draft prompt', savedAt: Date.now() - 50000 }] },
    { id: 'c2', name: 'Flux Upscale Subgraph v4', type: 'json', content: '{"nodes":[{"id":1,"type":"Upscale"}],"links":[]}', icon: '📦', group: 'Subgraphs', pinned: true, locked: true, createdAt: Date.now() - 50000, updatedAt: Date.now() - 5000, usageCount: 8, sortOrder: 1, versions: [] },
    { id: 'c3', name: 'Color Palette Reference Frame', type: 'image', content: PNG_1X1, icon: '🖼', group: 'Refs', pinned: true, locked: false, createdAt: Date.now() - 40000, updatedAt: Date.now() - 3000, usageCount: 3, sortOrder: 2, versions: [] },
    { id: 'c4', name: 'Negative Prompt Cleanup', type: 'text', content: 'blurry, lowres, watermark', icon: '💬', group: 'Prompts', pinned: false, locked: false, createdAt: Date.now() - 30000, updatedAt: Date.now() - 2000, usageCount: 1, sortOrder: 3, versions: [] },
    { id: 'c5', name: 'VeryLongUnbrokenClipIdentifierWithoutSpaces_2026_11_30_Final_Render_Pass_v12.json', type: 'json', content: '{"ok":true}', icon: '⚡', group: 'Subgraphs', pinned: true, locked: false, createdAt: Date.now() - 20000, updatedAt: Date.now() - 1000, usageCount: 22, sortOrder: 4, versions: [] }
  ];
  const defaultSettings = {
    settingsSchemaVersion: 8,
    accentColor: '#ffffff', bgColor: '#1e1e1e', borderRadius: 11,
    dockButtonSize: 36, dockOpacity: 0, dockBlur: 5, dockShadow: 41, accentMode: 'normal',
    dockShadowSoftness: 18, dockShadowDirection: 90, dockShadowDistance: 3.25,
    dockBorderWidth: 1, dockBorderColor: '#ffffff', dockBorderOpacity: 6,
    settingsBgColor: '#1e1e1e', settingsPanelColor: '#2b2b2b', settingsAccentColor: '#ffffff',
    settingsPatternSpacing: 16, settingsPatternOpacity: 11, settingsPatternEnabled: true,
    pasteMethod: 'datatransfer', captureSelectionBeforeSave: true, captureSelectionMethod: 'synthetic_ctrlc',
    verifySelectionCopy: true, smartAllowDebugger: false, duplicateBehavior: 'warn', maxVersions: 25,
    restoreClipboardAfterDebuggerPaste: false, quickPasteEnabled: false,
    defaultDockHorizontalAnchor: 'center', defaultDockHorizontalOffset: 140,
    defaultDockVerticalAnchor: 'bottom', defaultDockVerticalOffset: 11,
    dockOverflowMode: 'unlimited', dockMaxWidth: 900, clampDock: true, snapDock: false,
    perProjectPosition: true, showDragGuides: true, showDeleteConfirm: false,
    siteMode: 'weavy_only', dockAutoHide: false,
    dockLeft: 'calc(50% + 140px)', dockRight: 'auto', dockTop: 'auto', dockBottom: '11px',
    settingsOpenMode: 'tab'
  };

  try {
    const launched = await launchChrome(browserPath, userDataDir);
    proc = launched.proc;
    cdp = await CDP.connect(launched.wsUrl);
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

    const consoleErrors = [];
    const consoleWarnings = [];
    const pageErrors = [];
    const browserLogs = [];
    const versionInfo = await cdp.send('Browser.getVersion');
    cdp.on('Runtime.consoleAPICalled', params => {
      const text = params.args.map(a => a.value ?? a.description ?? '').join(' ');
      if (params.type === 'error') consoleErrors.push(text);
      else if (params.type === 'warning') consoleWarnings.push(text);
    });
    cdp.on('Runtime.exceptionThrown', params => {
      const ex = params.exceptionDetails;
      pageErrors.push(ex?.exception?.description || ex?.text || 'Uncaught exception');
    });
    cdp.on('Log.entryAdded', params => {
      const entry = params.entry;
      if (entry && (entry.level === 'error' || entry.level === 'warning')) {
        browserLogs.push(`${entry.source}:${entry.level} ${entry.text} (${entry.url || ''})`);
      }
    });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('DOM.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: buildChromePreloadScript(sampleClips, defaultSettings)
    }, sessionId);

    const evalJs = async expr => {
      const res = await cdp.send('Runtime.evaluate', {
        expression: expr,
        awaitPromise: true,
        returnByValue: true
      }, sessionId);
      if (res.exceptionDetails) {
        throw new Error('Eval error: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
      }
      return res.result?.value;
    };

    const waitMs = ms => new Promise(r => setTimeout(r, ms));
    const navigate = async (urlPath, width, height) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: width <= 420
      }, sessionId);
      const loadDone = new Promise(resolve => {
        const handler = () => { cdp.events.get('Page.loadEventFired')?.delete(handler); resolve(); };
        cdp.on('Page.loadEventFired', handler);
      });
      await cdp.send('Page.navigate', { url: baseUrl + urlPath }, sessionId);
      await loadDone;
      await waitMs(180);
    };

    const setViewport = async (width, height) => {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width, height, deviceScaleFactor: 1, mobile: width <= 420
      }, sessionId);
      await waitMs(160);
    };

    const checkOverflow = async label => {
      const info = await evalJs(`(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const offenders = [];
        const vw = window.innerWidth;
        for (const el of document.querySelectorAll('body *')) {
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue;
          if (r.right > vw + 1 || r.left < -1) {
            if (!el.closest('#settings-nav') && !el.closest('#wc-clips-row') && !el.closest('.wc-virtual-list')) {
              offenders.push({ tag: el.tagName, id: el.id, cls: el.className, left: Math.round(r.left), right: Math.round(r.right), vw });
            }
          }
        }
        return { scrollWidth: docEl.scrollWidth, innerWidth: vw, bodyScrollWidth: body.scrollWidth, offenders: offenders.slice(0, 8) };
      })()`);
      assert.ok(info.scrollWidth <= info.innerWidth, `${label}: horizontal overflow scrollWidth=${info.scrollWidth} > innerWidth=${info.innerWidth}; offenders=${JSON.stringify(info.offenders)}`);
      if (info.offenders.length) {
        console.log(`WARN ${label} right/left bounds:`, JSON.stringify(info.offenders));
      }
    };

    const dispatchMouseClick = async (x, y, { button = 'left', clickCount = 1 } = {}) => {
      const buttons = button === 'right' ? 2 : 1;
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount }, sessionId);
    };

    const dispatchDblClick = async (x, y) => {
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 2 }, sessionId);
      await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 2 }, sessionId);
      await evalJs(`(() => {
        const el = document.elementFromPoint(${x}, ${y});
        if (el) el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: ${x}, clientY: ${y} }));
      })()`);
    };

    const dispatchKey = async (key, code, modifiers = 0, windowsVirtualKeyCode = 0) => {
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers, windowsVirtualKeyCode }, sessionId);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers, windowsVirtualKeyCode }, sessionId);
    };

    let checks = 0;
    const pass = msg => { checks++; console.log('PASS ' + msg); };

    // 1. Settings page across Dark theme & all viewports (1440, 800x600 MV3 popup/sidepanel, 390, 320)
    await navigate('/options.html', 1440, 900);
    for (const [w, h, label] of [
      [1440, 900, 'options dark 1440x900'],
      [800, 600, 'options dark 800x600 MV3 bounds'],
      [390, 844, 'options dark 390x844'],
      [320, 568, 'options dark 320x568']
    ]) {
      await setViewport(w, h);
      await checkOverflow(label);
      pass(label + ' zero overflow');
    }

    // 2. Test dblclick slider reset on real Chromium slider + verify numeric input dblclick does NOT reset
    await setViewport(1440, 900);
    const sliderRect = await evalJs(`(() => {
      const s = document.getElementById('border-radius');
      s.scrollIntoView({ block: 'center' });
      s.value = '22';
      s.dispatchEvent(new Event('input', { bubbles: true }));
      s.dispatchEvent(new Event('change', { bubbles: true }));
      const r = s.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, numVal: document.getElementById('border-radius-num').value, cssRadius: document.getElementById('dock-preview-box').style.getPropertyValue('--wc-radius') };
    })()`);
    assert.equal(sliderRect.numVal, '22');
    assert.equal(sliderRect.cssRadius, '22px');
    await dispatchDblClick(sliderRect.x, sliderRect.y);
    await waitMs(100);
    const afterDbl = await evalJs(`({
      sliderVal: document.getElementById('border-radius').value,
      numVal: document.getElementById('border-radius-num').value,
      cssRadius: document.getElementById('dock-preview-box').style.getPropertyValue('--wc-radius')
    })`);
    assert.equal(afterDbl.sliderVal, '11');
    assert.equal(afterDbl.numVal, '11');
    assert.equal(afterDbl.cssRadius, '11px');
    pass('real Chromium slider dblclick resets borderRadius to 11px');

    const numRect = await evalJs(`(() => {
      const s = document.getElementById('border-radius');
      s.value = '20';
      s.dispatchEvent(new Event('input', { bubbles: true }));
      const n = document.getElementById('border-radius-num');
      const r = n.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await dispatchDblClick(numRect.x, numRect.y);
    await waitMs(80);
    assert.equal(await evalJs(`document.getElementById('border-radius-num').value`), '20');
    pass('real Chromium numeric input dblclick preserves value (20)');

    // 3. Open Color Picker Popover at 1440px and 320px, interact with SV pad, Hue, HSL switch, LIFO Escape
    for (const [w, h, label] of [[1440, 900, '1440px'], [320, 568, '320px']]) {
      await setViewport(w, h);
      const popBounds = await evalJs(`(() => {
        const btn = document.querySelector('[data-color-trigger="settingsAccentColor"]');
        btn.scrollIntoView({ block: 'center' });
        btn.click();
        const p = document.getElementById('wc-color-popover');
        const r = p.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight, expanded: btn.getAttribute('aria-expanded') };
      })()`);
      assert.equal(popBounds.expanded, 'true');
      assert.ok(popBounds.left >= 0 && popBounds.right <= popBounds.vw + 1 && popBounds.top >= 0 && popBounds.bottom <= popBounds.vh + 1, `Color popover out of bounds at ${label}: ${JSON.stringify(popBounds)}`);
      await checkOverflow(`color popover open at ${label}`);

      // Test Hue slider stability on neutral color before SV drag + LIFO Escape
      const hueHold = await evalJs(`(() => {
        const hue = document.querySelector('#wc-color-popover .color-hue-slider');
        hue.value = '220';
        hue.dispatchEvent(new Event('input', { bubbles: true }));
        return { val: hue.value, padBg: document.querySelector('#wc-color-popover .color-sv-pad').style.backgroundColor };
      })()`);
      assert.equal(hueHold.val, '220', `Hue snapped back at ${label}: ${JSON.stringify(hueHold)}`);

      // Test SV pad click + LIFO Escape
      const padBox = await evalJs(`(() => {
        const r = document.querySelector('#wc-color-popover .color-sv-pad').getBoundingClientRect();
        return { x: r.left + r.width * 0.7, y: r.top + r.height * 0.3 };
      })()`);
      await dispatchMouseClick(padBox.x, padBox.y);
      await waitMs(50);
      await evalJs(`(() => {
        const inp = document.querySelector('#wc-color-popover .color-popover-input');
        inp.focus();
        inp.value = 'not-valid';
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);
      const lifo1 = await evalJs(`({ stillOpen: !!document.getElementById('wc-color-popover'), invalid: document.querySelector('#wc-color-popover .color-popover-input')?.classList.contains('invalid') })`);
      assert.equal(lifo1.stillOpen, true);
      assert.equal(lifo1.invalid, false);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);
      const lifo2 = await evalJs(`({ closed: !document.getElementById('wc-color-popover'), activeAttr: document.activeElement?.getAttribute('data-color-trigger') })`);
      assert.equal(lifo2.closed, true);
      assert.equal(lifo2.activeAttr, 'settingsAccentColor');
      pass(`color popover SV drag, bounds & LIFO Escape verified at ${label}`);
    }

    // 4. Copy / Paste Settings JSON + Pre-flight Diff + Switch to Light Theme & verify Light Theme across all viewports
    await setViewport(1440, 900);
    await evalJs(`document.getElementById('copy-settings-btn').click()`);
    await waitMs(80);
    const copiedText = await evalJs(`navigator.clipboard.readText()`);
    const copiedObj = JSON.parse(copiedText);
    assert.equal(copiedObj.product, 'WeavyClips');
    assert.equal(copiedObj.schemaVersion, 1);
    pass('Copy settings produces valid schemaVersion 1 WeavyClips JSON');

    await evalJs(`document.getElementById('paste-settings-btn').click()`);
    await waitMs(80);
    const snapJson = JSON.stringify({
      schemaVersion: 1,
      product: 'WeavyClips',
      scope: 'settings',
      values: {
        borderRadius: 16,
        dockBlur: 12,
        bgColor: '#f5f5f5',
        accentColor: '#161616',
        settingsBgColor: '#ffffff',
        settingsPanelColor: '#efefef',
        settingsAccentColor: '#161616'
      }
    });
    const diffCheck = await evalJs(`(() => {
      const ta = document.getElementById('wc-snap-textarea');
      ta.value = ${JSON.stringify(snapJson)};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const glyphs = [...document.querySelectorAll('#wc-snap-sample .wc-sample-dock > .wc-glyph')];
      const g0 = glyphs[0] ? getComputedStyle(glyphs[0]) : null;
      const r0 = glyphs[0] ? glyphs[0].getBoundingClientRect() : null;
      return {
        rows: document.querySelectorAll('#wc-snap-diff .wc-snap-diff-row').length,
        applyDisabled: document.getElementById('wc-snap-apply').disabled,
        sampleGlyphs: glyphs.length,
        firstGlyphW: r0 ? Math.round(r0.width) : 0,
        firstGlyphBg: g0 ? g0.backgroundColor : '',
        firstGlyphPadTop: g0 ? g0.paddingTop : ''
      };
    })()`);
    assert.equal(diffCheck.rows, 7);
    assert.equal(diffCheck.applyDisabled, false);
    assert.equal(diffCheck.sampleGlyphs, 2);
    assert.ok(diffCheck.firstGlyphW >= 20, `Import sample dock glyph width collapsed: ${JSON.stringify(diffCheck)}`);
    assert.notEqual(diffCheck.firstGlyphBg, 'rgba(0, 0, 0, 0)', 'Import sample dock primary glyph must apply accent background');
    assert.equal(diffCheck.firstGlyphPadTop, '0px', 'Import sample dock glyph must use padding:0 to avoid border-box clipping');
    await evalJs(`document.getElementById('wc-snap-apply').click()`);
    await waitMs(120);
    const themeState = await evalJs(`({ colorScheme: document.documentElement.style.colorScheme, pageBg: getComputedStyle(document.documentElement).getPropertyValue('--page-bg').trim(), radius: document.getElementById('border-radius-num').value })`);
    assert.equal(themeState.colorScheme, 'light');
    assert.equal(themeState.radius, '16');
    pass('Paste Settings JSON pre-flight diff & Apply switches to Light theme');

    for (const [w, h, label] of [
      [1440, 900, 'options light 1440x900'],
      [800, 600, 'options light 800x600 MV3 bounds'],
      [390, 844, 'options light 390x844'],
      [320, 568, 'options light 320x568']
    ]) {
      await setViewport(w, h);
      await checkOverflow(label);
      pass(label + ' zero overflow');
    }

    // 5. Open Command Palette (Alt+K), Clip Inspector, Icon Picker, History Modal in Light & Dark at 320px & 1440px
    for (const [w, h, label] of [[1440, 900, '1440px'], [390, 844, '390px'], [320, 568, '320px'], [800, 600, '800x600']]) {
      await setViewport(w, h);
      await dispatchKey('k', 'KeyK', 1, 75); // Alt+K
      await waitMs(100);
      const palState = await evalJs(`(() => {
        const pal = document.getElementById('wc-command-palette');
        if (!pal) return null;
        const r = pal.getBoundingClientRect();
        return { open: pal.open, left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight, scrollW: pal.scrollWidth, clientW: pal.clientWidth };
      })()`);
      assert.ok(palState && palState.open, `Command palette failed to open at ${label}`);
      assert.ok(palState.left >= 0 && palState.right <= palState.vw + 1, `Command palette overflows horizontally at ${label}: ${JSON.stringify(palState)}`);
      assert.ok(palState.scrollW <= palState.clientW + 1, `Command palette internal horizontal overflow at ${label}: ${JSON.stringify(palState)}`);
      await evalJs(`document.querySelector('#wc-command-palette [data-palette-filter="json"]').click()`);
      await waitMs(60);
      await dispatchKey('k', 'KeyK', 1, 75); // toggle closed via Alt+K
      await waitMs(60);
      assert.equal(await evalJs(`!document.getElementById('wc-command-palette')`), true);

      // Clips Manager: New Clip dialog, Inspector, Icon Picker, History
      await evalJs(`document.getElementById('new-clip-btn').click()`);
      await waitMs(70);
      const newClipBounds = await evalJs(`(() => {
        const d = document.getElementById('wc-new-clip-dialog');
        const r = d.getBoundingClientRect();
        return { open: d.open, left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight, scrollW: d.scrollWidth, clientW: d.clientWidth };
      })()`);
      assert.ok(newClipBounds.open && newClipBounds.left >= 0 && newClipBounds.right <= newClipBounds.vw + 1 && newClipBounds.scrollW <= newClipBounds.clientW + 1, `New Clip dialog overflow at ${label}: ${JSON.stringify(newClipBounds)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);

      await evalJs(`document.getElementById('clips-section').scrollIntoView()`);
      await waitMs(120);
      const clipRowBounds = await evalJs(`(() => {
        const vrow = document.querySelector('#clips-list .wc-virtual-row');
        const row = vrow?.querySelector('.clip-item');
        if (!vrow || !row) return null;
        const vr = vrow.getBoundingClientRect();
        const rr = row.getBoundingClientRect();
        const clipped = [...row.querySelectorAll('.clip-actions button')].filter(b => {
          const br = b.getBoundingClientRect();
          return br.right > rr.right + 1 || br.bottom > vr.bottom + 1 || br.top < vr.top - 1;
        }).length;
        return { clipped, rowRight: rr.right, vrowBottom: vr.bottom, vw: innerWidth };
      })()`);
      assert.ok(clipRowBounds && clipRowBounds.clipped === 0, `Clip row actions clipped at ${label}: ${JSON.stringify(clipRowBounds)}`);

      await evalJs(`document.querySelector('#clips-list [data-action="inspect"]').click()`);
      await waitMs(80);
      const inspBounds = await evalJs(`(() => {
        const d = document.getElementById('wc-clip-inspector');
        const r = d.getBoundingClientRect();
        return { open: d.open, left: r.left, right: r.right, vw: innerWidth, scrollW: d.scrollWidth, clientW: d.clientWidth };
      })()`);
      assert.ok(inspBounds.open && inspBounds.left >= 0 && inspBounds.right <= inspBounds.vw + 1 && inspBounds.scrollW <= inspBounds.clientW + 1, `Clip Inspector overflow at ${label}: ${JSON.stringify(inspBounds)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(60);

      await evalJs(`document.querySelector('#clips-list [data-icon-for]').click()`);
      await waitMs(80);
      const iconPopBounds = await evalJs(`(() => {
        const p = document.getElementById('icon-picker');
        const r = p.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight };
      })()`);
      assert.ok(iconPopBounds.left >= 0 && iconPopBounds.right <= iconPopBounds.vw + 1 && iconPopBounds.top >= 0 && iconPopBounds.bottom <= iconPopBounds.vh + 1, `Icon picker out of bounds at ${label}: ${JSON.stringify(iconPopBounds)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(60);

      await evalJs(`document.querySelector('#clips-list [data-action="history"]').click()`);
      await waitMs(80);
      const histState = await evalJs(`(() => {
        const m = document.querySelector('#clip-history-overlay .history-modal');
        const r = m.getBoundingClientRect();
        return { inert: document.querySelector('.container').inert, left: r.left, right: r.right, vw: innerWidth, scrollW: m.scrollWidth, clientW: m.clientWidth };
      })()`);
      assert.equal(histState.inert, true);
      assert.ok(histState.left >= 0 && histState.right <= histState.vw + 1 && histState.scrollW <= histState.clientW + 1, `History modal overflow at ${label}: ${JSON.stringify(histState)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(60);
      assert.equal(await evalJs(`document.querySelector('.container').inert`), false);

      pass(`Modals, palette, inspector, icon picker & clip rows clean at ${label}`);
    }

    // 6. Verify help.html in Light & Dark across 320px, 390px, 800x600, 1440px (EN & RU)
    for (const lang of ['en', 'ru']) {
      await navigate('/help.html', 1440, 900);
      await evalJs(`document.querySelector('input[name="help-language"][value="${lang}"]').click()`);
      await waitMs(60);
      for (const [w, h] of [[1440, 900], [800, 600], [390, 844], [320, 568]]) {
        await setViewport(w, h);
        await checkOverflow(`help.html (${lang}) ${w}x${h}`);
      }
      pass(`help.html (${lang}) verified across all viewports`);
    }

    // 7. Verify injected content.js Dock, Context Menu, Library Panel, Icon Picker, History & Alt+K on /weavy.html
    await navigate('/weavy.html', 1440, 900);
    for (const [w, h, label] of [[1440, 900, '1440px'], [800, 600, '800x600'], [390, 844, '390px'], [320, 568, '320px']]) {
      await setViewport(w, h);
      await waitMs(120);
      const dockBounds = await evalJs(`(() => {
        const d = document.getElementById('wc-dock');
        const r = d.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight };
      })()`);
      assert.ok(dockBounds.left >= 0 && dockBounds.right <= dockBounds.vw + 1 && dockBounds.top >= 0 && dockBounds.bottom <= dockBounds.vh + 1, `Dock out of bounds at ${label}: ${JSON.stringify(dockBounds)}`);

      // Context menu on first dock clip
      const clipPt = await evalJs(`(() => {
        const r = document.querySelector('#wc-clips-row .wc-clip-btn').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      })()`);
      await dispatchMouseClick(clipPt.x, clipPt.y, { button: 'right' });
      await waitMs(80);
      const ctxBounds = await evalJs(`(() => {
        const m = document.querySelector('.wc-context-menu');
        const r = m.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight };
      })()`);
      assert.ok(ctxBounds.left >= 0 && ctxBounds.right <= ctxBounds.vw + 1 && ctxBounds.top >= 0 && ctxBounds.bottom <= ctxBounds.vh + 1, `Context menu out of bounds at ${label}: ${JSON.stringify(ctxBounds)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);

      // Open Library panel & test Wave 4 filter chips + group filter + bounds
      await evalJs(`document.getElementById('wc-library-btn').click()`);
      await waitMs(100);
      const libBounds = await evalJs(`(() => {
        const p = document.getElementById('wc-library-panel');
        const r = p.getBoundingClientRect();
        const vrow = p.querySelector('#wc-lib-list .wc-virtual-row');
        const row = vrow?.querySelector('.wc-lib-item');
        const rr = row.getBoundingClientRect();
        const vr = vrow.getBoundingClientRect();
        const clipped = [...row.querySelectorAll('.wc-lib-action')].filter(b => {
          const br = b.getBoundingClientRect();
          return br.right > rr.right + 1 || br.bottom > vr.bottom + 1;
        }).length;
        return {
          left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight,
          scrollW: p.scrollWidth, clientW: p.clientWidth, clipped,
          filterCount: p.querySelectorAll('[data-lib-filter]').length,
          groupVisible: !p.querySelector('#wc-lib-group-filter').hidden
        };
      })()`);
      assert.ok(libBounds.left >= 0 && libBounds.right <= libBounds.vw + 1 && libBounds.top >= 0 && libBounds.bottom <= libBounds.vh + 1, `Library panel out of bounds at ${label}: ${JSON.stringify(libBounds)}`);
      assert.ok(libBounds.scrollW <= libBounds.clientW + 1, `Library panel horizontal overflow at ${label}: ${JSON.stringify(libBounds)}`);
      assert.equal(libBounds.clipped, 0, `Library item actions clipped at ${label}: ${JSON.stringify(libBounds)}`);
      assert.equal(libBounds.filterCount, 5);
      assert.equal(libBounds.groupVisible, true);

      // Test Library filter chip + reset + Group filter
      await evalJs(`document.querySelector('#wc-library-panel [data-lib-filter="json"]').click()`);
      await waitMs(50);
      const libFilteredCount = await evalJs(`document.getElementById('wc-library-count').textContent`);
      assert.ok(libFilteredCount.includes('(2/'), `Expected 2 JSON clips in Library, got: ${libFilteredCount}`);
      await evalJs(`document.querySelector('#wc-library-panel [data-lib-filter="all"]').click()`);
      await waitMs(50);

      // Library icon picker
      await evalJs(`document.querySelector('#wc-lib-list .wc-lib-icon-btn').click()`);
      await waitMs(80);
      const libIconBounds = await evalJs(`(() => {
        const p = document.getElementById('wc-icon-picker');
        const r = p.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, vw: innerWidth, vh: innerHeight, scrollW: p.scrollWidth, clientW: p.clientWidth };
      })()`);
      assert.ok(libIconBounds.left >= 0 && libIconBounds.right <= libIconBounds.vw + 1 && libIconBounds.top >= 0 && libIconBounds.bottom <= libIconBounds.vh + 1 && libIconBounds.scrollW <= libIconBounds.clientW + 1, `Library icon picker out of bounds at ${label}: ${JSON.stringify(libIconBounds)}`);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);
      await dispatchKey('Escape', 'Escape', 0, 27);
      await waitMs(50);
      pass(`Weavy host dock, context menu, Library & icon picker verified at ${label}`);
    }

    // 8. Verify Weavy Command Palette keyboard shortcuts (Alt+K, Alt+1..5, Alt+G, Alt+P, Alt+Backspace)
    await setViewport(1440, 900);
    await dispatchKey('k', 'KeyK', 1, 75);
    await waitMs(90);
    await dispatchKey('4', 'Digit4', 1, 52); // Alt+4 -> JSON
    await waitMs(50);
    assert.equal(await evalJs(`document.querySelector('#wc-command-palette [data-palette-filter="json"]').getAttribute('aria-pressed')`), 'true');
    await dispatchKey('1', 'Digit1', 1, 49); // Alt+1 -> All
    await dispatchKey('p', 'KeyP', 1, 80); // Alt+P -> toggle Pin on first item
    await waitMs(60);
    assert.ok(await evalJs(`!!document.getElementById('wc-command-palette')`));
    await dispatchKey('g', 'KeyG', 1, 71); // Alt+G -> cycle group
    await waitMs(50);
    const groupVal = await evalJs(`document.getElementById('wc-command-group').value`);
    assert.notEqual(groupVal, 'all');
    await evalJs(`(() => { const g = document.getElementById('wc-command-group'); g.value = 'all'; g.dispatchEvent(new Event('change')); })()`);
    await waitMs(50);
    const beforeDelCount = await evalJs(`document.querySelectorAll('#wc-command-results [role="option"]').length`);
    await dispatchKey('Backspace', 'Backspace', 1, 8); // Alt+Backspace -> delete first unlocked clip
    await waitMs(70);
    const afterDelCount = await evalJs(`document.querySelectorAll('#wc-command-results [role="option"]').length`);
    assert.equal(afterDelCount, beforeDelCount - 1);
    await dispatchKey('Escape', 'Escape', 0, 27);
    await waitMs(50);
    pass('Weavy Command Palette Alt+1..5, Alt+P, Alt+G, Alt+Backspace keyboard shortcuts verified');

    // 9. Verify Light Dock theme on /weavy.html (contrast, group divider, Library chips/reset & palette)
    await evalJs(`chrome.runtime.sendMessage({ action: 'patchSettings', patch: { bgColor: '#f5f5f5', accentColor: '#161616', dockOpacity: 92, dockBorderColor: '#161616', dockBorderOpacity: 16 } })`);
    await waitMs(100);
    const lightDock = await evalJs(`(() => {
      const d = document.getElementById('wc-dock');
      return {
        onBg: d.style.getPropertyValue('--wc-on-bg').trim(),
        bg: d.style.getPropertyValue('--wc-bg').trim(),
        dividerBg: getComputedStyle(document.querySelector('#wc-clips-row .wc-group-divider')).backgroundColor
      };
    })()`);
    assert.equal(lightDock.onBg, '#161616');
    assert.equal(lightDock.bg, '#f5f5f5');
    assert.notEqual(lightDock.dividerBg, 'rgba(255, 255, 255, 0.16)');
    await evalJs(`document.getElementById('wc-library-btn').click()`);
    await waitMs(80);
    await evalJs(`(() => {
      document.querySelector('#wc-library-panel [data-lib-filter="json"]').click();
      const g = document.getElementById('wc-lib-group-filter');
      g.value = 'Refs';
      g.dispatchEvent(new Event('change'));
    })()`);
    await waitMs(60);
    const lightEmpty = await evalJs(`(() => {
      const p = document.getElementById('wc-library-panel');
      const btn = p?.querySelector('.wc-lib-reset-btn');
      const r = btn?.getBoundingClientRect();
      return { color: getComputedStyle(p).color, hasReset: !!btn, resetHeight: r ? Math.round(r.height) : 0 };
    })()`);
    assert.equal(lightEmpty.color, 'rgb(22, 22, 22)');
    assert.equal(lightEmpty.hasReset, true);
    assert.ok(lightEmpty.resetHeight >= 24, `Library reset button target height < 24px: ${lightEmpty.resetHeight}`);
    await evalJs(`document.querySelector('#wc-library-panel .wc-lib-reset-btn').click()`);
    await waitMs(50);
    assert.equal(await evalJs(`document.querySelector('#wc-library-panel [data-lib-filter="all"]').getAttribute('aria-pressed')`), 'true');
    await dispatchKey('Escape', 'Escape', 0, 27);
    await waitMs(50);
    pass('Light Dock theme tokens, Library reset & group divider visibility verified');

    // 10. Reset the mock with a deep library and two known project positions.
    const extra=Array.from({length:121},(_,i)=>({...sampleClips[0],id:'batch-'+i,name:'Строка '+i,
      content:'Значение '+i,group:'Batch',pinned:false,sortOrder:5+i,versions:[],lastUsedAt:i===110?200:0}));
    const big=[...sampleClips,...extra];
    await evalJs(`chrome.storage.local.set({
      clips:${JSON.stringify(big)},clipsRevision:500,settings:{...${JSON.stringify(defaultSettings)},_revision:500,themeMode:'dark',toolbarPopup:true},
      dockPositions:{[location.origin+'/flow/test']:{top:'70px',bottom:'auto',left:'55px',right:'auto'}}
    })`);
    await navigate('/weavy.html',1100,768);
    await evalJs(`(() => {
      const main=document.querySelector('main');
      main.insertAdjacentHTML('beforeend','<canvas hidden></canvas><div class="react-flow__pane" style="height:300px"><span>Canvas</span></div>');
      const pane=main.querySelector('.react-flow__pane');
      window.observed=[];
      pane.addEventListener('paste',e=>{
        window.observed.push([e.target.className,e.clipboardData.getData('text/plain'),e.clipboardData.getData('application/json')]);
        if(window.acceptPaste)e.preventDefault();
      });
      window.acceptPaste=true;
      return navigator.clipboard.writeText('untouched');
    })()`);
    await evalJs(`document.querySelector('.wc-clip-btn[data-clip-id=c2]').click()`);
    await waitMs(100);
    assert.deepEqual(await evalJs('window.observed'),[['react-flow__pane',sampleClips[1].content,sampleClips[1].content]]);
    assert.equal(await evalJs('document.activeElement.className'),'react-flow__pane');
    assert.equal(await evalJs('navigator.clipboard.readText()'),'untouched');
    pass('Canvas paste targets the visible pane with plain text and JSON, preserving the clipboard');

    await waitMs(210);
    await evalJs(`window.acceptPaste=false;document.querySelector('.wc-clip-btn[data-clip-id=c1]').click()`);
    await waitMs(60);
    assert.equal(await evalJs('window.observed.length'),2);
    assert.equal(await evalJs(`document.querySelector('#wc-undo-btn').textContent`),'Copy instead');
    assert.equal(await evalJs('navigator.clipboard.readText()'),'untouched');
    await evalJs(`document.querySelector('#wc-undo-btn').click()`);
    await waitMs(65);
    assert.equal(await evalJs('navigator.clipboard.readText()'),sampleClips[0].content);
    assert.equal(await evalJs('window.observed.length'),2);
    pass('Unconfirmed paste offers an explicit Copy instead and never double-pastes');

    await evalJs(`(async()=>{
      await navigator.clipboard.writeText('Прямое сохранение');
      document.getElementById('wc-save-btn').dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));
    })()`);
    await waitMs(100);
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('clips')).clips.at(-1).content)()`),'Прямое сохранение');
    pass('Shift-click saves the current clipboard even with verified selection capture enabled');

    const lifecycle=await evalJs(`(async()=>{
      const nextTick=()=>new Promise(r=>setTimeout(r,5));
      const button=document.querySelector('#wc-library-btn');
      const lists=[];
      for(let i=0;i<15;i++){
        button.click();
        const panel=document.querySelector('#wc-library-panel');
        lists.push(panel._virtualList);
        if(i%2)document.querySelector('#wc-library-close').click();else panel.remove();
        await nextTick();
      }
      document.querySelector('#wc-dock').remove();
      await nextTick();
      return [lists.every(v=>v.destroyed&&v.items.length===0),document.querySelectorAll('#wc-dock').length,!!document.querySelector('#wc-library-panel')];
    })()`);
    assert.deepEqual(lifecycle,[true,1,false]);
    pass('15 normal/host-driven Library removals destroy virtual lists and a lost dock remounts once');

    await evalJs(`history.pushState({},'','/flow/test?tab=canvas')`);
    await waitMs(140);
    assert.deepEqual(await evalJs(`(()=>{const d=document.querySelector('#wc-dock');return [d.style.left,d.style.top]})()`),['55px','70px']);
    pass('Single-page project change restores the correct saved position without refreshing');

    const guarded=await evalJs(`(()=>{
      const input=document.createElement('span');input.setAttribute('role','textbox');document.body.appendChild(input);
      const event=init=>new KeyboardEvent('keydown',{bubbles:true,cancelable:true,altKey:true,key:'ы',code:'KeyS',...init});
      const ok=[input.dispatchEvent(event({})),document.dispatchEvent(event({isComposing:true})),document.dispatchEvent(event({repeat:true})),document.dispatchEvent(event({ctrlKey:true}))];
      input.remove();return ok;
    })()`);
    assert.ok(guarded.every(Boolean));
    pass('Alt+S leaves editable targets, Ctrl+Alt, composition and repeats alone');

    await dispatchKey('л','KeyK',1,75);
    await waitMs(45);
    await evalJs(`(()=>{const input=document.querySelector('#wc-command-query');input.value='Batch';input.dispatchEvent(new Event('input'))})()`);
    assert.equal(await evalJs(`document.querySelectorAll('#wc-command-results [role=option]').length`),60);
    for(let i=0;i<10;i++)await dispatchKey('PageDown','PageDown',0,34);
    assert.equal(await evalJs(`document.querySelector('#wc-command-count').textContent`),'61–120 of 121');
    await evalJs(`document.querySelector('#wc-command-palette [data-page="1"]').click()`);
    assert.equal(await evalJs(`document.querySelector('.wc-palette-preview-title strong').textContent`),'Строка 120');
    await dispatchKey('к','KeyR',1,82);
    assert.equal(await evalJs(`document.querySelector('.wc-palette-preview-title strong').textContent`),'Строка 110');
    pass('Russian-layout Alt+K and Alt+R plus keyboard paging reach all 121 matching results');
    await setViewport(320,568);
    assert.ok(await evalJs(`(()=>{
      const dialog=document.querySelector('#wc-command-palette'),box=dialog.getBoundingClientRect();
      return dialog.scrollWidth<=dialog.clientWidth+1&&[...dialog.querySelectorAll('[data-preview-action]')].every(b=>{
        const r=b.getBoundingClientRect();return r.top>=box.top&&r.bottom<=box.bottom&&r.right<=box.right;
      });
    })()`));
    pass('All quick actions fit in a 320×568 canvas search panel');

    const downloadDir=path.join(userDataDir,'qa-downloads');
    fs.mkdirSync(downloadDir,{recursive:true});
    await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});
    async function readDownload(name){
      const f=path.join(downloadDir,name);
      for(let i=0;i<80;i++){if(fs.existsSync(f)&&fs.statSync(f).size)return fs.readFileSync(f);await waitMs(50);}
      throw Error('Download missing '+name+' in '+JSON.stringify(fs.readdirSync(downloadDir)));
    }
    await dispatchKey('Enter','Enter',2,13);
    assert.equal((await readDownload('Строка 110.txt')).toString(),'Значение 110');
    assert.equal(await evalJs(`!!document.querySelector('#wc-command-palette')`),false);
    pass('Ctrl+Enter creates an actual Unicode text download with byte-accurate contents');

    // 11. New extension popup. Exercise a long unbroken label, paging and keyboard actions.
    await navigate('/popup.html',384,580);
    const popupFits=()=>evalJs(`(()=>{
      const rect=document.querySelector('#manage').getBoundingClientRect();
      return rect.right<=innerWidth && document.documentElement.scrollWidth<=innerWidth &&
       [...document.querySelectorAll('#list [data-act="download"]')].every(b=>b.getBoundingClientRect().right<=innerWidth);
    })()`);
    assert.ok(await popupFits());assert.equal(await evalJs(`document.querySelectorAll('#list .row').length`),30);
    await setViewport(320,568);assert.ok(await popupFits());
    await evalJs(`document.querySelector('#next').click()`);
    assert.equal(await evalJs(`document.querySelector('#page').textContent.startsWith('31–60')`),true);
    pass('Toolbar popup fits 384 and 320 px with a long title and pages results in batches of 30');

    const findInPopup=async term=>evalJs(`(()=>{const q=document.querySelector('#query');q.value=${JSON.stringify(term)};q.dispatchEvent(new Event('input'));q.focus()})()`);
    await findInPopup('Flux Upscale');
    await dispatchKey('Enter','Enter',2,13);
    assert.equal((await readDownload(sampleClips[1].name+'.json')).toString(),sampleClips[1].content);
    await findInPopup('Color Palette');
    await evalJs(`document.querySelector('#list [data-act=download]').click()`);
    assert.deepEqual(await readDownload(sampleClips[2].name+'.png'),Buffer.from(PNG_1X1.split(',')[1],'base64'));
    pass('Popup saves original JSON and PNG bytes to disk');

    await findInPopup('Строка 120');
    await dispatchKey('Enter','Enter',0,13);await waitMs(75);
    assert.equal(await evalJs('navigator.clipboard.readText()'),'Значение 120');
    await dispatchKey('з','KeyP',1,80);await waitMs(80);
    assert.equal(await evalJs(`document.querySelector('[data-act=pin]').getAttribute('aria-pressed')`),'true');
    await dispatchKey('к','KeyR',1,82);await findInPopup('');
    assert.equal(await evalJs(`document.querySelector('#list strong').textContent`),'Строка 120');
    await evalJs(`navigator.clipboard.writeText('{"nodes":["Тест"]}')`);
    await dispatchKey('ы','KeyS',1,83);await waitMs(70);
    assert.equal(await evalJs(`(async()=>{const c=(await chrome.storage.local.get('clips')).clips.at(-1);return c.pinned && c.type==='json' && c.content==='{"nodes":["Тест"]}'})()`),true);
    pass('Popup copy, pin, Recent and save clipboard use physical RU/EN key codes');

    const emulate=async scheme=>{
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:scheme},{name:'prefers-reduced-motion',value:'reduce'}]},sessionId);
      await waitMs(90);
    };
    await evalJs(`(()=>{const t=document.querySelector('#theme');t.value='system';t.dispatchEvent(new Event('change'))})()`);
    await emulate('light');
    assert.equal(await evalJs('getComputedStyle(document.documentElement).backgroundColor'),'rgb(255, 255, 255)');
    await emulate('dark');
    assert.equal(await evalJs('getComputedStyle(document.documentElement).backgroundColor'),'rgb(43, 43, 43)');
    assert.equal(await evalJs(`getComputedStyle(document.querySelector('#save')).transitionDuration`),'0s');
    pass('System popup theme follows live light/dark changes and respects reduced motion');

    await navigate('/options.html',390,844);
    await evalJs(`document.querySelector('#copy-settings-btn').click()`);
    await waitMs(70);
    const portable=JSON.parse(await evalJs('navigator.clipboard.readText()'));
    assert.equal(portable.values.themeMode,'system');assert.equal(portable.scope,'settings');
    assert.ok(!('clips' in portable)&&!('dockLeft' in portable.values));
    await evalJs(`(()=>{
      document.querySelector('#paste-settings-btn').click();
      const f=document.querySelector('#wc-snap-file'),data=new DataTransfer();
      data.items.add(new File(['{"dockBlur":71.25,"themeMode":"light"}'],'preset.json',{type:'application/json'}));
      f.files=data.files;f.dispatchEvent(new Event('change'));
    })()`);
    await waitMs(90);
    assert.equal(await evalJs(`document.querySelector('#wc-snap-apply').disabled`),false);
    await evalJs(`document.querySelector('#wc-snap-apply').click()`);
    await waitMs(100);
    assert.equal(await evalJs(`document.querySelector('#dock-blur-num').value`),'71.25');
    assert.equal(await evalJs(`document.querySelector('input[name=theme-mode]:checked').value`),'light');
    await evalJs(`document.querySelector('#dock-blur').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`);
    await waitMs(90);
    assert.equal(await evalJs(`document.querySelector('#dock-blur-num').value`),'5');
    pass('Settings-only copy, JSON file import, extended numeric entry and double-click reset at 390×844');

    // 12. Extra interoperability checks using an isolated page and the real canvas decoder.
    await evalJs(`document.querySelector('#dock-opacity-num').value='163';document.querySelector('#dock-opacity-num').dispatchEvent(new Event('input'))`);
    await waitMs(80);
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('settings')).settings.dockOpacity)()`),163);
    assert.match(await evalJs(`document.querySelector('#dock-preview-box').style.getPropertyValue('--wc-surface')`),/, 1\)$/);
    pass('An above-scale percentage survives storage while visual alpha stays in range');

    await evalJs(`window.confirm=()=>true;document.querySelector('#clear-btn').click()`);
    await waitMs(100);
    assert.deepEqual(await evalJs(`(async()=>(await chrome.storage.local.get('clips')).clips.map(c=>c.id))()`),['c2']);
    pass('Bulk clear preserves locked items and removes only unlocked clips');

    await navigate('/help.html',390,844);
    await evalJs(`chrome.runtime.sendMessage({action:'patchSettings',patch:{themeMode:'system'}})`);
    await emulate('dark');
    assert.equal(await evalJs(`document.documentElement.style.getPropertyValue('--page-bg')`),'#1e1e1e');
    await emulate('light');
    assert.equal(await evalJs(`document.documentElement.style.getPropertyValue('--page-bg')`),'#eeeeee');
    pass('Help follows theme changes without reloading');

    await navigate('/popup.html',384,580);
    const restored=await evalJs(`(async()=>{
      const canvas=document.createElement('canvas');canvas.width=700;canvas.height=600;
      const ctx=canvas.getContext('2d');
      ctx.fillStyle='black';ctx.fillRect(0,0,700,600);
      const black=WeavyTransfer.decode(canvas.toDataURL());
      ctx.fillStyle='white';ctx.fillRect(699,599,1,1);
      const changed=WeavyTransfer.decode(canvas.toDataURL());
      const reencoded=new Blob([black,new Uint8Array([0])],{type:'image/png'});
      const initial=new ClipboardItem({'text/plain':new Blob(['before'],{type:'text/plain'})});
      const api=navigator.clipboard;
      let writes=0,reads=0;
      const item=blob=>[new ClipboardItem({'image/png':blob})];
      api.write=async()=>{writes++};
      api.read=async()=>item(changed);
      const diff=await WeavyTransfer.restore(initial,black);
      api.read=async()=>item(reads++===0?reencoded:changed);
      const race=await WeavyTransfer.restore(initial,black);
      api.read=async()=>item(reencoded);
      const same=await WeavyTransfer.restore(initial,black);
      return [diff,race,same,writes];
    })()`);
    assert.deepEqual(restored,[false,false,true,1]);
    pass('PNG comparison detects a one-pixel difference and a concurrent copy during decoding');

    // Only opt into this on a disposable machine with an isolated clipboard.
    if(process.env.WEAVY_ISOLATED_CLIPBOARD==='1'){
      await cdp.send('Browser.grantPermissions',{origin:baseUrl,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
      await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true},sessionId);
      const real=await evalJs(`(async()=>{
        delete navigator.clipboard;
        const T=WeavyTransfer;
        await T.write({type:'text',content:'Пример с Ё и 🌑'});
        const text=(await T.read()).content,prior=await T.snapshot();
        const json=await T.write({type:'json',content:'{"nodes":[1]}'});
        const okText=await T.restore(prior,json);
        const canvas=document.createElement('canvas');canvas.width=5;canvas.height=2;
        canvas.getContext('2d').fillRect(0,0,5,2);
        const ours=await T.write({type:'image',content:canvas.toDataURL('image/jpeg')});
        const image=await T.read(),bitmap=await createImageBitmap(T.decode(image.content));
        const dims=[bitmap.width,bitmap.height];bitmap.close();
        const okImage=await T.restore(prior,ours);
        const restored=(await T.read()).content;
        await T.write({type:'text',content:'new-copy'});
        return [text,okText,image.content.startsWith('data:image/png;base64,'),dims,okImage,restored,
          await T.restore(prior,json),(await T.read()).content];
      })()`);
      assert.deepEqual(real,['Пример с Ё и 🌑',true,true,[5,2],true,'Пример с Ё и 🌑',false,'new-copy']);
      pass('Isolated Chromium Async Clipboard API round-trips text, JPEG-to-PNG and guarded restoration');
    }

    // Round 2 — use the same local-only API fixtures and actual browser DOM, files and keys.
    async function until(expression) {
      for(let i=0;i<80;i++){if(await evalJs(expression))return;await waitMs(35);}
      throw Error('Timed out waiting for '+expression);
    }
    async function shot(name) {
      if (!process.env.WEAVY_TEST_SCREENSHOTS) return;
      const dir=path.resolve(process.env.WEAVY_TEST_SCREENSHOTS);
      fs.mkdirSync(dir,{recursive:true});
      await waitMs(180);
      const {data}=await cdp.send('Page.captureScreenshot',{format:'png'},sessionId);
      fs.writeFileSync(path.join(dir,name+'.png'),Buffer.from(data,'base64'));
    }
    await evalJs(`chrome.storage.local.set({
      clips:${JSON.stringify(sampleClips)},clipsRevision:800,captureHistory:{revision:30,items:[{id:'c3',rev:30},{id:'c2',rev:29},{id:'c1',rev:28}]},
      settings:{...${JSON.stringify(defaultSettings)},_revision:800,themeMode:'dark',toolbarPopup:true},downloadCounter:0
    })`);
    await navigate('/options.html',390,844);
    await evalJs(`document.querySelector('#template-example').click();document.querySelector('#download-names').scrollIntoView({block:'center'})`);
    const date=await evalJs(`WeavyTransfer.formatName({name:'x'},'txt','{date}').slice(0,-4)`);
    const pattern='{project}_{shot}_{date}_{n}';
    assert.deepEqual(await evalJs(`[...document.querySelectorAll('#template-preview code')].map(e=>e.textContent)`),
      ['Studio_Shot 04_'+date+'_001.json','Studio_Shot 04_'+date+'_001.png']);
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('downloadCounter')).downloadCounter)()`),0);
    await shot('template');
    pass('Live JSON and still filename previews do not consume a sequence number');
    await evalJs(`(()=>{const t=document.querySelector('#filename-template');t.value='../{bad}';t.dispatchEvent(new Event('input'))})()`);
    assert.equal(await evalJs(`document.querySelector('#filename-template').getAttribute('aria-invalid')`),'true');
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('settings')).settings.filenameTemplate)()`),pattern);
    await dispatchKey('Escape','Escape',0,27);
    assert.equal(await evalJs(`document.querySelector('#filename-template').value`),pattern);
    pass('Rejected path template stays local and Escape restores the last valid pattern');
    await evalJs(`document.querySelector('#copy-settings-btn').click()`);
    const copied=JSON.parse(await evalJs('navigator.clipboard.readText()'));
    assert.equal(copied.values.filenameTemplate,pattern);
    assert.doesNotMatch(JSON.stringify(copied),/captureHistory|iconCounters|downloadCounter|Flux Upscale/);
    await evalJs(`document.querySelector('#template-reset').click();document.querySelector('#paste-settings-btn').click();document.querySelector('#wc-snap-read-clip').click()`);
    await until(`!document.querySelector('#wc-snap-apply').disabled`);
    assert.match(await evalJs(`document.querySelector('#wc-snap-diff').textContent`),/Download filename/);
    await evalJs(`document.querySelector('#wc-snap-apply').click()`);
    await until(`document.querySelector('#filename-template').value===${JSON.stringify(pattern)}`);
    pass('Settings snapshot copies only the template and restores it through the diff');
    await evalJs(`openClipInspector(state.clips.find(c=>c.id==='c3'));document.querySelector('#wc-insp-download').click()`);
    assert.deepEqual(await readDownload('Refs_Color Palette Reference Frame_'+date+'_001.png'),Buffer.from(PNG_1X1.split(',')[1],'base64'));
    assert.match(await evalJs(`document.querySelector('#filename-still').textContent`),/_002.png$/);
    pass('Inspector exports original PNG bytes and advances the settings preview');

    await navigate('/popup.html',384,580);
    await dispatchKey('р','KeyH',1,72);
    await until(`!!document.querySelector('#peek canvas')`);
    assert.equal(await evalJs(`document.querySelector('#peek-name').textContent`),sampleClips[2].name);
    assert.equal(await evalJs('document.querySelectorAll("#list .row").length'),3);
    const hoverRow=async i=>{
      const xy=await evalJs(`(()=>{const rect=document.querySelectorAll('#list .clip')[${i}].getBoundingClientRect();return {x:Math.round(rect.left+25),y:Math.round(rect.top+12)}})()`);
      await cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...xy},sessionId);
    };
    await hoverRow(1);
    await until(`document.querySelector('#peek-name').textContent.includes('Flux')`);
    assert.match(await evalJs(`document.querySelector('#peek-media').textContent`),/nodes/);
    await shot('history');
    pass('Physical Alt+H opens capture history and a real pointer changes the hover preview');
    await evalJs(`document.querySelector('#peek').click()`);
    assert.equal(await evalJs(`document.querySelector('#lightbox').open`),true);
    assert.equal(await evalJs(`document.querySelector('#light-name').textContent`),sampleClips[1].name);
    await evalJs(`document.querySelector('#light-copy').click()`);
    await until(`document.querySelector('#light-status').textContent.includes('Copied')`);
    assert.equal(await evalJs('navigator.clipboard.readText()'),sampleClips[1].content);
    await shot('lightbox');
    await dispatchKey('Enter','Enter',2,13);
    assert.equal((await readDownload('Subgraphs_Flux Upscale Subgraph v4_'+date+'_002.json')).toString(),sampleClips[1].content);
    pass('Open, re-copy and Ctrl+Enter use the previewed JSON, preserving original bytes');
    await dispatchKey('ArrowLeft','ArrowLeft',0,37);
    await until(`!!document.querySelector('#light-media canvas')`);
    assert.equal(await evalJs(`getComputedStyle(document.querySelector('#lightbox')).animationName`),'none');
    await dispatchKey('Escape','Escape',0,27);
    assert.ok(await evalJs(`!document.querySelector('#lightbox').open && !document.querySelector('#light-media canvas') && document.activeElement!==document.body`));
    await setViewport(320,568);
    assert.ok(await popupFits());
    assert.ok(await evalJs(`document.querySelector('#save').getBoundingClientRect().bottom<=innerHeight`));
    await shot('history-narrow');
    pass('Lightbox navigation frees image surfaces, returns focus and fits a 320 px reduced-motion popup');
    await evalJs(`document.querySelector('[data-act=forget]').click()`);
    await until(`document.querySelectorAll('#list .row').length===2`);
    await evalJs(`document.querySelector('#clear-history').click()`);
    await until(`!!document.querySelector('#list .empty')`);
    await navigate('/popup.html',384,580);
    await dispatchKey('h','KeyH',1,72);
    assert.ok(await evalJs(`document.querySelector('#list .empty').textContent.includes('History is empty')`));
    const kept=await evalJs(`(async()=>(await chrome.storage.local.get('clips')).clips)()`);
    assert.equal(kept.length,5);assert.equal(kept[1].locked,true);assert.equal(kept[1].usageCount,9);
    assert.equal(kept[0].versions.length,1);
    pass('Individual and full history clears survive reopening without deleting clips, locks, usage or versions');

    await navigate('/weavy.html',900,610);
    const graph={version:3,nodes:[{id:'a',data:{label:'Plate'}},{id:'b',data:{label:'Свет'}},{id:'c',data:{label:'Composite'}}],
      edges:[{source:'a',target:'b'},{source:'c',target:'c'}]};
    const rawGraph=JSON.stringify(graph,null,1);
    await evalJs(`(()=>{
      const pane=document.createElement('div');pane.className='react-flow__pane';pane.tabIndex=0;
      pane.style.cssText='width:80vw;height:60vh';document.querySelector('main').appendChild(pane);
      window.copyRequests=0;
      pane.addEventListener('keydown',e=>{if(e.code==='KeyC'&&e.ctrlKey){
        window.copyRequests++;e.preventDefault();navigator.clipboard.writeText(${JSON.stringify(rawGraph)});
      }});pane.focus();
    })()`);
    await dispatchKey('и','KeyB',1,66);
    await until(`!!document.querySelector('#wc-batch[open]')`);
    assert.equal(await evalJs('window.copyRequests'),1);
    assert.equal(await evalJs(`document.querySelectorAll('#wc-batch [data-part]:checked').length`),3);
    assert.match(await evalJs(`document.querySelector('#wc-batch-hint').textContent`),/links/);
    await evalJs(`document.querySelector('#wc-batch [data-pick=none]').click()`);
    assert.ok(await evalJs(`document.querySelector('#wc-batch-save').disabled`));
    await evalJs(`document.querySelector('[data-part="1"]').click();document.querySelector('[data-part="2"]').dispatchEvent(new MouseEvent('click',{bubbles:true,shiftKey:true}));document.querySelector('#wc-batch-group').value='Winter'`);
    assert.equal(await evalJs(`document.querySelectorAll('#wc-batch [data-part]:checked').length`),2);
    await shot('batch');
    pass('Russian-layout Alt+B copies a graph once, discloses lost links and supports Shift ranges');
    await setViewport(320,568);
    assert.ok(await evalJs(`(()=>{const d=document.querySelector('#wc-batch');return d.scrollWidth<=d.clientWidth && d.getBoundingClientRect().right<=innerWidth && getComputedStyle(d).animationName==='none'})()`));
    await shot('batch-narrow');
    await dispatchKey('Enter','Enter',2,13);
    await until(`!document.querySelector('#wc-batch')`);
    const captured=await evalJs(`(async()=>chrome.storage.local.get(['clips','captureHistory','clipsRevision']))()`);
    assert.equal(captured.clips.length,7);
    assert.equal(captured.clipsRevision,802);
    const [b,c]=captured.clips.slice(-2);
    assert.ok([b,c].every(x=>!x.pinned&&x.group==='Winter'));
    assert.deepEqual(JSON.parse(b.content),{version:3,nodes:[graph.nodes[1]],edges:[]});
    assert.deepEqual(JSON.parse(c.content),{version:3,nodes:[graph.nodes[2]],edges:[graph.edges[1]]});
    assert.deepEqual(captured.captureHistory.items.map(row=>row.id),[b.id,c.id]);
    pass('Ctrl+Enter commits two selected nodes in one revision with one group, valid self-links and no extra pins');
    const openFromClipboard=async()=>{
      await evalJs(`saveCurrentClipboard(true,true)`);
      await until(`!!document.querySelector('#wc-batch[open]')`);
    };
    await openFromClipboard();
    await evalJs(`document.querySelector('#wc-batch-whole').click()`);
    await until(`!document.querySelector('#wc-batch')`);
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('clips')).clips.at(-1).content)()`),rawGraph);
    assert.equal(await evalJs('window.copyRequests'),1);
    pass('Shift-click Batch skips the copy shortcut and Save all as one keeps the original graph byte for byte');
    await openFromClipboard();
    await dispatchKey('Escape','Escape',0,27);
    assert.ok(await evalJs(`!document.querySelector('#wc-batch')`));
    await openFromClipboard();
    await evalJs(`history.pushState({},'','/another/project');window.dispatchEvent(new PopStateEvent('popstate'))`);
    assert.ok(await evalJs(`!document.querySelector('#wc-batch')`));
    assert.equal(await evalJs(`(async()=>(await chrome.storage.local.get('clips')).clips.length)()`),8);
    pass('Escape and project navigation cancel batch previews without a write');
    await setViewport(900,620);
    await evalJs(`document.querySelector('#wc-clips-row [data-clip-id=c1]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));document.querySelector('.wc-context-menu [data-action=download]').click()`);
    const canvasName=await evalJs(`WeavyTransfer.formatName(state.clips.find(c=>c.id==='c1'),'txt',state.settings.filenameTemplate,3)`);
    assert.equal((await readDownload(canvasName)).toString(),sampleClips[0].content);
    pass('The dock context menu uses the same numbered template as the popup and inspector');

    // A real service worker context exercises importScripts, event lifetimes and writes.
    const sw=await evalJs(`(async()=>{
      const reg=await navigator.serviceWorker.register('/worker-fixture.js',{scope:'/worker-only/'});
      try {
        const worker=reg.active||reg.waiting||reg.installing;
        if(worker.state!=='activated') await new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('worker activation timed out')),5000);
          worker.addEventListener('statechange',()=>{
            if(worker.state==='activated'){clearTimeout(timeout);resolve();}
            if(worker.state==='redundant'){clearTimeout(timeout);reject(Error('fixture worker failed'));}
          });
        });
        const channel=new MessageChannel();
        const response=new Promise((resolve,reject)=>{
          const timeout=setTimeout(()=>reject(Error('worker reply timed out')),5000);
          channel.port1.onmessage=e=>{clearTimeout(timeout);channel.port1.close();resolve(e.data);};
        });
        const capture=id=>({action:'captureClips',items:[{id,type:'text',name:'Shot 1',content:'Frame'}]});
        worker.postMessage([{action:'initializeDefaults'},capture('first'),capture('second'),
          {action:'reserveDownloadNumber'},{action:'clearCaptureHistory',through:0},{action:'reserveDownloadNumber'}],[channel.port2]);
        return await response;
      } finally {await reg.unregister();}
    })()`);
    assert.ok(sw.noDocument && sw.responses.every(r=>r.success),JSON.stringify(sw));
    assert.deepEqual(sw.responses[2].skipped,['first']);
    assert.equal(sw.db.clipsRevision,6);assert.equal(sw.db.clips.length,1);
    assert.deepEqual(sw.db.captureHistory.items,[{id:'first',rev:1}]);
    assert.deepEqual([sw.responses[3].number,sw.responses[5].number,sw.db.downloadCounter],[1,2,2]);
    pass('Native web service worker loads the MV3 scripts and serializes captures, clears and numbers over mocked extension APIs');

    await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]},sessionId);
    await openFromClipboard();
    await waitMs(200);
    const batchStyle=await evalJs(`(()=>{
      const d=document.querySelector('#wc-batch'),b=d.querySelector('.wc-batch-primary');
      const style=getComputedStyle(b);
      return [getComputedStyle(d).animationName,style.color,style.backgroundColor,style.transitionDuration];
    })()`);
    assert.equal(batchStyle[0],'wc-batch-enter');
    assert.notEqual(batchStyle[1],batchStyle[2]);assert.match(batchStyle[3],/0.14s/);
    await dispatchKey('Escape','Escape',0,27);
    pass('Batch motion is enabled only with motion allowed and the primary action has contrasting tones');
    await evalJs(`(()=>{
      const clips=Array.from({length:44},(_,i)=>({id:'h'+i,name:'Сцена '+i,group:'Series',type:'text',
        content:'Shot '+i,createdAt:Date.now()-i,pinned:false,sortOrder:i}));
      return chrome.storage.local.set({clips,clipsRevision:999,captureHistory:{revision:100,
        items:clips.slice(0,40).map(c=>({id:c.id,rev:100}))}});
    })()`);
    await navigate('/popup.html',320,568);
    await dispatchKey('h','KeyH',1,72);
    assert.ok(await popupFits());
    assert.ok(await evalJs(`document.querySelector('#save').getBoundingClientRect().bottom<=innerHeight`));
    await shot('history-full');
    await evalJs(`document.querySelector('#next').click()`);
    assert.equal(await evalJs(`document.querySelector('#list .clip strong').textContent`),'Сцена 30');
    await dispatchKey('ш','KeyI',1,73);
    assert.equal(await evalJs(`document.querySelector('#light-media pre').textContent`),'Shot 30');
    await dispatchKey('ArrowLeft','ArrowLeft',0,37);
    assert.equal(await evalJs(`document.querySelector('#light-media pre').textContent`),'Shot 29');
    await dispatchKey('ArrowRight','ArrowRight',0,39);
    await evalJs(`document.querySelector('#light-copy').click()`);
    await until(`document.querySelector('#light-status').textContent.includes('Copied')`);
    assert.equal(await evalJs('navigator.clipboard.readText()'),'Shot 30');
    pass('A full 40-entry History fits at 320 px and lightbox navigation crosses a page boundary in both directions');
    await evalJs(`chrome.runtime.sendMessage({action:'patchClips',operations:[{kind:'edit',id:'h30',changes:{name:'Updated',group:'Final'}}]})`);
    assert.ok(await evalJs(`document.querySelector('#light-name').textContent==='Updated'&&document.querySelector('#peek-name').textContent==='Updated'&&document.querySelector('#light-meta').textContent.includes('Final')`));
    await evalJs(`chrome.runtime.sendMessage({action:'patchClips',operations:[{kind:'delete',id:'h30'}]})`);
    assert.equal(await evalJs(`document.querySelector('#lightbox').open`),false);
    assert.equal(await evalJs(`document.querySelector('#light-media').childElementCount`),0);
    pass('A live metadata edit updates both previews and deletion closes the preview before another copy');

    // 13. Popup AutoResize bootstrap guard (25x25, 100x100) and compact height adaptation on served popup.html.
    const measurePopup = () => evalJs(`(() => {
      const b = document.body.getBoundingClientRect();
      const m = document.querySelector('main').getBoundingClientRect();
      const l = document.querySelector('#list').getBoundingClientRect();
      const s = document.querySelector('#save').getBoundingClientRect();
      const mg = document.querySelector('#manage').getBoundingClientRect();
      const r = document.documentElement;
      return {
        protocol: location.protocol,
        inner: [innerWidth, innerHeight],
        body: [Math.round(b.width), Math.round(b.height)],
        scrollWidth: r.scrollWidth,
        scrollHeight: r.scrollHeight,
        main: [Math.round(m.width), Math.round(m.height)],
        list: [Math.round(l.width), Math.round(l.height)],
        saveBottom: Math.round(s.bottom),
        manageRight: Math.round(mg.right),
        compactH: r.hasAttribute('data-popup-compact-h'),
        w340: r.hasAttribute('data-popup-w-340')
      };
    })()`);
    for (const [bw, bh] of [[25, 25], [100, 100]]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: bw, height: bh, deviceScaleFactor: 1, mobile: false }, sessionId);
      const loadDone = new Promise(resolve => {
        const handler = () => { cdp.events.get('Page.loadEventFired')?.delete(handler); resolve(); };
        cdp.on('Page.loadEventFired', handler);
      });
      await cdp.send('Page.navigate', { url: baseUrl + '/popup.html' }, sessionId);
      await loadDone;
      await waitMs(180);
      const m = await measurePopup();
      assert.equal(m.body[0], 384, `Served popup ${bw}x${bh} stuck at width ${m.body[0]}: ${JSON.stringify(m)}`);
      assert.equal(m.scrollWidth, 384, `Served popup ${bw}x${bh} scrollWidth=${m.scrollWidth}: ${JSON.stringify(m)}`);
      assert.equal(m.main[0], 354, `Served popup ${bw}x${bh} main width=${m.main[0]}: ${JSON.stringify(m)}`);
      assert.equal(m.list[1], 268, `Served popup ${bw}x${bh} list height=${m.list[1]}: ${JSON.stringify(m)}`);
      assert.ok(m.body[1] >= 495, `Served popup ${bw}x${bh} body height=${m.body[1]}: ${JSON.stringify(m)}`);
      assert.equal(m.compactH, false, `Served popup ${bw}x${bh} should not activate compactH`);
    }
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 384, height: 430, deviceScaleFactor: 1, mobile: false }, sessionId);
    await waitMs(160);
    const shortServed = await measurePopup();
    assert.equal(shortServed.compactH, true, `Short 384x430 popup should compact: ${JSON.stringify(shortServed)}`);
    assert.ok(shortServed.saveBottom <= 430 && shortServed.body[1] >= 429 && shortServed.body[1] <= 431, `Short 384x430 popup bounds: ${JSON.stringify(shortServed)}`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 384, height: 580, deviceScaleFactor: 1, mobile: false }, sessionId);
    await waitMs(160);
    const restoredServed = await measurePopup();
    assert.equal(restoredServed.compactH, false);
    assert.equal(restoredServed.list[1], 268);
    pass('Served popup preserves 384px intrinsic geometry from 25x25 & 100x100 and compacts cleanly at 384x430');

    // Release the primary browser before spawning the unpacked-extension Chromium instance.
    if (cdp) { try { cdp.close(); } catch {} cdp = null; }
    if (proc) {
      const mainExited = new Promise(r => proc.once('exit', r));
      try { proc.kill(); } catch {}
      await Promise.race([mainExited, waitMs(1500)]);
      proc = null;
    }

    // 14. Real unpacked MV3 extension AutoResize verification via Playwright unbranded Chromium (--load-extension).
    const extBrowserPath = findPlaywrightChromium();
    if (!extBrowserPath) {
      if (process.env.REQUIRE_EXTENSION_VERIFY === '1') {
        throw new Error('Playwright Chromium missing for --load-extension verification');
      }
      console.log('SKIP unpacked --load-extension AutoResize check (no unbranded Playwright Chromium found)');
    } else {
      const extProfile = fs.mkdtempSync(path.join(os.tmpdir(), 'wc-ext-cdp-'));
      let extProc = null;
      let extCdp = null;
      try {
        const extLaunched = await launchChrome(extBrowserPath, extProfile, [
          `--disable-extensions-except=${ROOT}`,
          `--load-extension=${ROOT}`
        ]);
        extProc = extLaunched.proc;
        extCdp = await CDP.connect(extLaunched.wsUrl);
        const extConsoleErrors = [];
        const extPageErrors = [];
        extCdp.on('Runtime.consoleAPICalled', params => {
          if (params.type === 'error') {
            extConsoleErrors.push(params.args.map(a => a.value ?? a.description ?? '').join(' '));
          }
        });
        extCdp.on('Runtime.exceptionThrown', params => {
          const ex = params.exceptionDetails;
          extPageErrors.push(ex?.exception?.description || ex?.text || 'Uncaught exception');
        });
        let extId = null;
        let seenTargets = [];
        for (let i = 0; i < 60 && !extId; i++) {
          const { targetInfos } = await extCdp.send('Target.getTargets');
          seenTargets = targetInfos.map(t => `${t.type}:${t.url}`);
          const candidates = targetInfos.filter(t => t.type === 'service_worker' && t.url.startsWith('chrome-extension://') && t.url.endsWith('/background.js'));
          for (const sw of candidates) {
            try {
              const { sessionId: swSid } = await extCdp.send('Target.attachToTarget', { targetId: sw.targetId, flatten: true });
              const res = await extCdp.send('Runtime.evaluate', { expression: 'chrome.runtime?.getManifest?.().name', returnByValue: true }, swSid);
              await extCdp.send('Target.detachFromTarget', { sessionId: swSid }).catch(() => {});
              if (res.result?.value === 'Weavy Clips') {
                extId = new URL(sw.url).host;
                break;
              }
            } catch {}
          }
          if (!extId) await waitMs(150);
        }
        assert.ok(extId, `Failed to load unpacked WeavyClips extension via ${extBrowserPath}; targets=${JSON.stringify(seenTargets)}`);
        const extEval = async (sid, expression) => {
          const res = await extCdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sid);
          if (res.exceptionDetails) {
            throw new Error('Extension eval error: ' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
          }
          return res.result?.value;
        };
        const extMeasureExpr = `(() => {
          const b = document.body.getBoundingClientRect();
          const m = document.querySelector('main').getBoundingClientRect();
          const l = document.querySelector('#list').getBoundingClientRect();
          const s = document.querySelector('#save').getBoundingClientRect();
          const mg = document.querySelector('#manage').getBoundingClientRect();
          const r = document.documentElement;
          return {
            protocol: location.protocol,
            inner: [innerWidth, innerHeight],
            body: [Math.round(b.width), Math.round(b.height)],
            scrollWidth: r.scrollWidth,
            scrollHeight: r.scrollHeight,
            main: [Math.round(m.width), Math.round(m.height)],
            list: [Math.round(l.width), Math.round(l.height)],
            saveBottom: Math.round(s.bottom),
            manageRight: Math.round(mg.right),
            compactH: r.hasAttribute('data-popup-compact-h'),
            w340: r.hasAttribute('data-popup-w-340')
          };
        })()`;
        const openExtPopup = async (w, h, settleMs) => {
          const popupUrl = `chrome-extension://${extId}/popup.html`;
          const { targetId: tid } = await extCdp.send('Target.createTarget', { url: 'about:blank' });
          const { sessionId: sid } = await extCdp.send('Target.attachToTarget', { targetId: tid, flatten: true });
          try {
            await extCdp.send('Page.enable', {}, sid);
            await extCdp.send('Runtime.enable', {}, sid);
            await extCdp.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sid);
            const navRes = await extCdp.send('Page.navigate', { url: popupUrl }, sid);
            let isReady = false;
            for (let i = 0; i < 200; i++) {
              try {
                isReady = await extEval(sid, `location.href === ${JSON.stringify(popupUrl)} && document.readyState === 'complete' && !!document.querySelector('#save')`);
                if (isReady) break;
              } catch {}
              await waitMs(50);
            }
            if (!isReady) {
              const diag = await extEval(sid, `({ href: location.href, title: document.title, readyState: document.readyState, html: document.documentElement?.outerHTML?.slice(0, 300) })`).catch(e => String(e));
              throw new Error(`Popup did not load (${extBrowserPath}, extId=${extId}, navRes=${JSON.stringify(navRes)}, diag=${JSON.stringify(diag)})`);
            }
            const frame0 = await extEval(sid, extMeasureExpr);
            await waitMs(settleMs);
            const settled = await extEval(sid, extMeasureExpr);
            return { frame0, settled };
          } finally {
            await extCdp.send('Target.closeTarget', { targetId: tid }).catch(() => {});
          }
        };

        for (const [bw, bh] of [[25, 25], [100, 100]]) {
          const { frame0, settled } = await openExtPopup(bw, bh, 260);
          for (const [stage, m] of [['frame0', frame0], ['settled', settled]]) {
            assert.equal(m.protocol, 'chrome-extension:');
            assert.equal(m.body[0], 384, `Unpacked ${bw}x${bh} (${stage}) body width=${m.body[0]}: ${JSON.stringify(m)}`);
            assert.equal(m.scrollWidth, 384, `Unpacked ${bw}x${bh} (${stage}) scrollWidth=${m.scrollWidth}: ${JSON.stringify(m)}`);
            assert.equal(m.main[0], 354, `Unpacked ${bw}x${bh} (${stage}) main width=${m.main[0]}: ${JSON.stringify(m)}`);
            assert.equal(m.list[1], 268, `Unpacked ${bw}x${bh} (${stage}) list height=${m.list[1]}: ${JSON.stringify(m)}`);
            assert.ok(m.body[1] >= 495, `Unpacked ${bw}x${bh} (${stage}) body height=${m.body[1]}: ${JSON.stringify(m)}`);
            assert.equal(m.compactH, false, `Unpacked ${bw}x${bh} (${stage}) compactH must stay false`);
            assert.equal(m.w340, false, `Unpacked ${bw}x${bh} (${stage}) w340 must stay false`);
          }
        }
        const desktop = (await openExtPopup(384, 506, 260)).settled;
        assert.equal(desktop.body[0], 384);
        assert.equal(desktop.list[1], 268);
        assert.equal(desktop.compactH, false);
        assert.ok(desktop.saveBottom <= 506);

        const narrow = (await openExtPopup(320, 568, 260)).settled;
        assert.equal(narrow.body[0], 320);
        assert.ok(narrow.scrollWidth <= 320 && narrow.manageRight <= 320 && narrow.saveBottom <= 568, JSON.stringify(narrow));
        assert.equal(narrow.w340, true);

        const shortExt = (await openExtPopup(384, 430, 260)).settled;
        assert.equal(shortExt.compactH, true);
        assert.equal(shortExt.body[0], 384);
        assert.ok(shortExt.body[1] >= 429 && shortExt.body[1] <= 431 && shortExt.saveBottom <= 430, JSON.stringify(shortExt));

        assert.equal(extConsoleErrors.length, 0, 'Unpacked extension console errors: ' + extConsoleErrors.join('; '));
        assert.equal(extPageErrors.length, 0, 'Unpacked extension page errors: ' + extPageErrors.join('; '));
        pass(`Unpacked MV3 extension (${path.basename(extBrowserPath)}) expands cleanly to 384px from 25x25 & 100x100 and adapts at 320x568 & 384x430`);
      } finally {
        if (extCdp) try { extCdp.close(); } catch {}
        if (extProc) {
          const exited = new Promise(r => extProc.once('exit', r));
          try { extProc.kill(); } catch {}
          await Promise.race([exited, waitMs(1500)]);
        }
        try { fs.rmSync(extProfile, { recursive: true, force: true }); } catch {}
      }
    }


    assert.equal(consoleErrors.length, 0, 'Console errors found: ' + consoleErrors.join('; '));
    assert.equal(consoleWarnings.length, 0, 'Console warnings found: ' + consoleWarnings.join('; '));
    assert.equal(pageErrors.length, 0, 'Page uncaught errors found: ' + pageErrors.join('; '));
    assert.equal(browserLogs.length, 0, 'Browser log warnings/errors found: ' + browserLogs.join('; '));
    console.log(`\nALL ${checks} LIVE HEADLESS CHROME CHECKS PASSED (${versionInfo.product}, 0 console errors/warnings, 0 page errors).`);
  } finally {
    if (cdp) try { cdp.close(); } catch {}
    if (proc) try { proc.kill('SIGKILL'); } catch {}
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
