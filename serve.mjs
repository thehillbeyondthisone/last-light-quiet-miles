import http from 'node:http';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createLauncherApi} from './tools/launcher/api.mjs';
import {LAUNCHER_API_VERSION} from './tools/launcher/jobs.mjs';

const projectRoot=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.wasm':'application/wasm','.mp4':'video/mp4','.mp3':'audio/mpeg','.wav':'audio/wav','.hdr':'application/octet-stream','.ico':'image/x-icon','.json':'application/json; charset=utf-8'};

// Stream only the requested bytes. Reading a whole model/video/MP3 for every
// range request delays its first byte and needlessly duplicates large buffers.
async function sendFile(req,res,file,{cache='private, max-age=0, must-revalidate',headers={}}={}){
  const stat=await fs.stat(file);
  if(!stat.isFile()){res.writeHead(404);res.end('Not found');return;}
  const modified=stat.mtime.toUTCString(),etag=`W/"${stat.size.toString(16)}-${stat.mtimeMs.toString(16)}"`;
  const common={'Content-Type':types[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes','Cache-Control':cache,'ETag':etag,'Last-Modified':modified,...headers};
  const noneMatch=req.headers['if-none-match'];
  const unchanged=noneMatch?noneMatch.split(',').some(value=>value.trim()==='*'||value.trim().replace(/^W\//,'')===etag.replace(/^W\//,'')):
    req.headers['if-modified-since']&&Date.parse(req.headers['if-modified-since'])>=Date.parse(modified);
  if(unchanged){res.writeHead(304,common);res.end();return;}

  let start=0,end=stat.size-1,status=200;
  const ifRange=req.headers['if-range'];
  // A weak ETag cannot authorize If-Range; a matching Last-Modified date can.
  const range=req.method==='GET'&&(!ifRange||Date.parse(ifRange)>=Date.parse(modified))?req.headers.range:null;
  if(range){
    const match=/^bytes=(\d*)-(\d*)$/.exec(range);
    // Unsupported range units/multiple ranges are ignored; unsatisfiable single
    // byte ranges receive 416 so media decoders can recover correctly.
    if(match){
      const first=match[1],last=match[2];
      start=first?Number(first):Math.max(0,stat.size-Number(last));
      end=first?(last?Math.min(stat.size-1,Number(last)):stat.size-1):stat.size-1;
      if((!first&&!last)||(!first&&Number(last)===0)||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=stat.size){
        res.writeHead(416,{...common,'Content-Range':`bytes */${stat.size}`,'Content-Length':0});res.end();return;
      }
      status=206;common['Content-Range']=`bytes ${start}-${end}/${stat.size}`;
    }
  }
  res.writeHead(status,{...common,'Content-Length':Math.max(0,end-start+1)});
  if(req.method==='HEAD'||stat.size===0){res.end();return;}
  // pipeline destroys the file stream when the browser cancels a seek/download.
  await pipeline(createReadStream(file,{start,end}),res);
}

export function createNightDriveServer({root=projectRoot,launcherManager}={}){
  const folder=path.join(root,'dist'),sessions=path.join(root,'evidence','quest3-sessions');
  const launcherApi=createLauncherApi({root,manager:launcherManager});
  return http.createServer(async(req,res)=>{try{
    res.setHeader('X-Night-Drive','Midnight-Z31-upstream');
    res.setHeader('X-Z31-Launcher-API',LAUNCHER_API_VERSION);
    const url=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(url.pathname),file=path.resolve(folder,'.'+(pathname==='/'?'/index.html':pathname));
    if(await launcherApi(req,res,pathname))return;
    if(pathname==='/session-log'){
      // ?log=1 headset recorder (src/z31/sessionLog.js): append one NDJSON line per POST.
      const id=url.searchParams.get('id')||'';if(req.method!=='POST'||!/^[\w-]{1,40}$/.test(id)){res.writeHead(400);res.end('Bad request');return;}
      const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>64*1024*1024){res.writeHead(413);res.end('Too large');return;}parts.push(part);}
      const body=Buffer.concat(parts).toString('utf8').trim();JSON.parse(body);
      await fs.mkdir(sessions,{recursive:true});await fs.appendFile(path.join(sessions,`${id}.ndjson`),body+'\n');
      res.writeHead(204);res.end();return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{Allow:'GET, HEAD'});res.end();return;}
    if(file!==folder&&!file.startsWith(folder+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
    if(/^\/(models|textures|libs|hdri|video)\//.test(pathname)){
      // Authored assets are part of the build. Private reference sidecars fill
      // only paths absent from dist, including the original downloaded city.
      try{
        if((await fs.stat(file)).isFile()){await sendFile(req,res,file);return;}
      }catch(error){
        if(error.code!=='ENOENT'&&error.code!=='ENOTDIR')throw error;
      }
      const assetRoot=path.join(root,'local-reference-assets'),asset=path.resolve(assetRoot,'.'+pathname);
      if(!asset.startsWith(assetRoot+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
      await sendFile(req,res,asset);return;
    }
    if(pathname==='/local-tape.mp3'){
      // Fixed local-only path, excluded from Git and dist. Never copied/uploaded.
      await sendFile(req,res,path.join(root,'local-audio','nsane-redux.mp3'));return;
    }
    const hashed=/^\/assets\/[^/]+-[\w-]{8,}\.[\w.]+$/.test(pathname);
    await sendFile(req,res,file,{cache:hashed?'public, max-age=31536000, immutable':undefined,headers:{'X-Night-Drive':'Midnight-Z31-upstream'}});
  }catch(error){
    // Client disconnects already close the response; do not write a second header.
    if(res.headersSent||res.destroyed)return;
    res.writeHead(404);res.end('Not found');
  }});
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await fs.access(path.join(projectRoot,'dist','index.html'));
  const port=5196,server=createNightDriveServer();
  server.listen(port,'127.0.0.1',()=>console.log(`Midnight / Z31 local launcher: http://127.0.0.1:${port}/launcher.html`));
  server.on('error',error=>{console.error(error.message);process.exitCode=1;});
}
