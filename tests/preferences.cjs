const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'),clone=x=>JSON.parse(JSON.stringify(x));
const seed={schemaVersion:3,settings:{dockOpacity:0,dockBlur:5,dockShadow:41,settingsOpenMode:'tab'},clips:[{id:'starter',name:'Starter',type:'text',content:'Fixture',versions:[]}],appearancePresets:[]};
function worker(initial={}){
 const store=clone(initial),events=[],calls={tabs:0,side:[],behaviors:[]};let message,action;
 const c=vm.createContext({console,setTimeout,clearTimeout,queueMicrotask,URL,crypto:require('node:crypto').webcrypto,navigator:{userAgent:'Linux'},fetch:async()=>({ok:true,json:async()=>clone(seed)}),chrome:{storage:{local:{async get(){return clone(store)},async set(values){Object.assign(store,clone(values));}},onChanged:{addListener(fn){events.push(fn)}}},runtime:{id:'test',getURL:p=>p,openOptionsPage:async()=>{calls.tabs++},onMessage:{addListener(fn){message=fn}},onInstalled:{addListener(){}}},action:{onClicked:{addListener(fn){action=fn}}},sidePanel:{setPanelBehavior:async v=>{calls.behaviors.push(v)},open:async v=>{calls.side.push(v)}},tabs:{query:async()=>[]}}});
 c.importScripts=f=>vm.runInContext(read(f),c);vm.runInContext(read('background.js'),c);
 return {store,c,calls,send:msg=>new Promise(r=>{if(message(msg,{id:'test',tab:{id:4,windowId:2}},r)!==true)r({success:false,error:'Unhandled request'})}),click:()=>action?.()};
}
test('new installs receive factory settings and their bundled clips only once',async()=>{
 const w=worker();const r=await w.send({action:'initializeDefaults'});assert.equal(r.success,true);assert.equal(w.store.settings.dockOpacity,0);assert.equal(w.store.clips[0].id,'starter');
 w.store.clips=[];await w.send({action:'initializeDefaults'});assert.equal(w.store.clips.length,0);
});
test('updates preserve existing preferences and an intentionally empty library',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8,dockOpacity:73},clips:[]});await w.send({action:'initializeDefaults'});
 assert.equal(w.store.settings.dockOpacity,73);assert.equal(w.store.clips.length,0);
});
test('settings open in a tab by default from both the dock and toolbar',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8},clips:[]});await w.send({action:'initializeDefaults'});await w.send({action:'openOptions'});await w.click();
 assert.equal(w.calls.tabs,2);assert.equal(w.calls.side.length,0);assert.equal(w.calls.behaviors.at(-1).openPanelOnActionClick,false);
});
test('side panel remains available as an explicit saved preference',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8},clips:[]});await w.send({action:'initializeDefaults'});
 await w.send({action:'patchSettings',patch:{settingsOpenMode:'sidePanel'}});await w.send({action:'openOptions',mode:'sidePanel'});await w.click();
 assert.equal(w.calls.side[0].windowId,2);assert.equal(w.calls.tabs,0);assert.equal(w.calls.behaviors.at(-1).openPanelOnActionClick,true);
});
test('backup import merges current data and settings in a single write path',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8,dockOpacity:73},clips:[]});await w.send({action:'initializeDefaults'});
 const result=await w.send({action:'importBackup',data:seed});assert.equal(result.success,true);assert.equal(result.added,1);assert.equal(w.store.settings.dockOpacity,0);
 const again=await w.send({action:'importBackup',data:seed});assert.equal(again.added,0);assert.equal(again.skipped,1);
});
test('invalid backups leave existing settings and clips untouched',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8,dockOpacity:73},clips:[]});await w.send({action:'initializeDefaults'});const before=clone(w.store);
 const result=await w.send({action:'importBackup',data:{clips:[null],settings:{dockOpacity:1}}});assert.equal(result.success,false);assert.deepEqual(w.store,before);
});
test('resolveMaxVersions preserves 0 (Unlimited) and migrateSettings upgrades legacy schemas',()=>{
 const w=worker();
 assert.equal(w.c.WeavyDefaults.resolveMaxVersions(0),0);
 assert.equal(w.c.WeavyDefaults.resolveMaxVersions('0'),0);
 assert.equal(w.c.WeavyDefaults.resolveMaxVersions(null),25);
 assert.equal(w.c.WeavyDefaults.resolveMaxVersions(-5),25);
 const {settings,changed}=w.c.WeavyDefaults.migrateSettings({settingsSchemaVersion:5,dockLeft:'calc(50% + 200px)',resetIconColor:'#fff'});
 assert.equal(changed,true);
 assert.equal(settings.settingsSchemaVersion,8);
 assert.equal(settings.dockLeft,'calc(50% + 140px)');
 assert.equal(settings.showDeleteConfirm,false);
 assert.equal('resetIconColor' in settings,false);
});
test('worker rejects invalid settings patches',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8},clips:[]});await w.send({action:'initializeDefaults'});
 const bad=await w.send({action:'patchSettings',patch:['not','an','object']});
 assert.equal(bad.success,false);
});
test('settings snapshot creation, validation, default promotion and backup build',async()=>{
 const w=worker({settings:{settingsSchemaVersion:8},clips:[]});await w.send({action:'initializeDefaults'});
 const snap=w.c.WeavyDefaults.createSnapshot({settings:{borderRadius:0,dockAutoHide:false,dockBlur:36,maxVersions:0,dockLeft:'999px'},scope:'settings',saveState:'pending'});
 assert.equal(snap.schemaVersion,1);assert.equal(snap.product,'WeavyClips');assert.equal(snap.saveState,'pending');
 assert.equal(snap.values.borderRadius,0);assert.equal(snap.values.dockAutoHide,false);assert.equal(snap.values.dockBlur,36);assert.equal(snap.values.maxVersions,0);
 assert.equal('dockLeft' in snap.values,false);assert.equal(snap.units.borderRadius,'px');
 const parsed=w.c.WeavyDefaults.parseSnapshot(JSON.stringify(snap));
 assert.equal(parsed.values.borderRadius,0);assert.equal(parsed.values.dockBlur,36);assert.equal(parsed.values.maxVersions,0);
 assert.throws(()=>w.c.WeavyDefaults.parseSnapshot('{"schemaVersion":1,"product":"OtherApp","values":{"borderRadius":5}}'));
 assert.throws(()=>w.c.WeavyDefaults.parseSnapshot('{"schemaVersion":1,"product":"WeavyClips","units":{"borderRadius":"em"},"values":{"borderRadius":5}}'));
 const promoted=await w.send({action:'setCustomDefaults',values:{borderRadius:18,dockBlur:14}});
 assert.equal(promoted.success,true);assert.equal(w.store.customDefaults.borderRadius,18);
 const cleared=await w.send({action:'clearCustomDefaults'});
 assert.equal(cleared.success,true);assert.equal(w.store.customDefaults,null);
 const defBackup=w.c.WeavyDefaults.buildDefaultBackup({borderRadius:18});
 assert.equal(defBackup.schemaVersion,3);assert.equal(defBackup.clips.length,0);assert.equal(defBackup.settings.borderRadius,18);
});
test('parseSnapshot supports CSS4 color syntax and normalizes negative zero',()=>{
 const w=worker({settings:{settingsSchemaVersion:8},clips:[]});
 const css4=w.c.WeavyDefaults.parseSnapshot(JSON.stringify({borderRadius:-0,accentColor:'rgb(10 20 30)',bgColor:'hsl(0 0% 12%)'}));
 assert.equal(Object.is(css4.values.borderRadius,0),true);assert.equal(css4.values.accentColor,'#0a141e');assert.equal(css4.values.bgColor,'#1f1f1f');
});
test('worker registers onStartup, rejects null messages and strips prototype keys in patchSettings',async()=>{
 const store={settings:{settingsSchemaVersion:8,settingsOpenMode:'sidePanel'},clips:[]},calls={tabs:0,side:[],startup:0};let message;
 const c=vm.createContext({console,setTimeout,clearTimeout,queueMicrotask,URL,crypto:require('node:crypto').webcrypto,navigator:{userAgent:'Linux'},fetch:async()=>({ok:true,json:async()=>clone(seed)}),chrome:{storage:{local:{async get(){return clone(store)},async set(values){Object.assign(store,clone(values));}},onChanged:{addListener(){}}},runtime:{id:'test',getURL:p=>p,openOptionsPage:async()=>{calls.tabs++},onMessage:{addListener(fn){message=fn}},onInstalled:{addListener(){}},onStartup:{addListener(){calls.startup++}}},action:{onClicked:{addListener(){}}},sidePanel:{setPanelBehavior:async()=>{},open:async v=>{calls.side.push(v)}},tabs:{query:async()=>[]}}});
 c.importScripts=f=>vm.runInContext(read(f),c);vm.runInContext(read('background.js'),c);
 assert.equal(calls.startup,1);
 assert.equal(message(null,{id:'test'},()=>{}),false);
 assert.equal(message({action:'patchSettings'},{id:'other'},()=>{}),false);
 await new Promise(r=>message(JSON.parse('{"action":"patchSettings","patch":{"borderRadius":14,"__proto__":{"polluted":true}}}'),{id:'test'},r));
 assert.equal(store.settings.borderRadius,14);assert.equal({}.polluted,undefined);
 // Cold wake before ensureDefaults finishes still resolves openOptions mode cleanly
 await new Promise(r=>message({action:'openOptions'},{id:'test',tab:{id:4,windowId:9}},r));
 assert.equal(calls.side[0].windowId,9);
});

test('debugger shortcuts serialize per tab and reject non-Weavy origins',async()=>{
 const store={settings:{settingsSchemaVersion:8},clips:[]};
 let message,attached=0,maxConcurrent=0,attachCount=0,detachCount=0;
 const c=vm.createContext({
  console,setTimeout,clearTimeout,queueMicrotask,URL,
  crypto:require('node:crypto').webcrypto,
  navigator:{userAgent:'Windows'},
  fetch:async()=>({ok:true,json:async()=>clone(seed)}),
  chrome:{
   storage:{local:{async get(){return clone(store)},async set(values){Object.assign(store,clone(values));}},onChanged:{addListener(){}}},
   runtime:{id:'test',getURL:p=>p,openOptionsPage:async()=>{},onMessage:{addListener(fn){message=fn}},onInstalled:{addListener(){}},onStartup:{addListener(){}}},
   action:{onClicked:{addListener(){}}},
   sidePanel:{setPanelBehavior:async()=>{},open:async()=>{}},
   tabs:{query:async()=>[],onRemoved:{addListener(){}}},
   debugger:{
    attach(target,ver,cb){attached++;attachCount++;maxConcurrent=Math.max(maxConcurrent,attached);setTimeout(()=>cb(),15);},
    sendCommand(target,method,params,cb){setTimeout(()=>cb({}),2);},
    detach(target,cb){attached--;detachCount++;setTimeout(()=>cb(),5);}
   }
  }
 });
 c.importScripts=f=>vm.runInContext(read(f),c);vm.runInContext(read('background.js'),c);
 const badSender={id:'test',tab:{id:7,url:'https://evil.example/canvas'}};
 const denied=await new Promise(r=>message({action:'forceSystemCopy'},badSender,r));
 assert.equal(denied.success,false);
 assert.equal(attachCount,0);

 const weavySender={id:'test',tab:{id:7,url:'https://app.weavy.ai/flow/123'}};
 const [r1,r2]=await Promise.all([
  new Promise(r=>message({action:'forceSystemCopy'},weavySender,r)),
  new Promise(r=>message({action:'forceSystemPaste'},weavySender,r))
 ]);
 assert.equal(r1.success,true);assert.equal(r2.success,true);
 assert.equal(maxConcurrent,1,'concurrent debugger attach must be serialized');
 assert.equal(attachCount,2);assert.equal(detachCount,2);assert.equal(attached,0);
});
