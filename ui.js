// Shared, dependency-free UI helpers; no clipboard data leaves the extension.
(() => {
  const reducedMotion = () => typeof matchMedia==='function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ignoreKey = e => !!(e.repeat || e.isComposing || e.keyCode === 229 ||
    e.defaultPrevented || e.getModifierState?.('AltGraph'));
  // Only named controls have a fallback. Letters and digits always use physical codes.
  const keyName = e => e.code === 'NumpadEnter' ? 'Enter' : e.code || (e.key?.length > 1 ? e.key : '');
  function editable(e, commandInput) {
    const target = e.composedPath?.()[0] || e.target;
    return target !== commandInput && !!(target?.isContentEditable ||
      target?.closest?.('input,textarea,select,[role="textbox"],[role="searchbox"],[contenteditable]:not([contenteditable=false])'));
  }
  const alt = (e, commandInput) => !!e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey &&
    !ignoreKey(e) && !editable(e, commandInput);
  const ESCAPE_MAP = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
  const escape = value => String(value??'').replace(/[&<>"']/g,c=>ESCAPE_MAP[c]);
  // Escape only reserved option values. Clip names and stored groups stay verbatim.
  function groupValue(name) {
    return name === 'all' || name === '__ungrouped__' || name.startsWith(':') ? ':' + name : name;
  }
  function populateGroups(select, groups, current) {
    select.innerHTML = [
      '<option value="all">All groups</option>',
      '<option value="__ungrouped__">Ungrouped</option>',
      ...groups.map(g => `<option value="${escape(groupValue(g))}">${escape(g)}</option>`)
    ].join('');
    const keep = current === 'all' || current === '__ungrouped__' || groups.some(g => groupValue(g) === current);
    select.value = keep ? current : 'all';
    return select.value;
  }
  function matchesGroup(clip, filter) {
    if (filter === 'all') return true;
    const name = String(clip.group || '').trim();
    return filter === '__ungrouped__' ? !name : groupValue(name) === filter;
  }
  function copyCheck(target) {
    const mark = document.createElement('span');
    mark.className = 'wc-copy-check';
    mark.setAttribute('aria-hidden', 'true');
    mark.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path pathLength="1" d="M20 6 9 17l-5-5" stroke="#22c786" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    target.prepend(mark);
  }
  // Keep the same hue for a project across the library, palette and history.
  // Never interpolate a user label into a style.
  function pillColor(text){
    const key=String(text??'').normalize('NFKC').trim().toLowerCase();
    const brand=key.replace(/^#/,'').split(/[\s._/-]+/,1)[0];
    if(['сбер','сбербанк','sber','sberbank'].includes(brand))return '#16b969';
    if(['втб','vtb'].includes(brand))return '#3275ff';
    if(['мтс','mts'].includes(brand))return '#f53545';
    let hash=2166136261;
    for(const c of key)hash=Math.imul(hash^c.codePointAt(0),16777619);
    return 'hsl('+((hash>>>0)%360)+' 82% 55%)';
  }
  function projectTag(group){
    const name=String(group||'').trim();
    return name?`<span class="wc-project" style="--project:${pillColor(name)}" title="${escape(name)}">${escape(name)}</span> · `:'';
  }
  const searchCache=new WeakMap();
  const dateFormatter=new Intl.DateTimeFormat(undefined,{dateStyle:'short',timeStyle:'short'});
  function formatDate(timestamp){const n=Number(timestamp),date=new Date(n);return n>0&&Number.isFinite(date.getTime())?dateFormatter.format(date):'—';}
  const fold=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
  function searchClips(items,query,limit=Infinity){
    const words=fold(query).trim().split(/\s+/).filter(Boolean),matches=[];
    if (limit<=0) return [];
    if (!words.length) return items.slice(0,limit);
    for(const clip of items){
      let entry=searchCache.get(clip);
      const parts=[clip.name,clip.group,clip.type,clip.type==='image'?'':String(clip.content??'').slice(0,2000)];
      if(!entry||parts.some((part,i)=>part!==entry.parts[i])){
        entry={parts,text:fold([parts[0],parts[1],parts[2],String(parts[3]??'').slice(0,2000)].join(' '))};searchCache.set(clip,entry);
      }
      if(words.every(word=>entry.text.includes(word))){matches.push(clip);if(matches.length>=limit)break;}
    }
    return matches;
  }
  function virtualRange(total,scrollTop,viewport,rowHeight,overscan=3) {
    const top=Math.max(0,Math.min(scrollTop,Math.max(0,total*rowHeight-viewport)));
    const start=Math.max(0,Math.floor(top/rowHeight)-overscan);
    return {start,end:Math.min(total,Math.ceil((top+viewport)/rowHeight)+overscan),top};
  }
  function lazyImages(root,resolve) {
    root._wcImageObserver?.disconnect();
    const fill=img=>{if(!root.isConnected || !root.contains(img))return;const url=resolve(img.dataset.clipImage);if(WeavyClips.isImage(url))img.src=url;};
    const images=[...root.querySelectorAll('img[data-clip-image]')];
    if(!images.length){root._wcImageObserver=null;return;}
    if(!('IntersectionObserver' in globalThis)){images.forEach(fill);return;}
    const observer=new IntersectionObserver(entries=>{if(root._wcImageObserver!==observer)return;entries.forEach(entry=>{if(entry.isIntersecting){fill(entry.target);observer.unobserve(entry.target);}});},{root,rootMargin:'100px'});
    root._wcImageObserver=observer;
    images.forEach(img=>observer.observe(img));
  }
  class VirtualList {
    constructor(root,{rowHeight=148,render,bind=()=>{},image=()=>null,empty='No matching clips.'}) {
      Object.assign(this,{root,rowHeight,render,bind,image,empty,items:[],signature:'',frame:0,destroyed:false});
      root.classList.add('wc-virtual-list');
      this.onScroll=()=>{if(this.destroyed||!this.root.isConnected)return;if(!this.frame)this.frame=requestAnimationFrame(()=>{this.frame=0;this.draw();});};
      root.addEventListener('scroll',this.onScroll,{passive:true});
      this.onFocusOut=()=>queueMicrotask(()=>{if(!this.destroyed&&this.root.isConnected)this.draw();});root.addEventListener('focusout',this.onFocusOut);
      if (typeof ResizeObserver==='function') {
        this.observer=new ResizeObserver(this.onScroll);
        this.observer.observe(root);
      }
    }
    set(items,{reset=false}={}) {if(this.destroyed)return;this.items=items;if(reset)this.root.scrollTop=0;this.signature='';this.draw(true);}
    draw(force=false) {
      if(this.destroyed||!this.root.isConnected)return;
      if(this.root.contains(document.activeElement) && document.activeElement.matches('input,textarea,select'))return;
      if(this.root.querySelector('.wc-dragging'))return;
      const height=typeof this.rowHeight==='function'?this.rowHeight():this.rowHeight;
      const {start,end,top}=virtualRange(this.items.length,this.root.scrollTop||0,this.root.clientHeight||480,height);
      const signature=start+':'+end+':'+height;
      if(!force&&signature===this.signature)return;
      this.signature=signature;
      const rows=this.items.slice(start,end).map((item,i)=>`<div class="wc-virtual-row" style="height:${height}px" data-virtual-index="${start+i}">${this.render(item,start+i)}</div>`).join('');
      this.root.innerHTML=this.items.length ? `<div aria-hidden="true" style="height:${start*height}px"></div>${rows}<div aria-hidden="true" style="height:${(this.items.length-end)*height}px"></div>` : `<div class="empty-state">${escape(this.empty)}</div>`;
      if(Math.abs((this.root.scrollTop||0)-top)>1)this.root.scrollTop=top;
      this.bind(this.root);lazyImages(this.root,this.image);
    }
    scrollToIndex(index) {if(this.destroyed)return;const h=typeof this.rowHeight==='function'?this.rowHeight():this.rowHeight;this.root.scrollTop=Math.max(0,index*h);this.draw(true);}
    destroy(){
      if(this.destroyed)return;
      this.destroyed=true;
      this.observer?.disconnect();
      this.root._wcImageObserver?.disconnect();
      this.root._wcImageObserver=null;
      this.root.removeEventListener('scroll',this.onScroll);
      this.root.removeEventListener('focusout',this.onFocusOut);
      if(this.frame){cancelAnimationFrame(this.frame);this.frame=0;}
      this.items=[];
      this.image=this.bind=this.render=null;
    }
  }
  function positions(root,selector='[data-clip-id]') {
    const result=new Map();root?.querySelectorAll(selector).forEach(el=>{if(!result.has(el.dataset.clipId))result.set(el.dataset.clipId,el.getBoundingClientRect());});return result;
  }
  function animatePositions(root,before,selector='[data-clip-id]') {
    if(reducedMotion())return;
    root?.querySelectorAll(selector).forEach(el=>{const old=before.get(el.dataset.clipId);if(!old)return;const next=el.getBoundingClientRect();const x=old.left-next.left,y=old.top-next.top;if((x||y)&&el.animate)el.animate([{transform:`translate(${x}px,${y}px)`},{transform:'translate(0,0)'}],{duration:150,easing:'ease-out'});});
  }
  function trapModalFocus(container,event){
    if(ignoreKey(event)||keyName(event)!=='Tab'||!container)return;
    const focusable=[...container.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])')].filter(el=>!el.hidden&&!el.closest?.('[hidden]'));
    if(!focusable.length){event.preventDefault();return;}
    const first=focusable[0],last=focusable[focusable.length-1];
    if(event.shiftKey&&(document.activeElement===first||!container.contains(document.activeElement))){event.preventDefault();last.focus();}
    else if(!event.shiftKey&&(document.activeElement===last||!container.contains(document.activeElement))){event.preventDefault();first.focus();}
  }
  function palette({clips,onChoose,onCopy,onInspect,onTogglePin,onDelete,onDownload}) {
    document.getElementById('wc-command-palette')?._close?.();
    const previous=document.activeElement;
    const dialog=document.createElement('dialog');dialog.id='wc-command-palette';dialog.setAttribute('aria-label','Quick clip search');
    const helpText=onCopy?'↑ ↓ Select · Enter paste · Shift+Enter copy · Ctrl+Enter download · Alt+P pin':'↑ ↓ Select · Enter copy · Ctrl+Enter download · Alt+P pin · Alt+I inspect';
    dialog.innerHTML=`<div class="wc-palette-head"><input id="wc-command-query" type="search" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="wc-command-results" aria-label="Search clips" placeholder="Search clips…"><button type="button" aria-label="Close search">×</button></div><div class="wc-palette-filters" role="group" aria-label="Filter clips"><button type="button" data-palette-filter="all" aria-pressed="true">All</button><button type="button" data-palette-filter="pinned" aria-pressed="false">Pinned</button><button type="button" data-palette-filter="text" aria-pressed="false">Text</button><button type="button" data-palette-filter="json" aria-pressed="false">JSON</button><button type="button" data-palette-filter="image" aria-pressed="false">Images</button><select id="wc-command-group" class="wc-palette-group" aria-label="Filter by group" hidden><option value="all">All groups</option></select><button type="button" class="wc-recent" aria-pressed="false" title="Recently used first (Alt+R)" aria-keyshortcuts="Alt+R">Recent</button><button type="button" data-page="-1" aria-label="Previous results" hidden>‹</button><button type="button" data-page="1" aria-label="Next results" hidden>›</button><span class="wc-palette-count" id="wc-command-count"  aria-live="polite"></span></div><div class="wc-palette-body"><div id="wc-command-results" class="wc-palette-results" role="listbox" aria-label="Matching clips"></div><div id="wc-command-preview" class="wc-palette-preview" role="region" aria-label="Selected clip preview"></div></div><div class="wc-palette-help"><span>${helpText}</span><kbd>Alt K</kbd></div>`;
    document.body.appendChild(dialog);
    const input=dialog.querySelector('input'),results=dialog.querySelector('.wc-palette-results'),previewEl=dialog.querySelector('.wc-palette-preview'),countEl=dialog.querySelector('#wc-command-count'),groupSelect=dialog.querySelector('#wc-command-group'),filterButtons=[...dialog.querySelectorAll('[data-palette-filter]')];
    let matches=[],selected=0,activeFilter='all',activeGroup='all',groupsSig=null;
    const recentBtn=dialog.querySelector('.wc-recent'), pageButtons=[...dialog.querySelectorAll('[data-page]')];
    const pageSize=60;
    let offset=0, recent=false, total=0, closed=false;
    function close(){
      if(closed)return;
      closed=true;
      matches=[];
      const toast=dialog.querySelector('#wc-toast,.toast');
      if(toast && !toast.hidden)document.body.appendChild(toast);
      if(dialog.open)dialog.close();
      dialog.remove();
      if(previous?.isConnected)previous.focus?.({preventScroll:true});
      else (document.getElementById('quick-find-btn')||document.getElementById('wc-library-btn')||document.getElementById('wc-save-btn'))?.focus?.({preventScroll:true});
    }
    dialog._close=close;
    function choose(index,copyOnly=false){const item=matches[index];if(!item)return;close();if(copyOnly&&onCopy)onCopy(item);else onChoose(item);}
    const typeLabel=t=>t==='json'?'JSON':t==='image'?'Image':'Text';
    function syncGroupFilter(allClips){
      if(!groupSelect)return;
      const groups=[...new Set(allClips.map(c=>String(c.group||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
      const sig=groups.join('\0');
      if(sig!==groupsSig){
        groupsSig=sig;
        groupSelect.hidden=!groups.length;
        activeGroup=populateGroups(groupSelect,groups,groups.length ? activeGroup : 'all');
      }
    }
    function setFilter(filterKey,refocusInput=false){
      const targetBtn=filterButtons.find(b=>b.dataset.paletteFilter===filterKey)||filterButtons[0];
      if(!targetBtn)return;
      activeFilter=targetBtn.dataset.paletteFilter||'all';
      filterButtons.forEach(b=>b.setAttribute('aria-pressed',String(b===targetBtn)));
      offset=selected=0;render();
      if(refocusInput)input.focus({preventScroll:true});
    }
    function renderPreview(){
      if(!previewEl)return;
      const item=matches[selected];
      if(!item){previewEl.innerHTML='<div class="wc-palette-preview-empty">No clip selected.</div>';return;}
      const meta=[typeLabel(item.type),item.pinned?'Pinned':'',item.locked?'Locked':''].filter(Boolean).join(' · ');
      const stamp=formatDate(item.updatedAt||item.createdAt);
      const usage=`Used ${Number(item.usageCount)||0}×`;
      let bodyHtml='';
      if(item.type==='image'){
        const validImg=WeavyClips.isImage(item.content);
        bodyHtml=validImg?`<div class="wc-palette-preview-img-wrap"><img class="wc-palette-preview-img" alt="${escape(item.name)}"></div>`:'<div class="wc-palette-preview-empty">Invalid image data.</div>';
      }else{
        let raw=typeof item.content==='string'?item.content:JSON.stringify(item.content??'');
        if(item.type==='json'&&raw.length<=24000){try{raw=JSON.stringify(JSON.parse(raw),null,2);}catch{}}
        const snippet=raw.length>3000?raw.slice(0,3000)+'\n…':raw;
        bodyHtml=`<pre class="wc-palette-preview-code">${escape(snippet||'(empty)')}</pre>`;
      }
      const actions=[];
      actions.push(`<button type="button" class="wc-palette-act wc-palette-act-primary" data-preview-action="choose">${onCopy?'Paste':'Copy'}</button>`);
      if(onCopy)actions.push('<button type="button" class="wc-palette-act" data-preview-action="copy">Copy</button>');
      if(onTogglePin)actions.push(`<button type="button" class="wc-palette-act" data-preview-action="pin" aria-pressed="${!!item.pinned}">${item.pinned?'Unpin':'Pin'}</button>`);
      if(onInspect)actions.push('<button type="button" class="wc-palette-act" data-preview-action="inspect">Inspect…</button>');
      if(onDownload)actions.push('<button type="button" class="wc-palette-act" data-preview-action="download" title="Download (Ctrl+Enter)" aria-keyshortcuts="Control+Enter">Download</button>');
      if(onDelete)actions.push(`<button type="button" class="wc-palette-act wc-palette-act-danger" data-preview-action="delete" ${item.locked?'disabled title="Unlock clip before deleting"':''}>Delete</button>`);
      previewEl.innerHTML=`<div class="wc-palette-preview-head"><div class="wc-palette-preview-title"><span class="wc-glyph" aria-hidden="true">${escape(item.icon||'📦')}</span><strong>${escape(item.name)}</strong></div><div class="wc-palette-preview-meta">${projectTag(item.group)}${escape(meta)} · ${escape(stamp)} · ${escape(usage)}</div></div><div class="wc-palette-preview-body">${bodyHtml}</div><div class="wc-palette-preview-actions">${actions.join('')}</div>`;
      const image=previewEl.querySelector('img');
      if(image) image.src=item.content;
    }
    function select(){
      const options=results.children;let active=null;
      for(let i=0;i<options.length;i++){
        const el=options[i];if(el.getAttribute('role')!=='option')continue;
        const isSelected=i===selected;el.setAttribute('aria-selected',String(isSelected));
        if(isSelected)active=el;
      }
      if(active){input.setAttribute('aria-activedescendant',active.id);active.scrollIntoView({block:'nearest'});}else input.removeAttribute('aria-activedescendant');
      renderPreview();
    }
    function matchesFilter(c){
      if(activeFilter==='pinned'&&!c.pinned)return false;
      if(activeFilter!=='all'&&activeFilter!=='pinned'&&c.type!==activeFilter)return false;
      return matchesGroup(c,activeGroup);
    }
    function render(keepId=null){
      if(closed)return;
      const allClips=clips();
      syncGroupFilter(allClips);
      const source=searchClips(allClips.filter(matchesFilter),input.value);
      if (recent) source.sort((a,b)=>(b.lastUsedAt||0)-(a.lastUsedAt||0));
      total=source.length;
      const keep=keepId ? source.findIndex(c=>c.id===keepId) : -1;
      if (keep>=0){offset=Math.floor(keep/pageSize)*pageSize;selected=keep-offset;}
      offset=Math.min(offset,Math.max(0,Math.floor((total-1)/pageSize)*pageSize));
      matches=source.slice(offset,offset+pageSize);
      selected=Math.min(selected,Math.max(0,matches.length-1));
      pageButtons.forEach(btn=>{
        btn.hidden=total<=pageSize;
        btn.disabled=btn.dataset.page==='1'?offset+pageSize>=total:!offset;
      });
      if(countEl)countEl.textContent=total>pageSize?`${offset+1}–${offset+matches.length} of ${total}`:`${total} of ${allClips.length}`;
      const hasFilters=activeFilter!=='all'||activeGroup!=='all'||!!input.value.trim();
      const emptyMarkup=hasFilters&&allClips.length
        ?'<div class="wc-palette-empty"><span>No matching clips.</span><button type="button" class="wc-palette-act wc-palette-empty-reset" data-palette-reset>Reset filters</button></div>'
        :'<p class="wc-palette-empty">No matching clips.</p>';
      results.innerHTML=matches.map((c,i)=>{const meta=typeLabel(c.type);return `<button type="button" tabindex="-1" id="wc-command-option-${i}" role="option" aria-selected="${i===selected}" data-index="${i}"><span class="wc-glyph" aria-hidden="true">${escape(c.icon||'📦')}</span><span>${escape(c.name)}<small>${projectTag(c.group)}${escape(meta)}</small></span></button>`;}).join('')||emptyMarkup;
      select();
    }
    function navigate(step) {
      const index=Math.max(0,Math.min(total-1,offset+selected+step));
      if(index<offset || index>=offset+pageSize) {
        offset=Math.floor(index/pageSize)*pageSize;selected=index-offset;render();
      } else { selected=index-offset;select(); }
    }
    dialog._refresh=()=>{
      const act=document.activeElement?.dataset?.previewAction;
      render(matches[selected]?.id);
      if(act) (previewEl.querySelector(`[data-preview-action="${act}"]`)||input).focus({preventScroll:true});
    };
    function toggleRecent() {
      recent=!recent;
      recentBtn.setAttribute('aria-pressed',String(recent));
      offset=selected=0;render();input.focus({preventScroll:true});
    }
    recentBtn.onclick=toggleRecent;
    for(const button of pageButtons)button.onclick=()=>{
      offset=Math.max(0,offset+Number(button.dataset.page)*pageSize);selected=0;render();input.focus({preventScroll:true});
    };
    function triggerTogglePin(keepFocusOnPinBtn=false){
      const item=matches[selected];if(!item||!onTogglePin)return;
      onTogglePin(item);render();
      if(keepFocusOnPinBtn)previewEl.querySelector('[data-preview-action="pin"]')?.focus?.({preventScroll:true});
    }
    function triggerDelete(){
      const item=matches[selected];if(!item||!onDelete)return;
      Promise.resolve(onDelete(item)).then(deleted=>{
        if(deleted&&!closed){render();input.focus({preventScroll:true});}
      });
    }
    filterButtons.forEach((btn,idx)=>{
      btn.addEventListener('click',()=>setFilter(btn.dataset.paletteFilter||'all',true));
      btn.addEventListener('keydown',e=>{
        if(ignoreKey(e)||e.altKey||e.ctrlKey||e.metaKey)return;
        if(keyName(e)==='ArrowRight'){e.preventDefault();filterButtons[(idx+1)%filterButtons.length]?.focus();}
        else if(keyName(e)==='ArrowLeft'){e.preventDefault();filterButtons[(idx-1+filterButtons.length)%filterButtons.length]?.focus();}
      });
    });
    groupSelect?.addEventListener('change',()=>{activeGroup=groupSelect.value||'all';offset=selected=0;render();input.focus({preventScroll:true});});
    previewEl?.addEventListener('click',e=>{
      const actBtn=e.target.closest('[data-preview-action]');if(!actBtn)return;
      const item=matches[selected];if(!item)return;
      const act=actBtn.dataset.previewAction;
      if(act==='choose')choose(selected,false);
      else if(act==='copy')choose(selected,true);
      else if(act==='download'&&onDownload){close();onDownload(item);}
      else if(act==='pin')triggerTogglePin(document.activeElement===actBtn);
      else if(act==='inspect'&&onInspect){close();onInspect(item,previous);}
      else if(act==='delete')triggerDelete();
    });
    results.addEventListener('click',e=>{
      if(e.target.closest('[data-palette-reset]')){activeGroup='all';if(groupSelect)groupSelect.value='all';input.value='';setFilter('all',true);return;}
      const btn=e.target.closest('button[data-index]');if(btn)choose(Number(btn.dataset.index),e.shiftKey);
    });
    input.oninput=()=>{offset=selected=0;render()};
    input.addEventListener('keydown',e=>{
      if(ignoreKey(e))return;
      const code=keyName(e);
      if(e.ctrlKey && code==='Enter' && onDownload && !e.altKey && !e.shiftKey && !e.metaKey){
        e.preventDefault();const item=matches[selected];
        if(item){close();onDownload(item);}return;
      }
      if(e.ctrlKey||e.altKey||e.metaKey)return;
      if(code==='ArrowDown'||code==='ArrowUp'){e.preventDefault();navigate(code==='ArrowDown'?1:-1);}
      else if(code==='PageDown'||code==='PageUp'){e.preventDefault();navigate(code==='PageDown'?6:-6);}
      else if(code==='Enter'){e.preventDefault();choose(selected,e.shiftKey);}
    });
    dialog.addEventListener('keydown',e=>{
      if(!alt(e,input))return;
      if(e.code==='KeyK'){e.preventDefault();e.stopPropagation();close();return;}
      if(e.code==='KeyR'){e.preventDefault();e.stopPropagation();toggleRecent();return;}
      const filterCode=/^Digit([1-5])$/.exec(e.code||'');
      if(filterCode){e.preventDefault();e.stopPropagation();setFilter(filterButtons[Number(filterCode[1])-1]?.dataset.paletteFilter||'all',true);return;}
      if(e.code==='KeyP'&&onTogglePin){e.preventDefault();e.stopPropagation();triggerTogglePin(false);return;}
      if(e.code==='KeyI'&&onInspect&&matches[selected]){e.preventDefault();e.stopPropagation();const item=matches[selected];close();onInspect(item,previous);return;}
      if(e.code==='KeyG'&&groupSelect&&!groupSelect.hidden){
        e.preventDefault();e.stopPropagation();
        const opts=[...groupSelect.options];
        if(opts.length>1){const cur=Math.max(0,opts.findIndex(o=>o.value===activeGroup));const next=(cur+1)%opts.length;activeGroup=opts[next].value;groupSelect.value=activeGroup;offset=selected=0;render();input.focus({preventScroll:true});}
        return;
      }
      if((e.code==='Backspace'||e.code==='Delete')&&onDelete){
        if(e.target===input && input.value)return;
        e.preventDefault();e.stopPropagation();triggerDelete();
      }
    });
    dialog.addEventListener('cancel',e=>{e.preventDefault();close()});dialog.querySelector('.wc-palette-head button').onclick=close;
    dialog.addEventListener('click',e=>{if(e.target===dialog)close()});dialog.showModal();render();input.focus();return dialog;
  }
  globalThis.WeavyUI={pillColor,alt,ignoreKey,keyName,editable,populateGroups,matchesGroup,copyCheck,VirtualList,virtualRange,lazyImages,positions,animatePositions,palette,trapModalFocus,escape,searchClips,formatDate};
})();
