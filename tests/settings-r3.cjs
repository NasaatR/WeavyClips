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
  assert.doesNotMatch(p.clipboard.text,/Мозаика|SENTINEL/);
});
