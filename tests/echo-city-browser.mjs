import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[],failedRequests=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
page.on('response',r=>{if(r.status()>=400)failedRequests.push({status:r.status(),url:r.url()});});
const ready=()=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
const diagnostics=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
function check(name){checks.push(name);console.log(name);}
let pixels,xr;
try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(`${base}?debug=1`);await ready();
  assert.equal((await diagnostics()).echoCity.enabled,true,'Echo City is discoverable by default');
  assert.equal((await diagnostics()).echoCity.activePhrases,0,'default enable does not start music or invent a cue');
  await page.locator('#echo-enabled').uncheck();
  assert.equal((await diagnostics()).echoCity.enabled,false);
  await page.locator('#echo-send').click();
  await page.waitForFunction(()=>window.__nightDrive.echoCity.diagnostics().activePhrases>0);
  const activated=await page.evaluate(()=>({...window.__nightDrive.state}));
  assert.equal(activated.speed,0);assert.equal(activated.ignition,false);assert.equal(activated.gear,'P');
  check('Send echo works while parked, without starting music, engine or cruise');
  await page.screenshot({path:'evidence/echo-controls.png'});

  // Freeze all animated inputs. Read the real planar RT and isolate facades
  // from the ground while the car-centered wave travels through the alley.
  pixels=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,e=a.echoCity,scene=a.rig.parent;
    window.__echoLoop=r.getAnimationLoop();r.setAnimationLoop(null);
    const camera=new T.PerspectiveCamera(58,innerWidth/innerHeight,.1,180);
    camera.position.set(-.5,2.3,6);camera.lookAt(0,5,-22);camera.updateMatrixWorld(true);
    const target=new T.RenderTarget(288,200,{type:T.HalfFloatType});
    a.cockpit.car.visible=false;a.road.billboards.visible=false;a.atmosphere.rain.setEnabled(false);
    const music={...a.audio.vibeFrame(a.state),playing:false};
    const read=async rt=>{
      const data=await r.readRenderTargetPixelsAsync(rt,0,0,rt.width,rt.height);
      return Float32Array.from(data,v=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);
    };
    const difference=(x,y)=>{let sum=0,max=0,count=0;for(let i=0;i<x.length;i++){if(i%4===3)continue;const d=Math.abs(x[i]-y[i]);sum+=d;max=Math.max(max,d);if(d>.005)count++;}return{sum,max,count};};
    const facades=async()=>{a.road.mesh.visible=false;r.setRenderTarget(target);r.render(scene,camera);r.setRenderTarget(null);return read(target);};
    const pavement=async()=>{a.road.mesh.visible=true;r.setRenderTarget(target);r.render(scene,camera);r.setRenderTarget(null);return read(target);};
    const reflection=async()=>{
      a.road.mesh.visible=false;e.beginReflection();
      try{a.atmosphere.ground.updateReflection(r,camera,{force:true,resolutionScale:.5});}
      finally{e.endReflection();}
      return read(a.atmosphere.ground.renderTarget);
    };
    const draw=()=>{a.road.mesh.visible=true;r.setRenderTarget(null);r.render(scene,camera);};
    e.setEnabled(false);e.update(a.state,0,music);scene.updateMatrixWorld(true);
    const facadeOff=await facades(),mirrorOff=await reflection(),pavementOff=await pavement();
    e.setEnabled(true);e.trigger(a.state);
    for(let i=0;i<11;i++)e.update(a.state,.1,music);
    const earlyFacade=await facades(),earlyMirror=await reflection(),earlyPavement=await pavement();draw();
    window.__echoReview={advance(seconds){for(let i=0;i<Math.round(seconds*10);i++)e.update(a.state,.1,music);},facades,reflection,draw,facadeOff,difference,target,camera};
    return{earlyFacade:difference(facadeOff,earlyFacade),earlyReflection:difference(mirrorOff,earlyMirror),earlyPavement:difference(pavementOff,earlyPavement),diagnostics:e.diagnostics()};
  });
  console.log(JSON.stringify({pixels}));
  assert.ok(pixels.earlyFacade.count>100,'nearby buildings must react as the radial pulse reaches them');
  assert.equal(pixels.diagnostics.cueOrigin,'car at emission');
  assert.ok(pixels.earlyReflection.count>100,'actual mirror pixels must show the early phrase');
  assert.ok(pixels.earlyPavement.count>100,'the reflected phrase must also reach visible wet pavement');
  assert.equal(pixels.diagnostics.reading,'facade','mirror rendering must restore the normal light clock');
  await page.keyboard.press('Tab');await page.screenshot({path:'evidence/echo-01-reflection-first.png'});
  const late=await page.evaluate(async()=>{const v=window.__echoReview;v.advance(1.2);const image=await v.facades();await v.reflection();v.draw();return v.difference(v.facadeOff,image);});
  assert.ok(late.count>100,'facades must subsequently show the delayed phrase');
  await page.screenshot({path:'evidence/echo-02-buildings-answer.png'});pixels.lateFacade=late;
  check('GPU pixel checks: the radial Echo reaches facades, wet pavement and the real planar reflection, and restores its render clock');

  await page.evaluate(()=>{const a=window.__nightDrive;a.echoCity.setEnabled(false);a.echoCity.update(a.state,0,{});window.__echoReview.target.dispose();a.renderer.setAnimationLoop(window.__echoLoop);});
  await page.keyboard.press('Tab');
  await page.locator('#quality').selectOption('low');
  assert.equal((await diagnostics()).echoCity.low,true);
  await page.waitForFunction(()=>!window.__nightDrive.diagnostics().atmosphere.reflectionActive);
  await page.locator('#quality').selectOption('balanced');
  check('Low effects retain the reduced facade response and disable the existing reflection passes');

  await page.evaluate(()=>{const a=window.__nightDrive;a.echoCity.setEnabled(true);a.state.echoCity=true;});
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.audio.vibeFrame(window.__nightDrive.state).playing);
  const phrases=await page.evaluate(()=>window.__nightDrive.echoCity.diagnostics().totalPhrases);
  await page.waitForFunction(n=>window.__nightDrive.echoCity.diagnostics().totalPhrases>n,phrases,{timeout:15000});
  await page.locator('[data-action="tape"]').click();
  const pausedPhrases=await page.evaluate(()=>window.__nightDrive.echoCity.diagnostics().totalPhrases);
  await page.waitForTimeout(500);assert.equal((await diagnostics()).echoCity.totalPhrases,pausedPhrases);
  check('the actual tape drives automatic echo phrases; pausing it stops new musical cues');

  await page.goto(`${base}?xrtest=1`);await ready();
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>16);
  const before=await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  async function press(id){
    await page.evaluate(id=>{
      const a=window.__nightDrive,d=window.__xrDevice,t=a.targets.find(o=>o.userData.action===id);
      const point=t.getWorldPosition(a.seat.clone()),q=t.getWorldQuaternion(t.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
      a.rig.worldToLocal(point);normal.applyQuaternion(a.rig.quaternion.clone().invert());q.premultiply(a.rig.quaternion.clone().invert());
      d.controllers.right.position.set(d.position.x+point.x+normal.x*.18,d.position.y+point.y+normal.y*.18,d.position.z+point.z+normal.z*.18);d.controllers.right.quaternion.copy(q);
    },id);
    await page.waitForTimeout(150);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));
    await page.waitForTimeout(120);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await page.waitForTimeout(120);
  }
  await press('sendEcho');await page.waitForFunction(()=>window.__nightDrive.echoCity.diagnostics().enabled);
  await page.waitForFunction(()=>window.__nightDrive.diagnostics().atmosphere.reflectionUpdates.every(n=>n>1));
  const after=await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  assert.deepEqual(after,before);xr=await diagnostics();
  assert.equal(xr.xr.views,2);assert.equal(xr.echoCity.reading,'facade');assert.equal(xr.echoCity.extraRenderTargets,0);
  assert.equal(xr.state.speed,0);assert.ok(xr.atmosphere.heightUpdates>0);assert.equal(xr.atmosphere.useDedicatedPass,false);
  await page.screenshot({path:'evidence/echo-emulated-stereo.png'});
  await press('echoCity');assert.equal((await diagnostics()).echoCity.enabled,false);
  check('IWER stereo and both existing per-eye reflections run; physical SEND/ECHO switches work and preserve tracked camera/rig transforms');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  assert.deepEqual(errors,[]);assert.deepEqual(failedRequests,[]);
  await fs.writeFile('evidence/echo-tests.json',JSON.stringify({checks,pixels,xr,errors,failedRequests,limitations:['IWER validates stereo plumbing and controls, not physical headset comfort or frame rate.','The first slice records cue origin, heading and steering; a full replayable driving trail is future work.']},null,2));
}catch(error){await page.screenshot({path:'evidence/echo-failure.png'}).catch(()=>{});console.error(JSON.stringify({checks,pixels,errors,failedRequests,diagnostics:await diagnostics().catch(()=>null)},null,2));throw error;}
finally{await browser.close();}
