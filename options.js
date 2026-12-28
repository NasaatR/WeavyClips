console.log('[WeavyClips] Options v2 loaded');

const DEFAULT_SETTINGS = WeavyDefaults.settings;

let state = { clips: [], settings: { ...DEFAULT_SETTINGS }, search: '', filter: 'all', groupFilter: 'all', sort: 'manual' };
let customDefaults = null;

function validatedDefaults(values) {
  try { return WeavyDefaults.parseSnapshot({values}).values; }
  catch { return null; }
}
function getEffectiveDefault(key) {
  return customDefaults && Object.hasOwn(customDefaults, key) ? customDefaults[key] : DEFAULT_SETTINGS[key];
}
function hasCustomDefaults() {
  return !!customDefaults && Object.keys(customDefaults).some(k => Object.hasOwn(DEFAULT_SETTINGS, k) && customDefaults[k] !== DEFAULT_SETTINGS[k]);
}

const clipStore = new WeavyClips.Client({
  get: () => state.clips,
  set: clips => { state.clips = clips; scheduleClipsRender(); },
  status: status => {
    if (status==='locked') notify('Another window locked this clip. The original was kept.');
    const label = document.getElementById('clips-save-status');
    const retry = document.getElementById('retry-clips-btn');
    if (label) { label.hidden = status !== 'error'; label.textContent = 'Clips could not be saved'; }
    if (retry) retry.hidden = status !== 'error';
  }
});

const PRESET_ICONS = ['📦','🔥','⚡','🎨','🖼','📝','✨','🎯','💡','🔷','⭐','🚀','🎬','❤️','💎','🌊'];
const QUICK_SWATCHES = ['#0f0f0f','#161616','#1e1e1e','#2b2b2b','#525252','#888888','#b5b5b5','#ffffff',
  '#e23445','#f59e0b','#22c55e','#3b82f6','#6366f1','#a855f7','#ec4899','#14b8a6'];

function normalizeSettings(raw = {}) {
  const { settings, changed } = WeavyDefaults.migrateSettings(raw);
  if (changed) {
    const patch = { ...settings };
    delete patch._revision;
    chrome.runtime.sendMessage({ action: 'patchSettings', patch, ifRevision: Number(raw?._revision)||0 }).catch(() => {});
  }
  return settings;
}

function normalizeClips() {
  let changed = false;
  state.clips.forEach((clip, i) => {
    if (!Number.isFinite(clip.sortOrder)) { clip.sortOrder = i; changed = true; }
    if (!Array.isArray(clip.versions)) { clip.versions = []; changed = true; }
    if (clip.locked == null) { clip.locked = false; changed = true; }
    if (clip.group == null) { clip.group = ''; changed = true; }
    if ('pasteMethodOverride' in clip) { delete clip.pasteMethodOverride; changed = true; }
  });
  state.clips.sort((a, b) => (a.sortOrder - b.sortOrder) || ((a.createdAt || 0) - (b.createdAt || 0)));
  state.clips.forEach((c, i) => { if (c.sortOrder !== i) { c.sortOrder = i; changed = true; } });
  if (changed) saveClips(true);
}

function saveClips(immediate = false) {
  return clipStore.save(immediate);
}

let settingsSnapshot = {};
let acknowledgedRevision = 0;
let latestSettingsEvent = null;
const settingsJobs = [];
let savingSettings = false;
function saveSettings() {
  const patch = Object.fromEntries(Object.entries(state.settings).filter(([k, v]) => k !== '_revision' && v !== settingsSnapshot[k]));
  settingsSnapshot = { ...state.settings };
  if (!Object.keys(patch).length) return;
  // Collapse pending slider frames; keep the in-flight patch until acknowledged.
  if (settingsJobs.length > 1) Object.assign(settingsJobs[settingsJobs.length - 1], patch);
  else settingsJobs.push(patch);
  drainSettings();
}
let settingsDrain = null;
function drainSettings() {
  if (savingSettings) return settingsDrain;
  if (!settingsJobs.length) return Promise.resolve(true);
  settingsDrain = writeSettings();
  return settingsDrain;
}
async function flushAll() {
  const ok=await drainSettings();
  return ok && !settingsJobs.length && await clipStore.flush() && !settingsJobs.length;
}
async function writeSettings() {
  savingSettings = true;
  const status = document.getElementById('settings-save-status');
  const retryBtn = document.getElementById('retry-settings-btn');
  if (status) { status.dataset.state = 'saving'; status.textContent = 'Saving…'; }
  if (retryBtn) retryBtn.hidden = true;
  try {
    while (settingsJobs.length) {
      const response = await chrome.runtime.sendMessage({ action: 'patchSettings', patch: settingsJobs[0] });
      if (!response?.success) throw new Error(response?.error || 'Could not save');
      acknowledgedRevision = Math.max(acknowledgedRevision, Number(response.revision) || 0);
      settingsJobs.shift();
      // onChanged can deliver a later writer while our acknowledgement is in transit.
      if (latestSettingsEvent?._revision > response.revision) receiveSettings(latestSettingsEvent);
      latestSettingsEvent = null;
    }
    if (status) { status.dataset.state = 'saved'; status.textContent = 'All changes saved'; }
    if (retryBtn) retryBtn.hidden = true;
    return true;
  } catch (error) {
    if (status) { status.dataset.state = 'error'; status.textContent = 'Save failed'; }
    if (retryBtn) retryBtn.hidden = false;
    console.error('[WeavyClips]', error);
    return false;
  } finally { savingSettings = false; }
}

function esc(v = '') { return WeavyUI.escape(v); }
function fmt(ts) { return WeavyUI.formatDate(ts); }
function preview(content) { const s = typeof content === 'string' ? content : JSON.stringify(content); return (s || '').slice(0, 120).replace(/\s+/g, ' '); }
function ensureVersions(c) { if (!Array.isArray(c.versions)) c.versions = []; return c.versions; }
function snapshot(c) { return { id: crypto.randomUUID(), type: c.type, content: c.content, savedAt: c.updatedAt || c.createdAt || Date.now() }; }
function trimVersions(c) { const max = WeavyDefaults.resolveMaxVersions(state.settings.maxVersions, 25); if (max > 0 && ensureVersions(c).length > max) c.versions.splice(0, c.versions.length - max); }
function diffSummary(aType, aContent, bType, bContent) {
  if (aType !== bType) return `Type: ${aType} → ${bType}`;
  if (aType === 'image') return aContent === bContent ? 'No image change' : 'Image content changed';
  if (aType === 'json') {
    try {
      const a = JSON.parse(aContent), b = JSON.parse(bContent);
      const ak = new Set(Object.keys(a || {})), bk = new Set(Object.keys(b || {}));
      const added = [...bk].filter(k => !ak.has(k));
      const removed = [...ak].filter(k => !bk.has(k));
      const changed = [...ak].filter(k => bk.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]));
      const parts = [];
      if (added.length) parts.push(`+ ${added.slice(0, 6).join(', ')}`);
      if (removed.length) parts.push(`− ${removed.slice(0, 6).join(', ')}`);
      if (changed.length) parts.push(`~ ${changed.slice(0, 6).join(', ')}`);
      return parts.join(' · ') || 'No structural change';
    } catch {}
  }
  const a = String(aContent || '').split('\n'), b = String(bContent || '').split('\n');
  let same = 0; const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] === b[i]) same++;
  return `${a.length} → ${b.length} lines · ${Math.max(a.length, b.length) - same} changed/added`;
}

const readClipboard = () => WeavyTransfer.read();

async function updateClipFromClipboard(clip) {
  if (clip.locked) throw new Error('Clip is locked');
  const previous = clip.content;
  const data = await readClipboard();
  if (!state.clips.includes(clip) || clip.locked || previous!==clip.content) throw Error('Clip changed. Retry the update.');
  if (!data?.content) throw new Error('Clipboard empty');
  if (clip.type===data.type && clip.content===data.content) return false;
  ensureVersions(clip).push(snapshot(clip)); trimVersions(clip);
  clip.type = data.type; clip.content = data.content; clip.updatedAt = Date.now();
  if(!await saveClips(true)) throw Error('Update pending. Retry clip save.');
  return true;
}
function restoreVersion(clip, v) {
  if (clip.locked) return false;
  ensureVersions(clip).push(snapshot(clip)); trimVersions(clip);
  clip.type = v.type; clip.content = v.content; clip.updatedAt = Date.now();
  saveClips(true); return true;
}

function getClipGroups() {
  return [...new Set(state.clips.map(c => (c.group || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
let lastGroupsSignature = null;
function updateGroupControls() {
  const groups = getClipGroups();
  const sig = groups.join('\0');
  const select = document.getElementById('clips-group-filter');
  if (select && sig !== lastGroupsSignature) {
    state.groupFilter = WeavyUI.populateGroups(select, groups, state.groupFilter);
  }
  const datalist = document.getElementById('wc-group-suggestions');
  if (datalist && sig !== lastGroupsSignature) {
    datalist.innerHTML = groups.map(g => `<option value="${esc(g)}"></option>`).join('');
  }
  lastGroupsSignature = sig;
}

function getFilteredClips() {
  const ordered = [...state.clips].sort((a, b) => {
    if (state.sort === 'updated') return (Number(b.updatedAt || b.createdAt || 0) - Number(a.updatedAt || a.createdAt || 0)) || (a.sortOrder - b.sortOrder);
    if (state.sort === 'recent') return (b.lastUsedAt||0)-(a.lastUsedAt||0) || a.sortOrder-b.sortOrder;
    if (state.sort === 'used') return (Number(b.usageCount || 0) - Number(a.usageCount || 0)) || (a.sortOrder - b.sortOrder);
    if (state.sort === 'name') return String(a.name || '').localeCompare(String(b.name || '')) || (a.sortOrder - b.sortOrder);
    return a.sortOrder - b.sortOrder;
  });
  return WeavyUI.searchClips(ordered, state.search).filter(c => {
    const typeOk = state.filter === 'all' || (state.filter === 'pinned' ? c.pinned : c.type === state.filter);
    if (!typeOk) return false;
    return WeavyUI.matchesGroup(c, state.groupFilter);
  });
}

let clipsView = null, clipsRenderFrame = 0;
function scheduleClipsRender() {
  if (!clipsRenderFrame) clipsRenderFrame = requestAnimationFrame(() => { clipsRenderFrame = 0; renderClipsList(); document.getElementById('wc-command-palette')?._refresh?.(); });
}
function canReorderClips() {
  return state.sort === 'manual' && state.filter === 'all' && state.groupFilter === 'all' && !state.search.trim();
}
function renderClipsList() {
  updateGroupControls();
  const root = document.getElementById('clips-list');
  if (!root) return;
  const active = root.contains(document.activeElement) ? document.activeElement : null;
  const focusClip = active?.dataset?.id || active?.dataset?.nameFor || active?.dataset?.iconFor || active?.closest?.('[data-clip-id]')?.dataset?.clipId;
  const focusAction = active?.dataset?.action || (active?.dataset?.nameFor ? 'name' : active?.dataset?.iconFor ? 'icon' : null);
  const filtered = getFilteredClips();
  const clipsRowHeight = () => root.clientWidth < 330 ? 130 : root.clientWidth < 620 ? 96 : 64;
  // Reserve the final list height before lazy rendering so anchor targets stay put.
  root.style.height = `min(400px,55vh,${Math.max(90, filtered.length * clipsRowHeight())}px)`;
  const count = document.getElementById('clips-count');
  if (count) count.textContent = `${filtered.length} / ${state.clips.length} clips`;
  if (!visibleSettingsSections.has('clips-section')) return;
  if (!clipsView) {
    clipsView = new WeavyUI.VirtualList(root, {
      rowHeight: clipsRowHeight,
      render: clipRowMarkup,
      bind: bindClipRows,
      empty: 'No clips yet.'
    });
  }
  clipsView.set(filtered);
  if (!filtered.length) {
    const emptyEl = root.querySelector('.empty-state');
    if (emptyEl) {
      if (state.clips.length === 0) {
        emptyEl.innerHTML = '<span>No clips yet. Save a selection on app.weavy.ai or add one manually.</span><button type="button" class="btn-secondary" data-empty-action="new">＋ New clip</button>';
        emptyEl.querySelector('[data-empty-action="new"]')?.addEventListener('click', openNewClipDialog);
      } else {
        emptyEl.innerHTML = '<span>No clips match your current search or filter.</span><button type="button" class="btn-secondary" data-empty-action="clear-filters">Clear filters</button>';
        emptyEl.querySelector('[data-empty-action="clear-filters"]')?.addEventListener('click', clearClipFilters);
      }
    }
  } else if (focusClip && focusAction && !root.contains(document.activeElement)) {
    const targetRow = [...root.querySelectorAll('.clip-item')].find(r => r.dataset.clipId === focusClip);
    if (targetRow) {
      const sel = focusAction === 'name' ? `[data-name-for="${focusClip}"]` : focusAction === 'icon' ? `[data-icon-for="${focusClip}"]` : `[data-action="${focusAction}"]`;
      const targetBtn = targetRow.querySelector(sel);
      if (targetBtn && !targetBtn.disabled) targetBtn.focus?.({ preventScroll: true });
      else targetRow.querySelector('.clip-name-text')?.focus?.({ preventScroll: true });
    }
  }
}
function clearClipFilters() {
  state.search = '';
  state.filter = 'all';
  state.groupFilter = 'all';
  const searchInput = document.getElementById('clips-search');
  if (searchInput) searchInput.value = '';
  document.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === 'all')));
  const groupSel = document.getElementById('clips-group-filter');
  if (groupSel) groupSel.value = 'all';
  renderClipsList();
}

function clipRowMarkup(c, idx) {
  const pinLabel = c.pinned ? 'Unpin · hide from dock' : 'Pin · show on dock';
  const lockLabel = c.locked ? 'Unlock · allow updates and deletion' : 'Lock · protect content and deletion';
  const reorderable = canReorderClips();
  const upDisabled = !reorderable || idx === 0;
  const downDisabled = !reorderable || idx === state.clips.length - 1;
  const reorderTitle = reorderable ? '' : (state.sort !== 'manual' ? ' · switch sort to Custom order to reorder' : ' · clear search and filters to reorder');
  return `<div class="clip-item ${c.locked ? 'locked' : ''}" draggable="${reorderable}" data-clip-id="${esc(c.id)}">
    <button type="button" class="clip-icon-btn" data-icon-for="${esc(c.id)}" title="Change icon" aria-label="Change icon"><span class="wc-glyph">${esc(c.icon || '📦')}</span></button>
    <div class="clip-info"><div class="clip-title-row"><button type="button" class="clip-name-text" data-name-for="${esc(c.id)}" title="${esc(c.name)} (click to rename)">${esc(c.name)}</button></div><div class="clip-meta">${fmt(c.updatedAt || c.createdAt)}${c.group ? ` <span class="manager-group" title="${esc(c.group)}" style="--group-accent:${WeavyUI.pillColor(c.group)}">${esc(c.group)}</span>` : ''}</div></div>
    <div class="clip-actions">
      <button type="button" class="btn-icon" data-action="inspect" data-id="${esc(c.id)}" title="Inspect &amp; edit content" aria-label="Inspect and edit content"><span class="wc-glyph" aria-hidden="true">🔍</span></button>
      <button type="button" class="btn-icon" data-action="move-up" data-id="${esc(c.id)}" ${upDisabled ? 'disabled' : ''} title="Move up${reorderTitle}" aria-label="Move clip up">↑</button>
      <button type="button" class="btn-icon" data-action="move-down" data-id="${esc(c.id)}" ${downDisabled ? 'disabled' : ''} title="Move down${reorderTitle}" aria-label="Move clip down">↓</button>
      <button type="button" class="btn-icon ${c.pinned ? 'active' : ''}" data-action="pin" data-id="${esc(c.id)}" aria-pressed="${!!c.pinned}" title="${pinLabel}" aria-label="${pinLabel}"><span class="wc-glyph" aria-hidden="true">📌</span></button>
      <button type="button" class="btn-icon ${c.locked ? 'active' : ''}" data-action="lock" data-id="${esc(c.id)}" aria-pressed="${!!c.locked}" title="${lockLabel}" aria-label="${lockLabel}"><span class="wc-glyph" aria-hidden="true">${c.locked?'🔒':'🔓'}</span></button>
      <button type="button" class="btn-icon" data-action="group" data-id="${esc(c.id)}" title="Edit group" aria-label="Edit group"><span class="wc-glyph" aria-hidden="true">🏷️</span></button>
      <button type="button" class="btn-icon" data-action="copy" data-id="${esc(c.id)}" title="Copy" aria-label="Copy"><span class="wc-glyph" aria-hidden="true">📋</span></button>
      <button type="button" class="btn-icon" data-action="update" data-id="${esc(c.id)}" title="Update from clipboard" aria-label="Update from clipboard"><span class="wc-glyph" aria-hidden="true">🔄</span></button>
      <button type="button" class="btn-icon" data-action="history" data-id="${esc(c.id)}" title="Version history" aria-label="Version history"><span class="wc-glyph" aria-hidden="true">🕘</span></button>
      <button type="button" class="btn-icon clip-delete" data-action="delete" data-id="${esc(c.id)}" title="Delete" aria-label="Delete"><span class="wc-glyph" aria-hidden="true">🗑️</span></button>
    </div></div>`;
}

function moveClipByOffset(id, delta) {
  if (!canReorderClips()) return false;
  const ordered = [...state.clips].sort((a, b) => a.sortOrder - b.sortOrder);
  const from = ordered.findIndex(c => c.id === id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= ordered.length) return false;
  const [clip] = ordered.splice(from, 1);
  ordered.splice(to, 0, clip);
  ordered.forEach((c, i) => { c.sortOrder = i; });
  state.clips = ordered;
  saveClips(true);
  renderClipsList();
  return true;
}

function bindClipRows(root) {
  root.querySelectorAll('[data-name-for]').forEach(el => { el.onclick = () => startRename(el.dataset.nameFor, el); });
  root.querySelectorAll('[data-icon-for]').forEach(el => { el.onclick = e => openIconPicker(el.dataset.iconFor, el, e); });
  root.querySelectorAll('[data-action]').forEach(b => { b.onclick = handleClipAction; });

  root.querySelectorAll('.clip-item').forEach(row => {
    row.addEventListener('keydown', e => {
      if (!WeavyUI.alt(e) || (WeavyUI.keyName(e) !== 'ArrowUp' && WeavyUI.keyName(e) !== 'ArrowDown')) return;
      const id = row.dataset.clipId;
      const dir = WeavyUI.keyName(e) === 'ArrowUp' ? -1 : 1;
      if (moveClipByOffset(id, dir)) {
        e.preventDefault();
        const movedRow = [...root.querySelectorAll('.clip-item')].find(r => r.dataset.clipId === id);
        movedRow?.querySelector(`[data-action="${dir < 0 ? 'move-up' : 'move-down'}"]`)?.focus();
      }
    });
    row.addEventListener('dragstart', e => {
      if (!canReorderClips() || e.target.closest('input,button')) { e.preventDefault(); return; }
      row.classList.add('wc-dragging');
      state.draggedId = row.dataset.clipId;
      e.dataTransfer.setData('text/plain', state.draggedId);
    });
    row.addEventListener('dragover', e => { if (!state.draggedId) return; e.preventDefault(); row.classList.add('clip-drop-target'); });
    row.addEventListener('dragleave', () => row.classList.remove('clip-drop-target'));
    row.addEventListener('drop', e => {
      e.preventDefault();
      const id = state.draggedId, target = row.dataset.clipId;
      state.draggedId = null;
      root.querySelectorAll('.wc-dragging').forEach(el => el.classList.remove('wc-dragging'));
      if (!id || id === target) return;
      const before = WeavyUI.positions(root, '.clip-item');
      const ordered = [...state.clips].sort((a, b) => a.sortOrder - b.sortOrder);
      const from = ordered.findIndex(c => c.id === id); if (from < 0) return;
      const [clip] = ordered.splice(from, 1);
      let to = ordered.findIndex(c => c.id === target); if (to < 0) return;
      const r = row.getBoundingClientRect();
      if (e.clientY > r.top + r.height / 2) to++;
      ordered.splice(to, 0, clip);
      ordered.forEach((c, i) => { c.sortOrder = i; });
      state.clips = ordered;
      saveClips(true);
      renderClipsList();
      WeavyUI.animatePositions(root, before, '.clip-item');
    });
    row.addEventListener('dragend', () => {
      row.classList.remove('wc-dragging');
      state.draggedId = null;
      root.querySelectorAll('.clip-drop-target').forEach(el => el.classList.remove('clip-drop-target'));
      clipsView.draw();
    });
  });
}

function startRename(id, el, field = 'name') {
  const c = state.clips.find(x => x.id === id); if (!c) return;
  const input = document.createElement('input');
  input.className = 'search-input clip-inline-editor';
  input.value = c[field] || '';
  input.setAttribute('aria-label', field === 'name' ? 'Clip name' : 'Clip group');
  if (field === 'group') {
    input.setAttribute('list', 'wc-group-suggestions');
    input.placeholder = 'Group name (empty clears)';
  }
  el.replaceWith(input); input.focus(); input.select();
  let finished = false;
  const done = (cancel = false, restoreFocus = false) => {
    if (finished) return; finished = true;
    const current = state.clips.find(x => x.id === id), v = input.value.trim();
    if (!cancel && current && (v || field === 'group')) { current[field] = v.slice(0, 300); saveClips(); }
    input.remove(); renderClipsList();
    if (restoreFocus) {
      const sel = field === 'group' ? `[data-action="group"][data-id="${id}"]` : `[data-name-for="${id}"]`;
      [...document.querySelectorAll('#clips-list .clip-item')].find(r => r.dataset.clipId === id)?.querySelector(sel)?.focus?.({ preventScroll: true });
    }
  };
  input.onkeydown = e => {
    if (WeavyUI.ignoreKey(e)) return;
    if (WeavyUI.keyName(e) === 'Enter') { e.preventDefault(); done(false, true); }
    if (WeavyUI.keyName(e) === 'Escape') { e.preventDefault(); done(true, true); }
  };
  input.onblur = () => done();
}

function closeIconPicker(returnFocus = false) {
  const p = document.getElementById('icon-picker');
  if (!p) return;
  const anchor = p._anchor;
  const clipId = p._clipId;
  clearTimeout(p._outsideTimer);
  if (p._outside) document.removeEventListener('click', p._outside);
  if (p._onKeydown) document.removeEventListener('keydown', p._onKeydown);
  p.remove();
  if (returnFocus) {
    const target = anchor?.isConnected ? anchor : [...document.querySelectorAll('#clips-list .clip-item')].find(r => r.dataset.clipId === clipId)?.querySelector('.clip-icon-btn');
    target?.focus?.({ preventScroll: true });
  }
}
function openIconPicker(id, anchor, e) {
  e.stopPropagation(); closeIconPicker();
  const c = state.clips.find(x => x.id === id); if (!c) return;
  const p = document.createElement('div');
  p.id = 'icon-picker'; p.className = 'icon-picker';
  p._anchor = anchor; p._clipId = id;
  p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', 'Choose clip icon');
  p.innerHTML = `<div class="icon-picker-grid">${PRESET_ICONS.map(i => `<button type="button" data-i="${esc(i)}" class="btn-icon" aria-label="Use icon ${esc(i)}">${esc(i)}</button>`).join('')}</div><input id="custom-icon" class="search-input" maxlength="8" aria-label="Custom icon" placeholder="Emoji or short text">`;
  document.body.appendChild(p);
  const r = anchor.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.left, innerWidth - p.offsetWidth - 8));
  const preferredTop = r.bottom + 8 + p.offsetHeight > innerHeight ? r.top - p.offsetHeight - 8 : r.bottom + 8;
  const top = Math.max(8, Math.min(preferredTop, Math.max(8, innerHeight - p.offsetHeight - 8)));
  p.style.left = left + 'px'; p.style.top = top + 'px';
  p.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { c.icon = b.dataset.i; saveClips(true); renderClipsList(); closeIconPicker(true); });
  const ci = p.querySelector('#custom-icon'); ci.focus();
  ci.onkeydown = ev => {
    if (WeavyUI.ignoreKey(ev)) return;
    if (WeavyUI.keyName(ev) === 'Enter' && ci.value.trim()) { c.icon = ci.value.trim(); saveClips(true); renderClipsList(); closeIconPicker(true); }
    else if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); closeIconPicker(true); }
  };
  const outside = ev => { if (!p.contains(ev.target)) closeIconPicker(false); };
  const onKeydown = ev => {
    if (WeavyUI.ignoreKey(ev)) return;
    if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); closeIconPicker(true); }
    else WeavyUI.trapModalFocus?.(p, ev);
  };
  p._outside = outside; p._onKeydown = onKeydown;
  document.addEventListener('keydown', onKeydown);
  p._outsideTimer = setTimeout(() => { if (p.isConnected) document.addEventListener('click', outside); }, 0);
}

async function copyClipPayload(c) {
  await WeavyTransfer.write(c);
  void WeavyClips.used(c);
}
async function downloadClip(c) {
  try { notify('Downloading '+await WeavyTransfer.downloadConfigured(c,state.settings)); }
  catch(error) { notify(error.message || 'Download failed'); }
}

function duplicateClip(c) {
  const ordered = [...state.clips].sort((a, b) => a.sortOrder - b.sortOrder);
  const idx = ordered.findIndex(x => x.id === c.id);
  const now = Date.now();
  const copy = {
    id: crypto.randomUUID(),
    name: `${c.name} (copy)`.slice(0, 300),
    type: c.type,
    content: c.content,
    icon: c.icon || '📦',
    group: c.group || '',
    pinned: c.pinned,
    locked: false,
    createdAt: now,
    updatedAt: now,
    usageCount: 0,
    versions: [],
    sortOrder: 0
  };
  ordered.splice(idx >= 0 ? idx + 1 : ordered.length, 0, copy);
  ordered.forEach((item, i) => { item.sortOrder = i; });
  state.clips = ordered;
  saveClips(true);
  renderClipsList();
  notify('Clip duplicated');
  return copy;
}

function deleteClipById(c) {
  if (!c) return false;
  if (c.locked) { notify('Unlock clip before deleting'); return false; }
  if (state.settings.showDeleteConfirm && !confirm(`Delete "${c.name}"?`)) return false;
  const idx = state.clips.indexOf(c); if (idx < 0) return false;
  const listRoot = document.getElementById('clips-list');
  const wasFocused = !!listRoot?.contains(document.activeElement);
  state.clips.splice(idx, 1); saveClips(true); renderClipsList();
  if (wasFocused) {
    const rows = [...(listRoot?.querySelectorAll('.clip-item') || [])];
    const nextRow = rows[Math.min(idx, rows.length - 1)] || rows[0];
    (nextRow?.querySelector('.clip-name-text') || document.getElementById('clips-search'))?.focus?.({ preventScroll: true });
  }
  notify('Clip deleted', () => {
    if (state.clips.some(x => x.id === c.id)) return;
    state.clips.splice(Math.min(idx, state.clips.length), 0, c);
    state.clips.forEach((item, i) => { item.sortOrder = i; });
    saveClips(true); renderClipsList();
  });
  return true;
}

async function handleClipAction(e) {
  const c = state.clips.find(x => x.id === e.currentTarget.dataset.id);
  const a = e.currentTarget.dataset.action;
  if (!c) return;
  if (a === 'inspect') { openClipInspector(c, e.currentTarget); return; }
  if (a === 'move-up') { moveClipByOffset(c.id, -1); return; }
  if (a === 'move-down') { moveClipByOffset(c.id, 1); return; }
  if (a === 'group') { startRename(c.id, e.currentTarget.closest('.clip-item').querySelector('.clip-meta'), 'group'); return; }
  if (a === 'pin') { c.pinned = !c.pinned; saveClips(true); renderClipsList(); notify(c.pinned ? 'Pinned' : 'Unpinned'); }
  if (a === 'lock') { c.locked = !c.locked; saveClips(true); renderClipsList(); notify(c.locked ? 'Clip locked' : 'Clip unlocked'); }
  if (a === 'copy') { try { await copyClipPayload(c); notifyCopied('Copied'); } catch { notify('Copy failed'); } }
  if (a === 'update') {
    if (c.locked) { notify('Unlock clip before updating'); return; }
    try { const changed = await updateClipFromClipboard(c); renderClipsList(); notify(changed ? 'Clip updated' : 'No content change'); }
    catch (err) { notify(err.message || 'Update failed'); }
  }
  if (a === 'history') openHistory(c);
  if (a === 'delete') deleteClipById(c);
}

function openHistory(c) {
  const existing = document.getElementById('clip-history-overlay');
  existing?._close?.(); existing?.remove();
  const previousFocus = document.activeElement;
  const versions = [...ensureVersions(c)].sort((a, b) => b.savedAt - a.savedAt);
  const o = document.createElement('div');
  o.id = 'clip-history-overlay'; o.className = 'history-overlay';
  o.innerHTML = `<div class="history-modal" role="dialog" aria-modal="true" aria-label="Version history"><div class="history-header"><div><strong>${esc(c.name)}</strong><div class="clip-meta">${versions.length} previous version${versions.length === 1 ? '' : 's'}</div></div><button type="button" class="history-close" aria-label="Close version history">×</button></div><div class="history-current"><strong>Current</strong> · ${fmt(c.updatedAt || c.createdAt)}<div class="history-preview">${c.type === 'image' ? '[Image]' : esc(preview(c.content))}</div></div>${versions.map((v, i) => `<div class="history-item"><div><strong>Version ${versions.length - i}</strong> · ${fmt(v.savedAt)} · ${esc(v.type)}<div class="history-preview">${v.type === 'image' ? '[Image]' : esc(preview(v.content))}</div><div class="history-diff">${esc(diffSummary(v.type, v.content, c.type, c.content))}</div></div><button type="button" class="btn-secondary" data-restore="${esc(v.id)}">Restore</button></div>`).join('') || '<div class="empty-state">No previous versions.</div>'}</div>`;
  const mainEl = document.querySelector('.container');
  const prevInert = !!mainEl?.inert;
  if (mainEl) mainEl.inert = true;
  const close = () => {
    document.removeEventListener('keydown', onKeydown);
    if (mainEl?.isConnected) mainEl.inert = prevInert;
    o.remove();
    const target = previousFocus?.isConnected ? previousFocus : [...document.querySelectorAll('#clips-list .clip-item')].find(r => r.dataset.clipId === c.id)?.querySelector('[data-action="history"]');
    target?.focus?.({ preventScroll: true });
  };
  const modalEl = o.querySelector('.history-modal');
  const onKeydown = e => {
    if (WeavyUI.ignoreKey(e)) return;
    if (WeavyUI.keyName(e) === 'Escape') { e.preventDefault(); close(); }
    else WeavyUI.trapModalFocus?.(modalEl, e);
  };
  o._close = close; document.addEventListener('keydown', onKeydown);
  document.body.appendChild(o);
  const closeBtn = o.querySelector('.history-close'); closeBtn.onclick = close; closeBtn.focus();
  o.onclick = e => { if (e.target === o) close(); };
  o.querySelectorAll('[data-restore]').forEach(b => {
    b.onclick = () => {
      if (c.locked) { notify('Unlock clip before restoring'); return; }
      const v = c.versions.find(x => x.id === b.dataset.restore);
      if (v && restoreVersion(c, v)) { renderClipsList(); close(); notify('Version restored'); }
    };
  });
}

function openClipInspector(c, triggerEl) {
  document.getElementById('wc-clip-inspector')?.remove();
  const previousFocus = triggerEl || document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.id = 'wc-clip-inspector'; dialog.className = 'wc-modal-dialog';
  dialog.setAttribute('aria-label', 'Inspect and edit clip');
  const originalContent=c.content;
  const isImage = c.type === 'image';
  const charCount = isImage ? `${Math.round((c.content.length * 0.75) / 1024)} KB` : `${String(c.content || '').length} chars`;
  dialog.innerHTML = `
    <div class="history-header">
      <div><strong>${esc(c.icon || '📦')} ${esc(c.name)}</strong><div class="clip-meta">${esc(c.type.toUpperCase())} · ${charCount} · Used ${Number(c.usageCount) || 0}×</div></div>
      <button type="button" class="history-close" aria-label="Close inspector">×</button>
    </div>
    <div class="wc-inspector-meta">
      <span>Created: ${fmt(c.createdAt)}</span>
      <span>Updated: ${fmt(c.updatedAt || c.createdAt)}</span>
      ${c.group ? `<span>Group: ${esc(c.group)}</span>` : ''}
      ${c.locked ? '<span>🔒 Locked (read-only)</span>' : ''}
    </div>
    ${isImage
      ? `<div class="wc-inspector-image-wrap"><img alt="${esc(c.name)}"></div><p class="wc-dialog-status" id="wc-inspector-img-dim" role="status"></p>`
      : `<textarea id="wc-inspector-editor" class="wc-dialog-textarea" ${c.locked ? 'readonly' : ''} aria-label="Clip content"></textarea><p class="wc-dialog-status" id="wc-inspector-status" role="status"></p>`
    }
    <div class="wc-dialog-footer">
      <div class="button-row">
        <button type="button" class="btn-secondary" id="wc-insp-copy">Copy</button>
        <button type="button" class="btn-secondary" id="wc-insp-dup">Duplicate</button>
        <button type="button" class="btn-secondary" id="wc-insp-download">Download ${isImage ? 'image' : c.type==='json' ? 'JSON' : 'text'}</button>
        ${!isImage ? '<button type="button" class="btn-ghost" id="wc-insp-format">Format JSON</button>' : ''}
      </div>
      <div class="button-row">
        ${!isImage && !c.locked ? '<button type="button" class="btn-primary" id="wc-insp-save">Save changes</button>' : ''}
        <button type="button" class="btn-ghost" id="wc-insp-close">Close</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);
  const close = () => {
    if (dialog.open) dialog.close();
    dialog.remove();
    const target = previousFocus?.isConnected ? previousFocus : [...document.querySelectorAll('#clips-list .clip-item')].find(r => r.dataset.clipId === c.id)?.querySelector('[data-action="inspect"]');
    target?.focus?.({ preventScroll: true });
  };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.querySelector('.history-close').onclick = close;
  dialog.querySelector('#wc-insp-close').onclick = close;
  dialog.querySelector('#wc-insp-copy').onclick = async () => {
    try { await copyClipPayload(c); notifyCopied('Copied'); } catch { notify('Copy failed'); }
  };
  dialog.querySelector('#wc-insp-dup').onclick = () => { duplicateClip(c); close(); };

  dialog.querySelector('#wc-insp-download').onclick=()=>downloadClip(c);
  if (isImage) {
    const img = dialog.querySelector('img');
    const dim = dialog.querySelector('#wc-inspector-img-dim');
    img.onload = () => {dim.textContent = `${img.naturalWidth} × ${img.naturalHeight} px`;};
    img.onerror = () => {dim.textContent='Cannot display this image';dim.dataset.error='true';};
    if (WeavyClips.isImage(c.content)) img.src=c.content;
    else img.onerror();
  } else {
    const editor = dialog.querySelector('#wc-inspector-editor');
    const statusEl = dialog.querySelector('#wc-inspector-status');
    editor.value = String(c.content ?? '');
    const validateEditor = () => {
      const v = editor.value;
      if (!v) { statusEl.textContent = 'Content cannot be empty'; statusEl.dataset.error = 'true'; return null; }
      let nextType = 'text';
      try { JSON.parse(v); nextType = 'json'; statusEl.textContent = 'Valid JSON · saving keeps previous version in history'; statusEl.dataset.error = 'false'; }
      catch { statusEl.textContent = 'Plain text · saving keeps previous version in history'; statusEl.dataset.error = 'false'; }
      return { type: nextType, content: v };
    };
    validateEditor();
    editor.addEventListener('input', validateEditor);
    dialog.querySelector('#wc-insp-format').onclick = () => {
      try {
        editor.value = JSON.stringify(JSON.parse(editor.value), null, 2);
        validateEditor();
      } catch {
        statusEl.textContent = 'Invalid JSON — cannot format';
        statusEl.dataset.error = 'true';
      }
    };
    const saveBtn = dialog.querySelector('#wc-insp-save');
    if (saveBtn) {
      saveBtn.onclick = () => {
        if (c.locked || !state.clips.includes(c) || originalContent!==c.content) {
          statusEl.textContent='This clip changed elsewhere. Copy your draft and reopen it.';
          statusEl.dataset.error='true';return;
        }
        const parsed = validateEditor();
        if (!parsed) return;
        if (c.type===parsed.type && c.content===parsed.content) {
          close(); notify('No content change'); return;
        }
        ensureVersions(c).push(snapshot(c)); trimVersions(c);
        c.type = parsed.type; c.content = parsed.content; c.updatedAt = Date.now();
        saveClips(true); renderClipsList(); close(); notify('Clip saved');
      };
    }
  }
  dialog.showModal();
  (dialog.querySelector('#wc-inspector-editor') || dialog.querySelector('.history-close'))?.focus();
}

function openNewClipDialog() {
  document.getElementById('wc-new-clip-dialog')?.remove();
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.id = 'wc-new-clip-dialog'; dialog.className = 'wc-modal-dialog';
  dialog.setAttribute('aria-label', 'Create new clip');
  const now = new Date();
  const defaultName = `Clip ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  dialog.innerHTML = `
    <div class="history-header">
      <strong>New Clip</strong>
      <button type="button" class="history-close" aria-label="Close new clip dialog">×</button>
    </div>
    <div class="settings-grid two">
      <label class="field"><span>Name</span><input id="wc-new-clip-name" class="search-input" maxlength="300" value="${esc(defaultName)}"></label>
      <label class="field"><span>Group (optional)</span><input id="wc-new-clip-group" class="search-input" maxlength="300" list="wc-group-suggestions" placeholder="e.g. Prompts"></label>
    </div>
    <div class="field top-gap">
      <div class="field-label-row"><label for="wc-new-clip-content">Content (Text or JSON)</label><button type="button" class="btn-ghost" id="wc-new-clip-paste">Paste from clipboard</button></div>
      <textarea id="wc-new-clip-content" class="wc-dialog-textarea" placeholder="Paste prompt, snippet or JSON…"></textarea>
    </div>
    <p class="wc-dialog-status" id="wc-new-clip-status" role="status"></p>
    <div class="wc-dialog-footer">
      <label class="toggle-label"><input type="checkbox" role="switch" id="wc-new-clip-pin" checked><span class="toggle-slider"></span><span>Pin to dock</span></label>
      <div class="button-row">
        <button type="button" class="btn-ghost" id="wc-new-clip-cancel">Cancel</button>
        <button type="button" class="btn-primary" id="wc-new-clip-save">Create clip</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);
  let pastedImage = null;
  let pasteRequest = 0;
  const contentEl = dialog.querySelector('#wc-new-clip-content');
  const statusEl = dialog.querySelector('#wc-new-clip-status');
  const close = () => { if (dialog.open) dialog.close(); dialog.remove(); previousFocus?.focus?.({ preventScroll: true }); };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.querySelector('.history-close').onclick = close;
  dialog.querySelector('#wc-new-clip-cancel').onclick = close;

  dialog.querySelector('#wc-new-clip-paste').onclick = async () => {
    const request = ++pasteRequest;
    const current = () => request === pasteRequest && dialog.isConnected;
    try {
      const data = await readClipboard();
      if (!current()) return;
      if (!data?.content) { statusEl.textContent = 'Clipboard is empty'; statusEl.dataset.error = 'true'; return; }
      if (data.type === 'image') {
        pastedImage = data.content;
        contentEl.value = '[Clipboard image ready]';
        contentEl.disabled = true;
        statusEl.textContent = 'Image captured from clipboard';
        statusEl.dataset.error = 'false';
      } else {
        pastedImage = null;
        contentEl.disabled = false;
        contentEl.value = data.content;
        statusEl.textContent = data.type === 'json' ? 'Detected JSON from clipboard' : 'Detected text from clipboard';
        statusEl.dataset.error = 'false';
      }
    } catch {
      if (!current()) return;
      statusEl.textContent = 'Clipboard read blocked — paste directly into the box';
      statusEl.dataset.error = 'true';
    }
  };
  contentEl.addEventListener('input', () => {
    ++pasteRequest;
    pastedImage = null;
    if (!contentEl.value.trim()) { statusEl.textContent = ''; return; }
    try { JSON.parse(contentEl.value); statusEl.textContent = 'Detected JSON'; }
    catch { statusEl.textContent = 'Detected plain text'; }
    statusEl.dataset.error = 'false';
  });
  dialog.querySelector('#wc-new-clip-save').onclick = () => {
    const name = dialog.querySelector('#wc-new-clip-name').value.trim().slice(0, 300) || defaultName;
    const group = dialog.querySelector('#wc-new-clip-group').value.trim().slice(0, 300);
    const pinned = dialog.querySelector('#wc-new-clip-pin').checked;
    let type = 'text', content = contentEl.value;
    if (pastedImage) { type = 'image'; content = pastedImage; }
    else {
      if (!content) { statusEl.textContent = 'Enter content or paste from clipboard'; statusEl.dataset.error = 'true'; contentEl.focus(); return; }
      try { JSON.parse(content); type = 'json'; } catch { type = 'text'; }
    }
    const maxOrder = state.clips.reduce((n, item) => Math.max(n, Number.isFinite(item.sortOrder) ? item.sortOrder : -1), -1);
    const t = Date.now();
    state.clips.push({
      id: crypto.randomUUID(), name, type, content,
      icon: type === 'json' ? '📦' : type === 'image' ? '🖼' : '📝',
      pinned, locked: false, group, createdAt: t, updatedAt: t, usageCount: 0, versions: [], sortOrder: maxOrder + 1
    });
    saveClips(true); renderClipsList(); close(); notify('Clip created');
  };
  dialog.showModal();
  contentEl.focus();
}

/* Unified slider + unbounded numeric input + double-click reset configuration */
const SLIDER_CONFIG = {
  borderRadius:           { rangeId: 'border-radius',           numId: 'border-radius-num',           extId: 'border-radius-extended',           rail: [0, 24],   min: 0,         max: Infinity, step: 1,    unit: 'px', scope: 'dock' },
  dockOpacity:            { rangeId: 'dock-opacity',            numId: 'dock-opacity-num',            extId: null,                               rail: [0, 100],  min: 0,         max: Infinity,      step: 1,    unit: '%',  scope: 'dock' },
  dockBlur:               { rangeId: 'dock-blur',               numId: 'dock-blur-num',               extId: 'dock-blur-extended',               rail: [0, 24],   min: 0,         max: Infinity, step: 1,    unit: 'px', scope: 'dock' },
  dockShadow:             { rangeId: 'dock-shadow',             numId: 'dock-shadow-num',             extId: null,                               rail: [0, 48],   min: 0,         max: Infinity,       step: 1,    unit: '%',  scope: 'dock',
    toUi: v => Math.round(v / 48 * 100), fromUi: v => Math.max(0, v) / 100 * 48 },
  dockShadowSoftness:     { rangeId: 'dock-shadow-softness',    numId: 'dock-shadow-softness-num',    extId: 'dock-shadow-softness-extended',    rail: [0, 80],   min: 0,         max: Infinity, step: 1,    unit: 'px', scope: 'dock' },
  dockShadowDirection:    { rangeId: 'dock-shadow-direction',   numId: 'dock-shadow-direction-num',   extId: 'dock-shadow-direction-extended',   rail: [0, 360],  min: -Infinity, max: Infinity, step: 1,    unit: '°',  scope: 'dock' },
  dockShadowDistance:     { rangeId: 'dock-shadow-distance',    numId: 'dock-shadow-distance-num',    extId: 'dock-shadow-distance-extended',    rail: [0, 40],   min: 0,         max: Infinity, step: 0.25, unit: 'px', scope: 'dock' },
  dockBorderWidth:        { rangeId: 'dock-border-width',       numId: 'dock-border-width-num',       extId: 'dock-border-width-extended',       rail: [0, 6],    min: 0,         max: Infinity, step: 0.5,  unit: 'px', scope: 'dock' },
  dockBorderOpacity:      { rangeId: 'dock-border-opacity',     numId: 'dock-border-opacity-num',     extId: null,                               rail: [0, 100],  min: 0,         max: Infinity,      step: 1,    unit: '%',  scope: 'dock' },
  settingsPatternSpacing: { rangeId: 'settings-pattern-spacing',numId: 'settings-pattern-spacing-num',extId: 'settings-pattern-spacing-extended',rail: [8, 64],   min: 8,         max: Infinity, step: 1,    unit: 'px', scope: 'page' },
  settingsPatternOpacity: { rangeId: 'settings-pattern-opacity',numId: 'settings-pattern-opacity-num',extId: 'settings-pattern-opacity-extended',rail: [0, 30],   min: 0,         max: Infinity,      step: 1,    unit: '%',  scope: 'page' },
  dockMaxWidth:           { rangeId: 'dock-max-width',          numId: 'dock-max-width-num',          extId: 'dock-max-width-extended',          rail: [240, 1800],min: 240,      max: Infinity, step: 10,   unit: 'px', scope: 'behavior' }
};

const COLOR_CONFIG = {
  accentColor:         { id: 'accent-color',         scope: 'dock', label: 'Accent color' },
  bgColor:             { id: 'bg-color',             scope: 'dock', label: 'Background color' },
  dockBorderColor:     { id: 'dock-border-color',    scope: 'dock', label: 'Outline color' },
  settingsBgColor:     { id: 'settings-bg-color',    scope: 'page', label: 'Page background' },
  settingsPanelColor:  { id: 'settings-panel-color', scope: 'page', label: 'Menu / section background' },
  settingsAccentColor: { id: 'settings-accent-color',scope: 'page', label: 'Controls accent' }
};

const SEGMENTED_CONFIG = {
  themeMode:                   { name: 'theme-mode', after: () => renderSettings(true) },
  settingsOpenMode:            { name: 'settings-open-mode',       numeric: false },
  dockButtonSize:              { name: 'dock-button-size',         numeric: true,  after: () => updateAppearancePreview() },
  accentMode:                  { name: 'accent-mode',              numeric: false, after: () => updateAppearancePreview() },
  duplicateBehavior:           { name: 'duplicate-behavior',       numeric: false },
  maxVersions:                 { name: 'max-versions',             numeric: true },
  defaultDockHorizontalAnchor: { name: 'default-dock-h-anchor',    numeric: false, after: () => updatePositionPreview() },
  defaultDockVerticalAnchor:   { name: 'default-dock-v-anchor',    numeric: false, after: () => updatePositionPreview() },
  dockOverflowMode:            { name: 'dock-overflow-mode',       numeric: false, after: () => { const el = document.getElementById('dock-max-width'); if (el) el.disabled = state.settings.dockOverflowMode !== 'scroll'; syncSliderControl('dockMaxWidth'); updatePositionPreview(); } }
};

const APPEARANCE_KEY_SET = new Set(WeavyAppearance.keys);
const sliderStates = new Map();

function afterSettingChanged(scope) {
  if (scope === 'dock') { updateAppearancePreview(); updatePositionPreview(); }
  else if (scope === 'page') updatePageAppearance();
  else if (scope === 'behavior') updatePositionPreview();
}

function syncSliderControl(key, force = false) {
  const cfg = SLIDER_CONFIG[key];
  if (!cfg) return;
  const rangeEl = document.getElementById(cfg.rangeId);
  const numEl = document.getElementById(cfg.numId);
  const extEl = cfg.extId ? document.getElementById(cfg.extId) : null;
  const resetBtn = document.querySelector(`[data-reset-key="${key}"]`);
  const val = Number(state.settings[key] ?? getEffectiveDefault(key));
  const uiVal = cfg.toUi ? cfg.toUi(val) : val;
  const defVal = getEffectiveDefault(key);
  const defUiVal = cfg.toUi ? cfg.toUi(defVal) : defVal;
  const disabled = (key === 'settingsPatternSpacing' || key === 'settingsPatternOpacity')
    ? !state.settings.settingsPatternEnabled
    : key === 'dockMaxWidth' ? state.settings.dockOverflowMode !== 'scroll' : false;

  if (rangeEl) {
    const targetMin = val < cfg.rail[0] ? Math.floor(val) : cfg.rail[0];
    const targetMax = val > cfg.rail[1] ? Math.ceil(val) : cfg.rail[1];
    if (!sliderStates.get(key)?.pointerActive || force) {
      rangeEl.min = String(targetMin);
      rangeEl.max = String(targetMax);
    }
    rangeEl.value = String(val);
    rangeEl.setAttribute('aria-valuetext', `${uiVal}${cfg.unit}`);
    rangeEl.disabled = disabled;
    rangeEl.title = `Double-click slider to reset to ${defUiVal}${cfg.unit}`;
  }
  if (numEl) {
    numEl.disabled = disabled;
    if (force || document.activeElement !== numEl) {
      numEl.value = String(uiVal);
      numEl.removeAttribute?.('aria-invalid');
    }
  }
  if (extEl) extEl.hidden = val >= cfg.rail[0] && val <= cfg.rail[1];
  if (resetBtn) {
    resetBtn.disabled = disabled || val === defVal;
    resetBtn.title = `Reset to default (${defUiVal}${cfg.unit})`;
  }
}

function syncColorControl(key, force = false) {
  const cfg = COLOR_CONFIG[key];
  if (!cfg) return;
  const hex = WeavyAppearance.resolve(state.settings)[key];
  const def = getEffectiveDefault(key);
  const inputEl = document.getElementById(cfg.id);
  const swatchEl = document.querySelector(`[data-color-trigger="${key}"]`);
  const resetBtn = document.querySelector(`[data-reset-key="${key}"]`);
  if (inputEl && (force || document.activeElement !== inputEl)) {
    inputEl.value = hex;
    inputEl.classList?.remove('invalid');
    inputEl.removeAttribute?.('aria-invalid');
  }
  if (swatchEl) swatchEl.style.backgroundColor = hex;
  if (resetBtn) {
    resetBtn.disabled = hex.toLowerCase() === String(def).toLowerCase();
    resetBtn.title = `Reset to default (${def})`;
  }
  if (activeColorPopover?.key === key) activeColorPopover.sync(hex, force);
}

function editCustomTones() {
  if (state.settings.themeMode==='custom') return;
  const visible=WeavyAppearance.resolve(state.settings);
  for (const k of WeavyAppearance.COLOR_KEYS) state.settings[k]=visible[k];
  state.settings.themeMode='custom';
  renderSegmented('theme-mode','custom');
}
function resetSingleSetting(key) {
  if(COLOR_CONFIG[key])editCustomTones();
  const defVal = getEffectiveDefault(key);
  state.settings[key] = defVal;
  if (SLIDER_CONFIG[key]) {
    syncSliderControl(key, true);
    afterSettingChanged(SLIDER_CONFIG[key].scope);
  } else if (COLOR_CONFIG[key]) {
    syncColorControl(key, true);
    afterSettingChanged(COLOR_CONFIG[key].scope);
  }
  saveSettings();
  if (APPEARANCE_KEY_SET.has(key)) renderPresets();
}

let activeColorPopover = null;
function closeColorPopover(returnFocus = false) {
  if (!activeColorPopover) return;
  const { el, trigger, onOutside, onKey, cleanupDrag } = activeColorPopover;
  activeColorPopover = null;
  clearTimeout(el._outsideTimer);
  cleanupDrag?.();
  document.removeEventListener('click', onOutside);
  document.removeEventListener('keydown', onKey);
  trigger?.setAttribute('aria-expanded', 'false');
  el.remove();
  if (returnFocus) trigger?.focus?.({ preventScroll: true });
}

function openColorPopover(key, trigger) {
  if (activeColorPopover?.key === key) { closeColorPopover(false); return; }
  closeColorPopover(false);
  const cfg = COLOR_CONFIG[key];
  if (!cfg) return;
  const pop = document.createElement('div');
  pop.id = 'wc-color-popover';
  pop.className = 'color-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', `${cfg.label} picker`);
  let format = 'hex';
  let tone = WeavyAppearance.resolve(state.settings)[key];
  let currentHsv = WeavyAppearance.rgbToHsv(...WeavyAppearance.rgb(tone || '#ffffff'));
  let syncingSelf = false;

  pop.innerHTML = `
    <div class="color-sv-pad" tabindex="0" role="slider" aria-label="Saturation and brightness" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${currentHsv[1]}" aria-valuetext="Saturation ${currentHsv[1]}%, Brightness ${currentHsv[2]}%" title="Double-click to reset">
      <div class="color-sv-white"></div><div class="color-sv-black"></div>
      <div class="color-sv-thumb"></div>
    </div>
    <div class="color-hue-row">
      <input type="range" class="color-hue-slider" min="0" max="360" step="1" aria-label="Hue">
    </div>
    <div class="segmented compact" role="radiogroup" aria-label="Color format">
      <label class="seg-option"><input type="radio" name="wc-color-fmt" value="hex" checked><span>HEX</span></label>
      <label class="seg-option"><input type="radio" name="wc-color-fmt" value="rgb"><span>RGB</span></label>
      <label class="seg-option"><input type="radio" name="wc-color-fmt" value="hsl"><span>HSL</span></label>
    </div>
    <div class="color-popover-value-row">
      <input type="text" class="color-popover-input" spellcheck="false" autocomplete="off" aria-label="Formatted color value">
      ${'EyeDropper' in globalThis ? '<button type="button" class="btn-secondary" data-eyedropper title="Pick color from screen">Dropper</button>' : ''}
    </div>
    <div class="color-swatches-grid">${QUICK_SWATCHES.map(c => `<button type="button" class="color-preset-swatch" data-swatch="${c}" style="background:${c}" aria-label="Use ${c}" title="${c}"></button>`).join('')}</div>
    <div class="color-popover-footer">
      <button type="button" class="btn-ghost" data-pop-reset>Reset</button>
      <button type="button" class="btn-secondary" data-pop-close>Done</button>
    </div>`;
  document.body.appendChild(pop);

  const pad = pop.querySelector('.color-sv-pad');
  const thumb = pop.querySelector('.color-sv-thumb');
  const hueEl = pop.querySelector('.color-hue-slider');
  const valInput = pop.querySelector('.color-popover-input');

  const positionPopover = () => {
    const r = trigger.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const left = Math.max(8, Math.min(r.left, innerWidth - pr.width - 8));
    const belowTop = r.bottom + 8;
    const aboveTop = r.top - pr.height - 8;
    const preferredTop = belowTop + pr.height <= innerHeight ? belowTop : (aboveTop >= 8 ? aboveTop : innerHeight - pr.height - 8);
    const top = Math.max(8, Math.min(preferredTop, Math.max(8, innerHeight - pr.height - 8)));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
  };
  positionPopover();
  trigger.setAttribute('aria-expanded', 'true');

  const renderPad = () => {
    const [h, s, v] = currentHsv;
    const pureRgb = WeavyAppearance.hsvToRgb(h, 100, 100);
    pad.style.backgroundColor = WeavyAppearance.toHex(...pureRgb);
    pad.setAttribute('aria-valuenow', String(s));
    pad.setAttribute('aria-valuetext', `Saturation ${s}%, Brightness ${v}%`);
    thumb.style.left = `${s}%`;
    thumb.style.top = `${100 - v}%`;
    hueEl.value = String(h);
    if (document.activeElement !== valInput) {
      valInput.value = WeavyAppearance.formatColor(tone, format);
      valInput.classList?.remove('invalid');
      valInput.removeAttribute?.('aria-invalid');
    }
  };
  const commitHex = (value, keepHsv = false) => {
    if (!pop.isConnected || !value) return;
    const parsed = WeavyAppearance.parseColor(value);
    if (!parsed) return;
    editCustomTones();
    tone = state.settings[key] = parsed;
    if (!keepHsv) currentHsv = WeavyAppearance.rgbToHsv(...WeavyAppearance.rgb(parsed));
    renderPad();
    syncingSelf = true;
    try {
      syncColorControl(key);
      afterSettingChanged(cfg.scope);
    } finally {
      syncingSelf = false;
    }
    renderPresets();
    saveSettings();
  };
  const applyPadClientPoint = (clientX, clientY) => {
    const rect = pad.getBoundingClientRect();
    const s = Math.max(0, Math.min(100, Math.round(((clientX - rect.left) / Math.max(1, rect.width)) * 100)));
    const v = Math.max(0, Math.min(100, Math.round((1 - (clientY - rect.top) / Math.max(1, rect.height)) * 100)));
    currentHsv = [currentHsv[0], s, v];
    commitHex(WeavyAppearance.toHex(...WeavyAppearance.hsvToRgb(...currentHsv)), true);
  };
  const resetColor = e => { e.preventDefault(); resetSingleSetting(key); };
  pad.addEventListener('dblclick', resetColor);
  hueEl.title = 'Double-click to reset color';
  hueEl.addEventListener('dblclick', resetColor);

  let activeDragCleanup = null;
  pad.addEventListener('pointerdown', e => {
    if (e.isPrimary === false || e.button !== 0) return;
    e.preventDefault();
    activeDragCleanup?.();
    pad.setPointerCapture?.(e.pointerId);
    applyPadClientPoint(e.clientX, e.clientY);
    const onMove = ev => {
      if (ev.pointerId === e.pointerId) applyPadClientPoint(ev.clientX, ev.clientY);
    };
    const onEnd = ev => { if (ev.pointerId === e.pointerId) cleanup(); };
    const cleanup = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
      pad.removeEventListener('lostpointercapture', onEnd);
      window.removeEventListener('blur', cleanup);
      if (pad.hasPointerCapture?.(e.pointerId)) pad.releasePointerCapture(e.pointerId);
      if (activeDragCleanup === cleanup) activeDragCleanup = null;
    };
    activeDragCleanup = cleanup;
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
    pad.addEventListener('lostpointercapture', onEnd);
    window.addEventListener('blur', cleanup);
  });
  pad.addEventListener('keydown', e => {
    if (WeavyUI.ignoreKey(e)) return;
    const step = e.shiftKey ? 10 : 2;
    let [h, s, v] = currentHsv;
    if (WeavyUI.keyName(e) === 'ArrowRight') s = Math.min(100, s + step);
    else if (WeavyUI.keyName(e) === 'ArrowLeft') s = Math.max(0, s - step);
    else if (WeavyUI.keyName(e) === 'ArrowUp') v = Math.min(100, v + step);
    else if (WeavyUI.keyName(e) === 'ArrowDown') v = Math.max(0, v - step);
    else return;
    e.preventDefault();
    currentHsv = [h, s, v];
    commitHex(WeavyAppearance.toHex(...WeavyAppearance.hsvToRgb(...currentHsv)), true);
  });
  hueEl.addEventListener('input', () => {
    currentHsv = [Number(hueEl.value), currentHsv[1], currentHsv[2]];
    commitHex(WeavyAppearance.toHex(...WeavyAppearance.hsvToRgb(...currentHsv)), true);
  });
  pop.querySelectorAll('input[name="wc-color-fmt"]').forEach(r => {
    r.addEventListener('change', () => {
      if (r.checked) {
        format = r.value;
        valInput.value = WeavyAppearance.formatColor(tone, format);
        valInput.classList?.remove('invalid');
        valInput.removeAttribute?.('aria-invalid');
      }
    });
  });
  valInput.addEventListener('input', () => {
    const parsed = WeavyAppearance.parseColor(valInput.value);
    if (parsed) {
      valInput.classList?.remove('invalid');
      valInput.removeAttribute?.('aria-invalid');
      commitHex(parsed);
    } else {
      const hasText = !!valInput.value.trim();
      valInput.classList?.toggle('invalid', hasText);
      if (hasText) valInput.setAttribute?.('aria-invalid', 'true');
      else valInput.removeAttribute?.('aria-invalid');
    }
  });
  valInput.addEventListener('keydown', ev => {
    if (WeavyUI.ignoreKey(ev)) return;
    if (WeavyUI.keyName(ev) === 'Enter') {
      ev.preventDefault();
      const parsed = WeavyAppearance.parseColor(valInput.value);
      // The HSL display rounds to whole degrees and percentages.
      if (parsed && valInput.value !== WeavyAppearance.formatColor(tone, format)) commitHex(parsed);
      valInput.classList?.remove('invalid');
      valInput.removeAttribute?.('aria-invalid');
      valInput.value = WeavyAppearance.formatColor(tone, format);
    } else if (WeavyUI.keyName(ev) === 'Escape') {
      const formatted = WeavyAppearance.formatColor(tone, format);
      const isInvalid = valInput.classList?.contains('invalid') || valInput.value.trim() !== formatted;
      if (isInvalid) {
        ev.preventDefault();
        ev.stopPropagation();
        valInput.classList?.remove('invalid');
        valInput.removeAttribute?.('aria-invalid');
        valInput.value = formatted;
      }
    }
  });
  valInput.addEventListener('blur', () => {
    valInput.classList?.remove('invalid');
    valInput.removeAttribute?.('aria-invalid');
    valInput.value = WeavyAppearance.formatColor(tone, format);
  });
  pop.querySelectorAll('[data-swatch]').forEach(b => b.addEventListener('click', () => commitHex(b.dataset.swatch)));
  pop.querySelector('[data-eyedropper]')?.addEventListener('click', async () => {
    try {
      const res = await new EyeDropper().open();
      const parsed = WeavyAppearance.parseColor(res?.sRGBHex);
      if (parsed) commitHex(parsed);
    } catch {}
  });
  pop.querySelector('[data-pop-reset]').addEventListener('click', () => { resetSingleSetting(key); renderPad(); });
  pop.querySelector('[data-pop-close]').addEventListener('click', () => closeColorPopover(true));

  const onOutside = ev => { if (!pop.contains(ev.target) && ev.target !== trigger) closeColorPopover(false); };
  const onKey = ev => { if (WeavyUI.ignoreKey(ev)) return; if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); closeColorPopover(true); } };
  pop.addEventListener('keydown', ev => {
    if (WeavyUI.ignoreKey(ev)) return;
    if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeColorPopover(true); }
    else WeavyUI.trapModalFocus?.(pop, ev);
  });
  document.addEventListener('keydown', onKey);
  pop._outsideTimer = setTimeout(() => { if (pop.isConnected) document.addEventListener('click', onOutside); }, 0);

  activeColorPopover = {
    key, el: pop, trigger, onOutside, onKey,
    cleanupDrag: () => activeDragCleanup?.(),
    reposition: positionPopover,
    sync: (hex, force = false) => {
      if (syncingSelf || (!force && hex === tone)) return;
      tone = hex;
      currentHsv = WeavyAppearance.rgbToHsv(...WeavyAppearance.rgb(hex || '#ffffff'));
      renderPad();
    }
  };
  renderPad();
  valInput.focus();
}

let customPresets = [], selectedPreset = '', presetsOptionSignature = null;
const allPresets = () => [...WeavyAppearance.presets, ...customPresets];
function applySelectedPreset() {
  const p = allPresets().find(item => item.id === selectedPreset);
  if (!p) return;
  Object.assign(state.settings, p.values);
  saveSettings(); renderSettings(true);
}
function renderPresets() {
  const list = allPresets();
  let selected = list.find(p => p.id === selectedPreset);
  if (!selected) { selected = list.find(p => WeavyAppearance.equal(p.values, state.settings)); selectedPreset = selected?.id || ''; }
  const select = document.getElementById('appearance-preset');
  const optSig = customPresets.map(p => `${p.id}\0${p.name}`).join('\n');
  if (optSig !== presetsOptionSignature) {
    presetsOptionSignature = optSig;
    select.innerHTML = '<option value="" disabled>Custom appearance</option><optgroup label="Built-in">' + WeavyAppearance.presets.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('') + '</optgroup>' + (customPresets.length ? '<optgroup label="My presets">' + customPresets.map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('') + '</optgroup>' : '');
  }
  select.value = selectedPreset;
  const own = !!selected?.id.startsWith('custom-');
  document.getElementById('preset-apply').disabled = !selected;
  const nameInput = document.getElementById('preset-name');
  if (own && !nameInput.value) nameInput.value = selected.name;
  document.getElementById('preset-update').disabled = !own;
  document.getElementById('preset-delete').disabled = !own;
  const modified = !selected || !WeavyAppearance.equal(selected.values, state.settings);
  const badge = document.getElementById('preset-modified-badge');
  if (badge) {
    badge.hidden = !modified;
    badge.textContent = selected ? 'Modified' : 'Custom';
  }
  document.getElementById('preset-status').textContent = selected && modified
    ? 'Modified · update your preset or save a new one.'
    : selected
      ? 'Preset: ' + selected.name + ' · includes dock and settings-page theme.'
      : 'Custom appearance · save as a preset or copy snapshot.';
}

async function persistPreset(operation) {
  const name = document.getElementById('preset-name').value.trim();
  if (operation !== 'delete' && !name) { document.getElementById('preset-name').focus(); notify('Enter a preset name'); return; }
  if (operation !== 'create' && !selectedPreset.startsWith('custom-')) return;
  if (operation === 'delete' && !confirm('Delete this custom preset? Your current appearance will stay the same.')) return;
  const buttons = ['preset-create', 'preset-update', 'preset-delete'];
  buttons.forEach(id => { document.getElementById(id).disabled = true; });
  try {
    const result = await chrome.runtime.sendMessage({ action: 'presetMutation', operation, id: selectedPreset, name, values: WeavyAppearance.snapshot(state.settings) });
    if (!result?.success) throw new Error(result?.error || 'Could not save preset');
    customPresets = result.presets; selectedPreset = result.selectedId || '';
    if (operation === 'delete') document.getElementById('preset-name').value = '';
    notify(operation === 'delete' ? 'Preset deleted' : operation === 'update' ? 'Preset updated' : 'Preset created');
  } catch (error) { notify(error.message); }
  finally { document.getElementById('preset-create').disabled = false; renderPresets(); }
}

function openQuickFind() {
  WeavyUI.palette({
    clips: () => getFilteredClipsForPalette(),
    onChoose: async clip => {
      try { await copyClipPayload(clip); notifyCopied('Copied · paste into Weavy'); }
      catch { notify('Could not copy clip'); }
    },
    onDownload:downloadClip,
    onInspect: (clip, triggerEl) => openClipInspector(clip, triggerEl),
    onTogglePin: clip => {
      clip.pinned = !clip.pinned;
      saveClips(true);
      renderClipsList();
      notify(clip.pinned ? 'Pinned' : 'Unpinned');
    },
    onDelete: clip => deleteClipById(clip)
  });
}
function getFilteredClipsForPalette() { return [...state.clips].sort((a, b) => a.sortOrder - b.sortOrder); }

let currentSettingsSection = '';
const sectionLinks = [];
const visibleSettingsSections = new Set();
function markCurrentSection(id) {
  if (id === currentSettingsSection) return;
  currentSettingsSection = id;
  for (const { section, link } of sectionLinks) {
    if (section.id === id) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
  const link = sectionLinks.find(item => item.section.id === id)?.link;
  if (link) {
    const nav = link.parentElement, a = nav.getBoundingClientRect(), b = link.getBoundingClientRect();
    if (b.left < a.left) nav.scrollLeft -= a.left - b.left;
    else if (b.right > a.right) nav.scrollLeft += b.right - a.right;
  }
}
function refreshSection(id) {
  if (id === 'clips-section') renderClipsList();
  if (id === 'dock-position-section') { updatePositionPreview(); refreshCurrentPosition(); }
  if (id === 'diagnostics-section') refreshDiagnostics();
}
function initNavigation() {
  const nav = document.getElementById('settings-nav');
  const sections = [...document.querySelectorAll('.container > section')];
  const jump = section => {
    markCurrentSection(section.id);
    visibleSettingsSections.add(section.id);
    refreshSection(section.id);
    section.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  sections.forEach((section, index) => {
    section.hidden = false;
    if (!section.id) section.id = 'settings-section-' + index;
    const heading = section.querySelector('h2');
    heading.id = section.id + '-title';
    section.setAttribute('aria-labelledby', heading.id);
    const link = document.createElement('a');
    link.id = 'settings-link-' + index;
    link.href = '#' + section.id;
    link.textContent = heading.textContent;
    link.onclick = e => { e.preventDefault(); jump(section); };
    link.onkeydown = e => {
      if (WeavyUI.ignoreKey(e)) return;
      let next;
      if (WeavyUI.keyName(e) === 'ArrowRight') next = (index + 1) % sections.length;
      if (WeavyUI.keyName(e) === 'ArrowLeft') next = (index + sections.length - 1) % sections.length;
      if (WeavyUI.keyName(e) === 'Home') next = 0;
      if (WeavyUI.keyName(e) === 'End') next = sections.length - 1;
      if (next === undefined) return;
      e.preventDefault(); sectionLinks[next].link.focus({ preventScroll: true }); jump(sections[next]);
    };
    nav.appendChild(link); sectionLinks.push({ section, link });
  });
  markCurrentSection(sections[0]?.id);
  if ('IntersectionObserver' in globalThis) {
    const visibility = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          const entered = !visibleSettingsSections.has(target.id);
          visibleSettingsSections.add(target.id);
          if (entered) refreshSection(target.id);
        } else visibleSettingsSections.delete(target.id);
      }
      updatePreviewAlignment();
    }, { rootMargin: '200px 0px' });
    sections.forEach(section => visibility.observe(section));
    const onVisibilityHide = e => { if (!e?.persisted) { visibility.disconnect(); window.removeEventListener('pagehide', onVisibilityHide); } };
    window.addEventListener('pagehide', onVisibilityHide);
  } else {
    sections.forEach(section => visibleSettingsSections.add(section.id));
    sections.forEach(section => refreshSection(section.id));
  }
  const observer = new ResizeObserver(() => { updateTopbarOffset(); updatePreviewAlignment(); updatePositionPreview(); });
  observer.observe(document.querySelector('.container'));
  observer.observe(document.querySelector('.settings-topbar'));
  const onResizeObsHide = e => { if (!e?.persisted) { observer.disconnect(); window.removeEventListener('pagehide', onResizeObsHide); } };
  window.addEventListener('pagehide', onResizeObsHide);
  updateTopbarOffset();
}

let topbarEl = null, previewStageEl = null, lastStageBgPos = '';
function getTopbar() { return topbarEl?.isConnected ? topbarEl : (topbarEl = document.querySelector('.settings-topbar')); }
function updateSectionNavigation() {
  if (!sectionLinks.length) return;
  const bar = getTopbar();
  if (!bar) return;
  const top = bar.getBoundingClientRect().bottom + 20;
  let active = sectionLinks[0];
  for (const item of sectionLinks) {
    if (item.section.getBoundingClientRect().top <= top) active = item;
    else break;
  }
  const height = document.documentElement.scrollHeight;
  if (height > innerHeight && window.scrollY + innerHeight >= height - 2) active = sectionLinks.at(-1);
  markCurrentSection(active.section.id);
}
function refreshVisibleSections() {
  for (const id of ['dock-position-section', 'diagnostics-section']) {
    if (visibleSettingsSections.has(id)) refreshSection(id);
  }
}
function updateTopbarOffset() {
  const bar = getTopbar();
  if (!bar) return;
  document.documentElement.style.setProperty('--settings-topbar-offset', Math.ceil(bar.getBoundingClientRect().height + 12) + 'px');
}
let previewFrame = 0, resizeFrame = 0;
function updatePreviewAlignment() {
  if (previewFrame) return;
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0; updateSectionNavigation();
    if (!state.settings.settingsPatternEnabled) return;
    if (visibleSettingsSections.size && !visibleSettingsSections.has('appearance-section')) return;
    const stage = previewStageEl?.isConnected ? previewStageEl : (previewStageEl = document.querySelector('.preview-stage'));
    if (!stage) return;
    const r = stage.getBoundingClientRect(), pos = `${-r.left}px ${-r.top}px`;
    if (pos !== lastStageBgPos) { lastStageBgPos = pos; stage.style.backgroundPosition = pos; }
  });
}
function onWindowResize() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => { resizeFrame = 0; updatePreviewAlignment(); updatePositionPreview(); scheduleClipsRender(); activeColorPopover?.reposition?.(); });
}
window.addEventListener('scroll', updatePreviewAlignment, { passive: true });
window.addEventListener('resize', onWindowResize, { passive: true });

function renderSegmented(name, value) {
  document.querySelectorAll(`[name="${name}"]`).forEach(r => { r.checked = r.value === String(value); });
}

function updateCustomDefaultsUI() {
  const active = hasCustomDefaults();
  const badge = document.getElementById('custom-defaults-badge');
  const restoreBtn = document.getElementById('restore-factory-defaults-btn');
  if (badge) badge.hidden = !active;
  if (restoreBtn) restoreBtn.hidden = !active;
}

let downloadCounter=0;
function previewTemplate() {
  const input=document.getElementById('filename-template');
  const message=document.getElementById('template-message');
  const preview=document.getElementById('template-preview');
  const check=WeavyDefaults.templateEntry(input.value);
  const summary=document.getElementById('filename-summary');
  if (summary) summary.textContent=check.valid ? check.value : state.settings.filenameTemplate;
  document.getElementById('template-count').textContent=input.value.length+' / 120';
  for (const chip of document.querySelectorAll('#template-tools [data-token]')) {
    chip.classList.toggle('used', input.value.includes('{'+chip.dataset.token+'}'));
  }
  for (const preset of document.querySelectorAll('#template-presets [data-pattern]')) {
    if (check.value===preset.dataset.pattern) preset.setAttribute('aria-current','true');
    else preset.removeAttribute('aria-current');
  }
  let error=check.reason;
  if (check.valid) {
    try {
      const n=check.value.includes('{n}')?WeavyTransfer.nextNumber(downloadCounter):1;
      const date=new Date();
      const sample={name:document.getElementById('sample-name').value,group:document.getElementById('sample-project').value};
      const format=(type,ext)=>WeavyTransfer.formatName({...sample,type},ext,check.value,n,date);
      document.getElementById('filename-graph').textContent=format('json','json');
      document.getElementById('filename-still').textContent=format('image','png');
    } catch (e) { error=e.message; }
  }
  input.setAttribute('aria-invalid',String(!!error));
  message.hidden=!error;
  message.textContent=error ? error+'. Draft only. Press Esc to revert.' : '';
  preview.hidden=!!error;
  return error ? null : check.value;
}
function bindTemplate() {
  const input=document.getElementById('filename-template');
  function edit() {
    const value=previewTemplate();
    if (!value || value===state.settings.filenameTemplate) return;
    state.settings.filenameTemplate=value;
    saveSettings();
  }
  input.addEventListener('input',e=>{ if (!e.isComposing) edit(); });
  input.addEventListener('compositionend',edit);
  input.addEventListener('keydown',e=>{
    if (WeavyUI.ignoreKey(e)) return;
    if (e.code==='Escape') {
      e.preventDefault();e.stopPropagation();
      input.value=state.settings.filenameTemplate;previewTemplate();
    } else if (WeavyUI.keyName(e)==='Enter') {e.preventDefault();edit();}
  });
  input.addEventListener('blur',()=>{
    if (previewTemplate() && input.value!==state.settings.filenameTemplate) {
      input.value=state.settings.filenameTemplate;
      previewTemplate();
    }
  });
  document.querySelectorAll('#template-tools [data-token]').forEach(button=>button.onclick=()=>{
    const token='{'+button.dataset.token+'}';
    if (input.value.length-input.selectionEnd+input.selectionStart+token.length>120) {
      notify('Use at most 120 characters');return;
    }
    input.setRangeText(token,input.selectionStart,input.selectionEnd,'end');
    input.focus();edit();
  });
  function replace(value){input.value=value;edit();input.focus();input.select();}
  document.querySelectorAll('#template-presets [data-pattern]').forEach(button=>{
    button.onclick=()=>replace(button.dataset.pattern);
  });
  document.getElementById('template-jump').onclick=()=>{
    input.focus({preventScroll:true});
    document.getElementById('download-names').scrollIntoView({
      block:'start', behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'
    });
  };
  for (const id of ['sample-name','sample-project']) {
    document.getElementById(id).addEventListener('input',previewTemplate);
  }
  document.getElementById('template-reset').onclick=()=>replace(getEffectiveDefault('filenameTemplate'));
}

function renderSettings(force = false) {
  const s = state.settings;
  const set = (id, v) => { const e = document.getElementById(id); if (e && (force || document.activeElement !== e)) e.value = v; };
  const check = (id, v) => { const e = document.getElementById(id); if (e) e.checked = !!v; };

  Object.keys(SLIDER_CONFIG).forEach(k => syncSliderControl(k, force));
  Object.keys(COLOR_CONFIG).forEach(k => syncColorControl(k, force));
  for (const [key, cfg] of Object.entries(SEGMENTED_CONFIG)) renderSegmented(cfg.name, s[key]);

  const template=document.getElementById('filename-template');
  if (template.getAttribute?.('aria-invalid')!=='true') set('filename-template',s.filenameTemplate);
  previewTemplate();
  check('toolbar-popup',s.toolbarPopup);
  set('dock-size-num',s.dockButtonSize);
  set('max-versions-num',s.maxVersions);
  check('settings-pattern-enabled', s.settingsPatternEnabled);
  check('dock-auto-hide', s.dockAutoHide);
  check('show-delete-confirm', s.showDeleteConfirm);
  check('capture-selection-before-save', s.captureSelectionBeforeSave);
  check('verify-selection-copy', s.verifySelectionCopy);
  check('smart-allow-debugger', s.smartAllowDebugger);
  check('restore-clipboard-after-debugger', s.restoreClipboardAfterDebuggerPaste);
  check('quick-paste-enabled', s.quickPasteEnabled);
  check('clamp-dock', s.clampDock);
  check('snap-dock', s.snapDock);
  check('per-project-position', s.perProjectPosition);
  check('show-drag-guides', s.showDragGuides);

  renderSegmented('capture-selection-method', s.captureSelectionMethod);
  renderSegmented('paste-method', s.pasteMethod);
  renderSegmented('site-mode', s.siteMode);

  const captureBlock = document.getElementById('capture-method-setting');
  if (captureBlock) {
    captureBlock.classList.toggle('disabled', !s.captureSelectionBeforeSave);
    captureBlock.querySelectorAll('input').forEach(input => { input.disabled = !s.captureSelectionBeforeSave; });
  }
  set('default-dock-x', s.defaultDockHorizontalOffset);
  set('default-dock-y', s.defaultDockVerticalOffset);

  updateCustomDefaultsUI();
  renderPresets();
  updateAppearancePreview();
  updatePageAppearance();
  updatePositionPreview();
  refreshVisibleSections();
}

function updatePageAppearance() {
  const s = WeavyAppearance.resolve(state.settings), root = document.documentElement;
  const fg = WeavyAppearance.foreground(s.settingsPanelColor), pageFg = WeavyAppearance.foreground(s.settingsBgColor);
  const isDarkPanel = fg === '#ffffff';
  const vars = {
    '--page-bg': s.settingsBgColor,
    '--panel-bg': s.settingsPanelColor,
    '--page-fg': pageFg,
    '--panel-fg': fg,
    '--panel-muted': isDarkPanel ? `rgba(${WeavyAppearance.rgb(fg).join(',')},.72)` : `rgba(${WeavyAppearance.rgb(fg).join(',')},.74)`,
    '--control-border': `color-mix(in srgb, var(--panel-fg) ${isDarkPanel ? '36%' : '50%'}, var(--panel-bg))`,
    '--danger': fg,
    '--ui-accent': s.settingsAccentColor,
    '--ui-on-accent': WeavyAppearance.foreground(s.settingsAccentColor),
    '--pattern-size': s.settingsPatternSpacing + 'px',
    '--pattern-color': `rgba(${WeavyAppearance.rgb(pageFg).join(',')},${s.settingsPatternEnabled ? Math.min(1,s.settingsPatternOpacity / 100) : 0})`
  };
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value);
  root.style.colorScheme = isDarkPanel ? 'dark' : 'light';
  const pat = document.getElementById('settings-pattern-enabled');
  if (pat) pat.checked = s.settingsPatternEnabled;
  ['settingsBgColor', 'settingsPanelColor', 'settingsAccentColor'].forEach(k=>syncColorControl(k));
  ['settingsPatternSpacing', 'settingsPatternOpacity'].forEach(k=>syncSliderControl(k));
  updatePreviewAlignment();
}

function updateAppearancePreview() {
  const s = state.settings;
  const previewBox = document.getElementById('dock-preview-box');
  if (!previewBox) return;
  previewBox.querySelectorAll('[data-preview-icon]').forEach(node=>{
    if(!node.firstChild)node.innerHTML=WeavyAppearance.icons[node.dataset.previewIcon];
  });
  WeavyAppearance.apply(previewBox, s);
  const metrics = document.getElementById('preview-metrics');
  if (metrics) metrics.textContent = `${s.dockButtonSize} px · ${Math.min(100,s.dockOpacity)}% opacity · ${s.dockBlur} px blur`;
  WeavyAppearance.centerGlyphs(previewBox);
  const help = document.getElementById('blur-help');
  if (help) {
    help.textContent = s.dockBlur > 0 && s.dockOpacity >= 100
      ? 'Blur is enabled but hidden by the opaque background. Try 65–85% background opacity.'
      : 'Blur softens content behind the dock. Background opacity never fades buttons or text.';
  }
}

function updatePositionPreview() {
  const vp = document.getElementById('position-preview'), dock = document.getElementById('position-preview-dock');
  if (!vp || !dock) return;
  const s = state.settings, w = vp.clientWidth, h = vp.clientHeight, dw = dock.offsetWidth || 180, dh = dock.offsetHeight || 42;
  let x = s.defaultDockHorizontalAnchor === 'left' ? s.defaultDockHorizontalOffset : s.defaultDockHorizontalAnchor === 'right' ? window.innerWidth - dw - s.defaultDockHorizontalOffset : window.innerWidth / 2 + s.defaultDockHorizontalOffset;
  let y = s.defaultDockVerticalAnchor === 'top' ? s.defaultDockVerticalOffset : s.defaultDockVerticalAnchor === 'center' ? window.innerHeight / 2 + s.defaultDockVerticalOffset : window.innerHeight - dh - s.defaultDockVerticalOffset;
  const scale = .28;
  x = Math.max(4, Math.min(w - dw - 4, (x - window.innerWidth / 2) * scale + w / 2));
  y = Math.max(4, Math.min(h - dh - 4, (y - window.innerHeight / 2) * scale + h / 2));
  dock.style.left = x + 'px'; dock.style.top = y + 'px';
}

function bindSetting(id, key, type = 'value', after) {
  const e = document.getElementById(id); if (!e) return;
  const affectsPreset = APPEARANCE_KEY_SET.has(key);
  e.addEventListener(type === 'checked' ? 'change' : 'input', () => {
    let v = type === 'checked' ? e.checked : e.value;
    if (e.type === 'number' || e.type === 'range') {
      if (e.value.trim() === '' || !Number.isFinite(Number(v))) return;
      v = Number(v);
      if (v === 0) v = 0;
    }
    state.settings[key] = v; saveSettings(); after?.();
    if (affectsPreset) renderPresets();
  });
  if (e.type === 'number') {
    const syncNumber = () => {
      const raw = e.value.trim(), num = Number(raw);
      if (raw !== '' && Number.isFinite(num)) {
        const clean = num === 0 ? 0 : num;
        if (clean !== state.settings[key]) { state.settings[key] = clean; saveSettings(); after?.(); }
      }
      e.removeAttribute?.('aria-invalid');
      e.value = String(state.settings[key] ?? getEffectiveDefault(key));
    };
    e.addEventListener('wheel', ev => { if (document.activeElement === e) ev.preventDefault(); }, { passive: false });
    e.addEventListener('change', syncNumber);
    e.addEventListener('blur', syncNumber);
    e.addEventListener('keydown', ev => {
      if (WeavyUI.ignoreKey(ev)) return;
      if (WeavyUI.keyName(ev) === 'Enter') { ev.preventDefault(); syncNumber(); }
      else if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); e.removeAttribute?.('aria-invalid'); e.value = String(state.settings[key] ?? getEffectiveDefault(key)); }
    });
  }
}

function bindSliderControl(key) {
  const cfg = SLIDER_CONFIG[key];
  const rangeEl = document.getElementById(cfg.rangeId);
  const numEl = document.getElementById(cfg.numId);
  const st = { justResetAt: 0, pointerActive: false };
  sliderStates.set(key, st);

  if (rangeEl) {
    const startInteract = () => { st.justResetAt = 0; st.pointerActive = true; };
    rangeEl.addEventListener('pointerdown', startInteract);
    rangeEl.addEventListener('keydown', () => { st.justResetAt = 0; });
    for(const type of ['pointerup','pointercancel','lostpointercapture']) {
      rangeEl.addEventListener(type, () => { st.pointerActive = false; });
    }

    rangeEl.addEventListener('input', () => {
      st.justResetAt = 0;
      const v = Number(rangeEl.value);
      if (!Number.isFinite(v)) return;
      const clamped = Math.min(cfg.max, Math.max(cfg.min, v));
      state.settings[key] = clamped === 0 ? 0 : clamped;
      syncSliderControl(key);
      afterSettingChanged(cfg.scope);
      if (APPEARANCE_KEY_SET.has(key)) renderPresets();
      saveSettings();
    });

    rangeEl.addEventListener('change', () => {
      if (Date.now() - st.justResetAt < 120) {
        st.justResetAt = 0;
        rangeEl.value = String(state.settings[key]);
        return;
      }
      st.pointerActive = false;
      syncSliderControl(key);
    });

    rangeEl.addEventListener('dblclick', e => {
      if (rangeEl.disabled) return;
      e?.preventDefault?.();
      st.justResetAt = Date.now();
      st.pointerActive = false;
      resetSingleSetting(key);
    });
  }

  if (numEl) {
    numEl.addEventListener('wheel', ev => { if (document.activeElement === numEl) ev.preventDefault(); }, { passive: false });
    numEl.addEventListener('input', () => {
      st.justResetAt = 0;
      const text = numEl.value.trim();
      if (!text || text === '-' || text === '.') { numEl.removeAttribute?.('aria-invalid'); return; }
      const rawNum = Number(text);
      if (!Number.isFinite(rawNum)) { numEl.setAttribute?.('aria-invalid', 'true'); return; }
      const converted = cfg.fromUi ? cfg.fromUi(rawNum) : rawNum;
      if (converted < cfg.min || converted > cfg.max) { numEl.setAttribute?.('aria-invalid', 'true'); return; }
      numEl.removeAttribute?.('aria-invalid');
      state.settings[key] = converted === 0 ? 0 : converted;
      syncSliderControl(key);
      afterSettingChanged(cfg.scope);
      if (APPEARANCE_KEY_SET.has(key)) renderPresets();
      saveSettings();
    });

    const commitNumeric = () => {
      const rawNum = Number(numEl.value);
      // Focusing a rounded percentage must not quantize the stored shadow strength.
      if (numEl.value.trim() !== '' && Number.isFinite(rawNum) && rawNum !== cfg.toUi?.(state.settings[key])) {
        const converted = cfg.fromUi ? cfg.fromUi(rawNum) : rawNum;
        const clamped = Math.min(cfg.max, Math.max(cfg.min, converted));
        const normalized = clamped === 0 ? 0 : clamped;
        if (normalized !== state.settings[key]) {
          state.settings[key] = normalized;
          afterSettingChanged(cfg.scope);
          if (APPEARANCE_KEY_SET.has(key)) renderPresets();
          saveSettings();
        }
      }
      numEl.removeAttribute?.('aria-invalid');
      syncSliderControl(key, true);
    };
    numEl.addEventListener('change', commitNumeric);
    numEl.addEventListener('blur', commitNumeric);
    numEl.addEventListener('keydown', ev => {
      if (WeavyUI.ignoreKey(ev)) return;
      if (WeavyUI.keyName(ev) === 'Enter') { ev.preventDefault(); commitNumeric(); }
      else if (WeavyUI.keyName(ev) === 'Escape') { ev.preventDefault(); numEl.removeAttribute?.('aria-invalid'); syncSliderControl(key, true); }
    });
  }
}

function bindColorControl(key) {
  const cfg = COLOR_CONFIG[key];
  const inputEl = document.getElementById(cfg.id);
  const swatchEl = document.querySelector(`[data-color-trigger="${key}"]`);
  if (inputEl) {
    inputEl.addEventListener('input', () => {
      const parsed = WeavyAppearance.parseColor(inputEl.value);
      if (!parsed) {
        const hasText = !!inputEl.value.trim();
        inputEl.classList?.toggle('invalid', hasText);
        if (hasText) inputEl.setAttribute?.('aria-invalid', 'true');
        else inputEl.removeAttribute?.('aria-invalid');
        return;
      }
      inputEl.classList?.remove('invalid');
      inputEl.removeAttribute?.('aria-invalid');
      editCustomTones();
      state.settings[key] = parsed;
      if (swatchEl) swatchEl.style.backgroundColor = parsed;
      const resetBtn = document.querySelector(`[data-reset-key="${key}"]`);
      if (resetBtn) resetBtn.disabled = parsed === String(getEffectiveDefault(key)).toLowerCase();
      if (activeColorPopover?.key === key) activeColorPopover.sync(parsed);
      afterSettingChanged(cfg.scope);
      if (APPEARANCE_KEY_SET.has(key)) renderPresets();
      saveSettings();
    });
    const commitColor = () => {
      const parsed = WeavyAppearance.parseColor(inputEl.value);
      inputEl.classList?.remove('invalid');
      inputEl.removeAttribute?.('aria-invalid');
      if (parsed && parsed !== WeavyAppearance.resolve(state.settings)[key]) {
        editCustomTones();
      state.settings[key] = parsed;
        afterSettingChanged(cfg.scope);
        if (APPEARANCE_KEY_SET.has(key)) renderPresets();
        saveSettings();
      }
      inputEl.value = WeavyAppearance.resolve(state.settings)[key];
      syncColorControl(key);
    };
    inputEl.addEventListener('change', commitColor);
    inputEl.addEventListener('blur', commitColor);
    inputEl.addEventListener('keydown', ev => {
      if (WeavyUI.ignoreKey(ev)) return;
      if (WeavyUI.keyName(ev) === 'Enter') { ev.preventDefault(); commitColor(); }
      else if (WeavyUI.keyName(ev) === 'Escape') {
        ev.preventDefault();
        inputEl.classList?.remove('invalid');
        inputEl.removeAttribute?.('aria-invalid');
        inputEl.value = WeavyAppearance.resolve(state.settings)[key];
        syncColorControl(key, true);
      }
    });
  }
  if (swatchEl) {
    swatchEl.addEventListener('click', e => {
      e.stopPropagation();
      openColorPopover(key, swatchEl);
    });
  }
}

async function copySettingsSnapshot(scope = 'appearance') {
  const snap = WeavyDefaults.createSnapshot({
    settings: state.settings,
    scope,
    saveState: (savingSettings || settingsJobs.length) ? 'pending' : 'saved'
  });
  const json = JSON.stringify(snap, null, 2);
  try {
    await WeavyTransfer.writeText(json);
    notifyCopied(scope === 'appearance' ? 'Appearance snapshot copied' : 'Settings snapshot copied');
  } catch {
    if (document.getElementById('wc-snapshot-dialog')) {
      notify('Clipboard blocked. Load the settings to copy them manually.');
    } else openSnapshotDialog({ initialText: json, mode: 'copy-fallback', scope });
  }
}

function downloadJsonFile(filename,data) {
  try {
    WeavyBackup.downloadBlob(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),filename);
    notify('Downloading '+filename);
  } catch (error) { notify('Download failed · '+error.message); }
}

async function promoteValuesToLocalDefaults(values) {
  const res = await chrome.runtime.sendMessage({ action: 'setCustomDefaults', values });
  if (!res?.success) throw new Error(res?.error || 'Could not save local defaults');
  customDefaults = validatedDefaults(res.customDefaults || values);
  updateCustomDefaultsUI();
  renderSettings();
}

async function restoreFactoryDefaults() {
  if (!confirm('Remove custom local defaults and reset appearance/settings reset targets back to factory values?')) return;
  const res = await chrome.runtime.sendMessage({ action: 'clearCustomDefaults' });
  if (!res?.success) { notify(res?.error || 'Could not restore factory defaults'); return; }
  customDefaults = null;
  updateCustomDefaultsUI();
  renderSettings();
  notify('Factory defaults restored');
}

const SETTING_LABELS = {
  themeMode:'Theme',
  accentColor: 'Dock accent color', bgColor: 'Dock background', borderRadius: 'Corner radius',
  dockButtonSize: 'Button size', dockOpacity: 'Background opacity', dockBlur: 'Backdrop blur',
  dockShadow: 'Shadow strength', accentMode: 'Accent usage', dockShadowSoftness: 'Shadow softness',
  dockShadowDirection: 'Shadow direction', dockShadowDistance: 'Shadow distance',
  dockBorderWidth: 'Outline thickness', dockBorderColor: 'Outline color', dockBorderOpacity: 'Outline opacity',
  settingsBgColor: 'Settings background', settingsPanelColor: 'Panel background',
  settingsAccentColor: 'Settings accent', settingsPatternSpacing: 'Pattern spacing',
  settingsPatternOpacity: 'Pattern contrast', settingsPatternEnabled: 'Background dots',
  defaultDockHorizontalAnchor: 'Horizontal anchor', defaultDockHorizontalOffset: 'Horizontal offset',
  defaultDockVerticalAnchor: 'Vertical anchor', defaultDockVerticalOffset: 'Vertical offset',
  dockOverflowMode: 'Pinned clips overflow', dockMaxWidth: 'Maximum dock width',
  clampDock: 'Keep inside viewport', snapDock: 'Snap near guides',
  perProjectPosition: 'Per-path position', showDragGuides: 'Drag insertion guides',
  showDeleteConfirm: 'Delete confirmation', siteMode: 'Site mode',
  dockAutoHide: 'Auto-hide dock', settingsOpenMode: 'Open settings in',
  pasteMethod: 'Paste method', captureSelectionBeforeSave: 'Copy selection on save',
  captureSelectionMethod: 'Save method', verifySelectionCopy: 'Verify selection copy',
  smartAllowDebugger: 'Smart Debugger fallback', duplicateBehavior: 'Duplicate behavior',
  maxVersions: 'Keep versions', restoreClipboardAfterDebuggerPaste: 'Restore clipboard',
  filenameTemplate:'Download filename', toolbarPopup:'Quick popup',
  quickPasteEnabled: 'Quick Paste Alt+1…9'
};
function formatSnapshotVal(key, val) {
  if (typeof val === 'boolean') return val ? 'on' : 'off';
  if (key === 'maxVersions' && Number(val) === 0) return 'Unlimited';
  if (key === 'dockShadow') return `${Math.round(Number(val) / 48 * 100)}%`;
  const unit = WeavyDefaults.SETTING_UNITS?.[key];
  if (unit && typeof val === 'number') return unit === '°' ? `${val}°` : `${val} ${unit}`;
  return String(val ?? '—');
}
function renderDiffBadge(key, val) {
  const formatted = esc(formatSnapshotVal(key, val));
  if (COLOR_CONFIG[key]) return `<span class="wc-diff-chip" style="background:${esc(String(val))}"></span>${formatted}`;
  return formatted;
}

function openSnapshotDialog({ initialText = '', mode = 'paste', scope = 'settings' } = {}) {
  document.getElementById('wc-snapshot-dialog')?.remove();
  const previousFocus = document.activeElement;
  const dialog = document.createElement('dialog');
  dialog.id = 'wc-snapshot-dialog'; dialog.className = 'wc-modal-dialog';
  dialog.setAttribute('aria-label', mode === 'copy-fallback' ? 'Copy settings snapshot' : 'Paste or import settings snapshot');
  const titleText = (mode === 'copy-fallback' ? 'Copy ' : 'Import ') + scope + ' snapshot';
  dialog.innerHTML = `
    <div class="history-header">
      <div><strong>${titleText}</strong><div class="clip-meta">Select the changes to apply. Your clips stay on this device.</div></div>
      <button type="button" class="history-close" aria-label="Close snapshot dialog">×</button>
    </div>
    <div class="button-row" style="margin-bottom:8px">
      <button type="button" class="btn-ghost" id="wc-snap-fill-appearance">Load current appearance</button>
      <button type="button" class="btn-ghost" id="wc-snap-fill-settings">Load all settings</button>
      <button type="button" class="btn-ghost" id="wc-snap-read-clip">Read clipboard</button>
      <button type="button" class="btn-ghost" id="wc-snap-open-file">Open JSON…</button>
      <input type="file" id="wc-snap-file" accept=".json,application/json" hidden>
    </div>
    <textarea spellcheck="false" autocomplete="off" id="wc-snap-textarea" class="wc-dialog-textarea" aria-label="Settings JSON snapshot" placeholder='Paste a WeavyClips snapshot or JSON object, e.g. {"borderRadius": 14, "dockBlur": 12}'></textarea>
    <p class="wc-dialog-status status" id="wc-snap-status" role="status"></p>
    <div id="wc-snap-sample" hidden>
      <span class="wc-sample-dock" aria-hidden="true"><span class="wc-glyph">💾</span><span class="wc-glyph">⚙️</span></span>
      <span id="wc-sample-description"></span>
    </div>
    <div id="wc-snap-diff" class="wc-snap-diff" aria-label="Setting changes preview" hidden></div>
    <div class="wc-dialog-footer">
      <div class="button-row">
        <button type="button" class="btn-secondary" id="wc-snap-copy">Copy JSON</button>
        <button type="button" class="btn-ghost" id="wc-snap-export-default">Download default-backup.json</button>
      </div>
      <div class="button-row">
        <button type="button" class="btn-secondary" id="wc-snap-promote">Apply &amp; set as defaults</button>
        <button type="button" class="btn-primary" id="wc-snap-apply">Apply now</button>
      </div>
    </div>`;
  document.body.appendChild(dialog);
  const textarea = dialog.querySelector('#wc-snap-textarea');
  const statusEl = dialog.querySelector('#wc-snap-status');
  const diffEl = dialog.querySelector('#wc-snap-diff');
  const applyBtn = dialog.querySelector('#wc-snap-apply');
  const promoteBtn = dialog.querySelector('#wc-snap-promote');
  const exportDefBtn = dialog.querySelector('#wc-snap-export-default');
  textarea.value = initialText;

  const sample = dialog.querySelector('#wc-snap-sample');
  const copyBtn = dialog.querySelector('#wc-snap-copy');
  let lastParsed = null, reviewed = null;
  let excluded = new Set();
  const selectedValues = () => Object.fromEntries(
    Object.entries(lastParsed.values).filter(([key]) => !excluded.has(key))
  );
  const updateSample = () => {
    const values=selectedValues();
    const effective=WeavyAppearance.resolve({...state.settings,...values});
    sample.hidden=!Object.keys(values).some(key=>APPEARANCE_KEY_SET.has(key));
    if (!sample.hidden) {
      sample.style.background=effective.settingsBgColor;
      sample.style.color=WeavyAppearance.foreground(effective.settingsBgColor);
      WeavyAppearance.apply(sample.firstElementChild, effective);
      dialog.querySelector('#wc-sample-description').textContent =
        `${effective.themeMode} · ${effective.dockButtonSize} px · ${Math.min(100,effective.dockOpacity)}% opacity`;
    }
    const selected=Object.keys(values).length;
    applyBtn.disabled=promoteBtn.disabled=exportDefBtn.disabled=copyBtn.disabled=!selected;
    applyBtn.textContent=excluded.size ? `Apply selected (${selected})` : 'Apply now';
  };
  const validate = (keepSelection=false) => {
    sample.hidden=true;
    copyBtn.disabled=true;
    if (!keepSelection) excluded.clear();
    const text = textarea.value.trim();
    if (!text) {
      lastParsed = null;
      statusEl.textContent = 'Paste a JSON snapshot or load current settings above.';
      statusEl.dataset.error = 'false';
      if (diffEl) { diffEl.hidden = true; diffEl.innerHTML = ''; }
      applyBtn.disabled = promoteBtn.disabled = exportDefBtn.disabled = true;
      return;
    }
    try {
      const parsed = WeavyDefaults.parseSnapshot(text);
      if (parsed.invalidFields.length) throw Error('Fix invalid settings before importing. '+parsed.invalidFields.slice(0,2).join(', '));
      if (scope==='appearance' && parsed.appliedKeys.some(k=>!APPEARANCE_KEY_SET.has(k)))
        throw Error('This includes non-appearance settings. Use Import settings in Backup.');
      if (!('themeMode' in parsed.values) && state.settings.themeMode!=='custom' &&
          parsed.appliedKeys.some(k=>COLOR_CONFIG[k])) {
        const visible=WeavyAppearance.resolve(state.settings);
        for(const k of WeavyAppearance.COLOR_KEYS){
          if(!(k in parsed.values)){parsed.values[k]=visible[k];parsed.appliedKeys.push(k);}
        }
        parsed.values.themeMode='custom';parsed.appliedKeys.push('themeMode');
      }
      lastParsed = parsed;
      reviewed = { revision:acknowledgedRevision, text, settings:{ ...state.settings } };
      const changed = parsed.appliedKeys.filter(k => state.settings[k] !== parsed.values[k]);
      const notes = [`Valid ${parsed.scope} snapshot`, `${parsed.appliedKeys.length} setting${parsed.appliedKeys.length === 1 ? '' : 's'}`, `${changed.length} change${changed.length === 1 ? '' : 's'} vs current`];
      if (parsed.appliedKeys.some(k=>parsed.values[k]!==state.settings[k] &&
          ((k==='smartAllowDebugger' && parsed.values[k]) || String(parsed.values[k]).startsWith('debugger_')))) {
        notes.push('Enables debugger access during capture or paste');
      }
      if (parsed.ignoredKeys.length) notes.push(`ignored ${parsed.ignoredKeys.length} unknown`);
      statusEl.textContent = notes.join(' · ');
      statusEl.dataset.error = 'false';
      if (diffEl) {
        diffEl.hidden = false;
        diffEl.innerHTML = changed.length
          ? changed.map(k => `<label class="wc-snap-diff-row"><input type="checkbox" data-include="${k}" aria-label="Apply ${esc(SETTING_LABELS[k] || k)}"><span class="wc-snap-diff-key">${esc(SETTING_LABELS[k] || k)}</span><span class="wc-snap-diff-vals"><span class="wc-snap-diff-old">${renderDiffBadge(k, state.settings[k])}</span><span>→</span><span class="wc-snap-diff-new">${renderDiffBadge(k, parsed.values[k])}</span></span></label>`).join('')
          : '<div class="wc-snap-diff-empty">All parsed settings already match your current configuration.</div>';
      }
      for (const field of diffEl.querySelectorAll('[data-include]')) {
        const key=field.dataset.include;
        field.checked=!excluded.has(key);
        field.onchange=()=>{
          if (field.checked) excluded.delete(key);
          else excluded.add(key);
          updateSample();
        };
      }
      updateSample();
    } catch (error) {
      lastParsed = null;
      statusEl.textContent = error.message || 'Invalid snapshot';
      statusEl.dataset.error = 'true';
      if (diffEl) { diffEl.hidden = true; diffEl.innerHTML = ''; }
      applyBtn.disabled = promoteBtn.disabled = exportDefBtn.disabled = true;
    }
  };
  validate();
  let readEpoch=0;
  const edited=()=>{ ++readEpoch; validate(); };
  textarea.addEventListener('input', edited);

  const close = () => { if (dialog.hasAttribute('aria-busy')) return; ++readEpoch; if (dialog.open) dialog.close(); dialog.remove(); previousFocus?.focus?.({ preventScroll: true }); };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.querySelector('.history-close').onclick = close;

  dialog.querySelector('#wc-snap-fill-appearance').onclick = () => {
    textarea.value = JSON.stringify(WeavyDefaults.createSnapshot({ settings: state.settings, scope: 'appearance', saveState: savingSettings || settingsJobs.length ? 'pending' : 'saved' }), null, 2);
    edited();
  };
  dialog.querySelector('#wc-snap-fill-settings').onclick = () => {
    textarea.value = JSON.stringify(WeavyDefaults.createSnapshot({ settings: state.settings, scope: 'settings', saveState: savingSettings || settingsJobs.length ? 'pending' : 'saved' }), null, 2);
    edited();
  };
  async function readSnapshot(read, fromClipboard=false) {
    if (dialog.hasAttribute('aria-busy')) return;
    const token=++readEpoch;
    const active=()=>dialog.isConnected && token===readEpoch;
    try {
      const text=await read();
      if (!active()) return;
      if (fromClipboard) {
        // Only display parsed settings. An unrelated clipboard may contain private data.
        let parsed;
        try { parsed=WeavyDefaults.parseSnapshot(text); }
        catch { throw Error('No valid snapshot on the clipboard. Paste JSON or open a file.'); }
        if (parsed.invalidFields.length) throw Error('Clipboard has invalid settings. Paste JSON to edit.');
        const incoming=JSON.parse(text);
        if (incoming.product!=='WeavyClips' && !incoming.values && !Object.keys(incoming).every(k=>parsed.appliedKeys.includes(k))) {
          throw Error('Use a WeavyClips snapshot or paste settings manually.');
        }
        // Canonical values already include any unit conversion performed on read.
        textarea.value=JSON.stringify({
          product:'WeavyClips',schemaVersion:1,scope:parsed.scope,values:parsed.values
        },null,2);
      } else textarea.value=text;
      validate();
    } catch (error) {
      if (!active()) return;
      statusEl.textContent=error.message||'Unable to read snapshot. Paste JSON manually.';
      statusEl.dataset.error='true';
    }
  }
  const fileInput=dialog.querySelector('#wc-snap-file');
  dialog.querySelector('#wc-snap-open-file').onclick=()=>fileInput.click();
  fileInput.onchange=()=>{
    const file=fileInput.files[0];fileInput.value='';
    if(!file)return;
    return readSnapshot(()=>{
      if(file.size>256*1024)throw Error('Use Import backup for large files');
      return file.text();
    });
  };
  dialog.querySelector('#wc-snap-read-clip').onclick=()=>readSnapshot(async()=>{
    try { return await navigator.clipboard.readText(); }
    catch { throw Error('Clipboard read blocked — paste manually with Ctrl+V'); }
  },true);
  copyBtn.onclick = async () => {
    if (!lastParsed) return;
    const values=selectedValues();
    const clean={
      schemaVersion:1,product:'WeavyClips',scope:lastParsed.scope,
      units:Object.fromEntries(Object.entries(WeavyDefaults.SETTING_UNITS).filter(([k])=>Object.hasOwn(values,k))),
      values
    };
    const portable=JSON.stringify(clean,null,2);
    const epoch=++readEpoch;
    try {
      await WeavyTransfer.writeText(portable);
      notifyCopied('Snapshot JSON copied');
    } catch {
      if (!dialog.isConnected || epoch!==readEpoch) return;
      textarea.value=portable;edited();
      textarea.focus(); textarea.select();
      notify('Press Ctrl+C to copy selected JSON');
    }
  };
  async function commitSnapshot(promote) {
    if (!lastParsed || dialog.hasAttribute('aria-busy')) return;
    ++readEpoch;
    dialog.setAttribute('aria-busy','true');
    const editors=[...dialog.querySelectorAll('textarea,input,button')].filter(el=>!el.disabled);
    editors.forEach(el=>el.disabled=true);
    let committed=false;
    try {
      const values=selectedValues();
      if (!await drainSettings() || settingsJobs.length) {
        throw Error('Pending settings could not be saved. Retry before importing.');
      }
      if (reviewed.text!==textarea.value.trim() || reviewed.revision!==acknowledgedRevision ||
          Object.keys(values).some(k=>reviewed.settings[k]!==state.settings[k])) {
        validate(reviewed.text===textarea.value.trim());
        throw Error('Settings changed. Review the refreshed preview and apply again.');
      }
      const patch=Object.fromEntries(Object.entries(values).filter(([k,v])=>v!==state.settings[k]));
      if (Object.keys(patch).length) {
        // The worker checks this revision inside its serialized storage queue.
        const response=await chrome.runtime.sendMessage({action:'patchSettings',patch,ifRevision:reviewed.revision});
        if (!response?.success) {
          validate(true);
          throw Error(response?.error || 'Could not save. Try Apply again.');
        }
        if (Number(response.revision)<acknowledgedRevision) {
          validate(true);
          throw Error('Settings changed again. Review the refreshed preview.');
        }
        acknowledgedRevision=Number(response.revision)||acknowledgedRevision;
        Object.assign(state.settings,patch,{_revision:acknowledgedRevision});
        settingsSnapshot={...state.settings};
        if ('filenameTemplate' in patch) {
          document.getElementById('filename-template').value=patch.filenameTemplate;
          previewTemplate();
        }
        renderSettings();
      }
      committed=true;
      if (promote) await promoteValuesToLocalDefaults(values);
      dialog.removeAttribute('aria-busy');
      if (dialog.isConnected) close();
      notify(promote ? `Saved ${Object.keys(values).length} local defaults` : `Applied ${Object.keys(patch).length} changes`);
    } catch (error) {
      if (committed) validate(true);
      statusEl.textContent=(committed?'Changes applied. Defaults not saved. ':'')+(error.message || 'Could not save settings');
      statusEl.dataset.error='true';
    } finally {
      editors.forEach(el=>el.disabled=false);
      dialog.removeAttribute('aria-busy');
      if (dialog.isConnected) {
        if (lastParsed) updateSample();
        else applyBtn.disabled=promoteBtn.disabled=exportDefBtn.disabled=copyBtn.disabled=true;
      }
    }
  }
  applyBtn.onclick=()=>commitSnapshot(false);
  promoteBtn.onclick=()=>commitSnapshot(true);
  exportDefBtn.onclick = () => {
    if (!lastParsed) return;
    const backup = WeavyDefaults.buildDefaultBackup({ ...state.settings, ...selectedValues() });
    downloadJsonFile('default-backup.json', backup);
  };

  dialog.showModal();
  textarea.focus();
  if (mode === 'copy-fallback') textarea.select();
  else if (!initialText) dialog.querySelector('#wc-snap-read-clip').click();
}

function onGlobalKeydown(e) {
  if (!WeavyUI.alt(e) || document.querySelector('.wc-modal-dialog[open],#clip-history-overlay,#wc-color-popover,#icon-picker')) return;
  if (e.code==='KeyK') {
    e.preventDefault();
    const existing = document.getElementById('wc-command-palette');
    if (existing) existing._close?.();
    else openQuickFind();
  }
}

function attachListeners() {
  bindTemplate();
  Object.keys(SLIDER_CONFIG).forEach(bindSliderControl);
  Object.keys(COLOR_CONFIG).forEach(bindColorControl);

  document.querySelectorAll('[data-reset-key]').forEach(btn => {
    btn.addEventListener('click', () => resetSingleSetting(btn.dataset.resetKey));
  });

  for (const [key, cfg] of Object.entries(SEGMENTED_CONFIG)) {
    const radios = [...document.querySelectorAll(`[name="${cfg.name}"]`)];
    radios.forEach(radio => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        radios.forEach(other => { if (other !== radio) other.checked = false; });
        state.settings[key] = cfg.numeric ? Number(radio.value) : radio.value;
        if(key==='dockButtonSize')document.getElementById('dock-size-num').value=radio.value;
        if(key==='maxVersions')document.getElementById('max-versions-num').value=radio.value;
        saveSettings();
        cfg.after?.();
        if (APPEARANCE_KEY_SET.has(key)) renderPresets();
      });
    });
  }
  const nudgeRadios = [...document.querySelectorAll('[name="dock-nudge-step"]')];
  nudgeRadios.forEach(r => r.addEventListener('change', () => {
    if (r.checked) nudgeRadios.forEach(o => { if (o !== r) o.checked = false; });
  }));

  bindSetting('toolbar-popup','toolbarPopup','checked');
  for(const [id,key] of [['dock-size-num','dockButtonSize'],['max-versions-num','maxVersions']]){
    const el=document.getElementById(id);
    const commit=()=>{
      const check=WeavyDefaults.sanitizeSettingEntry(key,el.value);
      if(check.valid && state.settings[key]!==check.value){
        state.settings[key]=check.value;
        renderSegmented(SEGMENTED_CONFIG[key].name,check.value);
        if(key==='dockButtonSize'){updateAppearancePreview();renderPresets();}
        saveSettings();
      }
      el.value=String(state.settings[key]);
    };
    el.addEventListener('change',commit);
    el.addEventListener('blur',commit);
    el.addEventListener('wheel',ev=>{if(document.activeElement===el)ev.preventDefault();},{passive:false});
    el.addEventListener('keydown',ev=>{
      if (WeavyUI.ignoreKey(ev)) return;
      if(WeavyUI.keyName(ev)==='Enter'){ ev.preventDefault();commit(); }
      if(WeavyUI.keyName(ev)==='Escape'){ ev.preventDefault();el.value=String(state.settings[key]); }
    });
  }
  bindSetting('dock-auto-hide', 'dockAutoHide', 'checked');
  bindSetting('settings-pattern-enabled', 'settingsPatternEnabled', 'checked', updatePageAppearance);
  bindSetting('show-delete-confirm', 'showDeleteConfirm', 'checked');
  bindSetting('capture-selection-before-save', 'captureSelectionBeforeSave', 'checked', () => renderSettings());
  bindSetting('verify-selection-copy', 'verifySelectionCopy', 'checked');
  bindSetting('smart-allow-debugger', 'smartAllowDebugger', 'checked');
  bindSetting('restore-clipboard-after-debugger', 'restoreClipboardAfterDebuggerPaste', 'checked');
  bindSetting('quick-paste-enabled', 'quickPasteEnabled', 'checked');
  bindSetting('clamp-dock', 'clampDock', 'checked');
  bindSetting('snap-dock', 'snapDock', 'checked');
  bindSetting('per-project-position', 'perProjectPosition', 'checked');
  bindSetting('show-drag-guides', 'showDragGuides', 'checked');

  document.querySelectorAll('[name="capture-selection-method"]').forEach(r => { r.onchange = () => { if (r.checked) { state.settings.captureSelectionMethod = r.value; saveSettings(); } }; });
  document.querySelectorAll('[name="paste-method"]').forEach(r => { r.onchange = () => { if (r.checked) { state.settings.pasteMethod = r.value; saveSettings(); } }; });
  document.querySelectorAll('[name="site-mode"]').forEach(r => { r.onchange = () => { if (r.checked) { state.settings.siteMode = r.value; saveSettings(); } }; });

  [['default-dock-x', 'defaultDockHorizontalOffset'], ['default-dock-y', 'defaultDockVerticalOffset']].forEach(([id, k]) => {
    bindSetting(id, k, 'value', () => updatePositionPreview());
  });

  document.getElementById('appearance-preset').onchange = () => {
    const preset = allPresets().find(p => p.id === document.getElementById('appearance-preset').value);
    if (!preset) return;
    selectedPreset = preset.id;
    Object.assign(state.settings, preset.values);
    saveSettings(); renderSettings();
    document.getElementById('preset-name').value = preset.id.startsWith('custom-') ? preset.name : '';
  };
  document.getElementById('preset-apply').onclick = applySelectedPreset;
  document.getElementById('preset-create').onclick = () => persistPreset('create');
  document.getElementById('preset-update').onclick = () => persistPreset('update');
  document.getElementById('preset-delete').onclick = () => persistPreset('delete');

  document.getElementById('quick-find-btn').onclick = openQuickFind;
  document.getElementById('retry-settings-btn').onclick = () => drainSettings();
  document.getElementById('retry-clips-btn').onclick = () => clipStore.flush();
  document.getElementById('apply-defaults-btn').onclick = applyBundledDefaults;
  document.getElementById('copy-settings-btn').onclick = () => copySettingsSnapshot('settings');
  document.getElementById('paste-settings-btn').onclick = () => openSnapshotDialog({ mode: 'paste', scope: 'settings' });
  document.getElementById('copy-appearance-btn').onclick = () => copySettingsSnapshot('appearance');
  document.getElementById('paste-appearance-btn').onclick = () => openSnapshotDialog({ mode: 'paste', scope: 'appearance' });
  document.getElementById('promote-current-defaults-btn').onclick = async () => {
    try {
      const snap = WeavyDefaults.createSnapshot({ settings: state.settings, scope: 'settings' });
      await promoteValuesToLocalDefaults(snap.values);
      notify('Current settings saved as local defaults');
    } catch (err) { notify(err.message || 'Could not save defaults'); }
  };
  document.getElementById('download-default-backup-btn').onclick = () => {
    downloadJsonFile('default-backup.json', WeavyDefaults.buildDefaultBackup(state.settings));
  };
  document.getElementById('restore-factory-defaults-btn').onclick = restoreFactoryDefaults;

  document.getElementById('new-clip-btn').onclick = openNewClipDialog;
  document.querySelectorAll('[data-filter]').forEach(button => {
    button.onclick = () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      document.getElementById('clips-list').scrollTop = 0;
      renderClipsList();
    };
  });
  document.getElementById('clips-group-filter').onchange = e => {
    state.groupFilter = e.target.value || 'all';
    document.getElementById('clips-list').scrollTop = 0;
    renderClipsList();
  };
  document.getElementById('clips-sort').onchange = e => {
    state.sort = e.target.value || 'manual';
    document.getElementById('clips-list').scrollTop = 0;
    renderClipsList();
  };
  document.getElementById('clips-search').addEventListener('input', e => {
    state.search = e.target.value;
    document.getElementById('clips-list').scrollTop = 0;
    renderClipsList();
  });
  document.addEventListener('keydown', onGlobalKeydown);

  document.getElementById('reset-page-appearance-btn').onclick = () => {
    editCustomTones();
    ['settingsBgColor', 'settingsPanelColor', 'settingsAccentColor', 'settingsPatternSpacing', 'settingsPatternOpacity', 'settingsPatternEnabled']
      .forEach(key => { state.settings[key] = getEffectiveDefault(key); });
    renderSettings(); saveSettings(); notify('Settings page appearance reset');
  };
  document.getElementById('reset-appearance-btn').onclick = () => {
    editCustomTones();
    ['accentColor', 'bgColor', 'borderRadius', 'dockButtonSize', 'dockOpacity', 'dockBlur', 'dockShadow', 'accentMode', 'dockShadowSoftness', 'dockShadowDirection', 'dockShadowDistance', 'dockBorderWidth', 'dockBorderColor', 'dockBorderOpacity']
      .forEach(k => { state.settings[k] = getEffectiveDefault(k); });
    saveSettings(); renderSettings(); notify('Appearance reset');
  };

  document.querySelectorAll('.nudge-btn').forEach(b => { b.onclick = () => nudge(b.dataset.target, b.dataset.dir); });
  document.getElementById('apply-default-dock-btn').onclick = () => resetOpenWeavyDocks();
  document.getElementById('use-current-as-default-btn').onclick = useCurrentAsDefault;
  document.getElementById('factory-position-btn').onclick = () => {
    Object.assign(state.settings, {
      defaultDockHorizontalAnchor: getEffectiveDefault('defaultDockHorizontalAnchor'),
      defaultDockHorizontalOffset: getEffectiveDefault('defaultDockHorizontalOffset'),
      defaultDockVerticalAnchor: getEffectiveDefault('defaultDockVerticalAnchor'),
      defaultDockVerticalOffset: getEffectiveDefault('defaultDockVerticalOffset')
    });
    saveSettings(); renderSettings(); notify('Default position restored');
  };

  document.getElementById('import-btn').onclick = () => document.getElementById('import-file').click();
  document.getElementById('import-file').onchange = handleImport;
  document.getElementById('export-btn').onclick = handleExport;
  document.getElementById('clear-btn').onclick = handleClear;
  document.getElementById('refresh-diagnostics-btn').onclick = refreshDiagnostics;
  document.getElementById('copy-diagnostics-btn').onclick = copyDiagnostics;
}

async function resetOpenWeavyDocks() {
  try {
    if (!await drainSettings() || settingsJobs.length) { notify('Retry saving settings before resetting the dock'); return; }
    const result = await new Promise((resolve, reject) => {
      chrome.runtime.sendMessage({ action: 'applyDefaultDockAll' }, response => {
        if (chrome.runtime.lastError) { reject(new Error(chrome.runtime.lastError.message)); return; }
        if (!response?.success) { reject(new Error(response?.error || 'No Weavy tabs')); return; }
        resolve(response);
      });
    });
    const count = Number(result.tabs || 0);
    notify(count === 1 ? 'Dock reset in Weavy' : `Dock reset in ${count} Weavy tabs`);
    refreshCurrentPosition();
  } catch (error) {
    notify(error.message === 'No Weavy tabs' ? 'Open a Weavy tab first' : 'Could not reset dock');
  }
}

function nudge(target, dir) {
  const checkedStep = document.querySelector('[name="dock-nudge-step"]:checked');
  const step = Number(checkedStep?.value || 5);
  let x = Number(state.settings.defaultDockHorizontalOffset || 0);
  let y = Number(state.settings.defaultDockVerticalOffset || 0);
  if (dir === 'left') x -= step;
  if (dir === 'right') x += step;
  if (dir === 'up') y += (state.settings.defaultDockVerticalAnchor === 'bottom' ? step : -step);
  if (dir === 'down') y += (state.settings.defaultDockVerticalAnchor === 'bottom' ? -step : step);
  state.settings.defaultDockHorizontalOffset = x;
  state.settings.defaultDockVerticalOffset = y;
  saveSettings(); renderSettings();
}

async function refreshCurrentPosition() {
  const el = document.getElementById('current-dock-position'); if (!el) return;
  try {
    const g = await messageWeavy({ action: 'getDockGeometry' });
    el.textContent = `Current dock: left ${Math.round(g.rect.left)} px · top ${Math.round(g.rect.top)} px · ${Math.round(g.rect.width)}×${Math.round(g.rect.height)} px`;
  } catch {
    el.textContent = 'Current dock: open Weavy to read position.';
  }
}
async function useCurrentAsDefault() {
  try {
    const g = await messageWeavy({ action: 'getDockGeometry' });
    // Both the worker and the dock anchor the left edge at 50% + offset.
    const x = g.rect.left - g.viewport.width / 2;
    const bottom = g.viewport.height - (g.rect.top + g.rect.height);
    state.settings.defaultDockHorizontalAnchor = 'center';
    state.settings.defaultDockHorizontalOffset = Math.round(x);
    state.settings.defaultDockVerticalAnchor = 'bottom';
    state.settings.defaultDockVerticalOffset = Math.max(0, Math.round(bottom));
    saveSettings(); renderSettings(); notify('Current dock position saved as default');
  } catch {
    notify('Open a Weavy tab first');
  }
}
function messageWeavy(message) {
  return new Promise((resolve, reject) => chrome.tabs.query({ url: '*://app.weavy.ai/*', currentWindow: true }, tabs => {
    const tab = tabs.find(t => t.active) || tabs[0];
    if (!tab) { reject(new Error('No Weavy tab')); return; }
    chrome.tabs.sendMessage(tab.id, message, r => {
      if (chrome.runtime.lastError || !r) { reject(new Error(chrome.runtime.lastError?.message || 'No response')); return; }
      resolve(r);
    });
  }));
}

async function handleImport(e) { const file = e.target.files[0]; e.target.value = ''; return WeavyBackup.importFile(file, { before: flushAll, report: notify }); }
function handleExport() { return WeavyBackup.exportFile({ before: flushAll, report: notify }); }
async function applyBundledDefaults() {
  if (!confirm('Apply bundled settings and add missing starter clips? Existing clips will be kept.')) return;
  return WeavyBackup.applyDefaults({before:flushAll,report:notify});
}
async function handleClear() {
  const count=state.clips.filter(c=>!c.locked).length;
  if (!count) { notify('No unlocked clips to clear'); return; }
  if (!confirm(`Delete ${count} unlocked clips? Locked clips will be kept. Export a backup first if needed.`)) return;
  if (state.settings.showDeleteConfirm && !confirm('Confirm deletion of all unlocked clips?')) return;
  state.clips=state.clips.filter(c=>c.locked);
  const saved=await saveClips(true);
  renderClipsList();
  if (saved) notify('Unlocked clips cleared');
}

let diagnosticsInFlight = null;
function refreshDiagnostics() {
  if (!diagnosticsInFlight) diagnosticsInFlight = collectDiagnostics().finally(() => { diagnosticsInFlight = null; });
  return diagnosticsInFlight;
}
async function collectDiagnostics() {
  const root = document.getElementById('diagnostics'); if (!root) return;
  const versions = state.clips.reduce((n, c) => n + (c.versions?.length || 0), 0);
  const locked = state.clips.filter(c => c.locked).length;
  const pinned = state.clips.filter(c => c.pinned).length;
  const bytes = await new Promise(r => chrome.storage.local.getBytesInUse(null, n => r(n || 0)));
  let runtime = null;
  try { runtime = await messageWeavy({ action: 'getRuntimeDiagnostics' }); } catch {}
  const capture = runtime?.capture;
  const captureText = capture ? `${capture.ok ? 'OK' : 'Failed'} · ${capture.method}${capture.verified ? ' · verified' : ''}${capture.copyEventSeen ? ' · copy event' : ''}` : 'No runtime capture yet';
  const nativeTypes = capture?.nativeTypes?.length ? capture.nativeTypes.join(', ') : '—';
  const data = [
    ['Version', chrome.runtime.getManifest().version],
    ['Clips', String(state.clips.length)],
    ['Pinned', String(pinned)],
    ['Locked', String(locked)],
    ['Stored versions', String(versions)],
    ['Storage', formatBytes(bytes)],
    ['Save method', state.settings.captureSelectionMethod],
    ['Last selection copy', captureText],
    ['Native copy types', nativeTypes],
    ['Paste method', state.settings.pasteMethod],
    ['Dock default', `${state.settings.defaultDockHorizontalAnchor} ${state.settings.defaultDockHorizontalOffset}px / ${state.settings.defaultDockVerticalAnchor} ${state.settings.defaultDockVerticalOffset}px`],
    ['Current Weavy path', runtime?.projectKey || '—'],
    ['Schema', String(state.settings.settingsSchemaVersion)],
    ['Custom defaults', hasCustomDefaults() ? 'Active' : 'Factory']
  ];
  root.innerHTML = data.map(([k, v]) => `<div class="diag-row"><span>${esc(k)}</span><code>${esc(v)}</code></div>`).join('');
}
function formatBytes(n) { if (n < 1024) return n + ' B'; if (n < 1048576) return (n / 1024).toFixed(1) + ' KB'; return (n / 1048576).toFixed(2) + ' MB'; }
async function copyDiagnostics() {
  try {
    await refreshDiagnostics();
    const text = [...document.querySelectorAll('.diag-row')].map(r => `${r.children[0].textContent}: ${r.children[1].textContent}`).join('\n');
    await WeavyTransfer.writeText(text);
    notifyCopied('Diagnostics copied');
  } catch { notify('Could not copy diagnostics'); }
}

let notifyTimer = 0;
function notifyCopied(message) {
  WeavyUI.copyCheck(notify(message).firstElementChild);
}

function notify(message, undo) {
  clearTimeout(notifyTimer); document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status');
  const text = document.createElement('span'); text.textContent = message; t.appendChild(text);
  if (undo) {
    const button = document.createElement('button'); button.textContent = 'Undo';
    button.onclick = () => { clearTimeout(notifyTimer); undo(); t.remove(); };
    t.appendChild(button);
  }
  (document.querySelector('dialog[open]') || document.body).appendChild(t);
  notifyTimer = setTimeout(() => t.remove(), undo ? 6000 : 2200);
  return t;
}

function renderUI() { renderSettings(); renderClipsList(); }
async function init() {
  try {
    await chrome.runtime.sendMessage({ action: 'initializeDefaults' });
  } catch (error) {
    console.warn('[WeavyClips] initializeDefaults failed in options:', error);
  }
  chrome.storage.local.get(['clips', 'clipsRevision', 'settings', 'appearancePresets', 'customDefaults', 'downloadCounter'], raw => {
    if (chrome.runtime?.lastError) {
      console.error('[WeavyClips] Failed to read storage:', chrome.runtime.lastError.message);
      return;
    }
    const r = raw || {};
    downloadCounter=Math.max(downloadCounter,r.downloadCounter??0);
    if ((r.clipsRevision||0)>=clipStore.revision) {
      state.clips = r.clips || [];
      clipStore.reset(state.clips, r.clipsRevision);
    }
    customPresets = WeavyAppearance.sanitizePresets(r.appearancePresets);
    customDefaults = validatedDefaults(r.customDefaults);
    if ((r.settings?._revision||0)>=acknowledgedRevision) state.settings = normalizeSettings(r.settings || {});
    acknowledgedRevision=Number(state.settings._revision)||0;
    settingsSnapshot = { ...state.settings };
    document.querySelectorAll('[data-version]').forEach(el => { el.textContent = 'v' + chrome.runtime.getManifest().version; });
    normalizeClips(); renderUI(); attachListeners(); initNavigation(); updatePreviewAlignment();
  });
}

function receiveSettings(raw) {
  const revision = Number(raw._revision)||0;
  if (revision < acknowledgedRevision) return;
  acknowledgedRevision = revision;
  const next = normalizeSettings(raw);
  settingsJobs.forEach(patch => Object.assign(next, patch));
  const changed = Object.keys(next).some(k => k!=='_revision' && next[k] !== state.settings[k]);
  state.settings = next;
  settingsSnapshot = { ...next };
  if (changed) renderSettings();
}

function onStorageChanged(ch, area) {
  if (area !== 'local') return;
  if (ch.downloadCounter && ch.downloadCounter.newValue>downloadCounter) {
    downloadCounter=ch.downloadCounter.newValue;
    previewTemplate();
  }
  if (ch.appearancePresets) { customPresets = WeavyAppearance.sanitizePresets(ch.appearancePresets.newValue); renderPresets(); }
  if (ch.customDefaults) {
    customDefaults = validatedDefaults(ch.customDefaults.newValue);
    renderSettings();
  }
  if (ch.clips) { clipStore.receive(ch.clips.newValue || [], ch.clipsRevision?.newValue); normalizeClips(); }
  if (ch.settings) {
    const raw = ch.settings.newValue || {};
    if (savingSettings && Number(raw._revision) >= acknowledgedRevision) latestSettingsEvent = raw;
    receiveSettings(raw);
  }
}
chrome.storage.onChanged.addListener(onStorageChanged);
const stopThemeWatch=WeavyAppearance.watchTheme(()=>{
  if(state.settings.themeMode==='system')renderSettings();
});

// Hand remaining edits to the worker when the settings tab closes.
window.addEventListener('pagehide', event => {
  clipStore.flush();
  if (!event?.persisted) {
    // Transfer ownership of the remaining jobs so an in-flight reply cannot replay them.
    const remaining=settingsJobs.splice(savingSettings ? 1 : 0);
    if (remaining.length) chrome.runtime.sendMessage({ action:'patchSettings',patch:Object.assign({},...remaining) }).catch(()=>{});
  }
  clearTimeout(notifyTimer);
  if (previewFrame) { cancelAnimationFrame(previewFrame); previewFrame = 0; }
  if (clipsRenderFrame) { cancelAnimationFrame(clipsRenderFrame); clipsRenderFrame = 0; }
  if (resizeFrame) { cancelAnimationFrame(resizeFrame); resizeFrame = 0; }
  document.getElementById('wc-command-palette')?._close?.();
  closeIconPicker();
  closeColorPopover(false);
  document.getElementById('clip-history-overlay')?._close?.();
  if (!event?.persisted) {
    stopThemeWatch();
    window.removeEventListener('scroll', updatePreviewAlignment);
    window.removeEventListener('resize', onWindowResize);
    document.removeEventListener('keydown', onGlobalKeydown);
    chrome.storage?.onChanged?.removeListener?.(onStorageChanged);
    document.getElementById('wc-snapshot-dialog')?.remove();
    document.getElementById('wc-clip-inspector')?.remove();
    document.getElementById('wc-new-clip-dialog')?.remove();
    clipsView?.destroy();
  }
});
init();
