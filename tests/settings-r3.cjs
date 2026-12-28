const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { parseHTML } = require('linkedom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const settle = () => new Promise(resolve => setImmediate(resolve));

function page(initialText = '') {
  const { document, window } = parseHTML(read('options.html'));
  const proto = window.HTMLElement.prototype;
  proto.showModal = function(){ this.setAttribute('open',''); };
  proto.close = function(){ this.removeAttribute('open'); };
  proto.select = function(){};
  proto.scrollIntoView = function(){};
  proto.setRangeText = function(text, start, end){
    this.value = this.value.slice(0,start) + text + this.value.slice(end);
    this.selectionStart = this.selectionEnd = start + text.length;
  };
  Object.defineProperty(window.HTMLSelectElement.prototype,'value',{
    get(){return this._value ?? '';},set(value){this._value=String(value);},configurable:true
  });
  const queued = [];
  let onChanged;
  const chrome = {
    storage:{onChanged:{addListener(cb){onChanged=cb;}}},
    runtime:{
      sendMessage(msg) {
        if (msg.action==='initializeDefaults') return new Promise(()=>{});
        queued.push(structuredClone(msg));
        return Promise.resolve({success:true,revision:1});
      }
    }
  };
  const clipboard = {readText:async()=>initialText,writeText:async text=>{clipboard.text=text;}};
  const context = vm.createContext({
    document,window,chrome,console,navigator:{clipboard},matchMedia:()=>({matches:false}),
    requestAnimationFrame:()=>1,clearTimeout(){},setTimeout(){},URL,Blob,innerWidth:390,innerHeight:650
  });
  const run = script => vm.runInContext(script,context);
  for (const script of document.querySelectorAll('script[src]')) run(read(script.getAttribute('src')));
  run('settingsSnapshot={...state.settings};renderSettings();attachListeners()');
  const get = id=>document.getElementById(id);
  const input = (id,text) => {const e=get(id);e.value=text;e.dispatchEvent(new window.Event('input'));};
  return {context,get,document,run,queued,input,clipboard,window,external(settings){onChanged({settings:{newValue:settings}},'local');}};
}

test('command search keeps text editing local, including IME, and protects nonempty queries from Alt+Delete',()=>{
  const p=page();
  const key=(el,code,props={})=>{
    const event=Object.assign(new p.window.Event('keydown',{bubbles:true,cancelable:true}),{code,key:'л',...props});
    el.dispatchEvent(event);
    return !!event.defaultPrevented;
  };
  assert.equal(key(p.document.querySelector('input'),'KeyK',{altKey:true}),false);
  p.run('state.clips=[{id:"a",name:"Clip",type:"text",content:"hello"}]');
  assert.ok(key(p.document,'KeyK',{altKey:true}));
  const query=p.get('wc-command-query');
  query.value='Clip';
  for(const opts of [{repeat:true},{keyCode:229},{isComposing:true}])assert.equal(key(query,'Enter',opts),false);
  assert.equal(key(query,'Delete',{altKey:true}),false);
  assert.equal(key(query,'Backspace',{altKey:true}),false);
  assert.equal(p.run('state.clips.length'),1);
  assert.ok(key(query,'KeyK',{altKey:true}));
  assert.equal(p.get('wc-command-palette'),null);
});

test('literal groups named all and __ungrouped__ remain distinct from filter commands',()=>{
  const p=page();
  p.run('state.clips=["all","__ungrouped__",":all",""].map((group,i)=>({id:String(i),name:"Clip "+i,type:"text",content:"x",group})); updateGroupControls()');
  const select=p.get('clips-group-filter');
  const opts=[...select.querySelectorAll('option')];
  assert.equal(new Set(opts.map(o=>o.value)).size,5);
  for(const [name,id] of [['all','0'],['__ungrouped__','1'],[':all','2'],['Ungrouped','3']]){
    const option=opts.find(o=>o.textContent===name);
    p.context.filterChoice=option.value;
    assert.deepEqual([...p.run('state.groupFilter=filterChoice;getFilteredClips().map(c=>c.id)')],[id]);
  }
  p.run('openQuickFind()');
  const group=p.get('wc-command-group');
  group.value=opts.find(o=>o.textContent==='all').value;
  group.dispatchEvent(new p.window.Event('change'));
  assert.equal(p.document.querySelectorAll('#wc-command-results [role=option]').length,1);
  assert.match(p.get('wc-command-results').textContent,/Clip 0/);
  assert.equal(p.run('state.clips[0].group'),'all');
});

test('Import previews the clipboard with no writes and applies checked changes including 0 and false',async()=>{
  const p=page(JSON.stringify({product:'WeavyClips',scope:'settings',schemaVersion:1,
    values:{dockBlur:0,toolbarPopup:false,borderRadius:20,unknownSecret:'SENTINEL'}}));
  p.get('paste-settings-btn').click();
  await settle();
  assert.ok(!p.get('wc-snap-textarea').value.includes('SENTINEL'));
  assert.equal(p.queued.length,0);
  assert.equal(p.get('wc-snap-sample').hidden,false);
  const r=p.document.querySelector('[data-include="borderRadius"]');
  r.checked=false;
  r.dispatchEvent(new p.window.Event('change'));
  await p.get('wc-snap-copy').onclick();
  const values=JSON.parse(p.clipboard.text).values;
  assert.deepEqual(values,{dockBlur:0,toolbarPopup:false});
  await p.get('wc-snap-apply').onclick();
  assert.deepEqual(p.queued,[{action:'patchSettings',patch:values,ifRevision:0}]);
  assert.equal(p.get('wc-snapshot-dialog'),null);
});

test('Clipboard access never displays unrelated text and cannot overwrite a newer manual draft',async()=>{
  const p=page('SENTINEL');
  p.get('paste-settings-btn').click();await settle();
  assert.equal(p.get('wc-snap-textarea').value,'');
  assert.equal(p.get('wc-snap-apply').disabled,true);
  assert.ok(!p.get('wc-snapshot-dialog').textContent.includes('SENTINEL'));
  let resolve;
  p.clipboard.readText=()=>new Promise(done=>{resolve=done;});
  p.get('wc-snap-read-clip').click();
  p.input('wc-snap-textarea','{"dockBlur":13}');
  resolve('{"dockBlur":15}');
  await settle();
  assert.equal(p.get('wc-snap-textarea').value,'{"dockBlur":13}');
});

test('Mixed-invalid fields and non-appearance imports cannot silently apply a subset',async()=>{
  const p=page();
  p.get('paste-appearance-btn').click();
  for (const text of ['{"dockBlur":10,"filenameTemplate":"../{name}"}','{"toolbarPopup":false}', '{"product":"Other","dockBlur":0}']) {
    p.input('wc-snap-textarea',text);
    assert.equal(p.get('wc-snap-apply').disabled,true);
    assert.equal(p.get('wc-snap-sample').hidden,true);
  }
  assert.equal(p.queued.length,0);
});

test('Review is revision-bound and failed writes stay in the import dialog',async()=>{
  const p=page('{"dockBlur":7}');
  p.get('paste-settings-btn').click();
  await settle();
  p.external({settingsSchemaVersion:8,dockBlur:6,_revision:4});
  const apply=p.get('wc-snap-apply');
  await apply.onclick();
  assert.match(p.get('wc-snap-status').textContent,/changed/i);
  assert.equal(p.queued.length,0);
  p.context.chrome.runtime.sendMessage=async msg=>{
    assert.equal(msg.ifRevision,4);
    return {success:false,error:'Storage unavailable'};
  };
  await apply.onclick();
  assert.equal(p.get('wc-snap-status').textContent,'Storage unavailable');
  assert.equal(p.run('state.settings.dockBlur'),6);
  assert.equal(JSON.parse(p.get('wc-snap-textarea').value).values.dockBlur,7);
  assert.equal(apply.disabled,false);
});

test('Template chips replace the selection, reflect active tokens and keep sample data local',async()=>{
  const p=page();
  const field=p.get('filename-template');
  field.selectionStart=0;field.selectionEnd=6;
  const chip=p.document.querySelector('[data-token=project]');
  chip.click();await settle();
  assert.equal(field.value,'{project}');
  assert.ok(chip.classList.contains('used'));
  assert.equal(p.get('filename-summary').textContent,'{project}');
  p.input('sample-project','Мозаика');
  assert.equal(p.get('filename-graph').textContent,'Мозаика.json');
  p.input('sample-name','SENTINEL');
  assert.equal(p.queued.length,1);
  await p.get('copy-settings-btn').onclick();
  assert.ok(p.document.querySelector('.toast .wc-copy-check path'));
  p.run("notify('Copy failed')");
  assert.equal(p.document.querySelector('.wc-copy-check'),null);
  assert.doesNotMatch(p.clipboard.text,/Мозаика|SENTINEL/);
});

test('portable settings keep zero and false, exclude paths and unrelated fields, and legacy clips keep empty strings',async()=>{
  const p=page();
  p.run('Object.assign(state.settings,{dockBlur:0,quickPasteEnabled:false,filenameTemplate:"private/path/file",token:"PRIVATE",dockLeft:"120px",_revision:71})');
  await p.get('copy-settings-btn').onclick();
  assert.doesNotMatch(p.clipboard.text,/PRIVATE|private|dockLeft|_revision|token/);
  const D=p.context.WeavyDefaults;
  const parsed=D.parseSnapshot(p.clipboard.text);
  assert.equal(parsed.values.dockBlur,0);
  assert.equal(parsed.values.quickPasteEnabled,false);
  assert.equal(parsed.values.filenameTemplate,'{name}');
  const legacy=p.context.WeavyClips.validateBackup({clips:[{id:'empty',content:'',type:'text',icon:'',group:'',pinned:false}]});
  const clip=legacy.clips[0];
  assert.deepEqual([clip.content,clip.icon,clip.group,clip.pinned],['','','',false]);
});

test('new clip keeps a newer edit, ignores late reads and drops completions after close',async()=>{
  const p=page(),requests=[];
  p.clipboard.readText=()=>new Promise((resolve,reject)=>requests.push({resolve,reject}));
  p.get('new-clip-btn').click();
  const paste=p.get('wc-new-clip-paste'),field=p.get('wc-new-clip-content'),status=p.get('wc-new-clip-status');
  const early=paste.onclick();
  p.input(field.id,'draft');
  requests.shift().resolve('older');
  await early;
  assert.equal(field.value,'draft');
  const first=paste.onclick(),second=paste.onclick();
  requests[1].resolve('latest');await second;
  requests[0].reject(Error('blocked'));await first;
  assert.equal(field.value,'latest');assert.equal(status.dataset.error,'false');
  const last=paste.onclick();p.get('wc-new-clip-cancel').click();
  requests.at(-1).resolve('too late');await last;
  assert.equal(field.value,'latest');assert.equal(p.queued.length,0);
});

test('closing settings hands the last change to the worker exactly once even if the earlier response arrives',async()=>{
  const p=page(),writes=[];let release;
  p.context.cancelAnimationFrame=()=>{};
  p.context.chrome.runtime.sendMessage=msg=>{
    writes.push(msg.patch.dockBlur);
    if(writes.length===1)return new Promise(done=>{release=done;});
    return Promise.resolve({success:true,revision:2});
  };
  p.input('dock-blur','10');p.input('dock-blur','0');
  p.window.dispatchEvent(new p.window.Event('pagehide'));
  assert.deepEqual(writes,[10,0]);
  release({success:true,revision:1});await settle();
  assert.deepEqual(writes,[10,0]);
});

test('factory defaults requested during file reading are applied after that import',async()=>{
  const p=page();let release;
  p.context.confirm=()=>true;
  p.context.file={text:()=>new Promise(done=>{release=done;})};
  const first=p.run('WeavyBackup.importFile(file)'),second=p.run('applyBundledDefaults()');
  await settle();
  assert.equal(p.queued.length,0);
  release(JSON.stringify({clips:[],settings:{dockBlur:12}}));
  await Promise.all([first,second]);
  assert.deepEqual(p.queued.map(m=>m.action),['importBackup','applyFactoryDefaults']);
});

test('factory defaults and reset of open docks wait for queued slider writes, including the final frame',async()=>{
  for(const [fn,action] of [['applyBundledDefaults','applyFactoryDefaults'],['resetOpenWeavyDocks','applyDefaultDockAll']]){
    const p=page(),order=[];let release;
    p.context.confirm=()=>true;
    p.context.chrome.runtime.sendMessage=(msg,cb)=>{
      order.push(msg.patch?.dockBlur??msg.action);
      if(order.length===1)return new Promise(done=>{release=done;});
      cb?.({success:true,tabs:1});return Promise.resolve({success:true,revision:2});
    };
    p.input('dock-blur','10');p.input('dock-blur','0');
    const pending=p.run(fn+'()');await settle();
    assert.deepEqual(order,[10]);release({success:true,revision:1});await pending;
    assert.deepEqual(order,[10,0,action]);
  }
});

test('current dock left position round-trips through the center default without adding half its width',async()=>{
  const p=page();
  p.run('messageWeavy=async()=>({rect:{left:430,top:720,width:300,height:50},viewport:{width:1000,height:800}})');
  await p.run('useCurrentAsDefault()');
  assert.equal(p.run('state.settings.defaultDockHorizontalOffset'),-70);
  assert.equal(p.run('state.settings.defaultDockVerticalOffset'),30);
});

test('remote settings arriving before our older acknowledgement win over its in-flight patch',async()=>{
  const p=page();let release;
  p.context.chrome.runtime.sendMessage=()=>new Promise(done=>{release=done;});
  p.input('dock-blur','10');
  p.external({...p.run('state.settings'),dockBlur:0,_revision:3});
  release({success:true,revision:2});
  await p.run('drainSettings()');
  assert.equal(p.run('state.settings.dockBlur'),0);
  assert.equal(p.get('dock-blur-num').value,'0');
});

test('focus and Enter on a rounded shadow percentage do not rewrite the exact setting',()=>{
  const p=page();
  p.run("state.settings.dockShadow=41;syncSliderControl('dockShadow',true)");
  const field=p.get('dock-shadow-num');
  assert.equal(field.value,'85');
  field.dispatchEvent(new p.window.Event('blur'));
  field.dispatchEvent(Object.assign(new p.window.Event('keydown'),{code:'Enter'}));
  assert.equal(p.run('state.settings.dockShadow'),41);
  assert.equal(p.queued.length,0);
  p.input('dock-shadow-num','50');
  assert.equal(p.run('state.settings.dockShadow'),24);
});

test('confirmation of unchanged HSL values preserves the picked RGB color',()=>{
  const p=page();
  p.document.querySelector('[data-color-trigger="accentColor"]').click();
  const pop=p.get('wc-color-popover'),field=pop.querySelector('.color-popover-input');
  pop.querySelector('[data-swatch="#3b82f6"]').click();
  const hsl=pop.querySelector('input[value="hsl"]');hsl.checked=true;
  hsl.dispatchEvent(new p.window.Event('change'));
  assert.match(field.value,/^hsl/);
  field.dispatchEvent(Object.assign(new p.window.Event('keydown'),{code:'Enter'}));
  assert.equal(p.run('state.settings.accentColor'),'#3b82f6');
  field.value='hsl(0, 100%, 50%)';
  field.dispatchEvent(Object.assign(new p.window.Event('keydown'),{code:'Enter'}));
  assert.equal(p.run('state.settings.accentColor'),'#ff0000');
  pop.querySelector('[data-pop-close]').click();
});

test('hue resets on double-click, dragging ignores other pointers and releases on blur or lost capture',()=>{
  const p=page();
  p.window.HTMLElement.prototype.getBoundingClientRect=()=>({left:0,top:0,right:100,bottom:100,width:100,height:100});
  p.document.querySelector('[data-color-trigger="accentColor"]').click();
  const pop=p.get('wc-color-popover'), pad=pop.querySelector('.color-sv-pad');
  const hue=pop.querySelector('.color-hue-slider');
  const pointer=(el,type,id,x)=>el.dispatchEvent(Object.assign(new p.window.Event(type),{pointerId:id,clientX:x,clientY:0,button:0}));
  pop.querySelector('[data-swatch="#3b82f6"]').click();
  hue.dispatchEvent(new p.window.Event('dblclick'));
  assert.equal(p.run('state.settings.accentColor'),'#ffffff');
  for(const [target,reason] of [[p.window,'blur'],[pad,'lostpointercapture'],[p.document,'pointercancel']]){
    pointer(pad,'pointerdown',1,20);
    pointer(p.document,'pointermove',2,45);
    assert.equal(pad.getAttribute('aria-valuenow'),'20');
    pointer(p.document,'pointerup',2,45);
    pointer(p.document,'pointermove',1,80);
    assert.equal(pad.getAttribute('aria-valuenow'),'80');
    pointer(target,reason,1,80);
    pointer(p.document,'pointermove',1,45);
    assert.equal(pad.getAttribute('aria-valuenow'),'80');
  }
  pop.querySelector('[data-pop-close]').click();
});

test('Color popover keeps Hue on neutral defaults, s=0 drag, and unrelated storage syncs, while Reset restores Hue',async()=>{
  const p=page();
  const proto=p.window.HTMLElement.prototype;
  proto.getBoundingClientRect=()=>({left:20,top:20,right:120,bottom:120,width:100,height:100});
  const trigger=p.document.querySelector('[data-color-trigger="accentColor"]');
  trigger.click();
  const pop=p.get('wc-color-popover');
  assert.ok(pop);
  const hue=pop.querySelector('.color-hue-slider');
  const pad=pop.querySelector('.color-sv-pad');
  // 1. Default neutral #ffffff: dragging Hue to 220 must NOT snap back to 0.
  hue.value='220';
  hue.dispatchEvent(new p.window.Event('input',{bubbles:true}));
  assert.equal(hue.value,'220');
  assert.equal(pad.style.backgroundColor,'#0055ff');
  // 2. Unrelated external storage sync (force=false, same accentColor) preserves Hue.
  p.external({...p.run('state.settings'),dockBlur:9});
  assert.equal(hue.value,'220');
  // 3. Pick blue swatch (#3b82f6 -> hue 217), move SV to s=0 via keyboard -> Hue stays 217.
  pop.querySelector('[data-swatch="#3b82f6"]').click();
  assert.equal(hue.value,'217');
  for (let i=0;i<10;i++) {
    const ev=new p.window.Event('keydown',{bubbles:true,cancelable:true});
    ev.key='ArrowLeft';ev.shiftKey=true;
    pad.dispatchEvent(ev);
  }
  assert.equal(hue.value,'217');
  // 4. Explicit Reset (force=true) resets Hue to default (0 for #ffffff).
  pop.querySelector('[data-pop-reset]').click();
  assert.equal(hue.value,'0');
  assert.equal(p.run('state.settings.accentColor'),'#ffffff');
  pop.querySelector('[data-pop-close]').click();
});

test('WeavyAppearance.contrastRatio passes all chromatic QUICK_SWATCHES and blocks low-contrast accents',()=>{
  const p=page();
  const A=p.context.WeavyAppearance;
  const chromatic=['#e23445','#f59e0b','#22c55e','#3b82f6','#6366f1','#a855f7','#ec4899','#14b8a6'];
  for (const hex of chromatic) {
    assert.ok(A.contrastRatio(hex,'#2b2b2b')>=2,`${hex} on #2b2b2b must pass >= 2`);
    assert.ok(A.contrastRatio(hex,'#ffffff')>=2,`${hex} on #ffffff must pass >= 2`);
  }
  assert.ok(A.contrastRatio('#b5b5b5','#ffffff')>=2,'#b5b5b5 on #ffffff stays >= 2');
  assert.ok(A.contrastRatio('#800000','#2b2b2b')<2,'low-contrast #800000 on #2b2b2b must fall back');
  assert.ok(A.contrastRatio('#e5e5e5','#ffffff')<2,'low-contrast #e5e5e5 on #ffffff must fall back');
  assert.ok(A.contrastRatio('#525252','#2b2b2b')<2,'low-contrast #525252 on #2b2b2b must fall back');
  assert.ok(Number.isFinite(A.contrastRatio('#fff','rgb(43, 43, 43)')));
  assert.ok(Number.isFinite(A.contrastRatio('not-a-color','#2b2b2b')));
});
