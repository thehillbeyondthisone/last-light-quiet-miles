import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5206/';
const phase=process.env.TUNNEL_PERF_PHASE==='before'?'before':'after';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[];
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text());}});
const result={phase,errors,limitations:'Desktop Chrome/driver timing; cold-driver caches and physical headset timing can differ.'};
try{
  // Count actual source submissions, not just new program links. TSL graph
  // generation and GLSL compilation can both hitch before async linking begins.
  await page.addInitScript(()=>{
    window.tunnelShaders=[];window.tunnelLongTasks=[];
    new PerformanceObserver(list=>window.tunnelLongTasks.push(...list.getEntries().map(e=>({at:e.startTime,duration:e.duration})))).observe({type:'longtask',buffered:true});
    const proto=WebGL2RenderingContext.prototype,original=proto.shaderSource;
    proto.shaderSource=function(shader,source){window.tunnelShaders.push({at:performance.now(),bytes:source.length,code:source.includes('visionFieldPhase')?source:null});return original.call(this,shader,source);};
  });
  await page.goto(new URL('?scene=journey&debug=1&quest=0',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  result.device=await page.evaluate(()=>({userAgent:navigator.userAgent,touchPoints:navigator.maxTouchPoints,
    renderer:window.__nightDrive.diagnostics().glRenderer,warmup:window.__nightDrive.unfoldingCity.architecture.diagnostics().warmup??null}));
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850&&!p.covered);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,parked:true,gear:'P',cruise:false,muted:true});
    a.settings.set('dmtAudio',false);a.settings.set('reactive',false);a.settings.set('dmtEvolution','hold');a.settings.set('dmtIntensity',1);
    document.body.classList.add('ui-hidden');
  });
  // Let the relocated night view finish its chunk/buffer uploads before G.
  // Otherwise a first render of new scenery is incorrectly charged to DMT.
  await page.waitForTimeout(1500);
  await page.waitForFunction(()=>window.__nightDrive.asyncCompile.pending===0);
  const measure=async(on,seconds,collectGpu=false)=>page.evaluate(({on,seconds,collectGpu})=>new Promise(resolve=>{
    const a=window.__nightDrive,r=a.renderer,loop=r.getAnimationLoop(),start=performance.now(),frames=[],cpu=[],shaders=window.tunnelShaders.length;
    const backend=r.backend,create=backend.createRenderPipeline,programs=[];
    backend.createRenderPipeline=function(object,promises){
      programs.push({object:object.object.name,material:object.material.name,camera:object.camera.name,
        attachments:object.context.textures?.map(t=>({name:t.name,type:t.type,colorSpace:t.colorSpace})),
        vertex:object.pipeline.vertexProgram.code.length,fragment:object.pipeline.fragmentProgram.code.length});
      return create.call(this,object,promises);
    };
    const gl=r.getContext(),timer=collectGpu?gl.getExtension('EXT_disjoint_timer_query_webgl2'):null,queries=[],gpu=[];
    let issued=0;
    const poll=()=>{for(let i=queries.length-1;i>=0;i--){const q=queries[i];if(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))continue;
      if(!gl.getParameter(timer.GPU_DISJOINT_EXT))gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);gl.deleteQuery(q);queries.splice(i,1);}};
    r.setAnimationLoop((time,frame)=>{
      const begin=performance.now();if(timer)poll();
      const query=timer&&issued<12&&frames.length%6===0?gl.createQuery():null;
      if(query){issued++;gl.beginQuery(timer.TIME_ELAPSED_EXT,query);}
      try{loop(time,frame);}finally{if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push(query);}}
      cpu.push(performance.now()-begin);frames.push(time);
    });
    const toggleStart=performance.now();a.settings.set('dmtMode',on);const toggleMs=performance.now()-toggleStart;
    setTimeout(()=>{
      r.setAnimationLoop(loop);backend.createRenderPipeline=create;if(timer)poll();queries.forEach(q=>gl.deleteQuery(q));
      const gaps=frames.slice(1).map((v,i)=>v-frames[i]),sorted=[...gaps].sort((a,b)=>a-b);
      const submissions=window.tunnelShaders.slice(shaders);
      const prepared=window.tunnelShaders.slice(0,shaders).filter(s=>s.code);
      const shaderDiffs=submissions.filter(s=>s.code).map(s=>{
        let best=null;
        for(const prior of prepared){let i=0;while(i<Math.min(s.code.length,prior.code.length)&&s.code[i]===prior.code[i])i++;
          if(!best||i>best.common)best={common:i,before:prior.code.slice(Math.max(0,i-70),i+220),after:s.code.slice(Math.max(0,i-70),i+220)};
        }return best;
      });
      resolve({durationMs:performance.now()-start,frames:frames.length,medianMs:sorted[Math.floor(sorted.length*.5)],p95Ms:sorted[Math.floor(sorted.length*.95)],
        maxFrameMs:Math.max(0,...gaps),maxCpuMs:Math.max(0,...cpu),toggleMs,longTasks:window.tunnelLongTasks.filter(t=>t.at>=start),gpuMeanMs:gpu.length?gpu.reduce((a,b)=>a+b,0)/gpu.length:null,
        gpuSamples:gpu.length,newShaders:submissions.length,maxShaderBytes:Math.max(0,...submissions.map(s=>s.bytes)),
        programs,shaderDiffs,architecture:a.unfoldingCity.architecture.diagnostics(),async:a.asyncCompile.diagnostics(),triangles:r.info.render.triangles});
    },seconds*1000);
  }),{on,seconds,collectGpu});
  result.firstActivation=await measure(true,4);console.log(JSON.stringify({firstActivation:result.firstActivation}));
  result.steady=await measure(true,3,true);console.log(JSON.stringify({steady:result.steady}));
  await page.evaluate(()=>{const a=window.__nightDrive;window.tunnelLoop=a.renderer.getAnimationLoop();a.renderer.setAnimationLoop(null);
    a.camera.rotation.x=.22;const j=a.skyRibbons.visionJourney;j.uniforms.clock.value=50;a.skyRibbons.update(a.state,0);});
  result.transmission=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,scene=a.rig.parent,root=a.unfoldingCity.architecture.root;
    const target=new T.RenderTarget(360,225,{type:T.HalfFloatType}),painting=a.skyRibbons.uniforms.artworkReady;
    const difference=(x,y)=>{let sum=0,count=0;for(let i=0;i<x.length;i++)if(i%4!==3){const d=Math.abs(x[i]-y[i]);sum+=d;if(d>.002)count++;}return{sum,count};};
    const draw=async(tunnel,artwork)=>{root.visible=tunnel;painting.value=artwork?1:0;scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,target.width,target.height);r.setRenderTarget(null);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const ready=painting.value,visible=root.visible;
    try{
      const sky=await draw(false,false),paint=await draw(false,true),through=await draw(true,false),throughPaint=await draw(true,true);
      const unobstructed=difference(sky,paint),transmitted=difference(through,throughPaint);
      return{unobstructed,transmitted,retained:transmitted.sum/Math.max(.00001,unobstructed.sum)};
    }finally{root.visible=visible;painting.value=ready;target.dispose();}
  });
  await page.evaluate(()=>{const a=window.__nightDrive;if(a.pipeline){a.pipeline.syncCameras(a.camera);a.pipeline.post.render();}else a.renderer.render(a.rig.parent,a.camera);});
  await page.screenshot({path:`evidence/vision-tunnel-${phase}.png`});
  await page.evaluate(()=>{const a=window.__nightDrive;a.renderer.setAnimationLoop(window.tunnelLoop);});
  result.off=await measure(false,8);
  result.secondActivation=await measure(true,4);
  assert.ok(result.firstActivation.frames>3);assert.ok(Number.isFinite(result.steady.p95Ms));assert.deepEqual(errors,[]);
  if(phase==='after'){
    assert.ok(result.transmission.retained>.6,'Most of the painted sky must survive the spatial field');
    assert.equal(result.firstActivation.newShaders,0,'First DMT activation must reuse prepared tunnel shaders');
  }
}finally{await fs.writeFile(`evidence/vision-tunnel-${phase}.json`,JSON.stringify(result,null,2));await browser.close();}
