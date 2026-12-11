console.log('[WeavyClips] Background service worker started');

importScripts('appearance.js');
importScripts('factory.js');
importScripts('clips.js');
// Native side panel is the default UI; no extra tab/window on toolbar click.
// Toolbar behavior follows the saved opening preference.

function sendDebuggerCommand(tabId, method, params = {}) {
  return new Promise((resolve, reject) => {
    chrome.debugger.sendCommand({ tabId }, method, params, (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(result);
    });
  });
}

function attachDebugger(tabId) {
  return new Promise((resolve, reject) => {
    chrome.debugger.attach({ tabId }, '1.3', () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

function detachDebugger(tabId) {
  return new Promise((resolve) => {
    chrome.debugger.detach({ tabId }, () => {
      void chrome.runtime.lastError;
      resolve();
    });
  });
}

function isWeavyTabUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname === 'app.weavy.ai';
  } catch {
    return false;
  }
}

const debuggerQueues = new Map();
function runSerializedDebuggerShortcut(tabId, key) {
  const previous = debuggerQueues.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => forceSystemShortcut(tabId, key));
  debuggerQueues.set(tabId, next);
  next.finally(() => {
    if (debuggerQueues.get(tabId) === next) debuggerQueues.delete(tabId);
  });
  return next;
}

async function forceSystemShortcut(tabId, key) {
  await attachDebugger(tabId);

  try {
    const isMac = /Mac/i.test(navigator.userAgent || '');
    const modifier = isMac ? 4 : 2;
    const modifierKey = isMac ? 'Meta' : 'Control';
    const modifierCode = isMac ? 'MetaLeft' : 'ControlLeft';
    const modifierVirtualKeyCode = isMac ? 91 : 17;
    const normalizedKey = String(key).toLowerCase();
    const keyCode = normalizedKey === 'c' ? 67 : 86;
    const code = normalizedKey === 'c' ? 'KeyC' : 'KeyV';

    await sendDebuggerCommand(tabId, 'Page.enable');
    await sendDebuggerCommand(tabId, 'Page.bringToFront');
    await new Promise(resolve => setTimeout(resolve, 80));

    await sendDebuggerCommand(tabId, 'Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: modifierKey,
      code: modifierCode,
      windowsVirtualKeyCode: modifierVirtualKeyCode,
      nativeVirtualKeyCode: modifierVirtualKeyCode,
      modifiers: modifier
    });

    await sendDebuggerCommand(tabId, 'Input.dispatchKeyEvent', {
      type: 'rawKeyDown',
      key: normalizedKey,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers: modifier
    });

    await sendDebuggerCommand(tabId, 'Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: normalizedKey,
      code,
      windowsVirtualKeyCode: keyCode,
      nativeVirtualKeyCode: keyCode,
      modifiers: modifier
    });

    await sendDebuggerCommand(tabId, 'Input.dispatchKeyEvent', {
      type: 'keyUp',
      key: modifierKey,
      code: modifierCode,
      windowsVirtualKeyCode: modifierVirtualKeyCode,
      nativeVirtualKeyCode: modifierVirtualKeyCode,
      modifiers: 0
    });

    await new Promise(resolve => setTimeout(resolve, normalizedKey === 'c' ? 120 : 80));
  } finally {
    await detachDebugger(tabId);
  }
}


function sendTabMessage(tabId, message) {
  return new Promise(resolve => {
    chrome.tabs.sendMessage(tabId, message, response => {
      if (chrome.runtime.lastError) {
        resolve({ success: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { success: true });
    });
  });
}

function getProjectKeyFromUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return `${url.origin}${url.pathname.split('/').slice(0, 4).join('/')}`;
  } catch {
    return null;
  }
}

function getDefaultDockCssFromSettings(settings = {}) {
  const horizontalAnchor = settings.defaultDockHorizontalAnchor || 'center';
  const verticalAnchor = settings.defaultDockVerticalAnchor || 'bottom';
  const horizontalOffset = Number.isFinite(Number(settings.defaultDockHorizontalOffset)) ? Number(settings.defaultDockHorizontalOffset) : 140;
  const verticalOffset = Number.isFinite(Number(settings.defaultDockVerticalOffset)) ? Number(settings.defaultDockVerticalOffset) : 11;
  const css = { left: 'auto', right: 'auto', top: 'auto', bottom: 'auto' };
  if (horizontalAnchor === 'left') css.left = `${horizontalOffset}px`;
  else if (horizontalAnchor === 'right') css.right = `${horizontalOffset}px`;
  else css.left = `calc(50% + ${horizontalOffset}px)`;
  if (verticalAnchor === 'top') css.top = `${verticalOffset}px`;
  else if (verticalAnchor === 'center') css.top = `calc(50% + ${verticalOffset}px)`;
  else css.bottom = `${verticalOffset}px`;
  return css;
}

let storageWriteQueue = Promise.resolve();

async function applyDefaultDockToOpenWeavyTabs() {
  const tabs = await chrome.tabs.query({ url: '*://app.weavy.ai/*' });
  if (!tabs.length) return { success: false, error: 'No Weavy tabs', tabs: 0 };

  const persist = storageWriteQueue.then(async () => {
    const stored = await chrome.storage.local.get(['settings', 'dockPositions']);
    const settings = stored.settings || {};
    const css = getDefaultDockCssFromSettings(settings);
    const revision = (Number(settings._revision) || 0) + 1;
    const valuesToStore = {
      settings: {
        ...settings,
        dockLeft: css.left,
        dockRight: css.right,
        dockTop: css.top,
        dockBottom: css.bottom,
        _revision: revision
      }
    };

    // Persist the reset per path first. This also covers discarded/suspended tabs:
    // when they wake up, the content script loads the already-reset position.
    if (settings.perProjectPosition !== false) {
      const map = { ...(stored.dockPositions || {}) };
      for (const tab of tabs) {
        const key = getProjectKeyFromUrl(tab.url);
        if (key) map[key] = { ...css };
      }
      valuesToStore.dockPositions = map;
    }

    await chrome.storage.local.set(valuesToStore);
  });
  storageWriteQueue = persist.catch(() => {});
  await persist;

  const results = await Promise.all(tabs.map(tab => sendTabMessage(tab.id, { action: 'applyDefaultDock' })));
  const immediate = results.filter(result => result?.success).length;
  return { success: true, tabs: tabs.length, immediate };
}

function patchClips(operations) {
  const write=storageWriteQueue.then(async()=>{
    if(!Array.isArray(operations)||operations.length>100000)throw new Error('Invalid clip operations');
    const stored=await chrome.storage.local.get(['clips','clipsRevision']);
    const clips=WeavyClips.apply(stored.clips||[],operations);
    const revision=(Number(stored.clipsRevision)||0)+1;
    await chrome.storage.local.set({clips,clipsRevision:revision});
    return revision;
  });
  storageWriteQueue=write.catch(()=>{});
  return write;
}
function patchSettings(patch) {
  const write = storageWriteQueue.then(async () => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid settings patch');
    }
    const safePatch = Object.fromEntries(
      Object.entries(patch).filter(([k]) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype')
    );
    const stored = await chrome.storage.local.get('settings');
    const revision = (Number(stored.settings?._revision) || 0) + 1;
    await chrome.storage.local.set({settings:{...(stored.settings || {}), ...safePatch, _revision:revision}});
    if(Object.hasOwn(safePatch,'settingsOpenMode'))await configureOptions(safePatch.settingsOpenMode);
    return revision;
  });
  storageWriteQueue = write.catch(() => {});
  return write;
}

function mutatePreset(message) {
  const write = storageWriteQueue.then(async()=>{
    const stored = await chrome.storage.local.get('appearancePresets');
    let presets = WeavyAppearance.sanitizePresets(stored.appearancePresets);
    const id = message.id;
    if (message.operation === 'delete') presets = presets.filter(p=>p.id!==id);
    else if (message.operation === 'import') {
      const incoming=WeavyAppearance.sanitizePresets(message.presets);
      const ids=new Set(presets.map(p=>p.id));
      presets.push(...incoming.filter(p=>!ids.has(p.id)));
    } else {
      const name=String(message.name||'').trim().slice(0,60);
      if (!name) throw new Error('Enter a preset name');
      const item={id:message.operation==='create' ? 'custom-'+crypto.randomUUID() : id,name,values:WeavyAppearance.snapshot(message.values)};
      if(message.operation==='create') presets.push(item);
      else if(message.operation==='update') {
        const index=presets.findIndex(p=>p.id===id);
        if(index<0) throw new Error('This preset no longer exists');
        presets[index]=item;
      } else throw new Error('Unknown preset action');
      await chrome.storage.local.set({appearancePresets:presets});
      return {presets,selectedId:item.id};
    }
    await chrome.storage.local.set({appearancePresets:presets});
    return {presets};
  });
  storageWriteQueue=write.catch(()=>{});
  return write;
}

let settingsOpenMode='tab',defaultsReady=null,defaultsLoaded=false;
async function configureOptions(mode){
  settingsOpenMode=mode==='sidePanel'?'sidePanel':'tab';
  if(chrome.sidePanel?.setPanelBehavior){
    await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:settingsOpenMode==='sidePanel'});
  }
}
function ensureDefaults(){
  if(defaultsReady)return defaultsReady;
  const write=storageWriteQueue.then(async()=>{
    const stored=await chrome.storage.local.get(['clips','settings','factorySeedVersion']);
    const values={};
    if(!Object.hasOwn(stored,'clips')||!stored.settings){
      const response=await fetch(chrome.runtime.getURL('default-backup.json'));
      if(!response.ok)throw new Error('Could not load bundled defaults');
      const seed=WeavyClips.validateBackup(await response.json());
      if(!Object.hasOwn(stored,'clips')){values.clips=seed.clips;values.clipsRevision=1;}
      if(!stored.settings)values.settings=cleanSettings(seed.settings||{},WeavyDefaults.settings);
    }
    if(!stored.factorySeedVersion)values.factorySeedVersion=1;
    if(Object.keys(values).length)await chrome.storage.local.set(values);
    await configureOptions((values.settings||stored.settings||{}).settingsOpenMode);
    defaultsLoaded=true;
  });
  storageWriteQueue=write.catch(()=>{});
  defaultsReady=write.catch(error=>{defaultsReady=null;throw error});return defaultsReady;
}
function cleanSettings(raw,previous={}){
  const known=Object.fromEntries(Object.keys(WeavyDefaults.settings).filter(k=>Object.hasOwn(raw,k)).map(k=>[k,raw[k]]));
  const settings=WeavyAppearance.normalize({...WeavyDefaults.settings,...previous,...known,settingsSchemaVersion:8});
  settings.settingsOpenMode=settings.settingsOpenMode==='sidePanel'?'sidePanel':'tab';
  return settings;
}
function importBackup(data){
  const write=storageWriteQueue.then(async()=>{
    if(data==null){const response=await fetch(chrome.runtime.getURL('default-backup.json'));if(!response.ok)throw new Error('Could not load bundled defaults');data=await response.json();}
    const backup=WeavyClips.validateBackup(data);
    const stored=await chrome.storage.local.get(['clips','clipsRevision','settings','appearancePresets','customDefaults']);
    const clips=stored.clips||[],ids=new Set(clips.map(c=>c.id)),incoming=backup.clips.filter(c=>!ids.has(c.id));
    const maxOrder=clips.reduce((n,c)=>Math.max(n,Number(c.sortOrder)||0),-1);
    incoming.forEach((c,i)=>c.sortOrder=maxOrder+i+1);
    const settings=backup.settings?cleanSettings(backup.settings,stored.settings):stored.settings;
    if(settings)settings._revision=(Number(stored.settings?._revision)||0)+1;
    const presets=WeavyAppearance.sanitizePresets(stored.appearancePresets),presetIds=new Set(presets.map(p=>p.id));
    presets.push(...WeavyAppearance.sanitizePresets(backup.appearancePresets).filter(p=>!presetIds.has(p.id)));
    const nextStore={clips:[...clips,...incoming],clipsRevision:(Number(stored.clipsRevision)||0)+1,appearancePresets:presets};
    if(settings)nextStore.settings=settings;
    if(backup.customDefaults&&typeof backup.customDefaults==='object'&&!Array.isArray(backup.customDefaults)){
      try{nextStore.customDefaults={...(stored.customDefaults||{}),...WeavyDefaults.parseSnapshot({values:backup.customDefaults}).values};}catch{}
    }
    await chrome.storage.local.set(nextStore);
    await configureOptions(settings?.settingsOpenMode);
    return {added:incoming.length,skipped:backup.clips.length-incoming.length};
  });
  storageWriteQueue=write.catch(()=>{});return write;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || sender?.id !== chrome.runtime.id) return false;
  if (msg.action === 'patchClips') {
    patchClips(msg.operations).then(revision=>sendResponse({success:true,revision})).catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'presetMutation') {
    mutatePreset(msg).then(result=>sendResponse({success:true,...result})).catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'patchSettings') {
    patchSettings(msg.patch || {}).then(revision => sendResponse({success:true,revision}))
      .catch(error => sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'setCustomDefaults') {
    const write = storageWriteQueue.then(async () => {
      const parsed = WeavyDefaults.parseSnapshot({ values: msg.values || {} });
      const stored = await chrome.storage.local.get('customDefaults');
      const next = { ...(stored.customDefaults || {}), ...parsed.values };
      await chrome.storage.local.set({ customDefaults: next });
      return next;
    });
    storageWriteQueue = write.catch(() => {});
    write.then(customDefaults => sendResponse({ success: true, customDefaults }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  if (msg.action === 'clearCustomDefaults') {
    const write = storageWriteQueue.then(async () => {
      if (typeof chrome.storage.local.remove === 'function') await chrome.storage.local.remove('customDefaults');
      else await chrome.storage.local.set({ customDefaults: null });
    });
    storageWriteQueue = write.catch(() => {});
    write.then(() => sendResponse({ success: true }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (msg.action === 'initializeDefaults') {
    ensureDefaults().then(()=>sendResponse({success:true})).catch(error=>sendResponse({success:false,error:error.message}));return true;
  }
  if (msg.action === 'importBackup' || msg.action === 'applyFactoryDefaults') {
    importBackup(msg.action==='applyFactoryDefaults'?null:msg.data).then(result=>sendResponse({success:true,...result})).catch(error=>sendResponse({success:false,error:error.message}));return true;
  }
  if (msg.action === 'openOptions') {
    const openByMode = mode => {
      if (mode === 'sidePanel') {
        if (sender.tab?.windowId == null) { sendResponse({ success: false, error: 'Open from a Weavy tab' }); return; }
        // Keep sidePanel.open directly in the user-gesture message handler.
        chrome.sidePanel.open({ windowId: sender.tab.windowId })
          .then(() => sendResponse({ success: true }))
          .catch(error => sendResponse({ success: false, error: error.message }));
      } else {
        chrome.runtime.openOptionsPage()
          .then(() => sendResponse({ success: true }))
          .catch(error => sendResponse({ success: false, error: error.message }));
      }
    };
    if (msg.mode === 'sidePanel' || msg.mode === 'tab') {
      openByMode(msg.mode);
    } else if (defaultsLoaded) {
      openByMode(settingsOpenMode);
    } else {
      ensureDefaults().then(() => {
        if (settingsOpenMode === 'sidePanel' && sender.tab?.windowId != null) {
          chrome.sidePanel.open({ windowId: sender.tab.windowId })
            .then(() => sendResponse({ success: true }))
            .catch(() => chrome.runtime.openOptionsPage().then(() => sendResponse({ success: true })).catch(e => sendResponse({ success: false, error: e.message })));
        } else {
          openByMode(settingsOpenMode);
        }
      }).catch(error => sendResponse({ success: false, error: error.message }));
    }
    return true;
  }

  if (msg.action === 'applyDefaultDockAll') {
    applyDefaultDockToOpenWeavyTabs()
      .then(sendResponse)
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }

  if (msg.action === 'forceSystemCopy' || msg.action === 'forceSystemPaste') {
    const tabId = sender.tab?.id;
    if (!tabId || !isWeavyTabUrl(sender.tab?.url || sender.url || '')) {
      sendResponse({ success: false, error: 'No Weavy source tab available' });
      return true;
    }

    const key = msg.action === 'forceSystemCopy' ? 'c' : 'v';
    console.log(`[WeavyClips] Executing debugger Ctrl/Cmd+${key.toUpperCase()}`);
    runSerializedDebuggerShortcut(tabId, key)
      .then(() => sendResponse({ success: true }))
      .catch((error) => {
        console.error('[WeavyClips] Debugger shortcut error:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true;
  }

  return false;
});

chrome.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch(console.error);
});

chrome.runtime.onStartup?.addListener(() => {
  ensureDefaults().catch(console.error);
});

chrome.tabs?.onRemoved?.addListener(tabId => {
  debuggerQueues.delete(tabId);
});

// Native toolbar clicks open the panel when configured by Chrome, or a full tab.
chrome.action?.onClicked.addListener(async()=>{
  try {
    await ensureDefaults();
    if(settingsOpenMode!=='sidePanel')await chrome.runtime.openOptionsPage();
  } catch (error) {
    console.error('[WeavyClips] Toolbar action failed:', error);
  }
});
ensureDefaults().catch(console.error);
