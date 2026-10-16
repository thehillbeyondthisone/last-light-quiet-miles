// Load and XR-entry hitch probe: time to ready, first desktop frames, and the
// first emulated-stereo frames after Enter VR. Writes evidence/entry-hitch-<suffix>.json.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
const url=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/',suffix=process.env.HITCH_SUFFIX||'current',runs=Number(process.env.HITCH_RUNS||2);
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
// Wraps the app's animation loop to record callback CPU time and frame intervals.
const installRecorder=()=>{const r=window.__nightDrive.renderer,loop=r.getAnimationLoop(),rec={frames:[]};let last=0;r.setAnimationLoop((t,f)=>{const s=performance.now();loop(t,f);const e=performance.now();rec.frames.push({at:s,interval:last?s-last:0,cpu:e-s,xr:r.xr.isPresenting});last=s;});window.__hitch=rec;};
const summarize=frames=>{const iv=frames.map(f=>f.interval).filter(v=>v>0),cpu=frames.map(f=>f.cpu),top=[...frames].sort((a,b)=>b.cpu-a.cpu).slice(0,5).map(f=>+f.cpu.toFixed(1));return{count:frames.length,maxInterval:+Math.max(...iv).toFixed(1),over50:iv.filter(v=>v>50).length,over100:iv.filter(v=>v>100).length,sumOver50:+iv.filter(v=>v>50).reduce((a,b)=>a+b,0).toFixed(0),topCpu:top};};
const results=[];
try{for(let run=0;run<runs;run++){
  const context=await browser.newContext({viewport:{width:1280,height:720},deviceScaleFactor:1}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  const t0=Date.now();await page.goto(url+'?xrtest=1');await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});const readyMs=Date.now()-t0;
  await page.evaluate(installRecorder);await page.waitForTimeout(4000);
  const desktop=await page.evaluate(()=>{const f=window.__hitch.frames;window.__hitch.frames=[];return f;});
  const e0=Date.now();await page.evaluate(()=>window.__hitch.clickAt=performance.now());await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__hitch.frames.filter(f=>f.xr).length>=180,null,{timeout:120000});const entryMs=Date.now()-e0;
  // Async compile: wait for the stereo variants to finish, then note when the last one completed.
  await page.waitForFunction(()=>!(window.__nightDrive.asyncCompile?.pending>0),null,{timeout:120000});
  const {xr,compile}=await page.evaluate(()=>{const h=window.__hitch,d=window.__nightDrive.asyncCompile?.diagnostics()||null,first=h.frames.find(f=>f.xr);return{xr:h.frames.filter(f=>f.xr),compile:d&&{...d,firstXrFrameAfterClickMs:first?+(first.at-h.clickAt).toFixed(0):null,allCompiledAfterClickMs:d.lastCompletedAt?+(d.lastCompletedAt-h.clickAt).toFixed(0):null}};});
  results.push({run,readyMs,desktopFirst4s:summarize(desktop),xrEntryFirst180:summarize(xr.slice(0,180)),entryWallMs:entryMs,compile,errors});
  await context.close();
}}finally{await browser.close();}
const out={url,suffix,recordedAt:new Date().toISOString(),note:'Headless Chrome, IWER emulated Quest 3 stereo at 1280x720. Not a native headset measurement.',results};
await fs.writeFile(`evidence/entry-hitch-${suffix}.json`,JSON.stringify(out,null,1));
console.log(JSON.stringify(results.map(r=>({readyMs:r.readyMs,desktop:r.desktopFirst4s,xr:r.xrEntryFirst180,compile:r.compile,errors:r.errors})),null,1));
