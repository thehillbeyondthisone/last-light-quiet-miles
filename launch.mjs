import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const folder=path.dirname(fileURLToPath(import.meta.url)),url='http://127.0.0.1:5196/',openUrl=process.argv.includes('--materials')?url+'materials.html':process.argv.includes('--nsane')?url+'?drive=nsane':process.argv.includes('--journey')?url+'?scene=journey':process.argv.includes('--east-port')?url+'?scene=east-port':url;
async function probe(){try{const r=await fetch(url,{signal:AbortSignal.timeout(1500)}),body=await r.text();if(!body.includes('Midnight / Z31 upstream'))throw new Error('Port 5196 is used by another project; no process was changed.');return true;}catch(e){if(e.message.includes('another project'))throw e;return false;}}
try{
  if(!await probe()){
    if(!fs.existsSync(path.join(folder,'dist','index.html')))throw new Error('Build missing. Run npm run build in this folder.');
    const out=fs.openSync(path.join(folder,'server.log'),'a'),err=fs.openSync(path.join(folder,'server-error.log'),'a');
    const child=spawn(process.execPath,[path.join(folder,'serve.mjs')],{cwd:folder,detached:true,windowsHide:true,stdio:['ignore',out,err]});child.on('error',e=>console.error(e.message));child.unref();fs.closeSync(out);fs.closeSync(err);fs.writeFileSync(path.join(folder,'server.pid'),String(child.pid));
    let ready=false;for(let i=0;i<30;i++){await new Promise(resolve=>setTimeout(resolve,100));if(await probe()){ready=true;break;}}if(!ready)throw new Error('Server did not start. See server-error.log.');
  }
  console.log(`Ready: ${openUrl}`);
  if(!process.argv.includes('--no-browser')){
    const candidates=['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];const browser=candidates.find(p=>fs.existsSync(p));if(!browser)throw new Error('Open the URL in a WebXR-capable desktop browser.');
    const child=spawn(browser,[openUrl],{detached:true,windowsHide:true,stdio:'ignore'});child.on('error',e=>console.error(e.message));child.unref();
  }
}catch(e){console.error(e.message);process.exitCode=1;}
