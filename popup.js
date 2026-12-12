// The popup runs in an extension document, independent of the current website.
// Only user gestures can read the clipboard. All writes go through the worker.
(() => {
  const $=id=>document.getElementById(id);
  const list=$('list'), query=$('query'), status=$('status'), theme=$('theme');
  const icons=WeavyAppearance.icons;
  const star=icons.pin;
  const picture='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m6 18 5-4 3 1 4-5 3 5"/></svg>';
  document.querySelectorAll('[data-icon]').forEach(node=>node.innerHTML=icons[node.dataset.icon]);
  let settings=WeavyDefaults.settings,clips=[],results=[],filter='all',index=0,offset=0;
  let timer=0,closed=false,busy=false,windowId,ready=false;
  const pageSize=30;
  let captures={revision:0,items:[]},clipRevision=-1,settingsRevision=-1;
  let hoverTimer=0,peekId=null,openedId=null,previousButton=null,selectAfterSave=null;
  const light=$('lightbox'),peek=$('peek');
  const mediaJobs=new Map();

  function disposeMedia(el) {
    const img=mediaJobs.get(el);
    if(img){
      img.onload=img.onerror=null;
      img.removeAttribute('src');
      mediaJobs.delete(el);
    }
    const canvas=el.querySelector('canvas');
    if(canvas)canvas.width=canvas.height=0;
    el.replaceChildren();
  }
  // Rasterize one still frame per surface, including animated GIF/WebP.
  // Never navigate to URLs in text, JSON or unsupported image payloads.
  function showMedia(el,clip,compact) {
    disposeMedia(el);
    if (clip.type!=='image') {
      const text=document.createElement(compact?'span':'pre');
      const limit=compact?250:65536, value=String(clip.content);
      let body=value.slice(0,limit);
      if (clip.type==='json' && value.length<=Math.min(limit,8192) && (value.match(/[\[{]/g)||[]).length<200) {
        try {
          const formatted=JSON.stringify(JSON.parse(value),null,2);
          if(formatted.length<=limit)body=formatted;
        } catch { /* Show the raw text. */ }
      }
      text.textContent=body+(value.length>limit?'…':'');
      el.appendChild(text);
      if (!compact && value.length>limit) $('light-meta').textContent+=' · Preview truncated';
      return;
    }
    if(compact && clip.content.length>8*1024*1024){el.textContent='Open image';return;}
    if(!WeavyClips.isImage(clip.content)){el.textContent='Invalid image';return;}
    const img=document.createElement('img');
    mediaJobs.set(el,img);
    el.textContent='Loading…';
    img.decoding='async';
    img.onload=()=>{
      if(mediaJobs.get(el)!==img || closed)return;
      try{
        const w=img.naturalWidth,h=img.naturalHeight;
        if(!w||!h) throw Error();
        const scale=Math.min(1,(compact?256:1024)/Math.max(w,h));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
        canvas.setAttribute('role','img');canvas.setAttribute('aria-label',clip.name);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        el.replaceChildren(canvas);
        if (!compact) $('light-meta').textContent+=' · '+w+' × '+h;
      } catch {el.textContent='Preview unavailable';}
      finally {mediaJobs.delete(el);img.onload=img.onerror=null;img.removeAttribute('src');}
    };
    img.onerror=()=>{
      if(mediaJobs.get(el)!==img)return;
      mediaJobs.delete(el);img.onload=img.onerror=null;
      el.textContent='Preview unavailable';
    };
    img.src=clip.content;
  }
  function metadata(clip) {
    return [clip.type.toUpperCase(),clip.group,WeavyUI.formatDate(clip.createdAt)].filter(Boolean).join(' · ');
  }
  function showPeek(clip) {
    clearTimeout(hoverTimer);
    if (filter!=='history'||!clip||closed) {
      peekId=null;peek.hidden=true;disposeMedia($('peek-media'));return;
    }
    const reuse=peekId===clip.id;
    peek.hidden=false;peekId=clip.id;
    $('peek-name').textContent=clip.name;
    $('peek-meta').textContent=metadata(clip);
    peek.setAttribute('aria-label','Open '+clip.name);
    if (!reuse) showMedia($('peek-media'),clip,true);
    else $('peek-media').querySelector('canvas')?.setAttribute('aria-label',clip.name);
  }
  function closeLightbox(restore=true) {
    if (!openedId) return;
    openedId=null;light._content=light._kind=light._meta=null;
    disposeMedia($('light-media'));
    if(light.open)light.close();
    if(restore && !closed) {
      const target=previousButton?.isConnected ? previousButton : list.querySelector('[data-current] [data-act=open]');
      (target||query).focus({preventScroll:true});
    }
    previousButton=null;
  }
  function paintLightbox(clip) {
    openedId=clip.id;light._content=clip.content;light._kind=clip.type;light._meta=metadata(clip);
    $('light-name').textContent=clip.name;
    $('light-meta').textContent=metadata(clip);
    $('light-status').textContent='';
    $('light-prev').disabled=index<=0;
    $('light-next').disabled=index>=results.length-1;
    showMedia($('light-media'),clip,false);
    $('light-media').scrollTop=0;
  }
  function openLightbox(i=index) {
    if(!results[i]||closed||busy)return;
    previousButton=document.activeElement;
    index=i;
    if(index<offset||index>=offset+pageSize)drawPage();
    highlight(true);paintLightbox(results[i]);
    light.showModal();$('light-copy').focus();
  }
  function stepLightbox(step) {
    if (busy||!results[index+step])return;
    previousButton=null;
    navigate(step);paintLightbox(results[index]);
    if (!light.contains(document.activeElement)||document.activeElement?.disabled) $('light-copy').focus();
  }
  peek.onclick=()=>openLightbox(results.findIndex(c=>c.id===peekId));
  $('light-close').onclick=()=>closeLightbox();
  $('light-prev').onclick=()=>stepLightbox(-1);
  $('light-next').onclick=()=>stepLightbox(1);
  $('light-copy').onclick=()=>act('copy');
  $('light-download').onclick=()=>act('download');
  light.addEventListener('cancel',e=>{e.preventDefault();closeLightbox();});
  light.addEventListener('keydown',e=>{
    if(e.isComposing||e.defaultPrevented||e.metaKey||e.altKey||e.shiftKey)return;
    if(e.code==='Escape'){e.preventDefault();closeLightbox();}
    else if(e.ctrlKey&&e.code==='Enter'){e.preventDefault();if(!e.repeat)act('download');}
    else if(!e.ctrlKey && ['ArrowLeft','ArrowRight'].includes(e.code)){
      e.preventDefault();stepLightbox(e.code==='ArrowLeft'?-1:1);
    }
  });
  list.addEventListener('pointerover',e=>{
    if (filter!=='history'||openedId||e.pointerType==='touch')return;
    const row=e.target.closest('.row');
    if(!row||row.contains(e.relatedTarget))return;
    const clip=results[Number(row.dataset.index)];
    clearTimeout(hoverTimer);
    hoverTimer=setTimeout(()=>{if(!closed && row.isConnected&&!openedId)showPeek(clip);},95);
  });
  list.addEventListener('pointerleave',()=>clearTimeout(hoverTimer));
  $('clear-history').onclick=()=>act('clear');

  function paint() {
    const s=WeavyAppearance.resolve(settings), style=document.documentElement.style;
    const bg=s.settingsPanelColor, fg=WeavyAppearance.foreground(bg);
    style.colorScheme=fg==='#ffffff'?'dark':'light';
    const accent=Math.abs(WeavyAppearance.rgb(s.settingsAccentColor)[0]-WeavyAppearance.rgb(bg)[0])<64?fg:s.settingsAccentColor;
    for(const [key,value] of Object.entries({bg,fg,accent,ink:WeavyAppearance.foreground(accent)}))
      style.setProperty('--'+key,value);
    theme.value=s.themeMode;
  }
  function report(message='',kind='ok') {
    if (closed) return;
    clearTimeout(timer);
    if (openedId) $('light-status').textContent=message;
    status.textContent=message||'↑ ↓ Select    ·    Enter Copy    ·    Ctrl Enter Download';
    if(message){
      status.dataset.kind=kind;
      timer=setTimeout(()=>report(),kind==='error'?5000:2700);
    } else delete status.dataset.kind;
  }
  async function send(action,fields){
    const ack=await chrome.runtime.sendMessage({action,...fields});
    if(!ack?.success)throw Error(ack?.error||'Could not save. Try again.');
    return ack;
  }
  function highlight(scroll=false){
    for(const row of list.querySelectorAll('.row')) {
      const current=Number(row.dataset.index)===index;
      row.toggleAttribute('data-current',current);
      if(current && scroll)row.scrollIntoView({block:'nearest'});
    }
    const current=results[index];
    showPeek(current);
    if(current)query.setAttribute('aria-description',current.name+' · Enter to copy');
    else query.removeAttribute('aria-description');
  }
  function render(keep=false){
    const prev=results[index]?.id;
    const focused=list.contains(document.activeElement)?document.activeElement:null;
    const active=focused?.dataset.act;
    const history=filter==='history';
    let source=filter==='pinned'?clips.filter(c=>c.pinned):filter==='recent'?clips.filter(c=>c.lastUsedAt>0):clips;
    if (history) {
      const byId=new Map(clips.map(c=>[c.id,c]));
      source=captures.items.map(row=>byId.get(row.id)).filter(Boolean);
    }
    $('history-tools').hidden=!history;
    $('clear-history').disabled=!captures.items.length;
    $('clear-history').hidden=!!query.value;
    $('history-tools').querySelector('.history-head span').textContent=query.value?'Matching captures':'Last '+WeavyClips.historyLimit+' captures';
    list.classList.toggle('history-list',history);
    if (peekId) {
      const was=results.find(c=>c.id===peekId), now=source.find(c=>c.id===peekId);
      if (!now || was?.content!==now.content || was?.type!==now.type) peekId=null;
    }
    results=WeavyUI.searchClips(source,query.value);
    if(!history)results.sort((a,b)=>filter==='recent'?b.lastUsedAt-a.lastUsedAt:(a.sortOrder||0)-(b.sortOrder||0));
    const pinnedIndex=keep?results.findIndex(c=>c.id===prev):-1;
    index=pinnedIndex>=0?pinnedIndex:keep?Math.min(index,Math.max(0,results.length-1)):0;
    if(selectAfterSave){
      const savedIndex=results.findIndex(c=>c.id===selectAfterSave);
      if(savedIndex>=0){index=savedIndex;selectAfterSave=null;}
    }
    drawPage();
    if (openedId) {
      if(results[index]?.id!==openedId)closeLightbox();
      else if (light._content!==results[index].content || light._kind!==results[index].type || light._meta!==metadata(results[index])) paintLightbox(results[index]);
      else {
        $('light-name').textContent=results[index].name;
        $('light-media').querySelector('canvas')?.setAttribute('aria-label',results[index].name);
        $('light-prev').disabled=index<=0;
        $('light-next').disabled=index>=results.length-1;
      }
    }
    if(active)(list.querySelector(`[data-current] [data-act="${active}"]`)||query).focus({preventScroll:true});
    highlight(true);
  }
  function drawPage(){
    offset=Math.floor(index/pageSize)*pageSize;
    $('count').textContent=results.length+' '+(results.length===1?'clip':'clips');
    $('pages').hidden=results.length<=pageSize;
    $('page').textContent=`${offset+1}–${Math.min(offset+pageSize,results.length)} of ${results.length}`;
    $('prev').disabled=offset===0;
    $('next').disabled=offset+pageSize>=results.length;
    const esc=WeavyUI.escape;
    list.innerHTML=results.slice(offset,offset+pageSize).map((clip,i)=>{
      const name=esc(clip.name);
      const type=clip.type==='image'?'Image':clip.type==='json'?'JSON':'Text';
      const meta=[type,clip.group,clip.locked?'Locked':''].filter(Boolean).join(' · ');
      const history=filter==='history';
      return `<div class="row" data-index="${i+offset}">
        <button class="clip" data-act="copy" aria-label="Copy ${name}" title="Copy ${name}">
          <span class="type" aria-hidden="true">${type==='Text'?'T':type==='JSON'?'{}':picture}</span>
          <span class="label"><strong>${name}</strong><small>${esc(meta)}</small></span>
        </button>
        <button class="square" data-act="open" aria-haspopup="dialog" aria-label="Open ${name}" title="Open preview (Alt+I)">${icons.search}</button>
        ${history?`<button class="square" data-act="forget" aria-label="Remove ${name} from history" title="Remove from history only">${icons.trash}</button>`
          :`<button class="square" data-act="pin" aria-pressed="${!!clip.pinned}" aria-label="Pin ${name}" title="${clip.pinned?'Unpin':'Pin to dock'} (Alt+P)">${star}</button>`}
        <button class="square" data-act="download" title="Download" aria-label="Download ${name}">${icons.download}</button>
      </div>`;
    }).join('');
    if(!results.length){
      const empty=!clips.length;
      list.classList.remove('history-list');
      const title=empty?'Your first clip':query.value?'No matches':filter==='history'?'History is empty':filter==='recent'?'No recent clips':'No pinned clips';
      const description=empty?'Copy a prompt, node or image, then save it here.':query.value?'Try a different name or group.':filter==='history'?'New captures will appear here. Your library is unchanged.':filter==='recent'?'Clips you copy or paste appear here.':'Use the star to add a clip to the dock.';
      list.innerHTML=`<div class="empty">${empty?icons.save:icons.search}<strong>${title}</strong><span>${description}</span>${empty?'':'<button data-reset>Show all clips</button>'}</div>`;
    }
    highlight();
  }
  function navigate(delta) {
    index=Math.max(0,Math.min(results.length-1,index+delta));
    if(index<offset||index>=offset+pageSize)drawPage();
    highlight(true);
  }
  function setFilter(value) {
    selectAfterSave=null;filter=value;
    document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
    render();query.focus();
  }
  async function act(action){
    if(busy||!ready||closed)return;
    const clip=results[index];
    if(!clip&&action!=='save'&&action!=='clear')return;
    if(action==='open'){openLightbox();return;}
    if(action==='save' && document.activeElement===$('save'))query.focus();
    busy=true;
    $('save').disabled=true;
    try {
      if(action==='download') report('Downloading '+await WeavyTransfer.downloadConfigured(clip,settings));
      if(action==='copy'){
        await WeavyTransfer.write(clip);
        void WeavyClips.used(clip);
        report('Copied · '+clip.name);
      }
      if(action==='pin'){
        const pinned=!clip.pinned;
        await send('patchClips',{operations:[{kind:'edit',id:clip.id,changes:{pinned}}]});
        report(pinned?'Pinned to dock':'Unpinned');
      }
      if(action==='clear'||action==='forget'){
        const one=action==='forget';
        const ack=await send('clearCaptureHistory',{through:captures.revision,...(one?{id:clip.id}:{})});
        if(closed)return;
        if(ack.captureHistory.revision>captures.revision) {
          captures=WeavyClips.historyFor(clips,ack.captureHistory);render(true);
        }
        if(!one||!results.length)query.focus();
        report(one?'Removed from history · Clip kept':'History cleared · All clips kept');
      }
      if(action==='save'){
        const data=await WeavyTransfer.read();
        if(closed)return;
        if(!data?.content)throw Error('Copy some text, JSON or an image first.');
        const type=data.type==='image'?'Image':data.type==='json'?'JSON':'Text';
        const item={...data,id:crypto.randomUUID(),name:type+' · '+new Date().toTimeString().slice(0,5)};
        const {skipped}=await WeavyClips.capture([item]);
        if(closed)return;
        const duplicate=skipped.length>0;
        if(!duplicate||settings.duplicateBehavior==='focus_existing'){
          query.value='';setFilter(filter==='history'&&!duplicate?'history':'all');
          selectAfterSave=duplicate?skipped[0]:item.id;render(true);
        }
        report(duplicate?'Already saved · '+(clips.find(c=>c.id===skipped[0])?.name||'Library'):'Saved and pinned · '+item.name);
      }
    } catch (error) {report(error.message||'Action failed. Try again.','error');}
    finally {busy=false;if(!closed)$('save').disabled=false;}
  }
  query.oninput=()=>{selectAfterSave=null;render();};
  query.onkeydown=e=>{
    if(e.isComposing || e.defaultPrevented || e.metaKey || e.altKey || e.shiftKey)return;
    const steps={ArrowDown:1,ArrowUp:-1,PageUp:-5,PageDown:5};
    if(Object.hasOwn(steps,e.code) && !e.ctrlKey){e.preventDefault();navigate(steps[e.code]);}
    else if(e.code==='Enter'){e.preventDefault();if(!e.repeat)act(e.ctrlKey?'download':'copy');}
    else if(e.code==='Escape'&&query.value){e.preventDefault();query.value='';render();}
  };
  document.addEventListener('keydown',e=>{
    if(!WeavyUI.alt(e) || openedId || !ready)return;
    const shortcut={KeyS:()=>act('save'),KeyP:()=>act('pin'),KeyK:()=>{query.focus();query.select();},
      Digit1:()=>setFilter('all'),Digit2:()=>setFilter('pinned'),KeyR:()=>setFilter('recent'),
      KeyH:()=>setFilter('history'),KeyI:()=>openLightbox()};
    if(Object.hasOwn(shortcut,e.code)){e.preventDefault();shortcut[e.code]();}
  });
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>setFilter(b.dataset.filter));
  list.addEventListener('focusin',event=>{
    const row=event.target.closest('.row');
    if(row){index=Number(row.dataset.index);highlight();}
  });
  list.onclick=e=>{
    if(e.target.closest('[data-reset]')){query.value='';setFilter('all');return;}
    const button=e.target.closest('[data-act]');
    if(!button)return;
    index=Number(button.closest('.row').dataset.index);highlight();act(button.dataset.act);
  };
  $('prev').onclick=()=>{navigate(-pageSize);query.focus();};
  $('next').onclick=()=>{navigate(pageSize);query.focus();};
  $('save').onclick=()=>act('save');
  theme.onchange=async()=>{
    theme.disabled=true;
    try{await send('patchSettings',{patch:{themeMode:theme.value}});}
    catch(e){paint();report(e.message,'error');}
    finally{theme.disabled=false;}
  };
  $('manage').onclick=async()=>{
    try {
      if(settings.settingsOpenMode==='sidePanel' && Number.isInteger(windowId) && chrome.sidePanel?.open)
        await chrome.sidePanel.open({windowId});
      else await chrome.runtime.openOptionsPage();
      window.close();
    } catch {report('Could not open Settings. Retry from the Weavy dock.','error');}
  };
  function changed(changes,area){
    if(closed||area!=='local')return;
    let redraw=false;
    if(changes.clips && (changes.clipsRevision?.newValue??clipRevision)>=clipRevision){
      clipRevision=changes.clipsRevision?.newValue??clipRevision;
      clips=changes.clips.newValue||[];redraw=true;
    }
    if(changes.captureHistory && (changes.captureHistory.newValue?.revision||0)>=captures.revision) {
      captures=WeavyClips.historyFor(clips,changes.captureHistory.newValue);redraw=true;
    }
    if (redraw && ready)render(true);
    if(changes.settings && (changes.settings.newValue?._revision||0)>=settingsRevision){
      settingsRevision=changes.settings.newValue?._revision||0;
      settings=WeavyDefaults.migrateSettings(changes.settings.newValue).settings;paint();
    }
  }
  const stop=WeavyAppearance.watchTheme(paint);
  chrome.storage.onChanged.addListener(changed);
  window.addEventListener('pagehide',()=>{
    closed=true;stop();clearTimeout(timer);chrome.storage.onChanged.removeListener?.(changed);
    clearTimeout(hoverTimer);closeLightbox(false);disposeMedia($('peek-media'));
    clips=[];results=[];captures={revision:0,items:[]};list.replaceChildren();
  },{once:true});
  async function init(){
    await send('initializeDefaults');
    const data=await chrome.storage.local.get(['settings','clips','clipsRevision','captureHistory']);
    if(closed)return;
    if ((data.settings?._revision||0)>=settingsRevision) {
      settings=WeavyDefaults.migrateSettings(data.settings).settings;
      settingsRevision=data.settings?._revision||0;
    }
    if ((data.clipsRevision||0)>=clipRevision) {
      clips=data.clips||[];clipRevision=data.clipsRevision||0;
    }
    if((data.captureHistory?.revision||0)>=captures.revision)
      captures=WeavyClips.historyFor(clips,data.captureHistory);
    paint();render();report();ready=true;$('save').disabled=false;query.focus();
    if(chrome.windows?.getCurrent)windowId=(await chrome.windows.getCurrent().catch(()=>null))?.id;
  }
  init().catch(()=>report('Could not load clips. Reopen the popup.','error'));
})();
