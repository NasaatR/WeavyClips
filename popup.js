// The popup runs in an extension document, independent of the current website.
// Only user gestures can read the clipboard. Storage writes go through the worker.
(() => {
  const $=id=>document.getElementById(id);
  const list=$('list'), query=$('query'), status=$('status'), theme=$('theme');
  const icons=WeavyAppearance.icons;
  const star=icons.pin;
  const picture='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m6 18 5-4 3 1 4-5 3 5"/></svg>';
  document.querySelectorAll('[data-icon]').forEach(node=>node.innerHTML=icons[node.dataset.icon]);
  let settings=WeavyDefaults.settings,clips=[],results=[],filter='all',index=0,offset=0;
  let timer=0,closed=false,busy=false,windowId,ready=false;
  let boundsTimer=null;
  const isExtPopup=window.location?.protocol==='chrome-extension:';
  function syncPopupBounds(){
    const root=document.documentElement,rootStyle=root?.style;
    if(!root||!rootStyle)return;
    const w=Number(window.innerWidth)||0,h=Number(window.innerHeight)||0;
    if(w>=240&&w<384){
      rootStyle.setProperty('--popup-w',w+'px');
      root.toggleAttribute('data-popup-w-360',w<=360);
      root.toggleAttribute('data-popup-w-340',w<=340);
      root.toggleAttribute('data-popup-w-302',w<=302);
    }else if(w>=384||w<240){
      rootStyle.removeProperty?.('--popup-w');
      root.removeAttribute('data-popup-w-360');
      root.removeAttribute('data-popup-w-340');
      root.removeAttribute('data-popup-w-302');
    }
    const compactH=h>=200&&h<545&&(!isExtPopup||root.hasAttribute('data-popup-compact-h')||root.scrollHeight>h+1);
    if(compactH){
      root.setAttribute('data-popup-compact-h','');
      rootStyle.setProperty('--popup-h',h+'px');
    }else if(h>=545||h<200){
      root.removeAttribute('data-popup-compact-h');
      rootStyle.removeProperty?.('--popup-h');
    }
  }
  const onWinResize=()=>{if(closed||isExtPopup&&boundsTimer!==null)return;syncPopupBounds();};
  if(!isExtPopup)syncPopupBounds();
  else boundsTimer=setTimeout(()=>{boundsTimer=null;if(!closed)syncPopupBounds();},160);
  window.addEventListener?.('resize',onWinResize);
  const pageSize=30;
  let captures={revision:0,items:[]},clipRevision=-1,settingsRevision=-1;
  let hoverTimer=0,peekId=null,openedId=null,previousButton=null,selectAfterSave=null;
  const light=$('lightbox'),peek=$('peek');
  const mediaJobs=new Map();

  // Follow Chrome's UI language. Use physical key codes in both layouts.
  const ru=/^ru(?:-|$)/i.test(chrome.i18n?.getUILanguage?.()||navigator.language||'en');
  const t=(en,translation)=>ru?translation:en;
  const project=$('history-project'),typeFilter=$('history-type');
  if(ru){
    document.documentElement.lang='ru';
    const labels={
      'save-label':'Сохранить из буфера','copy-label':'Копировать','light-close':'Закрыть',
      'clear-history':'Очистить','reset-history':'Сбросить',status:'Загрузка…'
    };
    for(const [id,value] of Object.entries(labels))$(id).textContent=value;
    const descriptions={
      theme:'Тема',manage:'Открыть настройки',prev:'Предыдущие результаты',next:'Следующие результаты',
      list:'Клипы','light-media':'Просмотр клипа','light-prev':'Предыдущий клип','light-next':'Следующий клип',
      'light-download':'Скачать снова (D или Ctrl+Enter)','light-copy':'Копировать оригинал (C)',
      'light-close':'Закрыть просмотр (Esc)','history-project':'Проекты и теги (Alt+G)',
      'history-type':'Тип клипа (Alt+T)','clear-history':'Очистить историю, сохранив клипы','reset-history':'Сбросить фильтры'
    };
    for(const [id,value] of Object.entries(descriptions)){
      const node=$(id);
      node.setAttribute('aria-label',value);
      if(node.title)node.title=value;
    }
    [...theme.options].forEach((el,i)=>el.textContent=['Система','Светлая','Тёмная','Своя'][i]);
    [...typeFilter.options].forEach((el,i)=>el.textContent=['Все типы','Фото','JSON','Текст'][i]);
    query.placeholder='Поиск клипов, проектов и тегов';
    query.setAttribute('aria-label',query.placeholder);
    document.querySelector('.filters').setAttribute('aria-label','Разделы');
    document.querySelectorAll('[data-filter]').forEach((el,i)=>{
      el.textContent=['Все','Закрепл.','Недавние','История'][i];
      el.title=['Все клипы (Alt+1)','Закреплённые (Alt+2)','Недавние (Alt+R)','История (Alt+H)'][i];
    });
  }

  // Group is the existing {project} field. Read tags from names/groups only.
  // Never parse JSON, URLs in clip contents or private clipboard text for tags.
  const groupOf=clip=>String(clip.group||'').trim();
  const facets=new WeakMap();
  function tagsOf(clip){
    const text=clip.name+' '+groupOf(clip),cached=facets.get(clip);
    if(cached?.text===text)return cached.tags;
    const tags=[...new Set(Array.from(text.matchAll(/(?:^|\s)(#[\p{L}\p{M}\p{N}_-]+)/gu),m=>m[1].normalize().toLowerCase()))];
    facets.set(clip,{text,tags});
    return tags;
  }
  const typeLabel=type=>type==='image'?t('Image','Фото'):type==='json'?'JSON':t('Text','Текст');
  function pill(value,kind){
    const esc=WeavyUI.escape(value);
    return `<span class="pill ${kind}" title="${esc}" style="--pill:${WeavyUI.pillColor(value)}">${esc}</span>`;
  }
  function labels(clip,expanded=false) {
    const group=groupOf(clip),tags=tagsOf(clip);
    const chips=[pill(typeLabel(clip.type),'kind')];
    if(group)chips.push(pill(group,'project'));
    for(const tag of expanded?tags:tags.slice(0,1))chips.push(pill(tag,'tag'));
    if(clip.locked)chips.push(`<span class="locked" title="${t('Locked','Защищён')}">${icons.lock}</span>`);
    return chips.join('');
  }
  let filterOptions='';
  function quickFilter(source) {
    const groups=[...new Set(source.map(groupOf))].sort((a,b)=>a.localeCompare(b));
    const tags=[...new Set(source.flatMap(tagsOf))].sort((a,b)=>a.localeCompare(b));
    const signature=JSON.stringify([groups,tags]);
    if(filterOptions!==signature){
      const selected=project.value;
      const option=(value,label)=>`<option value="${WeavyUI.escape(value)}">${WeavyUI.escape(label)}</option>`;
      project.innerHTML=option('',t('All projects','Все проекты'))+
        (groups.length?`<optgroup label="${t('Projects','Проекты')}">`+groups.map(g=>option('p:'+g,g||t('Ungrouped','Без группы'))).join('')+'</optgroup>':'')+
        (tags.length?`<optgroup label="${t('Tags','Теги')}">`+tags.map(tag=>option('t:'+tag,tag)).join('')+'</optgroup>':'');
      project.value=[...project.options].some(o=>o.value===selected)?selected:'';
      filterOptions=signature;
    }
    const value=project.value,type=typeFilter.value;
    for(const node of [project,typeFilter])node.toggleAttribute('data-filtered',!!node.value);
    const scoped=!!(value||type||query.value);
    $('clear-history').hidden=scoped;
    $('reset-history').hidden=!scoped;
    return source.filter(clip=>{
      if(type && clip.type!==type)return false;
      if(!value)return true;
      return value.startsWith('p:')?groupOf(clip)===value.slice(2):tagsOf(clip).includes(value.slice(2));
    });
  }
  function resetQuickFilters(){
    project.value='';typeFilter.value='';
  }
  function filterChanged(){
    selectAfterSave=null;
    render();query.focus();
  }
  function cycleFilter(node){
    const options=[...node.options];
    const current=options.findIndex(o=>o.value===node.value);
    if(options.length>1){
      node.value=options[(current+1)%options.length].value;
      filterChanged();
    }
  }
  typeFilter.onchange=project.onchange=filterChanged;
  $('reset-history').onclick=()=>{query.value='';resetQuickFilters();filterChanged();};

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
      if (!compact && value.length>limit) $('light-date').textContent+=t(' · Preview truncated',' · Показана часть текста');
      return;
    }
    if(compact && clip.content.length>8*1024*1024){el.textContent=t('Open image','Открыть');return;}
    if(!WeavyClips.isImage(clip.content)){
      if(el.hasAttribute('data-thumb'))el.innerHTML=picture;else el.textContent=t('Invalid image','Ошибка формата');
      return;
    }
    const img=document.createElement('img');
    mediaJobs.set(el,img);
    const thumb=el.hasAttribute('data-thumb');
    if(thumb)el.innerHTML=picture;else el.textContent=t('Loading…','Загрузка…');
    img.decoding='async';
    img.onload=()=>{
      if(mediaJobs.get(el)!==img || closed)return;
      try{
        const w=img.naturalWidth,h=img.naturalHeight;
        if(!w||!h) throw Error();
        const scale=Math.min(1,(thumb?80:compact?256:1024)/Math.max(w,h));
        const canvas=document.createElement('canvas');
        canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
        canvas.setAttribute('role','img');canvas.setAttribute('aria-label',clip.name);
        canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
        el.replaceChildren(canvas);
        if (!compact) $('light-date').textContent+=' · '+w+' × '+h;
      } catch {if(!thumb)el.textContent=t('Preview unavailable','Нет просмотра');}
      finally {mediaJobs.delete(el);img.onload=img.onerror=null;img.removeAttribute('src');}
    };
    img.onerror=()=>{
      if(mediaJobs.get(el)!==img)return;
      mediaJobs.delete(el);img.onload=img.onerror=null;
      if(!thumb)el.textContent=t('Preview unavailable','Нет просмотра');
    };
    img.src=clip.content;
  }
  function metadata(clip) {
    return JSON.stringify([clip.type,clip.group,clip.createdAt,clip.locked,tagsOf(clip)]);
  }
  function showPeek(clip) {
    clearTimeout(hoverTimer);
    if (filter!=='history'||!clip||closed) {
      peekId=null;peek.hidden=true;disposeMedia($('peek-media'));return;
    }
    const reuse=peekId===clip.id;
    peek.hidden=false;peekId=clip.id;
    $('peek-name').textContent=clip.name;
    $('peek-meta').innerHTML=labels(clip);
    $('peek-date').textContent=WeavyUI.formatDate(clip.createdAt);
    peek.setAttribute('aria-label',t('Open ','Открыть ')+clip.name);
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
    $('light-pills').innerHTML=labels(clip,true);
    $('light-pills').scrollTop=0;
    $('light-date').textContent=WeavyUI.formatDate(clip.createdAt);
    $('light-status').textContent='';
    $('light-status').title='';
    delete $('light-status').dataset.kind;
    $('light-index').textContent=(index+1)+'/'+results.length;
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
    if(WeavyUI.ignoreKey(e)||WeavyUI.editable(e)||e.metaKey||e.shiftKey)return;
    if(!e.ctrlKey && (!e.altKey || WeavyUI.alt(e)) && ['KeyC','KeyD'].includes(e.code)){
      e.preventDefault();
      act(e.code==='KeyC'?'copy':'download');
      return;
    }
    if(e.altKey)return;
    if(e.code==='Escape'){e.preventDefault();closeLightbox();}
    else if(e.ctrlKey&&WeavyUI.keyName(e)==='Enter'){e.preventDefault();act('download');}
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
    const accent=WeavyAppearance.contrastRatio(s.settingsAccentColor,bg)<2?fg:s.settingsAccentColor;
    for(const [key,value] of Object.entries({bg,fg,accent,ink:WeavyAppearance.foreground(accent)}))
      style.setProperty('--'+key,value);
    theme.value=s.themeMode;
  }
  function report(message='',kind='ok') {
    if (closed) return;
    clearTimeout(timer);
    if(openedId) {
      $('light-status').textContent=message;
      $('light-status').dataset.kind=kind;
      $('light-status').title=message;
      if(kind==='copied')WeavyUI.copyCheck($('light-status'));
    }
    status.textContent=message||t('↑ ↓ Select  ·  Enter Copy  ·  Ctrl Enter Download','↑ ↓ Выбор  ·  Enter Копия  ·  Ctrl Enter Скачать');
    status.title=status.textContent;
    if(message){
      status.dataset.kind=kind;
      if(kind==='copied')WeavyUI.copyCheck(status);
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
    if(current)query.setAttribute('aria-description',current.name+t(' · Enter to copy',' · Enter — копировать'));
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
      source=quickFilter(captures.items.map(row=>byId.get(row.id)).filter(Boolean));
    }
    $('history-tools').hidden=!history;
    $('clear-history').disabled=!captures.items.length;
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
        $('light-index').textContent=(index+1)+'/'+results.length;
        $('light-prev').disabled=index<=0;
        $('light-next').disabled=index>=results.length-1;
      }
    }
    if(active)(list.querySelector(`[data-current] [data-act="${active}"]`)||query).focus({preventScroll:true});
    highlight(true);
  }
  // Disconnect before list replacement to prevent late decodes on stale rows.
  const thumbnailObserver=typeof IntersectionObserver==='function'?
    new IntersectionObserver(entries=>{
      for(const {target,isIntersecting} of entries) {
        if(closed||!target.isConnected)continue;
        if(!isIntersecting) {
          disposeMedia(target);target.innerHTML=picture;
          continue;
        }
        const clip=results[Number(target.closest('.row').dataset.index)];
        if(clip?.type==='image')showMedia(target,clip,true);
      }
    },{root:list}):null;
  function releaseThumbnails(){
    thumbnailObserver?.disconnect();
    for(const node of list.querySelectorAll('[data-thumb]'))disposeMedia(node);
  }
  function drawPage(){
    offset=Math.floor(index/pageSize)*pageSize;
    $('count').textContent=String(results.length);
    $('count').title=t('Clips found','Клипов найдено')+' · '+results.length;
    $('pages').hidden=results.length<=pageSize;
    $('page').textContent=`${offset+1}–${Math.min(offset+pageSize,results.length)}${t(' of ',' из ')}${results.length}`;
    $('prev').disabled=offset===0;
    $('next').disabled=offset+pageSize>=results.length;
    const esc=WeavyUI.escape;
    // Keep originals out of the DOM. Only decode still thumbnails in view.
    releaseThumbnails();
    list.innerHTML=results.slice(offset,offset+pageSize).map((clip,i)=>{
      const name=esc(clip.name),history=filter==='history';
      const copy=t('Copy','Копировать')+' '+name;
      const download=history?t('Download again','Скачать снова'):t('Download','Скачать');
      const pin=clip.pinned?t('Unpin','Открепить'):t('Pin to dock','Закрепить на доке');
      const thumb=clip.type==='image' && clip.content.length<=8*1024*1024;
      return `<div class="row" data-index="${i+offset}">
        <button class="clip" data-act="copy" aria-label="${copy}" title="${copy} (Alt+C)">
          <span class="type" ${thumb?'data-thumb':''} aria-hidden="true">${clip.type==='text'?'T':clip.type==='json'?'{}':picture}</span>
          <span class="label"><strong>${name}</strong><small>${labels(clip)}</small></span>
        </button>
        <button class="square" data-act="open" aria-haspopup="dialog" aria-label="${t('Open','Открыть')} ${name}" title="${t('Open preview','Просмотр')} (Alt+I)">${icons.search}</button>
        ${history?`<button class="square" data-act="forget" aria-label="${t('Remove from history','Убрать из истории')} · ${name}" title="${t('Remove from history only','Убрать только из истории')}">${icons.trash}</button>`
          :`<button class="square" data-act="pin" aria-pressed="${!!clip.pinned}" aria-label="${pin} · ${name}" title="${pin} (Alt+P)">${star}</button>`}
        <button class="square" data-act="download" title="${download} (Ctrl+Enter)" aria-label="${download} · ${name}">${icons.download}</button>
      </div>`;
    }).join('');
    for(const node of list.querySelectorAll('[data-thumb]'))thumbnailObserver?.observe(node);
    if(!results.length){
      const empty=!clips.length;
      list.classList.remove('history-list');
      const scoped=query.value||(filter==='history'&&(project.value||typeFilter.value));
      const title=empty?t('Your first clip','Первый клип'):scoped?t('No matches','Ничего не найдено'):
        filter==='history'?t('History is empty','История пуста'):filter==='recent'?t('No recent clips','Нет недавних клипов'):t('No pinned clips','Нет закреплённых клипов');
      const description=empty?t('Copy a prompt, node or image, then save it here.','Скопируйте текст, узел или картинку и сохраните здесь.'):
        scoped?t('Try a different query or filter.','Измените запрос или фильтр.'):
        filter==='history'?t('New captures will appear here. Your library is unchanged.','Здесь появятся новые клипы. Библиотека сохранена.'):
        filter==='recent'?t('Clips you copy or paste appear here.','Здесь появятся скопированные и вставленные клипы.'):
        t('Use the star to add a clip to the dock.','Нажмите звезду для закрепления клипа.');
      list.innerHTML=`<div class="empty">${empty?icons.save:icons.search}<strong>${title}</strong><span>${description}</span>${empty?'':'<button data-reset>'+t('Show all clips','Все клипы')+'</button>'}</div>`;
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
  function showPinBurst(rect){
    if(!rect?.width || !document.body.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
    for(let i=0;i<8;i++){
      const angle=Math.PI*i/4, distance=i%2 ? 22 : 30;
      const spark=document.createElement('span');
      spark.className='pin-spark';
      spark.setAttribute('aria-hidden','true');
      spark.innerHTML=star;
      spark.style.left=rect.left+rect.width/2+'px';
      spark.style.top=rect.top+rect.height/2+'px';
      document.body.appendChild(spark);
      const effect=spark.animate([
        {transform:'scale(.4)',opacity:0},
        {transform:'translate('+Math.cos(angle)*14+'px,'+Math.sin(angle)*14+'px) scale(1)',opacity:1,offset:.3},
        {transform:'translate('+Math.cos(angle)*distance+'px,'+Math.sin(angle)*distance+'px) scale(.3)',opacity:0}
      ],{duration:380,easing:'ease-out'});
      effect.oncancel=effect.onfinish=()=>spark.remove();
    }
  }
  async function act(action){
    if(busy||!ready||closed)return;
    const clip=results[index];
    if(!clip&&action!=='save'&&action!=='clear')return;
    if(action==='open'){openLightbox();return;}
    if(action==='clear' && (filter!=='history'||query.value||project.value||typeFilter.value))return;
    if(action==='save' && document.activeElement===$('save'))query.focus();
    busy=true;
    $('save').disabled=true;
    try {
      if(action==='download') report(t('Downloading ','Скачивание · ')+await WeavyTransfer.downloadConfigured(clip,settings));
      if(action==='copy'){
        await WeavyTransfer.write(clip);
        void WeavyClips.used(clip);
        report(t('Copied · ','Скопировано · ')+clip.name,'copied');
      }
      if(action==='pin'){
        const pinned=!clip.pinned;
        // A storage event can replace the selected row before the reply.
        const origin=pinned && list.querySelector('[data-current] [data-act="pin"]')?.getBoundingClientRect();
        await send('patchClips',{operations:[{kind:'edit',id:clip.id,changes:{pinned}}]});
        if(!closed && origin)showPinBurst(origin);
        report(pinned?t('Pinned to dock','Закреплено'):t('Unpinned','Откреплено'));
      }
      if(action==='clear'||action==='forget'){
        const one=action==='forget';
        const ack=await send('clearCaptureHistory',{through:captures.revision,...(one?{id:clip.id}:{})});
        if(closed)return;
        if(ack.captureHistory.revision>captures.revision) {
          captures=WeavyClips.historyFor(clips,ack.captureHistory);render(true);
        }
        if(!one||!results.length)query.focus();
        report(one?t('Removed from history · Clip kept','Убрано из истории · Клип сохранён'):t('History cleared · All clips kept','История очищена · Клипы сохранены'));
      }
      if(action==='save'){
        const data=await WeavyTransfer.read();
        if(closed)return;
        if(!data?.content)throw Error(t('Copy some text, JSON or an image first.','Сначала скопируйте текст, JSON или изображение.'));
        const type=data.type==='image'?'Image':data.type==='json'?'JSON':'Text';
        const item={...data,id:crypto.randomUUID(),name:type+' · '+new Date().toTimeString().slice(0,5)};
        const {skipped}=await WeavyClips.capture([item]);
        if(closed)return;
        const duplicate=skipped.length>0;
        if(!duplicate||settings.duplicateBehavior==='focus_existing'){
          query.value='';resetQuickFilters();setFilter(filter==='history'&&!duplicate?'history':'all');
          selectAfterSave=duplicate?skipped[0]:item.id;render(true);
        }
        report(duplicate?t('Already saved · ','Уже в библиотеке · ')+(clips.find(c=>c.id===skipped[0])?.name||t('Library','Клип')):t('Saved and pinned · ','Сохранено и закреплено · ')+item.name,duplicate?'info':'ok');
      }
    } catch (error) {report(error.message||'Action failed. Try again.','error');}
    finally {busy=false;if(!closed)$('save').disabled=false;}
  }
  query.oninput=()=>{selectAfterSave=null;render();};
  query.onkeydown=e=>{
    if(WeavyUI.ignoreKey(e) || e.metaKey || e.altKey || e.shiftKey)return;
    const steps={ArrowDown:1,ArrowUp:-1,PageUp:-5,PageDown:5};
    if(Object.hasOwn(steps,e.code) && !e.ctrlKey){e.preventDefault();navigate(steps[e.code]);}
    else if(WeavyUI.keyName(e)==='Enter'){e.preventDefault();act(e.ctrlKey?'download':'copy');}
    else if(e.code==='Escape'&&query.value){e.preventDefault();query.value='';render();}
    else if(e.code==='Escape'&&filter==='history'&&(project.value||typeFilter.value)){e.preventDefault();resetQuickFilters();filterChanged();}
  };
  document.addEventListener('keydown',e=>{
    if(!WeavyUI.alt(e,query) || openedId || !ready)return;
    const shortcut={KeyS:()=>act('save'),KeyP:()=>act('pin'),KeyK:()=>{query.focus();query.select();},
      Digit1:()=>setFilter('all'),Digit2:()=>setFilter('pinned'),KeyR:()=>setFilter('recent'),
      KeyC:()=>act('copy'),KeyD:()=>act('download'),
      KeyH:()=>setFilter('history'),KeyI:()=>openLightbox()};
    if(filter==='history'){
      shortcut.KeyG=()=>cycleFilter(project);
      shortcut.KeyT=()=>cycleFilter(typeFilter);
    }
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
    } catch {report(t('Could not open Settings. Retry from the Weavy dock.','Откройте настройки через док Weavy.'),'error');}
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
    closed=true;clearTimeout(boundsTimer);boundsTimer=null;window.removeEventListener?.('resize',onWinResize);
    stop();clearTimeout(timer);chrome.storage.onChanged.removeListener?.(changed);
    clearTimeout(hoverTimer);closeLightbox(false);disposeMedia($('peek-media'));releaseThumbnails();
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
  init().catch(()=>report(t('Could not load clips. Reopen the popup.','Не удалось загрузить клипы. Откройте окно заново.'),'error'));
})();
