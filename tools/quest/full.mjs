// USB access to the full Z31 app only. Does not inspect unrelated browser tabs.
import {spawn} from 'node:child_process';
import {mkdir,open,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {findAdb,createAdb,parseDevices,selectDevice,parseDevtoolsSockets,repoRoot} from './adb.mjs';
import {CDP} from './cdp.mjs';
import {installCameraPipelineCache} from '../../src/z31/cameraPipelineCache.js';

const command=process.argv[2]||'diagnostics';
if(!['connect','diagnostics','sample','probe','stabilize','reload','screenshot'].includes(command))throw Error('Use connect, diagnostics, sample, probe, stabilize, reload or screenshot.');
const url=new URL(process.argv[3]||'http://localhost:5196/?scene=journey&quest=1');
if(url.origin!=='http://localhost:5196'||url.pathname!=='/')throw Error('Full Z31 debugging is restricted to http://localhost:5196/.');
const executable=await findAdb(),all=createAdb(executable);
const device=selectDevice(parseDevices((await all.run(['devices','-l'])).stdout));
const adb=createAdb(executable,device.serial),folder=path.join(repoRoot,'evidence','quest-full');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await mkdir(folder,{recursive:true});
if(command==='connect'){
  async function serving(){try{const response=await fetch('http://127.0.0.1:5196/',{signal:AbortSignal.timeout(2000)});if(response.headers.get('X-Night-Drive')!=='Midnight-Z31-upstream')throw Error('Port 5196 belongs to another server. Stop it before using the built full game.');return true;}catch(error){if(error.cause?.code==='ECONNREFUSED')return false;throw error;}}
  if(!await serving()){
    const log=await open(path.join(folder,'server.log'),'a');
    const child=spawn(process.execPath,[path.join(repoRoot,'serve.mjs')],{cwd:repoRoot,detached:true,windowsHide:true,stdio:['ignore',log.fd,log.fd]});
    child.unref();await log.close();
    for(let i=0;i<30&&!await serving();i++)await delay(200);
    if(!await serving())throw Error('Build the full game with npm run build, then reconnect.');
  }
}
await adb.run(['reverse','tcp:5196','tcp:5196']);
async function target(){
  for(const socket of parseDevtoolsSockets((await adb.shell('cat','/proc/net/unix')).stdout)){
    const {stdout}=await adb.run(['forward','tcp:0',`localabstract:${socket}`]);
    const port=Number(stdout);
    try{
      const pages=await (await fetch(`http://127.0.0.1:${port}/json/list`,{signal:AbortSignal.timeout(3000)})).json();
      const matches=pages.filter(page=>{try{const actual=new URL(page.url);return page.type==='page'&&page.webSocketDebuggerUrl&&actual.origin===url.origin&&actual.pathname==='/';}catch{return false;}});
      if(matches.length>1)throw Error('Close duplicate full Z31 tabs on localhost:5196 in Quest Browser.');
      if(matches.length){const ws=new URL(matches[0].webSocketDebuggerUrl);ws.hostname='127.0.0.1';ws.port=String(port);return {page:matches[0],port,ws:ws.href};}
    }catch(error){if(error.message.startsWith('Close duplicate')){await adb.run(['forward','--remove',`tcp:${port}`]);throw error;}}
    await adb.run(['forward','--remove',`tcp:${port}`]);
  }
  return null;
}
let found=await target();
if(!found&&command==='connect'){
  await adb.shell('am','start','-a','android.intent.action.VIEW','-d',url.href,'-p','com.oculus.browser');
  for(let i=0;i<12&&!found;i++){await delay(500);found=await target();}
}
if(!found)throw Error('Open the full Z31 page in Quest Browser and keep the headset awake.');
const client=await CDP.connect(found.ws);
try{
  const errors=[];
  client.socket.addEventListener('message',event=>{const message=JSON.parse(event.data);if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description??message.params.exceptionDetails.text);if(message.method==='Log.entryAdded'&&message.params.entry.level==='error')errors.push(message.params.entry.text);});
  await client.send('Runtime.enable',{},60000);await client.send('Log.enable',{},60000);
  if(command==='stabilize'){
    const cache=await client.evaluate(`(${installCameraPipelineCache.toString()})(window.__nightDrive.renderer).diagnostics()`,{timeoutMs:60000});
    console.log(JSON.stringify({cameraPipelineCache:cache}));
  }
  if(command==='connect')await client.send('Page.bringToFront');
  if(command==='reload'){
    await client.evaluate('(async()=>{const xr=window.__nightDrive?.renderer.xr;if(xr?.isPresenting)await xr.getSession().end();})()');
    await client.send('Page.navigate',{url:url.href});
    await client.send('Page.bringToFront');
  }
  const snapshot=await client.evaluate(`({url:location.href,userAgent:navigator.userAgent,visible:!document.hidden,secureContext:isSecureContext,ready:!!window.__nightDrive?.ready,status:document.querySelector('#startup-status')?.textContent,startup:window.__nightDrive?.startup(),contextLost:window.__nightDrive?.renderer.getContext().isContextLost(),animationLoop:!!window.__nightDrive?.renderer.getAnimationLoop(),diagnostics:window.__nightDrive?.diagnostics()??null})`,{timeoutMs:60000});
  if(command==='sample'){
    snapshot.sample=await client.evaluate(`new Promise(resolve=>{
      const a=window.__nightDrive;if(!a?.ready){resolve({error:'App is loading'});return;}
      const r=a.renderer,loop=r.getAnimationLoop(),session=r.xr.getSession(),times=[],cpu=[],startedAt=performance.now();
      let hiddenFrames=0;
      r.setAnimationLoop((time,frame)=>{
        const start=performance.now();times.push(time);
        if(document.hidden||session?.visibilityState!=='visible')hiddenFrames++;
        try{loop(time,frame);}finally{cpu.push(performance.now()-start);}
      });
      setTimeout(()=>{
        r.setAnimationLoop(loop);
        const elapsedMs=performance.now()-startedAt;
        const intervals=times.slice(1).map((time,i)=>time-times[i]).sort((a,b)=>a-b);
        cpu.sort((a,b)=>a-b);
        const observedCallbacksPerSecond=times.length*1000/elapsedMs;
        const validSample=intervals.length>=30&&hiddenFrames===0&&session===r.xr.getSession()&&r.xr.isPresenting;
        resolve({frames:times.length,intervals:intervals.length,elapsedMs,validSample,
          fps:validSample?observedCallbacksPerSecond:null,observedCallbacksPerSecond,hiddenFrames,
          medianMs:intervals[Math.floor(intervals.length*.5)]??null,p95Ms:intervals[Math.floor(intervals.length*.95)]??null,
          cpuMedianMs:cpu[Math.floor(cpu.length*.5)]??null,xr:r.xr.isPresenting,
          visibility:r.xr.getSession()?.visibilityState??null,reportedFrameRate:r.xr.getSession()?.frameRate??null,
          diagnostics:a.diagnostics(),note:'Includes wall-clock stalls. Fewer than 30 intervals or hidden/non-XR frames invalidate the FPS sample. Callback cadence and JS CPU are not GPU/compositor timing.'});
      },6000);
    })`,{timeoutMs:60000});
  }
  if(command==='probe'){
    snapshot.probe=await client.evaluate(`new Promise(resolve=>{
      const a=window.__nightDrive,r=a.renderer,b=r.backend,renders=[],links=[],originalRender=r.render,originalLink=b.createRenderPipeline,started=performance.now();
      r.render=function(scene,camera){const start=performance.now();try{return originalRender.call(this,scene,camera);}finally{renders.push({camera:camera.name,type:camera.type,array:!!camera.isArrayCamera,target:!!this.getRenderTarget(),xr:this.xr.enabled,ms:performance.now()-start});}};
      b.createRenderPipeline=function(object,promises){const start=performance.now();try{return originalLink.call(this,object,promises);}finally{links.push({material:object.material.name,type:object.material.type,ms:performance.now()-start});}};
      setTimeout(()=>{r.render=originalRender;b.createRenderPipeline=originalLink;resolve({elapsedMs:performance.now()-started,renders,links,diagnostics:a.diagnostics()});},6000);
    })`,{timeoutMs:60000});
  }
  if(command==='screenshot'){
    const result=await client.send('Page.captureScreenshot',{format:'png'});
    const file=path.join(folder,'browser.png');await writeFile(file,Buffer.from(result.data,'base64'));snapshot.screenshot=file;
  }
  snapshot.errors=errors;
  const file=path.join(folder,`${command}-${Date.now()}.json`);
  await writeFile(file,JSON.stringify(snapshot,null,2));
  const d=snapshot.sample?.diagnostics??snapshot.probe?.diagnostics??snapshot.diagnostics;
  console.log(JSON.stringify({file,url:snapshot.url,ready:snapshot.ready,visible:snapshot.visible,status:snapshot.status,startup:snapshot.startup,contextLost:snapshot.contextLost,animationLoop:snapshot.animationLoop,errors,
    sample:snapshot.sample?{...snapshot.sample,diagnostics:undefined}:null,
    probe:snapshot.probe?{elapsedMs:snapshot.probe.elapsedMs,renders:snapshot.probe.renders.length,
      shaderLinks:snapshot.probe.links.length,maxRenderMs:Math.max(0,...snapshot.probe.renders.map(render=>render.ms)),
      slowestLinks:[...snapshot.probe.links].sort((a,b)=>b.ms-a.ms).slice(0,5)}:null,
    diagnostics:d?{renderer:d.glRenderer,fps:d.fps,frameMs:d.frameMs,calls:d.calls,triangles:d.triangles,
      xr:d.xr,quest:d.quest,atmosphere:d.atmosphere,windshield:d.windshield,milkdrop:d.milkdrop,
      sky:d.skyRibbons,worldChunks:d.world?.visibleChunks}:null},null,2));
}finally{client.close();await adb.run(['forward','--remove',`tcp:${found.port}`]);}
