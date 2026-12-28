'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
const clip=(id,extra={})=>({id,name:'Frame '+id,type:'text',content:'data '+id,createdAt:15,pinned:false,...extra});
const graph=obj=>({type:'json',content:JSON.stringify(obj,null,2)});
const template='{project}_{shot}_{date}_{n}';
const url='https://app.weavy.ai/project';
const fresh=()=>({clips:[],settings:{settingsSchemaVersion:8},factorySeedVersion:1});

function worker(store=fresh()) {
  let listener,fail=false;
  const writes=[],reads=[];
  const chrome={
    runtime:{id:'local',onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
    storage:{local:{
      getKeys:async()=>Object.keys(store),
      async get(keys){
        reads.push(keys);
        return copy(Object.fromEntries([].concat(keys).filter(k=>Object.hasOwn(store,k)).map(k=>[k,store[k]])));
      },
      async set(values){
        if(fail){fail=false;throw Error('Storage unavailable');}
        writes.push(copy(values));Object.assign(store,copy(values));
      }
    }},
    action:{onClicked:{addListener(){}},setPopup:async()=>{}}
  };
  const ctx=vm.createContext({chrome,console:{log(){},error:console.error},crypto:globalThis.crypto,URL,Blob,File,atob,setTimeout,clearTimeout});
  ctx.importScripts=f=>vm.runInContext(read(f),ctx,{filename:f});
  ctx.importScripts('background.js');ctx.importScripts('backup.js');
  const send=(msg,sender={})=>new Promise(resolve=>{
    if(!listener(copy(msg),{id:'local',url,frameId:0,...sender},reply=>resolve(copy(reply))))resolve({success:false});
  });
  chrome.runtime.sendMessage=send;
  const add=items=>send({action:'captureClips',items});
  const clear=(through,id)=>send({action:'clearCaptureHistory',through,id});
  const reserve=()=>send({action:'reserveDownloadNumber'});
  return {store,writes,reads,ctx,send,add,clear,reserve,fail:()=>{fail=true;},C:ctx.WeavyClips,D:ctx.WeavyDefaults,T:ctx.WeavyTransfer};
}

test('only explicit factory reset loads the seed, and clip-only imports leave settings and revisions alone',async()=>{
  const w=worker();
  await w.send({action:'initializeDefaults'});
  const before=copy(w.store);
  let fetches=0;
  w.ctx.chrome.runtime.getURL=file=>file;
  w.ctx.fetch=async()=>{++fetches;return {ok:true,json:async()=>({clips:[],settings:{dockOpacity:30}})};};
  for(const data of [null,undefined])assert.equal((await w.send({action:'importBackup',data})).success,false);
  assert.equal(fetches,0);
  assert.deepEqual(w.store,before);
  assert.ok((await w.send({action:'importBackup',data:{clips:[clip('legacy')]}})).success);
  assert.deepEqual(w.store.settings,before.settings);
  assert.ok(!Object.hasOwn(w.writes.at(-1),'settings'));
  assert.ok((await w.send({action:'applyFactoryDefaults'})).success);
  assert.equal(fetches,1);
  assert.equal(w.store.settings.dockOpacity,30);
});

test('MV3 worker writes only requested clipboard formats from trusted top-level documents',async()=>{
  const w=worker(),written=[];
  const message={action:'writeClipboard',type:'text',content:'  Привет\n'};
  const tab={active:true,url,id:12};
  w.ctx.navigator={};
  assert.equal((await w.send(message,{tab})).success,false);
  w.ctx.navigator.clipboard={writeText:async text=>written.push(text),write:async items=>written.push(items[0].parts)};
  w.ctx.ClipboardItem=class{constructor(parts){this.parts=parts;}};
  for(const sender of [{frameId:2,tab},{url:'https://example.com'},{id:'other',tab},{tab:{...tab,active:false}},
    {tab:{...tab,url:url+'/elsewhere'}},{url:'chrome-extension://other/popup.html'},{}])
    assert.equal((await w.send(message,sender)).success,false);
  for(const invalid of [{type:'html'},{content:{}},{type:'image',content:'https://example.org/a.png'}])
    assert.equal((await w.send({...message,...invalid},{tab})).success,false);
  assert.deepEqual(written,[]);
  assert.ok((await w.send(message,{tab})).success);
  assert.ok((await w.send({...message,type:'json',content:'{"n":0}'},{url:'chrome-extension://local/options.html'})).success);
  assert.ok((await w.send({...message,type:'image',content:'data:image/png;base64,QQ=='},{url:'chrome-extension://local/popup.html'})).success);
  assert.deepEqual(written.slice(0,2),[message.content,'{"n":0}']);
  assert.equal(await written[2]['image/png'].text(),'A');
  assert.equal(w.writes.length,0);
});

test('release metadata, zero runtime dependencies and exact 2.9 permission boundary',()=>{
  const [m,p,l]=['manifest.json','package.json','package-lock.json'].map(f=>JSON.parse(read(f)));
  for(const entry of [m,p,l,l.packages['']])assert.equal(entry.version,'2.12.0');
  assert.equal(m.minimum_chrome_version,'116');
  assert.deepEqual(m.permissions,['clipboardRead','clipboardWrite','storage','unlimitedStorage','tabs','debugger','sidePanel']);
  assert.deepEqual(m.host_permissions,['*://app.weavy.ai/*']);
  assert.equal(m.content_scripts.length,1);assert.deepEqual(m.content_scripts[0].matches,m.host_permissions);
  for(const key of ['optional_permissions','optional_host_permissions','externally_connectable'])assert.equal(m[key],undefined);
  assert.deepEqual(p.dependencies||{},{});assert.deepEqual(p.devDependencies,{linkedom:'0.18.13'});
  assert.ok(Object.entries(l.packages).every(([name,pkg])=>!name||pkg.dev===true));
});
test('factory seed, upgrade and local defaults agree on filename policy',()=>{
  const {D}=worker();
  assert.equal(JSON.parse(read('default-backup.json')).settings.filenameTemplate,'{name}');
  const migrated=D.migrateSettings({settingsSchemaVersion:8,dockOpacity:0,toolbarPopup:false}).settings;
  assert.equal(migrated.filenameTemplate,'{name}');assert.equal(migrated.toolbarPopup,false);
  assert.equal(migrated.dockOpacity,0);assert.equal(D.buildDefaultBackup({filenameTemplate:template}).settings.filenameTemplate,template);
  assert.equal(D.migrateSettings({filenameTemplate:'{secret}'}).settings.filenameTemplate,'{name}');
});
test('local time, Cyrillic and group/shot names have deterministic expansions',()=>{
  const {T}=worker();
  const c=clip('1',{name:'Кадр 2.png',group:'Проект/А'});
  const date=new Date(2026,1,3,7,5,9);
  assert.equal(T.formatName(c,'txt',template,7,date),'Проект_А_Кадр 2_2026-02-03_007.txt');
  assert.equal(T.formatName(c,'txt','{group} {type} {time} {n}',1001,date),'Проект_А text 07-05-09 1001.txt');
  assert.equal(T.formatName(clip('X'),'txt','{project}_{group}'), 'Weavy_Ungrouped.txt');
});
test('templates never recursively expand clip text and leave a single recognized extension',()=>{
  const {T}=worker();
  assert.equal(T.formatName(clip('a',{name:'{n}.png.json'}),'txt','{name}_{n}',2),'{n}_002.txt');
  assert.equal(T.fileName('Cafe\u0301.txt.png','webp'),'Café.webp');
  assert.throws(()=>T.fileName('file','../x'));
});
test('device names, alternate streams, control characters and unsafe path segments',()=>{
  const {T}=worker();
  for(const name of ['CON','prn','NUL','AUX .test','LPT²','COM9.txt','CONOUT$','LPT0']){
    assert.ok(T.fileName(name,'png').startsWith('_'),name);
  }
  for(const name of ['..\\..\\clip','folder/child','photo:stream','\u202eexe.gif','\u200f','\0\ud800 ']){
    const f=T.fileName(name,'txt');
    assert.doesNotMatch(f,/^[. ]|[:/\\\x00\u200f\u202e\ud800]/u);
    assert.ok(f.endsWith('.txt'));
  }
});
test('very long Unicode stems keep counter, extension and valid UTF-8 byte budget',()=>{
  const {T}=worker();
  const f=T.formatName(clip('x',{name:'🌑'.repeat(260)}),'avif',template,1214);
  assert.match(f,/_1214\.avif$/);assert.ok(Buffer.byteLength(f)<=255);assert.ok(f.isWellFormed());
});
test('portable settings snapshots exclude payloads, local counters, history and appearance-only imports',()=>{
  const {D}=worker();
  const settings={filenameTemplate:template,downloadCounter:53,clips:[clip('x')],captureHistory:[1],dockLeft:'36px'};
  const snap=D.createSnapshot({settings,scope:'settings'});
  assert.equal(D.parseSnapshot(JSON.stringify(snap)).values.filenameTemplate,template);
  assert.doesNotMatch(JSON.stringify(snap),/captureHistory|downloadCounter|dockLeft|data x/);
  assert.ok(!('filenameTemplate' in D.createSnapshot({settings}).values));
  assert.throws(()=>D.parseSnapshot({scope:'appearance',values:{filenameTemplate:template}}));
});
test('bad templates are rejected by worker, snapshots and defaults without partial settings writes',async()=>{
  const w=worker();
  for(const filenameTemplate of ['','...','{unknown}','{{name}}','a/b','C:\\path','x|z','{n','{N}',{x:1},'x'.repeat(121),'A\u202eB','hi\n{name}']){
    assert.equal(w.D.templateEntry(filenameTemplate).valid,false);
    assert.throws(()=>w.D.parseSnapshot({filenameTemplate}));
    assert.equal(w.D.buildDefaultBackup({filenameTemplate}).settings.filenameTemplate,'{name}');
    assert.equal((await w.send({action:'patchSettings',patch:{filenameTemplate,dockBlur:50}})).success,false);
  }
  assert.equal(w.writes.length,0);
});
test('counter reservations serialize with writes and resume after a cold worker restart',async()=>{
  const w=worker();
  const replies=await Promise.all(Array.from({length:25},()=>w.reserve()));
  assert.deepEqual(replies.map(r=>r.number),Array.from({length:25},(_,i)=>i+1));
  assert.equal((await worker(w.store).reserve()).number,26);
  assert.ok(w.reads.every(keys=>![].concat(keys).includes('clips')));
});
test('a failed reservation never triggers a download, subsequent retry uses the same number',async()=>{
  const w=worker();let count=0;w.ctx.WeavyBackup.downloadBlob=()=>count++;
  w.fail();
  await assert.rejects(w.T.downloadConfigured(clip('1'),{filenameTemplate:'{n}'}),/Storage/);
  assert.equal(count,0);
  assert.equal(await w.T.downloadConfigured(clip('1'),{filenameTemplate:'{n}'}),'001.txt');
  assert.equal(count,1);
  assert.equal(await w.T.downloadConfigured(clip('2'),{}),'Frame 2.txt');
  assert.equal(w.store.downloadCounter,1);
});
test('a mutable clip cannot change a pending export after its number was requested',async()=>{
  const w=worker();let bytes;
  const c=clip('1');w.ctx.WeavyBackup.downloadBlob=blob=>{bytes=blob;};
  const action=w.T.downloadConfigured(c,{filenameTemplate:'{name}_{n}'});
  c.content='new';c.name='later';c.type='image';
  assert.equal(await action,'Frame 1_001.txt');assert.equal(await bytes.text(),'data 1');
});
test('corrupt counters never roll over silently',async()=>{
  for(const v of [-1,1.5,Number.MAX_SAFE_INTEGER,'2']) {
    const w=worker({...fresh(),downloadCounter:v});assert.equal((await w.reserve()).success,false);assert.equal(w.store.downloadCounter,v);
  }
});
test('unsupported senders cannot reserve, clear history or capture',async()=>{
  const w=worker();
  for(const sender of [{id:'foreign'},{frameId:1},{url:'https://example.test/'}]){
    for (const action of ['captureClips','clearCaptureHistory','reserveDownloadNumber']){
      assert.equal((await w.send({action,items:[clip('a')],through:0},sender)).success,false);
    }
  }
  assert.equal(w.writes.length,0);
});
test('capture history seeds 2.9 profiles once from creation order, including tied timestamps',()=>{
  const {C}=worker();
  const clips=[clip('a',{createdAt:200}),clip('b'),clip('c')];
  assert.deepEqual(copy(C.historyFor(clips)).items.map(i=>i.id),['a','c','b']);
  assert.deepEqual(copy(C.historyFor(clips,{revision:2,items:[]})).items,[]);
});
test('40 history entries contain only IDs and revisions even for images',async()=>{
  const w=worker();
  const items=Array.from({length:50},(_,i)=>clip('f'+i));
  items[0]=clip('image',{type:'image',content:'data:image/png;base64,QQ=='});
  const r=await w.add(items);
  assert.equal(r.saved.length,50);assert.equal(w.writes.length,1);
  const h=w.store.captureHistory;
  assert.equal(h.items.length,40);assert.deepEqual(h.items[0],{id:'image',rev:1});
  assert.equal(h.items.at(-1).id,'f39');assert.doesNotMatch(JSON.stringify(h),/base64|content|name|data:/);
});
test('clear from a stale popup keeps a racing capture and never deletes locked or pinned payloads',async()=>{
  const w=worker({...fresh(),clips:[clip('locked',{locked:true,pinned:true,usageCount:10})]});
  await w.add([clip('a')]);
  const revision=w.store.captureHistory.revision;
  await Promise.all([w.add([clip('b')]),w.clear(revision)]);
  assert.deepEqual(w.store.captureHistory.items.map(r=>r.id),['b']);
  assert.deepEqual(w.store.clips[0],clip('locked',{locked:true,pinned:true,usageCount:10}));
  assert.equal(w.store.clips.length,3);assert.deepEqual(Object.keys(w.writes.at(-1)),['captureHistory']);
});
test('forget one entry, delete a clip, then restart without reseeding',async()=>{
  const w=worker();await w.add([clip('x'),clip('y')]);
  await w.clear(1,'x');
  assert.deepEqual(w.store.captureHistory.items.map(c=>c.id),['y']);
  await w.send({action:'patchClips',operations:[{kind:'delete',id:'y'}]});
  assert.deepEqual(w.store.captureHistory.items,[]);
  const restart=worker(w.store);await restart.send({action:'initializeDefaults'});
  assert.deepEqual(restart.store.captureHistory.items,[]);
  assert.equal(w.store.clips[0].id,'x');
});
test('a backup merge and usage delta do not become new captures',async()=>{
  const w=worker({...fresh(),clips:[clip('x')]});
  await w.send({action:'importBackup',data:{clips:[clip('y')]}});
  await w.send({action:'patchClips',operations:[{kind:'used',id:'y',at:10}]});
  assert.deepEqual(w.store.captureHistory.items,[{id:'x',rev:0}]);
});
test('rejected batches leave no partial writes or increments; a retry is idempotent',async()=>{
  const w=worker();
  for(const input of [[],[clip('a'),clip('a')],[clip('a'),clip('b',{type:'image'})],Array.from({length:101},(_,i)=>clip('i'+i))])
    assert.equal((await w.add(input)).success,false);
  assert.equal(w.writes.length,0);w.fail();
  assert.equal((await w.add([clip('a')])).success,false);assert.equal(w.store.clips.length,0);
  await w.add([clip('a')]);const retried=await w.add([clip('a')]);
  assert.deepEqual(retried.skipped,['a']);assert.equal(w.writes.length,1);
  assert.equal(w.store.iconCounters.textIdx,1);
});
test('two tabs racing a duplicate share one append, rotation and history revision',async()=>{
  const w=worker();const a=clip('a'),b=clip('b',{content:a.content});
  const [first,second]=await Promise.all([w.add([a]),w.add([b])]);
  assert.deepEqual(first.saved,['a']);assert.deepEqual(second.skipped,['a']);
  assert.equal(w.store.clips.length,1);assert.equal(w.store.iconCounters.textIdx,1);assert.equal(w.writes.length,1);
  await w.send({action:'patchSettings',patch:{duplicateBehavior:'allow'}});
  assert.deepEqual((await w.add([b])).saved,['b']);assert.equal(w.store.iconCounters.textIdx,2);
});
test('mixed existing and new nodes preserve ordering and pin choice in one commit',async()=>{
  const w=worker({...fresh(),clips:[clip('a',{sortOrder:26})]});
  const reply=await w.add([clip('b'),clip('x',{content:'data a'}),clip('c',{pinned:true})]);
  assert.deepEqual(reply.saved,['b','c']);assert.deepEqual(reply.skipped,['a']);
  assert.deepEqual(w.store.clips.map(c=>c.sortOrder),[26,27,28]);
  assert.equal(w.store.clips[2].pinned,true);assert.equal(w.writes.length,1);
});
test('root and wrapped graphs retain envelope, node data and only per-node links',()=>{
  const {C}=worker();
  const nodes=[{id:'a',data:{name:'Кадр'}},{id:'b',type:'Still'}];
  for(const key of ['edges','links','connections'])for(const wrapper of ['root','data','graph','clipboard']){
    const loop={source:'a',target:'a'},g={nodes,[key]:[loop,{source:'a',target:'b'}]};
    const source=graph(wrapper==='root'?g:{version:6,[wrapper]:g});
    const plan=C.batchPlan(source);
    assert.equal(plan.whole.content,source.content);
    assert.equal(plan.parts[0].name,'Кадр · 01');assert.equal(plan.parts.length,2);
    const first=JSON.parse(plan.parts[0].content),part=wrapper==='root'?first:first[wrapper];
    assert.deepEqual(part.nodes,[nodes[0]]);assert.deepEqual(part[key],[loop]);
    if(wrapper!=='root')assert.equal(first.version,6);
  }
});
test('flat arrays remain arrays, raw groups and unusual structures fall back intact',()=>{
  const {C}=worker();
  assert.deepEqual(JSON.parse(C.batchPlan(graph([{id:0},{id:1}])).parts[0].content),[{id:0}]);
  for(const obj of [{nodes:[{id:1},{id:'1'}]},{nodes:[{id:1},{id:2,parentId:1}]},{nodes:['a','b']},
    {nodes:[{id:1},{id:2}],links:[[1,2]]},{nodes:Array.from({length:101},(_,id)=>({id}))},{unknown:[]}]) {
    const data=graph(obj);const plan=C.batchPlan(data);
    assert.equal(plan.parts.length,0);assert.equal(plan.whole.content,data.content);
  }
});
test('batch expansion limits repeated metadata, keeping the initial clipboard bytes',()=>{
  const {C}=worker();
  const data=graph({meta:'m'.repeat(100000),nodes:Array.from({length:100},(_,id)=>({id}))});
  const plan=C.batchPlan(data);
  assert.equal(plan.parts.length,0);assert.equal(plan.whole.content,data.content);
});
test('clipboard text changed during comparison is never overwritten',async()=>{
  const w=worker();let n=0;
  w.ctx.navigator={clipboard:{read:async()=>[{types:['text/plain'],getType:async()=>new Blob([n++?'later':'ours'])}],
    write:async()=>assert.fail('user copy must survive')}};
  assert.equal(await w.T.restore({}, {content:'ours'}),false);assert.equal(n,2);
});

test('dot-separated tokens work without allowing literal path traversal or normalized overflow',()=>{
  const {D,T}=worker();
  assert.equal(T.formatName(clip('a',{group:'S'}),'txt','{project}.{name}.{n}',22),'S.Frame a.022.txt');
  assert.equal(D.templateEntry('a..{name}').valid,false);
  assert.equal(D.templateEntry('\u0958'.repeat(65)).valid,false);
});
test('a long project leaves space for short shots, date and sequence in the middle',()=>{
  const {T}=worker();
  const c=clip('n',{group:'Проект'.repeat(30),name:'Shot009.png'});
  const name=T.formatName(c,'png','{project}_{n}_{shot}_{date}',8,new Date(2026,1,7));
  assert.equal(Array.from(name).length,64);assert.match(name,/_008_Shot009_2026-02-07\.png$/);
});
test('duplicate detection is type-aware and stable within a batch',async()=>{
  const w=worker();
  const r=await w.add([clip('a',{content:'{}'}),clip('b',{content:'{}',type:'json'}),clip('d',{content:'{}'}),clip('e',{content:'{}',type:'json'})]);
  assert.deepEqual(r.saved,['a','b']);assert.deepEqual(r.skipped,['a','b']);
  assert.deepEqual(w.store.captureHistory.items.map(row=>row.id),['a','b']);
});
test('unsafe graph precision, grouped nodes and ambiguous wrappers always retain the original envelope',()=>{
  const {C}=worker();
  const nodes=[{id:'a'},{id:'b'}];
  for (const raw of ['{"seed":9007199254740993,"nodes":[{"id":"a"},{"id":"b"}]}',
    ...[{nodes,graph:{nodes}},{nodes,groups:[{id:1}]},{clipboard:{nodes},data:{nodes}},{nodes:[{id:0,children:nodes},...nodes]}].map(g=>JSON.stringify(g))]){
    const plan=C.batchPlan({type:'json',content:raw});
    assert.equal(plan.whole.content,raw);assert.equal(plan.parts.length,0);
  }
});
