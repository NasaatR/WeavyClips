'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parseHTML}=require('linkedom');
const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');

class Item {
  constructor(values){this.parts=values;this.types=Object.keys(values);}
  async getType(type){return this.parts[type];}
}
const textItem=s=>new Item({'text/plain':new Blob([s],{type:'text/plain'})});
function fixture(parts={}){
  const c=vm.createContext({Blob,File,atob,ClipboardItem:Item,queueMicrotask,navigator:{clipboard:{}},...parts});
  for(const name of ['appearance.js','factory.js','clips.js','backup.js','transfer.js','ui.js'])
    vm.runInContext(read(name),c,{filename:name});
  return c;
}
function gray(hex){assert.match(hex,/^#[a-f0-9]{6}$/i);assert.equal(new Set(hex.slice(1).match(/../g)).size,1,hex);}
test('manifest, options, popup and module order agree with the release',()=>{
  const m=JSON.parse(read('manifest.json'));
  assert.equal(m.version,'2.12.0');
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.host_permissions,['*://app.weavy.ai/*']);
  assert.deepEqual(m.content_scripts[0].matches,m.host_permissions);
  assert.equal(m.action.default_popup,'popup.html');
  assert.equal(m.version,JSON.parse(read('package.json')).version);
  assert.equal(m.version,JSON.parse(read('package-lock.json')).packages[''].version);
  const scripts=[m.content_scripts[0].js];
  for(const f of [m.action.default_popup,m.options_page]){
    const {document}=parseHTML(read(f));
    scripts.push([...document.querySelectorAll('script')].map(s=>s.getAttribute('src')));
  }
  for(const files of scripts){
    for(const f of files){assert.ok(f && fs.existsSync(path.join(root,f)),f);}
    assert.ok(files.indexOf('transfer.js')>files.indexOf('clips.js') && files.indexOf('transfer.js')<files.length-1);
  }
});
test('no forced icon grayscale, no left edge strips, and neutral default themes',()=>{
  for(const file of fs.readdirSync(root).filter(n=>n.endsWith('.css'))){
    let css=read(file).replace(/\/\*[\s\S]*?\*\//g,'');
    assert.doesNotMatch(css,/[^{}]*(?:thumbnail|lightbox|#peek|preview-img|inspector-image|\bimg\b|\.wc-glyph|\.icon-option|\.clip-icon-btn)[^{}]*\{[^}]*filter\s*:[^}]*grayscale/i);
    if(['content.css','popup.css','options.css'].includes(file)){
      css=css.replace(/([^{}]+)\{([^{}]*)\}/g,(rule,selector,body)=>{
        if(file==='popup.css' && selector.trim()==='.row .square[data-act=pin],.pin-spark')
          return selector+'{'+body.replace(/color:\s*#F5B82E\b/,'color:currentColor')+'}';
        if(!/data-wc-status|\.status\b|\.toast\b|#status\b|\.color-hue-slider\b/.test(selector))return rule;
        return selector+'{'+body.replace(/--wc-status\s*:\s*#(?:4cb4ff|22c786|e8ab35|f05b61)\b/gi,'--wc-status:currentColor').replace(/background-image\s*:[^;]+;?/gi,'')+'}';
      });
    }
    for(const [,hex] of css.matchAll(/#([\da-f]{8}|[\da-f]{6}|[\da-f]{4}|[\da-f]{3})(?![\w-])/gi)){
      gray('#'+(hex.length<=4?hex.slice(0,3).replace(/./g,x=>x+x):hex.slice(0,6)));
    }
    for(const [,r,g,b] of css.matchAll(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/gi))assert.ok(r===g&&g===b,file);
    assert.doesNotMatch(css,/border-(?:left|inline-start)\b/i);
  }
});
test('icons scale in place, the favorite star is gold, pills and drop targets have neutral surfaces',()=>{
  const popup=read('popup.css'),content=read('content.css'),ui=read('ui.css');
  for(const name of ['appearance.css','content.css','options.css','ui.css','popup.css']){
    const css=read(name).replace(/\/\*[\s\S]*?\*\//g,'');
    assert.doesNotMatch(css,/[^{}]*:hover[^{}]*\{[^{}]*(?:translate[XY]?\(|rotate\(|\b(?:translate|rotate):)/i,name);
    assert.match(css,/:hover[^{}]*\{[^{}]*scale\(1\.(?:0[6-9]|1[0-2]?)\)/,name);
    assert.doesNotMatch(css,/font(?:-size)?:\s*(?:\d{3}\s+)?(?:9|10|11)px/i,name);
  }
  assert.match(popup,/\.row \.square\[data-act=pin\],\.pin-spark\s*\{[^}]*color:\s*#F5B82E/);
  assert.match(popup,/\.square\[data-act=pin\]\s*\{[^}]*border-radius:50%/);
  assert.match(popup,/\.square svg(?:,[^{}]+)?\s*\{[^}]*transform-origin:center/);
  assert.doesNotMatch(popup+ui,/(?:background|box-shadow|border(?:-color)?):[^;{}]*var\(--(?:project|pill)\)/);
  assert.doesNotMatch(content,/\.wc-drop-(?:before|after)[^{]*\{[^}]*inset 0 -?[1-9]\d*px/);
  assert.match(content,/\.wc-drop-before[^{}]*::after\s*\{[^}]*content:/);
  for (const file of ['options.html','help.html'])assert.match(read(file),/Made by Nasaat/);
});
test('select controls share an inset chevron and copy feedback reserves space without moving controls',()=>{
  const ui=read('ui.css'),popup=read('popup.css');
  for(const file of ['options.html','popup.html']){
    const {document}=parseHTML(read(file));
    assert.ok(document.querySelector('link[href="ui.css"]'));
    for (const select of document.querySelectorAll('select'))assert.ok(select.matches('select.wc-select'),select.id);
  }
  assert.match(ui,/#wc-library-panel \.wc-lib-group-filter[^{]+#wc-command-palette \.wc-palette-group[^{]+select\.wc-select[^{]*\{[^}]*padding-inline:\s*9px 28px/);
  assert.match(ui,/@media\s*\(forced-colors:\s*active\)[^@]+appearance:auto/);
  assert.match(ui,/\.wc-copy-check path\s*\{[^}]*stroke-dasharray:1/);
  assert.match(ui,/@keyframes wc-check[^@]+stroke-dashoffset:1/);
  assert.match(popup,/#status,#light-status\s*\{[^}]*height:/);
  assert.doesNotMatch(popup,/#light-status:empty\s*\{display:none/);
  assert.doesNotMatch(read('options.css'),/dialog .toast\s*\{position:sticky/);
  assert.match(read('options.css'),/\.toast:not\(:has\(button\)\)\s*\{\s*pointer-events:\s*none/);
  assert.doesNotMatch(read('content.css'),/#wc-command-palette #wc-toast\s*\{position:static/);
});
test('light/dark/system themes stay neutral while Custom mode preserves full RGB/HSL/HEX colors',()=>{
  const {WeavyAppearance:A}=fixture();
  const raw=Object.fromEntries(A.COLOR_KEYS.map((k,i)=>[k,['#f00','hsl(256, 91%, 75%)','rgb(20 124 201)'][i%3]]));
  for (const mode of ['light','dark','system']){
    const s=A.resolve({...raw,themeMode:mode});
    for(const k of A.COLOR_KEYS)gray(s[k]);
  }
  const custom=A.resolve({...raw,themeMode:'custom'});
  assert.equal(custom[A.COLOR_KEYS[0]],'#ff0000');
  assert.equal(custom[A.COLOR_KEYS[2]],'#147cc9');
});
test('system theme resolves live and the media listener detaches',()=>{
  const media={matches:false,addEventListener(_,f){this.fn=f},removeEventListener(_,f){if(f===this.fn)this.fn=null}};
  const {WeavyAppearance:A}=fixture({matchMedia:()=>media});
  const system=()=>A.resolve({themeMode:'system'}).bgColor;
  assert.equal(system(),A.resolve({themeMode:'light'}).bgColor);
  let dark;
  const stop=A.watchTheme(()=>dark=system());
  media.matches=true;media.fn();assert.equal(dark,A.resolve({themeMode:'dark'}).bgColor);stop();assert.equal(media.fn,null);
});
test('old profiles retain direct toolbar behavior, installs receive a popup',()=>{
  const {WeavyDefaults:D}=fixture();
  assert.equal(D.migrateSettings(JSON.parse(read('default-backup.json')).settings).settings.toolbarPopup,true);
  for(const mode of [undefined,'sidePanel','tab']){
    const raw=mode?{settingsOpenMode:mode}:{};
    const s=D.migrateSettings(raw).settings;
    assert.equal(s.toolbarPopup,false);assert.equal(s.settingsOpenMode,mode||'tab');
  }
});
test('appearance snapshots cannot modify paste method or absolute position',()=>{
  const {WeavyDefaults:D}=fixture();
  const s=D.parseSnapshot({scope:'appearance',values:{dockShadow:'50',themeMode:'dark',pasteMethod:'debugger_ctrlv',dockLeft:'10px'},units:{dockShadow:'%'}});
  assert.equal(s.values.dockShadow,24);assert.equal(s.values.themeMode,'dark');assert.equal(s.values.pasteMethod,undefined);assert.equal(s.values.dockLeft,undefined);
  assert.throws(()=>D.parseSnapshot({scope:'appearance',pasteMethod:'debugger_ctrlv'}));
});
test('invalid scopes, units, non-scalars, non-finite numbers and oversized snapshots fail',()=>{
  const {WeavyDefaults:D}=fixture();
  for(const input of [{product:'other',themeMode:'light'},{scope:'all',values:{dockBlur:1}},{values:{dockBlur:10},units:{dockBlur:'deg'}},{values:{dockShadow:-1},units:{dockShadow:'%'}},{dockBlur:[]},{dockBlur:'1e500'},{toolbarPopup:'false'},' '.repeat(262145)]){
    assert.throws(()=>D.parseSnapshot(input));
  }
});
test('portable settings preserve numeric overflow beyond slider rails and signed offsets',()=>{
  const {WeavyDefaults:D}=fixture();
  const values={dockOpacity:160,dockBorderOpacity:230,dockButtonSize:1400,dockMaxWidth:99999,dockBlur:91.25,dockShadowDirection:-720.5,defaultDockHorizontalOffset:-9999,themeMode:'system'};
  const s=D.parseSnapshot(JSON.stringify(D.createSnapshot({settings:values,scope:'settings'}))).values;
  for(const [k,v] of Object.entries(values))assert.equal(s[k],v,k);
});
test('RU/EN shortcuts exclude AltGr, composition, repeats, handled keys and mixed modifiers',()=>{
  const {WeavyUI:U}=fixture();
  const event={altKey:true,code:'KeyK',key:'л'};
  assert.ok(U.alt(event));
  for(const key of ['shiftKey','isComposing','repeat','ctrlKey','metaKey','defaultPrevented'])assert.equal(U.alt({...event,[key]:true}),false);
  assert.equal(U.alt({...event,getModifierState:key=>key==='AltGraph'}),false);
});
test('stale intersection callbacks and queued virtual renders cannot revive a disposed list',()=>{
  const {document}=parseHTML('<html><body><main></main></body></html>');
  const root=document.querySelector('main');
  const obs=[];let canceled=0;
  class Observer{constructor(cb){this.cb=cb;obs.push(this)}observe(){}disconnect(){this.off=true}unobserve(){}}
  const {WeavyUI:U}=fixture({document,IntersectionObserver:Observer,ResizeObserver:Observer,
    requestAnimationFrame:()=>3,cancelAnimationFrame:n=>{canceled=n}});
  let reads=0;
  const v=new U.VirtualList(root,{render:()=>'<img data-clip-image="i">',image:()=>{reads++;return 'data:image/png;base64,QQ=='}});
  v.set([{}]);const img=root.querySelector('img');
  v.onScroll();v.destroy();v.destroy();
  assert.equal(canceled,3);assert.equal(v.items.length,0);assert.ok(obs.every(o=>o.off));
  obs.at(-1).cb([{target:img,isIntersecting:true}]);obs[0].cb();assert.equal(reads,0);assert.equal(v.frame,0);
});
test('clipboard reads prefer supported image bytes over HTML and plain text',async()=>{
  class Reader{async readAsDataURL(blob){this.result='data:'+blob.type+';base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload()}}
  const c=fixture({FileReader:Reader});
  c.navigator.clipboard.read=async()=>[new Item({'text/html':new Blob(['<b>html</b>']),'text/plain':new Blob(['caption']),'image/png':new Blob(['png'])})];
  assert.equal((await c.WeavyTransfer.read()).content,'data:image/png;base64,cG5n');
});
test('rich clipboard failures fall through to usable JSON, including web custom JSON',async()=>{
  const c=fixture();
  const json=' { "nodes": [1] }\n';
  c.navigator.clipboard.read=async()=>[{types:['image/png','web application/json'],async getType(type){if(type==='image/png')throw Error('denied');return new Blob([json])}}];
  const value=await c.WeavyTransfer.read();assert.equal(value.type,'json');assert.equal(value.content,json);
});
test('plain text fallback keeps whitespace and reports a completely blocked clipboard',async()=>{
  const c=fixture(),api=c.navigator.clipboard;
  api.read=async()=>{throw Error('denied')};api.readText=async()=>'  Привет\n';
  assert.equal((await c.WeavyTransfer.read()).content,'  Привет\n');
  api.readText=api.read;await assert.rejects(c.WeavyTransfer.read(),/blocked/);
});
test('only unavailable or denied foreground writes retry via MV3, never a stale copy, failed encode or debugger paste',async()=>{
  const sent=[];
  const c=fixture({document:{hasFocus:()=>true},chrome:{runtime:{sendMessage:async msg=>{
    sent.push({...msg});return {success:true};
  }}}});
  const T=c.WeavyTransfer,api=c.navigator.clipboard,clip={type:'json',content:' {"n":0}\n',name:'Private name'};
  delete c.navigator.clipboard;
  assert.equal(await T.snapshot(),null);
  await T.write(clip);
  c.navigator.clipboard=api;
  const denied=Object.assign(Error('denied'),{name:'NotAllowedError'});
  api.writeText=async()=>{throw denied;};
  await T.writeText('');
  await assert.rejects(T.write(clip,{allowWorker:false}),/denied/);
  c.document.hasFocus=()=>false;
  await assert.rejects(T.write(clip),/denied/);
  c.document.hasFocus=()=>true;
  let release;
  api.writeText=()=>new Promise((_,reject)=>{release=()=>reject(denied);});
  const stale=T.write(clip);
  api.writeText=async()=>{};
  await T.writeText('new');
  release();await assert.rejects(stale,/denied/);
  await assert.rejects(T.write({type:'image',content:'invalid'}),/image/);
  assert.deepEqual(sent,[{action:'writeClipboard',type:'json',content:clip.content},
    {action:'writeClipboard',type:'text',content:''}]);
  api.write=async()=>{throw denied;};
  await T.write({type:'image',content:'data:image/png;base64,QQ=='});
  assert.deepEqual(sent.at(-1),{action:'writeClipboard',type:'image',content:'data:image/png;base64,QQ=='});
  c.chrome.runtime.sendMessage=async()=>({success:false,error:'Unavailable'});
  api.writeText=async()=>{throw denied;};
  await assert.rejects(T.writeText('blocked'),/Unavailable/);
});
test('a late image conversion cannot overwrite a more recent text copy',async()=>{
  let finish,closed=0;
  const c=fixture({createImageBitmap:async()=>({width:1,height:1,close(){++closed;}}),
    OffscreenCanvas:class{getContext(){return {drawImage(){}}}convertToBlob(){return new Promise(done=>{finish=done;});}}});
  const writes=[];
  c.navigator.clipboard={write:async()=>writes.push('image'),writeText:async text=>writes.push(text)};
  const pending=c.WeavyTransfer.write({type:'image',content:'data:image/jpeg;base64,QQ=='});
  await new Promise(done=>setImmediate(done));
  await c.WeavyTransfer.writeText('later');
  finish(new Blob(['PNG']));
  await assert.rejects(pending,/newer/i);
  assert.deepEqual(writes,['later']);
  assert.equal(closed,1);
});
test('restore preserves rich text only if the temporary clipboard still matches',async()=>{
  const c=fixture(),T=c.WeavyTransfer,api=c.navigator.clipboard;
  let current=[new Item({'text/plain':new Blob(['old']),'text/html':new Blob(['<i>old</i>'])})],writes=0;
  api.read=async()=>current;api.write=async items=>{writes++;current=items};
  const snapshot=await T.snapshot();
  current=[textItem('newer')];
  assert.equal(await T.restore(snapshot,{content:'our paste'}),false);assert.equal(writes,0);
  current=[textItem('our paste')];assert.equal(await T.restore(snapshot,{content:'our paste'}),true);
  assert.equal(await (await current[0].getType('text/html')).text(),'<i>old</i>');
});
test('no restoration of mismatched images, multiple items or unsupported rich formats',async()=>{
  const c=fixture(),T=c.WeavyTransfer,api=c.navigator.clipboard;
  api.write=()=>assert.fail('must not overwrite newer data');
  api.read=async()=>[new Item({'text/rtf':new Blob(['rtf'])})];assert.equal(await T.snapshot(),null);
  api.read=async()=>[textItem('a'),textItem('b')];assert.equal(await T.snapshot(),null);
  api.read=async()=>[new Item({'image/png':new Blob(['ab'])})];
  assert.equal(await T.restore(textItem('old'),new Blob(['ac'])),false);
});
test('JPEG clipboard conversion emits PNG and always releases the decoded bitmap',async()=>{
  let closed=0,fail=false;
  class Canvas{getContext(){return {drawImage(){}}}convertToBlob({type}){if(fail)throw Error('encode');return new Blob(['png'],{type})}}
  const c=fixture({createImageBitmap:async()=>({width:1,height:1,close(){closed++}}),OffscreenCanvas:Canvas});
  let item;c.navigator.clipboard.write=async items=>{item=items[0]};
  const clip={type:'image',content:'data:image/jpeg;base64,SGk='};
  await c.WeavyTransfer.write(clip);assert.equal((await item.getType('image/png')).type,'image/png');
  fail=true;await assert.rejects(c.WeavyTransfer.write(clip),/encode/);assert.equal(closed,2);
});
test('DataTransfer supplies both JSON flavors and preserves the original image as a File',async()=>{
  class Transfer{ constructor(){this.items={add:f=>this.file=f}}setData(k,v){this[k]=v} }
  const {WeavyTransfer:T}=fixture({DataTransfer:Transfer});
  const data=T.transfer({type:'json',content:'{"a":42}'});assert.equal(data['text/plain'],data['application/json']);
  const f=T.transfer({name:'Тест',type:'image',content:'data:image/webp;base64,SGk='}).file;
  assert.equal(f.name,'Тест.webp');assert.equal(f.type,'image/webp');assert.equal(await f.text(),'Hi');
});
test('invalid image headers, remote URLs, broken padding and SVG are rejected before use',()=>{
  const {WeavyTransfer:T,WeavyClips:C}=fixture();
  for(const url of ['https://example.test/a','data:image/png;base64,A','data:image/png;base64,abc==','data:image/png;base64,\n','data:image/svg+xml;base64,YQ==','data:text/html;base64,YQ==']){
    assert.throws(()=>T.decode(url));assert.throws(()=>C.validateBackup({clips:[{id:'sample',type:'image',content:url}]}));
  }
});
test('downloads keep original bytes, Unicode names and exact JSON formatting',async()=>{
  const c=fixture();let blob;
  c.WeavyBackup.downloadBlob=b=>{blob=b};
  assert.equal(c.WeavyTransfer.download({name:'Клип.png',type:'image',content:'data:image/jpeg;base64,AP8A'}),'Клип.jpg');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[0,255,0]);
  const json='{\n   "hello": "мир"\n}';
  assert.equal(c.WeavyTransfer.download({name:'Сцена.json',type:'json',content:json}),'Сцена.json');assert.equal(await blob.text(),json);
});
test('download filenames handle device names, direction markers, emoji and separators',()=>{
  const {WeavyTransfer:T}=fixture();
  assert.equal(T.fileName('CON','txt'),'_CON.txt');assert.equal(T.fileName('  ...  ','txt'),'clip.txt');
  assert.doesNotMatch(T.fileName('../\\X<>|\u202e','txt'),/[/\\<>|\u202e]/);
  assert.equal(T.fileName('📁'.repeat(100),'txt'),'📁'.repeat(60)+'.txt');
});
test('download handles and transient file inputs are released on error, cancel and pagehide',()=>{
  const {document,window}=parseHTML('<html><body></body></html>');
  const events={},revoked=[];let index=0,fail=false;
  const create=document.createElement.bind(document);
  document.createElement=tag=>{const el=create(tag);el.click=()=>{if(fail)throw Error('blocked')};return el};
  const {WeavyBackup:B}=fixture({document,addEventListener:(k,fn)=>events[k]=fn,setTimeout:()=>5,clearTimeout(){},
    URL:{createObjectURL:()=>'blob:'+(++index),revokeObjectURL:u=>revoked.push(u)}});
  B.downloadBlob(new Blob(),'one.txt');assert.equal(document.querySelector('a'),null);
  B.chooseFile();document.querySelector('input').dispatchEvent(new window.Event('cancel'));assert.equal(document.querySelector('input'),null);
  fail=true;assert.throws(()=>B.downloadBlob(new Blob(),'two.txt'),/blocked/);
  assert.equal(document.body.children.length,0);assert.deepEqual(revoked,['blob:2']);
  events.pagehide();events.pagehide();assert.deepEqual(revoked,['blob:2','blob:1']);
});
test('BOM-prefixed backup files validate before dispatch and canceled imports never send',async()=>{
  let sends=0;
  const {WeavyBackup:B}=fixture({chrome:{runtime:{sendMessage:async()=>{sends++;return {success:true}}}}});
  const file={size:16,text:async()=>'\uFEFF{"clips":[]}'};
  assert.equal(await B.importFile(file,{before:async()=>false}),false);assert.equal(sends,0);
  assert.equal(await B.importFile(file),true);assert.equal(sends,1);
});

test('project pills use stable accents independent of locale and cannot inject CSS',()=>{
  const {pillColor}=fixture().WeavyUI;
  assert.equal(pillColor('#СБЕР'),pillColor('sber'));
  assert.equal(pillColor('ВТБ'),pillColor('vtb'));
  assert.notEqual(pillColor('мтс'),pillColor('втб'));
  assert.equal(pillColor('  Помощь '),pillColor('помощь'));
  assert.match(pillColor('"><svg style=bad>'),/^hsl\(\d{1,3} 82% 55%\)$/);
});

test('popup avoids frame-0 100vw/100dvh AutoResize deadlocks and defines synchronous 384px width',()=>{
  const html=read('popup.html'),css=read('popup.css');
  assert.match(html,/<style>[\s\S]*width:var\(--popup-w,384px\)[\s\S]*<\/style>/);
  assert.doesNotMatch(css,/100(?:vw|dvh)|54dvh/);
  assert.match(css,/html\{width:var\(--popup-w,384px\)/);
  assert.match(css,/body\{[^}]*width:var\(--popup-w,384px\)/);
  assert.doesNotMatch(css,/@media\s*\(max-height:545px\)/);
  assert.match(css,/html\[data-popup-compact-h\]\s+#list\s*\{height:clamp\(/);
});
