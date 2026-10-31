// Real-browser coverage for Midnight Coast. Full deterministic laps live in
// journey.test.mjs; this checks the shipped UI, rendered route and seated XR path.
import {chromium} from 'playwright-core';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=new URL(process.env.NIGHT_DRIVE_URL||'http://127.0.0.1:5196/');
url.searchParams.set('scene','journey');url.searchParams.set('debug','1');
url.searchParams.set('xrtest','1');url.searchParams.set('traffic','0');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,chromiumSandbox:true,
  ignoreDefaultArgs:['--enable-unsafe-swiftshader','--unsafely-disable-devtools-self-xss-warnings']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const result={testedAt:new Date().toISOString(),checks:[],poses:{},errors:[],failedRequests:[],
  limitations:['IWER is stereo/controller emulation; physical headset comfort and native frame time require a headset run.']};
page.on('pageerror',error=>result.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')result.errors.push(message.text());});
page.on('response',response=>{if(response.status()>=400)result.failedRequests.push({url:response.url(),status:response.status()});});
const snapshot=()=>page.evaluate(()=>window.__nightDrive.diagnostics());
const check=name=>{result.checks.push(name);console.log(name);};

async function waitFrames(count=12){
  await page.evaluate(count=>new Promise(resolve=>{const step=()=>--count<=0?resolve():requestAnimationFrame(step);requestAnimationFrame(step);}),count);
}
async function capturePose(name,selector){
  await page.keyboard.press('Space');
  const pose=await page.evaluate(selector=>{
    const a=window.__nightDrive,layout=a.road.layout||a.road.driveMap.layout;
    if(!layout?.segments?.length)throw new Error('Journey does not expose its authored road samples');
    let samples=layout.segments.flatMap(segment=>segment.samples.map(point=>({...point,segment:segment.id,zone:point.zone||segment.zone})));
    if(selector==='city')samples=samples.filter(p=>p.z<-25&&p.z>-110&&Math.abs(p.x)<3);
    else if(selector==='tunnel')samples=samples.filter(p=>p.covered);
    else if(selector==='highway')samples=samples.filter(p=>p.y>9&&!p.covered&&/highway|expressway/i.test(`${p.zone} ${p.segment}`));
    else if(selector==='coast')samples=samples.filter(p=>/coast|waterfront/i.test(`${p.zone} ${p.segment}`)&&p.x>550);
    if(!samples.length)throw new Error(`No authored ${selector} camera pose`);
    const p=samples[Math.floor(samples.length*.45)];
    // This is an explicit test-only reposition: supply the destination deck hint
    // just as continuous driving carries it from the preceding road sample.
    Object.assign(a.state,{x:p.x,z:p.z,heading:p.heading||0,roadHeight:p.y,roadPitch:p.pitch||0,
      roadSegment:p.segmentId||p.segment,steer:0,speed:0,travel:a.state.travel,cruise:false,parked:true,gear:'P',bumped:false,contacts:0});
    return p;
  },selector);
  await page.waitForTimeout(450);await waitFrames(16);
  const before=await page.evaluate(()=>({camera:window.__nightDrive.camera.position.toArray(),quaternion:window.__nightDrive.camera.quaternion.toArray()}));
  result.poses[name]={pose,diagnostics:await snapshot(),seat:before};
  const wasHidden=await page.locator('body').evaluate(el=>el.classList.contains('ui-hidden'));
  if(!wasHidden)await page.locator('#hide-ui').click();
  await page.screenshot({path:`evidence/journey-${name}.png`});
  if(!wasHidden)await page.locator('#hide-ui').click();
  return pose;
}
async function pulse(id){
  await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,1),id);await page.waitForTimeout(100);
  await page.evaluate(id=>window.__xrDevice.controllers.right.updateButtonValue(id,0),id);await page.waitForTimeout(100);
}
async function xrPress(id){
  await page.evaluate(id=>{
    const a=window.__nightDrive,d=window.__xrDevice,target=a.targets.find(t=>t.userData.action===id);
    if(!target)throw new Error(`Missing physical ${id} control`);
    const point=target.getWorldPosition(a.seat.clone()),q=target.getWorldQuaternion(target.quaternion.clone());
    const normal=a.seat.clone().set(0,0,1).applyQuaternion(q);
    a.rig.worldToLocal(point);const inverse=a.rig.quaternion.clone().invert();normal.applyQuaternion(inverse);q.premultiply(inverse);
    d.controllers.right.position.set(d.position.x+point.x+normal.x*.18,d.position.y+point.y+normal.y*.18,d.position.z+point.z+normal.z*.18);
    d.controllers.right.quaternion.copy(q);
  },id);
  await page.waitForTimeout(140);await pulse('trigger');
}

try{
  await fs.mkdir('evidence',{recursive:true});
  await page.goto(url.href);await page.waitForFunction(()=>window.__nightDrive?.ready,null,{timeout:120000});
  await waitFrames(20);result.initial=await snapshot();
  assert.equal(result.initial.world.journey,true);
  assert.equal(await page.locator('#scene').inputValue(),'journey');
  assert.equal(result.initial.post.active,true);
  assert.ok(await page.evaluate(()=>window.__nightDrive.road.driveMap.footprintFree(window.__nightDrive.state.x,window.__nightDrive.state.z,window.__nightDrive.state.heading)));
  check('Midnight Coast loads its authored scenery, connected road map, post pipeline and scene selector');

  // Route preference must affect future junctions, not move the parked vehicle.
  const seat=await page.evaluate(()=>window.__nightDrive.camera.position.toArray());
  const pose=await page.evaluate(()=>{const s=window.__nightDrive.state;return [s.x,s.z,s.heading];});
  for(const preference of ['city','mixed','highway']){
    await page.locator('#journey-route').selectOption(preference);await waitFrames(2);
    assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute),preference);
    assert.deepEqual(await page.evaluate(()=>{const s=window.__nightDrive.state;return [s.x,s.z,s.heading];}),pose);
  }
  check('City, Mixed and Highway route choices update the saved setting without teleporting the car');
  await page.locator('#journey-route').blur();
  for(const preference of ['city','mixed','highway']){
    await page.keyboard.press('j');await waitFrames(2);
    assert.equal(await page.evaluate(()=>window.__nightDrive.settings.values.journeyRoute),preference);
    assert.equal(await page.locator('#journey-route').inputValue(),preference);
    assert.deepEqual(await page.evaluate(()=>{const s=window.__nightDrive.state;return [s.x,s.z,s.heading];}),pose);
  }
  check('J cycles all three route choices and keeps the selector synchronized without moving the parked car');

  await page.locator('#drive').click();
  await page.waitForFunction(()=>window.__nightDrive.state.travel>=100||(window.__nightDrive.state.contacts||0)>0,null,{timeout:90000});
  result.driven=await snapshot();
  assert.ok(result.driven.state.travel>=100,'the actual Start night drive flow must progress at least 100 m');
  assert.equal(result.driven.state.contacts||0,0);assert.equal(result.driven.state.cruise,true);
  assert.deepEqual(await page.evaluate(()=>window.__nightDrive.camera.position.toArray()),seat);
  check('Start night drive cruises 100 m through East Port with zero contacts and an unchanged seated camera');
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction(()=>!window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.keyboard.up('ArrowLeft');
  assert.equal((await snapshot()).cruiseGuide.status,'manual');
  await page.keyboard.press('Space');assert.equal((await snapshot()).state.speed,0);
  check('ordinary steering takes over from route guidance and Space parks immediately');

  await page.locator('#quality').selectOption('low');await waitFrames(4);
  assert.equal((await snapshot()).atmosphere.reflectionActive,false);
  await page.locator('#quality').selectOption('balanced');await waitFrames(8);
  assert.equal((await snapshot()).atmosphere.reflectionActive,true);
  check('Low and Balanced retain the existing effects budget controls');

  await capturePose('city','city');
  await capturePose('highway','highway');
  assert.ok(result.poses.highway.pose.y>9,'the highway must genuinely rise above city ground');
  assert.deepEqual(result.poses.highway.seat.camera,seat);
  await capturePose('coast','coast');
  await capturePose('tunnel','tunnel');
  assert.equal(result.poses.tunnel.pose.covered,true);
  for(const entry of Object.values(result.poses)){
    assert.deepEqual(entry.seat.camera,seat);
    assert.ok(entry.diagnostics.state.x===entry.pose.x&&entry.diagnostics.state.z===entry.pose.z);
    assert.ok(Math.abs(entry.diagnostics.state.roadHeight-entry.pose.y)<.05,'rendered road height must match the destination sample');
  }
  check('city, elevated expressway, coastal road and enclosed tunnel render from the real seated cockpit');

  result.tunnelRain=await page.evaluate(async()=>{
    const a=window.__nightDrive,rain=await a.atmosphere.readRainSnapshot();
    return {finite:rain.positions.every(Number.isFinite)&&rain.floorY.every(Number.isFinite),dropCount:rain.positions.length/3,
      roofMax:Math.max(...rain.floorY),center:rain.center,diagnostics:a.atmosphere.diagnostics()};
  });
  assert.equal(result.tunnelRain.finite,true);assert.ok(result.tunnelRain.dropCount>0);
  assert.ok(result.tunnelRain.roofMax>3,'the tunnel roof must be included in the rain height pass');
  result.reflections=await page.evaluate(async()=>{
    const captures=await window.__nightDrive.atmosphere.readReflectionSnapshot();
    return captures.map(c=>({width:c.width,height:c.height,finite:c.pixels.every(Number.isFinite),lit:c.pixels.filter((p,i)=>i%4!==3&&p>.005).length}));
  });
  assert.equal(result.reflections.length,2);assert.ok(result.reflections.every(c=>c.finite));
  assert.ok(result.reflections[0].lit>100,'the wet-road target must contain actual reflected scenery');
  check('GPU rain and tunnel roof height are finite, and the existing wet-road reflection targets contain scenery');

  // Return to a valid city pose, then operate the existing physical cruise switch.
  await capturePose('city','city');
  await page.getByRole('button',{name:'Enter VR',exact:true}).click();
  await page.waitForFunction(()=>window.__nightDrive.xr.diagnostics().frames>18,null,{timeout:60000});
  result.xrInitial=await snapshot();
  assert.equal(result.xrInitial.xr.views,2);assert.equal(result.xrInitial.xr.controllers,2);
  assert.deepEqual(result.xrInitial.xr.worldScale,[1,1,1]);
  assert.ok(await page.evaluate(()=>window.__nightDrive.targets.some(target=>target.userData.action==='journeyRoute')),'journey needs its physical route control');
  const routeBefore=await page.evaluate(()=>{const a=window.__nightDrive,s=a.state;return {preference:a.settings.values.journeyRoute,pose:[s.x,s.z,s.heading]};});
  await xrPress('journeyRoute');
  const expectedRoute={highway:'city',city:'mixed',mixed:'highway'}[routeBefore.preference];
  await page.waitForFunction(expected=>window.__nightDrive.settings.values.journeyRoute===expected,expectedRoute);
  assert.equal(await page.locator('#journey-route').inputValue(),expectedRoute);
  assert.deepEqual(await page.evaluate(()=>{const s=window.__nightDrive.state;return [s.x,s.z,s.heading];}),routeBefore.pose);
  check('the physical journey route switch responds to a VR controller ray and updates the same saved route setting');
  const startTravel=result.xrInitial.state.travel;
  await xrPress('cruise');await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().active);
  await page.waitForFunction(start=>window.__nightDrive.state.travel>=start+10||(window.__nightDrive.state.contacts||0)>0,startTravel,{timeout:60000});
  result.xrDrive=await snapshot();
  assert.ok(result.xrDrive.state.travel>=startTravel+10);assert.equal(result.xrDrive.state.contacts||0,0);
  await page.screenshot({path:'evidence/journey-stereo.png'});
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',.65,0));
  await page.waitForFunction(()=>window.__nightDrive.cruiseGuide.diagnostics().status==='manual');
  await page.evaluate(()=>window.__xrDevice.controllers.right.updateAxes('thumbstick',0,0));
  await waitFrames(4);assert.equal((await snapshot()).cruiseGuide.active,false);
  await pulse('b-button');result.xrParked=await snapshot();
  assert.equal(result.xrParked.state.speed,0);assert.equal(result.xrParked.state.gear,'P');
  await page.evaluate(()=>window.__nightDrive.renderer.xr.getSession().end());
  await page.waitForFunction(()=>!window.__nightDrive.xr.diagnostics().presenting);
  check('IWER stereo and controller cruise, manual takeover and parking work on the connected journey');

  assert.deepEqual(result.errors,[]);assert.deepEqual(result.failedRequests,[]);
  check('no browser errors or failed asset requests');
}catch(error){
  result.error=error.stack;result.final=await snapshot().catch(()=>null);
  await page.screenshot({path:'evidence/journey-failure.png'}).catch(()=>{});throw error;
}finally{
  await fs.writeFile('evidence/journey-tests.json',JSON.stringify(result,null,2));
  await browser.close();
  console.log(JSON.stringify({checks:result.checks,world:result.initial?.world,drive:result.driven?.state,
    tunnelRain:result.tunnelRain,reflections:result.reflections,errors:result.errors,failedRequests:result.failedRequests,error:result.error},null,2));
}
