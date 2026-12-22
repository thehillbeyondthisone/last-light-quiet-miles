import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const [id,label,...args]=process.argv.slice(2);
if(!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id||'')||!label){
  throw new Error('Usage: node tools/capture-botanical-passes.mjs pass-1 "Material relief" [--notes "Description"] [--before] [--still-only]');
}
const option=name=>{const at=args.indexOf(name);return at>=0?args[at+1]:undefined;};
const directory=path.join(root,'public','breathing-passes'),manifestPath=path.join(directory,'manifest.json');
await fs.mkdir(directory,{recursive:true});
let manifest={version:1,width:1100,height:800,frameTime:3.2,passes:[]};
try{manifest=JSON.parse(await fs.readFile(manifestPath,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
if(manifest.passes.some(pass=>pass.id===id)&&!args.includes('--replace'))throw new Error(`Pass ${id} already exists. Use --replace to intentionally recapture it.`);
const sourceFiles=['src/breathing-room/main.js','src/breathing-room/createRoom.js','src/breathing-room/surfaceTextures.js',
  'src/breathing-room/botanicalAtlas.js','src/tsl/botanicalBreathing.js'];
const sourceHash=async()=>{
  const hash=createHash('sha256');
  for(const name of sourceFiles){hash.update(name);hash.update(await fs.readFile(path.join(root,name)));}
  return hash.digest('hex');
};
const source=await sourceHash(),errors=[];
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
try{
  const page=await browser.newPage({viewport:{width:1100,height:800},deviceScaleFactor:1});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  const url=new URL('/breathing-room.html',process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
  url.searchParams.set('still','3.2');
  await page.goto(url.href);await page.waitForFunction(()=>window.breathingRoom,null,{timeout:120000});
  await page.addStyleTag({content:'header,#show-controls,#controls,footer{visibility:hidden!important}'});
  const settle=async time=>{
    await page.evaluate(async time=>{
      const app=window.breathingRoom;app.renderer.setPixelRatio(1);app.setTime(time);
      await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
    },time);
  };
  await settle(3.2);await page.screenshot({path:path.join(directory,`${id}.png`)});
  await settle(6);await page.screenshot({path:path.join(directory,`${id}-relaxed.png`)});
  let video=null;
  if(!args.includes('--still-only')){
    video=await page.evaluate(async()=>{
      const app=window.breathingRoom,canvas=app.renderer.domElement;
      const stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
      if(!track?.requestFrame)throw new Error('Canvas frame capture is unavailable');
      const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type));
      if(!mime)throw new Error('WebM recording is unavailable');
      const chunks=[],recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:5_000_000});
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject;});
      recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
      app.setTime(0);await new Promise(requestAnimationFrame);track.requestFrame();
      recorder.start(250);
      const start=performance.now(),fps=30,frames=240;
      for(let frame=0;frame<frames;frame++){
        const wait=start+frame*1000/fps-performance.now();
        if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
        app.setTime(frame/fps);await new Promise(requestAnimationFrame);track.requestFrame();
      }
      const wait=start+8000-performance.now();if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
      recorder.stop();await stopped;stream.getTracks().forEach(track=>track.stop());
      const blob=new Blob(chunks,{type:mime});
      const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
      return {data,mime,bytes:blob.size,duration:8,frames,recordedMilliseconds:performance.now()-start};
    });
    if(video.bytes<10_000)throw new Error('Canvas recording produced too little video data');
    await fs.writeFile(path.join(directory,`${id}.webm`),Buffer.from(video.data.split(',')[1],'base64'));
  }
  if(errors.length)throw new Error(errors.join('\n'));
  if(await sourceHash()!==source)throw new Error('Room source changed during capture. Retry after the revision is stable.');
  const state=await page.evaluate(()=>({backend:window.breathingRoom.diagnostics().backend,
    camera:{position:window.breathingRoom.camera.position.toArray(),quaternion:window.breathingRoom.camera.quaternion.toArray()},
    settings:{breathing:document.getElementById('breath').value,rolling:document.getElementById('rolling')?.value,
      growth:document.getElementById('growth').value,pace:document.getElementById('pace').value}}));
  const pass={id,label,notes:option('--notes')||'',before:args.includes('--before'),still:`/breathing-passes/${id}.png`,
    relaxed:`/breathing-passes/${id}-relaxed.png`,video:video?`/breathing-passes/${id}.webm`:null,
    frameTime:3.2,relaxedTime:6,duration:video?.duration||0,source,capturedAt:new Date().toISOString(),...state};
  const existing=manifest.passes.findIndex(pass=>pass.id===id);
  if(existing>=0)manifest.passes[existing]=pass;else manifest.passes.push(pass);
  await fs.writeFile(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  console.log(JSON.stringify({id,label,still:pass.still,video:pass.video,bytes:video?.bytes,frames:video?.frames,
    recordedMilliseconds:video?.recordedMilliseconds,backend:state.backend,source}));
}finally{await browser.close();}
