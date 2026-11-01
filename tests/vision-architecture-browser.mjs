import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const origin=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5200/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
page.on('console',message=>{if(message.type()==='error'){errors.push(message.text());console.error(message.text());}});
const frames=count=>page.evaluate(count=>new Promise(resolve=>{
  const next=()=>--count?requestAnimationFrame(next):resolve();requestAnimationFrame(next);
}),count);
const result={checks:[],captures:[],errors};
const capture=async name=>{const path=`evidence/vision-phasing-${name}.png`;await page.screenshot({path});result.captures.push(path);};
try{
  await page.goto(new URL('?drive=nsane&debug=1&xrtest=1&quest=0',origin).href);
  await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:180000});
  await page.evaluate(()=>{
    const a=window.__nightDrive,p=a.road.layout.segments.find(s=>s.id==='highway').samples.find(p=>p.distance>850);
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading,roadHeight:p.y,roadPitch:p.pitch,roadSegment:p.segmentId,
      speed:0,steer:0,cruise:false,parked:true,gear:'P',ignition:true,lights:2,bumped:false});
    a.settings.set('dmtAudio',false);a.settings.set('dmtEvolution','hold');a.settings.set('dmtIntensity',1);
    document.body.classList.add('ui-hidden');
  });
  await frames(30);await capture('night');
  await page.evaluate(()=>window.__nightDrive.settings.set('dmtMode',true));
  await page.waitForFunction(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics().amount>.7,null,{timeout:30000});
  await frames(30);
  result.on=await page.evaluate(()=>window.__nightDrive.diagnostics());
  assert.ok(result.on.unfoldingCity.architecture.roadSheets>=2);assert.ok(result.on.unfoldingCity.architecture.skySheets>=2);
  assert.ok(result.on.unfoldingCity.architecture.behindCar>0);assert.equal(result.on.unfoldingCity.architecture.driveThroughDissolve,true);
  assert.equal(result.on.unfoldingCity.architecture.faces,0);assert.equal(result.on.unfoldingCity.architecture.sharedMilkdrop,true);
  result.checks.push('DMT reveals filled road/sky fractal sheets beside, ahead of and behind the car');
  for(const [name,time] of [['cathedral',8],['filigree',35],['neon',65]]){
    await page.evaluate(time=>{window.__nightDrive.echoCity.visionClock.value=time;},time);await frames(3);await capture(name);
  }
  result.pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,r=a.renderer,T=window.THREE,loop=r.getAnimationLoop(),scene=a.rig.parent;
    r.setAnimationLoop(null);const target=new T.RenderTarget(360,225,{type:T.HalfFloatType});
    const root=a.unfoldingCity.architecture.root,visible=root.visible;
    const read=async rt=>{const data=await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    const difference=(x,y)=>{let count=0,sum=0,max=0;for(let i=0;i<x.length;i++)if(i%4!==3){const d=Math.abs(x[i]-y[i]);if(d>.002)count++;sum+=d;max=Math.max(max,d);}return{count,sum,max};};
    const draw=async visible=>{root.visible=visible;scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
    const height=async visible=>{root.visible=visible;for(let i=0;i<4;i++)a.atmosphere.update(a.state,0);return read(a.atmosphere.height.renderTarget);};
    try{
      const off=await draw(false),on=await draw(true),heightOff=await height(false),heightOn=await height(true);
      // Isolate the new spatial layers; hold their transforms fixed so color
      // changes cannot be explained by geometry rotation or moving scenery.
      const hidden=[];scene.traverse(object=>{if(object.isMesh&&!root.children.includes(object)){hidden.push([object,object.visible]);object.visible=false;}});
      const savedClock=a.echoCity.visionClock.value;
      let phaseA,phaseB,phaseRestored,feedbackOff,feedbackOn,parallax,passageOff,passageOn;
      const originalCamera=a.camera.position.clone(),gate=a.milkdrop.uniforms.gate.value;
      try{
        a.echoCity.visionClock.value=8;phaseA=await draw(true);
        a.echoCity.visionClock.value=23;phaseB=await draw(true);
        a.echoCity.visionClock.value=8;phaseRestored=await draw(true);
        a.milkdrop.uniforms.gate.value=0;feedbackOff=await draw(true);
        a.milkdrop.uniforms.gate.value=1;feedbackOn=await draw(true);
        a.milkdrop.uniforms.gate.value=gate;a.camera.position.x+=.2;parallax=await draw(true);
        a.camera.position.copy(originalCamera);
        a.unfoldingCity.architecture.carPosition.value.set(1000,1000,1000);passageOff=await draw(true);
        a.unfoldingCity.architecture.carPosition.value.set(0,0,0);passageOn=await draw(true);
      }finally{
        a.unfoldingCity.architecture.carPosition.value.set(0,0,0);
        a.camera.position.copy(originalCamera);a.milkdrop.uniforms.gate.value=gate;
        a.echoCity.visionClock.value=savedClock;hidden.forEach(([object,visible])=>object.visible=visible);
      }
      hidden.length=0;scene.traverse(object=>{if(object.isMesh&&object!==a.road.mesh){hidden.push([object,object.visible]);object.visible=false;}});
      const amount=a.echoCity.vision.value;
      let roadOff,roadOn,roadRestored;
      try{
        const ground=async value=>{a.echoCity.vision.value=value;r.setRenderTarget(target);r.render(scene,a.camera);r.setRenderTarget(null);return read(target);};
        roadOff=await ground(0);roadOn=await ground(1);roadRestored=await ground(0);
      }finally{a.echoCity.vision.value=amount;hidden.forEach(([object,visible])=>object.visible=visible);}
      const seat=a.camera.position.toArray();
      return{geometry:difference(off,on),height:difference(heightOff,heightOn),ground:difference(roadOff,roadOn),
        groundRestored:difference(roadOff,roadRestored),phase:difference(phaseA,phaseB),phaseRestored:difference(phaseA,phaseRestored),
        feedback:difference(feedbackOff,feedbackOn),parallax:difference(phaseA,parallax),
        passage:difference(passageOff,passageOn),
        finite:[...off,...on,...roadOn,...phaseA,...phaseB].every(Number.isFinite),seat};
    }finally{root.visible=visible;r.setRenderTarget(null);target.dispose();r.setAnimationLoop(loop);}
  });
  assert.ok(result.pixels.geometry.count>500);assert.equal(result.pixels.height.max,0);assert.equal(result.pixels.finite,true);
  assert.ok(result.pixels.ground.count>500);assert.equal(result.pixels.groundRestored.max,0);
  assert.ok(result.pixels.phase.count>200);assert.equal(result.pixels.phaseRestored.max,0);
  assert.ok(result.pixels.parallax.count>200);assert.ok(result.pixels.feedback.count>50);
  assert.ok(result.pixels.passage.count>100,'the car must dissolve nearby material in actual driver-view pixels');
  result.checks.push('translucent geometry changes driver-view pixels and contributes nothing to the rain height map');
  result.checks.push('fixed spatial layers phase over time, restore exactly, respond to head translation and sample the shared visualizer');
  result.checks.push('isolated pavement changes actual driver-view pixels and restores the exact original wet material at zero');
  const start=await page.evaluate(()=>{
    const a=window.__nightDrive,start={x:a.state.x,z:a.state.z,seat:a.camera.position.toArray()};
    Object.assign(a.state,{gear:'D',parked:false,cruise:true,targetSpeed:50,speed:50});return start;
  });
  await page.waitForFunction(start=>Math.hypot(window.__nightDrive.state.x-start.x,window.__nightDrive.state.z-start.z)>22,start,{timeout:20000});
  result.drive=await page.evaluate(start=>{
    const a=window.__nightDrive,distance=Math.hypot(a.state.x-start.x,a.state.z-start.z);
    Object.assign(a.state,{gear:'P',parked:true,cruise:false,speed:0});
    return {distance,seat:a.camera.position.toArray(),architecture:a.unfoldingCity.architecture.diagnostics()};
  },start);
  assert.ok(result.drive.distance>22);assert.deepEqual(result.drive.seat,start.seat);
  assert.ok(result.drive.architecture.behindCar>0);await capture('through');
  result.checks.push('actual cruise drives through 22 metres of the field, leaving geometry behind and preserving the seated camera');
  await page.evaluate(()=>{const a=window.__nightDrive;a.unfoldingCity.setQuality(true);a.skyRibbons.setQuality(true);});
  await frames(5);result.low=await page.evaluate(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics());
  assert.ok(result.low.draws<result.on.unfoldingCity.architecture.draws);assert.equal(result.low.surroundingSheets,0);await capture('low');
  result.checks.push('reduced quality lowers the visible geometry budget and removes the sky canopy');
  await page.evaluate(()=>window.__nightDrive.settings.set('dmtMode',false));
  await page.waitForFunction(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics().amount===0,null,{timeout:30000});
  result.off=await page.evaluate(()=>window.__nightDrive.unfoldingCity.architecture.diagnostics());
  assert.equal(result.off.fractals,0);assert.equal(result.off.flowers,0);assert.equal(result.off.membranes,0);
  result.checks.push('G mode off releases every added instance without changing the seated camera');
  await page.evaluate(()=>{
    const a=window.__nightDrive;
    a.unfoldingCity.setQuality(false);a.skyRibbons.setQuality(false);a.settings.set('dmtMode',true);
    document.body.classList.remove('ui-hidden','song-arrival');
  });
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.renderer.xr.isPresenting,null,{timeout:30000});
  await frames(60);result.xr=await page.evaluate(()=>window.__nightDrive.diagnostics().xr);await capture('stereo');
  assert.equal(result.xr.views,2);
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  result.checks.push('the phasing geometry renders through both emulated headset views');
  assert.deepEqual(errors,[]);
}catch(error){result.failure=error.stack;await capture('failure').catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/vision-phasing-tests.json',JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({checks:result.checks,pixels:result.pixels,geometry:result.on?.unfoldingCity?.architecture,
    low:result.low,errors,failure:result.failure},null,2));}
