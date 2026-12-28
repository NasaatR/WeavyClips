// Shared clipboard and file representations. Never fetch a clip URL.
(() => {
  const IMAGE = /^image\/(png|jpe?g|webp|gif|avif|bmp)$/i;
  const extensions = { 'image/jpeg':'jpg', 'image/jpg':'jpg' };
  const extension = mime => extensions[mime] || mime.slice(6);
  const clipText = clip => typeof clip.content === 'string' ? clip.content : JSON.stringify(clip.content);
  function textData(content) {
    if (!content) return null;
    try { JSON.parse(content); return {type:'json',content}; }
    catch { return {type:'text',content}; }
  }
  function encode(blob) {
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reader.onabort = () => reject(reader.error || Error('Could not read image'));
      reader.readAsDataURL(blob);
    });
  }
  function decode(url) {
    if (!WeavyClips.isImage(url)) throw Error('Unsupported or damaged image');
    const comma = url.indexOf(',');
    const type = url.slice(5,comma-7).toLowerCase().replace(/^image\/jpg$/,'image/jpeg');
    const encoded = url.slice(comma+1);
    let bytes;
    try {
      if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(encoded);
      else {
        const raw = atob(encoded);
        bytes = new Uint8Array(raw.length);
        for (let i=0; i<raw.length; i++) bytes[i]=raw.charCodeAt(i);
      }
    } catch { throw Error('Damaged image data'); }
    if (!bytes.length) throw Error('Empty image');
    return new Blob([bytes],{type});
  }
  async function read() {
    const api = navigator.clipboard;
    if (!api) throw Error('Clipboard unavailable. Focus this tab and retry.');
    let error;
    if (api.read) {
      try {
        for (const item of await api.read()) {
          const types = [...item.types];
          const supported = [...types.filter(t=>IMAGE.test(t)), 'web application/json','application/json','text/plain'];
          for (const type of supported) {
            if (!types.includes(type)) continue;
            try {
              const blob = await item.getType(type);
              if (!blob.size) continue;
              if (IMAGE.test(type)) {
                const content = await encode(blob.type === type ? blob : blob.slice(0,blob.size,type));
                if (WeavyClips.isImage(content)) return {type:'image',content};
              } else {
                const data = textData(await blob.text());
                if (data) return data;
              }
            } catch (e) { error = e; }
          }
        }
      } catch (e) { error = e; }
    }
    if (api.readText) {
      try { return textData(await api.readText()); } catch (e) { error = e; }
    }
    if (error) throw Error('Clipboard read blocked. Focus this tab and retry.');
    return null;
  }
  async function png(blob) {
    if (blob.type==='image/png') return blob;
    const image = await createImageBitmap(blob);
    let canvas;
    try {
      canvas = new OffscreenCanvas(image.width,image.height);
      canvas.getContext('2d').drawImage(image,0,0);
      return await canvas.convertToBlob({type:'image/png'});
    } finally { image.close(); if (canvas) canvas.width=canvas.height=0; }
  }
  // Keep the foreground gesture on all supported Chrome versions. On 157+
  // the extension worker can also write when the document API is unavailable.
  let writeEpoch=0;
  async function write(clip,{allowWorker=true}={}) {
    const epoch=++writeEpoch;
    const type=clip.type, content=clipText(clip);
    const blob=type==='image' ? await png(decode(content)) : null;
    if (epoch!==writeEpoch) throw Error('A newer copy took priority');
    const api=navigator.clipboard;
    const supported=blob ? api?.write && typeof ClipboardItem==='function' : api?.writeText;
    try {
      if (!supported) throw Error('Clipboard unavailable. Focus this tab and retry.');
      if (blob) await api.write([new ClipboardItem({'image/png':blob})]);
      else await api.writeText(content);
    } catch (error) {
      if (!allowWorker || epoch!==writeEpoch || (supported && error.name!=='NotAllowedError') ||
          !globalThis.chrome?.runtime?.sendMessage || globalThis.document?.hasFocus?.()===false ||
          globalThis.document?.visibilityState==='hidden') throw error;
      const ack=await chrome.runtime.sendMessage({action:'writeClipboard',type,content});
      if (!ack?.success) throw Error(ack?.error||error.message);
    }
    return blob || {type,content};
  }
  const writeText=content=>write({type:'text',content});
  // Snapshot every offered flavor before debugger paste. Never degrade an
  // unsupported rich clipboard into just its text during a best-effort restore.
  async function snapshot() {
    const api=navigator.clipboard;
    if (!api?.read || !api.write || typeof ClipboardItem==='undefined') return null;
    const items=await api.read();
    if (items.length!==1 || !items[0].types.length) return null;
    const parts={};
    for (const type of items[0].types) {
      if (!['text/plain','text/html','image/png'].includes(type)) return null;
      parts[type]=await items[0].getType(type);
    }
    return new ClipboardItem(parts);
  }
  async function sameBytes(first,second) {
    if (first.size!==second.size) return false;
    // Bound temporary memory for high-resolution clips.
    const block=1024*1024;
    for (let offset=0;offset<first.size;offset+=block) {
      const [a,b]=await Promise.all([first,second].map(async blob=>
        new Uint8Array(await blob.slice(offset,offset+block).arrayBuffer())));
      for(let i=0;i<a.length;i++) if (a[i]!==b[i]) return false;
    }
    return true;
  }
  async function samePixels(first,second) {
    if (typeof createImageBitmap!=='function' || typeof OffscreenCanvas!=='function') return false;
    let a,b,canvas;
    try {
      a=await createImageBitmap(first);
      b=await createImageBitmap(second);
      if (a.width!==b.width || a.height!==b.height) return false;
      const rows=Math.max(1,Math.min(a.height,Math.floor(262144/a.width)));
      canvas=new OffscreenCanvas(a.width,rows);
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)return false;
      ctx.globalCompositeOperation='copy';
      const strip=(image,y,h)=>{
        ctx.drawImage(image,0,y,a.width,h,0,0,a.width,h);
        return new Uint32Array(ctx.getImageData(0,0,a.width,h).data.buffer);
      };
      for(let y=0;y<a.height;y+=rows){
        const h=Math.min(rows,a.height-y);
        const x=strip(a,y,h),z=strip(b,y,h);
        for(let i=0;i<x.length;i++)if(x[i]!==z[i])return false;
      }
      return true;
    } catch { return false; }
    finally {
      a?.close();b?.close();
      if(canvas){canvas.width=0;canvas.height=0;}
    }
  }
  async function onlyFlavor(type){
    const [item,...rest]=await navigator.clipboard.read();
    return !rest.length && item?.types.length===1 && item.types[0]===type ? item.getType(type) : null;
  }
  async function restore(previous, ours) {
    if (!previous || !ours) return false;
    const type = ours instanceof Blob ? 'image/png' : 'text/plain';
    const current=await onlyFlavor(type);
    if(!current)return false;
    if (type==='text/plain') {
      if (await current.text() !== ours.content) return false;
      const latest=await onlyFlavor(type);
      if (!latest || await latest.text() !== ours.content) return false;
    } else {
      // Chrome may re-encode PNGs. Fall back to an exact decoded comparison,
      // then check again in case another copy occurred during image decoding.
      if (!await sameBytes(ours,current) && !await samePixels(ours,current)) return false;
      const latest=await onlyFlavor(type);
      if(!latest || !await sameBytes(current,latest)) return false;
    }
    await navigator.clipboard.write([previous]);
    return true;
  }
  function transfer(clip) {
    const dt = new DataTransfer();
    if (clip.type==='image') {
      const blob=decode(clip.content);
      dt.items.add(new File([blob],fileName(clip.name,extension(blob.type)),{type:blob.type}));
    } else {
      const text=clipText(clip);
      dt.setData('text/plain',text);
      if (clip.type==='json') dt.setData('application/json',text);
    }
    return dt;
  }
  function cleanStem(name) {
    return String(name||'').normalize('NFC')
      .replace(/[\x00-\x1f\x7f-\x9f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ud800-\udfff<>:"/\\|?*]+/gu,'_')
      .replace(/^[.\s]+|[.\s]+$/gu,'')
      .replace(/(?:\.(?:png|jpe?g|webp|gif|bmp|avif|txt|json))+$/i,'')
      .replace(/[.\s]+$/gu,'');
  }
  function fileName(name,ext,sequence='') {
    if (!/^(?:png|jpg|jpeg|webp|gif|bmp|avif|txt|json)$/.test(ext)) throw Error('Unsupported file format');
    const chars=Array.from(cleanStem(name));
    // 60 Unicode scalars leave space for the suffix even on 255-byte filesystems.
    // Preserve the tail of long custom exports, including their sequence number.
    let stem=chars.slice(0,60).join('');
    if (chars.length>60 && sequence) {
      stem=chars.slice(0,34).join('')+'_'+chars.slice(-25).join('');
      if (!stem.endsWith(sequence) && !stem.startsWith(sequence)) stem=Array.from(stem).slice(0,59-sequence.length).join('')+'_'+sequence;
    }
    stem=stem.replace(/[.\s]+$/gu,'') || 'clip';
    if (/^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])\s*(?:\.|$)/i.test(stem)) stem='_'+stem;
    return stem+'.'+ext;
  }
  function nextNumber(last) {
    if (last == null) return 1;
    if (!Number.isSafeInteger(last) || last<0 || last===Number.MAX_SAFE_INTEGER)
      throw Error('Invalid download counter. Choose a template without {n}.');
    return last+1;
  }
  function formatName(clip,ext,template='{name}',number=1,date=new Date()) {
    const checked=WeavyDefaults.templateEntry(template);
    if (!checked.valid) throw Error(checked.reason);
    const pad=n=>String(n).padStart(2,'0');
    const name=cleanStem(clip.name)||'clip', group=cleanStem(clip.group);
    const values={
      name,shot:name,project:group||'Weavy',group:group||'Ungrouped',type:clip.type,
      date:[date.getFullYear(),pad(date.getMonth()+1),pad(date.getDate())].join('-'),
      time:[date.getHours(),date.getMinutes(),date.getSeconds()].map(pad).join('-'),
      n:String(number).padStart(3,'0')
    };
    const expand=()=>checked.value.replace(/\{([a-z]+)\}/g,(_,key)=>values[key]);
    let result=expand();
    // Share space between long group and shot names before cropping the
    // full stem. A long group must not hide a short shot or the date.
    if (Array.from(result).length>60 && checked.value.includes('{n}')) {
      const variable=/\{(project|group|shot|name)\}/g;
      const keys=Array.from(checked.value.matchAll(variable),m=>m[1]);
      let room=60-Array.from(result).length+keys.reduce((sum,key)=>sum+Array.from(values[key]).length,0);
      const fields=[...new Set(keys)].sort((a,b)=>Array.from(values[a]).length-Array.from(values[b]).length);
      let slots=keys.length;
      for (const key of fields) {
        const count=keys.filter(k=>k===key).length;
        const chars=Array.from(values[key]).slice(0,Math.max(1,Math.floor(room/slots)));
        values[key]=chars.join('');
        room-=chars.length*count;
        slots-=count;
      }
      result=expand();
    }
    return fileName(result,ext,checked.value.includes('{n}')?values.n:'');
  }
  function download(clip,template='{name}',number=1) {
    const image = clip.type==='image', json = clip.type==='json';
    const blob=image ? decode(clip.content) : new Blob([clipText(clip)],{type:json?'application/json':'text/plain;charset=utf-8'});
    const name=formatName(clip,image ? extension(blob.type) : json?'json':'txt',template,number);
    WeavyBackup.downloadBlob(blob,name);
    return name;
  }
  async function downloadConfigured(clip,settings) {
    // Bind to the click, even if another window edits the clip while the
    // service worker reserves the next number. Never send media to the allocator.
    const source={type:clip.type,name:clip.name,content:clip.content,group:clip.group};
    const template=settings.filenameTemplate ?? WeavyDefaults.settings.filenameTemplate;
    const valid=WeavyDefaults.templateEntry(template);
    if (!valid.valid) throw Error(valid.reason);
    let number=1;
    if (template.includes('{n}')) {
      const ack=await chrome.runtime.sendMessage({action:'reserveDownloadNumber'});
      if (!ack?.success || !Number.isSafeInteger(ack.number) || ack.number<1)
        throw Error(ack?.error||'Could not reserve a download number');
      number=ack.number;
    }
    return download(source,template,number);
  }
  globalThis.WeavyTransfer=Object.freeze({read,write,writeText,snapshot,restore,transfer,decode,download,fileName,
    downloadConfigured,formatName,nextNumber});
})();
