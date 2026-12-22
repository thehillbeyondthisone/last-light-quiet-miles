const DB_NAME='z31-cassette-wallet-v1';
const STORE='cassettes';
const backendQueues=new WeakMap();
const validSavedCassette=row=>row&&/^local-[a-f0-9]{64}$/.test(row.id)&&typeof row.title==='string'&&row.blob instanceof Blob&&row.blob.size>0;

// Audio stays in this browser's IndexedDB. Receipts store only a stable tape id.
export function createCassetteStore(indexedDB){
  if(arguments.length===0)try{indexedDB=globalThis.indexedDB;}catch{indexedDB=null;}
  let database;
  function open(){
    if(!database)database=new Promise((resolve,reject)=>{
      if(!indexedDB){reject(new Error('Browser storage is unavailable'));return;}
      const request=indexedDB.open(DB_NAME,1);
      request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'id'});
      request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
      request.onerror=()=>reject(request.error||new Error('Could not open the cassette wallet'));
      request.onblocked=()=>reject(new Error('Close another copy of the drive to update the cassette wallet'));
    });
    return database;
  }
  async function transaction(mode,run){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,mode),request=run(tx.objectStore(STORE));
      tx.oncomplete=()=>resolve(request.result);
      tx.onerror=()=>reject(tx.error||request.error||new Error('Cassette storage failed'));
      tx.onabort=()=>reject(tx.error||new Error('Cassette storage was interrupted'));
    });
  }
  async function put(entry,{maxSaved=8,maxBytes=128*1024*1024}={}){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE),read=store.getAll();let failure;
      read.onsuccess=()=>{
        const others=read.result.filter(row=>row.id!==entry.id&&validSavedCassette(row));
        if(others.length>=maxSaved||others.reduce((sum,row)=>sum+row.blob.size,0)+entry.blob.size>maxBytes){
          failure=new Error('The saved cassette wallet is full');failure.name='CassetteCapacityError';tx.abort();return;
        }
        store.put(entry);
      };
      tx.oncomplete=()=>resolve(true);
      tx.onerror=tx.onabort=()=>reject(failure||tx.error||new Error('Cassette storage failed'));
    });
  }
  return{all:()=>transaction('readonly',store=>store.getAll()),put,remove:id=>transaction('readwrite',store=>store.delete(id))};
}

export async function cassetteFileId(blob){
  const digest=await globalThis.crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return 'local-'+Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function createCassetteLibrary({backend=createCassetteStore(),maxSaved=8,maxBytes=128*1024*1024,maxEntries=16,now=()=>Date.now()}={}){
  const tapes=new Map();let status='loading',error=null;
  const valid=validSavedCassette;
  const ready=Promise.resolve().then(()=>backend.all()).then(rows=>{
    for(const row of Array.isArray(rows)?rows:[]){
      // Older tabs may already have saved more than today's intake budget.
      // Keep every valid promise visible; apply limits to new writes only.
      if(!valid(row))continue;
      tapes.set(row.id,{...row,title:row.title.slice(0,120),size:row.blob.size,saved:true});
    }
  }).catch(()=>{error='Browser storage is unavailable. Added tapes will stay for this session.';}).finally(()=>{status='ready';});
  function serialize(work){const next=(backendQueues.get(backend)||Promise.resolve()).then(work);backendQueues.set(backend,next.catch(()=>{}));return next;}
  function snapshot(){return{status,error,entries:[...tapes.values()].map(({id,title,size,saved,addedAt})=>({id,title,size,saved,addedAt,source:'local',available:true}))};}
  return{ready,snapshot,get:id=>tapes.get(id)||null,
    add(blob,title=blob?.name||'Untitled cassette'){return serialize(async()=>{
      await ready;
      if(!(blob instanceof Blob)||!blob.size)throw new Error('Choose an audio file with some music in it');
      if(blob.size>150*1024*1024)throw new Error('Choose an audio file under 150 MB');
      const id=await cassetteFileId(blob),existing=tapes.get(id);
      if(existing?.saved)return {...snapshot().entries.find(entry=>entry.id===id)};
      if(!existing&&tapes.size>=maxEntries)throw new Error('The cassette wallet is full. Remove a tape before adding another.');
      const entry=existing||{id,title:String(title).slice(0,120),size:blob.size,blob,addedAt:now(),saved:false};
      let saved=[...tapes.values()].filter(tape=>tape.saved);
      try{
        saved=(await backend.all()).filter(valid);
        const duplicate=saved.find(tape=>tape.id===id);
        if(duplicate){tapes.set(id,{...duplicate,size:duplicate.blob.size,saved:true});return {...snapshot().entries.find(tape=>tape.id===id)};}
      }catch{/* A storage failure still permits an honest session-only tape. */}
      if(saved.length<maxSaved&&saved.reduce((sum,tape)=>sum+tape.blob.size,0)+entry.size<=maxBytes){
        try{await backend.put({...entry,saved:undefined},{maxSaved,maxBytes});entry.saved=true;error=null;}
        catch(cause){error=cause?.name==='CassetteCapacityError'?'The saved wallet is full. This tape is playable for this session.':'This tape could not be saved in browser storage. It is playable for this session.';}
      }else error='The saved wallet holds eight tapes and 128 MB. This tape is playable for this session.';
      tapes.set(id,entry);return {...snapshot().entries.find(tape=>tape.id===id)};
    });},
    remove(id){return serialize(async()=>{
      await ready;const entry=tapes.get(id);if(!entry)return false;
      if(entry.saved)await backend.remove(id);
      tapes.delete(id);error=null;return true;
    });},
  };
}
