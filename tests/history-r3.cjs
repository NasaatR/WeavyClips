'use strict';
// Exercise popup behavior without user data, real downloads or clipboard access.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {parseHTML}=require('linkedom');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));

async function setup(context,language='en') {
  const {window,document}=parseHTML(read('popup.html'));
  const $=id=>document.getElementById(id);
  const items=[
    {id:'a',type:'text',name:'Кадр #ЛЕТО',group:'Сбер',content:'Небо #onlyInBody'},
    {id:'b',type:'json',name:'Нода #лето #alpha',group:'ВТБ',content:'{"name":"<img src=x>","count":1}'},
    {id:'c',type:'text',name:'Test #alpha',group:'</option><img src=x> #ПРОБА',content:'<svg>'},
    {id:'d',type:'text',name:'Title',group:'',content:'Ungrouped'},
    {id:'e',type:'text',name:'Untitled',group:'all',content:'Group named all'}
  ].map((clip,i)=>({...clip,createdAt:10000-i}));
  const copies=[],downloads=[],messages=[];
  let changed;
  const chrome={
    runtime:{sendMessage:async msg=>{messages.push(msg);return {success:true};}},
    storage:{local:{get:async()=>({clips:items,clipsRevision:3,settings:{themeMode:'dark'}})},
      onChanged:{addListener:fn=>{changed=fn;}}}
  };
  Object.defineProperty(window.HTMLSelectElement.prototype,'value',{
    get(){return this._value??this.querySelector('option')?.value??'';},
    set(val){this._value=val;},configurable:true
  });
  const proto=window.HTMLElement.prototype;
  Object.defineProperty(document,'activeElement',{get:()=>document._focus||document.body});
  proto.focus=function(){this.ownerDocument._focus=this;};
  proto.scrollIntoView=()=>{};
  const box=$('lightbox');
  box.showModal=()=>{box.open=true;};
  box.close=()=>{box.open=false;};
  const page=vm.createContext({window,document,navigator:{language},chrome,clearTimeout,setTimeout,
    WeavyTransfer:{write:async clip=>{copies.push(clip.content);},downloadConfigured:async clip=>{downloads.push(clip.content);return 'test.json';}}});
  for(const file of ['appearance.js','factory.js','clips.js','ui.js','popup.js'])vm.runInContext(read(file),page,{filename:file});
  await settle();
  context.after(()=>window.dispatchEvent(new window.Event('pagehide')));
  const key=(code,letter,opts={})=>{
    const e=new window.Event('keydown',{bubbles:true,cancelable:true});
    Object.assign(e,{code,key:letter,...opts});
    (box.open?box:$('query')).dispatchEvent(e);
    return e.defaultPrevented;
  };
  const filter=(id,value)=>{$(id).value=value;$(id).onchange();};
  key('KeyH','р',{altKey:true});
  assert.equal($('count').textContent,'5');
  return {$,window,document,filter,key,copies,downloads,messages,items,changed,box};
}

test('History derives stable, escaped project and hashtag pills exclusively from title/group',async ctx=>{
  const {$,document,filter}=await setup(ctx);
  assert.equal(document.querySelector('#peek-meta .tag').textContent,'#лето');
  assert.equal(document.querySelector('#peek-meta .project').textContent,'Сбер');
  const row=document.querySelector('#list .project');
  assert.equal(row.style.getPropertyValue('--pill'),document.querySelector('#peek-meta .project').style.getPropertyValue('--pill'));
  assert.ok(row.style.getPropertyValue('--pill'));
  assert.equal(document.querySelector('img'),null);
  const options=[...$('history-project').options].map(o=>o.value);
  assert.equal(options.filter(x=>x==='t:#лето').length,1);
  assert.ok(options.includes('t:#проба'));
  assert.ok(!options.some(x=>x.includes('onlyinbody')));
  filter('history-project','p:all');
  assert.equal($('peek-name').textContent,'Untitled');
  filter('history-project','p:');
  assert.equal($('peek-name').textContent,'Title');
});

test('History combines exact tags, type and free text, keeps global clear unreachable and resets in place',async ctx=>{
  const {$,filter,messages,document}=await setup(ctx);
  filter('history-project','t:#лето');
  assert.equal($('count').textContent,'2');
  filter('history-type','json');
  assert.equal($('count').textContent,'1');
  assert.equal($('peek-name').textContent,'Нода #лето #alpha');
  $('query').value='missing';$('query').oninput();
  assert.ok($('clear-history').hidden && !$('reset-history').hidden && $('peek').hidden);
  assert.match($('list').textContent,/No matches/);
  $('clear-history').click();
  assert.ok(!messages.some(msg=>msg.action==='clearCaptureHistory'));
  $('reset-history').click();
  assert.equal($('query').value,'');
  assert.equal($('count').textContent,'5');
  assert.equal(document.activeElement,$('query'));
  assert.equal($('clear-history').hidden,false);
});

test('pin feedback starts at the star center, cleans up and respects reduced motion',async ctx=>{
  const {key,window,document}=await setup(ctx);
  key('Digit1','1',{altKey:true});
  const pin=document.querySelector('[data-current] [data-act="pin"]');
  pin.getBoundingClientRect=()=>({left:60,top:10,width:32,height:32});
  const proto=window.HTMLElement.prototype,animations=[];
  const previous=proto.animate;
  ctx.after(()=>{proto.animate=previous;delete window.matchMedia;});
  proto.animate=function(){const animation={};animations.push(animation);return animation;};
  window.matchMedia=()=>({matches:false});
  key('KeyP','з',{altKey:true});await settle();
  const sparks=[...document.querySelectorAll('.pin-spark')];
  assert.ok(sparks.length>1&&sparks.length===animations.length);
  for(const node of sparks){
    assert.equal(node.style.left,'76px');assert.equal(node.style.top,'26px');
    assert.equal(node.getAttribute('aria-hidden'),'true');
  }
  animations.forEach((effect,i)=>i%2?effect.oncancel():effect.onfinish());
  assert.equal(document.querySelector('.pin-spark'),null);
  window.matchMedia=()=>({matches:true});
  key('KeyP','з',{altKey:true});await settle();
  assert.equal(animations.length,sparks.length);
});

test('Physical Alt+G / Alt+T, Alt+C / Alt+D, plain lightbox C / D work on RU keys without modifier leaks',async ctx=>{
  const {$,document,key,filter,box,copies,downloads,items}=await setup(ctx,'ru-RU');
  assert.equal(document.documentElement.lang,'ru');
  assert.equal(document.querySelector('[data-filter=history]').textContent,'История');
  assert.ok(key('KeyG','п',{altKey:true}));
  assert.equal($('history-project').value,'p:');
  assert.ok(key('KeyT','е',{altKey:true}));
  assert.equal($('history-type').value,'image');
  $('reset-history').click();
  filter('history-project','p:ВТБ');
  for(const opts of [{isComposing:true},{keyCode:229},{repeat:true},{shiftKey:true},{metaKey:true},{ctrlKey:true},{getModifierState:()=>true}])
    assert.equal(key('KeyC','с',{altKey:true,...opts}),false);
  assert.equal(copies.length,0);
  key('KeyC','с',{altKey:true});await settle();
  assert.ok($('status').querySelector('.wc-copy-check path'));
  key('KeyD','в',{altKey:true});await settle();
  assert.equal($('status').querySelector('.wc-copy-check'),null);
  key('KeyI','ш',{altKey:true});
  assert.ok(box.open && document.activeElement===$('light-copy'));
  assert.equal($('light-index').textContent,'1/1');
  assert.equal($('light-pills').querySelectorAll('.tag').length,2);
  assert.equal($('light-pills').querySelector('.project').textContent,'ВТБ');
  assert.equal(key('KeyC','с',{ctrlKey:true}),false);
  assert.equal(key('KeyC','с',{keyCode:229}),false);
  assert.equal(key('ArrowRight','ArrowRight',{repeat:true}),false);
  key('KeyC','с');await settle();
  assert.match($('light-status').textContent,/Скопировано/);
  assert.ok($('light-status').querySelector('.wc-copy-check path'));
  key('KeyD','в');await settle();
  key('KeyD','в',{repeat:true});await settle();
  assert.deepEqual(copies,[items[1].content,items[1].content]);
  assert.deepEqual(downloads,copies);
  key('Escape','Escape');
  assert.ok(!box.open && document.activeElement===$('query'));
  key('KeyI','ш',{altKey:true});
  assert.equal($('light-status').textContent,'');
  assert.equal($('light-status').title,'');
  assert.equal($('light-status').dataset.kind,undefined);
});

test('Live edits update facets, close a filtered-out item and keep focus on a surviving action',async ctx=>{
  const {$,key,items,filter,changed,box,document}=await setup(ctx);
  filter('history-project','t:#лето');
  key('KeyI','i',{altKey:true});
  changed({clipsRevision:{newValue:4},clips:{newValue:[{...items[0],name:'Spring #spring'},...items.slice(1)]}},'local');
  assert.equal(box.open,false);
  assert.equal($('light-media').childElementCount,0);
  assert.equal($('peek-name').textContent,items[1].name);
  assert.equal(document.activeElement,$('query'));
  assert.equal($('history-project').value,'t:#лето');
  assert.ok([...$('history-project').options].some(o=>o.value==='t:#spring'));
});

test('syncPopupBounds defers chrome-extension bounds clamping and ignores 25x25/100x100 AutoResize bootstrap',async ctx=>{
  const {window,document}=parseHTML(read('popup.html'));
  const root=document.documentElement;
  const timers=[];
  let nextId=1;
  const fakeSetTimeout=(fn,ms)=>{const id=nextId++;timers.push({id,fn,ms,cleared:false});return id;};
  const fakeClearTimeout=id=>{const t=timers.find(x=>x.id===id);if(t)t.cleared=true;};
  let innerW=25,innerH=25,scrollH=506;
  Object.defineProperty(window,'location',{value:{protocol:'chrome-extension:'},configurable:true});
  Object.defineProperty(window,'innerWidth',{get:()=>innerW,configurable:true});
  Object.defineProperty(window,'innerHeight',{get:()=>innerH,configurable:true});
  Object.defineProperty(root,'scrollHeight',{get:()=>scrollH,configurable:true});
  const proto=window.HTMLElement.prototype;
  proto.focus=()=>{};proto.scrollIntoView=()=>{};
  const chrome={
    runtime:{sendMessage:async()=>({success:true})},
    storage:{local:{get:async()=>({clips:[],clipsRevision:0,settings:{themeMode:'dark'}})},onChanged:{addListener(){},removeListener(){}}}
  };
  const page=vm.createContext({window,document,navigator:{language:'en'},chrome,clearTimeout:fakeClearTimeout,setTimeout:fakeSetTimeout,
    WeavyTransfer:{write:async()=>{},downloadConfigured:async()=>'x.txt'}});
  for(const file of ['appearance.js','factory.js','clips.js','ui.js','popup.js'])vm.runInContext(read(file),page,{filename:file});
  await settle();
  ctx.after(()=>window.dispatchEvent(new window.Event('pagehide')));

  // Frame 0 on chrome-extension: bounds timer is scheduled at ~160ms; no premature narrowing or compact height.
  const boundsJob=timers.find(t=>t.ms===160);
  assert.ok(boundsJob,'160ms bounds settle timer scheduled on chrome-extension:');
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);

  // Early resize while AutoResize timer is still pending must be ignored.
  innerW=320;innerH=430;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);

  // Even after timer fires at 25x25 or 100x100, width/height stay uncompressed.
  innerW=25;innerH=25;
  boundsJob.fn();
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);
  innerW=100;innerH=100;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);

  // Expanded natural desktop size (384x506, scrollHeight 506) does not trigger compact height.
  innerW=384;innerH=506;scrollH=506;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);

  // Constrained narrow + short viewport (320x430 with 506px content) activates bounds adaptation cleanly.
  innerW=320;innerH=430;scrollH=506;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'320px');
  assert.equal(root.hasAttribute('data-popup-w-360'),true);
  assert.equal(root.hasAttribute('data-popup-w-340'),true);
  assert.equal(root.hasAttribute('data-popup-w-302'),false);
  assert.equal(root.hasAttribute('data-popup-compact-h'),true);
  assert.equal(root.style.getPropertyValue('--popup-h'),'430px');

  // Expanding back to 384x580 clears all compact overrides.
  innerW=384;innerH=580;scrollH=506;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-w-340'),false);
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);
  assert.equal(root.style.getPropertyValue('--popup-h'),'');

  // pagehide tears down resize listener so later events do nothing.
  window.dispatchEvent(new window.Event('pagehide'));
  innerW=320;innerH=430;
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(root.style.getPropertyValue('--popup-w'),'');
  assert.equal(root.hasAttribute('data-popup-compact-h'),false);
});
