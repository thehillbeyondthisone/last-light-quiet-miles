import {appendFile, mkdir, open} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const projectRoot=fileURLToPath(new URL('../../',import.meta.url));
const localHosts=new Set(['localhost','127.0.0.1','[::1]']);
const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
const maxBody=512*1024;

// Source fingerprint includes uncommitted work, unlike a Git revision alone.
export function sourceRevision(root=projectRoot){
  const hash=createHash('sha256');
  for(const folder of ['src/xr-lite','src/z31']){
    for(const name of readdirSync(path.join(root,folder)).filter(n=>/\.(js|css)$/.test(n)).sort()){
      hash.update(`${folder}/${name}\0`);hash.update(readFileSync(path.join(root,folder,name)));
    }
  }
  hash.update(readFileSync(path.join(root,'xr-lite.html')));
  return hash.digest('hex').slice(0,16);
}

export function createQuestMiddleware({root=projectRoot,outputDir=path.join(root,'evidence/quest3-usb')}={}){
  const sessions=new Map();
  const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
  return async function questMiddleware(req,res,next){
    const pathname=new URL(req.url,'http://localhost').pathname;
    if(!['/__quest/status','/__quest/profile'].includes(pathname))return next();
    let host,origin;
    try{host=new URL(`http://${req.headers.host}`).hostname;origin=req.headers.origin?new URL(req.headers.origin):null;}catch{return json(res,403,{error:'Local development requests only'});}
    if(!localHosts.has(host)||(origin&&(!localHosts.has(origin.hostname)||origin.host!==req.headers.host)))return json(res,403,{error:'Same-origin localhost requests only'});
    if(pathname==='/__quest/status'){
      if(req.method!=='GET')return json(res,405,{error:'Use GET'});
      return json(res,200,{app:'xr-lite-quest-dev',schemaVersion:1,revision:sourceRevision(root),capture:'Browser XR cadence and JS CPU only; hardware GPU/compositor metrics require Meta tooling.',sessions:[...sessions.values()].map(({id,records,ended,lastRecordAt})=>({id,records,ended,lastRecordAt}))});
    }
    if(req.method!=='POST')return json(res,405,{error:'Use POST'});
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'Use application/json'});
    if(Number(req.headers['content-length']||0)>maxBody)return json(res,413,{error:'Capture batch too large'});
    try{
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>maxBody){json(res,413,{error:'Capture batch too large'});return;}chunks.push(chunk);}
      let record;try{record=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{return json(res,400,{error:'Invalid JSON'});}
      if(record?.schemaVersion!==1||!idPattern.test(record.id||'')||!['header','chunk','end'].includes(record.type)||!Number.isSafeInteger(record.sequence)||record.sequence<0)return json(res,400,{error:'Invalid capture record'});
      let session=sessions.get(record.id);
      const digest=createHash('sha256').update(JSON.stringify(record)).digest('hex');
      const receipt=session?.receipts.get(record.sequence);
      if(receipt){
        if(receipt!==digest)return json(res,409,{error:'Capture sequence has conflicting content'});
        await session.pending;return json(res,200,{ok:true,id:record.id,records:session.records,duplicate:true});
      }
      if(record.type==='header'){
        if(record.sequence!==0)return json(res,400,{error:'Header sequence must be zero'});
        if(session)return json(res,409,{error:'Capture already exists'});
        if(sessions.size>=128){const ended=[...sessions.values()].find(s=>s.ended);if(ended)sessions.delete(ended.id);else return json(res,429,{error:'Too many active captures'});}
        await mkdir(outputDir,{recursive:true});
        const file=path.join(outputDir,`${record.id}.ndjson`);
        // Exclusive creation also refuses an existing file or symlink.
        const handle=await open(file,'ax');await handle.close();
        session={id:record.id,file,records:0,ended:false,lastRecordAt:null,pending:Promise.resolve(),receipts:new Map()};sessions.set(record.id,session);
      }else if(!session)return json(res,409,{error:'Send a header first (or restart recording after a server restart)'});
      if(session.ended)return json(res,409,{error:'Capture already ended'});
      if(record.type==='chunk'&&(!Array.isArray(record.samples)||record.samples.length>2000||!Array.isArray(record.events)||record.events.length>2000))return json(res,400,{error:'Invalid or excessive capture batch'});
      if(session.receipts.size>=20000)return json(res,429,{error:'Capture record limit reached; start a new recording'});
      session.receipts.set(record.sequence,digest);
      const saved={...record,receivedAt:new Date().toISOString(),...(record.type==='header'?{serverRevision:sourceRevision(root)}:{})};
      session.pending=session.pending.then(()=>appendFile(session.file,JSON.stringify(saved)+'\n','utf8'));
      await session.pending;session.records++;session.lastRecordAt=saved.receivedAt;if(record.type==='end')session.ended=true;
      return json(res,200,{ok:true,id:record.id,records:session.records});
    }catch(error){return json(res,error.code==='EEXIST'?409:500,{error:error.code==='EEXIST'?'Capture file already exists':'Could not save capture'});}
  };
}

export function questDevPlugin(){return {name:'xr-lite-quest-profiler',apply:'serve',configureServer(server){server.middlewares.use(createQuestMiddleware());}};}
