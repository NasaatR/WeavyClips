// Shared import/export actions for settings and the on-page Library.
(() => {
  const downloads = new Map();
  const pickers = new Set();
  function release(url) {
    if (!downloads.has(url)) return;
    if (typeof clearTimeout === 'function') clearTimeout(downloads.get(url));
    downloads.delete(url);
    URL.revokeObjectURL(url);
  }
  function cleanup() {
    for (const url of downloads.keys()) release(url);
    for (const input of pickers) input.remove();
    pickers.clear();
  }
  globalThis.addEventListener?.('pagehide', cleanup);
  function downloadBlob(blob, filename) {
    const a=document.createElement('a'), url=URL.createObjectURL(blob);
    downloads.set(url, null);
    try {
      a.href=url;
      a.download=filename;
      a.hidden=true;
      a.addEventListener('click', event=>event.stopPropagation(), {once:true});
      document.body.appendChild(a);
      a.click();
      downloads.set(url, setTimeout(()=>release(url),10000));
    } catch (error) {
      release(url);
      throw error;
    } finally { a.remove(); }
  }
  async function exportFile({before=async()=>true,report=()=>{}}={}){
    try{
      if(!await before())throw Error('Save pending changes before exporting');
      const data=await chrome.storage.local.get(['clips','settings','appearancePresets','customDefaults']);
      const payload={schemaVersion:3,clips:data.clips||[],settings:data.settings||{},appearancePresets:data.appearancePresets||[],exportedAt:Date.now()};
      if(data.customDefaults&&typeof data.customDefaults==='object'&&Object.keys(data.customDefaults).length)payload.customDefaults=data.customDefaults;
      const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
      downloadBlob(blob,`weavy-clips-v2-backup-${new Date().toISOString().slice(0,10)}.json`);
      report('Backup download started');return true;
    }catch(error){report('Export failed: '+error.message);return false;}
  }
  async function importFile(file,{before=async()=>true,report=()=>{}}={}){
    try{
      if(!file)return false;
      if(file.size>64*1024*1024)throw Error('Backups must be 64 MB or smaller');
      const data=WeavyClips.validateBackup(JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
      if(!await before())throw Error('Save pending changes before importing');
      const result=await chrome.runtime.sendMessage({action:'importBackup',data});
      if(!result?.success)throw Error(result?.error||'Could not import');
      report(`Imported ${result.added} clips · ${result.skipped} already present`);return true;
    }catch(error){report('Import failed: '+error.message);return false;}
  }
  function chooseFile(options){
    const input=document.createElement('input');input.type='file';input.accept='.json,application/json';input.hidden=true;document.body.appendChild(input);
    pickers.add(input);
    const remove=()=>{pickers.delete(input); input.remove();};
    input.onchange=()=>{const file=input.files[0];remove();importFile(file,options);};
    input.addEventListener('click',event=>event.stopPropagation());
    input.addEventListener('cancel',remove,{once:true});
    try { input.click(); } catch(error) { remove(); options?.report?.('Could not open file picker'); }
  }
  globalThis.WeavyBackup={downloadBlob,exportFile,importFile,chooseFile};
})();
