import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const base=process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true});
const page=await browser.newPage({viewport:{width:1280,height:900}});
const result={checks:[],errors:[],requests:[],limitations:['IWER emulation; physical hand tracking and headset comfort require a native headset run.']};
page.on('pageerror',e=>{result.errors.push(e.message);console.error(e.message);});
page.on('console',m=>{if(m.type()==='error'){result.errors.push(m.text());console.error(m.text());}});
page.on('response',r=>{if(r.status()>=400)result.requests.push({url:r.url(),status:r.status()});});
const ready=()=>page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
const diag=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
function check(message){result.checks.push(message);console.log(message);}
async function handAim(id){
  await page.evaluate(id=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(t=>t.userData.action===id),hand=d.hands.right;
    const point=target.getWorldPosition(a.seat.clone()),q=target.getWorldQuaternion(target.quaternion.clone()),normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
    a.rig.worldToLocal(point);const inverse=a.rig.quaternion.clone().invert();normal.applyQuaternion(inverse);q.premultiply(inverse);
    hand.position.set(d.position.x+point.x+normal.x*.22,d.position.y+point.y+normal.y*.22,d.position.z+point.z+normal.z*.22);hand.quaternion.copy(q);
    hand.updatePinchValue(0);
  },id);
  await page.waitForTimeout(250);await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(1));
  await page.waitForTimeout(350);await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(0));await page.waitForTimeout(180);
}
async function movePinchPoint(target){
  await page.evaluate(target=>{
    const a=window.__nightDrive,T=window.THREE,hand=window.__xrDevice.hands.right;
    const point=target==='wheelTop'?a.cockpit.wheel.localToWorld(new T.Vector3(0,.19,0)):
      a.cockpit.wheel.localToWorld(new T.Vector3(.14,.13,0));
    const current=a.xr.diagnostics().handPoints.find(p=>p.hand==='right').position;
    const delta=point.sub(new T.Vector3(...current)).applyQuaternion(a.rig.quaternion.clone().invert());
    hand.position.set(hand.position.x+delta.x,hand.position.y+delta.y,hand.position.z+delta.z);
  },target);
  await page.waitForTimeout(180);
}
async function grabWheel(){
  // IWER changes fingertip positions by ~8 cm between its relaxed and pinched
  // poses. Align the closed pose to the rim, then open/re-pinch in place.
  await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(1));await page.waitForTimeout(180);
  await movePinchPoint('wheelTop');
  await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(0));await page.waitForTimeout(180);
  await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(1));
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().handsOnWheel===1);
}
try{
  await page.goto(`${base}?debug=1&xrtest=1`);await ready();
  await page.locator('[data-action="ignition"]').click();await page.locator('[data-action="tape"]').click();
  await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().frames>8,null,{timeout:60000});
  await page.locator('#hide-ui').click();
  result.mount=await page.evaluate(()=>{
    const a=window.__nightDrive,screen=a.milkdrop.cabin,controls=a.vibeControls.panel;
    return {screenMounted:screen.parent===a.cockpit.accessoryMount,controlsMounted:controls.parent===screen.parent,
      screen:a.milkdrop.diagnostics(),vents:a.targets.filter(t=>/^vent/.test(t.userData.action)).map(t=>({id:t.userData.action,position:t.getWorldPosition(a.seat.clone()).toArray()}))};
  });
  assert.ok(result.mount.screenMounted&&result.mount.controlsMounted);assert.equal(result.mount.screen.retainedFrames,true);assert.equal(result.mount.screen.opaqueScreens,true);
  // Inspect the actual screen against its solid bezel from three oblique views.
  result.angles=await page.evaluate(async()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,loop=r.getAnimationLoop(),screen=a.milkdrop.visuals[0],scene=a.rig.parent;
    r.setAnimationLoop(null);const rt=new T.RenderTarget(320,240,{type:T.HalfFloatType});
    const center=screen.getWorldPosition(new T.Vector3()),angles=[];
    const read=async()=>{const pixels=await r.readRenderTargetPixelsAsync(rt,0,0,320,240);return Float32Array.from(pixels,v=>pixels instanceof Uint16Array?T.DataUtils.fromHalfFloat(v):v);};
    try{
      // Wait through several browser turns: the retained 2D canvas must survive
      // even when Butterchurn's default framebuffer has already cleared.
      await new Promise(resolve=>setTimeout(resolve,180));
      for(const x of [-.85,-.35,.30]){
        const c=new T.PerspectiveCamera(40,320/240,.025,30);c.position.copy(center).add(new T.Vector3(x,.08,.75));c.lookAt(center);c.updateMatrixWorld(true);
        screen.visible=false;r.setRenderTarget(rt);r.render(scene,c);r.setRenderTarget(null);const off=await read();
        screen.visible=true;r.setRenderTarget(rt);r.render(scene,c);r.setRenderTarget(null);const on=await read();
        let lit=0,max=0;for(let i=0;i<on.length;i++){if(i%4===3)continue;const change=Math.abs(on[i]-off[i]);if(change>.015)lit++;max=Math.max(max,change);}
        angles.push({x,lit,max});
      }
    }finally{screen.visible=true;rt.dispose();r.setRenderTarget(null);r.setAnimationLoop(loop);}
    return angles;
  });
  assert.ok(result.angles.every(a=>a.lit>100));
  await page.evaluate(()=>{const a=window.__nightDrive;a.camera.rotation.set(-.29,-.36,0,'YXZ');});
  await page.waitForTimeout(200);await page.screenshot({path:'evidence/dash-refined.png'});
  check('mounted passenger screen survives stale WebGL frames and three oblique depth-tested views');
  await page.evaluate(()=>window.__nightDrive.xr.recenter());await page.locator('#hide-ui').click();
  await page.locator('#debug-toggle').click();await page.locator('#debug-echoPreset').selectOption('dream');
  await page.waitForFunction(()=>window.__nightDrive.echoCity.diagnostics().leadSeconds===1.8);
  await page.locator('#debug-echoLead').evaluate(input=>{input.value='1.55';input.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal((await diag()).settings.echoPreset,'custom');
  await page.screenshot({path:'evidence/echo-tuning-settings.png'});
  await page.reload();await ready();assert.equal((await diag()).echoCity.leadSeconds,1.55);
  check('echo presets update live uniforms; custom tuning persists across reloads');
  // Enable blur with real scene/depth taps at an explicit diagnostic speed.
  await page.evaluate(()=>{const a=window.__nightDrive;a.settings.set('motionBlur',true);a.settings.set('motionBlurStrength',.7);a.inputOverride=()=>{a.state.speed=70;return {throttle:.0001,steer:0};};});
  await page.waitForFunction(()=>window.__nightDrive.motionBlur.diagnostics().amount>.3);
  await page.waitForTimeout(700);result.blur=await diag();
  assert.equal(result.blur.motionBlur.extraTargets,0);assert.equal(result.blur.motionBlur.samples,5);
  result.blurPixels=await page.evaluate(()=>{
    const a=window.__nightDrive,T=window.THREE,r=a.renderer,loop=r.getAnimationLoop(),gl=r.getContext();r.setAnimationLoop(null);
    const width=gl.drawingBufferWidth,height=gl.drawingBufferHeight;
    const capture=amount=>{a.pipeline.motionBlur.set(true,amount);a.pipeline.syncCameras(a.camera);a.pipeline.post.render();const pixels=new Uint8Array(width*height*4);gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,pixels);return pixels;};
    try{
      const off=capture(0),on=capture(.7),center=a.rig.parent.getObjectByName('Reference-layout Z31 digital instruments').getWorldPosition(new T.Vector3()).project(a.camera);
      const cx=(center.x+1)/2*width,cy=(center.y+1)/2*height;
      let changed=0,dashChanged=0,dashCount=0;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4,delta=Math.max(...[0,1,2].map(c=>Math.abs(on[i+c]-off[i+c])));
        if(delta>3)changed++;
        if(Math.abs(x-cx)<45&&Math.abs(y-cy)<12){dashCount++;if(delta>3)dashChanged++;}
      }
      return{changed,dashChanged,dashCount};
    }finally{a.pipeline.motionBlur.set(true,.7);r.setAnimationLoop(loop);}
  });
  assert.ok(result.blurPixels.changed>500);assert.ok(result.blurPixels.dashChanged<result.blurPixels.dashCount*.02);
  assert.deepEqual(result.errors,[]);check('optional speed blur compiles and reuses the city color/depth without another render target');
  await page.evaluate(()=>{const a=window.__nightDrive;a.inputOverride=null;a.activate('park');window.__xrDevice.primaryInputMode='hand';});
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().trackedHands===2,null,{timeout:30000});
  assert.equal((await diag()).motionBlur.enabled,false);assert.equal((await diag()).motionBlur.amount,0);
  await handAim('ignition');await page.waitForFunction(()=>window.__nightDrive.state.ignition);
  await handAim('tape');await page.waitForFunction(()=>window.__nightDrive.milkdrop.diagnostics().active,null,{timeout:20000});
  await handAim('ventC');assert.equal((await diag()).state.ventC,false);
  await handAim('echoMore');assert.equal((await diag()).settings.echoPreset,'balanced');
  await handAim('echoTune');const before=(await diag()).settings.echoBrightness;
  await handAim('echoMore');assert.ok((await diag()).settings.echoBrightness>before);
  check('two tracked hands pinch physical ignition, vents and echo tuning; blur switches off in stereo VR');
  await grabWheel();
  await page.waitForTimeout(250);assert.equal((await diag()).state.speed,0,'pinching the wheel must never act as a throttle');
  await movePinchPoint('wheelTurn');await page.waitForFunction(()=>Math.abs(window.__nightDrive.state.steer)>.08);
  await page.evaluate(()=>window.__xrDevice.hands.right.updatePinchValue(0));await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().handsOnWheel===0);
  await grabWheel();
  await page.evaluate(()=>window.__xrDevice.hands.right.connected=false);
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().handsOnWheel===0);
  assert.equal((await diag()).state.gear,'P');
  check('pinch grips steer and release the wheel without throttle; tracking disconnect releases and parks');
  result.xr=await diag();assert.equal(result.xr.xr.views,2);assert.equal(result.xr.xr.controllers,0);
  await page.screenshot({path:'evidence/dash-hands-stereo.png'});
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  await page.waitForFunction(()=>window.__nightDrive.motionBlur.diagnostics().enabled);
  await page.goto(`${base}?debug=1&scene=journey&post=0`);await ready();
  await page.evaluate(()=>{const a=window.__nightDrive;a.inputOverride=()=>{a.state.speed=70;return{throttle:.0001,steer:0};};});
  await page.waitForFunction(()=>window.__nightDrive.motionBlur.diagnostics().amount>.3);
  await page.waitForTimeout(500);result.journeyBlur=await diag();
  assert.equal(result.journeyBlur.motionBlur.extraTargets,1);assert.equal(result.journeyBlur.post.active,false);
  const mountedClear=await page.evaluate(()=>{const a=window.__nightDrive,T=window.THREE,route=a.cockpit.car.getObjectByName('Midnight Coast / route selector');return !new T.Box3().setFromObject(route).intersectsBox(new T.Box3().setFromObject(a.vibeControls.panel));});
  assert.equal(mountedClear,true);check('Midnight Coast uses the reduced-resolution blur fallback and its route selector clears the music controls');
  assert.deepEqual(result.errors,[]);assert.deepEqual(result.requests,[]);
}catch(error){result.error=error.stack;result.final=await diag().catch(()=>null);await page.screenshot({path:'evidence/dash-refinement-failure.png'}).catch(()=>{});throw error;}
finally{await fs.writeFile('evidence/cockpit-refinement-tests.json',JSON.stringify(result,null,2));await browser.close();console.log(JSON.stringify({checks:result.checks,angles:result.angles,errors:result.errors,error:result.error},null,2));}
