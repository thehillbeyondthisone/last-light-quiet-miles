// Controlled, fresh render-loop samples. No OS/runtime settings are changed.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const baseline=path.join(root,process.env.PERF_BASELINE||'checkpoints/working-before-interior-refinement/dist'),assets=path.join(root,'local-reference-assets');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.wasm':'application/wasm','.hdr':'application/octet-stream'};
const server=http.createServer(async(req,res)=>{try{const name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname),base=/^\/(models|textures|libs|hdri|video)\//.test(name)?assets:baseline,file=name==='/local-tape.mp3'?path.join(root,'local-audio/nsane-redux.mp3'):path.resolve(base,'.'+(name==='/'?'/index.html':name));if(name!=='/local-tape.mp3'&&!file.startsWith(base+path.sep)){res.writeHead(403);res.end();return;}const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':name==='/local-tape.mp3'?'audio/mpeg':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);}catch{res.writeHead(404);res.end();}});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(5197,'127.0.0.1',resolve);});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const gpu=async()=>{try{return(await promisify(execFile)('nvidia-smi',['--query-gpu=utilization.gpu,utilization.memory,memory.used','--format=csv,noheader'],{windowsHide:true})).stdout.trim();}catch{return null;}};
const warmMs=Number(process.env.PERF_WARM_MS||12000),sampleMs=Number(process.env.PERF_SAMPLE_MS||12000),suffix=process.env.PERF_SUFFIX||'before-optimization';
const variants=process.env.PERF_VARIANTS?JSON.parse(process.env.PERF_VARIANTS):[{build:'baseline',mode:'desktop'},{build:'current',mode:'desktop'},{build:'current',mode:'desktop'},{build:'baseline',mode:'desktop'},{build:'baseline',mode:'stereo'},{build:'current',mode:'stereo'},{build:'current',mode:'stereo'},{build:'baseline',mode:'stereo'}];
function stats(values){const a=values.filter(Number.isFinite).sort((a,b)=>a-b),p=q=>a[Math.min(a.length-1,Math.floor(a.length*q))];return{count:a.length,median:p(.5),p95:p(.95),p99:p(.99),max:a.at(-1),mean:a.reduce((a,b)=>a+b,0)/a.length,over25:a.filter(v=>v>25).length,over40:a.filter(v=>v>40).length};}
const results=[];
try{for(const [index,v] of variants.entries()){
 const beforeGpu=await gpu(),context=await browser.newContext({viewport:v.mode==='desktop'?{width:1920,height:1080}:{width:1280,height:720},deviceScaleFactor:1}),page=await context.newPage(),errors=[],warnings=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()==='warning')warnings.push(m.text());});
 const url=`http://127.0.0.1:${v.build==='baseline'?5197:5196}/${v.mode==='desktop'?'':'?xrtest=1'}`;
 await page.goto(url);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
 await page.evaluate(()=>{const a=window.__nightDrive;a.activate('park');});
 await page.keyboard.press('i');

 if(v.mode==='lowStereo')await page.locator('#quality').selectOption('low');
 if(v.mode!=='desktop'){await page.getByRole('button',{name:'Enter VR',exact:true}).click();await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>50);}
 // Native/emulated XR entry intentionally parks for seated comfort; drive after entry.
 if(v.drive)await page.evaluate(()=>window.__nightDrive.activate('cruise'));
 await page.evaluate(()=>document.querySelector('#hide-ui').click());
 if(v.freezeDisplays)await page.evaluate(()=>{const a=window.__nightDrive,textures=new Set();a.rig.parent.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean))if(m.map?.image instanceof HTMLCanvasElement&&((m.map.image.width===1536&&m.map.image.height===640)||(m.map.image.width===512&&m.map.image.height===128)))textures.add(m.map);});for(const t of textures)Object.defineProperty(t,'needsUpdate',{set(){},configurable:true});});
 if(v.hideCockpit)await page.evaluate(()=>window.__nightDrive.rig.parent.getObjectByName('1984 Z31 Anniversary automatic - reference refined').visible=false);
 await page.waitForTimeout(warmMs);
 await page.evaluate(async({gaugeStress,steeringStress})=>{
  const a=window.__nightDrive,r=a.renderer,loop=r.getAnimationLoop(),gl=r.getContext(),textures=new Set();a.rig.parent.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]).filter(Boolean))for(const t of Object.values(m))if(t?.isTexture&&t.image instanceof HTMLCanvasElement)textures.add(t);});
  const canvases=[...textures],methods=['texImage2D','texSubImage2D','generateMipmap'],originals={},record={frames:[],longTasks:[],canvasInfo:canvases.map(t=>({width:t.image.width,height:t.image.height,mipmaps:t.generateMipmaps})),warmCompleteAt:performance.now()};
  let uploads=0,mipmaps=0,uploadCpu=0,last=0,previousChanged=0;
  for(const name of methods){originals[name]=gl[name];gl[name]=function(...args){const begin=performance.now();const result=originals[name].apply(this,args);uploadCpu+=performance.now()-begin;if(name==='generateMipmap')mipmaps++;else uploads++;return result;};}
  const observer=new PerformanceObserver(list=>{for(const e of list.getEntries())record.longTasks.push({start:e.startTime,duration:e.duration});});observer.observe({type:'longtask'});
  await r.setAnimationLoop((time,frame)=>{const start=performance.now(),versions=canvases.map(t=>t.version);uploads=0;mipmaps=0;uploadCpu=0;if(gaugeStress){a.state.parked=false;a.state.cruise=false;a.state.speed=45+20*Math.sin(start/750);}if(steeringStress&&window.__xrDevice)window.__xrDevice.controllers.right.updateAxes('thumbstick',.55*Math.sin(start/650),0);loop(time,frame);const end=performance.now(),changed=canvases.filter((t,i)=>t.version!==versions[i]).length;record.frames.push({interval:last?start-last:null,cpu:end-start,changed,previousChanged,uploads,mipmaps,uploadCpu,calls:r.info.render.drawCalls,triangles:r.info.render.triangles});last=start;previousChanged=changed;});
  window.__perfFinish=async()=>{await r.setAnimationLoop(loop);observer.disconnect();for(const name of methods)gl[name]=originals[name];return{...record,diagnostics:a.diagnostics(),viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,visibility:document.visibilityState};};
 },{gaugeStress:!!v.gaugeStress,steeringStress:!!v.steeringStress});
 await page.waitForTimeout(sampleMs);const measured=await page.evaluate(()=>window.__perfFinish());
 assert.deepEqual(errors,[]);assert.equal(measured.diagnostics.state.ignition,true);if(v.drive){assert.ok(measured.diagnostics.state.speed>0,'driving sample must have nonzero speed');assert.equal(measured.diagnostics.state.parked,false);}else if(!v.gaugeStress)assert.equal(measured.diagnostics.state.speed,0);assert.equal(measured.visibility,'visible');if(v.mode!=='desktop')assert.equal(measured.diagnostics.xr.views,2);
 await context.close();await new Promise(resolve=>setTimeout(resolve,1500));const afterGpu=await gpu();
 const f=measured.frames,result={index,...v,url,beforeGpu,afterGpu,warmMs,sampleMs,summary:{intervalMs:stats(f.map(f=>f.interval)),cpuMs:stats(f.map(f=>f.cpu)),cpuDisplayChanged:stats(f.filter(f=>f.changed).map(f=>f.cpu)),cpuDisplayUnchanged:stats(f.filter(f=>!f.changed).map(f=>f.cpu)),intervalAfterDisplayChanged:stats(f.filter(f=>f.previousChanged).map(f=>f.interval)),intervalAfterDisplayUnchanged:stats(f.filter(f=>!f.previousChanged).map(f=>f.interval)),uploadCpuMs:stats(f.filter(f=>f.uploads).map(f=>f.uploadCpu)),uploads:f.reduce((s,f)=>s+f.uploads,0),mipmaps:f.reduce((s,f)=>s+f.mipmaps,0)},...measured,errors,warnings};results.push(result);
 await fs.writeFile(path.join(root,'evidence/performance-interior-'+suffix+'.json'),JSON.stringify({testedAt:new Date().toISOString(),browser:browser.version(),conditions:{warmMs,sampleMs,headless:true,oneActivePage:true,deviceScaleFactor:1,baselinePath:baseline,balanced:'unless lowStereo',ignition:true,parked:'unless drive or synthetic gaugeStress',rain:true,wipers:0,tape:false,uiHidden:true,intervalClock:'performance.now at actual application loop start; no stall cutoff',instrumentation:'synchronous callback and texture upload CPU costs; not GPU execution time',order:variants},results,limitations:['IWER simulation, no native headset timing/streaming latency.','User background applications remain running; GPU snapshots are taken only between tests.','Headless refresh pacing and emulated XR differ from a physical headset.']},null,2));
 console.log(JSON.stringify({index,...v,gpu:[beforeGpu,afterGpu],interval:result.summary.intervalMs,cpu:result.summary.cpuMs,changed:result.summary.cpuDisplayChanged,unchanged:result.summary.cpuDisplayUnchanged,uploadCpu:result.summary.uploadCpuMs,mipmaps:result.summary.mipmaps,calls:measured.diagnostics.calls,triangles:measured.diagnostics.triangles,longTaskCount:measured.longTasks.length},null,2));
}}
finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
