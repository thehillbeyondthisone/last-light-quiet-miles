import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');url.searchParams.set('xrtest','1');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),result={checks:[],errors:[],failedRequests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({status:response.status(),url:response.url()});});
const check=name=>{result.checks.push(name);console.log(name);};
try{
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await page.locator('[data-action="ignition"]').click();await page.locator('#hide-ui').click();
  await page.waitForTimeout(2000);
  // Render real app frames at roughly 12 fps, without blocking the browser or
  // altering app timestamps. The old 50 ms cap lost about 40% of this motion.
  result.motion=await page.evaluate(async()=>{
    const a=window.__nightDrive,loop=a.renderer.getAnimationLoop();
    Object.assign(a.state,{x:.5,z:-25,heading:0,roadHeight:0,roadSegment:'approach',speed:72,parked:false,gear:'D',cruise:false});
    a.inputOverride=()=>({throttle:.0001,steer:0});
    let last=0;const intervals=[],start={at:performance.now(),travel:a.state.travel,speed:a.state.speed};
    a.renderer.setAnimationLoop((time,frame)=>{if(time-last>=80){if(last)intervals.push(time-last);last=time;loop(time,frame);}});
    try{
      await new Promise(resolve=>setTimeout(resolve,4000));
      const seconds=(performance.now()-start.at)/1000,distance=a.state.travel-start.travel;
      const clampedStallSeconds=intervals.reduce((sum,ms)=>sum+Math.max(0,ms/1000-.25),0);
      return{seconds,distance,clampedStallSeconds,observedKmh:distance/seconds*3.6,
        simulatedKmh:distance/(seconds-clampedStallSeconds)*3.6,dashboardKmh:(start.speed+a.state.speed)/2,
        contacts:a.state.contacts||0,intervals,frame:a.diagnostics().frameMs};
    }finally{a.renderer.setAnimationLoop(loop);delete a.inputOverride;a.activate('park');}
  });
  assert.equal(result.motion.contacts,0);
  // Explicitly account for the 250 ms safety cap on a long shader/OS stall;
  // ordinary 12 fps frame intervals must not discard any simulation time.
  assert.ok(Math.abs(result.motion.simulatedKmh-result.motion.dashboardKmh)<4,JSON.stringify(result.motion));
  check('at about 12 fps, driving distance matches dashboard speed; stalls above the 250 ms safety cap are reported separately');
  // Read actual rendered pixels with the physical markers on and off, keeping
  // the camera, cockpit and road pose identical.
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadSegment:'highway',fog:0,rain:false});
    a.road.driveMap.setHint(p);a.road.update(a.state,.3,0);
  });
  await page.waitForTimeout(1500);await page.waitForFunction(()=>!window.__nightDrive.asyncCompile.pending);
  result.markers=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,loop=r.getAnimationLoop(),markers=a.road.delineators.mesh;
    // A raw scene capture must exclude water's post-stack material: sampling
    // its PassNodes here recursively renders the same scene outside that stack.
    const camera=a.camera.clone(false);camera.layers.disable(a.cockpit.windshield.layer);
    const target=new T.RenderTarget(720,450,{type:T.HalfFloatType});r.setAnimationLoop(null);
    const draw=async visible=>{
      markers.visible=visible;r.setRenderTarget(target);r.render(a.rig.parent,camera);r.setRenderTarget(null);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,720,450);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
    };
    try{
      const off=await draw(false),on=await draw(true);let changed=0,max=0;
      for(let i=0;i<on.length;i++){if(i%4===3)continue;const d=Math.abs(on[i]-off[i]);if(d>.005)changed++;max=Math.max(max,d);}
      return{...a.road.delineators.diagnostics(),changed,max,camera:a.camera.position.toArray()};
    }finally{markers.visible=true;target.dispose();r.setAnimationLoop(loop);}
  });
  assert.ok(result.markers.visible>40);assert.ok(result.markers.changed>40,JSON.stringify(result.markers));
  assert.equal(result.markers.extraPasses,0);
  await page.screenshot({path:'evidence/speed-expressway.png'});
  check('world-anchored roadside reflectors produce visible near-field detail with a single bounded draw');
  // Restore the ordinary weather after the dry, frozen pixel comparison.
  await page.evaluate(()=>{window.__nightDrive.state.rain=true;});
  await page.locator('#hide-ui').click();await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>15,null,{timeout:60000});
  result.xr=await page.evaluate(()=>{
    const a=window.__nightDrive,d=a.xr.diagnostics(),p=d.rawPosition;
    const head=new window.THREE.Vector3(p.x,p.y,p.z).applyQuaternion(a.rig.quaternion).add(a.rig.position);
    return{views:d.views,head:head.toArray(),seat:a.seat.toArray(),camera:a.camera.position.toArray(),markers:a.road.delineators.diagnostics()};
  });
  assert.equal(result.xr.views,2);
  result.xr.head.forEach((value,i)=>assert.ok(Math.abs(value-result.xr.seat[i])<1e-4,'tracked head remains calibrated to the seat'));
  assert.equal(result.xr.markers.worldAnchored,true);check('stereo retains the seated camera and shares the same physical road detail');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){result.error=error.stack;await page.screenshot({path:'evidence/speed-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/speed-tests.json',JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({...result,errors:[...new Set(result.errors)].map(error=>error.slice(0,500))},null,2));}
