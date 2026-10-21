import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const folder=path.join(path.dirname(fileURLToPath(import.meta.url)),'dist'),port=5196;
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.wasm':'application/wasm','.mp4':'video/mp4','.hdr':'application/octet-stream','.ico':'image/x-icon'};
await fs.access(path.join(folder,'index.html'));
const sessions=path.join(path.dirname(folder),'evidence','quest3-sessions');
const server=http.createServer(async(req,res)=>{try{
  const url=new URL(req.url,'http://127.0.0.1'),pathname=decodeURIComponent(url.pathname),file=path.resolve(folder,'.'+(pathname==='/'?'/index.html':pathname));
  if(pathname==='/session-log'){
    // ?log=1 headset recorder (src/z31/sessionLog.js): append one NDJSON line per POST.
    const id=url.searchParams.get('id')||'';if(req.method!=='POST'||!/^[\w-]{1,40}$/.test(id)){res.writeHead(400);res.end('Bad request');return;}
    const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>64*1024*1024){res.writeHead(413);res.end('Too large');return;}parts.push(part);}
    const body=Buffer.concat(parts).toString('utf8').trim();JSON.parse(body);
    await fs.mkdir(sessions,{recursive:true});await fs.appendFile(path.join(sessions,`${id}.ndjson`),body+'\n');
    res.writeHead(204);res.end();return;
  }
  if(/^\/(models|textures|libs|hdri|video)\//.test(pathname)){
    const assetRoot=path.join(path.dirname(folder),'local-reference-assets'),asset=path.resolve(assetRoot,'.'+pathname);
    if(!asset.startsWith(assetRoot+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
    const bytes=await fs.readFile(asset);res.writeHead(200,{'Content-Type':types[path.extname(asset)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(bytes);return;
  }
  if(pathname==='/local-tape.mp3'){
    // Fixed local-only path, excluded from Git and dist. No remote audio fetch.
    const bytes=await fs.readFile(path.join(path.dirname(folder),'local-audio','nsane-redux.mp3'));
    const headers={'Content-Type':'audio/mpeg','Accept-Ranges':'bytes','Cache-Control':'no-store'};
    const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range||'');
    if(match){const start=match[1]?Number(match[1]):Math.max(0,bytes.length-Number(match[2])),end=match[1]?(match[2]?Math.min(bytes.length-1,Number(match[2])):bytes.length-1):bytes.length-1;if(start>end||start>=bytes.length){res.writeHead(416,{'Content-Range':`bytes */${bytes.length}`});res.end();return;}res.writeHead(206,{...headers,'Content-Range':`bytes ${start}-${end}/${bytes.length}`,'Content-Length':end-start+1});res.end(bytes.subarray(start,end+1));return;}
    res.writeHead(200,{...headers,'Content-Length':bytes.length});res.end(bytes);return;
  }
  if(file!==folder&&!file.startsWith(folder+path.sep)){res.writeHead(403);res.end('Forbidden');return;}
  const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-cache','X-Night-Drive':'Midnight-Z31-upstream'});res.end(bytes);
}catch{res.writeHead(404);res.end('Not found');}});
server.listen(port,'127.0.0.1',()=>console.log(`Midnight / Z31 upstream local prototype: http://127.0.0.1:${port}/`));
server.on('error',e=>{console.error(e.message);process.exitCode=1;});
