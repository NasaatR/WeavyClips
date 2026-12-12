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
    clearTimeout(timer);
    status.textContent=message||'↑ ↓ Select    ·    Enter Copy    ·    Ctrl Enter Download';
    if(message){
      status.dataset.kind=kind;
      timer=setTimeout(()=>report(),kind==='error'?5000:2700);
    } else delete status.dataset.kind;
  }
  async function send(action,fields){
    const ack=await chrome.runtime.sendMessage({action,...fields});
    if(!ack?.success)throw Error(ack?.error||'Could not save. Try again.');
  }
  function highlight(scroll=false){
    for(const row of list.querySelectorAll('.row')) {
      const current=Number(row.dataset.index)===index;
      row.toggleAttribute('data-current',current);
      if(current && scroll)row.scrollIntoView({block:'nearest'});
    }
    const current=results[index];
    if(current)query.setAttribute('aria-description',current.name+' · Enter to copy');
    else query.removeAttribute('aria-description');
  }
  function render(keep=false){
    const prev=results[index]?.id;
    const focused=list.contains(document.activeElement)?document.activeElement:null;
    const active=focused?.dataset.act;
    const source=filter==='pinned'?clips.filter(c=>c.pinned):filter==='recent'?clips.filter(c=>c.lastUsedAt>0):clips;
    results=WeavyUI.searchClips(source,query.value);
    results.sort((a,b)=>filter==='recent'?b.lastUsedAt-a.lastUsedAt:(a.sortOrder||0)-(b.sortOrder||0));
    const pinnedIndex=keep?results.findIndex(c=>c.id===prev):-1;
    index=pinnedIndex>=0?pinnedIndex:keep?Math.min(index,Math.max(0,results.length-1)):0;
    drawPage();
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
      return `<div class="row" data-index="${i+offset}">
        <button class="clip" data-act="copy" aria-label="Copy ${name}" title="Copy ${name}">
          <span class="type" aria-hidden="true">${type==='Text'?'T':type==='JSON'?'{}':picture}</span>
          <span class="label"><strong>${name}</strong><small>${esc(meta)}</small></span>
        </button>
        <button class="square" data-act="pin" aria-pressed="${!!clip.pinned}" aria-label="Pin ${name}" title="${clip.pinned?'Unpin':'Pin to dock'} (Alt+P)">${star}</button>
        <button class="square" data-act="download" title="Download" aria-label="Download ${name}">${icons.download}</button>
      </div>`;
    }).join('');
    if(!results.length){
      const empty=!clips.length;
      const title=empty?'Your first clip':query.value?'No matches':filter==='recent'?'No recent clips':'No pinned clips';
      const description=empty?'Copy a prompt, node or image, then save it here.':query.value?'Try a different name or group.':filter==='recent'?'Clips you copy or paste appear here.':'Use the star to add a clip to the dock.';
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
    filter=value;
    document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
    render();query.focus();
  }
  async function act(action){
    if(busy||!ready)return;
    const clip=results[index];
    if(!clip&&action!=='save')return;
    if(action==='save' && document.activeElement===$('save'))query.focus();
    busy=true;
    $('save').disabled=true;
    try {
      if(action==='download') report('Downloading '+WeavyTransfer.download(clip));
      if(action==='copy'){
        await WeavyTransfer.write(clip);
        report('Copied · '+clip.name);
        void WeavyClips.used(clip);
      }
      if(action==='pin'){
        const pinned=!clip.pinned;
        await send('patchClips',{operations:[{kind:'edit',id:clip.id,changes:{pinned}}]});
        report(pinned?'Pinned to dock':'Unpinned');
      }
      if(action==='save'){
        const data=await WeavyTransfer.read();
        if(!data?.content)throw Error('Copy some text, JSON or an image first.');
        const duplicate=clips.find(c=>c.type===data.type && c.content===data.content);
        if(duplicate && settings.duplicateBehavior!=='allow'){
          report('Already saved · '+duplicate.name);
          if(settings.duplicateBehavior==='focus_existing'){
            query.value='';setFilter('all');navigate(results.indexOf(duplicate));
          }
          return;
        }
        const now=Date.now(), type=data.type==='image'?'Image':data.type==='json'?'JSON':'Text';
        const clock=new Date(now).toTimeString().slice(0,5);
        const item={...data,id:crypto.randomUUID(),name:type+' · '+clock,icon:type==='Text'?'T':type==='JSON'?'{}':'▧',
          group:'',pinned:true,locked:false,versions:[],usageCount:0,createdAt:now,updatedAt:now,
          sortOrder:clips.reduce((n,c)=>Math.max(n,Number(c.sortOrder)||0),-1)+1};
        await send('patchClips',{operations:[{kind:'add',clip:item}]});
        query.value='';setFilter('all');
        const i=results.findIndex(c=>c.id===item.id);
        if(i>=0)navigate(i);
        report('Saved and pinned · '+item.name);
      }
    } catch (error) {report(error.message||'Action failed. Try again.','error');}
    finally {busy=false;$('save').disabled=false;}
  }
  query.oninput=()=>render();
  query.onkeydown=e=>{
    if(e.isComposing || e.defaultPrevented || e.metaKey || e.altKey || e.shiftKey)return;
    const steps={ArrowDown:1,ArrowUp:-1,PageUp:-5,PageDown:5};
    if(Object.hasOwn(steps,e.code) && !e.ctrlKey){e.preventDefault();navigate(steps[e.code]);}
    else if(e.code==='Enter'){e.preventDefault();if(!e.repeat)act(e.ctrlKey?'download':'copy');}
    else if(e.code==='Escape'&&query.value){e.preventDefault();query.value='';render();}
  };
  document.addEventListener('keydown',e=>{
    if(!WeavyUI.alt(e))return;
    const shortcut={KeyS:()=>act('save'),KeyP:()=>act('pin'),KeyK:()=>{query.focus();query.select();},
      Digit1:()=>setFilter('all'),Digit2:()=>setFilter('pinned'),KeyR:()=>setFilter('recent')};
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
    if(changes.clips){clips=changes.clips.newValue||[];render(true);}
    if(changes.settings){settings=WeavyDefaults.migrateSettings(changes.settings.newValue).settings;paint();}
  }
  const stop=WeavyAppearance.watchTheme(paint);
  chrome.storage.onChanged.addListener(changed);
  window.addEventListener('pagehide',()=>{
    closed=true;stop();clearTimeout(timer);chrome.storage.onChanged.removeListener?.(changed);
    clips=[];results=[];
  },{once:true});
  async function init(){
    await send('initializeDefaults');
    const data=await chrome.storage.local.get(['settings','clips']);
    if(closed)return;
    settings=WeavyDefaults.migrateSettings(data.settings).settings;
    clips=data.clips||[];
    paint();render();report();ready=true;$('save').disabled=false;query.focus();
    if(chrome.windows?.getCurrent)windowId=(await chrome.windows.getCurrent().catch(()=>null))?.id;
  }
  init().catch(()=>report('Could not load clips. Reopen the popup.','error'));
})();
