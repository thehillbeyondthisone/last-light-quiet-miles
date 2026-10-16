// Read-only, loopback comparison of the preserved build. Closes after 120s.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const project=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),build=path.join(project,'checkpoints/working-before-interior-refinement/dist'),assets=path.join(project,'local-reference-assets');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.wasm':'application/wasm','.hdr':'application/octet-stream'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),root=/^\/(models|textures|libs|hdri|video)\//.test(name)?assets:build,file=name==='/local-tape.mp3'?path.join(project,'local-audio/nsane-redux.mp3'):path.resolve(root,'.'+(name==='/'?'/index.html':name));if(name!=='/local-tape.mp3'&&!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':name==='/local-tape.mp3'?'audio/mpeg':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}});
server.listen(5197,'127.0.0.1',()=>console.log('Read-only interior checkpoint comparison: http://127.0.0.1:5197/'));
server.on('error',error=>{console.error(error.message);process.exitCode=1;});setTimeout(()=>server.close(),120000).unref();
