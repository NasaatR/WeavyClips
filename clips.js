// Shared clip model. Preserve the existing storage format and send only edits.
(() => {
  const fields=['name','type','content','icon','pinned','locked','group','createdAt','updatedAt','usageCount','versions','sortOrder'];
  const safeId=id=>typeof id==='string'&&/^[\w-]{1,128}$/.test(id);
  function isImage(value) {
    if (typeof value !== 'string') return false;
    const prefix=/^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,/i.exec(value);
    if (!prefix) return false;
    const data=value.slice(prefix[0].length).replace(/[\r\n]/g,'');
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return false;
    // Unpadded Base64 may omit one or two equals signs.
    return data.endsWith('=') ? data.length%4===0 : data.length%4!==1;
  }
  const sameVersion=(a,b)=>a===b||(!!a&&!!b&&typeof a==='object'&&typeof b==='object'&&a.id===b.id&&a.type===b.type&&a.content===b.content&&Number(a.savedAt||0)===Number(b.savedAt||0));
  const same=(a,b)=>a===b||(Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>sameVersion(v,b[i])));
  const snapshot=clips=>clips.map(c=>({...c,versions:[...(c.versions||[])]}));
  function diff(before,after){
    const old=new Map(before.map(c=>[c.id,c])),next=new Set(after.map(c=>c.id)),ops=[];
    for(const c of after){const previous=old.get(c.id);if(!previous){ops.push({kind:'add',clip:{...c}});continue;}
      const changes=Object.fromEntries(fields.filter(k=>!same(c[k],previous[k])).map(k=>[k,c[k]]));
      if(Object.keys(changes).length)ops.push({kind:'edit',id:c.id,changes});
    }
    for(const c of before)if(!next.has(c.id))ops.push({kind:'delete',id:c.id});
    return ops;
  }
  function apply(clips,ops,{validate=false}={}){
    const map=new Map(clips.map(c=>[c.id,c]));
    for(const [index,op] of ops.entries()){
      if (validate && map.get(op.id)?.locked && (op.kind==='delete' ||
          (op.kind==='edit' && ['content','type','versions'].some(k=>Object.hasOwn(op.changes||{},k))))) {
        throw Object.assign(Error('Unlock the clip before changing its contents or deleting it'),{blockedIndex:index});
      }
      if(op.kind==='add'){if(!safeId(op.clip?.id))throw Error('Invalid clip ID');if(!map.has(op.clip.id))map.set(op.clip.id,validate?validateBackup({clips:[op.clip]}).clips[0]:{...op.clip});}
      else if(op.kind==='used'){
        if(!safeId(op.id)||!Number.isFinite(op.at))throw Error('Invalid usage event');
        const c=map.get(op.id);
        if(c)map.set(op.id,{...c,usageCount:(Number(c.usageCount)||0)+1,lastUsedAt:Math.max(c.lastUsedAt||0,op.at)});
      }
      else if(op.kind==='delete'){if(!safeId(op.id))throw Error('Invalid clip ID');map.delete(op.id);}
      else if(op.kind==='edit'){
        const current=map.get(op.id);if(!current)continue;
        const changes=Object.fromEntries(fields.filter(k=>Object.hasOwn(op.changes||{},k)).map(k=>[k,op.changes[k]]));
        if (validate) {
          if (['content','type','versions'].some(k=>Object.hasOwn(changes,k)))
            validateBackup({clips:[{...current,...changes}]});
          for(const [key,value] of Object.entries(changes)){
            if(['name','group','icon'].includes(key) && typeof value!=='string') throw Error('Invalid clip metadata');
            if(['locked','pinned'].includes(key) && typeof value!=='boolean') throw Error('Invalid clip flag');
            if(['sortOrder','usageCount','createdAt','updatedAt'].includes(key) && !Number.isFinite(value)) throw Error('Invalid clip number');
          }
        }
        map.set(op.id,{...current,...changes});
      }else throw Error('Unknown clip operation');
    }
    return [...map.values()];
  }
  function validateBackup(data){
    if(!data||!Array.isArray(data.clips)||data.clips.length>50000)throw Error('Invalid clip backup');
    if(data.schemaVersion!=null&&(!Number.isInteger(data.schemaVersion)||data.schemaVersion<1||data.schemaVersion>3))throw Error('Unsupported backup version');
    const ids=new Set();
    const number=value=>Number.isFinite(Number(value)) ? Number(value) : 0;
    const content=c=>{
      if(!c||!['text','json','image'].includes(c.type)||typeof c.content!=='string')throw Error('Invalid clip content');
      if(c.type==='image'&&!isImage(c.content))throw Error('Invalid image clip');
    };
    const clips=data.clips.map(c=>{
      content(c);if(!safeId(c.id)||ids.has(c.id))throw Error('Invalid or duplicate clip ID');ids.add(c.id);
      if(c.name!=null&&typeof c.name!=='string')throw Error('Invalid clip name');
      if(c.versions!=null&&!Array.isArray(c.versions))throw Error('Invalid clip history');
      const versions=(c.versions||[]).map(v=>{content(v);if(!safeId(v.id))throw Error('Invalid version ID');return {id:v.id,type:v.type,content:v.content,savedAt:number(v.savedAt)};});
      return {id:c.id,name:(c.name||'Untitled clip').slice(0,300),type:c.type,content:c.content,icon:typeof c.icon==='string'?c.icon.slice(0,32):'📦',group:typeof c.group==='string'?c.group.slice(0,300):'',pinned:c.pinned!==false,locked:!!c.locked,createdAt:number(c.createdAt),updatedAt:number(c.updatedAt),usageCount:Math.max(0,number(c.usageCount)),lastUsedAt:Number.isFinite(c.lastUsedAt)?c.lastUsedAt:0,sortOrder:number(c.sortOrder),versions};
    });
    if(data.settings!=null&&(typeof data.settings!=='object'||Array.isArray(data.settings)))throw Error('Invalid settings');
    return {...data,clips};
  }
  // Rotating icon sets per clip type
  const JSON_ICONS  = ['📦','🔷','⚡','🎯','💠','🔵','🟣','🟡','🔶','🌀','✨','🎬'];
  const TEXT_ICONS  = ['📝','💬','📄','🗒️','📋','✍️','💡','🔤'];
  const IMAGE_ICONS = ['🖼','📷','🖼️','🎨','📸','🏞️'];

  function getRotatingIcon(type, counters) {
    if (type === 'json') {
      const idx = (counters.jsonIdx || 0) % JSON_ICONS.length;
      return { icon: JSON_ICONS[idx], nextIdx: { ...counters, jsonIdx: (counters.jsonIdx || 0) + 1 } };
    }
    if (type === 'image') {
      const idx = (counters.imageIdx || 0) % IMAGE_ICONS.length;
      return { icon: IMAGE_ICONS[idx], nextIdx: { ...counters, imageIdx: (counters.imageIdx || 0) + 1 } };
    }
    // text type (including fallback)
    const idx = (counters.textIdx || 0) % TEXT_ICONS.length;
    return { icon: TEXT_ICONS[idx], nextIdx: { ...counters, textIdx: (counters.textIdx || 0) + 1 } };
  }

  // No payloads or names in history. A cleared array is different from a
  // profile upgraded from 2.9, which has no history key yet.
  const historyLimit=40;
  function historyFor(clips,raw) {
    if (!raw) {
      const items=clips.filter(c=>c.createdAt>0).reverse().sort((a,b)=>b.createdAt-a.createdAt)
        .slice(0,historyLimit).map(c=>({id:c.id,rev:0}));
      return {revision:0,items};
    }
    const revision=Number.isSafeInteger(raw.revision)&&raw.revision>=0 ? raw.revision : 0;
    const items=[], seen=new Set();
    for (const row of Array.isArray(raw.items)?raw.items:[]) {
      if (!safeId(row?.id) || seen.has(row.id) || !Number.isSafeInteger(row.rev) || row.rev<0 || row.rev>revision) continue;
      seen.add(row.id);
      items.push({id:row.id,rev:row.rev});
      if (items.length===historyLimit) break;
    }
    return {revision,items};
  }
  function recordHistory(stored,clips,added) {
    const prev=historyFor(stored.clips||[],stored.captureHistory);
    const live=new Set(clips.map(c=>c.id)), incoming=new Set(added);
    const revision=prev.revision+1;
    const fresh=[...incoming].filter(id=>live.has(id)).map(id=>({id,rev:revision}));
    const keep=prev.items.filter(row=>live.has(row.id)&&!incoming.has(row.id));
    return {revision,items:[...fresh,...keep].slice(0,historyLimit)};
  }
  function clearHistory(stored,{id,through}) {
    const prev=historyFor(stored.clips||[],stored.captureHistory);
    if ((id!=null&&!safeId(id)) || !Number.isSafeInteger(through) || through<0 || through>prev.revision)
      throw Error('History changed. Reopen History.');
    // Clear only what this client could see. A capture from a racing tab wins.
    return {revision:prev.revision+1,items:prev.items.filter(row=>row.rev>through||(id!=null&&row.id!==id))};
  }
  // Decimal identity, including negative zero. Never merge seeds or split a
  // graph if a number would round during JSON.parse -> JSON.stringify.
  function decimalKey(token) {
    const [digits,exponent='0']=token.replace(/^-/,'').split(/[eE]/);
    const [integer,fraction='']=digits.split('.');
    const significant=(integer+fraction).replace(/^0+/,'');
    if (!significant) return token.startsWith('-')?'-0':'0';
    const mantissa=significant.replace(/0+$/,'');
    const scale=Number(exponent)-fraction.length+significant.length-mantissa.length;
    return (token.startsWith('-')?'-':'')+mantissa+'e'+scale;
  }
  const graphLimit=4*1024*1024;
  function checkedJSON(source,sortKeys=false) {
    if (source.length>graphLimit) throw Error('Large selection');
    const parsed=JSON.parse(source);
    // JSON.parse collapses repeated keys. Count member separators outside
    // strings and compare against the keys that survived. Check every
    // original numeric literal even on Chrome without reviver context.
    let members=0;
    const tokens=/[":\d-]/g, number=/[-+\d.eE]+/y;
    const stringEnd=/[\\"]/g;
    let token;
    while ((token=tokens.exec(source))) {
      if (token[0]==='"') {
        stringEnd.lastIndex=tokens.lastIndex;
        while (stringEnd.exec(source)[0]!=='"') ++stringEnd.lastIndex;
        tokens.lastIndex=stringEnd.lastIndex;
      } else if (token[0]===':') ++members;
      else {
        number.lastIndex=token.index;
        const raw=number.exec(source)[0], value=Number(raw);
        if (raw.length>128||!Number.isFinite(value)||Math.abs(value)>Number.MAX_SAFE_INTEGER||
            (raw!==String(value)&&decimalKey(raw)!==decimalKey(String(value)))) throw Error('Unsafe number');
        tokens.lastIndex=number.lastIndex;
      }
    }
    let count=0;
    function inspect(value,depth) {
      if (++count>150000 || depth>80) throw Error('Complex selection');
      if (!value || typeof value!=='object') return value;
      if (Array.isArray(value)) {
        for (let i=0;i<value.length;i++) value[i]=inspect(value[i],depth+1);
        return value;
      }
      const keys=Object.keys(value);
      members-=keys.length;
      const target=sortKeys ? Object.create(null) : value;
      if (sortKeys) keys.sort();
      for (const key of keys) target[key]=inspect(value[key],depth+1);
      return target;
    }
    const result=inspect(parsed,0);
    if (members) throw Error('Repeated JSON keys');
    return result;
  }

  // This is a comparison key only. Never replace the clipboard payload or
  // store fingerprints. Array order, type, prompts, node IDs and links matter.
  function comparisonKey(type,content) {
    if (type==='json') {
      try { return JSON.stringify(checkedJSON(content,true)); }
      catch { return null; } // Ambiguous or oversized JSON: exact matches only.
    }
    if (type==='image' && isImage(content)) {
      const comma=content.indexOf(',');
      return content.slice(0,comma).toLowerCase().replace('/jpg;','/jpeg;')+','+
        content.slice(comma+1).replace(/[\r\n]/g,'').replace(/=+$/,'');
    }
    return null;
  }

  function duplicateMatches(before,items,allow=false) {
    if (allow || (!before.length && items.length===1)) return items.map(()=>null);
    const exact=new Map(), normalized=new Map();
    const bucket=(index,type)=>{
      if (!index.has(type)) index.set(type,new Map());
      return index.get(type);
    };
    for (const item of items) bucket(exact,item.type).set(item.content,null);
    // Exact re-grabs are the common case. Skip graph parsing entirely if
    // everything is already present, and never inspect unrelated media.
    for (const clip of before) {
      const wanted=exact.get(clip.type);
      if (wanted?.get(clip.content)===null) wanted.set(clip.content,clip.id);
    }
    const keys=items.map(item=>{
      if (exact.get(item.type).get(item.content)) return null;
      const key=comparisonKey(item.type,item.content);
      if (key!==null) bucket(normalized,item.type).set(key,null);
      return key;
    });
    let missing=0;
    for (const map of normalized.values()) missing+=map.size;
    // Keep comparison work bounded for huge profiles. Byte-identical matches
    // above are unconditional. Prefer the most recent structural matches.
    let remaining=16*1024*1024;
    for (let i=before.length-1;i>=0 && missing && remaining>0;i--) {
      const clip=before[i], wanted=normalized.get(clip.type);
      if (!wanted || typeof clip.content!=='string' || clip.content.length>remaining) continue;
      remaining-=clip.content.length;
      const key=comparisonKey(clip.type,clip.content);
      if (wanted.get(key)===null) { wanted.set(key,clip.id); --missing; }
    }
    return items.map(({id,type,content},i)=>{
      const key=keys[i], raw=exact.get(type), canonical=normalized.get(type);
      const match=raw.get(content) ?? canonical?.get(key);
      if (match!=null) return match;
      raw.set(content,id);
      if (key!==null) canonical.set(key,id);
      return null;
    });
  }

  function planCapture(stored,items,now=Date.now()) {
    if (!Array.isArray(items) || !items.length || items.length>100) throw Error('Select 1–100 clips');
    const before=stored.clips||[], ids=new Map(before.map(c=>[c.id,c]));
    const allow=stored.settings?.duplicateBehavior==='allow';
    const seen=new Set(), added=[], skipped=[];
    for (const item of items) {
      if (!safeId(item?.id) || seen.has(item.id) || typeof item.content!=='string' || !item.content ||
          typeof item.name!=='string' || (item.group!==undefined&&typeof item.group!=='string') ||
          (item.pinned!==undefined&&typeof item.pinned!=='boolean')) throw Error('Invalid capture');
      seen.add(item.id);
      const {id,type,content}=item;
      if (!['text','image','json'].includes(type) || (type==='image'&&!isImage(content))) throw Error('Invalid capture format');
      const existing=ids.get(id);
      if (existing && (existing.content!==content || existing.type!==type)) throw Error('Clip ID conflict');
    }
    const matches=duplicateMatches(before,items,allow);
    let order=before.reduce((n,c)=>Math.max(n,Number(c.sortOrder)||0),-1);
    let counters=stored.iconCounters||{};
    for (const [i,item] of items.entries()) {
      const {id,name,type,content,group='',pinned=true}=item;
      const duplicate=ids.has(id)?id:matches[i];
      if (duplicate) { skipped.push(duplicate); continue; }
      const {icon,nextIdx}=getRotatingIcon(type,counters);
      counters=nextIdx;
      added.push({id,name:name.trim().slice(0,300)||'Untitled clip',type,content,icon,pinned,group:group.trim().slice(0,300),
        locked:false,versions:[],usageCount:0,lastUsedAt:0,sortOrder:++order,createdAt:now,updatedAt:now});
    }
    if (added.length && before.length+added.length>50000) throw Error('The library is full. Export and free up space.');
    const clips=[...before,...added], saved=added.map(c=>c.id);
    const revision=(Number(stored.clipsRevision)||0)+(saved.length?1:0);
    const values=saved.length?{clips,clipsRevision:revision,iconCounters:counters,
      captureHistory:recordHistory(stored,clips,saved)}:null;
    return {values,reply:{saved,skipped,revision}};
  }

  // Split only a recognized graph envelope on explicit request. Preserve
  // exact bytes for the intact option, including unfamiliar clipboard formats.
  function batchPlan(data) {
    const whole={...data,name:'Selection',id:crypto.randomUUID()};
    const intact=hint=>({whole,parts:[],hint});
    if (data.type!=='json') return intact('One clipboard item. Copy a multi-node graph to split it.');
    if (data.content.length>graphLimit) return intact('Large selection. Keep the original graph together.');
    let root;
    try { root=checkedJSON(data.content); }
    catch { return intact('Keep the original clipboard format, keys and numeric precision.'); }
    const paths=['data','graph','clipboard'].filter(k=>Array.isArray(root?.[k]?.nodes));
    if (paths.length>1 || (paths.length && Array.isArray(root?.nodes)))
      return intact('Multiple graphs. Save together to keep them all.');
    const path=paths[0];
    const graph=path?root[path]:root;
    const array=Array.isArray(graph);
    const nodes=array?graph:graph?.nodes;
    if (!Array.isArray(nodes)||nodes.length<2) return intact('No separate nodes found. Save the original selection.');
    whole.name='Selection · '+nodes.length+' nodes';
    if (nodes.length>100) return intact('Select up to 100 nodes to split the graph.');
    const scalar=x=>(typeof x==='string'&&x.trim()!=='')||Number.isSafeInteger(x);
    if (nodes.some(n=>!scalar(n?.id)||n.parentId!=null||n.parentNode!=null||n.groupId!=null||Array.isArray(n.nodes)||Array.isArray(n.children)) ||
        new Set(nodes.map(n=>String(n.id))).size!==nodes.length)
      return intact('Nested or ambiguous nodes. Save together to preserve the group.');
    const edgeKeys=['edges','links','connections'];
    const collections=edgeKeys.filter(key=>Object.hasOwn(graph,key));
    const validEdges=key=>Array.isArray(graph[key]) && graph[key].every(e=>scalar(e?.source)&&scalar(e?.target));
    if (collections.some(key=>!validEdges(key)) || 'nodesById' in graph || 'nodesById' in root ||
        [graph.groups,root?.groups].some(g=>g!=null&&(!Array.isArray(g)||g.length)) ||
        (path && edgeKeys.some(key=>key in root)))
      return intact('Unrecognized connections. Save together to keep them.');
    // Index self-links once. Unknown endpoints can represent a partially
    // copied graph and cannot safely be discarded during splitting.
    const nodeIds=new Set(nodes.map(n=>String(n.id))), loops=new Map();
    for (const key of collections) {
      const byNode=new Map();
      for (const edge of graph[key]) {
        const source=String(edge.source),target=String(edge.target);
        if (!nodeIds.has(source) || !nodeIds.has(target))
          return intact('Links outside the selection. Save together to keep them.');
        if (source!==target) continue;
        if (!byNode.has(source)) byNode.set(source,[]);
        byNode.get(source).push(edge);
      }
      loops.set(key,byNode);
    }
    const parts=[];
    let size=0;
    try {
      for (const [i,node] of nodes.entries()) {
        const part=array?[node]:{...graph,nodes:[node]};
        for (const key of collections)
          part[key]=loops.get(key).get(String(node.id))||[];
        const content=JSON.stringify(path?{...root,[path]:part}:part);
        size+=content.length;
        if(size>8*1024*1024) return intact('Splitting would repeat too much data. Save the original selection.');
        const label=[node.data?.label,node.data?.name,node.label,node.name,node.type]
          .find(v=>typeof v==='string'&&v.trim())||'Node';
        parts.push({type:'json',content,id:crypto.randomUUID(),name:label.trim().slice(0,96)+' · '+String(i+1).padStart(2,'0')});
      }
    } catch { return intact('Complex graph. Save together to keep its structure.'); }
    return {whole,parts,hint:collections.some(key=>graph[key].length)?'Separate clips omit links between nodes. Save together to keep all links.':'One clip per selected node, in clipboard order.'};
  }
  async function capture(items) {
    const reply=await chrome.runtime.sendMessage({action:'captureClips',items});
    if (!reply?.success) throw Error(reply?.error||'Could not save this selection');
    return reply;
  }

  class Client {
    constructor({get,set,send=msg=>chrome.runtime.sendMessage(msg),status=()=>{}}){Object.assign(this,{get,set,send,status,base:[],server:[],serverRevision:0,pending:[],revision:0,timer:null,active:null});}
    reset(clips,revision=0){this.base=snapshot(clips);this.server=snapshot(clips);this.serverRevision=this.revision=Number(revision)||0;}
    commit(clips){
      const current=new Map(this.get().map(c=>[c.id,c]));
      const next=clips.map(c=>current.has(c.id)?Object.assign(current.get(c.id),c):c);
      this.set(next);this.base=snapshot(next);
    }
    save(immediate=false){
      const current=this.get(),ops=diff(this.base,current);this.base=snapshot(current);
      if(ops.length)this.pending.push(ops);
      clearTimeout(this.timer);
      if(immediate)return this.flush();
      if(this.pending.length)this.timer=setTimeout(()=>this.flush(),120);
      return Promise.resolve(true);
    }
    receive(clips,revision=0){
      if(Number(revision)<this.revision)return;
      this.revision=Number(revision)||0;
      this.server=snapshot(Array.isArray(clips)?clips:[]);this.serverRevision=this.revision;
      const local=diff(this.base,this.get());
      const merged=apply(snapshot(this.server),[...this.pending.flat(),...local]);
      this.commit(merged);
      if(local.length)this.pending.push(local);
    }
    flush(){
      clearTimeout(this.timer);
      if(this.active)return this.active;
      if(!this.pending.length)return Promise.resolve(true);
      this.status('saving');
      this.active=Promise.resolve().then(async()=>{
        try{
          let conflict=false;
          while(this.pending.length){
            const count=this.pending.length,operations=this.pending.slice(0,count).flat();
            const result=await this.send({action:'patchClips',operations});
            if(!result?.success && Number.isInteger(result?.blockedIndex) && operations[result.blockedIndex]){
              // A lock acquired from another window outranks a stale edit.
              // Drop only the rejected operation and rebase remaining work.
              const current=await chrome.storage.local.get(['clips','clipsRevision']);
              operations.splice(result.blockedIndex,1);
              this.pending.splice(0,count,...(operations.length?[operations]:[]));
              this.receive(current.clips||[],current.clipsRevision);
              conflict=true;
              continue;
            }
            if(!result?.success)throw Error(result?.error||'Could not save clips');
            this.revision=Math.max(this.revision,Number(result.revision)||0);
            this.pending.splice(0,count);
            if(this.serverRevision>=Number(result.revision)){
              const local=diff(this.base,this.get());
              const merged=apply(snapshot(this.server),[...this.pending.flat(),...local]);
              this.commit(merged);
              if(local.length)this.pending.push(local);
            }
          }
          this.status(conflict?'locked':'saved');return !conflict;
        }catch(error){this.status('error',error);return false;}
      }).finally(()=>{this.active=null;});
      return this.active;
    }
  }
  // The worker serializes usage deltas. Two windows copying the same clip
  // must not both write the same absolute counter.
  async function used(clip){
    try {
      const result=await chrome.runtime.sendMessage({action:'patchClips',operations:[{kind:'used',id:clip.id,at:Date.now()}]});
      return !!result?.success;
    } catch { return false; }
  }
  globalThis.WeavyClips={Client,diff,apply,validateBackup,isImage,used,historyLimit,historyFor,recordHistory,clearHistory,planCapture,batchPlan,duplicateMatches,capture};
})();
