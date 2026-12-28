'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {parseHTML}=require('linkedom');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const clip=(id,content,type='json')=>({id,name:'Clip '+id,content,type});
const a=clip('a','{"nodes":[{"id":"x","data":{"prompt":"red \\"tram\\"","seed":25}}],"edges":[]}');
const b=clip('b','{ "edges": [], "nodes": [ { "data": {"seed": 2.5e1, "prompt":"red \\"tram\\""}, "id":"x" } ] }');
const graph=clip('graph','{"nodes":[{"id":"a"},{"id":"b"}],"links":[{"source":"a","target":"b"}]}');

function worker() {
  const db={clips:[],settings:{settingsSchemaVersion:8},factorySeedVersion:1},writes=[];
  let listener,fail=false;
  const chrome={
    runtime:{id:'local',onMessage:{addListener:fn=>{listener=fn;}},onInstalled:{addListener(){}}},
    storage:{local:{
      getKeys:async()=>Object.keys(db),
      get:async keys=>structuredClone(Object.fromEntries([].concat(keys).filter(k=>Object.hasOwn(db,k)).map(k=>[k,db[k]]))),
      async set(value) {
        if(fail){fail=false;throw Error('Storage unavailable');}
        writes.push(structuredClone(value));Object.assign(db,structuredClone(value));
      }
    }}
  };
  const ctx=vm.createContext({chrome,console:{log(){},error:console.error},crypto,URL,setTimeout,clearTimeout});
  ctx.importScripts=file=>vm.runInContext(read(file),ctx,{filename:file});
  ctx.importScripts('background.js');
  const send=message=>new Promise(resolve=>listener(structuredClone(message),
    {id:'local',url:'https://app.weavy.ai/project',frameId:0},reply=>resolve(structuredClone(reply))));
  const capture=items=>send({action:'captureClips',items});
  return {db,writes,send,capture,fail:()=>{fail=true;},C:ctx.WeavyClips};
}

test('reordered nested JSON, escaped strings and exact numeric equivalents merge without payload rewriting',async()=>{
  const {db,writes,capture}=worker();
  const first=await capture([a,b]);
  assert.deepEqual(first.saved,['a']);assert.deepEqual(first.skipped,['a']);
  assert.equal(db.clips[0].content,a.content);
  const immutable=structuredClone(db);
  assert.deepEqual((await capture([b])).skipped,['a']);
  assert.equal(writes.length,1);assert.deepEqual(db,immutable);
});
test('equivalent concurrent batches increment history, icons and revision exactly once',async()=>{
  const {db,capture,writes}=worker();
  const drafts=Array.from({length:20},(_,i)=>({...i%2?a:b,id:'node'+i}));
  const requests=drafts.map(item=>capture([item]));
  drafts[0].content='different';
  const replies=await Promise.all(requests);
  assert.equal(replies.flatMap(r=>r.saved).length,1);
  assert.equal(replies.flatMap(r=>r.skipped).length,19);
  assert.equal(db.clips[0].content,b.content);
  assert.equal(db.captureHistory.revision,1);assert.equal(db.iconCounters.jsonIdx,1);
  assert.equal(db.clipsRevision,1);assert.equal(writes.length,1);
});
test('ordered arrays, changed IDs, prompt spacing, payload type and distinct unsafe values remain separate',async()=>{
  const {capture,db}=worker();
  const raw=['[1,2]','[2,1]','{"n":9007199254740992}','{"n":9007199254740993}',
    '{"x":1,"x":2}','{"x":2}','{"x":2.000000000000000001}','{"x":-0}','{"x":0}',
    '{"__proto__":1}','{}',a.content,a.content.replace('red ','red  '),a.content.replace('"x"','"y"')];
  const items=raw.map((value,i)=>clip(String(i),value)).concat(clip('text',a.content,'text'));
  assert.equal((await capture(items)).saved.length,items.length);
  assert.deepEqual(db.clips.map(c=>c.content),items.map(c=>c.content));
  assert.equal((await capture(items)).skipped.length,items.length);
});
test('images match equivalent base64 padding, line breaks and JPEG aliases without mixing media types',async()=>{
  const {capture,db}=worker();
  const png=clip('p','data:image/png;base64,QQ==','image');
  const jpg=clip('j','data:image/jpeg;base64,QQ==','image');
  const items=[png,jpg,clip('p2','data:image/PNG;base64,Q\r\nQ','image'),clip('j2','data:image/JPG;base64,QQ','image')];
  const {saved,skipped}=await capture(items);
  assert.deepEqual(saved,['p','j']);assert.deepEqual(skipped,['p','j']);
  assert.equal(db.clips[0].content,png.content);
});
test('Allow still admits intentional copies and never replays an acknowledged batch ID',async()=>{
  const {db,send,capture}=worker();
  await send({action:'patchSettings',patch:{duplicateBehavior:'allow'}});
  assert.deepEqual((await capture([a,b])).saved,['a','b']);
  assert.deepEqual((await capture([a,b])).skipped,['a','b']);
  assert.equal((await capture([{...a,content:b.content}])).success,false);
  assert.equal(db.clipsRevision,1);
});
test('malformed, duplicated, lossy or partly connected graphs are never split',()=>{
  const {C}=worker();
  for (const raw of ['{"a":1,"a":2,','{"n":0.00000000000000000000000000100000000000000000000000000000000000000001,',
    '{"n":1e-500,','{"n":-0,','{"n":1.00000000000000101,','{"nodes":[],']) {
    const source=clip('x',raw+graph.content.slice(1));
    const {parts,whole}=C.batchPlan(source);
    assert.equal(parts.length,0);assert.equal(whole.content,source.content);
  }
  assert.equal(C.batchPlan(clip('x',graph.content.replace('"target":"b"','"target":"unknown"'))).parts.length,0);
});
test('100-node split preserves order, signed fractions, self links and inert labels',()=>{
  const {C}=worker();
  const nodes=Array.from({length:100},(_,id)=>({id,label:'\"quote\\/2:1\"',data:{x:-1.25e-9}}));
  const links=nodes.flatMap(({id})=>[{source:id,target:id},{source:id,target:(id+1)%100}]);
  const {parts}=C.batchPlan(clip('x',JSON.stringify({graph:{nodes,links}})));
  assert.equal(parts.length,100);
  parts.forEach(({content},i)=>assert.deepEqual(JSON.parse(content).graph,{nodes:[nodes[i]],links:[links[2*i]]}));
});
test('revision-guarded Settings import cannot supersede a queued saved edit',async()=>{
  const {send,db,writes}=worker();
  const patch=(dockOpacity,ifRevision)=>send({action:'patchSettings',patch:{dockOpacity},ifRevision});
  const [first,second]=await Promise.all([patch(0,0),patch(91,0)]);
  assert.equal(first.success,true);assert.equal(second.success,false);assert.match(second.error,/Settings changed/);
  assert.equal(writes.length,1);assert.equal(db.settings.dockOpacity,0);
  assert.equal((await patch(72,first.revision)).success,true);assert.equal(db.settings.dockOpacity,72);
});

// Use the actual content handlers with deterministic copy delays. Do not
// touch the system clipboard or depend on an authenticated Weavy session.
function canvas() {
  const w=worker();
  const {document,window}=parseHTML('<html><body><main></main></body></html>');
  const proto=window.HTMLElement.prototype;
  proto.showModal=function(){this.setAttribute('open','');};
  proto.close=function(){this.removeAttribute('open');};
  Object.defineProperty(document,'readyState',{value:'loading'});
  Object.defineProperty(document,'activeElement',{value:document.querySelector('main')});
  const ctx=vm.createContext({document,window,crypto,URL,console:{log(){},error:console.error},
    chrome:{runtime:{onMessage:{addListener(){}},sendMessage:w.send},storage:{onChanged:{addListener(){}}}},
    matchMedia:()=>({matches:false}),location:{origin:'https://app.weavy.ai',pathname:'/project'},
    clearTimeout,setTimeout:(fn,delay)=>delay<1000?setTimeout(fn,0):setTimeout(fn,delay).unref(),
    innerHeight:540,innerWidth:320,navigator:{clipboard:{readText:async()=>graph.content}}});
  const run=script=>vm.runInContext(script,ctx);
  for(const file of ['appearance.js','factory.js','clips.js','backup.js','transfer.js','ui.js','content.js']) run(read(file));
  run("state.settings.captureSelectionBeforeSave=true; state.settings.verifySelectionCopy=true; state.settings.captureSelectionMethod='synthetic_ctrlc'; globalThis.copies=0; tryCaptureMethod=async()=>{copies++;return {handled:true}};");
  return {...w,ctx,document,run,get:s=>document.querySelector(s)};
}

test('canvas shortcuts use physical keys and leave editors, composition and repeats alone',()=>{
  const {ctx,document,run,get}=canvas();
  run('globalThis.actions=[]; WeavyUI.palette=()=>actions.push("find"); saveCurrentClipboard=(_,many)=>actions.push(many?"batch":"save")');
  document.body.innerHTML='<input><textarea></textarea><select></select><div contenteditable="plaintext-only"><span></span></div><div role="textbox"><b></b></div>';
  function key(target,code,extra={}) {
    const e=new ctx.window.Event('keydown',{bubbles:true,cancelable:true});
    Object.assign(e,{code,altKey:true,key:'л',...extra});
    target.dispatchEvent(e);
    return !!e.defaultPrevented;
  }
  for(const code of ['KeyK','KeyS','KeyB']){
    for (const tag of ['input','textarea','select','span','b']) assert.equal(key(get(tag),code),false,tag);
    for (const extra of [{isComposing:true},{keyCode:229},{repeat:true},{getModifierState:()=>true}])
      assert.equal(key(document,code,extra),false);
  }
  assert.equal(ctx.WeavyUI.alt({altKey:true,target:document.body,composedPath:()=>[get('input')]}),false);
  for(const [code,keyName] of [['KeyK','л'],['KeyK','k'],['KeyB','и'],['KeyS','ы']])
    assert.ok(key(document,code,{key:keyName}));
  assert.deepEqual([...ctx.actions],['find','find','batch','save']);
});

test('library copy adds one success check only after writing and clears it on a failed retry',async()=>{
  const {ctx,get,run}=canvas();
  run('state.clips=[{id:"a",name:"Test",type:"text",content:"hello"}]');
  const copy=()=>run('handleLibraryAction({currentTarget:{dataset:{action:"copy",clipId:"a"}},stopPropagation(){}})');
  ctx.navigator.clipboard.writeText=async()=>{};
  await copy();
  assert.ok(get('#wc-toast .wc-copy-check path'));
  ctx.navigator.clipboard.writeText=async()=>{throw Error('blocked');};
  await copy();
  assert.equal(get('#wc-toast .wc-copy-check'),null);
  assert.match(get('#wc-toast').textContent,/Copy failed/);
});

test('unchanged verified re-grab identifies saved parts and never writes an unverified payload',async()=>{
  const {ctx,C,run,get,db,capture,writes}=canvas();
  await capture(C.batchPlan(graph).parts);
  ctx.initial=structuredClone(db.clips);run('state.clips=initial');
  await run('saveCurrentClipboard(false,true)');
  assert.equal(ctx.copies,1);assert.equal(get('#wc-batch'),null);
  assert.equal(get('#wc-toast').dataset.wcStatus,'duplicate');
  assert.match(get('#wc-toast').textContent,/2 nodes already saved/);
  assert.equal(writes.length,1);
  run('state.clips=[]');
  await run('saveCurrentClipboard(false,true)');
  assert.equal(get('#wc-toast').dataset.wcStatus,'error');
  assert.equal(writes.length,1);
});
test('delayed clipboard and transient read failure recover on one shortcut, without overlapping saves',async()=>{
  const {ctx,run,get}=canvas();let reads=0;
  ctx.navigator.clipboard.readText=async()=>{
    if (++reads===2) throw Error('Clipboard busy');
    return reads<6?'previous':graph.content;
  };
  await run('Promise.all([saveCurrentClipboard(false,true),saveCurrentClipboard(false,true)])');
  assert.equal(ctx.copies,1);assert.equal(reads,6);
  assert.equal(get('#wc-batch').querySelectorAll('[data-part]').length,2);
  assert.equal(run('clipboardBusy || savingClipboard'),false);
});
test('mixed preview and New only survive a failed save, then recheck another tab on retry',async()=>{
  const {ctx,run,get,C,capture,db,fail,writes}=canvas();
  const parts=C.batchPlan(graph).parts;
  await capture([parts[0]]);
  ctx.initial=structuredClone(db.clips);run('state.clips=initial');
  await run('saveCurrentClipboard(true,true)');
  assert.match(get('#wc-batch-status').textContent,/1 new · 1 already saved/);
  const newOnly=get('[data-pick=new]');assert.equal(newOnly.hidden,false);newOnly.onclick();
  assert.equal(get('[data-part="0"]').checked,false);assert.equal(get('[data-part="1"]').checked,true);
  get('#wc-batch-group').value='Blue';
  fail();
  const button=get('#wc-batch-save');
  await button.onclick();
  assert.equal(get('#wc-batch-status').dataset.wcStatus,'error');
  assert.equal(get('#wc-batch-group').value,'Blue');assert.equal(button.disabled,false);
  assert.equal(writes.length,1);
  await capture([{...parts[1],group:'Red'}]);
  await Promise.all([button.onclick(),button.onclick()]);
  assert.equal(get('#wc-batch'),null);assert.equal(get('#wc-toast').dataset.wcStatus,'duplicate');
  assert.equal(writes.length,2);assert.equal(db.clips[1].group,'Red');
});
test('navigation while queued edits flush invalidates commit and discards late feedback',async()=>{
  const {run,get,writes,ctx}=canvas();
  await run('saveCurrentClipboard(true,true)');
  let resolve;
  ctx.hold=new Promise(r=>{resolve=r;});
  run('clipStore.flush=()=>hold');
  const pending=get('#wc-batch-save').onclick();
  assert.equal(get('#wc-batch-status').dataset.wcStatus,'working');
  run('++canvasEpoch;closeBatch()');
  resolve(true);await pending;
  assert.equal(writes.length,0);assert.equal(get('#wc-toast'),null);
});
test('a clipboard write in another window during delayed canvas copy cannot be captured after blur',async()=>{
  const {ctx,run,writes,get}=canvas();
  let reads=0;
  ctx.navigator.clipboard.readText=async()=>{
    if (++reads===1) return 'old';
    run('onWindowBlur()');
    return 'unrelated clipboard';
  };
  await run('saveCurrentClipboard(false,false)');
  assert.equal(writes.length,0);
  assert.match(get('#wc-toast').textContent,/Focus changed/);
  assert.equal(run('clipboardBusy || savingClipboard'),false);
});
test('a timed out clipboard read releases the lock and ignores late completion',async()=>{
  const {ctx,run,writes,get}=canvas();
  const schedule=ctx.setTimeout;
  ctx.setTimeout=(fn,ms)=>schedule(fn,ms===6000?0:ms);
  let finish;
  ctx.navigator.clipboard.readText=()=>new Promise(r=>{finish=r;});
  await run('saveCurrentClipboard(true,true)');
  finish(graph.content);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(run('clipboardBusy || savingClipboard'),false);
  assert.equal(writes.length,0);assert.equal(get('#wc-batch'),null);
  assert.match(get('#wc-toast').textContent,/timed out/);
});

test('capture releases its temporary listener on blur without waiting for the copy request',async()=>{
  const {run,ctx,document}=canvas();let finish;
  ctx.pending=new Promise(done=>{finish=done;});
  const remove=document.removeEventListener.bind(document);
  let releases=0;
  document.removeEventListener=(type,...rest)=>{if(type==='copy')++releases;remove(type,...rest);};
  const capture=run('tryCaptureMethod=()=>pending;captureClipboardData()');
  await new Promise(done=>setImmediate(done));
  assert.ok(run('activeCopyListener'));
  run('onWindowBlur()');
  assert.equal(releases,1);
  finish({handled:true});
  await assert.rejects(capture,/Focus changed/);
  assert.equal(releases,1);
});

test('blur during a clipboard write cancels debugger paste, even after focus returns',async()=>{
  const {run,ctx,get}=canvas();let finish;
  ctx.navigator.clipboard.writeText=()=>new Promise(done=>{finish=done;});
  const paste=run("globalThis.sent=0;requestDebuggerPaste=async()=>{sent++};pasteClip({type:'text',content:'hi'},'debugger_ctrlv')");
  run('onWindowBlur()');finish();await paste;
  assert.equal(ctx.sent,0);
  assert.match(get('#wc-toast').textContent,/Focus changed/);
});

test('a late copy completion cannot remount notices on a hidden canvas',async()=>{
  const {ctx,run,get}=canvas();let finish;
  ctx.navigator.clipboard.writeText=()=>new Promise(done=>{finish=done;});
  const paste=run("pasteClip({type:'text',content:'hi'},'copy_only')");
  ctx.window.dispatchEvent(new ctx.window.Event('pagehide'));
  finish();await paste;
  assert.equal(!!get('#wc-toast'),false);
  run("showUndoToast('Retry',()=>{})");
  assert.equal(!!get('#wc-toast'),false);
});

test('direct-child observer repairs a replaced body, cancels drags and detaches on pagehide',()=>{
  const {ctx,document,run}=canvas();
  const instances=[];
  ctx.MutationObserver=class{
    constructor(cb){this.cb=cb;this.targets=[];instances.push(this);}
    observe(target,opts){assert.deepEqual({...opts},{childList:true});this.targets.push(target);}
    disconnect(){this.off=true;}
  };
  ctx.cancelAnimationFrame=()=>{};
  run('globalThis.draws=0;renderDock=()=>{draws++};watchOverlay();state.isDragging=true;state.rafId=17');
  const old=document.body;
  assert.deepEqual(instances[0].targets,[document.documentElement,old]);
  instances[0].cb([{removedNodes:[document.createElement('span')]}]);
  assert.equal(ctx.draws,0);
  old.replaceWith(document.createElement('body'));
  instances[0].cb([{removedNodes:[old]}]);
  assert.equal(instances[0].off,true);
  assert.equal(instances[1].targets[1],document.body);
  assert.equal(ctx.draws,1);
  assert.equal(run('state.isDragging || !!state.rafId'),false);
  ctx.window.dispatchEvent(new ctx.window.Event('pagehide'));
  assert.equal(instances[1].off,true);
});

test('legacy migration cannot overwrite a racing setting saved by a newer tab',async()=>{
  const {run,send,db}=canvas();
  await send({action:'patchSettings',patch:{dockBlur:0}});
  run('normalizeSettings({dockBlur:14,settingsSchemaVersion:5})');
  await new Promise(done=>setImmediate(done));
  assert.equal(db.settings.dockBlur,0);
});
