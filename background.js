console.log('[WeavyClips] Background service worker started');

importScripts('appearance.js');
importScripts('factory.js');
importScripts('clips.js');
importScripts('transfer.js');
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
function runSerializedDebuggerShortcut(tabId, key, sourceUrl) {
  const previous = debuggerQueues.get(tabId) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => forceSystemShortcut(tabId, key, sourceUrl));
  debuggerQueues.set(tabId, next);
  const clear = () => {
    if (debuggerQueues.get(tabId) === next) debuggerQueues.delete(tabId);
  };
  next.then(clear, clear);
  return next;
}

async function forceSystemShortcut(tabId, key, sourceUrl) {
  // The queued request may outlive the source document. Never bring a
  // background tab to the front, or send keystrokes to a new project.
  async function checkTab() {
    if (!chrome.tabs?.get) return;
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || tab.discarded || tab.pendingUrl || tab.url !== sourceUrl || !isWeavyTabUrl(tab.url))
      throw Error('Return to the original Weavy tab');
  }
  await checkTab();
  await attachDebugger(tabId);
  try {
    await checkTab();
    const mac = /Mac/i.test(navigator.userAgent || '');
    const modifiers = mac ? 4 : 2;
    const command = (type,key,code,number,mask=modifiers) =>
      sendDebuggerCommand(tabId,'Input.dispatchKeyEvent',{
        type,key,code,modifiers:mask,windowsVirtualKeyCode:number,nativeVirtualKeyCode:number
      });
    const modifier = mac ? ['Meta','MetaLeft',91] : ['Control','ControlLeft',17];
    const letter = key==='c' ? ['c','KeyC',67] : ['v','KeyV',86];
    await command('rawKeyDown', ...modifier);
    try {
      await command('rawKeyDown', ...letter);
      await command('keyUp', ...letter);
    } finally {
      await command('keyUp', ...modifier, 0);
    }
    await new Promise(resolve => setTimeout(resolve, key==='c' ? 120 : 80));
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
    const structural=operations.some(op=>op.kind==='add'||op.kind==='delete');
    const stored=await chrome.storage.local.get(structural?['clips','clipsRevision','captureHistory']:['clips','clipsRevision']);
    const clips=WeavyClips.apply(stored.clips||[],operations,{validate:true});
    const revision=(Number(stored.clipsRevision)||0)+1;
    const values={clips,clipsRevision:revision};
    if (structural) {
      const known=new Set((stored.clips||[]).map(c=>c.id));
      const added=clips.filter(c=>!known.has(c.id)).map(c=>c.id);
      values.captureHistory=WeavyClips.recordHistory(stored,clips,added);
    }
    await chrome.storage.local.set(values);
    return revision;
  });
  storageWriteQueue=write.catch(()=>{});
  return write;
}
// Keep reservations, clears and captures on the same writer as clip edits.
// The queue is ephemeral. All cross-wake state is committed before replying.
function captureTransaction(message) {
  const write=storageWriteQueue.then(async()=>{
    if (message.action==='reserveDownloadNumber') {
      const {downloadCounter}=await chrome.storage.local.get('downloadCounter');
      const number=WeavyTransfer.nextNumber(downloadCounter);
      await chrome.storage.local.set({downloadCounter:number});
      return {number};
    }
    if (message.action==='clearCaptureHistory') {
      const stored=await chrome.storage.local.get('captureHistory');
      if (!stored.captureHistory) Object.assign(stored,await chrome.storage.local.get('clips'));
      const captureHistory=WeavyClips.clearHistory(stored,message);
      await chrome.storage.local.set({captureHistory});
      return {captureHistory};
    }
    const stored=await chrome.storage.local.get(['clips','clipsRevision','captureHistory','settings','iconCounters']);
    const {values,reply}=WeavyClips.planCapture(stored,message.items);
    if (values) await chrome.storage.local.set(values);
    return reply;
  });
  storageWriteQueue=write.catch(()=>{});
  return write;
}

const coordinates=['dockLeft','dockTop','dockRight','dockBottom'];
function validPosition(value) {
  return typeof value==='string' && /^(?:auto|-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px|calc\(50% [+-] -?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px\))$/i.test(value);
}
function validatedPatch(raw, strict=true) {
  const values={};
  for (const [k,v] of Object.entries(raw)) {
    if (!Object.hasOwn(WeavyDefaults.settings,k)) continue;
    if (k==='settingsSchemaVersion') {values[k]=8;continue;}
    if (coordinates.includes(k)) {
      if (validPosition(v)) values[k]=v;
      else if(strict) throw Error('Invalid dock position');
      continue;
    }
    const check=WeavyDefaults.sanitizeSettingEntry(k,v);
    if (check.valid) values[k]=check.value;
    else if(strict) throw Error('Invalid value for '+k);
  }
  return values;
}

// Serialize read-modify-write with settings, reset-all and other tabs.
function saveProjectPosition(sender,position) {
  const url=sender.url||sender.tab?.url;
  const write=storageWriteQueue.then(async()=>{
    if(!isWeavyTabUrl(url)||sender.frameId>0) throw Error('Invalid project');
    const entry={};
    for (const k of ['left','top','right','bottom']) {
      if(!validPosition(position?.[k])) throw Error('Invalid project position');
      entry[k]=position[k];
    }
    const {dockPositions={},settings={}}=await chrome.storage.local.get(['dockPositions','settings']);
    if(settings.perProjectPosition===false) return;
    await chrome.storage.local.set({dockPositions:{...dockPositions,[getProjectKeyFromUrl(url)]:entry}});
  });
  storageWriteQueue=write.catch(()=>{});
  return write;
}
function patchSettings(patch, ifRevision) {
  const write = storageWriteQueue.then(async () => {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      throw new Error('Invalid settings patch');
    }
    const safePatch = validatedPatch(patch);
    const stored = await chrome.storage.local.get('settings');
    const current = Number(stored.settings?._revision) || 0;
    if (ifRevision!==undefined && (!Number.isSafeInteger(ifRevision) || ifRevision!==current))
      throw Error('Settings changed. Review the changes and retry.');
    const revision = current + 1;
    await chrome.storage.local.set({settings:{...(stored.settings || {}), ...safePatch, _revision:revision}});
    if('settingsOpenMode' in safePatch || 'toolbarPopup' in safePatch)
      await configureOptions({...stored.settings,...safePatch});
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
async function configureOptions(settings={}){
  settingsOpenMode=settings.settingsOpenMode==='sidePanel'?'sidePanel':'tab';
  const popup=settings.toolbarPopup === true;
  await chrome.action?.setPopup?.({popup:popup?'popup.html':''});
  if(chrome.sidePanel?.setPanelBehavior){
    await chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:!popup && settingsOpenMode==='sidePanel'});
  }
}
function ensureDefaults(){
  if(defaultsReady)return defaultsReady;
  const write=storageWriteQueue.then(async()=>{
    // On modern Chrome, avoid deserializing every image on a cold worker start.
    const keys=await chrome.storage.local.getKeys?.();
    const stored=await chrome.storage.local.get(keys?.includes('clips')
      ? ['settings','factorySeedVersion'] : ['clips','settings','factorySeedVersion']);
    const hasClips=keys?.includes('clips') || Object.hasOwn(stored,'clips');
    const values={};
    if(!hasClips||!stored.settings){
      const response=await fetch(chrome.runtime.getURL('default-backup.json'));
      if(!response.ok)throw new Error('Could not load bundled defaults');
      const seed=WeavyClips.validateBackup(await response.json());
      if(!hasClips){values.clips=seed.clips;values.clipsRevision=1;}
      if(!stored.settings)values.settings=cleanSettings(seed.settings||{},WeavyDefaults.settings);
    }
    if(!stored.factorySeedVersion)values.factorySeedVersion=1;
    if(Object.keys(values).length)await chrome.storage.local.set(values);
    await configureOptions(values.settings||stored.settings);
    defaultsLoaded=true;
  });
  storageWriteQueue=write.catch(()=>{});
  defaultsReady=write.catch(error=>{defaultsReady=null;throw error});return defaultsReady;
}
function cleanSettings(raw,previous={}){
  const known=validatedPatch(raw,false);
  const settings=WeavyAppearance.normalize({...WeavyDefaults.settings,...previous,...known,settingsSchemaVersion:8});
  settings.settingsOpenMode=settings.settingsOpenMode==='sidePanel'?'sidePanel':'tab';
  return settings;
}
function importBackup(data, factory=false){
  const write=storageWriteQueue.then(async()=>{
    if(factory){const response=await fetch(chrome.runtime.getURL('default-backup.json'));if(!response.ok)throw new Error('Could not load bundled defaults');data=await response.json();}
    const backup=WeavyClips.validateBackup(data);
    const stored=await chrome.storage.local.get(['clips','clipsRevision','settings','appearancePresets','customDefaults','captureHistory']);
    const clips=stored.clips||[],ids=new Set(clips.map(c=>c.id)),incoming=backup.clips.filter(c=>!ids.has(c.id));
    const maxOrder=clips.reduce((n,c)=>Math.max(n,Number(c.sortOrder)||0),-1);
    incoming.forEach((c,i)=>c.sortOrder=maxOrder+i+1);
    const settings=backup.settings?cleanSettings(backup.settings,stored.settings):null;
    if(settings)settings._revision=(Number(stored.settings?._revision)||0)+1;
    const presets=WeavyAppearance.sanitizePresets(stored.appearancePresets),presetIds=new Set(presets.map(p=>p.id));
    presets.push(...WeavyAppearance.sanitizePresets(backup.appearancePresets).filter(p=>!presetIds.has(p.id)));
    const nextStore={clips:[...clips,...incoming],clipsRevision:(Number(stored.clipsRevision)||0)+1,appearancePresets:presets};
    if (!stored.captureHistory) nextStore.captureHistory=WeavyClips.historyFor(clips);
    if(settings)nextStore.settings=settings;
    if(backup.customDefaults&&typeof backup.customDefaults==='object'&&!Array.isArray(backup.customDefaults)){
      try{nextStore.customDefaults={...(stored.customDefaults||{}),...WeavyDefaults.parseSnapshot({values:backup.customDefaults}).values};}catch{}
    }
    await chrome.storage.local.set(nextStore);
    if(settings)await configureOptions(settings);
    return {added:incoming.length,skipped:backup.clips.length-incoming.length};
  });
  storageWriteQueue=write.catch(()=>{});return write;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || sender?.id !== chrome.runtime.id) return false;
  if (msg.action === 'writeClipboard') {
    const ownPage = sender.url?.startsWith('chrome-extension://'+chrome.runtime.id+'/');
    const activeCanvas = isWeavyTabUrl(sender.url) && sender.tab?.active && sender.tab.url===sender.url;
    if (sender.frameId>0 || (!ownPage && !activeCanvas) ||
        !['text','json','image'].includes(msg.type) || typeof msg.content!=='string') {
      sendResponse({success:false,error:'Invalid clipboard request'});
      return true;
    }
    WeavyTransfer.write({type:msg.type,content:msg.content},{allowWorker:false})
      .then(()=>sendResponse({success:true}))
      .catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (['captureClips','clearCaptureHistory','reserveDownloadNumber'].includes(msg.action)) {
    if (sender.frameId>0 || (sender.url && !sender.url.startsWith('chrome-extension://'+chrome.runtime.id+'/') && !isWeavyTabUrl(sender.url))) {
      sendResponse({success:false,error:'Invalid capture source'});return true;
    }
    captureTransaction(msg).then(result=>sendResponse({success:true,...result}))
      .catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'saveProjectPosition') {
    saveProjectPosition(sender,msg.position).then(()=>sendResponse({success:true}))
      .catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'patchClips') {
    patchClips(msg.operations).then(revision=>sendResponse({success:true,revision})).catch(error=>sendResponse({success:false,error:error.message,blockedIndex:error.blockedIndex}));
    return true;
  }
  if (msg.action === 'presetMutation') {
    mutatePreset(msg).then(result=>sendResponse({success:true,...result})).catch(error=>sendResponse({success:false,error:error.message}));
    return true;
  }
  if (msg.action === 'patchSettings') {
    patchSettings(msg.patch,msg.ifRevision).then(revision => sendResponse({success:true,revision}))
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
    importBackup(msg.data,msg.action==='applyFactoryDefaults').then(result=>sendResponse({success:true,...result})).catch(error=>sendResponse({success:false,error:error.message}));return true;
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
    const sourceUrl = sender.url || sender.tab?.url;
    if (!Number.isInteger(tabId) || sender.frameId>0 || !isWeavyTabUrl(sourceUrl) ||
        (sender.tab?.url && sourceUrl!==sender.tab.url) || sender.tab.active===false) {
      sendResponse({ success: false, error: 'No Weavy source tab available' });
      return true;
    }

    const key = msg.action === 'forceSystemCopy' ? 'c' : 'v';
    console.log(`[WeavyClips] Executing debugger Ctrl/Cmd+${key.toUpperCase()}`);
    runSerializedDebuggerShortcut(tabId, key, sourceUrl)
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
