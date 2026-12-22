import {createLauncherManager} from './jobs.mjs';

const LOOPBACK_HOSTS=new Set(['127.0.0.1','localhost','[::1]']);
const LOOPBACK_ADDRESSES=new Set(['127.0.0.1','::1','::ffff:127.0.0.1']);

function respond(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}

function permitted(req){
  if(!LOOPBACK_ADDRESSES.has(req.socket.remoteAddress))return false;
  let host;
  try{host=new URL(`http://${req.headers.host}`);}catch{return false;}
  if(!LOOPBACK_HOSTS.has(host.hostname)||Number(host.port||80)!==req.socket.localPort)return false;
  if(req.headers['sec-fetch-site']==='cross-site')return false;
  if(req.headers.origin){
    try{if(new URL(req.headers.origin).origin!==host.origin)return false;}catch{return false;}
  }
  return true;
}

export function createLauncherApi({root,manager=createLauncherManager({root})}={}){
  return async function launcherApi(req,res,pathname){
    if(!pathname.startsWith('/api/launcher/'))return false;
    if(!permitted(req)){respond(res,403,{error:'Launcher actions are available only from this local launcher.'});return true;}
    try{
      if(pathname==='/api/launcher/status'&&req.method==='GET'){
        respond(res,200,await manager.status());return true;
      }
      if(pathname==='/api/launcher/actions'&&req.method==='POST'){
        if(req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()!=='application/json'){
          respond(res,415,{error:'Send application/json with a launcher action.'});return true;
        }
        const chunks=[];let size=0;
        for await(const chunk of req){
          size+=chunk.length;
          if(size>1024){respond(res,413,{error:'Launcher action request is too large.'});return true;}
          chunks.push(chunk);
        }
        let value;
        try{value=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{respond(res,400,{error:'Invalid JSON.'});return true;}
        if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(key=>key!=='action')){
          respond(res,400,{error:'Send only an action: build, quest-full or quest-lite.'});return true;
        }
        respond(res,202,{job:manager.start(value.action)});return true;
      }
      respond(res,pathname==='/api/launcher/status'||pathname==='/api/launcher/actions'?405:404,{error:'Unknown launcher endpoint or method.'});
    }catch(error){respond(res,error.statusCode||500,{error:error.message||'Launcher action failed.'});}
    return true;
  };
}
