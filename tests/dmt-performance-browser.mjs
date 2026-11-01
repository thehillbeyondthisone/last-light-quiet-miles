import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5200/';
const phase=process.env.DMT_PERF_PHASE==='before'?'before':'after';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
const result={viewport:[1280,800],errors,modes:[],limitations:'Desktop Chrome timing on this computer; not a physical headset benchmark.'};
try{
  await page.goto(new URL('?scene=journey&debug=1',origin).href);
    await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.environment=await page.evaluate(async()=>({userAgent:navigator.userAgent,touchPoints:navigator.maxTouchPoints,
    width:innerWidth,coarse:matchMedia('(pointer: coarse)').matches,
    fineDetail:(await import('/src/platform/performanceProfile.js')).performanceProfile.dmtFineDetail}));
  console.log(JSON.stringify(result.environment));
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>820&&!p.covered);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,parked:true,gear:'P',cruise:false,muted:true});
    a.settings.set('dmtEvolution','hold');a.settings.set('dmtIntensity',.75);
    a.settings.set('reactive',false);a.settings.set('echoAuto',false);
    document.body.classList.add('ui-hidden');
  });
  for(const mode of ['night','vision','coarse','low']){
    await page.evaluate(mode=>{
      const a=window.__nightDrive,select=document.querySelector('#quality');
      select.value=mode==='low'?'low':'balanced';select.dispatchEvent(new Event('change',{bubbles:true}));
      a.settings.set('dmtMode',mode!=='night');
      if(mode==='coarse'){a.echoCity.visionDetail.value=0;a.skyRibbons.uniforms.visionDetail.value=0;}
    },mode);
    await page.waitForTimeout(mode==='night'?1500:3000);
    const sample=await page.evaluate(()=>new Promise(resolve=>{
      const a=window.__nightDrive,r=a.renderer,loop=r.getAnimationLoop(),times=[];
      const gl=r.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2'),queries=[],gpuMs=[];
      let issued=0;
      function poll(){
        for(let i=queries.length-1;i>=0;i--){
          const query=queries[i];if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))continue;
          if(!gl.getParameter(timer.GPU_DISJOINT_EXT))gpuMs.push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6);
          gl.deleteQuery(query);queries.splice(i,1);
        }
      }
      r.setAnimationLoop((time,frame)=>{
        if(timer)poll();
        const query=timer&&issued<16&&times.length%8===0?gl.createQuery():null;
        if(query){issued++;gl.beginQuery(timer.TIME_ELAPSED_EXT,query);}
        try{loop(time,frame);}finally{if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(query);}}
        times.push(time);
      });
      setTimeout(()=>{
        r.setAnimationLoop(loop);
        if(timer)poll();queries.forEach(query=>gl.deleteQuery(query));
        const deltas=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b),sum=deltas.reduce((a,b)=>a+b,0),d=a.diagnostics();
        resolve({fps:deltas.length*1000/sum,medianMs:deltas[Math.floor(deltas.length*.5)],p95Ms:deltas[Math.floor(deltas.length*.95)],
          gpuMeanMs:gpuMs.length?gpuMs.reduce((a,b)=>a+b,0)/gpuMs.length:null,gpuSamples:gpuMs.length,
          frames:deltas.length,calls:d.calls,triangles:d.triangles,renderer:d.glRenderer,displayFps:d.fps,sky:d.skyRibbons});
      },3000);
    }));
    result.modes.push({mode,...sample});console.log(JSON.stringify({mode,...sample}));
    assert.ok(sample.frames>3&&Number.isFinite(sample.fps),'timing must include real render-loop frames');
    await page.locator('#fps-counter').waitFor({state:'visible'});
    assert.match(await page.locator('#fps-value').textContent(),/^\d+$/);
    assert.match(await page.locator('#fps-detail').textContent(),/\d+\.\d ms · \d+ calls/);
    if(mode==='vision')await page.screenshot({path:`evidence/dmt-performance-${phase}.png`});
  }
  // Deliberately skip render callbacks without blocking the browser or changing
  // simulation time. The visible counter must follow actual rendered frames.
  await page.evaluate(()=>{
    const r=window.__nightDrive.renderer,loop=r.getAnimationLoop();let last=0;
    window.__fpsTestLoop=loop;r.setAnimationLoop((time,frame)=>{if(time-last>=65){last=time;loop(time,frame);}});
  });
  await page.waitForFunction(()=>Number(document.querySelector('#fps-value').textContent)<=20&&document.querySelector('#fps-counter').dataset.slow==='true');
  result.throttledFps=Number(await page.locator('#fps-value').textContent());
  assert.ok(result.throttledFps>=10);
  await page.evaluate(()=>{window.__nightDrive.renderer.setAnimationLoop(window.__fpsTestLoop);delete window.__fpsTestLoop;});
  await page.waitForFunction(()=>Number(document.querySelector('#fps-value').textContent)>30);
  await page.setViewportSize({width:390,height:844});
  const bounds=await page.locator('#fps-counter').boundingBox();
  assert.ok(bounds.x>=0&&bounds.x+bounds.width<=390,'FPS stays in the mobile viewport with controls hidden');
  await page.locator('#fps-counter').waitFor({state:'visible'});
  await page.evaluate(()=>document.body.classList.remove('ui-hidden'));
  result.mobileOverlap=await page.evaluate(()=>{
    const counter=document.querySelector('#fps-counter').getBoundingClientRect(),telemetry=document.querySelector('#telemetry').getBoundingClientRect();
    return counter.left<telemetry.right&&counter.right>telemetry.left&&counter.top<telemetry.bottom&&counter.bottom>telemetry.top;
  });
  assert.equal(result.mobileOverlap,false,'FPS must not cover driving telemetry');
  assert.deepEqual(errors,[]);
}finally{
  await fs.writeFile(`evidence/dmt-performance-${phase}.json`,JSON.stringify(result,null,2));await browser.close();
}
