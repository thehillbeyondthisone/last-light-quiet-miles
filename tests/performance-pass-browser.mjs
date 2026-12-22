import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {createJourneyLayout} from '../src/z31/journeyLayout.js';

const phase=process.argv.find(a=>a.startsWith('--phase='))?.split('=')[1]||'after';
const runs=Number(process.argv.find(a=>a.startsWith('--runs='))?.split('=')[1]||3);
const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const extra=process.argv.find(a=>a.startsWith('--query='))?.slice(8)||'';
const viewport=process.argv.find(a=>a.startsWith('--viewport='))?.slice(11).split('x').map(Number)||[1280,720];
assert.ok(viewport.length===2&&viewport.every(n=>Number.isFinite(n)&&n>0));
const layout=createJourneyLayout();
const paths=process.argv.includes('--startup-only')?[]:[{name:'city',segment:'approach',start:40,speed:35},{name:'expressway',segment:'highway',start:800,speed:75}].map(p=>({...p,samples:layout.segments.find(s=>s.id===p.segment).samples}));
const report={phase,method:{viewport,deviceScaleFactor:1,runs,route:'Journey',car:'rebuilt Anniversary',
  cache:'New Chromium process per run, HTTP cache disabled and GPU shader disk cache disabled. OS/driver caches are not purged.',
  motion:'Two 12-second prescribed moving paths at35/75km/h, fixed driver camera, default rain/post/quality;2-second settling before each sample.',
  audio:'Tape paused; stock head unit; engine sound enabled by Drive. Music-triggered vision is not an FPS stress case in this comparison.',
  timing:'Navigation start to Drive enabled and first complete scene. rAF sample FPS, median and p95 frame time include all intervals; no outlier removal.',
  hardwareLimit:'Desktop browser results, not native Quest frame rates.'},runs:[]};
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const summarize=values=>({mean:values.reduce((a,b)=>a+b,0)/values.length,median:median(values),p95:[...values].sort((a,b)=>a-b)[Math.min(values.length-1,Math.floor(values.length*.95))],count:values.length});
await fs.mkdir('evidence',{recursive:true});
for(let run=0;run<runs;run++){
  const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
    args:['--disable-gpu-shader-disk-cache'],ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
  const page=await browser.newPage({viewport:{width:viewport[0],height:viewport[1]},deviceScaleFactor:1});
  const record={run:run+1,errors:[],consoleErrors:[],failedRequests:[],views:{}};report.runs.push(record);
  page.on('pageerror',e=>record.errors.push(e.message));
  page.on('console',message=>{if(message.type()==='error')record.consoleErrors.push(message.text());});
  page.on('response',r=>{if(r.status()>=400)record.failedRequests.push({url:r.url(),status:r.status()});});
  try{
    const cdp=await page.context().newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await page.addInitScript(()=>{
      window.__perfLongTasks=[];
      new PerformanceObserver(list=>{for(const e of list.getEntries())window.__perfLongTasks.push({start:e.startTime,ms:e.duration});}).observe({type:'longtask',buffered:true});
      // Keep stochastic bead placement consistent without changing rendering settings.
      let seed=49693;Math.random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    });
    await page.goto(new URL(`?scene=journey&car=master&debug=1${extra?'&'+extra:''}`,origin).href);
    await page.waitForFunction(()=>window.__nightDrive?.ready||document.querySelector('#startup-status')?.textContent.startsWith('Could not load'),null,{timeout:240000});
    record.navigationReadyMs=await page.evaluate(()=>performance.now());
    assert.equal(await page.evaluate(()=>!!window.__nightDrive?.ready),true);
    assert.equal(await page.locator('#drive').isEnabled(),true);
    record.startup=await page.evaluate(()=>window.__nightDrive.startup());
    record.startupLongTasks=await page.evaluate(()=>window.__perfLongTasks);
    record.initialDiagnostics=await page.evaluate(()=>({hardware:window.__nightDrive.diagnostics().glRenderer,compile:window.__nightDrive.asyncCompile.diagnostics(),cockpit:window.__nightDrive.cockpit.diagnostics(),startupPreparation:window.__nightDrive.startupPreparation?.diagnostics(),drawingBuffer:[window.__nightDrive.renderer.domElement.width,window.__nightDrive.renderer.domElement.height]}));
    console.log(`${phase} run${run+1}: Drive enabled ${(record.navigationReadyMs/1000).toFixed(2)}s`);
    await page.locator('#drive').click();
    await page.evaluate(()=>{document.body.classList.add('ui-hidden');const a=window.__nightDrive;a.activate('park');a.state.wipers=1;});
    for(const path of paths){
      await page.evaluate(path=>{
        const a=window.__nightDrive;let at=performance.now();
        a.state.ignition=true;a.state.gear='D';a.state.parked=false;a.state.cruise=false;
        a.camera.rotation.set(-.10,0,0,'YXZ');
        a.inputOverride=()=>{
          const distance=path.start+(performance.now()-at)/1000*path.speed/3.6;
          const bIndex=path.samples.findIndex(p=>p.distance>=distance),i=Math.max(1,bIndex<0?path.samples.length-1:bIndex),p=path.samples[i-1],q=path.samples[i],t=Math.min(1,Math.max(0,(distance-p.distance)/(q.distance-p.distance)));
          Object.assign(a.state,{x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,heading:Math.atan2(-(q.x-p.x),-(q.z-p.z)),roadHeight:p.y+(q.y-p.y)*t,roadSegment:path.segment,speed:path.speed,steer:0,parked:false,gear:'D',cruise:false});
          return {throttle:0,steer:0,directSteer:true};
        };
      },path);
      await page.waitForTimeout(2000);
      const sample=await page.evaluate(async()=>{
        const times=[],calls=[],triangles=[],pending=[];let last=performance.now(),start=last;
        return await new Promise(resolve=>{
          function frame(now){
            if(now>last){times.push(now-last);const a=window.__nightDrive;calls.push(a.renderer.info.render.drawCalls);triangles.push(a.renderer.info.render.triangles);pending.push(a.asyncCompile.pending);}last=now;
            if(now-start<12000)requestAnimationFrame(frame);
            else{const a=window.__nightDrive;resolve({times,calls,triangles,pending,elapsed:now-start,diagnostics:{world:a.road.diagnostics(),cockpit:a.cockpit.diagnostics(),windshield:a.cockpit.windshieldDiagnostics(),asyncCompile:a.asyncCompile.diagnostics(),startup:a.startup()}});}
          }requestAnimationFrame(frame);
        });
      });
      const frames=summarize(sample.times),calls=summarize(sample.calls),triangles=summarize(sample.triangles);
      record.views[path.name]={fps:1000/frames.mean,frameMs:frames,calls,triangles,intervals:sample.times,pendingMax:Math.max(...sample.pending),diagnostics:sample.diagnostics};
      console.log(`${phase} run${run+1} ${path.name}: ${(1000/frames.mean).toFixed(1)}fps, p95 ${frames.p95.toFixed(1)}ms, ${triangles.mean.toFixed(0)}triangles`);
      if(run===0)await page.screenshot({path:`evidence/performance-${phase}-${path.name}.png`});
    }
    assert.deepEqual(record.errors,[]);assert.deepEqual(record.consoleErrors,[]);assert.deepEqual(record.failedRequests,[]);
  }catch(e){record.failure=e.stack;await page.screenshot({path:`evidence/performance-${phase}-failure.png`}).catch(()=>{});throw e;}
  finally{await fs.writeFile(`evidence/performance-${phase}.json`,JSON.stringify(report,null,2));await browser.close();}
}
report.summary={navigationReadyMs:median(report.runs.map(r=>r.navigationReadyMs)),views:{}};
for(const path of paths)report.summary.views[path.name]={fps:median(report.runs.map(r=>r.views[path.name].fps)),p95Ms:median(report.runs.map(r=>r.views[path.name].frameMs.p95)),meanTriangles:median(report.runs.map(r=>r.views[path.name].triangles.mean)),meanCalls:median(report.runs.map(r=>r.views[path.name].calls.mean))};
await fs.writeFile(`evidence/performance-${phase}.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report.summary));
