import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildCommand,runLauncherCommand,LAUNCHER_API_VERSION} from './tools/launcher/jobs.mjs';

const folder=path.dirname(fileURLToPath(import.meta.url));
const baseUrl='http://127.0.0.1:5196/';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const destinations=new Map([
  ['--materials','materials.html'],['--nsane','?drive=nsane'],['--journey','?scene=journey'],
  ['--east-port','?scene=east-port'],['--yokohama','?scene=yokohama'],['--upstream',''],
]);

export function launchPath(args){
  const selected=args.filter(arg=>destinations.has(arg));
  if(selected.length>1)throw new Error('Choose one scene or Materials Lab at a time.');
  const unknown=args.find(arg=>!destinations.has(arg)&&!['--no-browser','--no-build','--help'].includes(arg));
  if(unknown)throw new Error(`Unknown launcher option: ${unknown}`);
  return selected.length?destinations.get(selected[0]):'launcher.html';
}

export async function probeServer(url=baseUrl){
  let response;
  try{response=await fetch(url,{signal:AbortSignal.timeout(2000)});}catch(error){
    if(error.cause?.code==='ECONNREFUSED')return null;
    throw new Error(`Cannot check the local server: ${error.message}. No process was changed.`);
  }
  await response.body?.cancel();
  if(response.headers.get('X-Night-Drive')!=='Midnight-Z31-upstream'){
    throw new Error('Port 5196 is used by another server. Stop that server or choose another port for it; no process was changed.');
  }
  if(response.headers.get('X-Z31-Launcher-API')!==LAUNCHER_API_VERSION){
    throw new Error('An older Z31 server is running on port 5196. Close its server process, then run npm start again to load the new launcher. No process was changed.');
  }
  return true;
}

async function rebuildRunningServer(){
  const response=await fetch(new URL('api/launcher/actions',baseUrl),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'build'}),
    signal:AbortSignal.timeout(5000),
  });
  const result=await response.json();
  if(!response.ok)throw new Error(result.error||'Could not start the build.');
  let output='';
  for(;;){
    const statusResponse=await fetch(new URL('api/launcher/status',baseUrl),{signal:AbortSignal.timeout(5000)});
    if(!statusResponse.ok)throw new Error('The local launcher stopped responding during the build. See server-error.log.');
    const {job}=await statusResponse.json();
    if(job?.id!==result.job.id)throw new Error('The launcher action changed while building. Check the launcher status before retrying.');
    if(job.output!==output){process.stdout.write(job.output.startsWith(output)?job.output.slice(output.length):job.output);output=job.output;}
    if(job.state==='failed')throw new Error(job.error||'Build failed.');
    if(job.state==='succeeded')return;
    await delay(300);
  }
}

async function startServer(){
  if(!fs.existsSync(path.join(folder,'dist','index.html')))throw new Error('Build missing. Run npm run build in this folder.');
  const out=fs.openSync(path.join(folder,'server.log'),'a');
  const err=fs.openSync(path.join(folder,'server-error.log'),'a');
  let child,startError;
  try{
    child=spawn(process.execPath,[path.join(folder,'serve.mjs')],{
      cwd:folder,detached:true,windowsHide:true,stdio:['ignore',out,err],
    });
    child.once('error',error=>{startError=error;});
    child.unref();
    if(child.pid)fs.writeFileSync(path.join(folder,'server.pid'),String(child.pid));
  }finally{fs.closeSync(out);fs.closeSync(err);}
  for(let i=0;i<50;i++){
    if(startError)throw startError;
    if(await probeServer())return;
    await delay(100);
  }
  throw new Error('Server did not start. See server-error.log.');
}

async function openBrowser(url){
  const candidates=process.platform==='win32'
    ? ['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','C:/Program Files/Microsoft/Edge/Application/msedge.exe']
    : process.platform==='darwin'?['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']:['/usr/bin/google-chrome','/usr/bin/chromium','/usr/bin/chromium-browser'];
  const browser=candidates.find(candidate=>fs.existsSync(candidate));
  if(!browser)throw new Error(`Open ${url} in Chrome or Edge.`);
  await new Promise((resolve,reject)=>{
    const child=spawn(browser,[url],{detached:true,windowsHide:true,stdio:'ignore'});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});
  });
}

export async function launch(args=process.argv.slice(2)){
  const destination=launchPath(args);
  if(args.includes('--help')){
    console.log('Z31 launcher: node launch.mjs [--upstream | --journey | --east-port | --yokohama | --nsane | --materials] [--no-browser] [--no-build]\nThe default opens the launch hub. Builds before opening; --no-build reuses the existing build.');
    return;
  }
  const serving=await probeServer();
  if(!args.includes('--no-build')){
    console.log('Preparing the latest Z31 build…');
    if(serving)await rebuildRunningServer();
    else await runLauncherCommand(buildCommand(),{cwd:folder,onOutput:chunk=>process.stdout.write(chunk)});
  }
  if(!serving)await startServer();
  const url=new URL(destination,baseUrl).href;
  console.log(`Ready: ${url}`);
  if(!args.includes('--no-browser'))await openBrowser(url);
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  launch().catch(error=>{console.error(error.message);process.exitCode=1;});
}
