import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {MILKDROP_PRESETS} from '../src/z31/milkdropPresets.js';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={checks:[],presets:[],errors:[],failedRequests:[]};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({status:response.status(),url:response.url()});});
const diagnostics=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
function check(name){result.checks.push(name);console.log(name);}
async function presetPixels(){
  return page.evaluate(()=>{
    const m=window.__nightDrive.milkdrop;
    // Read in the same JS task as rendering, before the browser clears the
    // canvas's default framebuffer. This is genuine preset colour output.
    m.visualizer.render();m.texture.needsUpdate=true;
    const gl=m.canvas.getContext('webgl2'),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
    const framebuffer=gl.getParameter(gl.FRAMEBUFFER_BINDING);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);gl.bindFramebuffer(gl.FRAMEBUFFER,framebuffer);
    let lit=0,max=0,hash=2166136261;const sums=[0,0,0];
    for(let i=0;i<pixels.length;i++){
      if(i%4===3)continue;
      max=Math.max(max,pixels[i]);if(pixels[i]>12)lit++;sums[i%4]+=pixels[i];hash=Math.imul(hash^pixels[i],16777619)>>>0;
    }
    return{...m.diagnostics(),lit,max,hash,mean:sums.map(value=>value/(pixels.length/4)),textureVersion:m.texture.version};
  });
}
async function press(id){
  await page.evaluate(id=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(object=>object.userData.action===id);
    if(!target)throw new Error(`Missing physical ${id} switch`);
    const point=target.getWorldPosition(a.seat.clone()),q=target.getWorldQuaternion(target.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
    a.rig.worldToLocal(point);normal.applyQuaternion(a.rig.quaternion.clone().invert());q.premultiply(a.rig.quaternion.clone().invert());
    d.controllers.right.position.set(d.position.x+point.x+normal.x*.18,d.position.y+point.y+normal.y*.18,d.position.z+point.z+normal.z*.18);
    d.controllers.right.quaternion.copy(q);
  },id);
  await page.waitForTimeout(150);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',1));
  await page.waitForTimeout(120);await page.evaluate(()=>window.__xrDevice.controllers.right.updateButtonValue('trigger',0));await page.waitForTimeout(120);
}
try{
  await fs.mkdir('evidence',{recursive:true});
  const url=new URL(base);url.searchParams.set('debug','1');url.searchParams.set('xrtest','1');url.searchParams.set('scene','east-port');
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  assert.equal((await diagnostics()).world.eastPort,true);
  result.echoTuning=await page.evaluate(()=>{
    const a=window.__nightDrive,keys=['echoPreset','echoBrightness','echoIntensity','echoLead','echoSpeed','echoDuration','echoRadius','echoHue','echoAuto','echoPulseIntensity','echoThreshold','echoSensitivity'];
    const changes=keys.map(key=>{const before=a.settings.values[key];a.vibeControls.handleAction('echoMore');const after=a.settings.values[key];a.vibeControls.handleAction('echoTune');return{key,before,after};});
    a.settings.set('echoPreset','balanced');return changes;
  });
  assert.ok(result.echoTuning.every(change=>change.before!==change.after));
  check('the cabin tuner adjusts every Echo City parameter, including automatic cues and wave reach');
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>{const d=window.__nightDrive.diagnostics();return d.audio.vibe.playing&&d.milkdrop.ready&&d.milkdrop.frames>8;},null,{timeout:60000});
  await page.locator('#debug-toggle').click();
  assert.equal(await page.locator('#debug-milkdropPreset option').count(),MILKDROP_PRESETS.length+1);
  const sampleKeys=[...new Set([0,1,2,25,50,75,MILKDROP_PRESETS.length-1].map(index=>MILKDROP_PRESETS[index].key))];
  for(const key of sampleKeys){
    await page.locator('#debug-milkdropPreset').selectOption(key);
    await page.waitForFunction(key=>window.__nightDrive.milkdrop.diagnostics().presetKey===key,key);
    // The engine crossfades for 2.4 seconds. Read the settled preset, rather
    // than counting the preceding preset's feedback as proof it rendered.
    await page.waitForTimeout(3200);
    const pixels=await presetPixels();result.presets.push(pixels);
    assert.equal(pixels.status,'ready');assert.equal(pixels.presetKey,key);assert.ok(pixels.lit>500,`${key} must render visible colour`);
    assert.match(pixels.engine,/Butterchurn/);assert.ok(pixels.frames>8);assert.ok(pixels.textureVersion>8);
  }
  assert.equal(new Set(result.presets.map(preset=>preset.hash)).size,sampleKeys.length);
  await page.locator('#close-debug').click();
  check('the expanded preset selector crossfades the original choices and samples across the standard pack with distinct nonempty GPU colour');

  await page.locator('[data-action="band"]').click();
  await page.waitForFunction(()=>{const a=window.__nightDrive,d=a.diagnostics();return a.state.source==='radio'&&d.musicReactor.source==='live'&&d.milkdrop.active;});
  const radioFrames=(await diagnostics()).milkdrop.frames;await page.waitForTimeout(1000);
  result.radio={music:(await diagnostics()).musicReactor,visual:await presetPixels()};
  assert.equal(result.radio.music.spectrumSource,'fft');assert.ok(result.radio.visual.frames>radioFrames);assert.ok(result.radio.visual.lit>500);
  check('FM radio drives real FFT and continuing MilkDrop feedback without a song BPM grid');

  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>18,null,{timeout:60000});
  await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().active);
  const before=await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};});
  const framesBefore=(await diagnostics()).milkdrop.frames;
  await press('milkdrop');await page.waitForFunction(()=>!window.__nightDrive.milkdrop.diagnostics().enabled);
  assert.equal((await diagnostics()).milkdrop.active,false);
  await press('milkdrop');await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().active);
  await page.waitForFunction(frames=>window.__nightDrive.milkdrop.diagnostics().frames>frames+5,framesBefore);
  await press('milkdropNext');await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().presetKey==='aurora');
  await press('milkdropPrev');await page.waitForFunction(key=>window.__nightDrive.milkdrop.diagnostics().presetKey===key,MILKDROP_PRESETS.at(-1).key);
  assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.milkdropPreset),MILKDROP_PRESETS.at(-1).key);
  check('physical MILK previous/next keys cycle presets in both directions and save the selection in VR');
  assert.deepEqual(await page.evaluate(()=>{const a=window.__nightDrive;return{camera:a.camera.position.toArray(),rotation:a.camera.quaternion.toArray(),rig:a.rig.matrix.toArray()};}),before);
  result.stereo=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,m=a.milkdrop,scene=a.rig.parent,loop=r.getAnimationLoop(),wasXR=r.xr.enabled,wasVisible=m.group.visible;
    r.setAnimationLoop(null);
    const eyes=r.xr.getCamera().cameras.map(eye=>{
      const camera=new T.PerspectiveCamera();camera.projectionMatrix.copy(eye.projectionMatrix);camera.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
      eye.matrixWorld.decompose(camera.position,camera.quaternion,camera.scale);camera.updateMatrixWorld(true);return camera;
    });
    const target=new T.RenderTarget(256,256,{type:T.HalfFloatType});
    async function draw(camera,visible){
      m.group.visible=visible;scene.updateMatrixWorld(true);r.setRenderTarget(target);r.render(scene,camera);r.setRenderTarget(null);
      const data=await r.readRenderTargetPixelsAsync(target,0,0,256,256);
      return Float32Array.from(data,value=>data instanceof Uint16Array?T.DataUtils.fromHalfFloat(value):value);
    }
    try{
      r.xr.enabled=false;const changes=[];
      for(const eye of eyes){
        const off=await draw(eye,false),on=await draw(eye,true);let count=0,max=0;
        for(let i=0;i<on.length;i++){if(i%4===3)continue;const delta=Math.abs(on[i]-off[i]);max=Math.max(max,delta);if(delta>.005)count++;}
        changes.push({count,max});
      }
      return{views:eyes.length,changes};
    }finally{m.group.visible=wasVisible;r.setRenderTarget(null);target.dispose();r.xr.enabled=wasXR;r.setAnimationLoop(loop);}
  });
  assert.equal(result.stereo.views,2);assert.ok(result.stereo.changes.every(eye=>eye.count>30),'MilkDrop display must be visible to both actual XR eye cameras');
  result.xr=await diagnostics();assert.equal(result.xr.xr.views,2);assert.equal(result.xr.milkdrop.extraPasses,0);assert.equal(result.xr.milkdrop.extraRenderTargets,0);
  assert.equal(result.xr.milkdrop.internalFeedback,true);
  await page.screenshot({path:'evidence/milkdrop-east-port-stereo.png'});
  check('IWER stereo draws MilkDrop in both eyes; the physical MILK controller switch toggles the actual visualizer and preserves the seated rig');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
}catch(error){
  result.error=error.stack;result.final=await diagnostics().catch(()=>null);
  await page.screenshot({path:'evidence/milkdrop-failure.png'}).catch(()=>{});throw error;
}finally{
  await fs.writeFile('evidence/milkdrop-tests.json',JSON.stringify(result,null,2));await browser.close();
  console.log(JSON.stringify({checks:result.checks,presets:result.presets.map(p=>({key:p.presetKey,lit:p.lit,frames:p.frames})),stereo:result.stereo,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
